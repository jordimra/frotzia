# Design

## Context

Estado observado en el repositorio (ver proposal.md, Why):

- `server/src/config.ts` exige con `min(1)` los cuatro valores OAuth y `LLM_BASE_URL`/`LLM_MODEL`/`LLM_API_KEY`. `STORIES_DIR` y `DFROTZ_PATH` no tienen valor por defecto. Con el `.env` actual (esos valores vacíos), `loadConfig` lanza `ConfigError` y `main()` sale con el mensaje en bruto.
- `server/src/index.ts` carga `.env` desde `process.cwd()`. Con `npm start --workspace server` el directorio de trabajo es `server/`, así que el `.env` de la raíz no se lee.
- El catálogo es la constante `DEV_CATALOG` (solo `Advent.z5`). Cada arranque hace `upsert` del juego con `gameLanguage: { code: "en", source: "manual" }`, lo que anula la detección (4.3) y cualquier corrección del administrador.
- `Login.tsx` pinta enlaces fijos a `/auth/google/login` y `/auth/github/login`. El callback responde JSON (`invalid_state`, `provider_error`) que el navegador muestra tal cual.
- El cliente de Vite (`npm run dev --workspace client`) sirve la SPA en `:5173` con proxy a `:3000`. Si el servidor no arranca, el proxy devuelve error, que es lo que ve el usuario.
- `Dockerfile` no compila `dfrotz` (se monta desde el host), aunque el apartado de entorno y despliegue del diseño de `add-frotzia-core` lo preveía. En Windows no existe un `dfrotz` de Linux que montar.
- Ya existe un proveedor OAuth simulado para E2E (`E2E_FAKE_PROVIDERS`), con redirecciones y códigos `e2e:<id>`.
- `openspec/specs/` está vacío: `add-frotzia-core` no se ha archivado.

## Goals / Non-Goals

**Goals:**

- Que un clon limpio en Windows (Docker Desktop) o Linux pueda jugar con `cp .env.example .env` y un comando, sin credenciales externas.
- Que cualquier fallo de arranque diga qué variable o dependencia falla y cómo arreglarlo.
- Mantener intactas las reglas de seguridad: el `userId` sale solo de la sesión, CSRF, rutas solo desde `STORIES_DIR`, nada de modo de desarrollo en producción.

**Non-Goals:**

- Ejecutar `dfrotz` nativo de Windows (sin Docker ni WSL).
- Administrar el catálogo desde la interfaz (subir historias, editar títulos).
- Recarga en caliente (HMR) del cliente en el modo `npm run dev` por defecto.
- Nuevos proveedores OAuth.

## Decisions

### D1. Grupos opcionales en la configuración

La validación pasa a tener dos fases. Primero, Zod valida tipos y formato (las cadenas vacías se normalizan a `undefined`). Después, una comprobación de grupos aplica estas reglas:

- `google` y `github` están activos si su par id/secreto está completo. Un par a medias es un error que nombra ambas variables.
- El LLM está activo si `LLM_BASE_URL`, `LLM_MODEL` y `LLM_API_KEY` están todas definidas. Un conjunto parcial es un error.
- Debe haber al menos un método de login (proveedores activos más `DEV_LOGIN`).
- `DEV_LOGIN=true` y `E2E_FAKE_PROVIDERS=true` se rechazan con `NODE_ENV=production`.

`AppConfig.oauth` pasa a ser `Partial<Record<"google" | "github", Credentials>>` y `AppConfig.llm` pasa a ser `LlmConfig | null`. `ConfigError` lleva incidencias estructuradas `{ variable, problem, hint }`. Un formateador único las imprime (lo usan el arranque y `npm run check`). El formateador nunca imprime valores: solo nombres.

En `development`, `STORIES_DIR` toma por defecto `<raíz>/fixtures/stories`. En los demás entornos sigue siendo obligatoria.

_Alternativa descartada:_ esquemas Zod distintos por entorno. Duplica reglas y el error de un par incompleto se expresa peor.

### D2. Login de desarrollo como método `dev`

Se añade `POST /auth/dev/login` con cuerpo `{ name }` (1 a 32 caracteres, normalizado a minúsculas con `[a-z0-9_-]`). La ruta solo se registra si `DEV_LOGIN=true`, así que si no está activo responde 404. Reutiliza la creación de usuario y de sesión de `completeLogin` con la identidad `("dev", name)`: mismos upsert, primer administrador, cookie y token CSRF. Aplica la comprobación de `Origin` como cualquier POST. `ProviderName` se amplía a `"google" | "github" | "dev"` solo a efectos de identidad. `/auth/:provider/login` sigue aceptando únicamente los proveedores OAuth activos. `ADMIN_IDENTITIES` acepta `dev:<nombre>` solo fuera de producción.

_Alternativa descartada:_ reutilizar `E2E_FAKE_PROVIDERS`. Sus semántica, nombres y códigos son de test, obliga a rellenar credenciales falsas y hace pasar por el flujo de redirecciones algo que en desarrollo es un formulario.

### D3. `GET /auth/providers`

Es pública y responde `{ methods: ("google" | "github" | "dev")[] }`, calculada a partir de la configuración. El cliente la llama al montar `Login`. Ante un error de red o un 5xx (incluido el 502/504 del proxy de Vite) muestra "servidor no disponible" con un botón de reintentar. Se añade al registro de rutas documentadas en `docs/api.md` (lo comprueba el test 10.3 existente).

### D4. Errores del callback por redirección

El callback responde `302` a `${PUBLIC_ORIGIN}/?authError=<código>` con códigos cerrados: `invalid_state`, `provider_error`, `provider_disabled`. Las rutas que no son de navegador (`/auth/:provider/login` con un proveedor desconocido) siguen respondiendo 404 JSON, como pide la spec existente. El cliente lee `authError`, muestra el mensaje del diccionario `i18n` y lo elimina con `history.replaceState`.

### D5. LLM desactivado mediante un proveedor nulo

Con `config.llm === null`, `index.ts` usa un `DisabledLlmProvider` que no hace E/S y rechaza con un error `unavailable` reconocible. Así se reutilizan los caminos ya probados: la traducción cae al envío directo y la estilización cae a RAW con el motivo `llm_disabled`, que se añade al conjunto de motivos de fallback y a los avisos (`notices[]`). La cuota no consume nada. Al arrancar se registra un aviso.

_Alternativa descartada:_ apuntar `LLM_BASE_URL` a un endpoint muerto (lo que sugiere hoy el README). Cada turno espera `LLM_TIMEOUT_MS`, y eso es lento y confuso.

### D6. Descubrimiento del catálogo

Una función nueva `discoverStories(storiesDir)` lista con `readdir` (sin recursión) los ficheros `/\.z[1-8]$/i` y lee el `catalog.json` opcional (`{ stories: [{ file, gameId?, title? }] }`, validado con Zod e ignorado con aviso si no es válido). Devuelve `CatalogEntryInput[]`, que pasa por el `loadCatalog` existente (realpath y cabecera). El `gameId` por defecto es el nombre sin extensión, en minúsculas, con los caracteres no `[a-z0-9-]` eliminados. Los duplicados se excluyen y se registran en el log.

La persistencia en `games` pasa de `upsert` a una actualización con `$setOnInsert` para `gameLanguage` (`pending`, `code: null`) y `saveVerb` por defecto, y `$set` solo para `title`, `storyPath` y `header`. Así se conservan las correcciones manuales y funciona la detección. Se elimina `DEV_CATALOG`. Las rutas `/dev/sessions` pasan a usar el mismo catálogo descubierto.

El `manifest.json` de `fixtures/stories/` es del script de descarga y se ignora (no es un `.z*`).

### D7. Arranque de desarrollo

- La carga de `.env` busca el fichero en `FROTZIA_ENV_FILE` si está definida y, si no, en la raíz del repositorio, resuelta desde `import.meta.url` (subiendo hasta el `package.json` con `workspaces`), y no en `cwd`.
- `npm run dev` lanza `scripts/dev.mjs`, que con `spawn` sin shell levanta `tsc -w` del servidor, `vite build --watch` del cliente y `node --watch server/dist/index.js` con `CLIENT_DIST` apuntando a `client/dist`. Así hay un solo origen (`PUBLIC_ORIGIN=http://localhost:3000`) y no hay desajustes de CSRF ni de callback OAuth entre `:5173` y `:3000`. Para HMR se documenta `npm run dev --workspace client` con `PUBLIC_ORIGIN=http://localhost:5173`, y el proxy de Vite añade `/health` y `/dev`.
- `npm run check` ejecuta `server/dist/check.js`, que reutiliza la validación (D1) y las comprobaciones de dependencias (D8) sin `listen`.

_Alternativa descartada:_ añadir `concurrently` o `tsx`. Son dependencias nuevas para algo que se resuelve con ~40 líneas y `node --watch`.

### D8. Comprobaciones de dependencias y `dfrotz` en la imagen

Antes de `listen`, se comprueba: `fs.access(DFROTZ_PATH, X_OK)`, `STORIES_DIR` legible y el número de historias válidas (si es 0 se registra un aviso, no es un error), y `connectMongo` con la comprobación de replica set existente, cuyo error pasa a llevar la indicación `rs.initiate`. Cada fallo produce una incidencia del formateador D1.

El `Dockerfile` gana una etapa `dfrotz-build` (`debian:bookworm-slim`, `git`, `make`, `gcc`) que compila Frotz con un tag fijado mediante un argumento `FROTZ_VERSION` (el mismo que se usa en `docs/dfrotz-notes.md`), con el objetivo `dumb`, y copia el binario a `/usr/local/bin/dfrotz` en la imagen final. La imagen fija `DFROTZ_PATH=/usr/local/bin/dfrotz`. En `docker-compose.yml` y `docker-compose.prod.yml` se elimina el montaje obligatorio de `${DFROTZ_PATH}`. Quien quiera usar otro binario lo monta con un override documentado. La pila E2E sigue montando el suyo para no cambiar su comportamiento.

### D9. `.env.example` para el modo local

La plantilla queda funcional sin cambios para `docker compose up`: `DEV_LOGIN=true`, OAuth y LLM vacíos con comentarios que explican cómo activarlos (incluidas las URLs de callback `${PUBLIC_ORIGIN}/auth/google/callback` y `/auth/github/callback`), y `STORIES_DIR` comentado con su valor por defecto.

## Risks / Trade-offs

- [Que el login de desarrollo se active por error en un servidor expuesto] → Se rechaza con `NODE_ENV=production`, el `Dockerfile` fija `production`, se registra un aviso visible en cada arranque y no hay contraseña que filtrar porque no es un mecanismo de seguridad.
- [Cambiar `upsert` por `$setOnInsert` deja `gameLanguage: en manual` en las bases de datos de desarrollo existentes] → Una migración idempotente al arrancar pasa a `pending` los juegos con exactamente `{ code: "en", source: "manual", confidence: 1 }` sin registro de cambio administrativo. Se documenta y también es aceptable borrar el volumen de desarrollo.
- [Compilar Frotz alarga el build de la imagen y depende de la red] → Etapa separada que Docker cachea, y versión fijada para que los builds sean reproducibles.
- [La redirección del callback cambia una respuesta de la API] → Solo la consume el navegador. Se actualizan `docs/api.md` y los tests de integración de 7.1.
- [Las deltas `ADDED` sobre capacidades aún no archivadas] → Archivar `add-frotzia-core` antes que este cambio. Si se archiva al revés, se crearían specs principales parciales.

## Migration Plan

1. Desplegar como siempre. Las instalaciones con OAuth y LLM completos no necesitan cambios.
2. Las instalaciones que montaban `dfrotz` desde el host pueden quitar `DFROTZ_PATH` del `.env`. Si lo mantienen con el override, sigue funcionando.
3. Rollback: volver a la imagen anterior. Los datos nuevos (usuarios `dev` en desarrollo, juegos descubiertos) son compatibles con el esquema existente.

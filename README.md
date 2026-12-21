# frotzia

Interfaz web de chat para jugar aventuras conversacionales (Z-machine) sobre `dfrotz`. Cada
partida es una conversación: los comandos se traducen con un LLM, la salida puede estilizarse
sin alterar los hechos del juego, y cada turno queda guardado (save Quetzal en MongoDB) para
poder reanudar, editar o deshacer.

## Características

- **Motor `dfrotz`**: un proceso por partida lanzado con `spawn` sin shell, límites globales y por
  usuario, timeouts de turno e inactividad, y control de concurrencia por versión (`409`).
- **Catálogo**: historias leídas solo desde `STORIES_DIR` (resuelto con `realpath`). Detección del
  idioma del juego y del verbo de guardado, corregibles por un administrador.
- **Saves y rollback**: un save Quetzal por turno, validado contra la cabecera IFhd antes de
  restaurar. Rehidratación automática tras reiniciar el servidor, edición de turnos y `/deshacer`.
- **Capa LLM intercambiable** (API compatible con OpenAI): traducción de entrada con
  desambiguación, estilización con glosario, caché LRU, límites por usuario y presupuesto diario.
  Si el LLM falla o la validación de hechos no pasa, el turno se entrega en crudo (`RAW`) con aviso.
- **Autenticación**: OAuth con Google y GitHub, sesiones en cookie `httpOnly`, protección CSRF.
  El primer usuario en iniciar sesión en una instalación limpia es administrador.
- **API HTTP y cliente web**: Fastify con validación Zod, streaming opcional por SSE y cliente
  React + Vite con interfaz en seis idiomas. Documentación de la API en [docs/api.md](docs/api.md).

## Requisitos

- **Docker** y **Docker Compose** (MongoDB en replica set y servidor). La imagen compila `dfrotz`
  (Frotz 2.55, objetivo `dumb`), así que con Docker no hace falta nada más.
- Para el modo local sin Docker: **Node.js** `>= 22`, npm, una MongoDB en replica set y un `dfrotz`
  ejecutable en el host (`DFROTZ_PATH`).
- Historias Z-machine (`.z1` a `.z8`) en un directorio (`STORIES_DIR`). Para pruebas,
  `npm run fixtures` descarga las de [fixtures/stories/](fixtures/stories/) con comprobación de hash.
- Para iniciar sesión, **una** de estas opciones: un par OAuth completo (Google o GitHub) o
  `DEV_LOGIN=true` (solo fuera de producción; ver más abajo). El LLM es opcional.

### Historias: `catalog.json`

El directorio de historias puede incluir un `catalog.json` que configura cada historia. Si no
existe, el `gameId` se deriva del nombre del fichero y el título es ese nombre sin extensión.

```json
{
  "stories": [
    { "file": "Advent.z5" },
    { "file": "PuebloFantasma.z5", "introInputs": ["j"] },
    { "file": "Aisle.z5", "introInputs": [" "], "saves": false }
  ]
}
```

| Clave         | Tipo       | Por defecto          | Qué hace                                                                                    |
| ------------- | ---------- | -------------------- | ------------------------------------------------------------------------------------------- |
| `file`        | `string`   | —                    | Nombre del fichero de la historia dentro de `STORIES_DIR`.                                  |
| `gameId`      | `string`   | derivado del nombre  | Identificador de la partida (`[a-z0-9-]`).                                                  |
| `title`       | `string`   | nombre sin extensión | Título que se ve en la interfaz.                                                            |
| `introInputs` | `string[]` | `[]`                 | Entradas que el servidor envía al juego tras la introducción y antes de guardar el turno 0. |
| `saves`       | `boolean`  | `true`               | `false` si el juego no admite guardado: se juega sin saves.                                 |

**`introInputs`**: algunos juegos no empiezan en un prompt de juego, sino en un menú o piden una
pulsación para continuar. Cada entrada es una línea que se envía al intérprete, en orden; la
cadena vacía `""` es una pulsación (Enter sin teclas). El turno 0 muestra la salida de esta
secuencia: la escena de inicio, no el menú previo. Si el juego no llega a un prompt donde el
guardado funcione, la preparación falla con `intro_not_reached`: la partida queda en estado
`failed` con ese `statusError` (el stream de introducción informa el error con estado 422) y el
motivo queda en el log del servidor. Límites: hasta 10 entradas, de 200 caracteres cada una y sin
saltos de línea. Una entrada inválida deja esa historia fuera del catálogo.

**`saves: false`**: la partida se juega sin guardar. La creación y los turnos no escriben saves, la
edición de mensajes (rollback) responde 422 `save_unavailable`, y si el proceso se pierde la
partida termina en lugar de rehidratarse. La interfaz avisa antes de crearla, muestra un aviso
permanente en la conversación y oculta el icono de editar.

**Permisos del manifiesto**: el proceso del servidor debe poder leer `catalog.json`. Si el fichero
existe pero no se puede leer (por ejemplo con permisos `600` y un servidor que corre como otro
usuario), el catálogo se forma con los valores por defecto y el arranque registra el aviso
`catálogo: catalog.json: no se puede leer (EACCES)...`. Ese aviso del log es la pista de que la
partida fallará con `intro_not_reached`. El manifiesto se lee solo al arrancar: cambiarlo exige
reiniciar el servidor.

## Estructura

```text
server/          Backend Node.js + TypeScript (Fastify, MongoDB, dfrotz, LLM)
client/          Frontend web (Vite + React)
e2e/             Tests E2E con Playwright y LLM simulado
docs/            Documentación de la API y notas de dfrotz
openspec/        Especificaciones y cambios OpenSpec
Dockerfile                  Imagen de producción (servidor + cliente compilado)
docker-compose.yml          Desarrollo: MongoDB + servidor
docker-compose.prod.yml     Producción: MongoDB + servidor, sin puertos internos expuestos
docker-compose.e2e.yml      Pila de pruebas E2E (OAuth y LLM simulados, valores de prueba)
.env.example                Plantilla de configuración
```

## Configuración

```bash
cp .env.example .env
```

Variables principales (la lista completa está en `.env.example` y `server/src/config.ts`):

- **Red**: `PORT`, `HOST_PORT`, `PUBLIC_ORIGIN` (URL pública exacta; se usa en OAuth y en la
  comprobación de `Origin`).
- **MongoDB**: `MONGODB_URI` (replica set `rs0`), `MONGODB_DB`. Con compose se sobrescribe con el
  servicio `mongodb`.
- **Historias y dfrotz**: `STORIES_DIR`, `DFROTZ_PATH`, `SAVE_TMP_DIR`.
- **OAuth**: `OAUTH_GOOGLE_CLIENT_ID/SECRET`, `OAUTH_GITHUB_CLIENT_ID/SECRET`, `SESSION_TTL_DAYS`,
  `ADMIN_IDENTITIES` (lista `provider:externalId` opcional).
- **LLM**: `LLM_PROVIDER` (`openai` por defecto, o `ollama`), `LLM_BASE_URL`, `LLM_MODEL`,
  `LLM_API_KEY` (obligatoria con `openai`; vacía con `ollama`), `LLM_TIMEOUT_MS`,
  `LLM_REQUESTS_PER_MINUTE`, `LLM_DAILY_TOKEN_BUDGET`.
- **Límites de runtime**: `MAX_INPUT_CHARS`, `TURN_TIMEOUT_MS`, `MAX_PROCESSES_GLOBAL`,
  `MAX_PROCESSES_PER_USER`, entre otras.
- **Observabilidad**: `LOG_LEVEL` (nivel de log del servidor; por defecto `info`). Las respuestas
  exponen `X-Request-Id` para correlacionar las líneas de log de cada petición.

Obligatorio para arrancar el servidor (si falta, la app no inicia y el log indica la variable y cómo
corregirla):

- **Inicio de sesión**: un par completo `OAUTH_GOOGLE_CLIENT_ID/SECRET` o
  `OAUTH_GITHUB_CLIENT_ID/SECRET`, o `DEV_LOGIN=true` fuera de producción. Un par a medias se rechaza.
- **`PUBLIC_ORIGIN`**: la dirección exacta que escribes en el navegador (con protocolo y puerto).
- **`STORIES_DIR`** fuera de desarrollo. En modo local sin definirla se usa `fixtures/stories`.
- **`DFROTZ_PATH`** en modo local (en Docker lo fija la imagen).

Opcional: la capa LLM. Si `LLM_BASE_URL` y `LLM_MODEL` están vacías (y `LLM_API_KEY` con `openai`), los
comandos se envían tal cual y la salida llega en crudo (`RAW`) con un aviso. No hace falta ningún endpoint.

Para usar un Ollama en un servidor de la LAN sin clave, en `.env`:

```
LLM_PROVIDER=ollama
LLM_BASE_URL=http://192.168.1.10:11434
LLM_MODEL=gemma4:e2b
LLM_API_KEY=
```

Si frotzia y Ollama están en la misma máquina (sin docker compose), usa `http://127.0.0.1:11434`. Con
docker compose, `127.0.0.1` es el propio contenedor del servidor: usa `host.docker.internal` o la IP
del host en la red (p. ej. `http://192.168.1.10:11434`). Si Ollama no responde o el modelo no está
descargado, el arranque y `npm run check` muestran un aviso y la app sigue funcionando en modo RAW.

El fichero `.env` nunca se sube al repositorio. Las credenciales deben vivir solo en el servidor.

### Primer arranque (modo local con Docker)

1. `cp .env.example .env`
2. Deja `DEV_LOGIN=true` y `NODE_ENV=development`. No pongas `NODE_ENV=production` con login de desarrollo.
3. `docker compose up -d --build`
4. Abre `http://localhost:3000` y entra con cualquier nombre (`[a-z0-9_-]`, hasta 32 caracteres).
   El primer usuario que inicia sesión queda como administrador.

Para comprobar la configuración sin arrancar el servidor: `npm run check` (requiere `npm install` y
una `DFROTZ_PATH` válida).

### OAuth: crear las aplicaciones

Usa `PUBLIC_ORIGIN` como base de las URLs de callback:

- **GitHub** (Settings → Developer settings → OAuth Apps): callback
  `${PUBLIC_ORIGIN}/auth/github/callback`.
- **Google** (Google Cloud Console → Credenciales → ID de cliente OAuth, tipo "Aplicación web"):
  redirect `${PUBLIC_ORIGIN}/auth/google/callback`. Google solo acepta `http://` en `localhost`; en
  otra dirección necesitas HTTPS.

Copia el Client ID y el secreto en `.env`. Mientras la app de Google esté en modo "Pruebas", solo
entran los usuarios de prueba.

## Arranque con Docker

### Desarrollo

```bash
docker compose up -d --build
docker compose exec mongodb mongosh --quiet --eval "rs.status().ok"   # debe devolver 1
docker compose exec app dfrotz -v
```

Abre `http://localhost:${HOST_PORT:-3000}`. En desarrollo (`NODE_ENV=development`) también existen
rutas `/dev` sin autenticación; no se activan en producción.

**Usar tu propio `dfrotz`:** crea `docker-compose.override.yml` junto al compose (Docker lo carga
solo) con el montaje del binario del host:

```yaml
services:
  app:
    volumes:
      - /ruta/a/tu/dfrotz:/usr/local/bin/dfrotz:ro
```

### Producción

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

- Usa el `.env` de producción. `NODE_ENV=production` se fuerza en el compose.
- MongoDB no publica ningún puerto; solo es accesible desde la red interna de compose.
- Los datos viven en el volumen `mongo-data`. Las historias se montan desde `STORIES_DIR`
  (obligatoria) con escritura: la curaduría de descripciones y la importación IFDB graban
  `catalog.json` (y descargas `.z5`) en él; el directorio del host debe permitir escribir al
  usuario `node` (uid 1000) del contenedor. `dfrotz` va dentro de la imagen.
- El primer usuario que inicie sesión en una instalación limpia queda como administrador.

Comprobaciones tras el arranque:

```bash
docker compose -f docker-compose.prod.yml ps        # app debe estar "healthy"
curl -fsS http://localhost:${HOST_PORT:-3000}/health
```

## Desarrollo local sin Docker

```bash
npm install
npm run fixtures          # historias de prueba en fixtures/stories/
npm run check             # comprueba configuración, dfrotz, historias y MongoDB sin arrancar
npm run dev               # compila, vigila servidor y cliente, y arranca en http://localhost:3000
npm run lint
npm run format:check      # hoy falla en openspec/ (ficheros sin formatear, deuda conocida)
```

`npm run dev` necesita en `.env` (o en `FROTZIA_ENV_FILE`) una `MONGODB_URI` con replica set, una
`DFROTZ_PATH` válida y un método de inicio de sesión (`DEV_LOGIN=true` o un par OAuth). Los cambios
en `server/src` reinician el servidor; los de `client/src` se recompilan y basta con recargar.
Para HMR del cliente, con `npm run dev` ya en marcha, ejecuta en otra terminal
`npm run dev --workspace client` con `PUBLIC_ORIGIN=http://localhost:5173` en `.env`; Vite reenvía
la API al servidor del puerto 3000.

## Tests

```bash
npm test
```

Ejecuta los tests de servidor y cliente. Los tests que necesitan `dfrotz` o una historia se saltan
si no están disponibles (`DFROTZ_PATH` y `fixtures/stories/`). Para ver todos ejecutados, usa la
suite dentro de un contenedor con `dfrotz` montado.

### Tests E2E (Playwright)

La pila `docker-compose.e2e.yml` levanta MongoDB, el servidor con **OAuth simulado** (la
variable `E2E_FAKE_PROVIDERS=true`, que la configuración rechaza con `NODE_ENV=production`), un
LLM simulado ([e2e/fake-llm/server.mjs](e2e/fake-llm/server.mjs)) y `dfrotz` real. No usa `.env`.

```bash
# 1. Levantar la pila
docker compose -p frotzia-e2e -f docker-compose.e2e.yml up -d --build

# 2. Fase 1: login, partida, turnos, edición, /deshacer y streaming
docker run --rm --network frotzia-e2e_default -e BASE_URL=http://app:3000 \
  -v "$PWD:/work" -w /work mcr.microsoft.com/playwright:v1.49.1-noble \
  sh -c "npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts --grep @phase1"

# 3. Reinicio del servidor (la partida debe sobrevivir)
docker compose -p frotzia-e2e -f docker-compose.e2e.yml restart app

# 4. Fase 2: la partida sigue y continúa desde el último save
docker run --rm --network frotzia-e2e_default -e BASE_URL=http://app:3000 \
  -v "$PWD:/work" -w /work mcr.microsoft.com/playwright:v1.49.1-noble \
  sh -c "npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts --grep @phase2"

# 5. Apagar
docker compose -p frotzia-e2e -f docker-compose.e2e.yml down -v
```

Los puertos y la carpeta de historias pueden cambiarse con `E2E_PORT` y `E2E_STORIES`. El `dfrotz`
que usa la pila es el de la imagen; no se monta ningún ejecutable del host.

#### Smoke de modo local (`@smoke`)

Comprueba el modo local con la pila normal (`docker compose up`) y el `.env.example` sin modificar:
login de desarrollo, catálogo, nueva partida y un turno con aviso RAW (sin LLM). `BASE_URL` debe
coincidir con `PUBLIC_ORIGIN`, porque el servidor rechaza con 403 (`csrf`) las peticiones de login
cuyo `Origin` no coincide. Con el `.env.example` (`PUBLIC_ORIGIN=http://localhost:3000`) hay que usar
la red del host:

```bash
docker run --rm --network host -e BASE_URL=http://localhost:3000 \
  -v "$PWD:/work" -w /work mcr.microsoft.com/playwright:v1.49.1-noble \
  sh -c "npm ci --no-audit --no-fund && npx playwright test -c e2e/playwright.config.ts --grep @smoke"
```

## Validación OpenSpec

```bash
openspec validate add-frotzia-core --strict
```

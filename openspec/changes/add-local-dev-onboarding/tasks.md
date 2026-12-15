# Tasks

## 1. Configuración y diagnóstico

- [x] 1.1 Reestructurar `loadConfig` en validación de formato más comprobación de grupos (D1): OAuth por proveedor, LLM opcional, al menos un método de login, `DEV_LOGIN` y `E2E_FAKE_PROVIDERS` rechazados en producción, `STORIES_DIR` por defecto en desarrollo; verificar con tests unitarios cada escenario de `runtime-config` (par incompleto, solo GitHub, sin métodos, LLM parcial, LLM ausente)
- [x] 1.2 Implementar incidencias estructuradas `{ variable, problem, hint }` y un formateador único que nunca imprime valores; verificar con un test que un secreto con valor no aparece en la salida y que varias incidencias salen en un solo mensaje
- [x] 1.3 Cargar `.env` desde `FROTZIA_ENV_FILE` o desde la raíz del repositorio con independencia de `cwd` (D7); verificar con un test que arrancar desde `server/` lee el `.env` de la raíz
- [x] 1.4 Implementar las comprobaciones de dependencias antes de `listen` (D8: `dfrotz` ejecutable, `STORIES_DIR` legible, replica set con indicación `rs.initiate`); verificar con tests de `dfrotz` ausente, MongoDB sin replica set y directorio vacío (solo aviso)
- [x] 1.5 Añadir `server/src/check.ts` y el script raíz `npm run check` con el resumen de métodos de login, estado del LLM y número de historias; verificar que termina con código 0 con una configuración válida y distinto de 0 con una inválida

## 2. Autenticación

- [x] 2.1 Hacer que `createOAuthProviders` y `/auth/:provider/login` usen solo los proveedores activos; verificar con tests de integración que un proveedor sin credenciales responde 404
- [x] 2.2 Implementar `GET /auth/providers` (D3) y verificar que con GitHub y el login de desarrollo activos devuelve exactamente `github` y `dev`, y que la respuesta no contiene ids de cliente ni secretos
- [x] 2.3 Implementar `POST /auth/dev/login` (D2) reutilizando la creación de usuario y sesión, con validación del nombre y la comprobación de `Origin`; verificar con tests de integración el login correcto, la reutilización del usuario, el 400 por nombre inválido, el 404 si está desactivado y que el primer usuario `dev` queda como administrador
- [x] 2.4 Admitir `dev:<nombre>` en `ADMIN_IDENTITIES` solo fuera de producción; verificar con tests de configuración
- [x] 2.5 Cambiar los errores del callback a una redirección `/?authError=<código>` (D4); actualizar los tests de 7.1 y verificar `invalid_state`, `provider_error` y que no se crea sesión
- [x] 2.6 Documentar `GET /auth/providers`, `POST /auth/dev/login` y la redirección del callback en `docs/api.md`; verificar que pasa el test de coincidencia entre rutas documentadas y registradas

## 3. LLM opcional

- [x] 3.1 Implementar `DisabledLlmProvider` y conectarlo en `index.ts` cuando `config.llm` es `null` (D5), con el motivo de fallback `llm_disabled` y su aviso en `notices[]`; verificar con un test de integración que un turno sin LLM envía la entrada sin traducir, entrega RAW con aviso y no hace peticiones de red
- [x] 3.2 Registrar al arrancar el aviso de traducción y estilización desactivadas; verificar con un test del arranque

## 4. Catálogo

- [x] 4.1 Implementar `discoverStories` (D6) con filtro `.z1`–`.z8`, `catalog.json` opcional validado con Zod, `gameId` derivado y exclusión de duplicados; verificar con tests los escenarios de descubrimiento de `game-catalog` (varias historias, ficheros ajenos, título del manifiesto, duplicado)
- [x] 4.2 Sustituir `DEV_CATALOG` en `index.ts` y en las rutas `/dev` por el catálogo descubierto; verificar con `fixtures/stories/` que `GET /games` devuelve `advent`, `aisle` y `pueblofantasma` sin rutas de fichero
- [x] 4.3 Cambiar la persistencia de juegos a `$setOnInsert` para `gameLanguage` y `saveVerb` y añadir la migración idempotente del `en` manual fijo; verificar con tests que una corrección manual sobrevive a un reinicio y que un juego nuevo queda `pending` y se detecta al jugarse (`PuebloFantasma` en `es`)

## 5. Cliente

- [x] 5.1 Hacer que `Login` consulte `GET /auth/providers` y muestre solo los métodos activos, con un formulario de nombre para `dev`; verificar con tests de componentes los escenarios "Solo GitHub activo" y "Login de desarrollo"
- [x] 5.2 Mostrar el aviso de servidor no disponible con reintento ante un error de red o un 5xx; verificar con un test de componentes que no se muestran botones de proveedor
- [x] 5.3 Leer y mostrar `authError` traducido y retirarlo de la URL; añadir los textos a los seis diccionarios de `i18n` y verificar con tests de componentes y con el test de completitud de diccionarios
- [x] 5.4 Mostrar el estado de catálogo vacío en la creación de partida; verificar con un test de componentes
- [x] 5.5 Añadir `/health` y `/dev` al proxy de `client/vite.config.ts` y verificar que `npm run build --workspace client` pasa

## 6. Entorno de desarrollo y despliegue

- [x] 6.1 Añadir la etapa `dfrotz-build` al `Dockerfile` con `FROTZ_VERSION` fijada y el objetivo `dumb` (D8), y fijar `DFROTZ_PATH` en la imagen; verificar con `docker build` y `docker run --rm frotzia:local dfrotz -v`
- [x] 6.2 Quitar el montaje obligatorio de `dfrotz` de `docker-compose.yml` y `docker-compose.prod.yml`, y documentar el override para montar uno propio; verificar que `docker compose config` es válido sin `DFROTZ_PATH` en `.env`
- [x] 6.3 Implementar `scripts/dev.mjs` y el script raíz `npm run dev` (D7), con `spawn` sin shell y cierre limpio de los procesos hijos; verificar manualmente que un cambio en `server/src` o en `client/src` se refleja sin reiniciar el comando
- [x] 6.4 Actualizar `.env.example` para el modo local (D9) y verificar que `cp .env.example .env && npm run check` termina con código 0 dentro del contenedor de desarrollo
- [x] 6.5 Reescribir en `README.md` la sección de primer arranque (modo local con Docker en Windows y Linux, `npm run dev`, `npm run check`, apps OAuth con sus URLs de callback, LLM opcional) y retirar la recomendación del endpoint LLM muerto; verificar siguiendo los pasos desde un clon limpio

## 7. Integración

- [x] 7.1 Añadir un smoke test E2E con Playwright en modo local (login de desarrollo, sin LLM ni OAuth): login, catálogo con las historias de `fixtures/stories/`, crear partida, un turno con aviso RAW; verificar que pasa contra `docker compose up` con el `.env.example` sin modificar
- [x] 7.2 Ejecutar `npm run build`, `npm run lint`, `npm test` y la E2E existente (fases 1 y 2) y verificar que siguen pasando
- [x] 7.3 Ejecutar `openspec validate add-local-dev-onboarding --strict` y verificar que no hay errores ni avisos

## Workflow follow-up

- Archivar `add-frotzia-core` antes que este cambio, para que `openspec/specs/` contenga las capacidades a las que se añaden requisitos.
- Archivar `add-local-dev-onboarding` después de la revisión y comprobar que `openspec/specs/runtime-config/spec.md` se ha creado.

# Proposal

## Why

Tras completar `add-frotzia-core` la aplicación solo funciona dentro de la pila E2E. Con un `.env` de desarrollo el servidor no arranca: exige credenciales de Google **y** de GitHub, un LLM y rutas de `dfrotz` e historias. El cliente muestra entonces la pantalla de login y, al pulsar un proveedor, la petición falla sin explicar por qué. Además, el catálogo está fijado en código a `Advent.z5` con idioma `en` manual, y en Windows no existe un `dfrotz` de Linux que montar desde el host. Falta el camino para pasar de un clon limpio a jugar una partida.

## What Changes

- **Configuración tolerante y explicada**: cada proveedor OAuth pasa a ser opcional (par id/secreto completo o ausente), el LLM pasa a ser opcional y se exige al menos un método de inicio de sesión. Si la configuración es inválida, el arranque falla con mensajes que nombran la variable, el problema y cómo arreglarlo, sin imprimir secretos.
- **Comprobaciones al arrancar**: `dfrotz` ejecutable, directorio de historias legible con al menos una historia válida y MongoDB en replica set, con diagnósticos accionables.
- **Comando de diagnóstico** (`npm run check`) que valida `.env` y dependencias sin arrancar el servidor.
- **Login de desarrollo** (`DEV_LOGIN=true`): permite entrar sin proveedores externos con `NODE_ENV=development`. La configuración lo rechaza en producción.
- **Métodos de login publicados**: un endpoint público lista los métodos activos. La pantalla de login muestra solo esos, avisa si el servidor no responde y muestra los errores del flujo OAuth traducidos, en lugar de JSON crudo.
- **Catálogo real**: las historias se descubren en `STORIES_DIR` (ficheros `.z1`–`.z8`, con manifiesto opcional `catalog.json` para títulos). Se elimina el catálogo fijo de desarrollo, se conecta la detección de `gameLanguage` en lugar del `en` manual fijo y no se sobrescriben las correcciones manuales al reiniciar.
- **Catálogo vacío**: el cliente explica que no hay historias disponibles, en lugar de mostrar una lista vacía.
- **Entorno de desarrollo de un solo paso**: `npm run dev`, carga de `.env` desde la raíz del repositorio con independencia del directorio de trabajo, imagen Docker que incluye un `dfrotz` compilado con versión fijada (válida en Windows con Docker Desktop), `.env.example` listo para el modo local y una guía de primer arranque en el README (incluidas las apps OAuth y sus URLs de callback).
- **Smoke test** de punta a punta en modo local: login de desarrollo, catálogo, crear partida y jugar un turno sin LLM.

## Capabilities

### New Capabilities

- `runtime-config`: validación y diagnóstico de la configuración y las dependencias al arrancar, métodos de login opcionales, LLM opcional y comando de comprobación.

### Modified Capabilities

Las tres capacidades siguientes las define `add-frotzia-core`, que todavía no está archivado (`openspec/specs/` está vacío). Por eso este cambio solo **añade** requisitos (`ADDED`) y no modifica los existentes. `add-frotzia-core` debe archivarse antes que este cambio.

- `user-auth`: login de desarrollo, publicación de los métodos de login disponibles y errores del flujo de login comprensibles.
- `game-catalog`: descubrimiento de historias en el directorio configurado y conservación del estado del juego entre arranques.
- `chat-interface`: pantalla de login según los métodos disponibles, aviso de errores de login y de servidor no disponible, y estado de catálogo vacío.

## Impact

- **Servidor**: `server/src/config.ts`, `server/src/index.ts` (carga de `.env`, catálogo, LLM opcional), `server/src/auth/oauth.ts`, `server/src/auth/login.ts`, `server/src/web/auth-routes.ts`, `server/src/game/catalog.ts` (descubrimiento), `server/src/llm/` (proveedor desactivado), y un script nuevo de comprobación.
- **Cliente**: `client/src/components/Login.tsx`, `client/src/App.tsx`, `client/src/components/GameList.tsx`, `client/src/api.ts`, `client/src/i18n.ts`.
- **API**: nuevos `GET /auth/providers` y `POST /auth/dev/login`. El callback OAuth redirige con `authError` en lugar de responder JSON. Hay que actualizarlo en `docs/api.md`.
- **Infraestructura**: `Dockerfile` (etapa que compila `dfrotz`), `docker-compose.yml`, `docker-compose.prod.yml`, `.env.example`, `package.json` (scripts `dev` y `check`), `README.md`.
- **Compatibilidad**: las instalaciones con los cuatro valores OAuth y el LLM configurados siguen funcionando igual. `ADMIN_IDENTITIES` acepta además el proveedor `dev` solo en desarrollo.
- **Tests**: unitarios de configuración y descubrimiento, integración de rutas de auth, componentes del cliente y un smoke test E2E en modo local.

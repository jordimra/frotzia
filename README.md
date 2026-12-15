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

- **Node.js** `>= 22` y npm (desarrollo local).
- **Docker** y **Docker Compose** (MongoDB en replica set y despliegue).
- **`dfrotz`** para Linux en el host. La imagen no lo compila: se monta desde el host.
- Una o varias historias Z-machine en un directorio (`STORIES_DIR`). Para pruebas, `npm run fixtures`
  descarga las de [fixtures/stories/](fixtures/stories/) con comprobación de hash.
- Credenciales OAuth de Google y/o GitHub.
- Endpoint y clave de una API compatible con OpenAI.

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
- **LLM**: `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`, `LLM_TIMEOUT_MS`, `LLM_REQUESTS_PER_MINUTE`,
  `LLM_DAILY_TOKEN_BUDGET`.
- **Límites de runtime**: `MAX_INPUT_CHARS`, `TURN_TIMEOUT_MS`, `MAX_PROCESSES_GLOBAL`,
  `MAX_PROCESSES_PER_USER`, entre otras.

Obligatorias para arrancar el servidor (si están vacías, la app no inicia y lo indica en los logs):
`OAUTH_GOOGLE_CLIENT_ID`, `OAUTH_GOOGLE_CLIENT_SECRET`, `OAUTH_GITHUB_CLIENT_ID`,
`OAUTH_GITHUB_CLIENT_SECRET`, `LLM_BASE_URL` (debe empezar por `http://` o `https://`), `LLM_MODEL`
y `LLM_API_KEY`. Si no tienes LLM, apunta `LLM_BASE_URL` a un endpoint que no responda: el juego
funciona en crudo (`RAW`) con aviso.

El fichero `.env` nunca se sube al repositorio. Las credenciales deben vivir solo en el servidor.

## Arranque con Docker

### Desarrollo

```bash
docker compose up -d --build
docker compose exec mongodb mongosh --quiet --eval "rs.status().ok"   # debe devolver 1
docker compose exec app dfrotz -v
```

Abre `http://localhost:${HOST_PORT:-3000}`. En desarrollo (`NODE_ENV=development`) también existen
rutas `/dev` sin autenticación; no se activan en producción.

### Producción

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

- Usa el `.env` de producción. `NODE_ENV=production` se fuerza en el compose.
- MongoDB no publica ningún puerto; solo es accesible desde la red interna de compose.
- Los datos viven en el volumen `mongo-data`. Las historias y `dfrotz` se montan en solo lectura
  desde `STORIES_DIR` y `DFROTZ_PATH`.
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
npm run build             # servidor y cliente
npm run lint
npm run format:check      # hoy falla en openspec/ (9 ficheros sin formatear, deuda conocida)
```

El servidor necesita una MongoDB en replica set accesible en `MONGODB_URI`, y `dfrotz` en
`DFROTZ_PATH`. Para compilar el cliente servido por el propio servidor, define `CLIENT_DIST` con la
ruta absoluta de `client/dist`.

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

Los puertos y la historia pueden cambiarse con `E2E_PORT`, `E2E_STORIES` y `E2E_DFROTZ`.

## Validación OpenSpec

```bash
openspec validate add-frotzia-core --strict
```

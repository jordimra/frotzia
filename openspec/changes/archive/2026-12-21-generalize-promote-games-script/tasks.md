# Tasks

## 1. Descubrimiento dinámico de historias

- [x] 1.1 Sustituir las ~65 líneas `cp -n` hardcoded por descubrimiento dinámico de ficheros `.z1`–`.z8` en subdirectorios del directorio de trabajo (`find` + `cp -n`), con aviso explícito y omisión (sin sobrescribir) en colisiones de nombre base entre subdirectorios. Verificación: ejecución sobre un directorio de pruebas con historias anidadas copia todas las esperadas y una segunda ejecución es no-op (idempotente).
- [x] 1.2 No sobrescribir un `catalog.json` existente: solo crearlo si falta, con las entradas mínimas descubiertas; no pisar entradas ni campos curados (descripción, `introInputs`, `title`) gestionados desde la administración o el importador IFDB. Verificación: con un `catalog.json` previo presente, el script lo deja byte a byte idéntico; sin él, crea uno válido parseable por el catálogo del servidor.

## 2. Resolución del contenedor

- [x] 2.1 Resolver el contenedor de la aplicación vía `docker compose ps -q <servicio>` en el directorio de compose (con variable `CONTAINER` para sobreescribir), en lugar del nombre fijo `frotzia-app-1`; si no se puede resolver, avisar y salir sin reiniciar nada. Verificación: el script funciona con la pila E2E (`docker compose -f docker-compose.e2e.yml`, nombre de proyecto distinto de `frotzia`) y reinicia el contenedor correcto.

## 3. Verificación integral

- [x] 3.1 Ejecutar el script contra la pila E2E y comprobar que el catálogo se recarga y los juegos promovidos aparecen en `GET /games`. Verificación: historiales promocionados listados por la API; `sh -n promote-games.sh` (sintaxis) sin errores y revisión de los comentarios operacionales del script.

## Workflow follow-up

- Commit y push: solo artefactos OpenSpec; `promote-games.sh` queda excluido de git (`.git/info/exclude`, script operacional local). No afecta a la imagen ni al build.
- Tarea 3.1 ejecutada el 2026-12-21 en el servidor vía ssh (autorizado explícitamente por el usuario, excepción puntual a la regla de no-ssh de AGENTS.md): pila E2E aislada con proyecto compose propio (`frotzia-e2e-promote`), historias de prueba en `/tmp/e2e-promote` y limpieza posterior (contenedores, volúmenes e imagen `frotzia:e2e` eliminados; producción intacta). `GET /games` listó los juegos promovidos (`advent`, `aisle`, `colision`) tras el reinicio; segunda ejecución idempotente y aviso de colisión verificados en el servidor (dash).
- La copia operacional del servidor (`/opt/frotzia/promote-games.sh`) se actualizó a la versión nueva (la anterior sobrescribía `catalog.json` en cada ejecución); el próximo despliegue la sincronizaría igualmente vía tar.
- Archivar el cambio cuando el usuario lo confirme.

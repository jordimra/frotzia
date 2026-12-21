# Proposal

## Why

`promote-games.sh` es un script operacional frágil: ~65 líneas `cp -n` con rutas relativas hardcoded que se rompen al añadir juegos o reorganizar directorios; un `catalog.json` fijo que se sobrescribe en cada ejecución —pudiendo destructurar la curaduría gestionada por el administrador (el endpoint `PATCH /admin/games/:gameId/description` y el importador IFDB escriben ese mismo manifiesto, y `catalog-sync` conserva las correcciones manuales)—; y un reinicio con nombre de contenedor fijo `frotzia-app-1`, que se rompe si cambia el nombre del proyecto de compose.

## What Changes

- Descubrimiento dinámico de historias `.z1`–`.z8` en subdirectorios (`find` + `cp -n`), con aviso explícito y omisión en colisiones de nombre base entre subdirectorios (nunca sobrescribir).
- No sobrescribir un `catalog.json` existente: solo crearlo si falta (y, de crearse, incluir las entradas de catálogo ya conocidas sin pisar campos curados).
- Resolución del contenedor vía `docker compose ps -q <servicio>` en el directorio de compose (o variable `CONTAINER` configurable), en lugar del nombre fijo.
- Mantener idempotencia (`set -e`, `cp -n`) y la documentación operacional en los comentarios del script.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

(ninguna: herramienta operacional fuera de la aplicación; el cambio declara `skip_specs: true`.)

## Impact

- **Repositorio**: solo `promote-games.sh`. Sin cambios en código de servidor ni cliente.
- **Operaciones**: el script sigue ejecutándose como root sobre el directorio de almacenamiento; el procedimiento no cambia más allá de lo anterior.

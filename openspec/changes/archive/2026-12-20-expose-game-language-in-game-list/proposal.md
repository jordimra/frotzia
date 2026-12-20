# Proposal

## Why

La spec `game-catalog` («Listado del catálogo») exige que `GET /games` exponga el `gameLanguage` y el estado de confirmación de cada juego, pero la implementación nunca los ha incluido. A la inversa, la implementación expone `savesSupported` (añadido en `f78f5c3`) sin que la spec lo documente. La divergencia es bilateral y hay que alinear spec e implementación en una sola dirección.

## What Changes

- `GET /games` añade por juego: `gameLanguage` (código ISO 639-1 o `null` si no se conoce) y `languageStatus` (`"confirmed"` o `"pending"`), cumpliendo la spec vigente.
- La spec `game-catalog` se actualiza (delta) para documentar también `savesSupported`, que ya existe en la implementación.
- `docs/api.md` se actualiza con la nueva forma del listado.
- Sin cambios en el cliente: `GameList.tsx` no consume el idioma por ahora (la visibilidad por partida ya la cubre el cambio `show-effective-game-language-on-auto`).

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `game-catalog`: «Listado del catálogo» — el listado expone además `savesSupported`, `gameLanguage` y estado de confirmación.

## Impact

- `server/src/web/game-routes.ts`: `GET /games` añade los dos campos desde el documento del catálogo (`gameLanguage.code` y `status`).
- `docs/api.md`: sección `GET /games`.
- Tests de integración en `server/test/game-routes.integration.test.ts`.
- Sin cambios de persistencia ni de base de datos; sin cambios en los contratos de partida ni de turno.

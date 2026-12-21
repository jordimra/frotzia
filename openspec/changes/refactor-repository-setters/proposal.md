# Proposal

## Why

`server/src/store/repositories.ts` (754 líneas) repite el mismo patrón `updateOne({ _id }, { $set: { campo: valor } })` en más de diez métodos: siete setters monótonos de `playSessions` (`setPlayerLanguage`, `setGameLanguage`, `setStyling`, `setNormalization`, `setPinned`, `setArchived`, `setCustomTitle`, líneas 467-497), más `touch`, `setFinished`, `setStatus`, `users.setUiLanguage`/`setAdmin` y `games.setDisabled`. Además, la guarda de versión optimista (`updateOne({_id, version})` + `VersionConflictError`) está duplicada entre `advanceVersion` (508-520) y `replaceHistoryWithBase` (654-659), donde esta última la inlinea en vez de reutilizarla.

## What Changes

- Genérico interno `setField` tipado por colección y campo, usado por los setters monótonos; las firmas públicas de los métodos y su comportamiento no cambian.
- Helper compartido de guarda de versión para actualizaciones optimistas: `advanceVersion` y `replaceHistoryWithBase` delegan en él.
- Sin cambios de API ni de esquema de MongoDB.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

(ninguna: refactor puro; el cambio declara `skip_specs: true`.)

## Impact

- **Servidor**: solo `server/src/store/repositories.ts`.
- **Tests**: `repositories.integration.test.ts` y el resto de suites deben pasar sin cambios.
- **Interacción**: provee la guarda de versión que reutiliza `refactor-game-turn-reset` (M06); conviene aplicarlo antes.

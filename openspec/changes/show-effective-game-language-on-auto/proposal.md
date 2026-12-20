# Proposal

## Why

El selector del idioma del juego muestra «auto» aunque el idioma del juego ya se conozca (detectado o fijado manualmente), y el usuario no puede ver en qué idioma se juega realmente (p. ej. Boxman, que está en español, muestra «auto»). El idioma efectivo ya se resuelve en el servidor en cada petición (`effectiveGameLanguage`) para la traducción, la estilización y el aviso de salida RAW, pero no se expone al cliente.

## What Changes

- `GET /sessions/:id` expone `effectiveGameLanguage`: el idioma efectivo de la partida (el override de la sesión si no es `auto` y, si no, el idioma del documento del juego; `null` si todavía no se conoce).
- El selector de idioma del juego dentro de la partida muestra el idioma resuelto junto a `auto` cuando la opción configurada es `auto` y el idioma efectivo es conocido (p. ej. «auto (es)»); si no se conoce, sigue mostrando solo «auto». El idioma efectivo se muestra aunque no pertenezca a la lista de la interfaz.
- La semántica de `auto` no cambia: sigue seleccionada, no se persiste nada y la partida continúa siguiendo al juego (correcciones manuales y reevaluación de la detección).
- No se toca el diálogo de nueva partida (el listado del catálogo no expone el idioma del juego) ni el selector de idioma de escritura.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: requisito nuevo «Visibilidad del idioma efectivo en el selector del juego» — con la opción en `auto`, el selector muestra el idioma efectivo resuelto («auto (es)») cuando es conocido.

## Impact

- `server/src/web/game-routes.ts`: `GET /sessions/:id` añade el campo `effectiveGameLanguage` (reutiliza `effectiveGameLanguage`, ya calculado en esa ruta para la supresión del aviso RAW).
- `client/src/api.ts` (`SessionDetail`), `client/src/components/Conversation.tsx` (selector) y sus tests.
- Sin cambios de persistencia ni de base de datos; sin dependencias nuevas; sin cambios en los contratos de turno, intro ni ajustes.

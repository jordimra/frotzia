# Proposal

## Why

El texto de una edición de mensaje confirmada llega a dfrotz sin resolver: la ruta de edición reenvía el texto crudo (`body.data.input` → `editTurn` → `runTurn`), mientras que la entrada normal pasa por `resolveInput` (saneamiento, traducción al `gameLanguage` con el LLM y desambiguación). En una partida cuyo `playerLanguage` difiere del `gameLanguage` del juego, lo que el usuario escriba al editar se envía en su idioma y el parser del juego no lo entiende.

## What Changes

- Servidor: la ruta de edición resuelve la entrada con `resolveInput` (las mismas opciones que la entrada normal: `playerLanguage` de la partida, `gameLanguage` del juego, umbral efectivo y traductor con cupo) antes de aplicar el rollback. Lo que se reejecuta es el comando resuelto, no el texto crudo; los avisos de resolución (p. ej. `game_language_unknown`) se añaden a la respuesta.
- Servidor: una entrada editada rechazada responde con el mismo mapeo de estados que la normal (429 límite, 422 fallo/resultado inválido, 400 saneamiento), en JSON y como evento `error` del SSE de edición. Una entrada editada ambigua responde 200 con desambiguación (JSON) o `final` con el cuerpo de desambiguación (SSE), igual que el turno normal, y la edición no se aplica: no hay rollback ni turno reejecutado.
- Cliente: el resultado de la edición pasa a ser unión `EditResult | ClarifyResult`; `confirmEdit` muestra las alternativas cuando la resolución pide desambiguación (sin recargar, la partida no cambió) y libera el spinner.
- Delta de spec: «Resolución de la entrada editada» (ADDED) en `input-translation`.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `input-translation`: nueva entrada de requisito que somete la edición confirmada a la misma resolución que una entrada normal, con desambiguación sin aplicar la edición.

## Impact

- `server/src/web/game-routes.ts` (la ruta de edición resuelve la entrada antes del rollback; `runEdit` recibe el comando resuelto y los avisos).
- `client/src/api.ts` (tipo del resultado de edición), `client/src/components/Conversation.tsx` (`confirmEdit` con desambiguación), `client/src/i18n.ts` (sin claves nuevas: la desambiguación ya tiene las suyas).
- Tests: rutas de edición sin dfrotz (desambiguación y rechazos, que no llegan al proceso), suite dfrotz gateada (edición traducida se reejecuta), `Conversation.test.tsx` y `api.test.ts` (cliente).
- Sin cambios en dependencias ni en contratos más allá del cuerpo de respuesta de edición (la desambiguación ya es un cuerpo conocido del turno normal).

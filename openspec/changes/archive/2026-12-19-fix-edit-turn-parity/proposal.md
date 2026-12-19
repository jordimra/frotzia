# Proposal

## Why

El flujo de edición de mensajes (rollback + reejecución del turno) no tiene la paridad que tiene el turno normal en tres frentes: la respuesta reejecutada no se estiliza (la ruta de edición no pasa las deps de estilización al orquestador, así que se persiste en crudo sin aviso RAW), no puede recibirse en streaming (el endpoint es JSON plano) y la interfaz no informa el proceso: la respuesta antigua sigue visible hasta que la nueva la machaca, sin spinner.

## What Changes

- Servidor: la ruta de edición construye las deps del turno como la ruta normal (settings efectivos, `gameLanguage`, estilización con cupo) y las pasa a `editTurn` → `runTurn`, de modo que el turno reejecutado se estiliza y valida igual que cualquier turno.
- Servidor: la ruta de edición admite `stream: true` y responde SSE con el mismo protocolo que el turno (`token` durante la estilización, `turn` + `final` al terminar, `error` con su estado HTTP; replay en trozos si no hay LLM).
- Cliente: `confirmEdit` streamea la edición cuando el streaming está activo (texto provisional que sustituye el `final`) y, al confirmar, retira de la vista los turnos que se van a descartar y muestra un spinner (`role="status"`) mientras el servidor procesa; ante error, recarga y muestra el error.
- Delta de spec: «Edición de mensajes con rollback» (feedback durante el proceso) y «Streaming opcional de la salida» (la edición streamea) en `chat-interface`.

La estilización del turno editado no requiere delta de spec: `output-styling` ya exige salida estilizada «para cada turno»; es un bug de implementación contra la spec vigente. Sin cambios incompatibles (no breaking).

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: «Edición de mensajes con rollback» añade el feedback del proceso (turnos descartados retirados + spinner hasta el resultado) y el streaming de la edición; «Streaming opcional de la salida» cubre expresamente el turno reejecutado por una edición.

## Impact

- `server/src/game/rollback.ts` (deps de `editTurn` con estilización), `server/src/web/game-routes.ts` (ruta de edición: deps completas + SSE).
- `client/src/api.ts` (`streamEdit`), `client/src/components/Conversation.tsx` (`confirmEdit` con streaming, spinner y retiro optimista), `client/src/i18n.ts` (etiqueta del spinner de edición, 6 idiomas).
- Tests: integración de edición con estilización y streaming (servidor), `Conversation.test.tsx` y `api.test.ts` (cliente).
- Sin cambios en dependencias ni en la API pública más allá del campo opcional `stream` del cuerpo de edición.

# Proposal

## Why

La normalización conversacional (y la traducción entre idiomas) reescribe la entrada del turno con el comando resuelto: `runTurn` persiste `input` y `command` con el mismo valor, así que la conversación muestra lo que escribió el jugador sustituido por lo que envió el parser («mira el poster y luego elmacetero» aparece como «examinar poster»). Esto incumple la spec vigente «Registro de la entrada en el turno» (`input-translation`), que exige registrar la entrada original del jugador y el comando realmente enviado a dfrotz como datos distintos, y «Historial de la conversación» (`chat-interface`), que muestra la entrada original del usuario. Además, el comando que realmente se envía a dfrotz no es visible en ningún momento.

## What Changes

- El turno persiste `input` = entrada del jugador saneada tal como la escribió (aunque la normalización, la traducción o la edición cambien el comando) y `command` = lo realmente enviado a dfrotz. Afecta al turno normal y a la reejecución por edición.
- El detalle de sesión expone `command` por turno.
- La conversación muestra el comando enviado bajo el mensaje del jugador, junto al control de edición, cuando difiere de la entrada registrada: visible al pasar el ratón y, sin soporte de hover, siempre visible (mismo patrón que el icono de edición).
- Los turnos anteriores conservan `input` = `command` (comportamiento previo): no muestran comando adicional y la edición se rellena igual que hasta ahora. Sin migración.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `input-translation`: «Registro de la entrada en el turno» se precisa —la entrada registrada MUST conservarse tal como se escribió (saneada), aunque la normalización, la traducción o la edición cambien el comando enviado— y se añaden escenarios de turno normalizado y de turno editado.
- `chat-interface`: requisito nuevo «Comando enviado visible al pasar el ratón»: cuando el comando enviado a dfrotz difiere de la entrada del turno, la interfaz lo muestra bajo el mensaje junto al control de edición, con la visibilidad por hover del icono de edición.

## Impact

- **Servidor**: `server/src/lang/resolve-input.ts` (el resultado `send` expone la entrada saneada), `server/src/game/turn-engine.ts` y `server/src/game/rollback.ts` (persistencia de `input`/`command`), `server/src/web/game-routes.ts` (paso de la entrada original en turno y edición; `turnView`/`TurnRow` exponen `command`). Sin cambios de esquema: `TurnDoc` ya tiene `input` y `command`.
- **Cliente**: `client/src/api.ts` (`TurnView.command`), `client/src/components/Conversation.tsx` (visualización junto al icono de edición). Sin claves i18n nuevas: el contenido es el comando en sí.
- **API**: el detalle de sesión añade `command` a cada turno (aditivo); los cuerpos de respuesta de turno y edición no cambian (el cliente recarga desde la base de datos).
- **Tests**: se actualizan las aserciones que codifican la conflación actual (edición traducida en `game-routes.dfrotz.integration.test.ts`, normalización en `game-routes.integration.test.ts`) y se añaden pruebas de persistencia, vista y visualización.

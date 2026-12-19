# Design

## Context

Ver proposal.md (Why). Estado actual: la ruta `POST /sessions/:id/turns/:n/edit` (`server/src/web/game-routes.ts`) llama a `editTurn` con `RollbackDeps = { client, repos }`; `editTurn` (`server/src/game/rollback.ts`) reejecuta el turno con `runTurn` de esas deps, que omiten la estilización (`TurnDeps.styling` ausente). El turno normal (`handleInput`) en cambio resuelve settings, `gameLanguage` y construye las deps con `turnDepsOf`, y tiene ruta SSE (`stream: true`) con eventos `token`/`turn`/`final`/`error` y replay en trozos (`replayChunks`) cuando no hay LLM. En cliente, `confirmEdit` (`Conversation.tsx`) awaits `api.editTurn` (JSON) y refresca con `reload()`; el único spinner de proceso es el indicador de estilización (`busy && streaming && stylingEnabled && !provisional`), que no sustituye la respuesta antigua.

## Goals / Non-Goals

**Goals:**

- El turno reejecutado por una edición se estiliza, valida y (con streaming activo) streamea con las mismas reglas que un turno normal.
- La interfaz informa el proceso de edición: retira los turnos descartados y muestra spinner hasta el resultado; ante error, restaura y avisa.

**Non-Goals:**

- No se toca la traducción de la entrada editada: el texto editable es el comando guardado (ya en el idioma del juego) y se envía tal cual, como hoy.
- No se cambia el protocolo de introducción ni el de turnos normales.
- No se persiste nada nuevo: el turno reejecutado se persiste con el mismo `persistTurn`.

## Decisions

- **D1 — Deps de estilización en la edición**: `editTurn` pasa a recibir `TurnDeps` (superconjunto estructural de `RollbackDeps`; `rollbackTo` no cambia). La ruta de edición construye las deps con `turnDepsOf` (settings efectivos, `gameLanguage`, `stylingFor` con cupo, `onToken` solo si streamea), igual que `handleInput`. Alternativa descartada: extender `RollbackDeps` con `styling` — duplicaría la construcción que ya existe en `turnDepsOf`.
- **D2 — SSE de edición**: el endpoint de edición admite `stream: true` en el cuerpo (compatibilidad: sin el campo sigue respondiendo JSON). Con streaming, responde SSE con el mismo protocolo que el turno: `token` durante la estilización (el extractor de prosa ya vive en la capa del styler), `turn` + `final` al terminar, `error` con el estado HTTP en los fallos, y replay en trozos de la salida final si no se envió ningún token (sin LLM). La cuota y el lock de sesión ya se aplican por reutilizar `guarded`/`withSlot`.
- **D3 — Feedback en cliente (retiro optimista + spinner)**: al confirmar, `confirmEdit` filtra de la vista los turnos `> k-1` (se van a descartar de todos modos), activa un estado `editPending` que renderiza un indicador `role="status"` con spinner al final de la conversación, y streamea la edición (`streamEdit`) cuando el streaming está activo: los tokens alimentan el provisional y el `final` lo sustituye tras `reload()`. En `error`/`catch`: `reload()` restaura el estado vigente y se muestra el error. Alternativa descartada: indicador sin retiro optimista — la respuesta antigua seguiría visible durante todo el proceso, que es la queja original.
- **D4 — Un solo indicador**: mientras `editPending`, el indicador de estilización de turnos normales MUST NO mostrarse (evitar dos spinners simultáneos); el de edición lleva su propia etiqueta (`editInProgress` en i18n, 6 idiomas) sin contador de segundos.

## Risks / Trade-offs

- [Retiro optimista y error de red] → el `reload()` del `catch`/`error` restaura la conversación real; el usuario nunca pierde estado, solo lo ve un instante.
- [Doble spinner (edición + estilización)] → D4: el indicador de edición excluye al de estilización.
- [Cupo LLM agotado en la estilización de la edición] → mismo comportamiento que un turno normal: fallback RAW con aviso; el rollback ya se ha aplicado, la edición no se deshace.

# Design

## Context

Ver proposal.md (Why). Estado actual: `handleInput` (`server/src/web/game-routes.ts`) resuelve cada entrada con `resolveInput` (saneamiento, traducción LLM con cupo, desambiguación) antes de `withSlot`, y reejecuta `translation.command`. La ruta `POST /sessions/:id/turns/:n/edit` pasa `body.data.input` crudo a `editTurn` → `runTurn`: el texto del usuario llega a dfrotz sin resolver. `resolveInput` es puro y reutilizable (`server/src/lang/resolve-input.ts`): devuelve `send` (comando + avisos), `clarify` (alternativas) o `rejected` (código).

## Goals / Non-Goals

**Goals:**

- La edición confirmada pasa la misma resolución que una entrada normal; lo reejecutado es el comando resuelto.
- La desambiguación de una edición devuelve alternativas sin tocar la partida (ni rollback ni turno reejecutado).
- Los rechazos de resolución responden con el mismo mapeo de estados que la entrada normal.

**Non-Goals:**

- No se cambia `resolveInput` ni el prompt de traducción: se reutiliza tal cual.
- No se toca el flujo de entrada normal ni los meta-comandos (la edición no admite meta-comandos: sustituye un comando del juego, no una operación de sesión).
- No se registra la entrada original cruda en el turno (el turno persiste el comando resuelto, como hoy en el flujo normal).

## Decisions

- **D1 — Resolución en `runEdit`, antes del rollback**: `runEdit` (común a las ramas JSON y SSE de la edición) llama a `resolveInput` al principio, con las mismas opciones que `handleInput`: `playerLanguage` de la partida, `gameLanguage` del juego, `recentOutput: ""`, `maxInputChars`, umbral efectivo (`settings.thresholds.inputTranslationConfidence`) y `deps.translatorFor` (con cupo). Así una entrada ambigua o rechazada no llega ni a adquirir el slot del proceso.
- **D2 — Mapeo de resultados idéntico al turno normal**: `rejected` → los estados de `handleInput` (429 `llm_limited`, 422 `translation_failed`/`translation_invalid`, 400 errores de saneamiento) con el mismo cuerpo; `clarify` → 200 `{ kind: "clarify", alternatives }`; `send` → se reejecuta `translation.command` y los avisos de resolución (`game_language_unknown`) se suman a los `notices` de la respuesta.
- **D3 — SSE de edición**: el mecanismo existente ya transporta cualquier `Reply`: `rejected` llega como evento `error` con su estado (status ≠ 200), y `clarify` (status 200) se envía como `turn` + `final` con su cuerpo, igual que hace la ruta de turnos. El cliente distingue el caso por `kind`.
- **D4 — Cliente: resultado de edición en unión**: `EditOutcome = EditResult | ClarifyResult` para `api.editTurn` y para el `final` de `streamEdit`. `confirmEdit`: si el resultado es `clarify`, muestra las alternativas (como un turno normal) sin recargar — la partida no cambió — y `finally` libera el spinner y el retiro optimista. El spinner y el retiro se mantienen hasta el resultado en los tres casos.

## Risks / Trade-offs

- [Re-traducción del comando prellenado] → el formulario se prellena con el comando guardado (ya resuelto); al editarlo se re-traduce. Un LLM correcto lo devuelve tal cual; el mismo riesgo ya existe en la entrada normal con `playerLanguage` explícito (la protección de idioma original solo aplica en `auto`). Comportamiento consistente, sin medidas nuevas.
- [La edición consume cuota de traducción] → coherente con un turno normal: el cupo ya se aplica por `translatorFor`.
- [Desambiguación abandona la edición] → el usuario recibe las alternativas; al elegirla se envía como entrada normal (no como edición). Es el mismo contrato de desambiguación que la entrada normal; la alternativa de reabrir el formulario con el texto se descarta por complejidad.

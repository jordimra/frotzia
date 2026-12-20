# Design

## Context

Ver proposal.md — Why. Estado actual que condiciona el enfoque:

- El cliente pinta el aviso RAW cuando `turn.fallbackReason !== null` (`Conversation.tsx`). Tras cada turno recarga la partida (`applyResult` → `api.getSession`), de modo que la visualización del aviso pasa por la vista de turnos (`turnView`) del detalle de la sesión.
- El servidor entrega `fallbackReason` en cuatro puntos: `turnView` (GET `/sessions/:id` y terminal de introducción desde BD), `turnResult` (respuesta de turno, respuesta de edición y evento `final` SSE), `introTurnView` (evento `final` de introducción en `prepareSession`) y, como aviso `raw_output` emitido por `turn-engine` en cada fallback (el cliente lo filtra en la ruta de turno).
- El idioma efectivo del juego (`effectiveGameLanguage`: override de la partida si difiere de `auto`, y si no el código del documento de juegos) solo se conoce en el servidor. `SessionDetail.gameLanguage` es el idioma configurado en la partida (`auto` en la mayoría).
- La estilización solo se intenta si el idioma efectivo es no nulo (`turnDepsOf`): con idioma desconocido no hay estilización, no hay fallback y no hay aviso.
- Precedente vigente: con la estilización desactivada por el usuario, `fallbackReason` queda nulo y la salida cruda se entrega sin aviso.

## Goals / Non-Goals

**Goals:**

- Regla única: el aviso de salida RAW solo se entrega cuando el idioma efectivo del juego difiere del `uiLanguage` del usuario, de forma uniforme para todos los motivos de fallback.
- Decisión en el servidor, en la construcción de las respuestas; el cliente no cambia.
- Conservar la persistencia del motivo del fallback (la BD no cambia).

**Non-Goals:**

- No cambia el validador de hechos, ni el prompt de estilización, ni la detección de idioma.
- No cambia el texto ni el aspecto visual del aviso cuando los idiomas difieren.
- No cambia la forma de la API (sin campos nuevos).

## Decisions

- **D1: El punto de decisión es el servidor, en la construcción de cada respuesta.** El idioma efectivo solo lo conoce el servidor; el cliente únicamente ve el idioma configurado de la partida (`auto` o código). Alternativa descartada —comparar en el cliente—: no es factible sin ampliar la API (`SessionDetail` tendría que exponer el idioma efectivo) para un único consumidor.
- **D2: Regla: suprimir cuando `effectiveGameLanguage === ctx.user.uiLanguage`.** Uniforme para todos los motivos (`validation_failed`, `provider_unavailable`, `limit_reached`, `llm_disabled`). Se compara con el mismo `uiLanguage` que usa la estilización (`turnDepsOf`), evitando divergencia entre «lo que se estilizó» y «lo que se muestra». Con idioma efectivo nulo la estilización ni se intenta (comportamiento vigente), así que la regla solo opera con idiomas conocidos.
- **D3: Mecanismo de entrega: `fallbackReason: null` en las vistas + aviso `raw_output` omitido.** Con `fallbackReason` nulo el cliente ya pinta `styledOutput ?? rawOutput` como salida normal: cero cambios de cliente. Alternativa descartada —flag explícito (`rawNotice`)—: ampliaría la forma de la API (TurnView, TurnResult, cliente y sus tests) para una decisión que el servidor ya toma. La BD conserva el motivo real; solo cambia lo que se entrega.
- **D4: Puntos de aplicación** (todos en `server/src/web/game-routes.ts`): `turnView` para GET `/sessions/:id`; `sendIntroTerminalFromDb` (terminal de introducción desde BD); `introTurnView` en `prepareSession`; `turnResult` y los avisos entregados en respuesta de turno y de edición (incluido el `final` SSE). `turn-engine.ts` no cambia: sigue emitiendo el motivo y el aviso como hecho de dominio.
- **D5: Momento de evaluación.** La regla se evalúa en cada construcción de respuesta con el idioma efectivo vigente. El turno 0 se estiliza con el idioma efectivo de la creación (`prepareSession`) y la detección (`observeGameOutput`) corre después del turno 0: una partida creada con `auto` y juego sin detectar no estiliza el turno 0 (sin aviso); desde el turno 1 estiliza con el idioma detectado. Si la detección se completara entre el `final` en vivo y la recarga, el aviso podría diferir entre el stream y la recarga: borde aceptable, porque la visualización es una heurística y el motivo persiste en la BD.

## Risks / Trade-offs

- [`fallbackReason` entregado ya no refleja el motivo de la BD cuando se suprime] → Documentado en D3: el único consumidor en el cliente es el aviso; el diagnóstico sigue disponible en la BD.
- [Tests existentes que asiertan `fallbackReason` en la frontera HTTP] → Auditados: `styling-turn.integration.test.ts` asierta a nivel de turn-engine/BD (sin impacto); `game-routes.integration.test.ts` e `intro-stream.test.ts` siembran `fallbackReason: null` (sin impacto). Se añaden tests de integración nuevos para la regla (mismo idioma → nulo y sin aviso; idiomas distintos → comportamiento vigente).
- [Inconsistencia entre el `final` SSE en vivo y la recarga en el borde de D5] → Aceptado: el cliente recarga tras cada turno y la vista persistente es la referencia.

## Migration Plan

Sin migración de datos. Despliegue con el flujo del proyecto (`node scripts/deploy.mjs`); rollback: revert del commit y redespliegue.

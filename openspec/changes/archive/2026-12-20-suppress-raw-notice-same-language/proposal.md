# Proposal

## Why

Cuando la estilización falla y el idioma del juego coincide con el idioma de interfaz del usuario, se entrega el aviso «Salida cruda: no se pudo entregar la versión estilizada» aunque la salida cruda ya es perfectamente legible en su idioma: la pérdida es solo cosmética. Caso real: Boxman (juego es, interfaz es) con `validation_failed` — aviso ruidoso para una degradación irrelevante. El sistema ya tiene un precedente coherente: con la estilización desactivada por el usuario, la salida cruda se entrega sin aviso.

## What Changes

- El aviso de salida RAW solo se entrega cuando el idioma efectivo del juego (override de la partida o código detectado) difiere del `uiLanguage` del usuario. Si coinciden, el fallback entrega la salida cruda como salida normal del turno, sin aviso.
- La decisión se toma en el servidor, en la construcción de las respuestas: el idioma efectivo del juego solo lo conoce el servidor (el cliente únicamente ve el idioma configurado en la partida, `auto` o código); el cliente no cambia.
- Con el aviso suprimido: `fallbackReason` se entrega como `null` en las vistas del turno (detalle de la partida, respuesta de turno, evento `final` del stream de turnos y del stream de introducción) y no se envía el aviso `raw_output`. El motivo del fallback se sigue persistiendo en el turno.
- La regla se aplica de forma uniforme a todos los motivos de fallback (`validation_failed`, `provider_unavailable`, `limit_reached`, `llm_disabled`).
- No es breaking: la forma de la API y la persistencia no cambian; solo varían los valores entregados cuando los idiomas coinciden.

## Capabilities

### New Capabilities

(Ninguna.)

### Modified Capabilities

- `output-styling`: el requisito «Fallback a salida cruda» pasa a condicionar el aviso explícito a que el idioma efectivo del juego difiera del `uiLanguage`; con mismo idioma, la cruda se entrega sin aviso y el motivo se persiste igualmente.
- `chat-interface`: los requisitos «Historial de la conversación» y «Streaming opcional de la salida» condicionan la visualización del aviso de salida RAW a la diferencia de idiomas; con mismo idioma, la salida cruda se muestra como salida normal del turno.
- `runtime-config`: el requisito «LLM opcional» precisa que, con el LLM inactivo, la salida se entrega en crudo sin aviso de salida RAW cuando el idioma del juego coincide con el de interfaz.
- `llm-provider`: los requisitos «Salida estructurada en Ollama» y «Errores tipificados y límite de tiempo» acotan sus escenarios de aviso RAW a la diferencia de idiomas.

## Impact

- Código del servidor: `server/src/web/game-routes.ts` (puntos de construcción de respuestas: `turnView`, `turnResult`, `introTurnView`, terminal de introducción desde BD, respuestas de turno y edición, eventos SSE; filtrado del aviso `raw_output`). `server/src/game/turn-engine.ts` no cambia: sigue persistiendo el motivo y emitiendo el aviso como hecho de dominio.
- Cliente: sin cambios de código; sus tests mockean payloads con `fallbackReason` y no se ven afectados.
- Tests: nuevos tests de integración del servidor (mismo idioma → `fallbackReason` nulo y sin aviso `raw_output`; idiomas distintos → comportamiento vigente); la suite del servidor debe pasar completa.
- Especificaciones: cuatro capacidades modificadas (deltas en `specs/` de este cambio).

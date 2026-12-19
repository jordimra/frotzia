# Design

## Context

Ver proposal.md (Why). Estado actual en `client/src/components/Conversation.tsx`:

- El efecto del stream de introducción (dependencias `[detail?.status, sessionId, streaming, dict.errorGeneric]`) se suscribe solo mientras `detail?.status === "creating"`, acumula fragmentos en `provisional` y en `onFinal`/`onError` únicamente lanza `refresh()` (recarga del detalle).
- El bloque provisional se pinta mientras `provisional !== null && provisional.length > 0`, conviviendo con los turnos persistidos: al pasar la partida a `ready`, el turno 0 y el provisional se muestran a la vez.
- El servidor reproduce la salida final en trozos cuando la estilización no emite tokens (`server/src/web/intro-stream.ts`), así que con streaming activado el usuario ve la introducción completa como provisional y luego duplicada con el turno 0.
- El camino de turnos normales (`runInput`) ya hace `setProvisional(null)` al terminar y en el `catch`: la corrección sigue ese mismo patrón.

## Goals / Non-Goals

**Goals:**

- Sustituir el texto provisional de la introducción en cuanto llega el terminal del stream (`final` o `error`) y si la suscripción falla, de modo que la conversación muestre la introducción una sola vez.

**Non-Goals:**

- No se toca el servidor (el replay en trozos de `intro-stream.ts` es comportamiento esperado cuando la estilización no emite tokens).
- No se cambia el camino de turnos normales (`runInput`), que ya gestiona el provisional.
- No se modifica la lógica de recarga del detalle (`refresh`).

## Decisions

- **D1 — Limpiar el provisional en los manejadores del terminal, no en el efecto.** `onFinal` y `onError` ejecutan `setProvisional(null)` antes de `refresh()`; el `catch` de la suscripción también lo limpia. Alternativa rechazada: limpiar en la rama temprana del efecto (`detail?.status !== "creating"`). El efecto también depende de `streaming`, así que esa rama se ejecutaría al alternar el streaming en medio de un turno y borraria un provisional en curso: regresión. Con D1 la limpieza queda ligada al evento terminal real, que es lo que exige el spec.
- **D2 — Orden limpieza → recarga.** `setProvisional(null)` primero y `refresh()` después: entre ambos pasos la partida sigue en `creating` con el indicador «creando partida», y al llegar el detalle `ready` se renderiza el turno 0. Evita un parpadeo del provisional hasta que la recarga confirme el nuevo estado.

## Risks / Trade-offs

- [Entre `final` y la recarga puede verse el indicador «creando partida» en vez del turno 0] → Ventana corta (una petición `getSession`); el spec solo exige que el terminal sustituya el provisional, no que el turno 0 aparezca en el mismo frame.
- [Suscriptores tardíos: el terminal puede llegar dentro del buffer de eventos ya emitidos] → El cliente procesa esos eventos con los mismos manejadores, así que la limpieza se aplica igual.

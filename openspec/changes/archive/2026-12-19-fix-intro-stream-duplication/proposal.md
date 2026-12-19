# Proposal

## Why

Al crear una partida con la estilización y el streaming activados, la introducción aparece **dos veces**: una como texto provisional (el servidor reproduce la salida en trozos cuando la estilización no emite tokens) y otra como turno 0 persistido al llegar el evento `final`. El efecto del stream de introducción en `Conversation.tsx` acumula los fragmentos en `provisional` pero nunca lo sustituye cuando termina el stream: al pasar la partida a `ready`, el efecto sale sin limpiarlo y el bloque provisional convive con el turno 0. El requisito «Introducción recibida en streaming» de `chat-interface` ya exige que «el evento final MUST sustituirlo»; el cliente no lo cumple.

## What Changes

- El componente `Conversation` retira el texto provisional de la introducción al recibir el terminal del stream (`final` o `error`) y también si el stream falla: la conversación muestra entonces únicamente la salida del turno 0 (validada o cruda de fallback), sin duplicación.
- No hay cambios de servidor ni de contratos de API: el bug es exclusivo del cliente.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: el requisito «Introducción recibida en streaming» se concreta para cubrir ambos terminales del stream — el evento `final` sustituye el texto provisional por la salida del turno 0 y el evento `error` lo retira — con escenarios que prohíben la introducción duplicada.

## Impact

- `client/src/components/Conversation.tsx`: efectos del stream de introducción (`onFinal`, `onError` y el `catch` de la suscripción).
- `client/src/components/Conversation.test.tsx`: tests de sustitución del provisional en los terminales `final` y `error`.
- Sin cambios en servidor, API, dependencias ni documentos de arquitectura.

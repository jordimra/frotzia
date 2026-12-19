# Tasks

## 1. Cliente: sustituir el provisional al terminar la introducción

- [x] 1.1 En `client/src/components/Conversation.tsx`, el efecto del stream de introducción: `onFinal` y `onError` ejecutan `setProvisional(null)` antes de `refresh()`, y el `catch` de la suscripción también limpia el provisional (design.md, D1/D2).
- [x] 1.2 Tests en `client/src/components/Conversation.test.tsx`: con streaming activado y partida en `creating`, el stream de intro entrega fragmentos provisionales y el terminal `final` (mock de `api.getSession` devolviendo la partida `ready` con turno 0) deja la introducción renderizada una sola vez, sin bloque provisional.
- [x] 1.3 Test del terminal `error`: partida en `creating` con provisional y evento `error` del stream retira el provisional y muestra el error de preparación.
- [x] 1.4 Test de regresión: alternar el streaming en medio de un turno con provisional en curso no lo borra (la limpieza solo la dispara el terminal del stream).

## 2. Verificación

- [x] 2.1 `npm run lint`, `npm run format:check` y `npm test` verdes en el workspace `client` (y el resto sin cambios).
- [x] 2.2 `openspec validate fix-intro-stream-duplication --strict` en verde.

# Proposal

## Why

El idioma del juego no es visible ni elegible por el usuario: la partida usa siempre el `gameLanguage` del documento del juego (detectado o fijado por administración), y la interfaz solo muestra el idioma de escritura. Si la detección falla o el jugador conoce otro idioma real del juego (por ejemplo, una versión traducida), no hay forma de corregirlo desde la partida.

## What Changes

- Datos: la partida (documento de sesión) ganha un `gameLanguage` propio con valor `auto` (por defecto: confía en el idioma del juego) o un código ISO 639-1 elegido por el usuario. Los documentos heredados sin el campo se leen como `auto`.
- Servidor: la creación de partida acepta `gameLanguage` (validado como el de escritura, default `auto`) y lo persiste; el detalle de la partida lo expone; los ajustes de la partida (PATCH) lo aceptan con el mismo patrón que `playerLanguage`.
- Servidor: todo consumo del idioma del juego (traducción de entradas en la ruta de turnos y la de edición, estilización, preparación de la intro) usa el idioma efectivo de la partida: su `gameLanguage` si difiere de `auto`, y si no, el `gameLanguage` del documento del juego. La detección del idioma del juego sigue actualizando el documento; el override solo ensombrece esa sesión.
- Cliente: selector de idioma del juego en el diálogo de nueva partida (junto al de escritura, `auto` por defecto, recordado en las últimas opciones) y en los ajustes de la conversación (junto al idioma de escritura).
- Delta de specs: «Idioma del juego por partida» (ADDED, con regla de precedencia sobre el resto de `input-translation`) y los requisitos de ajustes del `chat-interface` que enumeran los ajustables por partida (MODIFIED ×2).

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `input-translation`: nueva entrada de requisito «Idioma del juego por partida» con la regla de precedencia del idioma efectivo.
- `chat-interface`: «Ajustes de idioma y estilización» y «Diálogo de configuración inicial al crear partida» incluyen el idioma del juego por partida.

## Impact

- `server/src/store/repositories.ts` (`PlaySessionDoc.gameLanguage`, `setGameLanguage`), `server/src/web/game-routes.ts` (creación, detalle, ajustes, idioma efectivo en turnos/edición/intro).
- `client/src/api.ts` (`SessionDetail.gameLanguage`, `createSession`, `updateSettings`), `client/src/components/NewGameDialog.tsx` (selector), `client/src/components/Conversation.tsx` (selector en ajustes), `client/src/session-prefs.ts` (últimas opciones), `client/src/i18n.ts` (clave `gameLanguage`, 6 idiomas).
- Tests: rutas sin dfrotz (creación, ajustes, idioma efectivo en la traducción), cliente (diálogo, ajustes, i18n).
- Sin cambios en dependencias ni en la detección del idioma del juego (language observer intacto).

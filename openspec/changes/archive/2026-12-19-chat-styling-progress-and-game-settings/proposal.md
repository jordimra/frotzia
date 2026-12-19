# Proposal

## Why

Cuando el usuario tiene activado el modo streaming y la estilización LLM en una partida, existe un periodo de espera silencioso entre el envío del turno y la llegada del primer token provisional o del evento `final`, lo que da sensación de bloqueo (especialmente con proveedores locales o lentos). Además, actualmente la preferencia de streaming se pierde al cambiar de partida o recargar la página, y al crear una partida nueva no es posible elegir desde el principio el idioma de escritura, la estilización ni el streaming.

## What Changes

- **Indicador de progreso de estilización en el chat**: Mientras el streaming está activado, la partida tiene la estilización habilitada, hay una petición en curso (`busy`) y aún no ha llegado texto provisional, se muestra un indicador accesible (`role="status"`, `aria-live="polite"`) con un spinner, el texto de estilización y un contador de segundos transcurridos que empieza en `0` y se incrementa cada segundo hasta que llega texto provisional, el evento `final` o un error.
- **Claves de internacionalización**: Se añade la clave `elapsedSeconds` (y las etiquetas necesarias para el diálogo de nueva partida si procede) en `client/src/i18n.ts` para todos los idiomas soportados (`en`, `es`, `de`, `fr`, `it`, `pt`).
- **Persistencia por partida de la configuración de chat**: Se mantiene a nivel de partida el estado completo de los tres ajustes (`playerLanguage`, `stylingEnabled` y `streaming`). Los dos primeros continúan persistidos en el servidor mediante los contratos existentes (`POST /sessions`, `GET /sessions/:id`, `PATCH /sessions/:id/settings`) y `streaming` se persiste por partida en el cliente (`localStorage` indexado por `sessionId`), limpiándose al borrar la partida.
- **Diálogo de configuración al crear una nueva partida**: Al pulsar crear nueva partida en el panel lateral, se abre un cuadro de diálogo modal (en portal sobre toda la ventana) donde el usuario puede configurar inicialmente **Idioma de escritura**, **Estilización** y **Mostrar salida en streaming** antes de iniciar la partida. Si el juego elegido no admite guardado, el aviso de no guardado se integra en el mismo diálogo.
- **Sin cambios en contratos del servidor ni fallback RAW**: No se modifica la API HTTP/SSE del servidor ni la lógica de fallback RAW.

## Capabilities

### New Capabilities

<!-- Ninguna capacidad nueva; todos los cambios amplían o modifican el comportamiento de chat-interface. -->

### Modified Capabilities

- `chat-interface`:
  - Añade el indicador visual de progreso con contador de segundos durante la espera de estilización en streaming antes de recibir texto provisional.
  - Exige persistir a nivel de partida los tres ajustes de conversación (`playerLanguage`, `stylingEnabled` y `streaming`), conservando `streaming` al cambiar de partida o recargar.
  - Modifica el flujo de creación de partida para mostrar un diálogo modal de configuración inicial (idioma de escritura, estilización y streaming), integrando la advertencia de juegos sin guardado cuando corresponda.

## Impact

- **Cliente (`client/src/`)**:
  - `client/src/components/Conversation.tsx`: estado `elapsed`, temporizador con `setInterval`, indicador visual `role="status"` / `aria-live="polite"`, carga y guardado por partida de `streaming`.
  - `client/src/components/GameList.tsx` y nuevo componente de diálogo de creación (p. ej. `client/src/components/NewGameDialog.tsx` o extensión modal en portal): diálogo de configuración inicial al crear partida.
  - `client/src/App.tsx`: flujo `createGame` aplicando `playerLanguage`, `stylingEnabled` (vía `api.updateSettings` tras crear la sesión) y persistiendo `streaming` para el `sessionId` creado; limpieza de la preferencia al borrar una partida.
  - `client/src/i18n.ts`: nueva clave `elapsedSeconds` en los 6 idiomas (`en`, `es`, `de`, `fr`, `it`, `pt`).
  - Nuevo helper ligero de almacenamiento de preferencias por partida en cliente (p. ej. `client/src/session-prefs.ts`).
  - Tests en `client/src/components/Conversation.test.tsx`, `client/src/components/GameList.test.tsx` y `client/src/App.test.tsx`.
- **Servidor (`server/`)**: Sin cambios. Se conservan intactos los contratos HTTP/SSE y la lógica de fallback RAW.

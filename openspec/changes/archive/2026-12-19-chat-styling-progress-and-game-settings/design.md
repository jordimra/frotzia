# Design

## Context

Véase `proposal.md` para la motivación y `specs/chat-interface/spec.md` para los requisitos observables.

Estado actual relevante en el cliente (`client/src/`):

- `Conversation.tsx` mantiene `streaming` como estado local efímero (`useState(false)`), por lo que se pierde al cambiar de partida o recargar. En cambio, `playerLanguage` y `stylingEnabled` ya se cargan desde `GET /sessions/:id` y se persisten en el servidor mediante `PATCH /sessions/:id/settings`.
- Al enviar un turno con `streaming` activo, `runInput` fija `busy = true` y `provisional = ""` antes de llamar a `streamTurn(...)`; hasta que llega el primer evento `token` no hay realimentación visual de progreso.
- `GameList.tsx` solo muestra `ConfirmDialog` cuando el juego seleccionado tiene `savesSupported === false`; para el resto invoca `onCreate(gameId)` directamente y `App.tsx` llama a `api.createSession(gameId, "auto")`.
- Restricción explícita del cambio: **no se modifican los contratos del servidor** (`POST /sessions`, `GET /sessions/:id`, `PATCH /sessions/:id/settings`, `POST /sessions/:id/turns`) **ni la lógica de fallback RAW**.

## Goals / Non-Goals

**Goals:**

- Mostrar un indicador accesible (`role="status"`, `aria-live="polite"`) con spinner, texto de estilización y contador de segundos desde `0` mientras `streaming` y la estilización están activos y no ha llegado texto provisional.
- Persistir a nivel de partida (`sessionId`) los tres ajustes (`playerLanguage`, `stylingEnabled` y `streaming`) reutilizando los contratos existentes del servidor y almacenamiento local del navegador para `streaming`.
- Presentar un diálogo modal sobre toda la ventana al crear una partida nueva para configurar inicialmente los tres ajustes, integrando la advertencia de juego sin guardado cuando corresponda.
- Cubrir todos los idiomas existentes en `client/src/i18n.ts` (`en`, `es`, `de`, `fr`, `it`, `pt`) y validar el comportamiento con tests unitarios/componentes en Vitest + Testing Library.

**Non-Goals:**

- Modificar rutas, esquemas Zod, modelos de MongoDB o respuestas SSE en `server/`.
- Alterar la lógica de fallback RAW ni su aviso visual.
- Sincronizar la preferencia `streaming` entre distintos navegadores o dispositivos (al ser una preferencia solo de cliente sin campo en el contrato del servidor).

## Decisions

### D1. Ciclo de vida y visibilidad del indicador de progreso en `Conversation.tsx`

- **Estado y temporizador**: Se añade `const [elapsed, setElapsed] = useState(0)`. Al iniciar `runInput`, se reinicia `setElapsed(0)`. Un `useEffect` dependiente de `[busy, streaming, detail?.stylingEnabled]` crea un `window.setInterval(() => setElapsed((s) => s + 1), 1000)` únicamente cuando `busy && streaming && Boolean(detail?.stylingEnabled)`, y limpia el intervalo (`window.clearInterval`) en su función de limpieza (al pasar `busy` a `false` en `finally` o al desmontar el componente).
- **Condición de renderizado**: El indicador se muestra cuando `busy && streaming && detail.stylingEnabled && !provisional`. Como `runInput` inicializa `provisional` a `""` antes de `streamTurn`, `!provisional` es verdadero mientras no haya llegado ningún token no vacío; en cuanto `onToken` concatena texto o `runInput` termina (`busy` pasa a `false` tras `final` o `error`), el indicador desaparece y nunca duplica la salida provisional.
- **Renderizado provisional**: El bloque `.provisional` se renderiza solo cuando `provisional !== null && provisional.length > 0`, evitando un contenedor vacío mientras el indicador de progreso está visible.
- **Accesibilidad y contenido**: Elemento `<div role="status" aria-live="polite" ...>` que contiene un spinner SVG (`aria-hidden="true"`, clase Tailwind `animate-spin`) y el texto compuesto con `dict.styling`, `dict.elapsedSeconds` y `${elapsed}s` (p. ej. `${dict.styling} · ${dict.elapsedSeconds}: ${elapsed}s`).
- **Alternativa considerada**: Gestionar el `setInterval` dentro de `runInput` con una `ref`. Se prefiere `useEffect` ligado a `busy`/`streaming`/`detail.stylingEnabled` porque garantiza la limpieza automática tanto al terminar `runInput` (`finally`) como si el usuario cambia de partida y desmonta `Conversation` en mitad de un turno.

### D2. Persistencia por partida de la configuración de chat

- `playerLanguage` y `stylingEnabled` siguen persistidos en el servidor por `sessionId` mediante los endpoints actuales (`POST /sessions`, `GET /sessions/:id`, `PATCH /sessions/:id/settings`).
- Para `streaming`, se crea un módulo ligero `client/src/session-prefs.ts` con tres funciones puras sobre `window.localStorage` (envueltas en `try/catch` para tolerar navegadores sin almacenamiento disponible):
  - `getSessionStreaming(sessionId: string): boolean` (por defecto `false`).
  - `setSessionStreaming(sessionId: string, enabled: boolean): void`.
  - `removeSessionStreaming(sessionId: string): void`.
- Clave propuesta: `frotzia:session:${sessionId}:streaming` con valor `"1"` / `"0"`.
- `Conversation.tsx` inicializa `useState(() => getSessionStreaming(sessionId))` y al cambiar el checkbox llama a `setSessionStreaming(sessionId, checked)`. Como `App.tsx` monta `<Conversation key={view.id} ... />`, cada partida recupera automáticamente su valor guardado al abrirse o recargarse.
- `App.tsx` invoca `removeSessionStreaming(id)` al borrar una partida con éxito.
- **Alternativa considerada**: Añadir `streamingEnabled` al documento de sesión en MongoDB y a `PATCH /sessions/:id/settings`. Descartada porque el cambio exige explícitamente no modificar los contratos del servidor.

### D3. Diálogo modal de configuración inicial al crear una nueva partida

- Se comparte la constante `PLAYER_LANGUAGES = ["auto", "en", "es", "de", "fr", "it", "pt"] as const` (exportada desde `client/src/i18n.ts` o módulo compartido) entre `Conversation.tsx` y el nuevo diálogo.
- Se crea `client/src/components/NewGameDialog.tsx` renderizado en `document.body` mediante `createPortal`, siguiendo la misma estructura visual y de accesibilidad que `ConfirmDialog.tsx` (`fixed inset-0 z-40`, `role="dialog"`, `aria-modal="true"`, `aria-labelledby`), de modo que cubra toda la ventana y siga siendo interactivo aunque el panel lateral esté `inert`.
- El diálogo muestra:
  - Título (`dict.newGame` y nombre del juego seleccionado).
  - Si `!game.savesSupported`, el aviso `dict.noSaveConfirm` dentro del mismo modal (evitando encadenar dos diálogos consecutivos).
  - Selector de `dict.playerLanguage` (valor inicial `"auto"`).
  - Casilla `dict.styling` (valor inicial `true`).
  - Casilla `dict.streaming` (valor inicial `false`).
  - Botones `dict.cancel` y `dict.confirm`.
- `GameList.tsx` cambia la firma de `onCreate` a `onCreate: (gameId: string, options: NewGameOptions) => void` (donde `NewGameOptions = { playerLanguage: string; stylingEnabled: boolean; streaming: boolean }`), abre `NewGameDialog` al pulsar el botón crear y solo invoca `onCreate` al confirmar.
- En `App.tsx`, `createGame(gameId, options)` ejecuta en secuencia:
  1. `const created = await api.createSession(gameId, options.playerLanguage)`
  2. `setSessionStreaming(created.id, options.streaming)`
  3. `await api.updateSettings(created.id, { stylingEnabled: options.stylingEnabled })`
  4. `setView({ kind: "conversation", id: created.id })` y `await loadList()`.
- **Alternativa considerada**: Mantener dos diálogos separados (configuración y luego confirmación de no guardado). Descartada por peor experiencia de usuario y complejidad innecesaria.

### D4. Internacionalización (`client/src/i18n.ts`)

- Se añade la clave `elapsedSeconds` a `Dict` y a los 6 diccionarios existentes:
  - `en`: `"Elapsed"`
  - `es`: `"Transcurrido"`
  - `de`: `"Vergangen"`
  - `fr`: `"Écoulé"`
  - `it`: `"Trascorso"`
  - `pt`: `"Decorrido"`
- El diálogo de nueva partida reutiliza las claves ya existentes (`newGame`, `playerLanguage`, `styling`, `streaming`, `noSaveConfirm`, `confirm`, `cancel`), minimizando nuevas cadenas que mantener.

## Risks / Trade-offs

- **Estilización del turno 0 (intro) al crear partida** → Como `POST /sessions` no acepta `stylingEnabled` y el contrato del servidor no se modifica, el turno 0 usa el valor por defecto del servidor y `PATCH /sessions/:id/settings` aplica inmediatamente la elección del usuario para los turnos siguientes. Se acepta este compromiso para respetar la restricción de contratos del servidor.
- **Almacenamiento local restringido o limpiado** → `session-prefs.ts` envuelve el acceso a `localStorage` en `try/catch` y devuelve `false` como valor seguro por defecto.
- **Tests existentes de `GameList`** → Actualmente existe un test que espera creación directa sin diálogo en juegos con guardado (`GameList.test.tsx`). Se actualizará para validar el nuevo flujo con diálogo de configuración inicial.

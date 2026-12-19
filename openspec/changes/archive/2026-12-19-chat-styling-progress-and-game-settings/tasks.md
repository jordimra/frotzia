# Tasks

## 1. Internacionalización y constantes compartidas

- [x] 1.1 Añadir la clave `elapsedSeconds` a `Dict` y a los 6 diccionarios (`en`, `es`, `de`, `fr`, `it`, `pt`) en `client/src/i18n.ts`, y exportar `PLAYER_LANGUAGES` para reutilizarlo en `Conversation.tsx` y el diálogo de nueva partida; verificar que `client/src/i18n.test.ts` pasa (`npm --workspace client test -- src/i18n.test.ts`).

## 2. Persistencia de preferencias de streaming por partida

- [x] 2.1 Crear `client/src/session-prefs.ts` con `getSessionStreaming`, `setSessionStreaming` y `removeSessionStreaming` sobre `localStorage` (con manejo defensivo `try/catch` y valor por defecto `false`), junto con tests unitarios en `client/src/session-prefs.test.ts` que verifiquen lectura, escritura, aislamiento entre `sessionId` y borrado (`npm --workspace client test -- src/session-prefs.test.ts`).

## 3. Indicador de progreso de estilización y persistencia en `Conversation`

- [x] 3.1 Actualizar `client/src/components/Conversation.tsx` para inicializar y guardar `streaming` por `sessionId` mediante `session-prefs.ts`, añadir estado `elapsed` reiniciado a `0` en `runInput` e incrementado cada segundo con `setInterval` (limpiado en `finally` / al pasar `busy` a `false` o desmontar), y mostrar el indicador `role="status"` / `aria-live="polite"` con spinner SVG, `dict.styling`, `dict.elapsedSeconds` y el contador únicamente cuando `streaming`, `busy`, `detail.stylingEnabled` y `!provisional` se cumplen (evitando renderizar `.provisional` vacío).
- [x] 3.2 Añadir tests en `client/src/components/Conversation.test.tsx` (con temporizadores falsos de Vitest) que verifiquen: aparición del indicador al enviar con contador en `0`, incremento cada segundo, desaparición al recibir texto provisional, desaparición al recibir `final` o `error`, ausencia cuando `streaming` o `stylingEnabled` están desactivados, y persistencia por `sessionId` de la casilla `streaming`; verificar con `npm --workspace client test -- src/components/Conversation.test.tsx`.

## 4. Diálogo de configuración inicial al crear partida

- [x] 4.1 Crear `client/src/components/NewGameDialog.tsx` renderizado mediante `createPortal` en `document.body` (mismo patrón modal que `ConfirmDialog.tsx`) con controles para `dict.playerLanguage` (por defecto `"auto"`), `dict.styling` (por defecto `true`), `dict.streaming` (por defecto `false`), y aviso `dict.noSaveConfirm` integrado cuando `!game.savesSupported`.
- [x] 4.2 Integrar `NewGameDialog` en `client/src/components/GameList.tsx` (sustituyendo el flujo previo de creación directa / `ConfirmDialog` de no guardado) y actualizar `client/src/App.tsx` para crear la sesión con `playerLanguage`, aplicar `stylingEnabled` vía `api.updateSettings`, guardar `streaming` vía `setSessionStreaming`, y limpiar la preferencia vía `removeSessionStreaming` en `deleteGame`.
- [x] 4.3 Actualizar `client/src/components/GameList.test.tsx` y `client/src/App.test.tsx` para cubrir apertura del diálogo de nueva partida, selección de idioma/estilización/streaming, cancelación sin crear partida, aviso integrado para juegos sin guardado y propagación de los tres ajustes al crear y limpiar al borrar; verificar con `npm --workspace client test -- src/components/GameList.test.tsx src/App.test.tsx`.

## 5. Verificación integral

- [x] 5.1 Ejecutar la comprobación de tipos y toda la suite de tests del cliente (`npm --workspace client run typecheck` y `npm --workspace client test`) y confirmar que no se modificó ningún archivo en `server/`.

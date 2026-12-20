# Proposal

## Why

El aviso `game_language_unknown` se emite en **cada** turno en que el idioma del juego todavía no se conoce, así que repele («Aviso (0)», «Aviso (1)», …) hasta que la detección automática fija el idioma; en juegos con intro corta el usuario lo ve repetirse varios turnos. Además se muestra con el código crudo. En el otro extremo, cuando la detección **sí** fija el idioma no hay ningún aviso que lo comunique: el usuario solo lo intuye porque el selector pasa de «auto» a «auto (es)» al recargar.

## What Changes

- Se suprime el aviso `game_language_unknown`: la entrada se sigue enviando sin traducir mientras el idioma del juego es desconocido, pero ya no se notifica turno a turno.
- Se añade un aviso informativo `game_language_detected` que se entrega **una sola vez**, en el turno (o la intro) en que la detección automática **cambia el código** de idioma del juego (de `null` a un código, o de un código a otro). Los cambios que no alteran el código (p. ej. `pending`→`confirmed` con el mismo idioma) no generan aviso.
- El aviso se entrega tanto en los turnos de entrada de usuario como en la intro (turno 0), ampliando el `final` del stream de intro para que lleve avisos.
- El cliente muestra `game_language_detected` con un **mensaje legible** traducido a los seis idiomas de la interfaz (mensaje genérico, sin incluir el idioma concreto); el resto de códigos de aviso se siguen mostrando como hoy.
- No cambian la detección, los umbrales, el almacenamiento de `gameLanguage` ni la traducción/estilización.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `input-translation`: «gameLanguage no determinado» — la entrada se envía sin traducir y **sin aviso**.
- `game-catalog`: requisito nuevo «Aviso de idioma detectado» — cuando la detección automática cambia el código de idioma, se emite el aviso `game_language_detected` en el turno o intro que lo provoca.
- `chat-interface`: «Visualización de avisos» — `game_language_detected` se muestra con un mensaje legible en el `uiLanguage`.

## Impact

- `server/src/game/notices.ts`: se retira `game_language_unknown` y se añade `game_language_detected`.
- `server/src/lang/resolve-input.ts`: deja de emitir el aviso (se retira el campo `notices` del resultado `send`).
- `server/src/game/language-observer.ts`: `observeGameOutput` informa si cambió el código de idioma.
- `server/src/web/game-routes.ts`: `handleInput` (aviso en el turno), intro (aviso en el `final` del stream) y ruta de edición (ya no hay avisos de resolución que ensamblar).
- `client/src/i18n.ts` (mensaje en los 6 idiomas), `client/src/components/Conversation.tsx` (`noticeText` + lectura de avisos del `final` de intro) y `client/src/api.ts` (tipo del `final` de intro).
- Tests de `resolve-input`, `game-routes`, `language-observer` (servidor) y `Conversation`, `i18n` (cliente); revisión de `e2e` por si referencia `game_language_unknown`.
- Sin cambios de persistencia ni de base de datos; sin dependencias nuevas.

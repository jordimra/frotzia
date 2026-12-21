# Proposal

## Why

El parser de la Z-machine solo acepta comandos simples (`north`, `x lamp`, `open mailbox`), pero los jugadores tienden a escribir prosa conversacional («Vamos a intentar avanzar hacia el norte, a ver qué ocurre»). Hoy esa prosa llega tal cual a dfrotz y falla: la vía mismo-idioma envía directo sin pasar por el LLM (requisito vigente de `input-translation`) y el prompt de traducción no instruye normalizar prosa a comandos. El LLM ya está integrado y disponible en cada turno entre idiomas; normalizar la entrada es el paso natural para que el juego se entienda sin que el jugador tenga que adivinar la sintaxis del parser.

## What Changes

- Ampliar el prompt de traducción del LLM para que normalice prosa conversacional al comando simple del parser que exprese la intención, conservando abreviaturas y sintaxis propias del parser cuando la entrada ya sea un comando válido.
- Multientención («avanza al norte y coge la lámpara»): el LLM MUST marcarla como ambigua con una alternativa por intención; el sistema pide siempre elección en lugar de elegir una intención en silencio. Para ello se relaja el descarte de candidatas —las iguales al comando principal se conservan; solo se descartan duplicadas entre sí y ecos de la entrada— y se mantiene la regla de colapso.
- Nuevo ajuste por partida `normalizationEnabled` (activado por defecto), con el mismo patrón que la estilización: opción inicial en el diálogo de nueva partida, conmutador en la conversación y persistencia por partida en el servidor.
- Vía mismo-idioma: con la normalización activada, una heurística determinista (extensión, cláusulas, marcadores conversacionales por idioma) decide si la entrada «parece conversacional»; solo entonces se llama al LLM para normalizarla. Los comandos cortos (`north`, `x lamp`) siguen enviándose directos sin consumir cuota.
- Modo `auto`: con la normalización activada y entrada conversacional, se usa el comando normalizado del LLM en lugar de la entrada original (la regla de «no alterar abreviaturas» se mantiene para entradas que no parecen conversacionales).
- Fallback sin corte: si la normalización no puede completarse (límite agotado, respuesta inválida o fallo del proveedor), la entrada saneada se envía tal cual a dfrotz; cuando el LLM está configurado pero la llamada falla, se notifica al usuario que la entrada se envió sin normalizar.
- Textos de interfaz nuevos en los 6 idiomas (etiqueta y tooltip del conmutador, aviso de fallback).

## Capabilities

### New Capabilities

(Ninguna: la normalización es parte del comportamiento ya dueño de `input-translation` — convertir lo que escribe el jugador en un comando seguro para el parser.)

### Modified Capabilities

- `input-translation`: la vía de envío directo pasa a ser condicional (normalización desactivada o entrada que no parece conversacional); el modo `auto` gana la excepción de comando normalizado; la normalización misma-idioma se añade como ruta con heurística, LLM y fallback; la desambiguación relaja el descarte (candidatas iguales al comando principal se conservan) y explicita la multientención (elección siempre, una candidata por intención); los límites de uso distinguen traducción obligada (429) de normalización opcional (fallback directo).
- `chat-interface`: el diálogo de nueva partida y los ajustes por partida incorporan la activación de la normalización conversacional, con su conmutador en la conversación y persistencia por partida.

## Impact

- `server/src/lang/resolve-input.ts`: ruta de normalización mismo-idioma y excepción de `useOriginal` en `auto`; nuevo campo `normalizationEnabled` en las opciones.
- `server/src/lang/conversational.ts` (nuevo): heurística pura `looksConversational`.
- `server/src/llm/translation-prompt.ts`: cláusulas de normalización y multientención en el prompt de sistema.
- `server/src/web/game-routes.ts`: alta de partida (campo del cuerpo), `GET /sessions/:id` (exposición), `PATCH /sessions/:id/settings` (conmutador), resolución de turno y de edición (pasar el ajuste), aviso de fallback en `notices`.
- `server/src/store/repositories.ts`: campo `normalizationEnabled` (opcional, heredadas → `true`) y método `setNormalization`.
- `client/src/components/GameList.tsx` (diálogo de nueva partida), `client/src/components/Conversation.tsx` (conmutador junto al de estilización), `client/src/App.tsx` (alta con la opción), `client/src/session-prefs.ts` (prellenado), `client/src/api.ts` (tipos), `client/src/i18n.ts` (claves en 6 idiomas).
- Tests: servidor (heurística, `resolveInput`, rutas de partida, repositorio) y cliente (diálogo, conmutador, preferencias).
- Sin cambios en el esquema de respuesta del LLM (`TranslationResultSchema`), en el contrato con dfrotz ni en dependencias nuevas.

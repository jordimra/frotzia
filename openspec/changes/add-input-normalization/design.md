# Design

## Context

La motivación está en `proposal.md` (Why). Estado actual que acota el enfoque:

- `resolveInput` (`server/src/lang/resolve-input.ts`) decide qué se envía a dfrotz con tres vías: idioma de juego desconocido → envío directo; `playerLanguage` igual al idioma del juego → envío directo **sin LLM**; resto → llamada `translate` con `TranslationResultSchema` (`{ command, sourceLanguage, confidence, ambiguous, alternatives }`), desambiguación con filtrado determinista y colapso (<2 candidatas distintas → comando principal), y regla `useOriginal` en modo `auto` (preserva abreviaturas del parser).
- En modo `auto` la llamada al LLM ya ocurre siempre (detección de idioma); el coste de normalizar prosa allí es nulo.
- El patrón del conmutador de estilización está replicado en todos los niveles: campo en `PlaySessionDoc` + `setStyling` en el repositorio, `PATCH /sessions/:id/settings` (con 409 si el proveedor falta), alta de partida con opción del diálogo (`GameList`), conmutador en `Conversation`, prellenado vía `LastNewGameOptions` (`session-prefs`).
- Los avisos viajan en `notices[]` con `NoticeCode` (`server/src/game/notices.ts`); el cliente traduce el código con claves i18n.
- Restricción: el esquema de respuesta del LLM no cambia (spec `llm-provider` vigente) y dfrotz sigue recibiendo exactamente una línea saneada por turno.

## Goals / Non-Goals

**Goals:**

- Normalizar prosa conversacional a comandos simples del parser en ambas vías (traducción entre idiomas y mismo idioma), con conmutador por partida al modo de la estilización.
- Multientención: pedir siempre elección, una candidata por intención.
- Fallback sin corte de turno cuando la normalización no puede completarse.
- Heurística determinista y testeable que acote las llamadas extra al LLM a entradas que parecen prosa.

**Non-Goals:**

- No se modifica `TranslationResultSchema`, ni se añade método al proveedor LLM.
- No se toca el contrato con dfrotz ni la estilización de salidas.
- No hay ajuste global de usuario (runtime settings): el conmutador es por partida, como la estilización.
- No se ejecuta ninguna intención en silencio para multientención (siempre se pide elección).
- No hay UI para configurar la heurística ni sus marcadores.

## Decisions

### D1 — Dónde se aplica la normalización (asimetría de coste entre vías)

La vía entre idiomas ya llama al LLM en cada turno: ampliar `translationSystemPrompt` con las cláusulas de normalización y multientención la obtiene **sin llamadas ni latencia añadidas**. El conmutador no condiciona esta vía: una traducción literal de prosa («let's try to advance toward the north…») es inutilizable para el parser de todos modos, y la cláusula de normalización mejora la traducción existente.

La vía mismo-idioma sí añade una llamada **solo** cuando el conmutador está activado y la heurística (D3) marca la entrada como conversacional; los comandos cortos nunca llegan al LLM.

Alternativa considerada: dos variantes de prompt conmutables (con y sin cláusula de normalización). Descartada: complejidad de prompts y comportamiento roto (traducción literal de prosa) con el conmutador apagado en la vía entre idiomas.

### D2 — Campo de sesión `normalizationEnabled`

Campo **opcional** en `PlaySessionDoc` (patrón `gameLanguage`/`pinned`, no el requerido de `stylingEnabled`): las sesiones heredadas se leen como activadas (`session.normalizationEnabled !== false`) sin migración de datos. Alta de partida: `body.data.normalizationEnabled ?? true` en los dos sitios de creación. `GET /sessions/:id` lo expone. `PATCH /sessions/:id/settings` lo acepta **sin** comprobación de disponibilidad (el traductor siempre existe; no hay estado «no configurado» que guardar con 409 como en estilización). Repositorio: `setNormalization(id, enabled)` espejo de `setStyling`.

Defecto activado: la petición del usuario es que la transformación ocurra; la heurística limita el gasto a prosa y el usuario puede desactivar por partida.

### D3 — Heurística `looksConversational` (módulo puro nuevo `server/src/lang/conversational.ts`)

Función determinista `(texto, idioma) => boolean`, sin LLM. Marca conversacional si se cumple alguna señal:

1. **Marcadores por idioma** (6 idiomas de la interfaz, ~6-8 frases fuertes cada uno: «vamos a», «a ver», «creo que», «quisiera» / «let's», «try to», «i want», «i think» / …). Comparación sin mayúsculas ni diacríticos (NFD) y con límite de palabra. Marcadores débiles («por favor», «please») excluidos: falsos positivos consumen cuota.
2. **Conjunciones entre cláusulas** («y», «and», «et», «und», «e» en italiano/portugués…): delatan multientención («avanza al norte y coge la lámpara»), que la spec debe poder pedir por elección en la vía mismo-idioma. Se excluye la «e» española: es la abreviatura de «este» en los parsers.
3. **Puntuación multiclauscla**: punto y coma o dos o más comas; una entrada así no puede ser un comando simple de todas formas.
4. **60+ caracteres**: la entrada larga tiende a prosa.

Asimetría de errores que fija los umbrales: falso positivo (comando largo enviado al LLM) = cuota mínima y el prompt devuelve el comando casi tal cual; falso negativo (prosa enviada directa) = comportamiento actual (el parser no la entiende). Se prefieren umbrales que cazan prosa.

El idioma para marcadores y conjunciones es el idioma efectivo del juego; si el jugador mezcla idiomas en `auto`, las señales estructurales (3 y 4) sirven de red de seguridad.

Alternativa considerada: detectar «no parece comando» con patrones verbo+sustantivo. Descartada: el vocabulario del parser es específico de cada juego y no está disponible en el servidor.

### D4 — Reutilizar `resolveInput`, esquema y prompt (prompt único ampliado)

`ResolveInputOptions` gana `normalizationEnabled: boolean`. La rama mismo-idioma pasa a: envío directo si el conmutador está apagado o la heurística no marca; si no, llamada `translate` con el `TranslateContext` existente (sin campos nuevos) y el resultado pasa por la **misma** desambiguación y saneado que la traducción. La lógica de desambiguación/colapso/saneado final se extrae a un helper compartido dentro de `resolve-input.ts` (las dos vías la usan; evita duplicar el filtrado determinista).

`translationSystemPrompt` se amplía con dos cláusulas: (a) si la entrada es prosa conversacional, devuelve el comando simple del parser que exprese la intención; si ya es un comando válido del parser, conserva sus abreviaturas y sintaxis; (b) varias intenciones de juego distintas → `ambiguous: true` con una alternativa por intención, nunca elegir en silencio.

Alternativas consideradas: método nuevo `normalize` en el proveedor con esquema propio (descartado: duplica pipeline de saneado, desambiguación y cuota, y deriva el esquema); prompt dedicado solo a normalización (descartado: un prompt único cubre ambas vías porque la traducción ya exige «command en el idioma del juego»).

### D5 — Excepción `useOriginal` en modo auto

En `auto` la llamada al LLM ya existe (detección), así que la normalización no añade coste: solo cambia la regla final. `useOriginal` se mantiene salvo que el conmutador esté activado **y** la heurística marque la entrada como conversacional; en ese caso se usa el `command` normalizado. Con el conmutador apagado, el modo `auto` queda exactamente como hoy.

### D6 — Fallback sin corte y aviso

En la rama de normalización de `resolveInput`:

- `LlmUnavailableError` (sin LLM configurado) → envío directo **silencioso**, espejo del comportamiento ya vigente en la vía entre idiomas.
- `LlmLimitError`, esquema inválido u otro error → envío directo de la entrada saneada (el turno **no** se corta). Contrast con la vía entre idiomas, donde el límite agotado responde 429: allí la traducción es obligatoria para que el comando signifique algo; aquí la entrada cruda está en el idioma del juego y es interpretable por el parser, y la normalización es una mejora opt-in.

`ResolveInputResult` (variante `send`) gana un flag opcional `normalizedFallback: boolean`; `game-routes` lo traduce a `notice("input_not_normalized", "info", activeTurn)` en `notices` del turno y de la edición. El cliente traduce el nuevo código con una clave i18n en los 6 locales.

### D7 — Multientención y descarte relajado de candidatas

La cláusula (b) del prompt (D4) fuerza `ambiguous` con una alternativa por intención; la primera coincide con `command`. El filtrado determinista vigente descartaba además las candidatas iguales al comando principal, así que la multientención de dos intenciones colapsaría al primer comando enviado en silencio — contradiciendo «pedir elección siempre» en las dos vías.

Decisión del usuario: **se relaja el descarte** — solo se descartan las duplicadas entre sí (por `commandKey`) y las iguales a la entrada (ecos); las candidatas iguales al comando principal se conservan. La multientención ofrece así todas las intenciones → `clarify`. El colapso (<2 candidatas) se mantiene: con una sola candidata tras el filtrado sigue enviándose el comando principal. Efecto colateral acotado: en una ambigüedad simple, si el modelo propone la interpretación principal como candidata, ahora aparece entre las opciones y el usuario elige (antes se enviaba la principal en silencio). Implica modificar el requisito «Desambiguación» de la spec principal (delta MODIFIED).

### D8 — Vía de edición

`resolveInput` se comparte entre turno normal y edición de mensaje (requisito vigente «Resolución de la entrada editada»): la normalización se aplica a la edición sin trabajo adicional. `clarify` → la edición no se aplica (vigente). Fallback → la edición se aplica con el aviso en `notices` (el mecanismo `edited.notices` ya existe).

### D9 — UI e i18n

- `Conversation.tsx`: botón conmutador junto al de estilización (mismo patrón: `aria-pressed`, icono, etiqueta/tooltip de diccionario, `changeSetting({ normalizationEnabled })`).
- `GameList.tsx`: opción en la rejilla del diálogo de nueva partida (mismo patrón de control que estilización); la rejilla pasa a «dos columnas» con filas que fluyen (cinco opciones).
- `session-prefs.ts`: `LastNewGameOptions` gana `normalizationEnabled` (prellenado; valores heredados sin el campo se leen como `true`).
- `App.tsx`: el alta pasa la opción en el cuerpo de creación.
- `api.ts`: tipos de detalle de sesión y de `updateSettings`.
- `i18n.ts`: claves nuevas (etiqueta/tooltip del conmutador + aviso `input_not_normalized`) en los 6 locales.

## Risks / Trade-offs

- [Falso positivo de la heurística en comandos verbosos válidos («open the very old rusty mailbox with the brass key») consume cuota] → el prompt instruye conservar sintaxis del parser y el LLM devuelve el comando casi tal cual; umbrales y marcadores viven en un solo módulo y son ajustables sin tocar specs.
- [La LLM «sobree-normaliza» un comando largo válido altering abreviaturas] → cláusula (a) del prompt lo prohíbe explícitamente; el conmutador permite desactivar por partida; el coste acotado a entradas largas.
- [Sesiones heredadas activan la normalización por defecto y sube el consumo de cuota tras el despliegue] → la heurística solo dispara con prosa; los límites de usuario siguen aplicándose (con fallback graceful, sin 429); conmutador disponible de inmediato.
- [Aviso `input_not_normalized` repetido cada turno si el proveedor falla durante prosa sostenida] → severidad `info`, un aviso por turno afectado; con el LLM sin configurar no hay aviso (fallback silencioso).
- [Contratos aditivos (campo opcional en alta/patch/detalle)] → clientes antiguos ignoran el campo; el servidor usa su defecto. Sin ruptura.

## Migration Plan

- Sin migración de datos: campo opcional en MongoDB, lectura con defecto `true` (patrón `pinned`/`gameLanguage`).
- Despliegue con el flujo vigente (`npm run deploy -- --skip-checks`, tests en local antes); verificación con `curl.exe http://servidor:1111/health`.
- Rollback: redesplegar la imagen anterior; los documentos con el campo extra son inofensivos para el código viejo (el driver de Mongo tolera campos desconocidos).

## Open Questions

- Ajuste fino de la lista de marcadores y de los umbrales (60 caracteres, 2 cláusulas): puede iterarse tras el despliegue observando consumo de cuota; los constantes quedan aislados en `conversational.ts` y no cambian specs ni tareas.

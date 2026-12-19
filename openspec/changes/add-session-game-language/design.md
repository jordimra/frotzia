# Design

## Context

Ver proposal.md (Why). Estado actual: el idioma del juego vive solo en el documento del juego (`games.gameLanguage`, detectado o manual); `gameLanguageOf(deps, gameId)` lo lee y lo consumen la ruta de turnos, la de edición (traducción) y la preparación de la intro (estilización del turno 0). La partida (`PlaySessionDoc`) ya tiene `playerLanguage` por partida con default `auto`, su PATCH de ajustes y su selector en la conversación; el diálogo de nueva partida elige `playerLanguage`, estilización y streaming. El cliente no recibe el idioma del juego en ningún endpoint.

## Goals / Non-Goals

**Goals:**

- Idioma del juego elegible por partida (`auto` por defecto) al crear y desde los ajustes de la conversación, con el mismo patrón que `playerLanguage`.
- Todo consumo del idioma del juego use el idioma efectivo de la partida (override o idioma del juego).

**Non-Goals:**

- No se toca la detección del idioma del juego (language observer): sigue actualizando el documento del juego; el override solo ensombrece esa sesión.
- No se fija el idioma del juego por administración desde la partida (el PATCH admin de juegos existe y no cambia).
- No se migran documentos heredados: el campo ausente se lee como `auto`.

## Decisions

- **D1 — Modelo**: `PlaySessionDoc.gameLanguage?: string` (`"auto"` o ISO 639-1); los documentos heredados sin el campo se leen como `auto` (helper único, patrón de `sessionStatus`). Nuevo `setGameLanguage` en repositorios, espejo de `setPlayerLanguage`.
- **D2 — Idioma efectivo**: helper `effectiveGameLanguage(session, gameDocCode)`: el override si difiere de `auto`, y si no el código del documento (o `null` si tampoco hay). Sustituye a `gameLanguageOf` en sus tres consumidores: ruta de turnos y de edición (traducción y estilización vía `turnDepsOf`) y `prepareSession` (estilización de la intro). `gameLanguageOf` sigue leyendo el documento; el helper combina ambos.
- **D3 — API**: `createBody` ganha `gameLanguage: languageOrAuto.default("auto")` (misma validación que `playerLanguage`); la creación lo persiste y lo incluye en la respuesta; el detalle (`GET /sessions/:id`) expone `session.gameLanguage ?? "auto"`; `settingsBody` lo acepta opcional y el PATCH lo persiste con el mismo mapeo de 400 que `playerLanguage`. Sin 409: a diferencia de la estilización, no depende de proveedor alguno.
- **D4 — Cliente**: selector de idioma del juego con las mismas opciones que el de escritura (`PLAYER_LANGUAGES`), en el diálogo de nueva partida (default `auto`, recordado en `LastNewGameOptions.gameLanguage` para el prellenado) y en los ajustes de la conversación (junto al de escritura, deshabilitado con `busy`, vía `changeSetting`). Nueva clave `gameLanguage` en los 6 idiomas.
- **D5 — Detección intacta**: `observeGameOutput` sigue detectando y actualizando el documento del juego; una partida con override no se ve afectada (su idioma efectivo es el override) y las de `auto` se benefician de la detección.

## Risks / Trade-offs

- [Override erróneo del usuario] → la estilización asumirá el idioma equivocado y la validación de hechos puede fallar: el turno se entrega en RAW con aviso visible, nunca en silencio. La traducción también puede degradar; el usuario ve el efecto y puede volver a `auto`.
- [Sesiones heredadas sin el campo] → lectura como `auto`: comportamiento idéntico al actual, sin migración.
- [El intro stream estiliza con el idioma efectivo de la creación] → coherente: la partida nace con su override aplicado.

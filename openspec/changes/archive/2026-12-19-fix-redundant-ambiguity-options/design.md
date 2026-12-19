# Design

## Context

Ver proposal.md (Why). Estado actual: el prompt de traducción (mismo texto inline en `openai-compatible.ts` y `ollama-provider.ts`) pide «ambiguous si hay más de una interpretación razonable y alternatives con las candidatas» sin criterio de distinción. `resolveInput` devuelve `translation.alternatives` tal cual (rellenando `display` vacío con `command`): sin deduplicar y sin comparar con `command` ni con la entrada. Un `clarify` con candidatas vacías o repetidas no aporta elección: con lista vacía el cliente no pinta panel de opciones ni crea turno (callejón sin salida). El cliente ya muestra `display || command` y envía `command` con `resolved: true`.

## Goals / Non-Goals

**Goals:**

- Que la desambiguación solo aparezca con opciones genuinamente distintas y no repita lo que el jugador ya escribió.
- Que ningún caso termine en un panel de opciones vacío o de una sola opción sin turno.

**Non-Goals:**

- No cambian el esquema `{ command, display }`, los umbrales de confianza, la vía de envío resuelto ni el cliente.
- No se fuerza por código la granularidad semántica del modelo: el filtrado determinista elimina ecos, duplicados y equivalencias exactas, pero «fragmentar menos sinónimos» depende del prompt (D1) y se verifica empíricamente contra el relay.

## Decisions

- **D1 — Prompt con criterio de distinción**: el system prompt (mismo texto en ambos adaptadores) pasa a exigir: `ambiguous` solo con dos o más interpretaciones genuinamente distintas — distinto objeto o acción del parser según el contexto reciente del juego; los sinónimos o paráfrasis de la misma intención no son desambiguación y, si existe un único comando razonable, `ambiguous` es `false`. `alternatives`: solo comandos del juego semánticamente distintos entre sí y de `command`, nunca la entrada del jugador ni una paráfrasis de ella, con los nombres que el contexto del juego sugiere para el parser.
- **D2 — Filtrado determinista en resolveInput**: clave de comparación normalizada (recorte, colapso de espacios, sin mayúsculas — dfrotz no distingue mayúsculas en comandos). Se descartan las candidatas cuya clave de comando iguale a la del comando principal (`translation.command`) o a la de la entrada saneada (el modelo reprodujo lo que el jugador ya escribió) y las duplicadas entre sí (se conserva la primera, con su `display`). El orden de las conservadas no cambia.
- **D3 — Colapso a menos de dos**: si tras el filtrado quedan menos de dos candidatas distintas, la desambiguación no aporta elección y se continúa con el camino de envío existente (comando principal, con la misma lógica `auto`/`useOriginal` y el saneamiento final de siempre). Cubre también `ambiguous: true` con candidatas vacías — hoy un callejón sin salida.
- **D4 — Sin cambios de cliente**: el cuerpo `clarify` sigue siendo pares `{ command, display }`; solo cambia su contenido (filtrado) y cuándo llega.

## Risks / Trade-offs

- [El modelo sigue fragmentando sinónimos] → el filtrado no detecta paráfrasis semánticas; se mitiga con el prompt (D1) y se verifica empíricamente contra el relay con la entrada real (`mirar arroyo`).
- [El colapso envía el comando principal pese a `ambiguous: true` o a la confianza baja] → es la única opción coherente cuando no hay candidatas distinguibles (pedir elección con lista vacía o de una sola opción es un callejón sin salida); el usuario puede reformular si el resultado no le gusta.
- [Comparación sin mayúsculas puede descartar comandos que el parser distinguiese] → dfrotz es insensible a mayúsculas en comandos; el descarte es correcto.

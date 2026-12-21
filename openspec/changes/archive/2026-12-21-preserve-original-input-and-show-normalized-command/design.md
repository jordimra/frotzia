# Design

## Context

Ver proposal.md (Why). Estado actual: `runTurn` recibe solo el comando resuelto y persiste `input` y `command` con ese mismo valor (`turn-engine.ts`), y `editTurn` (rollback) hace lo mismo con la entrada reejecutada. `TurnDoc` ya define ambos campos desde el orquestador inicial (6.3), por lo que no hay cambio de esquema. La vía de resolución es `resolveInput` (`lang/resolve-input.ts`), que sana la entrada una sola vez y devuelve `command`; la entrada saneada del jugador no sale de la función. El cliente recarga la sesión desde la base de datos tras cada turno y edición (`applyResult` → `reload`), de modo que el mensaje del jugador se pinta siempre desde `turns.input`. La visibilidad por hover del control de edición ya usa el patrón `opacity-0 group-hover:opacity-100 no-hover:opacity-100` (variante `no-hover` declarada en `index.css`).

## Goals / Non-Goals

**Goals:**

- El turno registra la entrada del jugador tal como la escribió (saneada) y el comando enviado a dfrotz como datos separados, en turno normal y en edición.
- El detalle de sesión expone el comando por turno y la conversación lo muestra junto al control de edición cuando difiere de la entrada.

**Non-Goals:**

- El flujo de elección de desambiguación: el turno sigue registrando como entrada el comando elegido (la frase original no viaja al servidor); fuera de alcance.
- El comportamiento del prompt de normalización cuando colapsa multientenciones en un solo comando («mira el poster y luego elmacetero» → `examinar poster`): es calidad del LLM, tema aparte.
- Los cuerpos de respuesta de turno y edición: no cambian; el cliente obtiene todo del detalle de sesión tras recargar.

## Decisions

- **D1 — `runTurn`/`editTurn` reciben la entrada original como parámetro opcional `originalInput` (por defecto, el comando) y persisten `input: originalInput ?? input`, `command: input`.** Alternativa considered: parámetro obligatorio —más estricto, pero obliga a tocar todas las llamadas directas de los tests de integración; opcional con default documentado mantiene compatibilidad y los dos llamadores de producción se actualizan en este cambio. `editTurn` acepta `originalInput` como último parámetro opcional (TypeScript no admite opcionales entre obligatorios).
- **D2 — `resolveInput` expone `sanitizedInput` en su resultado `send`** (la entrada del jugador saneada). Alternativa: volver a sanear `r.input` en las rutas —duplica trabajo y arriesga divergencia entre lo que se envía y lo que se registra. Las rutas de turno y edición la pasan a `runTurn`/`editTurn`; en la vía `resolved` (elección de desambiguación) la entrada es el propio comando.
- **D3 — `turnView`/`TurnRow` exponen `command`** en el detalle de sesión. El turno 0 lleva `command: ""` y el cliente solo pinta el bloque del jugador con `t.number > 0 && t.input` (condición existente), así que la introducción no se ve afectada.
- **D4 — Visualización en `Conversation.tsx`:** un `span` junto al botón de edición con las mismas clases de visibilidad que este (`opacity-0 group-hover:opacity-100 no-hover:opacity-100`, más `focus-visible:opacity-100`), `title={t.command}` como respaldo del texto truncado y condición `t.command !== t.input`. Sin claves i18n: el contenido es el comando en sí, no hay texto de interfaz.
- **D5 — Compatibilidad con turnos anteriores sin migración:** los turnos ya persistidos tienen `input == command`, así que no muestran comando adicional y el relleno de la edición queda igual. Los nuevos turnos preservan la entrada original.

## Risks / Trade-offs

- [Tests que codifican la conflación actual] → actualizar las aserciones: edición traducida (`game-routes.dfrotz.integration.test.ts`, `input` pasa a ser `sur`) y normalización mismo-idioma (`game-routes.integration.test.ts`, añadir aserción de `input`).
- [El extracto de búsqueda de partidas (`makeExcerpt`) pasa a usar la entrada original] → comportamiento coherente con lo que escribió el jugador; no requiere acción.
- [Un llamador futuro olvide `originalInput` y vuelva a confluir] → el parámetro queda documentado en `runTurn`; los dos llamadores de producción se cubren con pruebas de persistencia en este cambio.

## Migration Plan

Sin migración de datos: el detalle de sesión añade un campo aditivo (`command`) y los documentos anteriores siguen siendo válidos. Despliegue con `npm run deploy -- --skip-checks` (única vía al servidor) y verificación de `/health`. Rollback: revert del commit; los turnos nuevos con entrada original se leen correctamente con el código anterior (muestra `input`, que es la entrada original).

# Design

## Contexto

Crear una partida ejecuta `POST /sessions` (`server/src/web/game-routes.ts`): lanza `dfrotz` con la historia, toma la salida de introducción (`Interpreter.start`, que consume todo hasta el primer prompt), la persiste como turno 0 (`startGame` → `persistTurn`) y, al persistir, guarda el estado con `saveGame`. `saveGame` envía el `saveVerb` y espera el diálogo de fichero (`FILE_DIALOG_PROMPT`). Ese supuesto solo se cumple con Advent.

Con PuebloFantasma, la introducción es un menú: el `save` del menú no abre el diálogo y `saveGame` devuelve `no_dialog`. Con Aisle, el juego no permite guardar: se trata como juego sin guardado (ver D5).

El catálogo ya tiene un manifiesto opcional `catalog.json` en `STORIES_DIR` (`server/src/game/discovery.ts`, validado con Zod). Ahí es donde viven los títulos asignados a mano, así que las entradas de introducción van en el mismo sitio.

## Objetivos

- Crear partidas de cualquier juego del catálogo que tenga una secuencia de introducción declarada.
- Mantener el comportamiento actual para los juegos sin configuración (Advent).
- Sustituir el 500 genérico por un error identificable cuando la introducción no llega a un estado jugable.

## No objetivos

- Detectar automáticamente la secuencia de introducción. La configuración es explícita por juego.
- Cambiar el catálogo a MongoDB (eso llega con la tarea 4.2 del cambio original).
- Cambiar el flujo de turnos normales ni el de edición.

## Decisiones

### D1. Configuración en `catalog.json`

Cada entrada de `catalog.json` acepta `introInputs?: string[]`. Se valida con Zod en el descubrimiento: cada línea sin saltos de línea y con longitud máxima (200 caracteres), lista máxima de 10 entradas. Una entrada inválida deja esa historia fuera del catálogo y registra el motivo, igual que un `gameId` duplicado.

Alternativa descartada: una tabla fija en el código para PuebloFantasma y Aisle. Obliga a un despliegue por cada juego nuevo y mezcla contenido con código.

### D2. Secuencia de creación

Al crear la partida, después de la introducción y antes del guardado:

1. Se envía cada entrada de `introInputs` con `Interpreter.send`, en orden. Cada respuesta se acumula.
2. La salida del turno 0 es la salida de las entradas. Así el jugador ve la escena de inicio y no el menú. Si el juego no declara entradas, el turno 0 es la introducción, como antes.
3. Se guarda con `saveGame` como hasta ahora.

Si `saveGame` devuelve `no_dialog` (el juego no está en un prompt de juego), la creación falla con `intro_not_reached`. Si el juego termina durante la secuencia, se mapea a `session_ended`, igual que en el resto de la API.

Alternativa descartada: detectar el prompt de juego antes de guardar con una heurística de texto. Es más frágil que dejar que el propio guardado confirme que el estado es utilizable.

### D3. Errores

- `intro_not_reached` → HTTP 422 con `{ error: "intro_not_reached", message }`.
- El motivo completo (salida acumulada, `reason` de `saveGame`) va al log del servidor con `console.error` y el id de sesión, sin datos del usuario.
- El cliente añade un mensaje específico en `i18n.ts` para este código, en los seis idiomas.

### D4. Resultados de la investigación (contenedor de producción, `dfrotz` directo)

**PuebloFantasma** (tarea 1.1, confirmado):

- La introducción es un menú con las opciones "Iniciar el Juego", "Restaurar un juego salvado", "Mostrar Créditos", "Info sobre el juego" y "Salir". Responde a pulsaciones de una tecla, no a números: `1`, `n`, `s`, `a`, `e` no cambian el menú; `i` y `c` abren la información y los créditos.
- La tecla `j` inicia el juego: aparece la escena ("Estás en un Pueblo Fantasma…") y el `save` abre el diálogo de fichero y escribe el fichero (`probe.qzl`).
- Secuencia confirmada: `introInputs: ["j"]`. Un `save` sin `j` previa, como hace hoy el servidor, falla con `no_dialog`.

**Aisle** (tarea 1.2, confirmado, no compatible):

- La introducción necesita una pulsación para continuar: sin ella el juego responde `EOT` de inmediato. Con `introInputs: [" "]` (una pulsación) aparece la escena ("Late Thursday night…") y el prompt `>`.
- Después, el primer prompt (`>Say , dammit.`) acepta cualquier comando y el juego termina con "The end of story. But not the only story…".
- `save` en cualquier momento responde "You cannot save." y no abre el diálogo. Ninguna secuencia probada (una, dos, tres o cuatro pulsaciones; con o sin `look` antes) produce un estado guardable.
- Conclusión: el juego impide guardar por diseño. Se trata como juego sin guardado (D5).

### D5. Juegos sin guardado

`catalog.json` acepta `saves?: boolean` por historia (por defecto `true`). Con `saves: false`:

- La creación y cada turno se ejecutan sin `saveGame`: el turno se persiste con salida y entrada, sin fichero de save.
- La edición de un mensaje (rollback) responde 422 `save_unavailable`, y el cliente no muestra el icono de editar en esa partida. La API expone `savesSupported` en el detalle de la sesión para ello.
- Si el proceso se pierde (expulsión por inactividad o reinicio del servidor), no hay save desde el que rehidratar: la partida pasa a `session_ended` (410) con un mensaje claro en lugar de intentar restaurar.
- El listado de partidas expone `continuable` (booleano). Las partidas con guardado (Advent, PuebloFantasma) son siempre `true`: se rehidratan desde su save, también tras reinicios. Solo las partidas sin guardado pasan a `false`, y solo cuando su proceso se ha perdido o el juego ha terminado; el servidor persiste ese estado como `finished` en la sesión. El panel lateral muestra esas partidas con un candado y el título atenuado.
- El cliente avisa antes de crear la partida (confirmación) y muestra un aviso permanente en la conversación: la partida no se guarda y, al abandonarla, no podrá continuarse.
- Aisle termina tras el primer comando; la interfaz lo muestra como fin de la partida.

Alternativa descartada: excluir Aisle del catálogo. Es más simple, pero impide jugarlo aunque sea una experiencia de un turno.

## Riesgos

- **Juegos con efectos al empezar**: las entradas de introducción se ejecutan en la partida real. Se limitan a una lista corta y declarada por el administrador del catálogo.
- **Configuración incorrecta en producción**: una secuencia equivocada hace que la creación falle con `intro_not_reached`, no que corrompa datos. El guardado ocurre después de la secuencia, y si falla no se persiste nada.
- **Tiempo de respuesta**: cada entrada espera su turno con el mismo timeout que un turno normal. Una secuencia larga puede tardar; se mide en la verificación.
- **Cambio de API**: añade un código de error nuevo. Los clientes que no lo conozcan lo tratan como error genérico, como hoy.

## Verificación

- Tests unitarios de la validación de `introInputs` en el descubrimiento.
- Tests unitarios de la secuencia de creación con un intérprete falso: entradas enviadas en orden, salida acumulada, `no_dialog` mapeado a `intro_not_reached`.
- Integración de `POST /sessions` con los tres juegos (requiere `DFROTZ_PATH` y fixtures), igual que `game-routes.dfrotz.integration.test.ts`.
- E2E: crear partida de un juego que no sea el primero del selector y comprobar que la conversación muestra la escena de inicio.
- Verificación manual en el servidor de producción antes de dar el cambio por cerrado.

### Resultados de la verificación manual (tarea 6.3)

Servidor real con `dfrotz` 2.54, MongoDB 7.0 en replica set y las historias de `fixtures/stories`:

| Juego          | Creación      | Turno 0                        | Guardado         |
| -------------- | ------------- | ------------------------------ | ---------------- |
| Advent         | 201 en 0,99 s | introducción original          | turno 0 con save |
| PuebloFantasma | 201 en 1,49 s | escena de inicio (sin el menú) | turno 0 con save |
| Aisle          | 201 en 0,88 s | escena tras la pulsación       | sin save         |

- El catálogo expone `savesSupported` correcto para los tres juegos.
- Editar un turno de Aisle responde 422 `save_unavailable`; el turno de Aisle responde 200 y el juego termina con "The end of story".
- Si el intérprete de un juego sin guardado muere, el turno responde 410 `session_ended`, la sesión queda `finished` y el listado la marca `continuable: false`.
- Con la configuración incorrecta (PuebloFantasma sin `introInputs`), la creación responde 422 `intro_not_reached` y el log recoge el `gameId`, el id de sesión y la salida completa del menú.
- Tras reiniciar el servidor, una partida de PuebloFantasma se rehidrata desde su save y sigue admitiendo turnos.

El coste de la secuencia de introducción es una entrada adicional por juego: PuebloFantasma tarda 0,5 s más que Advent. Ninguna partida superó los 1,5 s.

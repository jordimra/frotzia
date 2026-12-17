# Proposal

## Why

Crear una partida solo funciona con Advent. Al crear una partida de otro juego del catálogo, el servidor responde 500 y el usuario no puede jugar.

La causa es que la creación asume que la introducción de cualquier juego termina en un prompt de juego normal, donde el guardado inicial (`saveVerb`, por ejemplo `save`) abre el diálogo de fichero. Eso no ocurre con todos los juegos:

- **PuebloFantasma** arranca en un menú ("Iniciar el Juego", "Restaurar un juego salvado", …). Un `save` en el menú no abre el diálogo de fichero, así que la creación falla. Con la tecla `j` ("Iniciar el Juego") el juego sí entra en la partida y el guardado funciona.
- **Aisle** no permite guardar: tras una pulsación de introducción, su primer prompt acepta un comando y el juego termina ("The end of story"); `save` responde "You cannot save.". Ninguna secuencia de entradas da un estado guardable, así que Aisle no es compatible con el modelo de saves actual (ver design.md, D4).

Los tests de extremo a extremo solo usan Advent, por eso no se detectó antes. Ocultar los juegos que fallan sería una solución temporal; esta propuesta cubre la configuración por juego.

## What Changes

- Cada historia del catálogo puede declarar en `catalog.json` una lista opcional de entradas de introducción (`introInputs`): líneas que el servidor envía al intérprete después de la introducción y antes de guardar el turno 0. Por defecto, la lista está vacía y el comportamiento actual no cambia.
- La creación de partida envía esas entradas, comprueba que el intérprete vuelve a un prompt de juego normal y solo entonces persiste el turno 0 con su save.
- Si la introducción no alcanza un estado en el que el guardado funcione, la creación devuelve un error con un código concreto (por ejemplo `intro_not_reached` o `save_unavailable`) en lugar de un 500 genérico, y registra el motivo en el log del servidor.
- Se configuran las entradas de introducción para PuebloFantasma (`["j"]`, confirmado en producción).
- Los juegos que no permiten guardar se declaran con `saves: false` en `catalog.json`. Se juegan sin guardado: la creación y los turnos no escriben saves, la edición de mensajes (rollback) no está disponible para ellos y, si el proceso se pierde, la partida termina. El cliente oculta la edición en esos juegos y avisa al usuario, antes de crear la partida y mientras juega, de que no se guardará y de que, al abandonarla, no podrá continuarse. Aisle se configura así, con su introducción.
- Los tests de extremo a extremo cubren la creación de partida de los tres juegos del catálogo, no solo el primero.
- **BREAKING**: ninguno para la API pública. El campo `introInputs` es opcional en `catalog.json`.

## Capabilities

### New Capabilities

Ninguna. La configuración de introducción pertenece a la descripción de las historias del catálogo y a la creación de partidas, que ya tienen especificación propia.

### Modified Capabilities

- `game-catalog`: el descubrimiento de historias acepta `introInputs` opcionales por entrada de `catalog.json` y los valida (cadenas de una sola línea, sin saltos de línea, longitud acotada).
- `chat-interface`: el panel lateral marca con un candado y el título atenuado las partidas finalizadas, es decir, las que no pueden continuarse.
- `game-runtime`: la creación de partida envía las entradas de introducción antes del guardado inicial y devuelve errores específicos cuando el juego no alcanza un prompt utilizable. Define además el comportamiento de los juegos sin guardado.

## Impact

- **Código del servidor**: `server/src/game/discovery.ts` (esquema de `catalog.json`), `server/src/game/catalog.ts` y `story-catalog.ts` (propagar `introInputs`), `server/src/web/game-routes.ts` (flujo de `POST /sessions` y mapeo de errores), `server/src/game/interpreter.ts` y `turn-engine.ts` (envío de la introducción y detección del estado de prompt).
- **Datos**: `catalog.json` de `STORIES_DIR` en el servidor de producción, con la configuración de PuebloFantasma y Aisle.
- **Tests**: unitarios de validación de `introInputs` e integración de creación de partida para los tres juegos (requiere `DFROTZ_PATH` y fixtures), más una comprobación de la E2E con un juego que no sea Advent.
- **Operación**: el log del servidor pasa a registrar el motivo de los fallos de creación; no hay cambios de base de datos.

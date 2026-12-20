# save-persistence Specification

## Purpose

Garantiza que cada partida pueda reconstruirse en cualquier turno a partir de saves Quetzal persistidos, valida que cada save corresponde a su historia antes de restaurarlo y ofrece rollback atómico y los meta-comandos de guardar, deshacer y reiniciar.

## Requirements

### Requirement: Save tras cada turno

Tras cada turno completado, incluido el turno 0, el sistema SHALL obtener un save de dfrotz y persistir el turno y su save en una misma transacción, con el número de turno y la referencia `saveId` en el turno. Si el save falla, el turno MUST NOT persistirse y la partida MUST volver a su último save válido.

#### Scenario: Turno guardado

- **WHEN** se completa el turno 5 de una partida
- **THEN** existen en base de datos el turno 5 y un save con número de turno 5, y el turno referencia ese save

#### Scenario: Fallo al guardar

- **WHEN** dfrotz no produce el fichero de save tras el turno 5
- **THEN** el turno 5 no se persiste, el usuario recibe un error y el siguiente turno parte del estado del turno 4

### Requirement: Bytes de save opacos

El sistema MUST almacenar los bytes del save exactamente como los produce dfrotz, en un campo binario, sin descomprimir, interpretar ni transformar el contenido de `CMem` u otros chunks.

#### Scenario: Ida y vuelta sin cambios

- **WHEN** se almacena un save y se recupera para restaurarlo
- **THEN** los bytes entregados a dfrotz son idénticos byte a byte a los producidos originalmente

### Requirement: Validación IFhd antes de restaurar

Antes de cualquier restore, el sistema MUST verificar que el save es un fichero Quetzal (`FORM`/`IFZS`) con chunk `IFhd` cuyo release, serial y checksum coinciden con los de la historia del catálogo. Un save que no supere la validación MUST NOT entregarse a dfrotz.

#### Scenario: Save de la misma historia

- **WHEN** se restaura un save cuyo `IFhd` coincide con la cabecera de la historia
- **THEN** el sistema lo entrega a dfrotz y la partida continúa desde ese turno

#### Scenario: Save de otra historia o de otra versión

- **WHEN** el release, el serial o el checksum del `IFhd` no coinciden con la historia
- **THEN** el sistema rechaza el save, no lo entrega a dfrotz y lo registra como inválido

#### Scenario: Save corrupto

- **WHEN** los bytes no forman un `FORM IFZS` válido o carecen de chunk `IFhd`
- **THEN** el sistema trata el save como inválido

### Requirement: Restauración desde el último save válido

Al reconstruir una partida, el sistema SHALL usar el save válido de mayor número de turno. Si hay saves posteriores inválidos, MUST eliminar en una misma transacción los turnos y saves posteriores al usado e informar al usuario del turno desde el que continúa.

#### Scenario: Último save válido

- **WHEN** se reconstruye una partida cuyo último save (turno 8) es válido
- **THEN** la partida continúa desde el turno 8 sin pérdida de turnos

#### Scenario: Último save inválido

- **WHEN** el save del turno 8 es inválido y el del turno 7 es válido
- **THEN** el sistema restaura el turno 7, elimina el turno 8 y su save, e informa al usuario

#### Scenario: Ningún save válido

- **WHEN** la partida no tiene ningún save válido
- **THEN** el sistema marca la partida como no recuperable y ofrece reiniciarla

### Requirement: Rollback por edición de mensaje

El sistema SHALL permitir editar la entrada de un turno k ≥ 1: restaurar el save del turno k-1, eliminar los turnos ≥ k y los saves > k-1, y ejecutar la entrada editada como nuevo turno k. La eliminación MUST ser atómica y, si el restore o la transacción fallan, la partida MUST quedar sin cambios.

#### Scenario: Edición correcta

- **WHEN** en una partida con 10 turnos el usuario edita la entrada del turno 4
- **THEN** la partida queda con los turnos 0 a 3 originales y un nuevo turno 4 con la entrada editada, sin turnos ni saves posteriores

#### Scenario: Fallo durante el rollback

- **WHEN** falla el restore del save del turno 3 o la transacción de eliminación
- **THEN** los turnos 0 a 10 y sus saves permanecen intactos y la partida sigue jugable en el turno 10

#### Scenario: Edición del turno 0

- **WHEN** el usuario intenta editar el turno 0
- **THEN** el sistema responde 400 sin cambios

### Requirement: Meta-comandos del wrapper

El sistema SHALL reconocer como meta-comandos, antes de cualquier traducción, las entradas cuyo texto completo (sin distinguir mayúsculas ni espacios exteriores) sea `/guardar`, `/deshacer` o `/reiniciar`, o sus alias `/save`, `/undo` y `/restart`. Los meta-comandos MUST NOT traducirse ni enviarse a dfrotz como texto.

#### Scenario: Meta-comando reconocido

- **WHEN** el usuario envía `/Deshacer`
- **THEN** el sistema ejecuta el meta-comando deshacer sin llamar al LLM

#### Scenario: Meta-comando desconocido

- **WHEN** el usuario envía una entrada que empieza por `/` y no es un meta-comando conocido
- **THEN** el sistema responde con la lista de meta-comandos disponibles y no envía nada a dfrotz ni al LLM

### Requirement: Meta-comando guardar

`/guardar` SHALL asegurar que el estado actual está persistido y confirmarlo al usuario. MUST ser idempotente y MUST NOT crear un turno nuevo.

#### Scenario: Guardar estado actual

- **WHEN** el usuario envía `/guardar` en el turno 6
- **THEN** el sistema confirma que el turno 6 está guardado y el número de turnos no cambia

### Requirement: Meta-comando deshacer

`/deshacer` SHALL revertir el último turno con la misma semántica atómica que el rollback, restaurando el save del turno anterior. En el turno 0 MUST informar de que no hay nada que deshacer sin cambios.

#### Scenario: Deshacer el último turno

- **WHEN** el usuario envía `/deshacer` en el turno 6
- **THEN** la partida queda en el turno 5 y el turno 6 y su save se eliminan

#### Scenario: Deshacer en el turno 0

- **WHEN** el usuario envía `/deshacer` en el turno 0
- **THEN** el sistema informa de que no hay turnos que deshacer y no modifica la partida

### Requirement: Meta-comando reiniciar

`/reiniciar` SHALL requerir confirmación explícita del usuario. Una vez confirmado, el sistema MUST eliminar de forma atómica todos los turnos y saves de la partida, lanzar un proceso nuevo y registrar un nuevo turno 0, conservando el glosario de la partida.

#### Scenario: Reinicio confirmado

- **WHEN** el usuario envía `/reiniciar` y confirma
- **THEN** la partida contiene solo un nuevo turno 0 con la introducción del juego y su save

#### Scenario: Reinicio no confirmado

- **WHEN** el usuario envía `/reiniciar` y cancela o no confirma
- **THEN** la partida no se modifica

### Requirement: Conservación de saves

El sistema SHALL conservar indefinidamente los turnos y saves de una partida mientras exista, salvo los descartados por rollback, `/deshacer`, `/reiniciar` o restauración desde un save anterior. El sistema MUST NOT eliminarlos por antigüedad ni por inactividad.

#### Scenario: Partida antigua

- **WHEN** un usuario vuelve a una partida sin actividad desde hace meses
- **THEN** conserva todos sus turnos y puede editar cualquiera de ellos

### Requirement: Borrado de partida

El sistema SHALL permitir al propietario borrar una partida. El borrado MUST eliminar de forma atómica la partida, sus turnos, sus saves y su glosario, y terminar su proceso. Si la transacción falla, MUST NOT eliminarse nada.

#### Scenario: Borrado correcto

- **WHEN** el usuario borra una partida con 20 turnos
- **THEN** no quedan en base de datos la partida, sus turnos, sus saves ni su glosario, y peticiones posteriores sobre ella reciben 404

#### Scenario: Fallo durante el borrado

- **WHEN** falla la transacción de borrado
- **THEN** la partida y todos sus datos permanecen intactos y el usuario recibe un aviso del fallo

### Requirement: Aviso de contratiempos

El sistema MUST informar al usuario de cualquier contratiempo que afecte a su partida (fallo de save, restore, rollback, reinicio o borrado; timeout; fin inesperado del proceso; restauración desde un turno anterior), indicando qué ha fallado y en qué turno queda la partida.

#### Scenario: Rollback fallido

- **WHEN** falla el rollback de una edición en una partida en el turno 10
- **THEN** el usuario recibe un aviso de que la edición no se ha aplicado y de que la partida sigue en el turno 10

#### Scenario: Restauración desde un turno anterior

- **WHEN** la partida se reconstruye desde el turno 7 porque el save del turno 8 es inválido
- **THEN** el usuario recibe un aviso de que se ha perdido el turno 8 y de que la partida continúa desde el turno 7

### Requirement: Exportación del save de una partida

El sistema SHALL permitir al dueño de una partida descargar los bytes de su último save Quetzal válido como fichero, con un nombre derivado de la sesión y el número de turno. Las partidas sin save persistido, incluidos los juegos sin soporte de guardado, MUST responder 404, y las partidas ajenas al usuario MUST tratarse como inexistentes.

#### Scenario: Descargar el último save

- **WHEN** el dueño de una partida solicita la exportación de su save
- **THEN** recibe los bytes del save de mayor número de turno como descarga con nombre de fichero derivado de la sesión y el turno

#### Scenario: Partida sin save

- **WHEN** se exporta el save de una partida que no tiene ningún save persistido
- **THEN** el sistema responde 404

#### Scenario: Partida ajena

- **WHEN** un usuario solicita la exportación del save de una partida de otro usuario
- **THEN** el sistema responde 404

### Requirement: Importación de un save externo

El sistema SHALL aceptar la subida de bytes Quetzal para una partida y MUST validarlos antes de entregarlos a dfrotz: han de formar un `FORM IFZS` con `IFhd` cuyo release, serial y checksum coincidan con la cabecera de la historia. Los que excedan el tamaño máximo MUST rechazarse. En éxito, la partida MUST continuar desde el estado importado, reemplazando su historial anterior de turnos y saves, pues la correspondencia con los turnos de la aplicación no se conoce.

#### Scenario: Importación válida

- **WHEN** se sube un save válido de la misma historia de la partida
- **THEN** la partida pasa a continuar desde el estado del save importado y sus turnos y saves anteriores son reemplazados

#### Scenario: Save de otra historia

- **WHEN** el `IFhd` del fichero subido no coincide con la cabecera de la historia
- **THEN** el sistema responde 400 y la partida no se modifica

#### Scenario: Fichero corrupto

- **WHEN** los bytes subidos no forman un `FORM IFZS` válido o carecen de chunk `IFhd`
- **THEN** el sistema responde 400 y la partida no se modifica

#### Scenario: Tamaño excedido

- **WHEN** el fichero subido excede el tamaño máximo configurado
- **THEN** el sistema lo rechaza y la partida no se modifica

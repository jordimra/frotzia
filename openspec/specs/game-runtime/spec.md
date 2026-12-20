# game-runtime Specification

## Purpose

Gestiona el ciclo de vida del intérprete dfrotz de cada partida: creación de partidas, ejecución de turnos, límites de recursos, tratamiento de diálogos del intérprete y reconstrucción bajo demanda de procesos terminados.

## Requirements

### Requirement: Un proceso dfrotz por partida

El sistema SHALL ejecutar como máximo un proceso dfrotz por partida, lanzado sin shell, con argumentos fijos definidos por el servidor y con el acceso a ficheros del intérprete restringido a un directorio temporal propio de la partida. Ningún dato del cliente MUST formar parte de los argumentos del proceso.

#### Scenario: Lanzamiento del proceso

- **WHEN** el sistema necesita un proceso para una partida que no tiene ninguno activo
- **THEN** lanza dfrotz con el fichero del catálogo y los argumentos fijos, sin pasar por un shell

#### Scenario: Proceso ya activo

- **WHEN** llega un turno para una partida con un proceso activo
- **THEN** el sistema reutiliza ese proceso y no lanza otro

### Requirement: Creación de partida

El sistema SHALL permitir a un usuario autenticado crear una partida a partir de un `gameId` del catálogo y un `playerLanguage` opcional (`auto` por defecto). La preparación MUST ejecutarse en segundo plano. Antes de registrar el turno 0, el sistema MUST enviar al juego las entradas de introducción configuradas para ese juego, si las hay. El turno 0 MUST mostrar la escena de inicio, no el menú previo. Un juego sin entradas configuradas MUST comportarse como antes.

#### Scenario: Partida nueva

- **WHEN** un usuario crea una partida con un `gameId` válido
- **THEN** el sistema registra la partida con estado `creating`, responde de inmediato con su id y, en segundo plano, lanza dfrotz y registra el turno 0 con la introducción al terminar, pasando la partida a `ready`

#### Scenario: Partida con entradas de introducción

- **WHEN** un usuario crea una partida de un juego cuya configuración declara entradas de introducción
- **THEN** la preparación envía esas entradas, comprueba que el juego ha llegado a un prompt de juego en el que el guardado inicial funciona, y solo entonces registra el turno 0 con la salida de la secuencia, sin el menú previo

#### Scenario: Introducción que no llega a un prompt de juego

- **WHEN** tras las entradas de introducción el juego no muestra un prompt de juego en el que el guardado inicial funcione
- **THEN** la partida pasa a estado `failed` con un error de creación identificable, no queda en estado jugable y el sistema registra el motivo en el log

#### Scenario: Fallo al lanzar el intérprete

- **WHEN** dfrotz no arranca o termina antes de producir la introducción
- **THEN** la partida pasa a estado `failed`, no queda en estado jugable y el sistema registra el fallo

#### Scenario: Juego de referencia sin configuración

- **WHEN** un usuario crea una partida de Advent, que no declara entradas de introducción
- **THEN** la preparación produce el mismo turno 0 que antes de este cambio

### Requirement: El juego de una partida se resuelve en su carpeta de origen

El sistema SHALL registrar en cada partida la carpeta de juegos en que se creó y resolver el fichero de sus operaciones (turnos, rollback, reinicio y rehidratación) en esa carpeta, con independencia de la carpeta efectiva vigente del usuario. MUST NOT afectar a las partidas existentes el cambio posterior de la carpeta efectiva mientras el fichero siga disponible.

#### Scenario: Partida sobrevive al cambio de carpeta

- **WHEN** un usuario con una partida creada en `clasics` cambia su carpeta efectiva a `otras` y envía un turno
- **THEN** el turno se ejecuta sobre la partida, resuelta en `clasics`, mientras el fichero exista

#### Scenario: Creación restringida a la carpeta efectiva

- **WHEN** un usuario intenta crear una partida de un juego que no está en su carpeta efectiva actual
- **THEN** el sistema responde 404 sin crear la partida

### Requirement: Ejecución de un turno

El sistema SHALL enviar a dfrotz una única línea de comando por turno y considerar completa la salida cuando detecte el prompt de entrada del intérprete o transcurra un intervalo de inactividad configurable. La salida cruda MUST excluir el prompt final y MUST truncarse a un tamaño máximo configurable.

#### Scenario: Turno normal

- **WHEN** se envía el comando `open mailbox` a una partida activa
- **THEN** el sistema devuelve la salida cruda producida por el juego hasta el siguiente prompt, sin el prompt

#### Scenario: Salida excesiva

- **WHEN** la salida de un turno supera el tamaño máximo configurado
- **THEN** el sistema trunca la salida, lo indica en el turno y mantiene la partida jugable

### Requirement: Un turno a la vez por partida

El sistema MUST procesar como máximo una operación de turno, rollback o reinicio a la vez por partida. Una petición concurrente sobre la misma partida MUST responder 409 sin efectos.

#### Scenario: Turno concurrente

- **WHEN** llega un segundo turno para una partida mientras el primero sigue en curso
- **THEN** el sistema responde 409 al segundo y no envía nada a dfrotz por él

### Requirement: Timeout de turno

Si dfrotz no completa un turno dentro de un límite de tiempo configurable, el sistema SHALL terminar el proceso, marcar el turno como fallido sin persistirlo y MUST dejar la partida recuperable desde su último save válido.

#### Scenario: Intérprete bloqueado

- **WHEN** un turno supera el límite de tiempo
- **THEN** el sistema termina el proceso, responde con error de timeout y el siguiente turno se ejecuta sobre un proceso restaurado desde el último save válido

### Requirement: Diálogos de fichero iniciados por el juego

El sistema SHALL detectar los prompts de nombre de fichero que el intérprete emite cuando el juego ejecuta sus propios verbos de guardar o restaurar, MUST cancelarlos sin escribir ni leer ficheros e informar al usuario de que use los meta-comandos del wrapper.

#### Scenario: El jugador usa el verbo de guardar del juego

- **WHEN** el comando del jugador provoca que dfrotz pida un nombre de fichero
- **THEN** el sistema cancela el diálogo, no crea ningún fichero, no modifica los saves almacenados y muestra un aviso indicando el meta-comando `/guardar`

### Requirement: Terminación inesperada del proceso

Si el proceso dfrotz termina fuera de una operación del sistema (por ejemplo, porque el juego ejecuta su verbo de salir), el sistema SHALL registrarlo y MUST reconstruir la partida desde su último save válido en la siguiente petición.

#### Scenario: El juego termina el proceso

- **WHEN** dfrotz finaliza tras un comando del jugador
- **THEN** el sistema entrega la salida final, informa de que la partida se reanudará desde el último turno guardado y la siguiente petición encuentra un proceso restaurado

### Requirement: Inactividad y límite de procesos

El sistema SHALL terminar los procesos de partidas sin actividad durante un tiempo configurable y MUST respetar un máximo configurable de procesos simultáneos, global y por usuario. Al alcanzar el máximo global, MUST liberar el proceso inactivo más antiguo o responder 503 si no hay ninguno.

#### Scenario: Partida inactiva

- **WHEN** una partida supera el tiempo de inactividad
- **THEN** su proceso termina y el siguiente turno se ejecuta sobre un proceso restaurado desde el último save válido, sin pérdida de turnos

#### Scenario: Límite por usuario

- **WHEN** un usuario con el máximo de procesos activos juega en otra partida
- **THEN** el sistema termina el proceso inactivo más antiguo de ese usuario antes de lanzar el nuevo

#### Scenario: Límite global sin procesos liberables

- **WHEN** se alcanza el máximo global y todos los procesos tienen una operación en curso
- **THEN** el sistema responde 503 sin crear el proceso

### Requirement: Rehidratación bajo demanda

Cuando una partida sin proceso activo recibe una petición que lo necesita (por ejemplo, tras un reinicio del servidor), el sistema SHALL lanzar dfrotz y restaurar el último save válido antes de procesarla.

#### Scenario: Petición tras reinicio del servidor

- **WHEN** tras reiniciar el servidor llega un turno para una partida existente
- **THEN** el sistema restaura la partida desde su último save válido y ejecuta el turno sobre ese estado

### Requirement: Juegos sin guardado

Para un juego sin guardado, el sistema MUST crear partidas y ejecutar turnos sin escribir saves. La edición de mensajes MUST rechazarse con un error identificable, y una partida cuyo proceso se pierde MUST terminar en lugar de intentar restaurarse.

#### Scenario: Creación y turnos sin guardado

- **WHEN** un usuario crea una partida de un juego sin guardado y envía un comando
- **THEN** el sistema registra la introducción y el turno sin escribir ningún save

#### Scenario: Edición rechazada

- **WHEN** un usuario intenta editar un mensaje de una partida sin guardado
- **THEN** el sistema responde con `save_unavailable` y no modifica la conversación

#### Scenario: Aviso al crear

- **WHEN** un usuario va a crear una partida de un juego sin guardado
- **THEN** la interfaz pide confirmación indicando que la partida no se guardará y que, al abandonarla, no podrá continuarse

#### Scenario: Aviso en la conversación

- **WHEN** el usuario tiene abierta una partida sin guardado
- **THEN** la conversación muestra de forma permanente que la partida no se guarda y no podrá continuarse al abandonarla

#### Scenario: Proceso perdido

- **WHEN** el proceso de una partida sin guardado se expulsa por inactividad o el servidor se reinicia
- **THEN** la partida pasa a `session_ended` y el usuario ve que la partida ha terminado

### Requirement: Operaciones de una partida sin juego disponible

Cuando el fichero o la carpeta de una partida dejan de estar disponibles, el sistema MUST rechazar los turnos nuevos, la edición de mensajes, el reinicio y el guardado con un error identificable `game_unavailable` sin efectos, y MUST seguir permitiendo ver todo el progreso, cambiar los ajustes de la partida y borrarla.

#### Scenario: Turno rechazado sin juego

- **WHEN** el fichero de una partida desaparece y el usuario envía un comando
- **THEN** el sistema responde 409 con `game_unavailable`, la conversación no cambia y no se lanza ningún proceso

#### Scenario: Edición y reinicio rechazados

- **WHEN** el usuario intenta editar un mensaje o reiniciar una partida cuyo juego ya no está disponible
- **THEN** el sistema responde con `game_unavailable` y conserva la partida intacta

#### Scenario: Ver el progreso y borrar

- **WHEN** el usuario abre una partida con el juego no disponible
- **THEN** puede leer todo el historial y borrar la partida

### Requirement: Disponibilidad del juego informada por la API

El listado y el detalle de partidas MUST informar la disponibilidad del juego (`gameAvailable`) y, cuando falta, MUST conservar el título a partir de los datos persistidos, con `continuable` en `false` en el listado. Si el fichero vuelve a estar disponible en su carpeta, la partida MUST poder continuarse de nuevo.

#### Scenario: Listado informa disponibilidad

- **WHEN** el listado de partidas incluye una partida con el juego no disponible
- **THEN** su fila incluye su título conservado y `continuable` en `false`

#### Scenario: El juego vuelve

- **WHEN** el fichero de una partida bloqueada se restaura en su carpeta y el usuario envía un turno
- **THEN** el sistema rehidrata la partida desde su último save válido y ejecuta el turno

### Requirement: Estado observable de la preparación

Cada partida MUST tener un estado de preparación observable (`creating`, `ready` o `failed`) informado por la API de partidas. Al arrancar el servidor MUST marcarse como `failed` toda partida que quede en `creating` sin una tarea viva que la complete.

#### Scenario: Estado informado por la API

- **WHEN** el cliente consulta una partida en preparación, lista o fallida
- **THEN** la respuesta de detalle incluye su estado y, si falló, el error identificable

#### Scenario: Preparación atrapada tras un reinicio

- **WHEN** el servidor arranca y encuentra partidas en estado `creating` sin tarea viva que las complete
- **THEN** las marca como `failed`, porque ninguna preparación puede continuar tras el reinicio

### Requirement: Transmisión en streaming de la introducción

El sistema SHALL exponer la introducción de una partida en preparación mediante un flujo SSE que emite fragmentos de texto (`token`), el resultado del turno 0 (`final`) o el error de preparación (`error`). Un suscriptor tardío MUST recibir los eventos ya emitidos antes de los nuevos. Con la petición de streaming desactivada, el sistema MUST emitir el `final` sin reproducir fragmentos intermedios.

#### Scenario: Fragmentos durante la preparación

- **WHEN** un cliente con streaming pide el flujo de introducción mientras la estilización produce texto
- **THEN** recibe los fragmentos según se generan y, al terminar, el `final` con el turno 0 persistido

#### Scenario: Final inmediato sin streaming

- **WHEN** un cliente pide el flujo de introducción sin streaming
- **THEN** solo recibe el evento `final` cuando la preparación termina, sin fragmentos intermedios

#### Scenario: Suscriptor tardío

- **WHEN** el cliente se suscribe después de que la preparación haya empezado a emitir
- **THEN** recibe los eventos ya emitidos y a continuación los nuevos, sin perder texto

#### Scenario: Introducción ya lista

- **WHEN** el cliente se suscribe a una partida cuyo turno 0 ya está registrado
- **THEN** recibe de inmediato el `final` con el turno 0 persistido

### Requirement: Registro de fallos de turno

El sistema SHALL registrar en el log la causa de todo turno que no se completa (fallo de intérprete, de guardado o de persistencia), con el identificador de la partida, para poder diagnosticar errores sin necesidad de reproducirlos.

#### Scenario: Turno fallido registrado

- **WHEN** un turno no se completa por cualquier motivo
- **THEN** el sistema deja constancia en el log del motivo y de la partida afectada

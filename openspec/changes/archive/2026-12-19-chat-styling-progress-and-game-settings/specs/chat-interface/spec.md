# Spec Delta

## ADDED Requirements

### Requirement: Indicador de progreso de estilización en streaming

Cuando el modo streaming y la estilización LLM están activados en la partida y hay un turno en curso sin texto provisional recibido todavía, la interfaz SHALL mostrar un indicador accesible (`role="status"`, `aria-live="polite"`) con un spinner, la etiqueta de estilización y un contador de segundos transcurridos desde `0` que se incrementa cada segundo. El indicador MUST desaparecer en cuanto llegue texto provisional, se reciba el evento `final`, ocurra un error o finalice la operación.

#### Scenario: Aparición y avance del contador mientras se espera la estilización

- **WHEN** el usuario envía una entrada con streaming y estilización activados y aún no ha llegado texto provisional del servidor
- **THEN** la conversación muestra un elemento con `role="status"` y `aria-live="polite"` que incluye un spinner, el texto de estilización y el contador empezando en `0`
- **AND** el contador se incrementa en `1` cada segundo transcurrido mientras continúa la espera

#### Scenario: Ocultación al recibir texto provisional

- **WHEN** el indicador de progreso está visible y llega el primer fragmento de texto provisional por SSE
- **THEN** el indicador de progreso desaparece para no duplicar la salida provisional

#### Scenario: Ocultación al recibir el evento final o un error

- **WHEN** el indicador de progreso está visible y el servidor entrega el evento `final` o un evento `error`
- **THEN** el indicador de progreso desaparece y el temporizador se detiene

#### Scenario: Reinicio del contador en turnos sucesivos

- **WHEN** el usuario envía un nuevo turno tras haber completado uno anterior en el que avanzó el contador
- **THEN** el contador vuelve a empezar desde `0`

#### Scenario: Sin indicador cuando streaming o estilización están desactivados

- **WHEN** el usuario envía una entrada con el streaming desactivado o con la estilización desactivada
- **THEN** la interfaz no muestra el indicador de progreso de estilización en streaming

### Requirement: Diálogo de configuración inicial al crear partida

Al solicitar la creación de una nueva partida desde el panel lateral, la interfaz SHALL mostrar un cuadro de diálogo modal sobre toda la ventana que permita elegir de inicio el idioma de escritura, la activación de la estilización y la activación de la salida en streaming. Si el juego elegido no admite guardado, el diálogo MUST incluir en su contenido la advertencia correspondiente antes de confirmar.

#### Scenario: Crear partida con configuración inicial personalizada

- **WHEN** el usuario pulsa crear partida, elige idioma de escritura `es`, activa la estilización y activa la salida en streaming, y pulsa confirmar
- **THEN** se crea la partida con el idioma de escritura y la estilización elegidos, se guarda la preferencia de streaming para esa partida y se abre la conversación con esos tres ajustes aplicados

#### Scenario: Cancelar el diálogo de nueva partida

- **WHEN** el usuario pulsa crear partida y luego pulsa cancelar en el diálogo de configuración
- **THEN** el diálogo se cierra y no se crea ninguna partida

#### Scenario: Advertencia de juego sin guardado integrada en el diálogo

- **WHEN** el usuario pulsa crear partida habiendo seleccionado un juego que no admite guardado
- **THEN** el diálogo de configuración inicial muestra también el aviso de que el juego no se puede guardar y solo crea la partida si el usuario confirma

## MODIFIED Requirements

### Requirement: Ajustes de idioma y estilización

La interfaz SHALL permitir cambiar el `uiLanguage` del usuario y, por partida, el `playerLanguage`, la activación de la estilización y la activación de la salida en streaming. El estado de estos tres ajustes por partida MUST conservarse a nivel de partida al cambiar entre partidas o recargar la aplicación, sin modificar los contratos del servidor. Los textos de la propia interfaz MUST mostrarse en el `uiLanguage`.

#### Scenario: Cambio de playerLanguage desde la conversación

- **WHEN** el usuario selecciona `en` como idioma de escritura en una partida
- **THEN** las entradas siguientes de esa partida se tratan como escritas en inglés

#### Scenario: Persistencia por partida de la preferencia de streaming

- **WHEN** el usuario activa la salida en streaming en la partida A, la deja desactivada en la partida B y alterna entre ambas partidas o recarga la página
- **THEN** la partida A conserva el streaming activado y la partida B lo conserva desactivado

### Requirement: Barra lateral de partidas

La interfaz SHALL mostrar un panel lateral con el listado de las partidas del usuario ordenado por última actividad. Desde ese panel el usuario MUST poder abrir una partida, crear una nueva y borrar una partida, y la partida abierta MUST quedar marcada.

#### Scenario: Panel visible en pantallas anchas

- **WHEN** el usuario carga la aplicación en una pantalla ancha
- **THEN** el panel lateral aparece visible y el control de cabecera puede ocultarlo y mostrarlo

#### Scenario: Abrir partida desde su fila

- **WHEN** el usuario pulsa la fila de una partida distinta en el panel lateral
- **THEN** la conversación muestra esa partida y el panel marca la partida seleccionada

#### Scenario: Borrar partida con icono al pasar el ratón

- **WHEN** el usuario pasa el ratón sobre una fila de partida
- **THEN** aparece el icono de borrado y, tras confirmar, la partida se elimina

#### Scenario: Crear partida desde el panel

- **WHEN** el usuario elige un juego del catálogo, pulsa crear en el panel lateral y confirma el diálogo de configuración inicial
- **THEN** se crea la partida con los ajustes seleccionados, se abre su conversación y aparece en el panel como la más reciente

#### Scenario: Panel sin partidas

- **WHEN** el usuario no tiene ninguna partida
- **THEN** el panel muestra el selector de juegos y un mensaje que indica que no hay partidas

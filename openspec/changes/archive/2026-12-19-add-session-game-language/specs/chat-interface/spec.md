# Spec Delta

## MODIFIED Requirements

### Requirement: Ajustes de idioma y estilización

La interfaz SHALL permitir cambiar el `uiLanguage` del usuario desde el cuadro de diálogo de Ajustes y, por partida, el `playerLanguage`, el idioma del juego, la activación de la estilización y la activación de la salida en streaming. El estado de estos ajustes por partida MUST conservarse a nivel de partida al cambiar entre partidas o recargar la aplicación, sin modificar los contratos del servidor. Los textos de la propia interfaz MUST mostrarse en el `uiLanguage`.

#### Scenario: Cambio de playerLanguage desde la conversación

- **WHEN** el usuario selecciona `en` como idioma de escritura en una partida
- **THEN** las entradas siguientes de esa partida se tratan como escritas en inglés

#### Scenario: Cambio del idioma del juego desde la conversación

- **WHEN** el usuario selecciona `es` como idioma del juego en una partida cuyo juego está en inglés
- **THEN** las entradas siguientes se resuelven con `es` como idioma efectivo del juego

#### Scenario: Persistencia por partida de la preferencia de streaming

- **WHEN** el usuario activa la salida en streaming en la partida A, la deja desactivada en la partida B y alterna entre ambas partidas o recarga la página
- **THEN** la partida A conserva el streaming activado y la partida B lo conserva desactivado

#### Scenario: Cambio de idioma desde el diálogo de Ajustes

- **WHEN** el usuario abre el cuadro de diálogo de Ajustes, selecciona otro idioma de la interfaz y guarda
- **THEN** los textos de la interfaz se muestran en el nuevo idioma y la cabecera no contiene ningún selector de idioma

### Requirement: Diálogo de configuración inicial al crear partida

Al solicitar la creación de una nueva partida desde el panel lateral, la interfaz SHALL mostrar un cuadro de diálogo modal sobre toda la ventana que permita elegir de inicio el idioma de escritura, el idioma del juego (`auto` por defecto), la activación de la estilización y la activación de la salida en streaming. Si el juego elegido no admite guardado, el diálogo MUST incluir en su contenido la advertencia correspondiente antes de confirmar. Tras confirmar MUST cerrarse de inmediato.

#### Scenario: Crear partida con configuración inicial personalizada

- **WHEN** el usuario pulsa crear partida, elige idioma de escritura `es`, activa la estilización y activa la salida en streaming, y pulsa confirmar
- **THEN** se crea la partida con el idioma de escritura y la estilización elegidos, se guarda la preferencia de streaming para esa partida y se abre la conversación con esos tres ajustes aplicados

#### Scenario: El diálogo incluye el idioma del juego

- **WHEN** el usuario abre el diálogo de configuración inicial
- **THEN** se muestra un selector de idioma del juego junto al de escritura, con `auto` preseleccionado por defecto

#### Scenario: El diálogo no retiene la espera de creación

- **WHEN** el usuario confirma el diálogo de configuración inicial
- **THEN** el diálogo se cierra y se abre la conversación, que muestra el progreso de preparación en lugar de que el diálogo permanezca bloqueado

#### Scenario: Cancelar el diálogo de nueva partida

- **WHEN** el usuario pulsa crear partida y luego pulsa cancelar en el diálogo de configuración
- **THEN** el diálogo se cierra y no se crea ninguna partida

#### Scenario: Advertencia de juego sin guardado integrada en el diálogo

- **WHEN** el usuario pulsa crear partida habiendo seleccionado un juego que no admite guardado
- **THEN** el diálogo de configuración inicial muestra también el aviso de que el juego no se puede guardar y solo crea la partida si el usuario confirma

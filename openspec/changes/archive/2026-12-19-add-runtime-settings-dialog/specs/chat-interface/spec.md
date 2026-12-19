# Spec Delta

## MODIFIED Requirements

### Requirement: Ajustes de idioma y estilización

La interfaz SHALL permitir cambiar el `uiLanguage` del usuario desde el cuadro de diálogo de Ajustes y, por partida, el `playerLanguage`, la activación de la estilización y la activación de la salida en streaming. El estado de estos tres ajustes por partida MUST conservarse a nivel de partida al cambiar entre partidas o recargar la aplicación, sin modificar los contratos del servidor. Los textos de la propia interfaz MUST mostrarse en el `uiLanguage`.

#### Scenario: Cambio de playerLanguage desde la conversación

- **WHEN** el usuario selecciona `en` como idioma de escritura en una partida
- **THEN** las entradas siguientes de esa partida se tratan como escritas en inglés

#### Scenario: Persistencia por partida de la preferencia de streaming

- **WHEN** el usuario activa la salida en streaming en la partida A, la deja desactivada en la partida B y alterna entre ambas partidas o recarga la página
- **THEN** la partida A conserva el streaming activado y la partida B lo conserva desactivado

#### Scenario: Cambio de idioma desde el diálogo de Ajustes

- **WHEN** el usuario abre el cuadro de diálogo de Ajustes, selecciona otro idioma de la interfaz y guarda
- **THEN** los textos de la interfaz se muestran en el nuevo idioma y la cabecera no contiene ningún selector de idioma

## ADDED Requirements

### Requirement: Controles de cuenta en el panel lateral

La interfaz SHALL colocar en la parte inferior del panel lateral los botones "Ajustes" y "Cerrar sesión", apilados con "Ajustes" encima. Ambos MUST retirarse de la cabecera superior, que SHALL conservar solo el control del panel y el título de la partida abierta.

#### Scenario: Ubicación de los controles

- **WHEN** el usuario mira el panel lateral con el listado de partidas
- **THEN** los botones "Ajustes" y "Cerrar sesión" aparecen en la parte inferior del panel, con "Ajustes" encima de "Cerrar sesión"

#### Scenario: Cabecera sin controles de cuenta

- **WHEN** el usuario abre una partida
- **THEN** la cabecera superior muestra el control del panel y el título de la partida, sin selector de idioma ni botón de cierre de sesión

#### Scenario: Cerrar sesión desde el panel

- **WHEN** el usuario pulsa "Cerrar sesión" en el panel lateral
- **THEN** la sesión se cierra y se muestra la pantalla de login

#### Scenario: Pantalla estrecha

- **WHEN** la anchura de la ventana es menor que el umbral de pantalla estrecha
- **THEN** los controles se alcanzan abriendo el panel lateral como superposición con su control de cabecera

### Requirement: Cuadro de diálogo de ajustes

La interfaz SHALL mostrar un cuadro de diálogo modal que cubre toda la ventana al pulsar "Ajustes". El diálogo SHALL contener el idioma de la interfaz, la configuración del LLM (proveedor, URL de la API, modelo, clave de API y timeout) con un control de prueba de conexión, y una sección plegable "Avanzados", oculta de manera predeterminada, con los umbrales de detección y traducción y las cuotas de uso del LLM.

#### Scenario: Apertura del diálogo

- **WHEN** el usuario pulsa "Ajustes" en el panel lateral
- **THEN** el diálogo aparece centrado en la ventana con una capa que oscurece todo el contenido

#### Scenario: Sección avanzada oculta de primeras

- **WHEN** el usuario abre el diálogo sin desplegar la sección "Avanzados"
- **THEN** no se muestran los umbrales ni las cuotas, y al desplegarla estos aparecen

#### Scenario: Campo de clave sin valor actual

- **WHEN** el usuario abre el diálogo teniendo una clave de API guardada
- **THEN** el campo de clave se muestra vacío indicando que hay una clave guardada, sin revelar su valor

### Requirement: Guardado de los ajustes desde el diálogo

Guardar el diálogo SHALL aplicar y persistir en una sola operación todos los cambios realizados y MUST cerrarse al terminar correctamente. Cancelar o cerrar MUST NOT modificar ningún ajuste. Un rechazo del servidor MUST mostrarse en el diálogo sin cerrarlo ni perder lo escrito.

#### Scenario: Guardado con éxito

- **WHEN** el usuario cambia el modelo del LLM y pulsa guardar
- **THEN** el diálogo se cierra, el cambio queda aplicado a sus turnos posteriores y al reabrir el diálogo se muestra el nuevo valor

#### Scenario: Cancelación

- **WHEN** el usuario modifica un valor y pulsa cancelar
- **THEN** el diálogo se cierra y ningún ajuste ha cambiado

#### Scenario: Rechazo del servidor

- **WHEN** el usuario guarda un valor inválido y el servidor responde 400
- **THEN** el diálogo permanece abierto mostrando el error y sin cambios guardados

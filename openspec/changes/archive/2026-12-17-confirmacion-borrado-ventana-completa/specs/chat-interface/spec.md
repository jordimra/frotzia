# Spec Delta

## ADDED Requirements

### Requirement: Diálogos de confirmación sobre toda la ventana

Los diálogos de confirmación de la interfaz SHALL mostrarse como un modal que cubre toda la ventana del navegador y oscurece todo el contenido, incluidos el panel lateral y la conversación, con independencia de la zona desde la que se disparen y de si el panel lateral está abierto, cerrado o superpuesto.

#### Scenario: Confirmación de borrado con el panel lateral abierto

- **WHEN** el usuario pulsa borrar en una partida del panel lateral
- **THEN** el diálogo de confirmación aparece centrado en la ventana
- **AND** la capa de fondo oscurece la ventana entera, no solo el panel lateral

#### Scenario: Confirmación de creación en un juego sin guardado

- **WHEN** el usuario crea una partida de un juego sin guardado desde el panel lateral
- **THEN** el diálogo de confirmación cubre toda la ventana igual que el de borrado

#### Scenario: Pantalla estrecha con el panel superpuesto

- **WHEN** el ancho de la ventana es menor de 768 px, el panel lateral está superpuesto y el usuario pide borrar una partida
- **THEN** el diálogo se muestra por encima del panel y de su capa de fondo, centrado en la ventana

#### Scenario: Cierre del diálogo

- **WHEN** el usuario cancela o confirma en el diálogo
- **THEN** el diálogo y su capa de fondo desaparecen por completo y la ventana vuelve a ser interactiva

# Spec Delta

## ADDED Requirements

### Requirement: Atajos de teclado

La interfaz SHALL ofrecer atajos: Ctrl/Cmd+K o «/» fuera de campos de texto abren la búsqueda con el foco en su campo; Escape cierra la capa superior abierta (menú, diálogo o búsqueda); con el foco en el listado, las flechas desplazan el foco entre filas visibles y Enter abre la enfocada. Los atajos MUST ignorarse mientras se escribe en un campo de texto, salvo Escape. Cada capa gestiona su propio Escape; los diálogos (`ModalShell`) cancelan con Escape como con su botón de cancelación.

#### Scenario: Abrir la búsqueda con el teclado

- **WHEN** el usuario pulsa Ctrl/Cmd+K o «/» sin estar escribiendo en un campo de texto
- **THEN** se abre la búsqueda y el foco queda en su campo

#### Scenario: El texto no dispara atajos

- **WHEN** el usuario escribe las teclas de un atajo dentro del campo de entrada de la conversación
- **THEN** el texto se introduce en el campo y ningún atajo se activa

#### Scenario: Escape cierra la capa superior

- **WHEN** el usuario pulsa Escape con un menú abierto
- **THEN** el menú se cierra y el resto de capas no cambian; si no hay menú, Escape cierra el diálogo abierto, y si no hay ninguno, cierra el campo de búsqueda

#### Scenario: Escape por capas con estado visible

- **WHEN** se pulsa Escape con el menú de una fila abierto
- **THEN** solo se cierra el menú: el listener global conoce el estado del menú y no cierra otras capas

#### Scenario: Recorrer el listado con las flechas

- **WHEN** el usuario pulsa la flecha abajo (o arriba) con una fila del listado enfocada
- **THEN** el foco se desplaza a la fila visible siguiente (o anterior) del listado

#### Scenario: Abrir la fila enfocada

- **WHEN** el usuario pulsa Enter con una fila del listado enfocada
- **THEN** se abre la conversación de esa partida

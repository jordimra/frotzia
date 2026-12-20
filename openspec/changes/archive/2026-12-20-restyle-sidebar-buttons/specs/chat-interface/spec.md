# chat-interface Spec Delta

## ADDED Requirements

### Requirement: Estilo de los botones de acción del panel lateral

Los botones de acción del panel lateral («Nueva partida», «Ajustes» y «Cerrar sesión») SHALL compartir un único aspecto: sin bordes, con el texto alineado a la izquierda, con un icono a la izquierda del texto y con el mismo color de texto en los tres. El icono MUST ser decorativo: el nombre accesible del botón MUST seguir siendo su texto.

#### Scenario: Aspecto unificado de los botones

- **WHEN** el usuario mira el panel lateral con sus botones de acción
- **THEN** «Nueva partida», «Ajustes» y «Cerrar sesión» se muestran sin bordes, con el texto alineado a la izquierda y del mismo color

#### Scenario: Icono identificativo de cada botón

- **WHEN** el usuario mira los botones de acción del panel lateral
- **THEN** «Nueva partida» lleva un icono de más, «Ajustes» uno de engranaje y «Cerrar sesión» uno de salida, cada uno a la izquierda de su texto

#### Scenario: El icono no altera el nombre accesible

- **WHEN** la interfaz se explora con nombres accesibles (por ejemplo, con un lector de pantalla)
- **THEN** los botones se anuncian únicamente con su texto («Nueva partida», «Ajustes», «Cerrar sesión»), sin el icono

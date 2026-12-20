# Spec Delta

## ADDED Requirements

### Requirement: Panel de administración en pantallas estrechas

En pantallas estrechas el panel de administración SHALL ajustarse a la ventana sin desplazamiento horizontal: pestañas, tabla de juegos y panel de detalle MUST condensar o ajustar sus elementos sin desbordar. En pantallas anchas el panel conserva su disposición actual.

#### Scenario: Pestañas ajustadas en pantalla estrecha

- **WHEN** un administrador abre el panel de administración en una pantalla estrecha
- **THEN** la tira de pestañas se ajusta sin desbordar el panel y todas las pestañas son alcanzables

#### Scenario: Tabla de juegos condensada

- **WHEN** el administrador abre la pestaña «Juegos» en una pantalla estrecha
- **THEN** cada fila muestra el juego y sus acciones sin la versión, la descripción, el idioma ni el verbo de guardar, y la cabecera de columnas muestra las mismas columnas

#### Scenario: Tabla completa en pantalla ancha

- **WHEN** el administrador abre la pestaña «Juegos» en una pantalla ancha
- **THEN** cada fila muestra todas sus columnas: juego, versión, descripción, idioma, verbo de guardar y acciones

#### Scenario: Panel de detalle utilizable

- **WHEN** el administrador abre el panel de detalle de un juego en una pantalla estrecha
- **THEN** sus campos y las acciones cancelar, guardar y obtener quedan utilizables, ajustándose en varias líneas sin desbordar el modal

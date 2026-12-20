# chat-interface Spec Delta

## ADDED Requirements

### Requirement: Selector de catálogo de juegos largo

Cuando el catálogo del usuario tenga más de diez juegos, el selector del panel lateral SHALL mostrar los primeros diez y una opción «Más juegos...»; elegirla MUST abrir el diálogo de la lista completa en lugar de crear la partida. Con diez juegos o menos MUST comportarse como un selector normal, sin la opción adicional.

#### Scenario: Catálogo largo colapsado

- **WHEN** el catálogo del usuario contiene once juegos
- **THEN** el selector muestra diez juegos y la opción «Más juegos...»

#### Scenario: Catálogo corto sin opción

- **WHEN** el catálogo del usuario contiene diez juegos o menos
- **THEN** el selector los muestra todos y no ofrece «Más juegos...»

#### Scenario: Abrir la lista completa

- **WHEN** el usuario pulsa «Más juegos...»
- **THEN** se abre el diálogo con la lista completa y el selector conserva el juego elegido

### Requirement: Diálogo de la lista completa de juegos

El diálogo «Más juegos» SHALL mostrar todos los juegos del catálogo con un orden por título (A–Z y Z–A) conmutable y un filtro de texto que restringe la lista por el título. Elegir un juego MUST seleccionarlo en el selector del panel y cerrar el diálogo; cancelar MUST no cambiar la selección.

#### Scenario: Ordenar por título

- **WHEN** el usuario conmuta el orden en el diálogo
- **THEN** la lista se reordena por título en el sentido elegido, con el filtro aplicado

#### Scenario: Filtrar por texto

- **WHEN** el usuario escribe un fragmento del título en el filtro
- **THEN** la lista muestra solo los juegos cuyo título contiene ese fragmento, sin distinguir mayúsculas

#### Scenario: Elegir juego desde el diálogo

- **WHEN** el usuario pulsa un juego de la lista del diálogo
- **THEN** el diálogo se cierra y el selector del panel queda con ese juego

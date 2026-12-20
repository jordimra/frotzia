# Spec Delta

## ADDED Requirements

### Requirement: Visibilidad del idioma efectivo en el selector del juego

Cuando el idioma del juego configurado de una partida es `auto`, el selector del idioma del juego MUST mostrar el idioma efectivo resuelto junto a `auto` si es conocido (p. ej. «auto (es)»), y solo «auto» si todavía no se conoce. El idioma efectivo MUST mostrarse aunque no pertenezca a la lista de idiomas de la interfaz.

#### Scenario: Idioma efectivo conocido con auto

- **WHEN** el usuario abre una partida cuyo idioma del juego está configurado en `auto` y el idioma del juego ya se conoce (p. ej. `es`)
- **THEN** el selector muestra «auto (es)», la configuración guardada sigue siendo `auto` y la partida continúa resolviéndose con `es` como idioma efectivo

#### Scenario: Idioma efectivo aún desconocido

- **WHEN** el idioma del juego está configurado en `auto` y el idioma del juego todavía no se conoce
- **THEN** el selector muestra solo «auto»

#### Scenario: Idioma efectivo fuera de la lista de la interfaz

- **WHEN** el idioma del juego está configurado en `auto` y el idioma del juego no pertenece a la lista de idiomas de la interfaz (p. ej. `nl`)
- **THEN** el selector muestra «auto (nl)»

#### Scenario: Idioma del juego configurado

- **WHEN** el usuario selecciona un idioma concreto (p. ej. `es`) como idioma del juego de la partida
- **THEN** el selector muestra ese idioma sin cambios y la partida se resuelve con él como idioma efectivo

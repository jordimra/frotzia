# Spec Delta

## ADDED Requirements

### Requirement: Aviso de idioma detectado

Cuando la detección automática cambie el código de idioma del `gameLanguage` de un juego (de nulo a un código, o de un código a otro), el sistema SHALL entregar el aviso informativo `game_language_detected` en la respuesta del turno que provocó el cambio, incluida la introducción (turno 0). MUST NOT generarse aviso si el código no cambia ni por corrección manual.

#### Scenario: Detección en un turno de usuario

- **WHEN** la salida cruda de un turno hace que la detección cambie el código de idioma del juego de nulo a `es`
- **THEN** la respuesta de ese turno incluye el aviso informativo `game_language_detected`

#### Scenario: Detección en la introducción

- **WHEN** la detección ocurre con la salida de la introducción (turno 0) y cambia el código de idioma
- **THEN** el `final` de la intro incluye el aviso `game_language_detected`

#### Scenario: Sin cambio de código

- **WHEN** la detección se evalúa pero el código de idioma no cambia (p. ej. pasa de `pending` a `confirmed` con el mismo idioma)
- **THEN** no se entrega aviso alguno

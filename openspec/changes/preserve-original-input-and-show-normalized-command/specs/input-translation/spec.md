# Spec Delta

## MODIFIED Requirements

### Requirement: Registro de la entrada en el turno

Cada turno SHALL registrar la entrada original del jugador —tal como la escribió, saneada— y el comando realmente enviado a dfrotz, de modo que la normalización, la traducción o la edición MUST NO sobrescribir la entrada registrada aunque cambien el comando enviado. El idioma detectado de la entrada, si lo hay, MUST registrarse.

#### Scenario: Turno traducido

- **WHEN** se completa un turno cuya entrada `coge la lámpara` se tradujo a `take lamp`
- **THEN** el turno guarda `coge la lámpara` como entrada original, `take lamp` como comando y `es` como idioma detectado

#### Scenario: Turno normalizado

- **WHEN** en un juego en inglés con normalización activada el jugador escribe «let's try to go north» y el sistema lo normaliza a `north`
- **THEN** el turno guarda «let's try to go north» como entrada original y `north` como comando

#### Scenario: Turno editado

- **WHEN** el usuario edita su entrada a `sur` en un juego en inglés y la resolución la traduce a `south`
- **THEN** el turno reejecutado guarda `sur` como entrada original y `south` como comando

# Spec Delta

## MODIFIED Requirements

### Requirement: gameLanguage no determinado

Si el juego no tiene `gameLanguage` con código, el sistema SHALL enviar la entrada saneada sin traducción. Si el código es provisional (`pending`), MUST usarse como `gameLanguage`. La respuesta MUST NOT incluir ningún aviso por el idioma del juego desconocido.

#### Scenario: Idioma del juego desconocido

- **WHEN** el jugador escribe en una partida de un juego con `gameLanguage` sin código
- **THEN** la entrada se envía sin traducir y la respuesta no incluye aviso alguno por ello

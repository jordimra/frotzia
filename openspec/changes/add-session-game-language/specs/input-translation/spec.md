# Spec Delta

## ADDED Requirements

### Requirement: Idioma del juego por partida

Cada partida SHALL tener un idioma del juego que vale `auto` por defecto (confía en el idioma del juego) o un código ISO 639-1 elegido por el usuario al crear la partida o en los ajustes de la partida; el cambio MUST aplicarse a los turnos siguientes. El idioma del juego efectivo de la partida es su idioma del juego cuando difiere de `auto` y, si no, el `gameLanguage` del juego; el resto de esta capacidad MUST usar el idioma efectivo en lugar del `gameLanguage` del juego.

#### Scenario: Idioma del juego forzado

- **WHEN** en un juego con `gameLanguage` `en` una partida con idioma del juego `es` y `playerLanguage` `en` recibe una entrada
- **THEN** el sistema traduce la entrada al español (idioma efectivo) en lugar de enviarla sin traducir

#### Scenario: auto por defecto

- **WHEN** se crea una partida sin elegir idioma del juego
- **THEN** su idioma del juego es `auto` y se usa el `gameLanguage` del juego

#### Scenario: Cambio durante la partida

- **WHEN** el usuario cambia el idioma del juego de una partida de `en` a `fr`
- **THEN** las entradas siguientes se resuelven con `fr` como idioma efectivo

#### Scenario: Idioma efectivo determinado con el juego pendiente

- **WHEN** el juego no tiene `gameLanguage` con código y la partida tiene idioma del juego `es`
- **THEN** la entrada se traduce a `es` porque el idioma efectivo tiene código

# Spec Delta

## ADDED Requirements

### Requirement: Resolución de la entrada editada

El texto de una edición de mensaje confirmada SHALL pasar por la misma resolución que una entrada normal — saneamiento, traducción al `gameLanguage` cuando corresponde y desambiguación — antes de reejecutarse: lo que se reejecuta es el comando resuelto, no el texto crudo. Si la resolución devuelve desambiguación, la edición MUST NO aplicarse: se devuelven las alternativas candidatas y la partida no se toca.

#### Scenario: Edición en otro idioma que el del juego

- **WHEN** en un juego con `gameLanguage` `en` y `playerLanguage` `es` el usuario confirma una edición escrita en español
- **THEN** el comando reejecutado es la traducción al inglés y el turno editado queda con ese comando

#### Scenario: Edición ambigua

- **WHEN** la traducción de la entrada editada se marca como ambigua o con confianza por debajo del umbral
- **THEN** se devuelven las alternativas candidatas, no se aplica el rollback ni se reejecuta el turno y el número de turnos no cambia

#### Scenario: Entrada editada rechazada

- **WHEN** la resolución de la entrada editada la rechaza (límite de uso agotado, fallo de traducción o saneamiento)
- **THEN** se responde con el estado que corresponda (429, 422 o 400) sin aplicar el rollback

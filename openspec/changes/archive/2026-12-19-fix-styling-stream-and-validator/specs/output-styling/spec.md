# Spec Delta

## MODIFIED Requirements

### Requirement: Validador de hechos

El sistema SHALL validar cada salida estilizada con una función determinista sobre la salida cruda, la salida estilizada y el glosario. MUST fallar si falta la traducción de un término del glosario presente en la salida cruda, si aparece un término del glosario ausente en ella, o si no se conservan números o direcciones. La conservación de números y direcciones MUST evaluarse con tablas deterministas por idioma que reconozcan también las formas flexionadas habituales.

#### Scenario: Salida fiel

- **WHEN** la salida cruda menciona `lamp`, `3 coins` y `north`, y la estilizada contiene la traducción de `lamp` del glosario, el número 3 y la dirección norte
- **THEN** la validación se supera

#### Scenario: Objeto omitido

- **WHEN** la salida cruda menciona un término del glosario y la estilizada no contiene su traducción
- **THEN** la validación falla

#### Scenario: Objeto añadido

- **WHEN** la salida estilizada contiene la traducción de un término del glosario cuyo término origen no aparece en la salida cruda
- **THEN** la validación falla

#### Scenario: Número alterado

- **WHEN** la salida cruda contiene `3` y la estilizada contiene `4` o no contiene el número
- **THEN** la validación falla

#### Scenario: Determinismo

- **WHEN** se valida dos veces la misma combinación de salida cruda, salida estilizada y glosario
- **THEN** ambas validaciones dan el mismo resultado

#### Scenario: Dirección con forma flexionada

- **WHEN** la salida cruda de un juego en inglés contiene `down a gully` y la estilizada en español la traduce con una forma flexionada (`baja por una zanja`)
- **THEN** la validación se supera

#### Scenario: Dirección alterada

- **WHEN** la salida cruda menciona `north` y la estilizada la traduce como `sur`
- **THEN** la validación falla por dirección no conservada

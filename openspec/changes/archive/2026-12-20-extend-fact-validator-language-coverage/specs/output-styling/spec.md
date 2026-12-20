# Spec Delta

## MODIFIED Requirements

### Requirement: Validador de hechos

El sistema SHALL validar cada salida estilizada con una función determinista sobre la salida cruda, la salida estilizada y el glosario. MUST fallar si falta la traducción de un término del glosario presente en la salida cruda, si aparece un término del glosario ausente en ella, o si no se conservan números o direcciones. La conservación de números y direcciones MUST evaluarse como se define en «Preservación de números y direcciones» y «Simetría de la comparación de números y direcciones».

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

## ADDED Requirements

### Requirement: Cobertura de las tablas del validador

Las tablas deterministas de números y direcciones del validador MUST cubrir al menos los seis idiomas de la interfaz (`en`, `es`, `de`, `fr`, `it`, `pt`) y reconocer también las formas flexionadas habituales.

#### Scenario: Números en letra entre dos idiomas con tabla

- **WHEN** la salida cruda en inglés contiene un número en letra (`two`) y la estilizada en alemán lo traduce también en letra (`zwei`)
- **THEN** la validación se supera

### Requirement: Simetría de la comparación de números y direcciones

Los números en letra solo se comparan cuando la salida cruda y la estilizada tienen ambos tabla de su idioma; si falta en algún lado, MUST compararse únicamente los números escritos con dígitos. Las direcciones solo se comprueban cuando ambos idiomas tienen tabla; si falta en algún lado, la comprobación de direcciones MUST omitirse.

#### Scenario: Números en letra con un idioma sin tabla

- **WHEN** la salida cruda está en un idioma sin tabla de números (p. ej. `nl`) y contiene un número en letra, y la estilizada lo traduce en letra o en dígitos
- **THEN** la validación no falla por números: solo se comparan los números escritos con dígitos

#### Scenario: Direcciones con un idioma sin tabla

- **WHEN** la salida cruda está en un idioma sin tabla de direcciones (p. ej. `nl`) y la estilizada menciona una dirección
- **THEN** la validación omite la comprobación de direcciones y no falla por ellas

# Spec Delta

## ADDED Requirements

### Requirement: Reescritura completa exigida a la estilización

El sistema SHALL incluir en la instrucción de estilización enviada al LLM la obligación de devolver en `text` la reescritura completa de la salida cruda: todas las frases, números y direcciones, sin resumir, omitir ni acortar. Una salida parcialmente reescrita MUST ser rechazada por la validación de hechos existente y entregarse como RAW.

#### Scenario: Instrucción de completitud

- **WHEN** se estiliza una salida cruda con varios párrafos que contienen números y direcciones
- **THEN** la instrucción enviada al LLM exige la reescritura íntegra de la salida sin resumir ni omitir contenido

#### Scenario: Reescritura parcial rechazada

- **WHEN** el LLM devuelve un `text` que omite contenido presente en la salida cruda (p. ej. solo la primera frase)
- **THEN** la validación de hechos falla y se entrega la salida cruda con el aviso de salida RAW

### Requirement: Idioma de destino identificado por su nombre

El sistema SHALL identificar en la instrucción de estilización el idioma de destino (`uiLanguage`) por su nombre completo, no solo por su código. Para códigos de idioma sin nombre conocido en la tabla del sistema, MUST usar el código tal cual.

#### Scenario: Idioma conocido

- **WHEN** el `uiLanguage` del usuario es `es`
- **THEN** la instrucción nombra el destino como «español»

#### Scenario: Código sin nombre conocido

- **WHEN** el `uiLanguage` es un código ausente de la tabla de nombres
- **THEN** la instrucción usa el código tal cual como identificador del idioma

### Requirement: Mappings de estilización limitados al glosario

El sistema SHALL acotar en la instrucción de estilización los `mappings` a los términos del glosario usados en la salida cruda. Si el glosario del turno está vacío, la instrucción MUST pedir `mappings` como lista vacía.

#### Scenario: Glosario vacío

- **WHEN** se estiliza un turno cuyo glosario está vacío
- **THEN** la instrucción pide `mappings` como lista vacía

#### Scenario: Glosario con términos

- **WHEN** el glosario del turno contiene términos
- **THEN** la instrucción pide `mappings` solo para los términos del glosario usados en la salida cruda

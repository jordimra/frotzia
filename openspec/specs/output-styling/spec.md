# output-styling Specification

## Purpose

Presenta la salida del juego en el idioma de interfaz del usuario con un estilo cuidado pero estrictamente cosmético, mantiene la terminología consistente entre turnos mediante un glosario por partida y garantiza, con un validador de hechos, que nunca se entregue texto que altere el contenido del juego.

## Requirements

### Requirement: Estilización cosmética a uiLanguage

El sistema SHALL generar para cada turno una salida estilizada en el `uiLanguage` del usuario a partir de la salida cruda. La salida estilizada MUST NOT añadir ni omitir hechos, objetos, personajes, lugares, salidas, estados, números ni acciones presentes o ausentes en la salida cruda.

#### Scenario: Juego en otro idioma

- **WHEN** un usuario con `uiLanguage` `es` juega un juego en inglés y el turno produce `You are in a dark room. There is a lamp here.`
- **THEN** recibe un texto en español que describe la misma habitación oscura y la misma lámpara, sin elementos adicionales

#### Scenario: Mismo idioma

- **WHEN** `uiLanguage` coincide con el `gameLanguage`
- **THEN** el sistema aplica solo cambios cosméticos de formato y redacción en ese idioma, sujetos a la misma validación

### Requirement: Desactivación de la estilización

El usuario SHALL poder desactivar la estilización por partida. Con la estilización desactivada, el sistema MUST entregar la salida cruda sin llamar al LLM.

#### Scenario: Estilización desactivada

- **WHEN** el usuario desactiva la estilización y envía un turno
- **THEN** recibe la salida cruda de dfrotz y no se realiza ninguna llamada de estilización

### Requirement: Glosario por partida

El sistema SHALL mantener por partida y `uiLanguage` un glosario de términos de objetos, personajes, lugares y estados con su traducción, y MUST proporcionarlo a la estilización de cada turno para que un mismo término se traduzca siempre igual.

#### Scenario: Término recurrente

- **WHEN** el glosario contiene `lantern → farol` y un turno posterior menciona `lantern`
- **THEN** la salida estilizada usa `farol`

#### Scenario: Cambio de uiLanguage

- **WHEN** el usuario cambia su `uiLanguage` a otro idioma
- **THEN** el sistema usa el glosario de la partida para ese idioma, sin reutilizar traducciones de otro idioma

### Requirement: Alta controlada de entradas del glosario

El sistema SHALL añadir al glosario las correspondencias término origen → traducción que devuelva la estilización solo si el término origen aparece en la salida cruda del turno y si la estilización supera la validación. Las entradas existentes MUST NOT sobrescribirse.

#### Scenario: Término nuevo válido

- **WHEN** la estilización devuelve `brass key → llave de latón` y `brass key` aparece en la salida cruda
- **THEN** el glosario incorpora la entrada

#### Scenario: Término inventado

- **WHEN** la estilización devuelve una correspondencia cuyo término origen no aparece en la salida cruda
- **THEN** el glosario no la incorpora

#### Scenario: Entrada existente con otra traducción

- **WHEN** la estilización propone `lantern → linterna` y el glosario ya contiene `lantern → farol`
- **THEN** el glosario conserva `lantern → farol`

### Requirement: Validador de hechos

El sistema SHALL validar cada salida estilizada con una función determinista sobre la salida cruda, la salida estilizada y el glosario. MUST fallar si falta la traducción de un término del glosario presente en la salida cruda, si aparece un término del glosario ausente en ella, o si no se conservan números o direcciones.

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

### Requirement: Fallback a salida cruda

Si la validación falla, el proveedor LLM devuelve error o excede su tiempo límite, o se ha agotado el límite de uso del usuario, el sistema MUST entregar la salida cruda del turno con un aviso explícito de que es salida RAW sin estilizar. El turno MUST seguir siendo válido y persistirse.

#### Scenario: Validación fallida

- **WHEN** la salida estilizada de un turno no supera la validación
- **THEN** el usuario recibe la salida cruda con el aviso de salida RAW y el turno se persiste con salida estilizada nula y el motivo del fallback

#### Scenario: Proveedor no disponible

- **WHEN** el proveedor LLM no responde dentro del tiempo límite
- **THEN** el usuario recibe la salida cruda con el aviso de salida RAW y la partida sigue jugable

### Requirement: Registro de la salida en el turno

Cada turno SHALL registrar la salida cruda de dfrotz y la salida estilizada entregada, o nulo si se entregó la salida cruda.

#### Scenario: Turno estilizado

- **WHEN** se completa un turno con estilización válida
- **THEN** el turno guarda tanto la salida cruda como la estilizada

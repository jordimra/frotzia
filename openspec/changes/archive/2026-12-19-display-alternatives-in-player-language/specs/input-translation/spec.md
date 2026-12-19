# Spec Delta

## MODIFIED Requirements

### Requirement: Traducción estructurada

Si la entrada requiere traducción, el sistema SHALL pedir al proveedor LLM un resultado `{ command, sourceLanguage, confidence, ambiguous }` en el `gameLanguage`, con `alternatives` como pares `{ command, display }`: `command` en el idioma del juego y `display` en el idioma del jugador. Un resultado que no cumpla ese esquema MUST tratarse como fallo de traducción.

#### Scenario: Traducción correcta

- **WHEN** en un juego en inglés el jugador escribe `abre el buzón` con `playerLanguage` `es`
- **THEN** el sistema envía a dfrotz el comando traducido, por ejemplo `open mailbox`

#### Scenario: Respuesta del LLM inválida

- **WHEN** el proveedor devuelve un resultado que no cumple el esquema
- **THEN** el sistema no envía nada a dfrotz, no crea turno y responde con un error reintentable

#### Scenario: Alternativas en el idioma del jugador

- **WHEN** la traducción devuelve candidatas ambiguas con `playerLanguage` `es`
- **THEN** cada alternativa trae su `command` en el idioma del juego y su `display` en español

### Requirement: Desambiguación

Si el resultado indica `ambiguous` o su `confidence` es inferior al umbral efectivo del usuario —0,7 por defecto, configurable en sus ajustes runtime—, el sistema MUST NOT enviar nada a dfrotz ni crear turno, y SHALL devolver al usuario las interpretaciones candidatas para que elija o reformule.

#### Scenario: Entrada ambigua

- **WHEN** la traducción de la entrada del jugador se marca como ambigua
- **THEN** el usuario recibe las alternativas candidatas, no se envía nada a dfrotz y el número de turnos no cambia

#### Scenario: Alternativas en el idioma del jugador

- **WHEN** la traducción devuelve candidatas
- **THEN** cada alternativa es un par `{ command, display }` con `display` en el idioma del jugador y `command` en el idioma del juego

#### Scenario: Elección de una alternativa

- **WHEN** el usuario elige una de las alternativas propuestas
- **THEN** el sistema sanea y envía directamente a dfrotz el `command` de esa alternativa, sin re-traducirlo, y crea un turno

#### Scenario: Umbral elevado por el usuario

- **WHEN** un usuario sube su umbral de confianza y una traducción devuelve una confianza por debajo del nuevo umbral pero por encima del predeterminado
- **THEN** el sistema pide desambiguación en lugar de enviar el comando a dfrotz

# Spec Delta

## MODIFIED Requirements

### Requirement: Desambiguación

Si el resultado indica `ambiguous` o su `confidence` es inferior al umbral efectivo del usuario —0,7 por defecto, configurable en sus ajustes runtime—, el sistema MUST NOT enviar nada a dfrotz ni crear turno, y SHALL devolver al usuario las interpretaciones candidatas para que elija una o reformule.

#### Scenario: Entrada ambigua

- **WHEN** la traducción de la entrada del jugador se marca como ambigua
- **THEN** el usuario recibe las alternativas candidatas, no se envía nada a dfrotz y el número de turnos no cambia

#### Scenario: Elección de una alternativa

- **WHEN** el usuario elige una de las alternativas propuestas
- **THEN** el sistema sanea y envía ese comando a dfrotz y registra el turno con la entrada original del usuario

#### Scenario: Umbral elevado por el usuario

- **WHEN** un usuario sube su umbral de confianza y una traducción devuelve una confianza por debajo del nuevo umbral pero por encima del predeterminado
- **THEN** el sistema pide desambiguación en lugar de enviar el comando a dfrotz

### Requirement: Límites de uso del LLM para la entrada

El sistema SHALL aplicar los límites efectivos de cada usuario —peticiones por minuto y presupuesto diario de uso del LLM—, con los valores por defecto del despliegue sobrescritos por sus ajustes runtime. Si una entrada que requiere traducción excede su límite, el sistema MUST responder 429 sin enviar nada a dfrotz.

#### Scenario: Límite excedido

- **WHEN** un usuario que ha agotado su límite envía una entrada que requiere traducción
- **THEN** el sistema responde 429 y no crea turno

#### Scenario: Entrada sin traducción con el límite agotado

- **WHEN** un usuario que ha agotado su límite envía una entrada en el mismo idioma del juego
- **THEN** el sistema la envía a dfrotz sin llamar al LLM

#### Scenario: Cuota ampliada por el usuario

- **WHEN** un usuario aumenta su límite de peticiones por minuto y lo supera el límite predeterminado pero no el suyo
- **THEN** la traducción se realiza sin responder 429

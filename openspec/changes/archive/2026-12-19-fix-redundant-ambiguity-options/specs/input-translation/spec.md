# Spec Delta

## MODIFIED Requirements

### Requirement: Desambiguación

Si el resultado indica `ambiguous` o su `confidence` es inferior al umbral efectivo del usuario —0,7 por defecto, configurable en sus ajustes runtime—, el sistema MUST NOT enviar nada a dfrotz ni crear turno y SHALL devolver las candidatas para que elija o reformule. Las candidatas MUST ser genuinamente distintas entre sí y de la entrada: se descartan las duplicadas y las iguales al comando principal o a la entrada; si quedan menos de dos, se envía el comando principal.

#### Scenario: Entrada ambigua

- **WHEN** la traducción de la entrada del jugador se marca como ambigua
- **THEN** el usuario recibe las alternativas candidatas, no se envía nada a dfrotz y el número de turnos no cambia

#### Scenario: Alternativas en el idioma del jugador

- **WHEN** la traducción devuelve candidatas
- **THEN** cada alternativa es un par `{ command, display }` con `display` en el idioma del jugador y `command` en el idioma del juego

#### Scenario: Candidatas redundantes se descartan

- **WHEN** la traducción devuelve candidatas duplicadas entre sí o iguales a la entrada o al comando principal
- **THEN** las opciones solo incluyen candidatas genuinamente distintas

#### Scenario: Desambiguación sin opciones distinguibles

- **WHEN** la traducción se marca como ambigua pero tras el descarte quedan menos de dos candidatas distintas
- **THEN** el sistema envía el comando principal a dfrotz y crea un turno en lugar de pedir desambiguación

#### Scenario: Elección de una alternativa

- **WHEN** el usuario elige una de las alternativas propuestas
- **THEN** el sistema sanea y envía directamente a dfrotz el `command` de esa alternativa, sin re-traducirlo, y crea un turno

#### Scenario: Umbral elevado por el usuario

- **WHEN** un usuario sube su umbral de confianza y una traducción devuelve una confianza por debajo del nuevo umbral pero por encima del predeterminado
- **THEN** el sistema pide desambiguación en lugar de enviar el comando a dfrotz

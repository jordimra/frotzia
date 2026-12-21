# Spec Delta

## ADDED Requirements

### Requirement: Normalización conversacional en el mismo idioma del juego

Con el ajuste `normalizationEnabled` activado en la partida y la entrada en el idioma efectivo del juego, una heurística determinista decide si la entrada parece prosa conversacional o multientención; solo entonces el sistema SHALL pedir al LLM que la normalice al comando simple del parser que exprese la intención. Las entradas que no parecen conversacionales MUST enviarse directas sin llamar al LLM.

#### Scenario: Prosa conversacional en el idioma del juego

- **WHEN** en un juego con idioma efectivo `en` una partida con normalización activada y `playerLanguage` `en` recibe la entrada «Vamos a intentar avanzar hacia el norte, a ver qué ocurre»
- **THEN** el sistema pide al LLM su normalización y envía a dfrotz el comando normalizado resultante, por ejemplo `north`

#### Scenario: Comando corto en el idioma del juego

- **WHEN** una partida con normalización activada recibe la entrada `x lamp`
- **THEN** el sistema envía `x lamp` directa a dfrotz sin llamar al LLM

#### Scenario: Normalización desactivada

- **WHEN** una partida con la normalización desactivada recibe prosa conversacional
- **THEN** el sistema envía la entrada saneada directa a dfrotz sin llamar al LLM

### Requirement: Fallback de la normalización

Si la normalización no puede completarse por límite de uso agotado, respuesta inválida o fallo del proveedor, el sistema envía la entrada saneada tal cual a dfrotz y crea el turno. Cuando la causa no sea la ausencia de un LLM configurado, la respuesta MUST incluir un aviso de que la entrada se envió sin normalizar.

#### Scenario: Límite agotado durante la normalización

- **WHEN** una partida con normalización activada recibe una entrada conversacional de un usuario con su límite agotado
- **THEN** el sistema envía la entrada directa a dfrotz sin responder 429, crea el turno e incluye el aviso de que se envió sin normalizar

#### Scenario: Respuesta inválida o fallo del proveedor

- **WHEN** el LLM devuelve un resultado que no cumple el esquema o la llamada falla con un error del proveedor
- **THEN** el sistema envía la entrada saneada a dfrotz sin interrumpir el turno e incluye el aviso de que se envió sin normalizar

#### Scenario: LLM no configurado

- **WHEN** no hay LLM configurado y la normalización está activada
- **THEN** el sistema envía la entrada directa a dfrotz sin aviso alguno

### Requirement: Multientención en la entrada

Una entrada con varias intenciones de juego distintas —varias acciones u objetos— MUST presentarse como desambiguación con una candidata por intención. El sistema MUST NOT elegir una intención en silencio; se conservan las reglas de descarte y colapso de candidatas de la desambiguación.

#### Scenario: Frase con varias intenciones

- **WHEN** el jugador escribe «avanza al norte y coge la lámpara» en un juego donde ambas acciones tienen sentido en el contexto
- **THEN** el sistema devuelve una candidata por intención, no envía nada a dfrotz y el número de turnos no cambia

## MODIFIED Requirements

### Requirement: Envío directo sin traducción

Si `playerLanguage` es un código que coincide con el `gameLanguage` del juego, el sistema SHALL enviar la entrada saneada a dfrotz sin llamar al LLM, salvo que la normalización esté activada y la heurística determine que la entrada parece prosa conversacional, en cuyo caso se aplica la ruta de normalización conversacional en el mismo idioma del juego.

#### Scenario: Mismo idioma explícito

- **WHEN** en un juego con `gameLanguage` `en` y `playerLanguage` `en` el jugador escribe `x lamp`
- **THEN** el sistema envía `x lamp` a dfrotz sin traducción

### Requirement: Detección del idioma de entrada en modo auto

Con `playerLanguage` `auto`, si el `sourceLanguage` devuelto coincide con el `gameLanguage`, el sistema MUST enviar la entrada saneada original y no el `command` del LLM, para no alterar abreviaturas ni sintaxis propias del parser. La excepción es que la normalización esté activada y la heurística determine que la entrada parece prosa conversacional: en ese caso MUST usarse el comando normalizado del LLM.

#### Scenario: Abreviatura en el idioma del juego

- **WHEN** en un juego en español con `playerLanguage` `auto` el jugador escribe `e` y el LLM devuelve `sourceLanguage` `es`
- **THEN** el sistema envía `e` a dfrotz sin modificarla

#### Scenario: Prosa conversacional normalizada en auto

- **WHEN** en un juego con `gameLanguage` `en` y `playerLanguage` `auto`, con la normalización activada, el jugador escribe «let's try to go north» y el LLM detecta `en` y devuelve el comando normalizado `north`
- **THEN** el sistema envía `north` a dfrotz en lugar de la entrada original

### Requirement: Desambiguación

Si el resultado indica `ambiguous` o su `confidence` es inferior al umbral efectivo del usuario —0,7 por defecto, configurable en sus ajustes runtime—, el sistema MUST NOT enviar nada a dfrotz ni crear turno y SHALL devolver las candidatas para que elija o reformule. Las candidatas MUST ser genuinamente distintas entre sí y de la entrada: se descartan las duplicadas entre sí y las iguales a la entrada; si quedan menos de dos, se envía el comando principal.

#### Scenario: Entrada ambigua

- **WHEN** la traducción de la entrada del jugador se marca como ambigua
- **THEN** el usuario recibe las alternativas candidatas, no se envía nada a dfrotz y el número de turnos no cambia

#### Scenario: Alternativas en el idioma del jugador

- **WHEN** la traducción devuelve candidatas
- **THEN** cada alternativa es un par `{ command, display }` con `display` en el idioma del jugador y `command` en el idioma del juego

#### Scenario: Candidatas redundantes se descartan

- **WHEN** la traducción devuelve candidatas duplicadas entre sí o iguales a la entrada
- **THEN** las opciones incluyen cada candidata una sola vez y sin ecos de la entrada

#### Scenario: Candidata igual al comando principal se conserva

- **WHEN** la traducción devuelve una candidata cuyo comando coincide con el comando principal (por ejemplo, la primera intención de una multientención)
- **THEN** la candidata se conserva entre las opciones

#### Scenario: Desambiguación sin opciones distinguibles

- **WHEN** la traducción se marca como ambigua pero tras el descarte quedan menos de dos candidatas distintas
- **THEN** el sistema envía el comando principal a dfrotz y crea un turno en lugar de pedir desambiguación

#### Scenario: Elección de una alternativa

- **WHEN** el usuario elige una de las alternativas propuestas
- **THEN** el sistema sanea y envía directamente a dfrotz el `command` de esa alternativa, sin re-traducirlo, y crea un turno

#### Scenario: Umbral elevado por el usuario

- **WHEN** un usuario sube su umbral de confianza y una traducción devuelve una confianza por debajo del nuevo umbral pero por encima del predeterminado
- **THEN** el sistema pide desambiguación en lugar de enviar el comando a dfrotz

### Requirement: Límites de uso del LLM para la entrada

El sistema SHALL aplicar los límites efectivos de cada usuario —peticiones por minuto y presupuesto diario de uso del LLM—, con los valores por defecto del despliegue sobrescritos por sus ajustes runtime. Si una entrada que requiere traducción excede su límite, el sistema MUST responder 429 sin enviar nada a dfrotz. La normalización es opcional: si no puede completarse por límite agotado, la entrada se envía directa a dfrotz sin responder 429.

#### Scenario: Límite excedido

- **WHEN** un usuario que ha agotado su límite envía una entrada que requiere traducción
- **THEN** el sistema responde 429 y no crea turno

#### Scenario: Entrada sin traducción con el límite agotado

- **WHEN** un usuario que ha agotado su límite envía una entrada en el mismo idioma del juego que no requiere normalización —normalización desactivada o entrada que no parece conversacional—
- **THEN** el sistema la envía a dfrotz sin llamar al LLM

#### Scenario: Cuota ampliada por el usuario

- **WHEN** un usuario aumenta su límite de peticiones por minuto y lo supera el límite predeterminado pero no el suyo
- **THEN** la traducción se realiza sin responder 429

# input-translation Specification

## Purpose

Convierte lo que escribe el jugador, en el idioma que elija, en un comando seguro en el idioma del parser del juego, pidiendo desambiguación en lugar de enviar a dfrotz comandos dudosos.

## Requirements

### Requirement: Saneamiento de la entrada

El sistema MUST eliminar caracteres de control y saltos de línea de la entrada del jugador, recortar espacios exteriores y limitarla a una longitud máxima configurable, de modo que cada turno envíe a dfrotz exactamente una línea. El mismo saneamiento MUST aplicarse a cualquier comando devuelto por el LLM.

#### Scenario: Entrada con varias líneas

- **WHEN** el jugador envía `abrir buzón\nsalir`
- **THEN** el sistema envía a dfrotz una única línea sin saltos de línea

#### Scenario: Entrada vacía

- **WHEN** la entrada queda vacía tras el saneamiento
- **THEN** el sistema responde 400 y no crea turno

#### Scenario: Entrada demasiado larga

- **WHEN** la entrada supera la longitud máxima configurada
- **THEN** el sistema responde 400 y no crea turno

### Requirement: playerLanguage por partida

Cada partida SHALL tener un `playerLanguage` que vale `auto` (por defecto) o un código ISO 639-1. El usuario SHALL poder cambiarlo durante la partida y el cambio MUST aplicarse a los turnos siguientes.

#### Scenario: Cambio de playerLanguage

- **WHEN** el usuario cambia el `playerLanguage` de su partida de `auto` a `fr`
- **THEN** las entradas posteriores se tratan como escritas en francés

### Requirement: Envío directo sin traducción

Si `playerLanguage` es un código que coincide con el `gameLanguage` del juego, el sistema SHALL enviar la entrada saneada a dfrotz sin llamar al LLM, salvo que la normalización esté activada y la heurística determine que la entrada parece prosa conversacional, en cuyo caso se aplica la ruta de normalización conversacional en el mismo idioma del juego.

#### Scenario: Mismo idioma explícito

- **WHEN** en un juego con `gameLanguage` `en` y `playerLanguage` `en` el jugador escribe `x lamp`
- **THEN** el sistema envía `x lamp` a dfrotz sin traducción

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

### Requirement: gameLanguage no determinado

Si el juego no tiene `gameLanguage` con código, el sistema SHALL enviar la entrada saneada sin traducción. Si el código es provisional (`pending`), MUST usarse como `gameLanguage`. La respuesta MUST NOT incluir ningún aviso por el idioma del juego desconocido.

#### Scenario: Idioma del juego desconocido

- **WHEN** el jugador escribe en una partida de un juego con `gameLanguage` sin código
- **THEN** la entrada se envía sin traducir y la respuesta no incluye aviso alguno por ello

### Requirement: Registro de la entrada en el turno

Cada turno SHALL registrar la entrada original del jugador —tal como la escribió, saneada— y el comando realmente enviado a dfrotz, de modo que la normalización, la traducción o la edición MUST NO sobrescribir la entrada registrada aunque cambien el comando enviado. El idioma detectado de la entrada, si lo hay, MUST registrarse.

#### Scenario: Turno traducido

- **WHEN** se completa un turno cuya entrada `coge la lámpara` se tradujo a `take lamp`
- **THEN** el turno guarda `coge la lámpara` como entrada original, `take lamp` como comando y `es` como idioma detectado

#### Scenario: Turno normalizado

- **WHEN** en un juego en inglés con normalización activada el jugador escribe «let's try to go north» y el sistema lo normaliza a `north`
- **THEN** el turno guarda «let's try to go north» como entrada original y `north` como comando

#### Scenario: Turno editado

- **WHEN** el usuario edita su entrada a `sur` en un juego en inglés y la resolución la traduce a `south`
- **THEN** el turno reejecutado guarda `sur` como entrada original y `south` como comando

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

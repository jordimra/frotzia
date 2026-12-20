# runtime-config Specification

## Purpose

Garantiza que el servidor de frotzia solo arranca con una configuración y unas dependencias válidas, y que cuando no puede arrancar explica exactamente qué falta y cómo corregirlo. También define qué piezas son opcionales (proveedores OAuth y LLM).

## Requirements

### Requirement: Diagnóstico de configuración inválida

Antes de aceptar conexiones, el sistema SHALL validar toda la configuración. Si hay errores, MUST terminar con código distinto de cero y mostrar cada incidencia con: nombre de la variable, problema y una indicación de cómo corregirlo. El sistema MUST NOT incluir en ningún mensaje el valor de un secreto.

#### Scenario: Variable obligatoria vacía

- **WHEN** el servidor arranca con `MONGODB_URI` vacía
- **THEN** termina sin abrir el puerto y el log indica `MONGODB_URI`, que es obligatoria y un ejemplo de valor válido

#### Scenario: Varias incidencias

- **WHEN** el servidor arranca con tres variables inválidas
- **THEN** el log enumera las tres incidencias en un único mensaje

#### Scenario: Secreto inválido

- **WHEN** `OAUTH_GITHUB_CLIENT_SECRET` tiene un valor pero falta `OAUTH_GITHUB_CLIENT_ID`
- **THEN** el mensaje nombra ambas variables y no incluye el valor del secreto

### Requirement: Proveedores OAuth opcionales

Cada proveedor OAuth SHALL estar activo solo si su identificador y su secreto están definidos. Si solo está definido uno de los dos, la configuración MUST considerarse inválida. Un proveedor inactivo MUST NOT aceptar inicios de sesión.

#### Scenario: Solo GitHub configurado

- **WHEN** el servidor arranca con las credenciales de GitHub y sin las de Google
- **THEN** arranca, el login con GitHub está disponible y el login con Google responde 404

#### Scenario: Par incompleto

- **WHEN** está definido `OAUTH_GOOGLE_CLIENT_ID` y vacío `OAUTH_GOOGLE_CLIENT_SECRET`
- **THEN** el servidor no arranca y el diagnóstico indica que el par de Google está incompleto

### Requirement: Al menos un método de inicio de sesión

El sistema MUST NOT arrancar si no hay ningún método de inicio de sesión activo (ningún proveedor OAuth y login de desarrollo desactivado). El diagnóstico MUST indicar las opciones para activar uno.

#### Scenario: Sin métodos de login

- **WHEN** el servidor arranca sin credenciales OAuth y con `DEV_LOGIN` desactivado
- **THEN** termina con un diagnóstico que propone configurar un proveedor OAuth o, en desarrollo, activar `DEV_LOGIN`

### Requirement: LLM opcional

El LLM SHALL estar activo solo si están definidos los campos obligatorios de su proveedor: `LLM_BASE_URL`, `LLM_MODEL` y, con `LLM_PROVIDER` ausente o `openai`, `LLM_API_KEY`. Si falta alguno o algún `LLM_*` de conexión está definido sin el resto, la configuración MUST considerarse inválida. Con el LLM inactivo para un usuario, el sistema MUST NOT hacer llamadas al proveedor: las entradas se envían sin traducir y la salida se entrega en crudo con el aviso de salida RAW si los idiomas difieren.

#### Scenario: Sin LLM configurado

- **WHEN** el servidor arranca sin ninguna variable `LLM_*` de conexión y un usuario sin ajustes guardados juega un turno
- **THEN** la entrada llega al juego sin traducir, la salida se entrega en crudo con el aviso de salida RAW si los idiomas difieren y no se realiza ninguna petición de red al LLM

#### Scenario: Configuración parcial del LLM

- **WHEN** están definidos `LLM_BASE_URL` y `LLM_MODEL` con `LLM_PROVIDER` ausente y sin `LLM_API_KEY`
- **THEN** el servidor no arranca y el diagnóstico nombra `LLM_API_KEY` como la variable que falta

#### Scenario: Configuración parcial de Ollama

- **WHEN** están definidos `LLM_PROVIDER=ollama` y `LLM_BASE_URL` pero falta `LLM_MODEL`
- **THEN** el servidor no arranca y el diagnóstico nombra `LLM_MODEL` como la variable que falta

#### Scenario: Aviso al arrancar

- **WHEN** el servidor arranca con el LLM inactivo
- **THEN** el log indica que la traducción y la estilización están desactivadas

#### Scenario: LLM inactivo con idioma del juego e interfaz coincidentes

- **WHEN** el LLM está inactivo para el usuario y el idioma efectivo del juego coincide con su `uiLanguage`
- **THEN** la salida se entrega en crudo sin aviso de salida RAW y no se realiza ninguna petición de red al LLM

### Requirement: LLM efectivo por usuario

La actividad del LLM para un usuario SHALL determinada por su configuración LLM efectiva (`user-runtime-settings`): un usuario con una configuración efectiva completa tiene el LLM activo aunque el arranque no definiera ninguna `LLM_*`, y un usuario sin configuración efectiva completa recibe el comportamiento de LLM inactivo aunque el arranque tuviera el LLM activo. La validación del arranque con variables de entorno MUST mantenerse como está.

#### Scenario: Usuario con LLM propio en servidor sin LLM

- **WHEN** el servidor arranca sin variables `LLM_*` y un usuario guarda una configuración LLM completa en sus ajustes
- **THEN** ese usuario traduce y estiliza con su proveedor y los demás usuarios conservan el comportamiento de LLM inactivo

#### Scenario: Override que deja al usuario sin LLM

- **WHEN** el arranque define el LLM y un usuario guarda una configuración efectiva incompleta para su proveedor
- **THEN** el guardado se rechaza con 400 y el usuario conserva su configuración anterior

### Requirement: Comprobación de dependencias al arrancar

Antes de aceptar conexiones, el sistema SHALL comprobar que el intérprete `dfrotz` configurado existe y es ejecutable, que el directorio de historias es legible y contiene al menos una historia válida, y que MongoDB responde como replica set. Si alguna comprobación falla, MUST terminar con un diagnóstico que nombre la dependencia y la configuración implicada.

#### Scenario: dfrotz ausente

- **WHEN** `DFROTZ_PATH` apunta a un fichero inexistente
- **THEN** el servidor no arranca y el diagnóstico indica que `dfrotz` no se encuentra en esa variable

#### Scenario: MongoDB sin replica set

- **WHEN** MongoDB responde pero no está iniciada como replica set
- **THEN** el servidor no arranca y el diagnóstico indica cómo iniciar el replica set

#### Scenario: Directorio de historias vacío

- **WHEN** `STORIES_DIR` existe pero no contiene ninguna historia válida
- **THEN** el servidor arranca, registra un aviso que indica cómo obtener historias de prueba y el catálogo queda vacío

### Requirement: Comprobación de la configuración sin arrancar

El sistema SHALL ofrecer un comando que ejecute la misma validación de configuración y las comprobaciones de dependencias sin abrir el puerto HTTP. El comando muestra un resumen de los métodos de login, del estado del LLM y del número de historias, y termina con código cero solo si todo es correcto.

#### Scenario: Configuración correcta

- **WHEN** el desarrollador ejecuta la comprobación con una configuración válida
- **THEN** el comando lista los métodos de login activos, el estado del LLM y las historias detectadas, y termina con código cero

#### Scenario: Configuración con errores

- **WHEN** el desarrollador ejecuta la comprobación con una configuración inválida
- **THEN** el comando muestra los mismos diagnósticos que el arranque y termina con código distinto de cero

### Requirement: Clave de API opcional con Ollama

Con `LLM_PROVIDER=ollama`, `LLM_API_KEY` SHALL ser opcional: si está vacía el servidor arranca con el LLM activo y, si está definida, SHALL aceptarse e ignorarse.

#### Scenario: Configuración de Ollama sin clave

- **WHEN** están definidos `LLM_PROVIDER=ollama`, `LLM_BASE_URL` y `LLM_MODEL` y `LLM_API_KEY` está vacía
- **THEN** el servidor arranca con el LLM activo usando el proveedor Ollama

#### Scenario: Configuración de Ollama con clave

- **WHEN** están definidos `LLM_PROVIDER=ollama`, `LLM_BASE_URL`, `LLM_MODEL` y `LLM_API_KEY`
- **THEN** el servidor arranca con el LLM activo usando el proveedor Ollama

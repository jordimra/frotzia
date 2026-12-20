# user-runtime-settings Specification

## Purpose

Define los ajustes que cada usuario puede modificar en runtime desde la interfaz —configuración del LLM, umbrales de idioma y cuotas de uso—, cómo se persisten, cómo se resuelve el valor efectivo sobre los valores por defecto del despliegue, cómo se protegen los secretos y qué operaciones los exponen.

## Requirements

### Requirement: Parámetros configurables por usuario

El sistema SHALL permitir a todo usuario autenticado consultar y modificar sus propios ajustes runtime: la configuración del LLM (proveedor, URL de la API, modelo, clave y timeout), la carpeta de juegos (`gamesDir`, subcarpeta relativa de la raíz), los umbrales de detección de `gameLanguage` (texto mínimo y confianza), la confianza mínima de traducción y las cuotas del LLM (peticiones por minuto y presupuesto diario de tokens). Los cambios MUST afectar solo al usuario que los realiza.

#### Scenario: Cambio de modelo por el usuario

- **WHEN** un usuario cambia el nombre del modelo en sus ajustes
- **THEN** sus turnos posteriores usan el nuevo modelo y los de los demás usuarios conservan el valor por defecto

#### Scenario: Cambio de carpeta de juegos

- **WHEN** un usuario guarda `clasics` como su carpeta de juegos
- **THEN** su catálogo y sus partidas nuevas usan esa subcarpeta y los demás usuarios no se ven afectados

#### Scenario: Consulta sin autenticación

- **WHEN** una petición sin sesión pide los ajustes
- **THEN** el sistema responde 401 sin devolver ningún ajuste

### Requirement: Resolución del valor efectivo

Cada parámetro configurable SHALL resolver a un valor efectivo: el guardado por el usuario si existe, o el valor por defecto del despliegue en caso contrario. Para la carpeta de juegos el valor por defecto es la raíz de juegos entera. Un override MUST NOT modificarse ni heredarse a otros usuarios, y MUST NOT alterar los valores por defecto del despliegue.

#### Scenario: Usuario sin overrides

- **WHEN** un usuario sin ajustes guardados ejecuta un turno que usa el LLM, los umbrales o las cuotas
- **THEN** el sistema aplica los valores por defecto del despliegue

#### Scenario: LLM activado por un usuario en un servidor sin LLM

- **WHEN** el servidor arranca sin variables `LLM_*` y un usuario guarda una configuración LLM completa
- **THEN** ese usuario usa su LLM para traducir y estilizar y los usuarios sin configuración efectiva siguen sin LLM

#### Scenario: Carpeta de juegos sin override

- **WHEN** un usuario sin `gamesDir` guardado lista los juegos disponibles
- **THEN** el catálogo corresponde a la raíz de juegos completa

### Requirement: Persistencia de los ajustes

Los valores guardados por un usuario SHALL persistir en la base de datos y seguir en efecto tras reiniciar el servidor, hasta que el usuario los cambie o elimine.

#### Scenario: Supervivencia tras reinicio

- **WHEN** un usuario guarda un override y el servidor se reinicia
- **THEN** el valor efectivo del usuario sigue siendo su override

### Requirement: Protección de la clave de API

La clave de API del LLM guardada por usuario MUST tratarse como secreto: MUST NOT incluirse en ninguna respuesta, log ni mensaje de error. La consulta de ajustes MUST indicar si el usuario tiene clave guardada sin revelar su valor.

#### Scenario: Consulta de ajustes

- **WHEN** un usuario consulta sus ajustes
- **THEN** la respuesta incluye si hay clave guardada pero no su valor

#### Scenario: Fallo del proveedor con clave de usuario

- **WHEN** una llamada LLM de un usuario falla con el proveedor
- **THEN** el mensaje de error mostrado no incluye la clave de API

### Requirement: Clave por defecto en overrides de conexión

La clave de API por defecto del despliegue SHALL usarse como clave efectiva solo si el usuario no ha sobrescrito ni el proveedor ni la URL de la API. El proveedor `openai` SHALL poder usarse sin clave: si el usuario sobrescribe la conexión y no tiene clave propia, la configuración efectiva es válida sin clave y el guardado se acepta; el proveedor MUST realizar las llamadas sin credenciales. La clave del despliegue MUST NOT aplicarse a endpoints elegidos por el usuario.

#### Scenario: Override solo de modelo

- **WHEN** un usuario sobrescribe únicamente el nombre del modelo con proveedor efectivo `openai`
- **THEN** la clave por defecto del despliegue sigue siendo la efectiva y el guardado se acepta

#### Scenario: URL propia sin clave

- **WHEN** un usuario sobrescribe la URL de la API con proveedor efectivo `openai` y no tiene clave guardada
- **THEN** el guardado se acepta, el LLM del usuario queda activo sin clave y sus llamadas se realizan sin credenciales, sin usar la clave del despliegue

### Requirement: Validación de los valores

Antes de guardar, el sistema SHALL validar los valores enviados: proveedor `openai` u `ollama`, URL de la API con esquema http o https, modelo no vacío, timeout, cuotas y texto mínimo como enteros positivos, confianzas entre 0 y 1, y la carpeta de juegos como ruta relativa sin segmentos `..` que resuelva dentro de la raíz de juegos. Un valor inválido MUST responder 400 y MUST NOT guardar cambios parciales.

#### Scenario: Proveedor desconocido

- **WHEN** un usuario guarda `localai` como proveedor
- **THEN** el sistema responde 400 y conserva todos los valores anteriores

#### Scenario: Confianza fuera de rango

- **WHEN** un usuario guarda una confianza de traducción de 1,5
- **THEN** el sistema responde 400 y no guarda ningún cambio

#### Scenario: Carpeta que escapa de la raíz

- **WHEN** un usuario guarda como carpeta de juegos `../otros` o una ruta absoluta
- **THEN** el sistema responde 400 y no guarda ningún cambio

### Requirement: Eliminación de overrides

Establecer un parámetro sin valor SHALL eliminar su override y devolver el parámetro a su valor por defecto del despliegue.

#### Scenario: Override eliminado

- **WHEN** un usuario elimina el override de un parámetro que había sobrescrito
- **THEN** el valor efectivo vuelve al valor por defecto del despliegue

#### Scenario: Carpeta de juegos eliminada

- **WHEN** un usuario con `gamesDir` guardado lo establece sin valor
- **THEN** su catálogo efectivo vuelve a ser la raíz de juegos completa

### Requirement: Prueba de conexión del LLM

El usuario SHALL poder probar la conexión de una configuración LLM con los valores candidatos enviados o, en su defecto, los guardados. Según el caso, la prueba MUST responder con éxito o con un fallo tipificado: configuración incompleta (sin llamar al proveedor), inaccesible, timeout, error HTTP del proveedor (no 2xx) o respuesta inválida (2xx con contenido no estructurado válido). La respuesta MUST NOT incluir la clave de API ni el contenido completo de la respuesta del proveedor.

#### Scenario: Prueba correcta

- **WHEN** un usuario prueba una configuración con proveedor accesible y modelo disponible
- **THEN** la respuesta indica éxito

#### Scenario: Prueba contra un servidor inaccesible

- **WHEN** un usuario prueba una URL que no responde
- **THEN** la respuesta indica el fallo tipificado de conexión sin revelar secretos

#### Scenario: Prueba sin valores candidatos

- **WHEN** un usuario prueba la conexión sin enviar valores de configuración
- **THEN** la prueba usa la configuración LLM efectiva guardada

#### Scenario: Configuración incompleta sin llamada

- **WHEN** un usuario prueba una configuración cuya configuración efectiva queda incompleta —p. ej. `openai` sin clave aplicable—
- **THEN** la respuesta indica configuración incompleta y no se realiza ninguna llamada al proveedor

#### Scenario: Error HTTP del proveedor

- **WHEN** el proveedor responde con un HTTP no 2xx —p. ej. 404 por modelo no encontrado o 401 por clave inválida—
- **THEN** la respuesta indica error HTTP con su `status` y no revela secretos ni el contenido completo de la respuesta

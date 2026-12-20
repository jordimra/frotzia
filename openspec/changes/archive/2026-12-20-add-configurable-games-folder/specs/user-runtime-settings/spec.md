# user-runtime-settings Spec Delta

## MODIFIED Requirements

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

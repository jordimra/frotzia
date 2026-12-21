# observability Specification

## Purpose

Observabilidad del servidor: logging estructurado con trazado de peticiones y protección de información sensible, para poder diagnosticar incidencias en entornos desplegados sin exponer secretos.

## Requirements

### Requirement: Logging estructurado con niveles

El sistema SHALL registrar los eventos del servidor con logs estructurados que incluyan nivel y marca de tiempo. El nivel de log SHALL ser configurable mediante la variable de entorno `LOG_LEVEL` y, si no se define, el sistema SHALL usar el nivel `info`.

#### Scenario: Nivel configurable

- **WHEN** el servidor arranca con `LOG_LEVEL=debug`
- **THEN** se emiten las líneas de log de nivel debug y superiores

#### Scenario: Nivel por defecto

- **WHEN** el servidor arranca sin `LOG_LEVEL`
- **THEN** el sistema registra en el nivel `info` y descarta las líneas de nivel debug

### Requirement: Trazado de peticiones

El sistema SHALL identificar cada petición HTTP con un identificador de petición que aparezca en todas las líneas de log generadas al procesarla, y SHALL devolver ese identificador en la cabecera de respuesta `X-Request-Id`.

#### Scenario: Correlación por petición

- **WHEN** se procesa una petición que genera varias líneas de log
- **THEN** todas esas líneas comparten el mismo identificador de petición que se devuelve en la cabecera `X-Request-Id`

#### Scenario: Error de turno con contexto

- **WHEN** un turno de una partida falla con un error
- **THEN** la línea de log del error incluye el identificador de petición y el contexto de partida y usuario disponibles

### Requirement: Protección de datos sensibles en los logs

Los logs MUST NOT incluir claves API de proveedores LLM, tokens o cookies de sesión ni bytes de saves Quetzal sin procesar.

#### Scenario: Fallo del LLM

- **WHEN** una llamada al proveedor LLM falla
- **THEN** el log incluye el error y el contexto de la petición, pero nunca la clave API del proveedor

#### Scenario: Operación de sesión

- **WHEN** se crea, usa o invalida una sesión de usuario
- **THEN** el log no incluye nunca el token de sesión ni el valor de la cookie

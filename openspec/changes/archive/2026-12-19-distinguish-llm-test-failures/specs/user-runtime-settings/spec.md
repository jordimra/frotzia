# Spec Delta

## MODIFIED Requirements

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

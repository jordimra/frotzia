# Spec Delta

## ADDED Requirements

### Requirement: Feedback del proceso de edición

Tras confirmar la edición de un mensaje, la interfaz SHALL informar del proceso en curso: MUST retirar de inmediato de la vista los turnos que se van a descartar y MUST mostrar un indicador con spinner (`role="status"`) hasta que el servidor entrega el resultado. Si la petición falla, el indicador MUST desaparecer, la conversación MUST recargarse y mostrarse el error correspondiente.

#### Scenario: Spinner mientras se procesa la edición

- **WHEN** el usuario confirma la edición de un mensaje y el servidor aún no ha devuelto el resultado
- **THEN** los turnos que se van a descartar dejan de mostrarse y aparece un spinner con `role="status"`

#### Scenario: Error durante el proceso de edición

- **WHEN** la petición de edición falla
- **THEN** el spinner desaparece, la conversación se recarga al estado vigente y se muestra el error correspondiente

## MODIFIED Requirements

### Requirement: Streaming opcional de la salida

El sistema SHALL permitir recibir la salida estilizada en streaming mediante Server-Sent Events como texto provisional. El evento final MUST contener la salida validada o la salida cruda de fallback, y la interfaz MUST sustituir el texto provisional por ese contenido final. Cuando la estilización devuelva la salida estructurada como JSON, el texto provisional MUST contener la prosa del campo de texto estilizado, no el JSON crudo. Aplica también al turno reejecutado por una edición.

#### Scenario: Streaming con validación correcta

- **WHEN** el usuario tiene el streaming activado y la estilización supera la validación
- **THEN** ve el texto aparecer progresivamente y, al terminar, el mensaje queda con la salida validada

#### Scenario: Streaming con fallback

- **WHEN** el texto transmitido no supera la validación al completarse
- **THEN** la interfaz reemplaza el texto provisional por la salida cruda con el aviso de salida RAW

#### Scenario: Sin streaming

- **WHEN** el streaming está desactivado
- **THEN** el sistema devuelve el resultado del turno en una sola respuesta con la salida final

#### Scenario: Provisoria con la prosa estilizada, no con el JSON

- **WHEN** el usuario tiene el streaming activado y el proveedor devuelve la salida estilizada como JSON estructurado (p. ej. `{"text": "...", "mappings": []}`)
- **THEN** el texto provisional recibido contiene la prosa del campo `text` con sus escapes decodificados (saltos de línea incluidos) y no fragmentos de JSON (llaves, nombres de campo ni secuencias de escape)

#### Scenario: Streaming del turno reejecutado por una edición

- **WHEN** el usuario reejecuta un turno editándolo con el streaming activado
- **THEN** la salida llega como texto provisional y el evento final entrega la salida validada o la cruda de fallback, sustituyendo el texto provisional

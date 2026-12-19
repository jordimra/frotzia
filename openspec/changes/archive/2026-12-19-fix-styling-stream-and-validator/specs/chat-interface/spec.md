# Spec Delta

## MODIFIED Requirements

### Requirement: Streaming opcional de la salida

El sistema SHALL permitir recibir la salida estilizada en streaming mediante Server-Sent Events como texto provisional. El evento final MUST contener la salida validada o la salida cruda de fallback, y la interfaz MUST sustituir el texto provisional por ese contenido final. Cuando la estilización devuelva la salida estructurada como JSON, el texto provisional MUST contener la prosa del campo de texto estilizado, no el JSON crudo.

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

# Spec Delta

## MODIFIED Requirements

### Requirement: Historial de la conversación

Al abrir una partida, el sistema SHALL mostrar sus turnos en orden: la entrada original del usuario y la salida entregada. El aviso de salida RAW MUST mostrarse solo cuando la salida es cruda por fallback y el idioma efectivo del juego difiere del `uiLanguage` del usuario; si coinciden, la salida cruda MUST mostrarse como salida normal del turno, sin aviso.

#### Scenario: Reabrir una partida

- **WHEN** el usuario abre una partida con 12 turnos
- **THEN** ve los turnos 0 a 12 en orden con sus entradas originales y salidas entregadas

#### Scenario: Turno con fallback

- **WHEN** el historial incluye un turno cuya salida estilizada es nula y el idioma efectivo del juego difiere del `uiLanguage` del usuario
- **THEN** la interfaz muestra la salida cruda con el aviso de salida RAW

#### Scenario: Turno con fallback en mismo idioma

- **WHEN** el historial incluye un turno cuya salida estilizada es nula y el idioma efectivo del juego coincide con el `uiLanguage` del usuario
- **THEN** la interfaz muestra la salida cruda como salida normal del turno, sin aviso

### Requirement: Streaming opcional de la salida

El sistema SHALL permitir recibir la salida estilizada en streaming mediante Server-Sent Events como texto provisional. El evento final MUST contener la salida validada o la salida cruda de fallback, y la interfaz MUST sustituir el texto provisional por ese contenido final. Cuando la estilización devuelva la salida estructurada como JSON, el texto provisional MUST contener la prosa del campo de texto estilizado, no el JSON crudo. Aplica también al turno reejecutado por una edición.

#### Scenario: Streaming con validación correcta

- **WHEN** el usuario tiene el streaming activado y la estilización supera la validación
- **THEN** ve el texto aparecer progresivamente y, al terminar, el mensaje queda con la salida validada

#### Scenario: Streaming con fallback

- **WHEN** el texto transmitido no supera la validación al completarse y el idioma efectivo del juego difiere del `uiLanguage` del usuario
- **THEN** la interfaz reemplaza el texto provisional por la salida cruda con el aviso de salida RAW

#### Scenario: Streaming con fallback en mismo idioma

- **WHEN** el texto transmitido no supera la validación al completarse y el idioma efectivo del juego coincide con el `uiLanguage` del usuario
- **THEN** la interfaz reemplaza el texto provisional por la salida cruda sin aviso

#### Scenario: Sin streaming

- **WHEN** el streaming está desactivado
- **THEN** el sistema devuelve el resultado del turno en una sola respuesta con la salida final

#### Scenario: Provisoria con la prosa estilizada, no con el JSON

- **WHEN** el usuario tiene el streaming activado y el proveedor devuelve la salida estilizada como JSON estructurado (p. ej. `{"text": "...", "mappings": []}`)
- **THEN** el texto provisional recibido contiene la prosa del campo `text` con sus escapes decodificados (saltos de línea incluidos) y no fragmentos de JSON (llaves, nombres de campo ni secuencias de escape)

#### Scenario: Streaming del turno reejecutado por una edición

- **WHEN** el usuario reejecuta un turno editándolo con el streaming activado
- **THEN** la salida llega como texto provisional y el evento final entrega la salida validada o la cruda de fallback, sustituyendo el texto provisional

# Spec Delta

## MODIFIED Requirements

### Requirement: Visualización de avisos

La interfaz SHALL mostrar en la conversación los avisos que envíe el servidor (contratiempos, salida RAW e idioma detectado), diferenciados visualmente de la salida del juego. Los avisos con traducción disponible en el `uiLanguage` (al menos `game_language_detected`) MUST mostrarse con un mensaje legible; el resto de códigos MAY mostrarse cualificados por su código.

#### Scenario: Aviso de contratiempo

- **WHEN** el servidor devuelve un aviso de que la partida continúa desde un turno anterior
- **THEN** la conversación muestra el aviso con un estilo distinto al de los mensajes del juego y refleja el turno indicado

#### Scenario: Mensaje legible del aviso de idioma detectado

- **WHEN** el servidor devuelve el aviso `game_language_detected`
- **THEN** la conversación muestra su mensaje legible en el `uiLanguage` del usuario, no el código crudo

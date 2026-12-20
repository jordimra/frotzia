# Spec Delta

## MODIFIED Requirements

### Requirement: Fallback a salida cruda

Si la validación falla, el proveedor LLM devuelve error o excede su tiempo límite, o se ha agotado el límite de uso del usuario, el sistema MUST entregar la salida cruda del turno. El aviso explícito de que es salida RAW sin estilizar MUST entregarse solo si el idioma efectivo del juego difiere del `uiLanguage` del usuario; si coinciden, la salida cruda MUST entregarse sin aviso. El turno MUST seguir siendo válido y persistirse con el motivo del fallback.

#### Scenario: Validación fallida

- **WHEN** la salida estilizada de un turno no supera la validación y el idioma efectivo del juego difiere del `uiLanguage` del usuario
- **THEN** el usuario recibe la salida cruda con el aviso de salida RAW y el turno se persiste con salida estilizada nula y el motivo del fallback

#### Scenario: Proveedor no disponible

- **WHEN** el proveedor LLM no responde dentro del tiempo límite y el idioma efectivo del juego difiere del `uiLanguage` del usuario
- **THEN** el usuario recibe la salida cruda con el aviso de salida RAW y la partida sigue jugable

#### Scenario: Fallback con mismo idioma

- **WHEN** la estilización de un turno cae en fallback y el idioma efectivo del juego coincide con el `uiLanguage` del usuario
- **THEN** el usuario recibe la salida cruda sin aviso y el turno se persiste con salida estilizada nula y el motivo del fallback

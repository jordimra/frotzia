# Spec Delta

## ADDED Requirements

### Requirement: Administración del verbo de guardar

El sistema SHALL permitir a un administrador fijar el verbo de guardar (`saveVerb`) de un juego desde la superficie de administración. Un valor que no sea un verbo de guardar válido MUST rechazarse con 400 conservando el anterior.

#### Scenario: Fijar el verbo de guardar

- **WHEN** un administrador fija el `saveVerb` de un juego a `guardar`
- **THEN** el juego usa ese verbo como su verbo de guardar

#### Scenario: Verbo de guardar inválido

- **WHEN** un administrador envía un valor que no es un verbo de guardar válido
- **THEN** el sistema responde 400 y conserva el verbo anterior

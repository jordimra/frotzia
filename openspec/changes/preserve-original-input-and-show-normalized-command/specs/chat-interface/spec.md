# Spec Delta

## ADDED Requirements

### Requirement: Comando enviado visible al pasar el ratón

Cuando el comando enviado a dfrotz en un turno difiera de la entrada registrada de ese turno, la interfaz SHALL mostrarlo bajo el mensaje del jugador, junto al control de edición. MUST ser visible al pasar el ratón y, en dispositivos sin soporte de hover, MUST estar siempre visible. Los turnos en los que ambos coinciden MUST NO mostrar comando alguno.

#### Scenario: Comando de un turno normalizado

- **WHEN** el jugador escribió «mira el poster y luego elmacetero», el turno se envió normalizado como `examinar poster` y el jugador pasa el ratón por ese turno
- **THEN** se muestra `examinar poster` bajo el mensaje, junto al control de edición

#### Scenario: Turno que no reescribe la entrada

- **WHEN** el comando de un turno coincide con su entrada registrada —comando directo, elección de una alternativa de desambiguación o entrada en el idioma del juego sin normalizar—
- **THEN** no se muestra ningún comando adicional

#### Scenario: Comando visible sin hover

- **WHEN** el usuario abre en un dispositivo sin soporte de hover una conversación con un turno cuyo comando difiere de su entrada
- **THEN** el comando se ve sin necesidad de pasar el ratón

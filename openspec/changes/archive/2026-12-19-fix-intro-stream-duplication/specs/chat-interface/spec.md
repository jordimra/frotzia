# Spec Delta

## MODIFIED Requirements

### Requirement: Introducción recibida en streaming

Cuando el streaming está activado en la partida, la introducción de una partida recién creada SHALL recibirse en streaming: el texto aparece progresivamente como texto provisional y el terminal del stream MUST sustituirlo — el evento final entrega la salida validada o la cruda de fallback del turno 0 y el evento de error lo retira. La conversación MUST mostrar la introducción una sola vez. Con el streaming desactivado, la introducción MUST entregarse completa cuando esté lista.

#### Scenario: Streaming activado

- **WHEN** el usuario crea una partida con el streaming activado y la estilización produce texto
- **THEN** ve el texto de la introducción aparecer progresivamente y, al terminar, el mensaje queda con la salida final

#### Scenario: Streaming desactivado

- **WHEN** el usuario crea una partida con el streaming desactivado
- **THEN** la conversación muestra la introducción completa cuando la preparación termina, sin texto intermedio

#### Scenario: El final sustituye el texto provisional sin duplicar la introducción

- **WHEN** una partida en preparación con streaming activado entrega fragmentos provisionales y llega el evento final del stream
- **THEN** la conversación muestra únicamente la salida del turno 0 (la validada o la cruda de fallback) y el texto provisional no permanece visible junto a ella

#### Scenario: El error retira el texto provisional

- **WHEN** la preparación de una partida con streaming activado falla y el stream entrega el evento de error
- **THEN** el texto provisional se retira y la conversación muestra el error de preparación

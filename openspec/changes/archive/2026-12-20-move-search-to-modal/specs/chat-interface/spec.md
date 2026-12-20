# Spec Delta

## REMOVED Requirements

### Requirement: Búsqueda global en el panel lateral

**Reason**: La búsqueda se integra en un modal (ver «Búsqueda global en un modal»): el panel lateral conserva solo el botón de acceso rápido y su listado, sin verse sustituido por el campo ni los resultados.

**Migration**: Ninguna: cambio solo de interfaz; el endpoint `GET /sessions/search` y su contrato no se tocan.

## ADDED Requirements

### Requirement: Búsqueda global en un modal

Al pulsar «Buscar», la interfaz SHALL abrir un diálogo modal con un campo de búsqueda y los resultados, con filtros «Todo», «Juegos» y «Partidas». «Juegos» filtra el catálogo por título; «Partidas» devuelve las partidas del usuario cuyo título o el contenido de sus turnos contiene la consulta, con un extracto del primer turno coincidente. Pulsar un resultado MUST abrir la conversación de la partida o el diálogo «Nueva partida» según su tipo, cerrando el modal.

#### Scenario: Activar la búsqueda

- **WHEN** el usuario pulsa «Buscar»
- **THEN** se abre un modal con un campo de texto de búsqueda enfocado

#### Scenario: Filtrar juegos

- **WHEN** el usuario escribe una consulta y el filtro «Juegos» está activo
- **THEN** se muestran los juegos del catálogo cuyo título contiene la consulta sin distinguir mayúsculas

#### Scenario: Buscar en partidas por título y conversación

- **WHEN** el usuario escribe una consulta y el filtro «Partidas» está activo
- **THEN** se muestran sus partidas cuyo título o el contenido de sus turnos contiene la consulta sin distinguir mayúsculas, cada una con un extracto del primer turno coincidente

#### Scenario: Ver todo

- **WHEN** el filtro «Todo» está activo
- **THEN** los resultados muestran por separado los juegos y las partidas coincidentes

#### Scenario: Abrir un resultado

- **WHEN** el usuario pulsa un resultado de partida
- **THEN** se abre su conversación; si pulsa un resultado de juego, se abre el diálogo «Nueva partida»; en ambos casos el modal de búsqueda se cierra

#### Scenario: Sin resultados

- **WHEN** la consulta no arroja coincidencias en el filtro activo
- **THEN** el modal informa de que no hay resultados

#### Scenario: Cerrar la búsqueda

- **WHEN** el usuario pulsa Escape en el campo, «Cancelar» o vuelve a pulsar «Buscar»
- **THEN** el modal se cierra, la consulta se limpia y el panel lateral vuelve a mostrarse con su listado

# Spec Delta

## ADDED Requirements

### Requirement: Exportar y restaurar saves desde el disco

El menú de acciones de cada fila de partida SHALL incluir «Exportar save» y «Restaurar save…» (ausentes en juegos sin soporte de guardado). Exportar MUST descargar el último save de la partida como fichero; restaurar MUST pedir confirmación explícita antes de reemplazar el estado de la partida, MUST rechazar con aviso los ficheros que no sean un save válido de esa historia y, al restaurarse, la partida MUST continuar desde el estado importado.

#### Scenario: Exportar el último save

- **WHEN** el usuario elige «Exportar save» en el menú de una partida con save
- **THEN** se descarga el fichero con los bytes del último save de la partida

#### Scenario: Restaurar con confirmación

- **WHEN** el usuario elige «Restaurar save…», selecciona un fichero válido y confirma
- **THEN** la partida continúa desde el estado del save importado

#### Scenario: Fichero inválido

- **WHEN** el fichero elegido no es un save válido de la historia de la partida
- **THEN** se informa del rechazo y la partida no se modifica

#### Scenario: Cancelar la restauración

- **WHEN** el usuario cancela la confirmación de restauración
- **THEN** no se envía nada y la partida no se modifica

#### Scenario: Juego sin guardado

- **WHEN** el usuario mira el menú de una partida de un juego sin soporte de guardado
- **THEN** las acciones de exportar y restaurar no aparecen

# Spec Delta

## ADDED Requirements

### Requirement: Conmutador de normalización conversacional por partida

La interfaz SHALL permitir activar y desactivar la normalización conversacional por partida desde la conversación, con el mismo patrón que la estilización. El estado MUST conservarse a nivel de partida al cambiar entre partidas o recargar la aplicación.

#### Scenario: Conmutador en la conversación

- **WHEN** el usuario desactiva la normalización conversacional en una partida
- **THEN** las entradas siguientes de esa partida no se normalizan con el LLM aunque parezcan conversacionales

#### Scenario: Persistencia por partida

- **WHEN** el usuario desactiva la normalización en la partida A, la deja activada en la partida B y alterna entre ambas partidas o recarga la página
- **THEN** la partida A conserva la normalización desactivada y la partida B la conserva activada

## MODIFIED Requirements

### Requirement: Diálogo de nueva partida

Al pulsar «Nueva partida», la interfaz SHALL mostrar un diálogo modal con la lista de juegos del catálogo (filtro por título y orden A–Z/Z–A) y opciones de configuración siempre visibles en una rejilla de dos columnas en pantallas anchas, y de una columna en pantallas estrechas. Elegir un juego MUST marcarlo en la lista y, si no admite guardado, MUST incluir su aviso. Confirmar MUST estar deshabilitado hasta elegir juego y, al confirmarse, el diálogo MUST cerrarse de inmediato.

#### Scenario: Lista de juegos con búsqueda y orden

- **WHEN** el usuario abre el diálogo de configuración inicial
- **THEN** la lista muestra todos los juegos del catálogo, con un filtro de texto que restringe por título sin distinguir mayúsculas y un conmutador de orden por título (A–Z/Z–A)

#### Scenario: Cada entrada informa de sus datos

- **WHEN** el usuario abre el diálogo de nueva partida
- **THEN** cada entrada muestra además del título la versión y el release de la cabecera Z del juego y, cuando se declara, la descripción del manifiesto; los datos de configuración (idioma, guardado) no se muestran en la lista

#### Scenario: Opciones visibles sin elegir juego

- **WHEN** el usuario abre el diálogo de configuración inicial
- **THEN** las opciones se muestran sin necesidad de elegir juego —idioma de escritura y estilización, idioma del juego (`auto` por defecto), normalización conversacional y streaming— en una rejilla de dos columnas en pantallas anchas y de una columna en pantallas estrechas, y los dos selectores de idioma tienen el mismo ancho

#### Scenario: Elegir juego marca la selección

- **WHEN** el usuario elige un juego de la lista del diálogo
- **THEN** el juego elegido queda marcado en la lista y, si no admite guardado, se muestra su aviso

#### Scenario: Confirmar requiere juego elegido

- **WHEN** el usuario abre el diálogo y no ha elegido ningún juego
- **THEN** el botón confirmar está deshabilitado

#### Scenario: Crear partida con configuración inicial personalizada

- **WHEN** el usuario pulsa «Nueva partida», elige un juego en la lista del diálogo, elige idioma de escritura `es`, activa la estilización, activa la normalización conversacional y activa la salida en streaming, y pulsa confirmar
- **THEN** se crea la partida con el idioma de escritura, la estilización y la normalización elegidos, se guarda la preferencia de streaming para esa partida y se abre la conversación con esos cuatro ajustes aplicados

#### Scenario: El diálogo incluye el idioma del juego

- **WHEN** el usuario abre el diálogo de configuración inicial
- **THEN** se muestra un selector de idioma del juego junto al de escritura, con `auto` preseleccionado por defecto

#### Scenario: El diálogo no retiene la espera de creación

- **WHEN** el usuario confirma el diálogo de configuración inicial
- **THEN** el diálogo se cierra y se abre la conversación, que muestra el progreso de preparación en lugar de que el diálogo permanezca bloqueado

#### Scenario: Cancelar el diálogo de nueva partida

- **WHEN** el usuario pulsa «Nueva partida» y luego pulsa cancelar en el diálogo de configuración
- **THEN** el diálogo se cierra y no se crea ninguna partida

#### Scenario: Advertencia de juego sin guardado integrada en el diálogo

- **WHEN** el usuario pulsa «Nueva partida» y elige en el diálogo un juego que no admite guardado
- **THEN** el diálogo de configuración inicial muestra también el aviso de que el juego no se puede guardar y solo crea la partida si el usuario confirma

#### Scenario: El filtro y las opciones quedan fuera del scroll

- **WHEN** el usuario abre el diálogo de nueva partida
- **THEN** el filtro de la lista queda fijo en la parte superior y las opciones de configuración en la inferior, ambas fuera del área con scroll de la lista

#### Scenario: La selección se ve al abrir con juego preseleccionado

- **WHEN** el diálogo se abre con un juego preseleccionado desde la biblioteca o la búsqueda
- **THEN** la lista se desplaza hasta el juego elegido para que su marca quede visible

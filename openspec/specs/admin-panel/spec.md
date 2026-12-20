# admin-panel Specification

## Purpose

Superficie de administración de frotzia en la interfaz: el acceso exclusivo para administradores (botón y modal) y el panel de estado del sistema que informa de la instalación.

## Requirements

### Requirement: Botón y modal de administración

El sistema SHALL mostrar el botón «Administración» encima de «Ajustes» en el panel lateral únicamente a los usuarios administradores y, al pulsarlo, SHALL abrir el modal de administración. Los usuarios que no son administradores MUST NOT ver el botón ni el modal.

#### Scenario: El administrador ve el botón

- **WHEN** un usuario administrador abre el panel lateral
- **THEN** se muestra el botón «Administración» encima de «Ajustes»

#### Scenario: Un no administrador no ve el botón

- **WHEN** un usuario que no es administrador abre el panel lateral
- **THEN** no se muestra el botón «Administración»

#### Scenario: Abrir el modal de administración

- **WHEN** un administrador pulsa el botón «Administración»
- **THEN** se abre el modal de administración con secciones de administradores, sesiones, juegos y estado

### Requirement: Curaduría de juegos en el panel de administración

La pestaña de juegos SHALL llamarse con el equivalente de «Juegos» en cada idioma de la interfaz (MUST NOT usar el vocabulario de las sesiones de juego) y SHALL listar los juegos en filas solo de visualización. Seleccionar una fila SHALL abrir un panel de detalle fijo abajo del modal (patrón de la biblioteca) donde se editan descripción, idioma, verbo de guardar y entradas de introducción del juego, con las acciones cancelar, guardar y obtener.

#### Scenario: Etiqueta de la pestaña en todos los idiomas

- **WHEN** un administrador abre la pestaña de juegos con cada idioma de la interfaz disponible
- **THEN** la pestaña se titula con el equivalente de «Juegos» en ese idioma

#### Scenario: El icono de editar activa los campos

- **WHEN** un administrador pulsa la fila de un juego o su icono de editar
- **THEN** se abre abajo del modal un panel de detalle con los campos de ese juego editables, incluidas sus entradas de introducción, y aparecen las acciones cancelar, guardar y obtener

#### Scenario: Cancelar la edición

- **WHEN** un administrador pulsa cancelar con el panel de detalle abierto
- **THEN** los campos recuperan sus valores vigentes y el panel se cierra

#### Scenario: Guardar la descripción editada

- **WHEN** un administrador edita la descripción de un juego en el panel de detalle y pulsa guardar
- **THEN** el sistema persiste la descripción y confirma el cambio en el pie del modal

#### Scenario: Descripción vacía

- **WHEN** un administrador deja la descripción de un juego vacía y guarda
- **THEN** el juego queda sin descripción declarada

#### Scenario: Editar las entradas de introducción

- **WHEN** un administrador añade, edita o quita entradas de introducción en el panel de detalle y pulsa guardar
- **THEN** el sistema persiste la lista y el panel refleja los valores guardados

#### Scenario: Entradas de introducción vacías

- **WHEN** un administrador quita todas las entradas de introducción de un juego y guarda
- **THEN** el juego queda sin entradas de introducción declaradas

### Requirement: Obtención de metadatos de IFDB desde la curaduría

Con el panel de detalle abierto sobre un juego, la acción obtener SHALL buscar el juego por su título en IFDB y, si hay coincidencias, SHALL volcar la descripción de la primera al campo editable para revisión del administrador antes de guardar. MUST NOT guardarse nada automáticamente. Sin coincidencias o con IFDB no disponible, MUST informarse de forma explícita sin alterar los campos.

#### Scenario: Obtener vuelca la descripción de IFDB

- **WHEN** un administrador pulsa obtener y IFDB devuelve coincidencias para el título del juego
- **THEN** el campo de descripción del panel se rellena con la descripción de la primera coincidencia, sin guardar todavía

#### Scenario: Sin coincidencias en IFDB

- **WHEN** un administrador pulsa obtener y IFDB no devuelve coincidencias
- **THEN** se informa de que no hay resultados y los campos no se modifican

#### Scenario: IFDB no disponible

- **WHEN** un administrador pulsa obtener y IFDB no responde o su respuesta no cumple el contrato
- **THEN** se muestra un error explícito y los campos no se modifican

### Requirement: Estado del sistema

El sistema SHALL informar del estado de la instalación mediante `GET /admin/status`: el número de usuarios, juegos, partidas, turnos y guardados, la versión del servidor y si hay un LLM configurado. El modal de administración SHALL mostrar ese estado.

#### Scenario: Contenido del estado

- **WHEN** un administrador consulta `GET /admin/status`
- **THEN** la respuesta incluye los conteos de usuarios, juegos, partidas, turnos y guardados, la versión del servidor y si hay LLM configurado

#### Scenario: Reservado a administradores

- **WHEN** un usuario que no es administrador consulta `GET /admin/status`
- **THEN** el sistema responde 403

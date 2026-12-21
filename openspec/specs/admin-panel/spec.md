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

- **WHEN** un administrador pulsa la fila de un juego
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

### Requirement: Panel de administración en pantallas estrechas

En pantallas estrechas el panel de administración SHALL ajustarse a la ventana sin desplazamiento horizontal: pestañas, tabla de juegos y panel de detalle MUST condensar o ajustar sus elementos sin desbordar. En pantallas anchas el panel conserva su disposición actual.

#### Scenario: Pestañas ajustadas en pantalla estrecha

- **WHEN** un administrador abre el panel de administración en una pantalla estrecha
- **THEN** la tira de pestañas se ajusta sin desbordar el panel y todas las pestañas son alcanzables

#### Scenario: Tabla de juegos condensada

- **WHEN** el administrador abre la pestaña «Juegos» en una pantalla estrecha
- **THEN** cada fila muestra el juego y sus acciones sin la versión, la descripción, el idioma ni el verbo de guardar, y la cabecera de columnas muestra las mismas columnas

#### Scenario: Tabla completa en pantalla ancha

- **WHEN** el administrador abre la pestaña «Juegos» en una pantalla ancha
- **THEN** cada fila muestra todas sus columnas: juego, versión, descripción, idioma, verbo de guardar y acciones

#### Scenario: Panel de detalle utilizable

- **WHEN** el administrador abre el panel de detalle de un juego en una pantalla estrecha
- **THEN** sus campos y las acciones cancelar, guardar y obtener quedan utilizables, ajustándose en varias líneas sin desbordar el modal

### Requirement: Deshabilitar y habilitar juegos desde el panel

En la pestaña de juegos, cada fila SHALL ofrecer en sustitución del icono de editar una acción para deshabilitar el juego o, si ya está deshabilitado, para habilitarlo. Deshabilitar MUST pedir doble confirmación: un primer aviso y después la escritura del título exacto del juego; sin coincidencia exacta, la confirmación MUST permanecer bloqueada. El listado MUST incluir los juegos deshabilitados, marcados visualmente como tales, para poder reactivarlos.

#### Scenario: Deshabilitar con doble confirmación por título exacto

- **WHEN** un administrador pulsa la acción de deshabilitar de un juego
- **THEN** se muestra un aviso con el título del juego y se exige escribir el título exacto para confirmar
- **AND** solo al confirmarse con el título exacto el juego queda deshabilitado

#### Scenario: Título incorrecto no confirma

- **WHEN** el texto escrito en la confirmación no coincide con el título exacto del juego
- **THEN** la confirmación permanece bloqueada y no se deshabilita nada

#### Scenario: Fila deshabilitada marcada y reactivable

- **WHEN** el listado de la pestaña incluye un juego deshabilitado
- **THEN** la fila muestra el título atenuado, sin etiquetas que oculten el título, y ofrece la acción de habilitar
- **AND** al habilitarlo, la marca desaparece y el juego vuelve al funcionamiento normal

#### Scenario: Sin icono de editar en las filas

- **WHEN** un administrador mira las filas de la pestaña de juegos
- **THEN** ninguna fila muestra el icono de editar; el panel de detalle se abre pulsando la fila

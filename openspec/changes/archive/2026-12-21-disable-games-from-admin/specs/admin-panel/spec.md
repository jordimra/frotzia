# Spec Delta: admin-panel

## MODIFIED Requirements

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

## ADDED Requirements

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
- **THEN** la fila se marca visualmente como deshabilitado y ofrece la acción de habilitar
- **AND** al habilitarlo, la marca desaparece y el juego vuelve al funcionamiento normal

#### Scenario: Sin icono de editar en las filas

- **WHEN** un administrador mira las filas de la pestaña de juegos
- **THEN** ninguna fila muestra el icono de editar; el panel de detalle se abre pulsando la fila

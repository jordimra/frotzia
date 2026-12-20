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
- **THEN** se abre el modal de administración con secciones de administradores, sesiones, partidas y estado

### Requirement: Estado del sistema

El sistema SHALL informar del estado de la instalación mediante `GET /admin/status`: el número de usuarios, juegos, partidas, turnos y guardados, la versión del servidor y si hay un LLM configurado. El modal de administración SHALL mostrar ese estado.

#### Scenario: Contenido del estado

- **WHEN** un administrador consulta `GET /admin/status`
- **THEN** la respuesta incluye los conteos de usuarios, juegos, partidas, turnos y guardados, la versión del servidor y si hay LLM configurado

#### Scenario: Reservado a administradores

- **WHEN** un usuario que no es administrador consulta `GET /admin/status`
- **THEN** el sistema responde 403

# Spec Delta

## ADDED Requirements

### Requirement: Avatar de usuario en los controles de cuenta

La interfaz SHALL mostrar en la sección de usuario del panel lateral y en el control de usuario del panel colapsado la imagen de avatar que informe `GET /me` en `avatarUrl`. Si el usuario no tiene avatar —o su imagen falla al cargar— MUST mostrarse el icono genérico de usuario. La imagen MUST ser decorativa: el nombre accesible de la sección y del control del minirrail MUST seguir siendo el label de usuario existente.

#### Scenario: Avatar informado por el servidor

- **WHEN** la aplicación carga con un usuario cuyo `GET /me` informa `avatarUrl`
- **THEN** la sección de usuario del panel lateral muestra la imagen del avatar junto al nombre

#### Scenario: Minirrail con avatar

- **WHEN** el panel está colapsado y el usuario tiene `avatarUrl`
- **THEN** el control de usuario del minirrail muestra la imagen del avatar

#### Scenario: Fallback sin avatar

- **WHEN** el usuario no tiene avatar (por ejemplo, login de desarrollo)
- **THEN** la sección de usuario y el control del minirrail muestran el icono genérico de usuario

#### Scenario: Fallo de carga de la imagen

- **WHEN** la imagen del avatar no puede cargarse
- **THEN** se muestra el icono genérico de usuario en su lugar

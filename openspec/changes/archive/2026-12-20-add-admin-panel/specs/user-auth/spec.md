# Spec Delta

## ADDED Requirements

### Requirement: Listado de usuarios por administración

El sistema SHALL permitir a un administrador listar los usuarios registrados, indicando el estado de administrador de cada uno. La respuesta MUST NOT incluir secretos ni tokens de sesión.

#### Scenario: El administrador lista usuarios

- **WHEN** un administrador consulta el listado de usuarios
- **THEN** el sistema devuelve cada usuario con su proveedor, su nombre o email y su estado de administrador

#### Scenario: Reservado a administradores

- **WHEN** un usuario que no es administrador consulta el listado de usuarios
- **THEN** el sistema responde 403

### Requirement: Promoción y degradación de administradores

El sistema SHALL permitir a un administrador promover o degradar como administrador a cualquier usuario, salvo a sí mismo y salvo que la degradación deje a la instalación sin administradores. Los administradores concedidos por la allowlist de configuración MUST NOT degradarse por esta operación.

#### Scenario: Promover un usuario

- **WHEN** un administrador promueve a un usuario que no es administrador
- **THEN** el usuario pasa a tener permisos de administración

#### Scenario: Degradar a otro administrador

- **WHEN** un administrador degrada a otro administrador y persiste al menos otro administrador
- **THEN** la degradación se aplica y el usuario deja de tener permisos de administración

#### Scenario: Sin auto-degradación

- **WHEN** un administrador intenta degradarse a sí mismo
- **THEN** el sistema lo rechaza y conserva sus permisos

#### Scenario: Sin dejar la instalación sin administradores

- **WHEN** la degradación solicitada dejaría a la instalación sin ningún administrador
- **THEN** el sistema la rechaza y conserva los permisos vigentes

#### Scenario: Allowlist protegida

- **WHEN** un administrador intenta degradar a un usuario que es administrador por la allowlist de configuración
- **THEN** el sistema lo rechaza, pues la allowlist no se modifica por esta operación

### Requirement: Revocación de sesiones por administración

El sistema SHALL permitir a un administrador listar las sesiones activas y revocarlas, bien de una en una, bien todas las de un usuario. Una sesión revocada MUST quedar inválida: cualquier petición posterior con esa cookie recibe 401.

#### Scenario: Listar sesiones activas

- **WHEN** un administrador consulta el listado de sesiones activas
- **THEN** el sistema devuelve cada sesión con su usuario y su caducidad

#### Scenario: Revocar una sesión

- **WHEN** un administrador revoca una sesión
- **THEN** cualquier petición posterior con la cookie de esa sesión recibe 401

#### Scenario: Revocar todas las sesiones de un usuario

- **WHEN** un administrador revoca todas las sesiones de un usuario
- **THEN** ninguna sesión de ese usuario sigue siendo válida

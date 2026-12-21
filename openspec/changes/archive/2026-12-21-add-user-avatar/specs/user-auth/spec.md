# Spec Delta

## ADDED Requirements

### Requirement: Avatar del perfil OAuth

El sistema SHALL leer la URL del avatar del perfil entregado por el proveedor OAuth (`picture` en Google, `avatar_url` en GitHub) y MUST persistirla en el documento de usuario solo si es una URL válida `http` o `https`. `GET /me` SHALL exponer el avatar como `avatarUrl`, nulo cuando el usuario no lo tenga. Un login cuyo perfil no incluya avatar MUST dejar intacto el avatar ya guardado.

#### Scenario: Avatar leído y expuesto

- **WHEN** un usuario completa un login OAuth y el perfil del proveedor incluye un avatar con URL `http(s)` válida
- **THEN** el sistema lo guarda en el documento de usuario y `GET /me` lo informa en `avatarUrl`

#### Scenario: Valor inválido descartado

- **WHEN** el perfil del proveedor incluye un avatar que no es una URL `http(s)` válida
- **THEN** el sistema descarta el valor y no lo guarda en el documento de usuario

#### Scenario: Login sin avatar conserva el anterior

- **WHEN** un usuario con avatar guardado vuelve a iniciar sesión y su perfil no incluye avatar
- **THEN** el sistema conserva el avatar guardado precedentemente

#### Scenario: Login de desarrollo sin avatar

- **WHEN** un usuario creado por el login de desarrollo consulta `GET /me`
- **THEN** la respuesta informa `avatarUrl` nulo

## MODIFIED Requirements

### Requirement: Identidad por proveedor e id externo

El sistema SHALL identificar a cada usuario por el par (proveedor OAuth, id externo del proveedor). El sistema MUST NOT vincular automáticamente cuentas de proveedores distintos aunque compartan email.

#### Scenario: Usuario recurrente

- **WHEN** un usuario inicia sesión de nuevo con el mismo proveedor e id externo
- **THEN** el sistema reutiliza el usuario existente y actualiza nombre, email y avatar si han cambiado

#### Scenario: Mismo email en otro proveedor

- **WHEN** un usuario inicia sesión con GitHub usando el mismo email que un usuario existente de Google
- **THEN** el sistema crea un usuario distinto, sin acceso a las partidas del primero

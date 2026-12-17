# Spec Delta

## Purpose

Identifica a los usuarios de frotzia mediante OAuth con Google o GitHub, mantiene su sesión en una cookie segura, gestiona su preferencia de idioma de interfaz (`uiLanguage`) y determina quién puede usar las operaciones de administración.

## ADDED Requirements

### Requirement: Login OAuth con Google y GitHub

El sistema SHALL permitir iniciar sesión mediante OAuth 2.0 / OpenID Connect con Google o GitHub, usando `state` de un solo uso y PKCE. El sistema MUST rechazar cualquier callback cuyo `state` o verificador PKCE no coincida con el emitido para ese navegador.

#### Scenario: Login correcto

- **WHEN** el usuario completa el flujo OAuth con un `state` y un verificador PKCE válidos
- **THEN** el sistema crea o actualiza el usuario y establece una sesión autenticada

#### Scenario: State inválido o reutilizado

- **WHEN** el callback llega con un `state` ausente, caducado, ya consumido o distinto del emitido
- **THEN** el sistema responde con error, no crea sesión y no crea ni modifica usuarios

#### Scenario: Proveedor no soportado

- **WHEN** se solicita el login con un proveedor distinto de `google` o `github`
- **THEN** el sistema responde 404 sin iniciar ningún flujo OAuth

### Requirement: Identidad por proveedor e id externo

El sistema SHALL identificar a cada usuario por el par (proveedor OAuth, id externo del proveedor). El sistema MUST NOT vincular automáticamente cuentas de proveedores distintos aunque compartan email.

#### Scenario: Usuario recurrente

- **WHEN** un usuario inicia sesión de nuevo con el mismo proveedor e id externo
- **THEN** el sistema reutiliza el usuario existente y actualiza nombre y email si han cambiado

#### Scenario: Mismo email en otro proveedor

- **WHEN** un usuario inicia sesión con GitHub usando el mismo email que un usuario existente de Google
- **THEN** el sistema crea un usuario distinto, sin acceso a las partidas del primero

### Requirement: Sesión en cookie httpOnly

El sistema SHALL mantener la sesión mediante un token aleatorio de al menos 256 bits enviado en una cookie `httpOnly`, `Secure` y `SameSite=Lax`. El servidor MUST almacenar solo un hash del token y MUST aplicar una caducidad configurable.

#### Scenario: Petición con sesión válida

- **WHEN** una petición incluye una cookie de sesión vigente
- **THEN** el sistema la trata como autenticada para el usuario asociado y renueva su última actividad

#### Scenario: Sesión caducada o desconocida

- **WHEN** una petición a un recurso protegido incluye una cookie caducada, revocada o inexistente, o no incluye cookie
- **THEN** el sistema responde 401 sin revelar datos del usuario

### Requirement: Cierre de sesión

El sistema SHALL permitir cerrar la sesión actual, invalidándola en el servidor y eliminando la cookie del navegador.

#### Scenario: Logout

- **WHEN** un usuario autenticado solicita cerrar sesión
- **THEN** el sistema invalida la sesión en el servidor y cualquier petición posterior con esa cookie recibe 401

### Requirement: userId derivado exclusivamente de la sesión

El sistema MUST derivar el `userId` de cada petición únicamente de la sesión autenticada e ignorar cualquier identificador de usuario enviado por el cliente en cuerpo, query o cabeceras. El acceso a recursos de otro usuario MUST responder como si el recurso no existiera.

#### Scenario: userId inyectado por el cliente

- **WHEN** una petición autenticada incluye un `userId` distinto del de su sesión
- **THEN** el sistema ignora ese valor y opera sobre el usuario de la sesión

#### Scenario: Recurso de otro usuario

- **WHEN** un usuario solicita una partida que pertenece a otro usuario
- **THEN** el sistema responde 404

### Requirement: Protección CSRF

El sistema MUST rechazar las peticiones que modifican estado (POST, PUT, PATCH, DELETE) que no superen la protección CSRF: cabecera `Origin` coincidente con el origen configurado y token anti-CSRF válido.

#### Scenario: Petición mutable de origen ajeno

- **WHEN** llega una petición POST autenticada con un `Origin` distinto del configurado o sin token anti-CSRF válido
- **THEN** el sistema responde 403 y no modifica ningún estado

### Requirement: Preferencia uiLanguage

El sistema SHALL guardar por usuario un `uiLanguage` (código ISO 639-1) que determina el idioma de la interfaz y de la salida estilizada. En el primer login MUST inicializarse a partir de `Accept-Language` o, en su defecto, `en`. El usuario SHALL poder consultarlo y cambiarlo.

#### Scenario: Inicialización en el primer login

- **WHEN** un usuario nuevo inicia sesión con `Accept-Language: es-ES,es;q=0.9`
- **THEN** su `uiLanguage` queda establecido a `es`

#### Scenario: Cambio de idioma

- **WHEN** el usuario actualiza su `uiLanguage` a `de`
- **THEN** las salidas estilizadas de turnos posteriores se generan en alemán

#### Scenario: Código inválido

- **WHEN** el usuario intenta establecer un `uiLanguage` que no es un código ISO 639-1 soportado
- **THEN** el sistema responde 400 y conserva el valor anterior

### Requirement: Primer usuario administrador

El sistema SHALL marcar como administrador al primer usuario que se crea en una instalación sin usuarios. La asignación MUST ser atómica: si varios usuarios se crean a la vez sobre una base vacía, exactamente uno queda como administrador.

#### Scenario: Arranque en vacío

- **WHEN** el primer usuario inicia sesión en una instalación sin usuarios
- **THEN** queda marcado como administrador

#### Scenario: Usuarios posteriores

- **WHEN** un usuario nuevo inicia sesión y ya existen otros usuarios
- **THEN** se crea sin permisos de administración

#### Scenario: Primeros logins simultáneos

- **WHEN** dos usuarios nuevos completan el login a la vez sobre una base vacía
- **THEN** exactamente uno de ellos queda como administrador

### Requirement: Autorización de administración

El sistema SHALL conceder permisos de administración a los usuarios marcados como administradores y a los que figuren por (proveedor, id externo) en una allowlist opcional de la configuración. Las operaciones de administración MUST responder 403 a cualquier otro usuario autenticado.

#### Scenario: Usuario no administrador

- **WHEN** un usuario autenticado que no es administrador invoca un endpoint de administración
- **THEN** el sistema responde 403 y no aplica ningún cambio

#### Scenario: Administrador

- **WHEN** un usuario administrador o incluido en la allowlist invoca un endpoint de administración con datos válidos
- **THEN** el sistema ejecuta la operación

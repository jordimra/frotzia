# user-auth Specification

## Purpose

Identifica a los usuarios de frotzia mediante OAuth con Google o GitHub, mantiene su sesión en una cookie segura, gestiona su preferencia de idioma de interfaz (`uiLanguage`) y determina quién puede usar las operaciones de administración.

## Requirements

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
- **THEN** el sistema reutiliza el usuario existente y actualiza nombre, email y avatar si han cambiado

#### Scenario: Mismo email en otro proveedor

- **WHEN** un usuario inicia sesión con GitHub usando el mismo email que un usuario existente de Google
- **THEN** el sistema crea un usuario distinto, sin acceso a las partidas del primero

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

### Requirement: Login de desarrollo

Con el login de desarrollo activado y `NODE_ENV=development`, el sistema SHALL permitir iniciar sesión sin proveedor externo indicando un nombre. La identidad resultante es (`dev`, nombre normalizado) y la sesión sigue las mismas reglas de cookie, caducidad y CSRF que el login OAuth. Con `NODE_ENV=production` el sistema MUST NOT arrancar si el login de desarrollo está activado.

#### Scenario: Login de desarrollo correcto

- **WHEN** con el login de desarrollo activo se inicia sesión con el nombre `Ana`
- **THEN** el sistema crea o reutiliza el usuario (`dev`, `ana`) y establece una sesión autenticada

#### Scenario: Mismo nombre en un nuevo login

- **WHEN** se inicia sesión de nuevo en desarrollo con el nombre `ana`
- **THEN** el sistema reutiliza el usuario existente y sus partidas

#### Scenario: Login de desarrollo desactivado

- **WHEN** se solicita el login de desarrollo con la opción desactivada
- **THEN** el sistema responde 404 y no crea usuario ni sesión

#### Scenario: Activado en producción

- **WHEN** el servidor arranca con `NODE_ENV=production` y el login de desarrollo activado
- **THEN** el servidor no arranca y el diagnóstico indica que el login de desarrollo no está permitido en producción

#### Scenario: Nombre inválido

- **WHEN** se solicita el login de desarrollo con un nombre vacío o de más de 32 caracteres
- **THEN** el sistema responde 400 sin crear usuario ni sesión

### Requirement: Métodos de inicio de sesión disponibles

El sistema SHALL exponer sin autenticación la lista de métodos de inicio de sesión activos (`google`, `github`, `dev`). La respuesta MUST NOT incluir identificadores de cliente, secretos ni URLs de callback.

#### Scenario: Consultar métodos

- **WHEN** con solo GitHub y el login de desarrollo activos se consultan los métodos disponibles
- **THEN** la respuesta contiene exactamente `github` y `dev`

### Requirement: Errores del flujo de login comprensibles

Cuando el callback de un proveedor falla (state inválido, error del proveedor o proveedor inactivo), el sistema SHALL redirigir el navegador a la aplicación con un código de error en lugar de responder con un cuerpo JSON. El sistema MUST NOT crear sesión en esos casos.

#### Scenario: State inválido en el callback

- **WHEN** el navegador llega al callback con un `state` caducado
- **THEN** el sistema redirige a la aplicación con el código `invalid_state` y no crea sesión

#### Scenario: El proveedor no responde

- **WHEN** el intercambio del código con el proveedor falla
- **THEN** el sistema redirige a la aplicación con el código `provider_error` y no crea sesión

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

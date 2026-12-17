# Spec Delta

## ADDED Requirements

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

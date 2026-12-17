# Spec Delta

## ADDED Requirements

### Requirement: Pantalla de login según los métodos disponibles

La pantalla de login SHALL mostrar únicamente los métodos de inicio de sesión que el servidor declara activos. Con el login de desarrollo activo, muestra un campo de nombre y un botón para entrar.

#### Scenario: Solo GitHub activo

- **WHEN** el servidor declara activo solo `github`
- **THEN** la pantalla de login muestra solo la opción de GitHub

#### Scenario: Login de desarrollo

- **WHEN** el servidor declara activo `dev` y el usuario escribe un nombre y pulsa entrar
- **THEN** el usuario entra en la aplicación y ve su listado de partidas

### Requirement: Servidor no disponible en la pantalla de login

Si el cliente no puede obtener los métodos de inicio de sesión porque el servidor no responde, SHALL mostrar un aviso de que no se puede contactar con el servidor, con la opción de reintentar, y MUST NOT mostrar opciones de login que llevarían a un error.

#### Scenario: Servidor caído

- **WHEN** el cliente se carga y la consulta de métodos de login falla por red o con un error 5xx
- **THEN** la pantalla muestra el aviso de servidor no disponible y un botón de reintentar, sin botones de proveedor

### Requirement: Aviso de errores de login

Si el usuario vuelve a la aplicación con un código de error de login, el cliente SHALL mostrar un mensaje traducido a su idioma que explique el fallo y retirar el código de la URL.

#### Scenario: Vuelta con state inválido

- **WHEN** el navegador vuelve a la aplicación con el código de error `invalid_state`
- **THEN** la pantalla de login muestra un mensaje que invita a reintentar y la URL queda sin el código

### Requirement: Catálogo vacío

Si el catálogo no contiene ningún juego, la pantalla de nueva partida SHALL mostrar un mensaje que explique que no hay historias disponibles, en lugar de una lista vacía.

#### Scenario: Sin historias

- **WHEN** un usuario autenticado abre la creación de partida y el catálogo está vacío
- **THEN** ve el mensaje de que no hay historias disponibles y no puede crear partidas

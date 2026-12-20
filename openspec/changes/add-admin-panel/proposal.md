# Proposal

## Why

frotzia carece de una superficie de administración: las operaciones reservadas al administrador existen de forma dispersa (fijar el idioma de un juego, el verbo de guardar) o directamente no están implementadas (promover usuarios a admin, revocar sesiones, ver el estado del sistema), y no hay un punto de acceso común. Cualquier acción admin exige llamar a la API a mano o tocar la base de datos. Este cambio añade un panel «Administración», visible solo para administradores, que reúne esas operaciones en un único modal.

## What Changes

- Nuevo botón «Administración» encima de «Ajustes» en el panel lateral, visible solo para administradores (`me.isAdmin`), que abre un modal.
- **Gestión de usuarios**: listar usuarios y promoverlos o degradarlos a administrador, con salvaguardas: un admin no puede degradarse a sí mismo ni dejar la instalación sin administradores; los administradores de la allowlist de configuración no se degradan por BD.
- **Gestión de partidas**: exponer en la UI el endpoint ya existente para fijar el `gameLanguage` de un juego y permitir fijar además su `saveVerb`.
- **Estado del sistema**: ampliar `GET /admin/status` con conteos (usuarios, juegos, partidas, turnos, guardados), la versión del servidor y si hay LLM configurado.
- **Gestión de sesiones**: listar las sesiones activas y revocarlas (una por una o todas las de un usuario).
- No cambia el modelo de autorización de administración (`requireAdmin`, allowlist) ni la semántica vigente de `gameLanguage`/`saveVerb`. Sin cambios incompatibles (**no BREAKING**).

## Capabilities

### New Capabilities

- `admin-panel`: la superficie de administración en la interfaz — el botón y el modal de administración, visibles solo para administradores, y el panel de estado del sistema que muestra los conteos y el entorno.

### Modified Capabilities

- `user-auth`: se añaden la gestión de administradores (listado de usuarios, promover/degradar con salvaguardas contra el bloqueo) y la revocación de sesiones por parte de un administrador.
- `game-catalog`: se añade la administración del verbo de guardar (`saveVerb`) por parte de un administrador; el arreglo del `gameLanguage` ya lo cubre el requisito «Corrección manual de gameLanguage».

## Impact

- **Servidor**: endpoints nuevos bajo `/admin` (listado de usuarios, alternar admin, listado/revocación de sesiones, estado ampliado); métodos de repositorio nuevos (`users.list`, listado de `authSessions`, conteos de juegos/partidas/turnos/guardados).
- **Cliente**: componente nuevo `AdminDialog` (siguiendo el patrón de `SettingsDialog`), botón en `App.tsx`, métodos en `api.ts` y claves i18n en los seis idiomas de la interfaz.
- **Seguridad**: todos los endpoints admin protegidos con `requireAdmin`; las salvaguardas evitan quedarse sin administradores. La revocación de la sesión propia deja fuera al administrador (debe volver a iniciar sesión).
- Sin dependencias nuevas; sin cambios de esquema más allá de los campos ya existentes (`users.isAdmin`, `games.saveVerb`).

# Spec Delta

## MODIFIED Requirements

### Requirement: Listado del catálogo

El sistema SHALL permitir a los usuarios autenticados listar los juegos disponibles con su id, título, si admiten guardado (`savesSupported`), el `gameLanguage` (código ISO 639-1, o `null` si el idioma no se conoce) y su estado de confirmación (`"confirmed"` o `"pending"`). El listado MUST NOT exponer rutas del sistema de ficheros.

#### Scenario: Listar juegos

- **WHEN** un usuario autenticado solicita el catálogo
- **THEN** recibe los juegos disponibles con su id, título, `savesSupported`, `gameLanguage` y estado de confirmación, sin ninguna ruta de fichero en la respuesta

#### Scenario: Juego con idioma conocido

- **WHEN** el catálogo incluye un juego cuyo idioma se conoce (p. ej. `es`, fijado manualmente o confirmado por detección)
- **THEN** el listado expone `gameLanguage: "es"` con su estado de confirmación del documento del juego

#### Scenario: Juego sin idioma determinado

- **WHEN** el catálogo incluye un juego que nunca se ha jugado
- **THEN** el listado expone `gameLanguage: null` y estado `pending`

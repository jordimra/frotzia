# Spec Delta

## MODIFIED Requirements

### Requirement: Detección automática de gameLanguage

El sistema SHALL detectar `gameLanguage` a partir de la salida cruda del juego (introducción y primeros turnos) cuando acumule texto suficiente según un umbral configurable. MUST guardar el resultado con `source: auto` y marcarlo `confirmed` solo si la confianza alcanza el umbral configurado (0,8 por defecto). Los umbrales efectivos son los del usuario cuyo turno produce la salida: valores por defecto del despliegue, sobrescritos en sus ajustes runtime.

#### Scenario: Detección con confianza alta

- **WHEN** en la primera partida de un juego la salida acumulada supera el umbral de texto y la detección devuelve `es` con confianza 0,95
- **THEN** el juego queda con `code: es`, `source: auto` y estado `confirmed`

#### Scenario: Detección con confianza baja

- **WHEN** la detección devuelve un idioma con confianza inferior al umbral
- **THEN** el juego guarda el idioma detectado como provisional con estado `pending`

#### Scenario: Texto insuficiente

- **WHEN** la salida acumulada no alcanza el umbral de texto
- **THEN** el sistema no modifica `gameLanguage` y sigue acumulando salida en turnos posteriores

#### Scenario: Texto mínimo elevado por el usuario

- **WHEN** un usuario sube el texto mínimo de detección y su salida acumulada supera el umbral predeterminado pero no el suyo
- **THEN** el sistema no evalúa la detección sobre esa salida y sigue acumulando texto

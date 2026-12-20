# Proposal

## Why

En el diálogo «Nueva partida» las opciones de configuración (idiomas, estilización y streaming) solo aparecen tras elegir un juego: irrumpen de repente en mitad del formulario y provocan un salto de layout; deben verse siempre. Además, las filas de los dos formularios de diálogo están desalineadas: los controles empiezan en posiciones X distintas porque las etiquetas miden distinto (y en ajustes los selectores, inputs y numéricos tienen anchos incongruentes).

## What Changes

- `NewGameDialog`: las opciones de configuración (idioma de escritura, idioma del juego, estilización y streaming) son visibles de forma permanente, sin depender de la elección de juego. Elegir un juego solo lo marca en la lista y muestra el aviso de no guardado cuando corresponde; confirmar sigue deshabilitado hasta elegir juego.
- Alineación de los dos diálogos con columna de etiqueta de ancho fijo: todos los controles (selects, inputs, numéricos y casillas) empiezan en la misma X. `w-48` en «Nueva partida» (etiquetas cortas) y `w-64` en «Ajustes» (etiquetas largas; las más largas ajustan en dos líneas).
- Tests: `NewGameDialog.test.tsx` adaptado (opciones visibles antes de elegir; «elegir revela opciones» pasa a «elegir marca la selección»).

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: se retira «Diálogo de configuración inicial al crear partida» y se inserta «Diálogo de nueva partida» (opciones siempre visibles y alineadas; elegir juego marca la selección en lugar de revelar las opciones). El retiro es necesario porque el validador de OpenSpec no permite eliminar escenarios dentro de un MODIFIED y el escenario «Elegir juego revela sus opciones» deja de ser cierto. La alineación del modal de ajustes es pulido visual sin cambio de requisito: ningún requisito spec describe su layout.

## Impact

- **Cliente**: `client/src/components/NewGameDialog.tsx`, `client/src/components/NewGameDialog.test.tsx` y `client/src/components/SettingsDialog.tsx`. Sin cambios en servidor, API ni dependencias.

# Proposal

## Why

Al borrar la partida que se está visualizando, la aplicación no vuelve al estado vacío («Elige una partida o crea una nueva.»): `App.deleteGame` borra la sesión y refresca el listado, pero nunca resetea la vista, de modo que `Conversation` sigue montada con un `sessionId` muerto y muestra el error de carga (404). El borrado confirmado queda incompleto para el caso de la partida abierta.

## What Changes

- `App.deleteGame`: tras un borrado correcto, si la partida eliminada es la que se está visualizando, la vista vuelve al estado vacío (listado) y se limpia el título de la cabecera.
- Tests en `App.test.tsx`: borrar la partida abierta devuelve al estado vacío; borrar otra partida conserva la conversación en curso.
- Delta de spec: la requirement «Borrado de conversaciones» de `chat-interface` añade el escenario de la partida abierta.

Sin cambios incompatibles (no breaking).

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: la requirement «Borrado de conversaciones» añade que borrar la conversación visualizada devuelve la interfaz al estado vacío.

## Impact

- `client/src/App.tsx` (función `deleteGame`) y `client/src/App.test.tsx`.
- Sin cambios en servidor, API ni dependencias.

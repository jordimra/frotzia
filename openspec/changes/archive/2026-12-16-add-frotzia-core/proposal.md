# Proposal

## Why

Los juegos de ficción interactiva (Z-machine) solo se pueden jugar en el idioma de su parser y con una interfaz de terminal. frotzia ofrece una interfaz de chat donde cada conversación es una partida sobre dfrotz y una capa LLM traduce la entrada y estiliza la salida al idioma del usuario sin alterar los hechos del juego.

## What Changes

- Backend Node.js/TypeScript que lanza un proceso dfrotz por partida (`spawn`, sin shell), con historias resueltas solo desde una ruta fija del servidor a partir de un `gameId` del catálogo.
- Autenticación OAuth (Google, GitHub) con sesión en cookie httpOnly; el `userId` sale siempre de la sesión.
- Persistencia en MongoDB: `users`, `games` (catálogo), `playSessions`, `turns`, `saves` (bytes Quetzal opacos en `Binary`), `glossary` por partida, `authSessions`.
- Save automático tras cada turno; validación IFhd (release, serial, checksum) antes de cualquier restore; reconstrucción de la partida tras reinicio del servidor desde el último save válido.
- Rollback tipo "editar mensaje": restaura el save del turno anterior, elimina turnos y saves posteriores de forma atómica (transacción) y reproduce la entrada editada.
- Meta-comandos del wrapper con prefijo (`/guardar`, `/deshacer`, `/reiniciar`), reconocidos antes del LLM y nunca traducidos; interceptación de los diálogos de fichero de dfrotz iniciados por el juego.
- Tres idiomas separados: `uiLanguage` (usuario), `gameLanguage` (juego, detectado automáticamente con confianza y fuente `auto`/`manual`) y `playerLanguage` (partida, `auto` por defecto).
- Traducción de entrada con salida estructurada `{ command, sourceLanguage, confidence, ambiguous }`; desambiguación al usuario si es ambigua o de baja confianza, sin enviar nada a dfrotz.
- Estilización cosmética de la salida a `uiLanguage` con glosario por partida y validador de hechos (función pura); si falla, se entrega la salida cruda.
- El primer usuario creado es administrador (allowlist opcional por proveedor + id externo para recuperación); endpoint de administración para corregir `gameLanguage` y `saveVerb`.
- Conservación indefinida de turnos y saves; solo se eliminan al borrar la conversación o al descartarse por rollback, deshacer o reinicio.
- Avisos explícitos al usuario ante cualquier contratiempo (save, restore, rollback, timeout, rehidratación) y señalización de la salida RAW cuando no se estiliza.
- Frontend de chat (lista de mensajes, input, edición de mensajes, borrado de conversaciones) con streaming opcional vía SSE.
- Proveedor LLM externo detrás de una interfaz `translate`/`styleTurn` intercambiable.

## Capabilities

### New Capabilities

- `user-auth`: login OAuth Google/GitHub, sesiones en cookie, identidad del usuario y preferencia `uiLanguage`, autorización de administración.
- `game-catalog`: catálogo de historias en ruta fija del servidor, detección y corrección de `gameLanguage` con estado de confirmación.
- `game-runtime`: ciclo de vida del proceso dfrotz por partida, ejecución de turnos, límites, timeout de inactividad y rehidratación.
- `save-persistence`: save por turno, validación IFhd, restore, rollback atómico y meta-comandos de guardado/deshacer/reinicio.
- `input-translation`: resolución de `playerLanguage`, traducción de comandos, desambiguación y saneamiento de entrada.
- `output-styling`: estilización a `uiLanguage`, glosario por partida, validación de hechos y fallback a salida cruda.
- `chat-interface`: API de partidas y turnos, streaming opcional y cliente web de chat con edición de mensajes.

### Modified Capabilities

- Ninguna (proyecto sin specs previas).

## Impact

- Código nuevo: servidor (`server/`: game, save, style, store, auth, web) y cliente (`client/`).
- Dependencias: dfrotz instalado en el servidor; MongoDB en replica set (transacciones); Fastify, Zod, driver oficial de MongoDB, arctic (OAuth); proveedor y modelo LLM externos por API, elegidos por configuración.
- Despliegue: imagen Docker única (servidor, dfrotz y cliente compilado) junto a MongoDB en `docker compose`.
- Coste: hasta dos llamadas LLM por turno; requiere caché, límites por usuario y presupuesto diario.
- Seguridad: sin rutas de fichero desde el cliente, saneamiento de comandos, PKCE/state OAuth, CSRF en peticiones mutables.

## Fuera de alcance

- Descompresión o interpretación de CMem; los saves se tratan como bytes opacos.
- Estilización que añada ambientación, hechos, objetos o acciones.
- Vinculación automática de cuentas entre proveedores por email.

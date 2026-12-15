# Tasks

## 1. Andamiaje del proyecto

- [x] 1.1 Crear el monorepo con `server/` y `client/` (workspaces npm, TypeScript estricto, ESLint, Prettier, Vitest) y verificar que `npm run build`, `npm run lint` y `npm test` terminan sin errores
- [x] 1.2 Añadir `docker-compose.yml` con MongoDB en replica set de un nodo y `Dockerfile` del servidor que compila dfrotz desde Frotz con versión fijada; verificar que `docker compose up` arranca y que `rs.status()` y `dfrotz -v` responden
- [x] 1.3 Añadir el script de descarga de la historia de prueba desde el IF Archive con verificación de hash y verificar que el fichero queda en `fixtures/stories/` con el hash esperado
- [x] 1.4 Implementar la carga de configuración validada con Zod (rutas, umbrales, límites, proveedor LLM, OAuth, allowlist) y verificar con tests que una configuración incompleta impide arrancar

## 2. Spike de dfrotz (E/S cruda)

- [x] 2.1 Implementar el wrapper de proceso con `spawn` sin shell, decodificación UTF-8 y detección de fin de turno por prompt o quiescencia; verificar con un test de integración que la introducción y `look` de la historia de prueba se leen completas y sin el prompt
- [x] 2.2 Exponer un endpoint de desarrollo (desactivado fuera de `NODE_ENV=development`) para crear un proceso y enviar líneas en crudo; verificar manualmente una partida corta con `curl`
- [x] 2.3 Verificar con tests de integración el comportamiento de `-R`, `-L`, el diálogo de fichero, la cancelación con nombre fuera de `-R` y la salida con caracteres acentuados en un juego en español; documentar resultados y fallbacks en `docs/dfrotz-notes.md`

## 3. Persistencia base

- [x] 3.1 Implementar la conexión a MongoDB, la comprobación de replica set al arrancar y la creación idempotente de índices de D4; verificar con un test que arrancar dos veces no falla y que los índices únicos existen
- [x] 3.2 Implementar repositorios de `users`, `games`, `playSessions`, `turns`, `saves`, `glossary`, `authSessions`, `oauthStates` y `llmUsage` con un helper de transacciones; verificar con tests de integración que un abort de transacción no deja escrituras parciales

## 4. Catálogo de juegos (game-catalog)

- [x] 4.1 Implementar la lectura de cabecera Z-machine (versión, release, serial, checksum) como función pura y verificar con tests sobre la historia de prueba y ficheros inválidos
- [x] 4.2 Implementar la carga del catálogo con resolución por `realpath` dentro del directorio de historias y exclusión de entradas inválidas o externas; verificar los escenarios de ruta con `..`, enlace simbólico y fichero ausente
- [x] 4.3 Implementar el estado de `gameLanguage` y la detección con tinyld (umbral de texto, confianza 0,8, reevaluación de `pending`, sin sobrescribir `manual`); verificar con tests unitarios todos los escenarios de detección de la spec
- [x] 4.4 Implementar `saveVerb` por defecto según idioma con posibilidad de corrección y verificar con tests la tabla de valores por defecto

## 5. Runtime de partidas (game-runtime)

- [x] 5.1 Implementar el `ProcessPool` con límites global y por usuario, timeout de inactividad y desalojo del inactivo más antiguo; verificar con tests usando un proceso falso los escenarios de límites y el 503
- [x] 5.2 Implementar el lock por partida y la guarda por `version`; verificar con un test que una segunda operación concurrente recibe 409 sin efectos
- [ ] 5.3 Implementar el timeout duro de turno, la detección de fin inesperado del proceso y el truncado de salida; verificar con tests de integración que la partida sigue recuperable
- [ ] 5.4 Implementar la detección y cancelación de diálogos de fichero iniciados por el juego; verificar con un test de integración que el verbo de guardar del juego no crea ficheros ni saves y devuelve el aviso de `/guardar`

## 6. Saves, rollback y meta-comandos (save-persistence)

- [x] 6.1 Implementar el parser Quetzal/IFhd puro y la validación contra la cabecera del catálogo; verificar con tests de save válido, de otra historia, de otro release y corrupto
- [ ] 6.2 Implementar el save por turno (verbo, nombre único en `-R`, lectura de bytes, borrado del fichero) y el restore con `-L` o su fallback; verificar con un test de integración que los bytes almacenados y restaurados son idénticos y que el estado del juego se recupera
- [ ] 6.3 Implementar el orquestador de turno hasta la transacción turno + save (D5), incluido el turno 0 al crear la partida y el fallo de save; verificar con tests de integración los escenarios de la spec
- [ ] 6.4 Implementar la rehidratación desde el último save válido con eliminación atómica de turnos posteriores inválidos y el estado no recuperable; verificar con tests que simulan reinicio del servidor y saves corruptos
- [ ] 6.5 Implementar el rollback por edición (D6) y verificar con tests de integración la edición correcta, el fallo de restore, el fallo de transacción y la edición del turno 0
- [ ] 6.6 Implementar el reconocimiento de meta-comandos y alias y `/guardar`, `/deshacer` y `/reiniciar` con confirmación; verificar con tests todos los escenarios de meta-comandos de la spec
- [ ] 6.7 Implementar el borrado atómico de partida (D14) y verificar con tests de integración el borrado correcto, el 404 posterior y que un fallo de transacción no elimina nada
- [ ] 6.8 Implementar los avisos estructurados `notices[]` (D13) en save, restore, rollback, reinicio, borrado, timeout y rehidratación; verificar con tests los escenarios de aviso de contratiempos

## 7. Autenticación (user-auth)

- [ ] 7.1 Implementar el login OAuth con arctic para Google y GitHub con `state` y PKCE en `oauthStates`; verificar con tests de integración (proveedor simulado) login correcto, `state` inválido o reutilizado y proveedor no soportado
- [ ] 7.2 Implementar el alta/actualización de usuario por (proveedor, id externo) sin vinculación por email e inicialización de `uiLanguage` desde `Accept-Language`; verificar los escenarios de identidad y de idioma inicial
- [ ] 7.3 Implementar sesiones con hash de token, cookie segura, caducidad, renovación y logout; verificar con tests las respuestas 401 y la invalidación tras logout
- [ ] 7.4 Implementar el hook de autenticación que deriva `userId` solo de la sesión, la protección CSRF y la allowlist de administración; verificar con tests el `userId` inyectado, el 404 a recursos ajenos, el 403 por CSRF y el 403 de no administrador
- [ ] 7.5 Implementar consulta y actualización de `uiLanguage` con validación contra la lista soportada; verificar el escenario de código inválido
- [ ] 7.6 Implementar la asignación atómica del primer administrador (documento `bootstrap` en `settings`) y la allowlist opcional; verificar con tests el arranque en vacío, los usuarios posteriores y dos primeros logins simultáneos

## 8. Traducción de entrada (input-translation)

- [x] 8.1 Definir la interfaz `LlmProvider` y los esquemas Zod de `TranslationResult` y `StyleResult`, con un proveedor falso para tests; verificar que el proveedor falso cumple los esquemas
- [x] 8.2 Implementar el adaptador compatible con OpenAI con salida estructurada, timeout y registro de uso; verificar con tests contra un servidor HTTP simulado respuestas válidas, inválidas y timeout
- [x] 8.3 Implementar el saneamiento de entrada y de comandos del LLM; verificar con tests multilínea, caracteres de control, vacío y longitud máxima
- [x] 8.4 Implementar la resolución de `playerLanguage`, el envío directo, el modo `auto` con entrada original, el `gameLanguage` desconocido o provisional y la desambiguación con alternativas; verificar con tests unitarios cada escenario de la spec
- [ ] 8.5 Implementar los límites por usuario y el presupuesto diario en `llmUsage`; verificar el 429 y el envío sin LLM con el límite agotado

## 9. Estilización de salida (output-styling)

- [x] 9.1 Implementar el validador de hechos puro con normalización, glosario, números y direcciones por idioma; verificar con tests unitarios todos los escenarios del validador, incluido el determinismo
- [ ] 9.2 Implementar el glosario por partida y `uiLanguage` con alta controlada y sin sobrescritura; verificar con tests término nuevo, inventado y existente
- [ ] 9.3 Integrar `styleTurn`, validación, fallback con motivo, actualización del turno y caché LRU en el orquestador; verificar con tests de integración el turno estilizado, la validación fallida, el proveedor no disponible y el acierto de caché
- [ ] 9.4 Implementar la desactivación de la estilización por partida y verificar que no se llama al proveedor

## 10. API HTTP y streaming (chat-interface)

- [ ] 10.1 Implementar las rutas de catálogo, partidas (crear, listar, obtener historial, borrar, ajustes de `playerLanguage` y estilización), turnos, edición, reinicio y administración de `gameLanguage`/`saveVerb`, con esquemas Zod; verificar con tests de integración códigos de estado y que ninguna respuesta incluye rutas de fichero
- [ ] 10.2 Implementar la respuesta SSE sobre POST con eventos `turn`, `token`, `final` y `error`, y la respuesta JSON sin streaming; verificar con tests de integración el streaming con validación correcta y con fallback
- [ ] 10.3 Documentar la API en `docs/api.md` y verificar que cada ruta documentada coincide con las registradas en Fastify mediante un test

## 11. Cliente web de chat (chat-interface)

- [ ] 11.1 Crear la aplicación Vite + React con login, listado de partidas y creación desde el catálogo; verificar con tests de componentes el listado ordenado y la nueva conversación
- [ ] 11.2 Implementar la vista de conversación con historial, marca de fallback, envío bloqueado durante operaciones y manejo de 409; verificar con tests de componentes
- [ ] 11.3 Implementar la lectura de SSE con sustitución del texto provisional por el final; verificar con tests de componentes ambos escenarios de streaming
- [ ] 11.4 Implementar la edición de mensajes con advertencia, la confirmación de `/reiniciar` y la selección de alternativas de desambiguación; verificar con tests de componentes
- [ ] 11.5 Implementar los ajustes de `uiLanguage`, `playerLanguage` y estilización con diccionarios de interfaz para los idiomas soportados y renderizado como texto plano; verificar con tests el cambio de idioma y el escenario de `<script>`
- [ ] 11.6 Implementar el borrado de conversaciones con confirmación y la visualización diferenciada de avisos, incluido el de salida RAW; verificar con tests de componentes los escenarios de borrado y avisos

## 12. Integración

- [ ] 12.1 Ejecutar un test E2E con Playwright (proveedores OAuth y LLM simulados, dfrotz real): login, nueva partida, varios turnos traducidos, edición de un turno, `/deshacer`, reinicio del servidor y continuación desde el último save; verificar que pasa en `docker compose`
- [ ] 12.2 Construir la imagen Docker de producción (servidor, dfrotz y cliente compilado, usuario sin privilegios) y `docker-compose.prod.yml` con volúmenes de datos e historias; verificar que una instalación limpia arranca y que el primer login crea al administrador
- [ ] 12.3 Redactar `README.md` con requisitos, configuración, arranque con Docker y ejecución de tests, y verificar siguiendo sus pasos desde un clon limpio
- [ ] 12.4 Ejecutar `openspec validate add-frotzia-core --strict` y verificar que no hay errores ni avisos

## Workflow follow-up

- Archivar el cambio cuando se cumplan los requisitos de revisión del proyecto.
- Verificar que las specs archivadas quedan en `openspec/specs/` con su `Purpose`.

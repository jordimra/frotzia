# Design

## Context

Proyecto nuevo, sin código ni specs previas (motivación en `proposal.md` - Why; requisitos en `specs/`). Restricciones que condicionan el diseño:

- dfrotz (modo dumb de Frotz ≥ 2.54) no expone API: solo stdin/stdout. Guardar y restaurar pasan por los verbos del juego y por el diálogo de nombre de fichero del intérprete.
- El estado vivo de cada partida está en un proceso local; la base de datos es la fuente de verdad para reconstruirlo.
- El usuario desarrolla en Windows 11; producción se asume Linux en contenedor.
- Hasta dos llamadas LLM por turno (traducción y estilización): coste y latencia son restricciones de primer orden.

## Goals / Non-Goals

**Goals:**

- Orquestación de turnos determinista y testeable, con el LLM aislado tras una interfaz.
- Consistencia entre proceso vivo y base de datos en turnos, rollback, reinicio y caídas.
- Validador de hechos como módulo puro, sin dependencias de E/S.

**Non-Goals:**

- Escalado horizontal: una sola instancia de servidor en esta fase (los procesos y los locks son locales).
- Soporte de intérpretes distintos de dfrotz o de formatos no Z-machine (Glulx, TADS).
- Internacionalización de la interfaz más allá de la lista configurada de `uiLanguage` soportados.

## Decisions

### D1. Stack y estructura

- **Backend**: Node.js 22 LTS + TypeScript estricto, **Fastify** (rendimiento, esquemas, hooks para auth/CSRF) con **Zod** para validar entradas y salidas del LLM. Alternativa descartada: Express (menos estructura para validación y plugins).
- **MongoDB**: driver oficial, sin Mongoose. El modelo es pequeño y las transacciones explícitas son más claras con el driver.
- **OAuth**: librería **arctic** (Google y GitHub con PKCE/state). Alternativa descartada: Passport (sesiones y estrategias más acopladas).
- **Frontend**: **Vite + React + TypeScript**, servido como estáticos por Fastify. Alternativa: TS vanilla; descartada por el coste de gestionar edición, streaming y estado de conversación a mano.
- **Tests**: Vitest (unitarios e integración), Playwright para un flujo E2E básico.

Estructura:

```
server/src/
  game/    catálogo, cabecera Z-machine, proceso dfrotz, orquestador de turnos, locks
  save/    parser Quetzal/IFhd, gestor de saves, rollback, meta-comandos
  lang/    detección de idioma, traducción de entrada, saneamiento
  style/   estilización, glosario, validador de hechos (puro), caché
  llm/     interfaz LlmProvider y adaptador(es)
  store/   conexión Mongo, repositorios, índices, transacciones
  auth/    OAuth, sesiones, CSRF, allowlist de administración
  web/     rutas HTTP, SSE, manejo de errores
  app.ts   composition root (inyección manual de dependencias)
client/src/  aplicación de chat
```

### D2. Gestión del proceso dfrotz

- `child_process.spawn(dfrotzPath, args, { shell: false })` con `args = ['-q', '-m', '-Z', '0', '-w', '<ancho>', '-R', <dirPartida>, ...(-L <save>), <rutaHistoria>]`. `-R` restringe el acceso a ficheros a un directorio temporal por partida; `-L` carga un save al arrancar.
- Salida decodificada como UTF-8 con un `StringDecoder` (sin `-p`, para conservar caracteres acentuados).
- **Fin de turno**: se acumula stdout hasta que el buffer termina en el prompt (`\n>` con espacios opcionales) o hasta un intervalo de quiescencia configurable (juegos con prompt propio). Timeout duro de turno independiente.
- **Diálogo de fichero**: el prompt de nombre de fichero lo emite el intérprete (no el juego) y es independiente del idioma del juego, por lo que se detecta con un patrón fijo. Durante un turno de usuario se cancela respondiendo con un nombre fuera del directorio `-R`, que dfrotz rechaza sin tocar disco.
- Un `ProcessPool` aplica límites global y por usuario, timeout de inactividad y desalojo del proceso inactivo más antiguo.

Alternativa descartada: implementar un intérprete Z-machine propio en JS para obtener el estado directamente; contradice el requisito de usar dfrotz y multiplica el riesgo.

### D3. Save y restore

- **Save**: el wrapper envía el verbo de guardar del juego, responde al diálogo con un nombre único `<sessionId>-<turno>.qzl` dentro del directorio `-R` (evita prompts de sobrescritura), lee los bytes, valida IFhd y borra el fichero. La salida textual del save se descarta y no forma parte del turno.
- El verbo de guardar depende del idioma del parser: campo `saveVerb` en `games`, con valor por defecto derivado de `gameLanguage` (`save`, `guardar`, `sauvegarder`, `speichern`...) y corregible por administración.
- **Restore**: se escriben los bytes en el directorio `-R` y se lanza un proceso nuevo con `-L`. Se descarta la salida hasta el primer prompt. Fallback si `-L` no se comporta como se espera (verificado en el spike): verbo de restaurar + nombre de fichero.
- **IFhd**: el parser Quetzal (puro) lee `FORM`/`IFZS` y el chunk `IFhd` (release 2 bytes, serial 6, checksum 2) y los compara con la cabecera de la historia (offsets `0x02`, `0x12`, `0x1C`) registrada en el catálogo. Los saves se almacenan como `Binary` sin transformar.

### D4. Modelo de datos (MongoDB en replica set)

Se requiere replica set (un nodo en desarrollo) para transacciones multi-documento.

| Colección      | Contenido                                                                                                                               | Índices                                     |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `users`        | provider, externalId, name, email, uiLanguage, isAdmin                                                                                  | único `{provider, externalId}`              |
| `settings`     | documento `_id: bootstrap` que registra la asignación del primer administrador                                                          | `_id`                                       |
| `games`        | id, storyPath (relativa), title, header {version, release, serial, checksum}, gameLanguage {code, confidence, source}, status, saveVerb | —                                           |
| `playSessions` | userId, gameId, playerLanguage, stylingEnabled, activeTurn, version, createdAt, lastActivityAt                                          | `{userId, lastActivityAt}`                  |
| `turns`        | playSessionId, number, input, command, inputLanguage, rawOutput, styledOutput, fallbackReason, saveId, usage, createdAt                 | único `{playSessionId, number}`             |
| `saves`        | playSessionId, turnNumber, data (Binary), createdAt                                                                                     | único `{playSessionId, turnNumber}`         |
| `glossary`     | playSessionId, uiLanguage, category, source, target, forms[]                                                                            | único `{playSessionId, uiLanguage, source}` |
| `authSessions` | tokenHash, userId, csrfToken, expiresAt                                                                                                 | único `tokenHash`, TTL `expiresAt`          |
| `oauthStates`  | state, codeVerifier, provider, expiresAt                                                                                                | TTL `expiresAt`                             |
| `llmUsage`     | userId, day, requests, tokens                                                                                                           | único `{userId, day}`                       |

Turnos y saves van en colecciones propias (no embebidos) para no acercarse al límite de 16 MB por documento y poder borrar rangos por índice.

### D5. Orquestación del turno y concurrencia

- Lock en memoria por `playSessionId` (un mutex no bloqueante: si está tomado, 409) más campo `version` en `playSessions` comprobado en cada transacción como guarda optimista.
- Pipeline: sanear → meta-comando → traducción → asegurar proceso (rehidratar) → enviar comando y leer salida → save + validación IFhd → **transacción** (insertar turno con salida cruda + save, actualizar `activeTurn`/`version`) → estilización + validación → actualizar `styledOutput` y glosario → detección de idioma en segundo plano.
- Persistir antes de estilizar hace que una caída durante la estilización no pierda el turno; el turno queda con salida cruda y el cliente recibe el fallback.

### D6. Rollback

Secuencia para editar el turno k (y para `/deshacer` con k = último):

1. Tomar el lock; cargar y validar el save k-1.
2. Lanzar un proceso nuevo con `-L` sin tocar el actual.
3. Transacción: borrar `turns.number ≥ k` y `saves.turnNumber > k-1`, actualizar `activeTurn = k-1` y `version`.
4. Sustituir el proceso viejo por el nuevo y terminarlo.
5. Ejecutar la entrada editada como turno normal.

Si falla 2 o 3, se termina el proceso nuevo y el viejo sigue intacto. `/reiniciar` es el mismo patrón sin `-L` y borrando todo. El glosario no se toca.

### D7. Idiomas

- **Detección de `gameLanguage`**: detector n-gram local (**tinyld**, devuelve ISO 639-1) sobre la salida cruda acumulada, gratuito y determinista. Alternativa: LLM; descartada por coste y no determinismo. Umbrales configurables: texto mínimo, confianza de confirmación 0,8.
- **Entrada**: `translate` solo se llama si `playerLanguage` es `auto` o distinto de `gameLanguage`. En `auto`, si `sourceLanguage == gameLanguage` se envía la entrada original. Umbral de confianza 0,7. La respuesta incluye `alternatives[]` para la desambiguación.
- Lista configurable de `uiLanguage` soportados, cada uno con diccionario de textos de interfaz.

### D8. Interfaz LLM

```ts
interface LlmProvider {
  translate(
    input: string,
    ctx: { gameLanguage: string; playerLanguage: string; recentOutput: string },
  ): Promise<TranslationResult>;
  styleTurn(
    raw: string,
    ctx: { uiLanguage: string; gameLanguage: string; glossary: GlossaryEntry[] },
    onToken?: (t: string) => void,
  ): Promise<StyleResult>;
}
// TranslationResult = { command, sourceLanguage, confidence, ambiguous, alternatives[] }
// StyleResult = { text, mappings: { source, target, category, forms[] }[] }
```

Primer adaptador: API compatible con OpenAI Chat Completions con salida estructurada por JSON Schema (base URL, modelo y clave por configuración), lo que cubre varios proveedores. Las respuestas se validan con Zod; un fallo de esquema es un fallo del proveedor. El prompt de estilización prohíbe explícitamente añadir contenido, pero la garantía real es el validador.

### D9. Validador de hechos (puro)

`validateStyled(raw, styled, glossary, lang) → { ok, violations[] }`:

- Normalización: minúsculas, sin diacríticos, límites de palabra.
- Glosario: para cada entrada cuyo `source` aparece en `raw`, alguna de `target`/`forms` debe aparecer en `styled`; y ninguna `target` de entrada cuyo `source` no aparezca en `raw` puede aparecer en `styled`.
- Números: multiconjunto de numerales en cifras idéntico; números en palabra 0-20 mediante tablas por idioma.
- Direcciones: tablas por idioma que mapean palabras y abreviaturas a conceptos (`N`, `NE`, `UP`...); el conjunto de conceptos debe coincidir.
- Los estados (abierto/cerrado, encendido/apagado) se tratan como entradas de glosario de categoría `state`.

### D10. Streaming y coste

- SSE sobre `POST` (respuesta `text/event-stream` leída con `fetch` + `ReadableStream`, ya que `EventSource` no admite POST). Eventos: `turn` (metadatos y salida cruda), `token` (provisional), `final` (salida validada o fallback), `error`.
- Caché LRU en memoria de estilizaciones con clave `hash(raw, uiLanguage, glossaryVersion, promptVersion)`: frecuente para respuestas repetidas del parser.
- Límite de peticiones por usuario (token bucket en memoria) y presupuesto diario en `llmUsage`. Uso registrado en `turns.usage`.

### D11. Seguridad

- Token de sesión de 32 bytes aleatorios; se guarda SHA-256. Cookie `httpOnly; Secure; SameSite=Lax; Path=/`.
- CSRF: comprobación de `Origin` + token double-submit (cookie legible + cabecera `X-CSRF-Token`).
- Administración: el primer usuario es administrador. El alta de usuario intenta, en la misma transacción, insertar el documento `bootstrap` en `settings`; solo una inserción puede tener éxito, y si falla por clave duplicada el usuario se crea sin `isAdmin`. Allowlist opcional `ADMIN_IDENTITIES=google:123,github:456` para recuperación (no por email, que en GitHub puede no estar verificado).
- Resolución de historias con `realpath` y comprobación de prefijo del directorio de historias.
- El cliente renderiza todo como texto (sin `dangerouslySetInnerHTML`).

### D12. Entorno de desarrollo

`docker-compose` con MongoDB en replica set de un nodo y una imagen del servidor que compila dfrotz desde el código fuente de Frotz (objetivo `dumb`, versión fijada). En Windows se usa Docker Desktop/WSL2; los tests de integración requieren `DFROTZ_PATH`. Historia de prueba: un juego de libre distribución descargado del IF Archive por un script con verificación de hash.

Producción: una única imagen Docker (servidor, dfrotz compilado y cliente estático) más MongoDB en `docker compose`, con volúmenes para los datos y el directorio de historias. El contenedor ejecuta con usuario sin privilegios y el directorio temporal de saves es interno al contenedor.

### D13. Avisos al usuario

Toda respuesta de turno, rollback, reinicio, borrado o rehidratación incluye `notices[]` con `{ code, severity, activeTurn }`; el cliente traduce `code` con los diccionarios de interfaz. La salida RAW por fallback genera el aviso `raw_output`. Los avisos también se emiten como evento SSE `notice`.

### D14. Borrado de partida

Con el lock tomado: transacción que borra `playSessions`, `turns`, `saves` y `glossary` de la partida; tras el commit se termina el proceso y se limpia su directorio temporal. Si la transacción falla, no se toca el proceso y se devuelve un aviso. Los saves no se eliminan por ningún otro motivo que los descritos en la spec.

## Risks / Trade-offs

- [Detección del prompt frágil en juegos con prompt propio o salida retardada] → quiescencia configurable + timeout duro; se valida en el spike con varios juegos.
- [`saveVerb` incorrecto para un juego] → valor por defecto por idioma, corrección por administración y error explícito si no aparece el diálogo de fichero tras el verbo.
- [`-L` o `-R` con comportamiento distinto al esperado en la versión de dfrotz] → spike en el primer grupo de tareas; fallback de restore por verbo; versión de Frotz fijada.
- [Cancelación del diálogo de fichero dependiente del rechazo de `-R`] → test de integración específico; si falla, se cancela con un nombre inválido y se verifica que no aparecen ficheros nuevos.
- [Verbos nativos de reiniciar/salir del juego desincronizan el estado] → la salida se detecta por fin de proceso y se recupera desde el último save; el reinicio nativo queda reflejado en el siguiente save como estado normal del juego.
- [Falsos positivos del validador por flexión o sinónimos] → `forms[]` en el glosario y normalización; las métricas de fallback por motivo permiten ajustar. Coste: el usuario verá salida cruda en el idioma del juego.
- [Falsos negativos: el validador no detecta hechos añadidos fuera del glosario] → limitación asumida; el prompt lo prohíbe y el glosario crece con cada turno.
- [Crecimiento de `saves`: un save por turno] → saves Quetzal comprimidos de pocos KB; se conservan indefinidamente y solo se eliminan al borrar la partida o al descartarse por rollback/reinicio. Se registra el tamaño de la colección para vigilar su crecimiento.
- [Latencia y coste de dos llamadas LLM por turno] → traducción omitida si coinciden idiomas, caché, streaming y límites.
- [Una sola instancia] → un despliegue multi-instancia necesitaría enrutado por partida y locks distribuidos; fuera de alcance.

## Migration Plan

Proyecto nuevo, sin migración de datos. Despliegue: crear índices al arrancar (idempotente), comprobar que MongoDB es replica set y que `DFROTZ_PATH` existe y responde; si alguna comprobación falla, el servidor no arranca. Rollback de despliegue: volver a la imagen anterior; el esquema solo añade colecciones.

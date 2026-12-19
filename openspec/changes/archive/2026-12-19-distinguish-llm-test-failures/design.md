# Design

## Context

Ver proposal.md — Why. Estado actual de `POST /me/settings/llm/test`
(`server/src/web/settings-routes.ts`):

- Cuando `resolveLlm` devuelve `null` (configuración incompleta) responde
  `{ ok: false, reason: "invalid_response" }` **sin realizar llamada alguna**.
- En el `catch`: `ProviderError.code === "network"` → `unreachable`, `"timeout"` → `timeout`, y
  todo lo demás (incluido `"http_error"`) → `invalid_response`.
- `ProviderError` (`server/src/llm/openai-compatible.ts`, compartido con `ollama-provider.ts`)
  sólo tiene `code` y `message`; el status HTTP vive únicamente dentro del texto del mensaje.
- El cliente (`client/src/api.ts`) modela el resultado como
  `{ ok: true } | { ok: false; reason: LlmTestReason }`, con
  `LlmTestReason = "unreachable" | "timeout" | "invalid_response"`.

## Goals / Non-Goals

**Goals:**

- Diferenciar en la prueba de conexión: configuración incompleta (sin llamada), error HTTP del
  proveedor (con su `status`) y respuesta verdaderamente inválida.
- Mostrar en el diálogo un mensaje específico por motivo.
- Conservar la protección de la clave de API y de el contenido completo de la respuesta.

**Non-Goals:**

- No cambiar el comportamiento de `translate`/`styleTurn` fuera de la prueba (el fallback a RAW
  con su aviso se mantiene igual).
- No cambiar la semántica de la sonda Ollama (`/api/tags`), salvo la comprobación compartida de
  "configuración incompleta".
- Sin cambios de datos persistidos ni migraciones.

## Decisions

### D1 — Taxonomía de motivos y mapeo en el servidor

Cinco motivos. Mapeo en el endpoint de prueba:

- `resolveLlm(...) === null` → `{ ok: false, reason: "not_configured" }` (sin llamada).
- `ProviderError.code === "network"` → `unreachable` (sin cambio).
- `ProviderError.code === "timeout"` → `timeout` (sin cambio).
- `ProviderError.code === "http_error"` → `{ ok: false, reason: "http_error", status }`.
- Resto de `ProviderError` (`invalid_response`, etc.) → `invalid_response` (ahora restringido a
  2xx con contenido no estructurado válido).
- `LlmLimitError` → 429 (sin cambio).

Alternativa considerada: añadir sólo `not_configured` y dejar `http_error` fundido en
`invalid_response`. Se descarta porque un 404 (modelo no encontrado) o un 401 (clave inválida) no
son "respuesta inválida" y seguirían engañando al usuario.

### D2 — Llevar `status` en un `ProviderError` compartido

Añadir a `ProviderError` un campo opcional `status: number` y pasarlo en los dos lanzamientos de
`http_error` (`openai-compatible.ts` y `ollama-provider.ts`, ambos con `res.status` a mano). El
endpoint de prueba lee `err.status`. Alternativas: parsear el status desde el mensaje (frágil) o
renunciar a `status` (pierde el detalle 404 vs 401 vs 5xx, que es justo lo accionable). El campo
es aditivo: no altera el comportamiento de los códigos existentes.

### D3 — Tipo del resultado en el cliente

`LlmTestOutcome` como unión discriminada:

```ts
type LlmTestOutcome =
  | { ok: true }
  | { ok: false; reason: "not_configured" | "unreachable" | "timeout" | "invalid_response" }
  | { ok: false; reason: "http_error"; status: number };
```

`status` sólo es obligatorio para `http_error`. Alternativa: `status?` opcional en todos los
fallos —da un tipado más laxo y, con `exactOptionalPropertyTypes`, obliga a construir el objeto de
forma condicional.

### D4 — Mensajes por motivo

Añadir entradas en `client/src/i18n.ts` y su uso en `SettingsDialog.tsx` para `not_configured`
("configuración incompleta; no se intentó la conexión") y `http_error` ("el proveedor respondió
con un error HTTP <status>"). Los mensajes de `unreachable`/`timeout`/`invalid_response` se
mantienen; `invalid_response` pasa a corresponderse sólo con 2xx de contenido inválido.

## Risks / Trade-offs

- [Tocar `ProviderError`, clase compartida por ambos proveedores] → campo opcional aditivo;
  `code` y `message` no cambian, ningún llamador existente se ve afectado.
- [`http_error` sin `status` si algún proveedor no lo fijara] → `http_error` sólo se lanza con
  `res.status`; el endpoint aplica un fallback defensivo (`err.status ?? 0`) para respetar el tipo.
- [Cliente y servidor desplegados por separado podrían no cuadrar] → despliegue atómico único
  (`npm run deploy`); no hay versiones intermedias en producción.

## Migration Plan

Desplegar servidor y cliente juntos (un solo `npm run deploy`). Sin migración de datos. Rollback:
revertir el despliegue; el contrato previo vuelve a regir en la imagen anterior.

## Open Questions

- Si conviene reflejar `status` también en los errores fuera de la prueba (turnos reales). Queda
  fuera del alcance de este cambio; puede valorarse aparte.

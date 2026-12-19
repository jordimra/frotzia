# Design

## Context

Ver proposal.md — Why. Estado actual:

- `resolveLlm` (`server/src/settings/resolve.ts`) devuelve `null` cuando
  `provider === "openai"` y la clave efectiva es `undefined` (~línea 94). `effectiveApiKey` ya
  devuelve `undefined` cuando el usuario sobrescribe la conexión (provider/URL) sin tener clave
  propia (D5), de modo que la clave del despliegue no viaja a endpoints del usuario.
- `createProviderFor` (`server/src/llm/create-provider.ts`) lanza
  `"LLM_API_KEY es obligatoria con LLM_PROVIDER=openai"` si `llm.apiKey === undefined`
  (líneas 28-30); la rama `ollama` ya pasa la clave de forma condicional (línea 25).
- `createOpenAiCompatibleProvider` (`openai-compatible.ts`) declara `apiKey: string`
  (obligatoria, línea 23) y siempre envía `authorization: Bearer ${opts.apiKey}` (línea 92).
- La ruta de guardado (`settings-routes.ts:146-159`) rechaza con 400 cuando
  `resolveLlm(...) === null` y quedan overrides LLM.
- `LlmConfig.apiKey` ya es opcional (`config.ts:172`).

## Goals / Non-Goals

**Goals:**

- Que `openai` sin clave sea una configuración efectiva válida en runtime (guardado aceptado,
  LLM activo).
- Que el proveedor omita la cabecera `Authorization` cuando no hay clave.
- Conservar D5: la clave del despliegue nunca se aplica a endpoints elegidos por el usuario.

**Non-Goals:**

- No cambiar la validación de arranque (`config.ts` / `runtime-config`): `openai` seguirá
  exigiendo `LLM_API_KEY` en el despliegue como red de seguridad.
- No cambiar el proveedor `ollama` (ya funciona sin clave).
- Sin cambios en el cliente (el diálogo ya guarda sin clave: solo la envía si el campo no está
  vacío).

## Decisions

### D1 — Relajar `resolveLlm` sin tocar `effectiveApiKey`

Eliminar en `resolveLlm` la guarda `provider === "openai" && apiKey === undefined → null`,
conservando el requisito de `baseUrl` y `model`. `effectiveApiKey` no cambia: sigue devolviendo la
clave del despliegue solo cuando no hay override de conexión (D5), de modo que si el usuario
sobrescribe y no tiene clave → `apiKey: undefined` → `openai` válido sin clave. Alternativa
considerada: relajar también `effectiveApiKey`; se descarta porque dejaría viajar la clave del
despliegue a un endpoint elegido por el usuario.

### D2 — `apiKey` opcional en el proveedor OpenAI-compatible

Cambiar `OpenAiCompatibleOptions.apiKey` a `apiKey?: string` y construir las cabeceras de forma
condicional: incluir `authorization: Bearer ${apiKey}` sólo cuando `apiKey !== undefined`.
`createProviderFor` deja de lanzar y pasa la clave con la misma forma condicional que la rama
`ollama` (`...(llm.apiKey !== undefined ? { apiKey: llm.apiKey } : {})`). Alternativa: enviar un
`Bearer ` vacío; se descarta porque es ambiguo y algunos relays lo rechazarían.

### D3 — Ajuste del mensaje de guardado

La validación 400 de `settings-routes.ts` sigue disparándose con `resolveLlm === null`, pero ahora
sólo cuando faltan datos de conexión (URL/modelo); se actualiza el mensaje para que no cite la
clave como obligatoria para `openai`.

## Risks / Trade-offs

- [Un endpoint `openai` que sí exige clave ahora daría 401 por petición en vez de bloquear el
  guardado] → Esperado y diagnosticable: con `distinguish-llm-test-failures` el 401 se muestra
  como `http_error` con `status`, y la prueba de conexión lo revela antes de guardar.
- [`resolveLlm` se usa en la resolución de turnos y en la prueba] → El cambio sólo afecta a
  usuarios con override `openai` explícito sin clave; los usuarios sin override siguen con los
  defaults del despliegue (inalterados).
- [`exactOptionalPropertyTypes` con `apiKey?: string`] → Construcción condicional en
  `create-provider.ts` y armado de cabeceras, evitando asignar `undefined` a la propiedad
  opcional.

## Migration Plan

Desplegar servidor y cliente juntos (un solo `npm run deploy`). Sin migración de datos: las
configuraciones ya guardadas no se ven afectadas. Rollback: revertir el despliegue.

## Open Questions

- Ninguna. Relajar también la validación de arranque para un default de despliegue `openai` sin
  clave es un Non-Goal explícito y, si se quisiera, sería un cambio aparte.

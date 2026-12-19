# Proposal

## Why

La regla D5 (`user-runtime-settings`) exige clave de API al proveedor efectivo `openai`: si el
usuario sobrescribe el proveedor o la URL y no tiene clave propia, el guardado se rechaza con 400
y la prueba de conexión no llega a conectar. Eso bloquea un escenario legítimo: señalar frotzia a
un **relay OpenAI-compatible local que no requiere autenticación** (p. ej. llama.cpp, LM Studio).
En el diagnóstico real, dicho relay aceptó cualquier clave, pero frotzia obliga a escribir una
clave de relleno para poder usarlo.

## What Changes

- El proveedor `openai` podrá usarse **sin clave de API** en los ajustes runtime del usuario: una
  configuración efectiva `openai` + `baseUrl` + `model` sin clave se considerará completa y
  válida (dejará de resolver a `null`).
- Cuando la configuración efectiva no tenga clave, el proveedor OpenAI-compatible **omitirá la
  cabecera `Authorization`** (en lugar de lanzar o enviar `Bearer` vacío).
- Se mantiene la regla D5 sobre la clave del despliegue: la clave del despliegue seguirá
  aplicándose **solo** si el usuario no ha sobrescrito ni el proveedor ni la URL (para no mandar
  un secreto del despliegue a un endpoint elegido por el usuario). Lo que cambia es que, sin
  clave, ya no se rechaza: se admite la llamada sin credenciales.
- El mensaje de error del guardado dejará de citar la clave como dato obligatorio para `openai`;
  solo seguirán siendo bloqueantes los datos de conexión (URL y modelo).
- El cliente no requiere cambios: el diálogo ya permite guardar sin clave (solo la envía si el
  campo no está vacío).

**Non-Goal:** la validación de arranque del despliegue (`runtime-config`) no cambia —`openai`
seguirá exigiendo `LLM_API_KEY` al arrancar como red de seguridad. Quien quiera un default de
despliegue sin clave puede fijar un valor de marcador o evaluar en un cambio futuro relajar
`config.ts`.

> Sinergia con `distinguish-llm-test-failures`: si el endpoint sí exigiera clave, las llamadas
> fallarían con 401 y ese cambio lo mostraría como `http_error` (con `status`) en vez del
> confuso `invalid_response` actual.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `user-runtime-settings`: el requisito "Clave por defecto en overrides de conexión" cambia —
  `openai` sin clave pasa a ser una configuración efectiva válida (guardado aceptado, LLM activo
  sin credenciales), conservando la prohibición de aplicar la clave del despliegue a endpoints
  elegidos por el usuario.

## Impact

- `server/src/settings/resolve.ts`: `resolveLlm` deja de devolver `null` para `openai` sin clave
  (sigue exigiendo `baseUrl` y `model`); `effectiveApiKey` no cambia (D5).
- `server/src/llm/create-provider.ts`: deja de lanzar para `openai` sin clave y construye el
  proveedor con clave opcional (misma forma condicional que ya usa la rama `ollama`).
- `server/src/llm/openai-compatible.ts`: `apiKey` pasa a opcional y se omite la cabecera
  `Authorization` cuando no hay clave.
- `server/src/web/settings-routes.ts`: el mensaje de error del guardado ya no menciona la clave
  como obligatoria para `openai`.
- Tests: `resolve`, `settings-routes`, `openai-compatible` y `create-provider` (servidor).

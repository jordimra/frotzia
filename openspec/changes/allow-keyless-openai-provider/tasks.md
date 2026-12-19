# Tasks

## 1. Configuración `openai` válida sin clave (servidor)

- [ ] 1.1 Relajar `resolveLlm` en `server/src/settings/resolve.ts`: dejar de devolver `null` para `openai` sin clave (conservar el requisito de `baseUrl` y `model`); `effectiveApiKey` no cambia (D5). Verificar en `server/test/settings-resolve.test.ts`: `openai`+`baseUrl`+`model` sin clave → configuración no nula sin `apiKey`; `openai` sin `baseUrl` o sin `model` → `null`.

## 2. Proveedor sin credenciales (servidor)

- [ ] 2.1 Hacer opcional `apiKey` en `server/src/llm/openai-compatible.ts` (`apiKey?: string`) y armar las cabeceras de forma condicional (incluir `authorization: Bearer <clave>` sólo si hay clave). Verificar en `server/test/openai-compatible.test.ts`: una petición sin clave no envía cabecera `Authorization` y con clave sí la envía.
- [ ] 2.2 Dejar de lanzar en `server/src/llm/create-provider.ts` para `openai` sin clave y pasar la clave con la forma condicional de la rama `ollama` (`...(llm.apiKey !== undefined ? { apiKey: llm.apiKey } : {})`). Verificar en `server/test/create-provider.test.ts`: `createProviderFor` con `openai` sin clave devuelve un proveedor (no lanza).

## 3. Guardado y mensajes (servidor)

- [ ] 3.1 Actualizar el mensaje 400 de `server/src/web/settings-routes.ts` para que no cite la clave como obligatoria para `openai` (sólo bloquea URL/modelo ausentes) y ajustar los casos que asiertan "LLM inactivo" para un `openai` sin clave en `server/test/settings-routes.integration.test.ts` y `server/test/runtime-settings.integration.test.ts`: guardar `openai`+`baseUrl`+`model` sin clave se acepta (no 400); sin `baseUrl`/`model` sigue en 400.

## 4. Verificación de integración

- [ ] 4.1 Ejecutar `npm test`, `npm run lint`, `npm run format:check`, `npm run build` y `openspec validate allow-keyless-openai-provider --strict`; los cinco en verde y `--strict` sin warnings.

## Workflow follow-up

- Desplegar con `npm run deploy` y comprobar `curl http://servidor:1111/health`.
- Probar manualmente: override `openai` a un relay local sin clave (sin escribir clave) → guardado aceptado y prueba de conexión OK (o `http_error` si el relay exigiera clave).
- Archivar el cambio cuando se satisfagan los requisitos de revisión del proyecto.

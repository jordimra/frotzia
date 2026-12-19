# Tasks

## 1. Módulo compartido del prompt

- [x] 1.1 Crear `server/src/llm/style-prompt.ts` con `styleSystemPrompt({ uiLanguage, gameLanguage })` (tabla de nombres de idioma con fallback al código tal cual, y variantes mismo idioma / idiomas distintos según D2 y D3) y `styleUserPrompt(raw, glossary)` (D4); verificar con el nuevo test `server/test/style-prompt.test.ts` (nombres por código, código desconocido, variantes, regla de glosario vacío y con términos).

## 2. Uso en los proveedores

- [x] 2.1 Sustituir en `server/src/llm/ollama-provider.ts` la construcción inline del system y user prompt de `styleTurn` por las llamadas al builder compartido; verificar con `server/test/ollama-provider.test.ts` pasando y una aserción de que el mensaje de sistema enviado contiene las instrucciones clave (reescritura completa, nombre del idioma, mappings acotados).
- [x] 2.2 Sustituir en `server/src/llm/openai-compatible.ts` la construcción inline equivalente por el builder compartido; verificar con `server/test/openai-compatible.test.ts` pasando y la misma aserción de contenido del prompt.

## 3. Verificación global

- [x] 3.1 Ejecutar `npm test --workspace server`, `npm run lint` y `npm run format:check` (solo deben fallar los 5 ficheros preexistentes ya avisados, ninguno tocado por este change) y `openspec validate fix-styling-prompt-completeness --strict`.

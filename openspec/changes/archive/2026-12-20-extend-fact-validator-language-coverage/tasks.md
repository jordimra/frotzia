# Tasks

## 1. Servidor: tablas ampliadas y comparación simétrica

- [x] 1.1 Ampliar `NUMBER_WORDS` y `DIRECTIONS` de `server/src/style/fact-validator.ts` con los seis idiomas de la interfaz (`en`, `es`, `de`, `fr`, `it`, `pt`), manteniendo las formas flexionadas habituales de direcciones del estilo ya usado para `es`. Verificación: tests unitarios en `server/test/fact-validator.test.ts` — números en letra y direcciones detectados en `de`, `fr`, `it`, `pt`.
- [x] 1.2 Aplicar la regla simétrica en `validateStyled`: números en letra solo se comparan cuando `rawLang` y `styledLang` tienen ambos tabla (si no, solo dígitos); direcciones solo se comprueban con tabla en ambos idiomas (si no, se omiten). Verificación: tests unitarios — juego `nl` → estilizada `es` con número en letra y dirección no fallan; par `en`↔`es` existente se comporta igual.

## 2. Verificación

- [x] 2.1 `npm run lint` y `npm run format:check` pasan sin cambios pendientes.
- [x] 2.2 Suite completa de servidor y cliente (`npm test`) pasa.
- [x] 2.3 `openspec validate extend-fact-validator-language-coverage --strict` pasa sin warnings.

## Workflow follow-up

- Sincronizar el delta spec con la spec principal y archivar el cambio cuando la implementación esté verificada (`openspec-sync-specs` / `openspec-archive-change`).
- Commit, push y despliegue con `node scripts/deploy.mjs` siguiendo el flujo acordado; verificar `curl.exe http://servidor:1111/health` tras el despliegue.

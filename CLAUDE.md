# CLAUDE.md

Guía de trabajo para Claude Code en el repositorio **frotzia**.

## Resumen del proyecto

`frotzia` es una interfaz web de chat para jugar ficción interactiva (Z-machine) sobre `dfrotz`, con persistencia en MongoDB (replica set), saves automáticos Quetzal/IFhd, rollback por edición de mensajes y una capa LLM para traducir comandos de entrada y estilizar salidas sin alterar los hechos del juego.

## Flujo de trabajo con OpenSpec

- El cambio activo está en `openspec/changes/add-frotzia-core/` (`proposal.md`, `design.md`, `tasks.md` y `specs/*/spec.md`).
- Antes de implementar una tarea de `tasks.md`, consulta `design.md` y la spec correspondiente en `openspec/changes/add-frotzia-core/specs/`.
- Al completar una tarea y verificar sus tests, márcala como `[x]` en `openspec/changes/add-frotzia-core/tasks.md`.
- Redacta documentación, mensajes de diseño y artefactos OpenSpec en **español** (los identificadores de código y tests pueden ir en inglés siguiendo el estilo existente).
- Valida el estado de OpenSpec con:
  ```bash
  openspec validate add-frotzia-core --strict
  ```

## Comandos principales

```bash
npm run build         # Compila server/ y client/
npm run lint          # Ejecuta ESLint en todo el repo
npm run format:check  # Comprueba formato con Prettier
npm run format        # Formatea con Prettier
npm test              # Ejecuta tests de todos los workspaces (Vitest en server/)
npm run fixtures      # Descarga la historia de prueba en fixtures/stories/
```

## Convenciones técnicas y arquitectura

- **Monorepo ESM**: workspaces `server/` (`@frotzia/server`) y `client/` (`@frotzia/client`), Node.js `>= 22`, `"type": "module"`.
- **TypeScript estricto** (`server/tsconfig.json`): `NodeNext`, `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`. En `server/src/`, usa extensiones `.js` en los imports relativos.
- **Dependencias principales del servidor**: Fastify 5, Zod 4, `tinyld`, Vitest 3.
- **Reglas de seguridad y dominio**:
  - Ejecutar `dfrotz` siempre con `spawn` sin shell.
  - Resolver historias únicamente desde `STORIES_DIR` mediante `realpath`; nunca aceptar ni devolver rutas de fichero en la API.
  - Derivar `userId` exclusivamente de la sesión autenticada, nunca de parámetros del cliente.
  - Tratar los saves Quetzal como bytes opacos, validando siempre la cabecera IFhd contra la historia del catálogo antes de restaurar.
  - Mantener la validación de hechos de salida como función pura y determinista; si falla o el LLM no está disponible, devolver salida cruda (`RAW`) con aviso explícito.

## Estructura del repositorio

```text
server/src/
  config.ts       # Carga y validación de configuración con Zod
  game/           # Catálogo, cabecera Z-machine, idioma, saveVerb, dfrotz y ProcessPool
  lang/           # Saneamiento de entrada y resolución de idioma/traducción
  llm/            # Interfaz LlmProvider, adaptador OpenAI-compatible y proveedor falso
  save/           # Parser/validador Quetzal/IFhd
  style/          # Validador de hechos
  web/            # Aplicación Fastify
server/test/      # Tests unitarios e integración (Vitest)
client/           # Frontend web
openspec/         # Specs y cambios OpenSpec
scripts/          # Scripts de utilidades (p. ej. fetch-fixtures.mjs)
```

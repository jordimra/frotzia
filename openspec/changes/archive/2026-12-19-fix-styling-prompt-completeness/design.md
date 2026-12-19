# Design

## Context

La estilización vive en dos proveedores con el prompt de sistema duplicado: `server/src/llm/ollama-provider.ts` (API nativa `/api/chat`, `format` con JSON Schema) y `server/src/llm/openai-compatible.ts`. El prompt actual identifica el idioma solo por código (`en el idioma ${ctx.uiLanguage}`), no exige completitud de la reescritura y no acota `mappings`.

Evidencia de la reproducción contra el servidor desplegado (Ollama `gemma4:e2b` en CPU, `temperature: 0`, intro real de Advent):

| Prompt                | `text`              | `mappings`                   | Validador                                         | Tiempo |
| --------------------- | ------------------- | ---------------------------- | ------------------------------------------------- | ------ |
| Actual                | 1 línea (resumen)   | 12 entradas (glosario vacío) | ❌ `number_mismatch` + `direction_mismatch` → RAW | 60.8 s |
| Mejorado (verificado) | Traducción completa | 0                            | ✅ `ok: true`                                     | 36.9 s |

Restricciones: no cambian los contratos de API, el validador de hechos (`server/src/style/fact-validator.ts`), el fallback RAW (`server/src/style/styler.ts`), el schema de respuesta (`STYLE_SCHEMA`) ni el cliente.

## Goals / Non-Goals

**Goals:**

- Fuente única del prompt de estilización, usada por ambos proveedores (sin divergencia).
- Prompt con las tres instrucciones explícitas verificadas con el modelo real.
- Tests unitarios que fijen el contenido del prompt (builder y ambos proveedores).

**Non-Goals:**

- No se toca el prompt de traducción (`translate`), el validador de hechos ni el admission de mappings.
- No se cambia el modelo ni la configuración de Ollama.
- No se cambia el protocolo de streaming ni el schema de estilización.

## Decisions

### D1: Módulo compartido del prompt

Nuevo `server/src/llm/style-prompt.ts` con `styleSystemPrompt(ctx: { uiLanguage: string; gameLanguage: string }): string` y `styleUserPrompt(raw: string, glossary: readonly GlossaryMapping[]): string`. Ambos proveedores dejan de construir su propio texto y llaman al builder.

Alternativa descartada: editar el texto duplicado en cada proveedor — mantiene el riesgo de divergencia que ya motivó el bug.

### D2: Nombres de idioma en vez de códigos

Tabla código→nombre: `en→inglés`, `es→español`, `de→alemán`, `fr→francés`, `it→italiano`, `pt→portugués`. Código fuera de la tabla: se usa el código tal cual (lo exige la spec). Los nombres van en español porque el prompt está en español.

Evidencia: con «en el idioma es» el modelo a veces no traduce (se queda en el idioma de origen); con «español» explícito traduce de forma fiable (reproducción verificada).

Alternativa descartada: nombres en inglés («Spanish») — mezclar idiomas en la instrucción reduce la fiabilidad del modelo pequeño.

### D3: Redacción del prompt de sistema

Base: la redacción verificada en la reproducción, generalizada con dos variantes según `gameLanguage === uiLanguage`:

- Idiomas distintos (caso verificado): «Reescribe COMPLETA la salida del juego traduciéndola al ${nombre} (código de idioma: ${code}) con estilo cosmético. El campo text debe contener la salida reescrita entera en ${nombre}: todas las frases, números y direcciones, sin resumir, omitir ni acortar. Prohibido añadir o quitar hechos, objetos, personajes, lugares, estados, números o direcciones. Conserva los números y las direcciones exactos. Devuelve mappings solo con los términos del glosario usados; si el glosario está vacío, devuelve mappings como lista vacía.»
- Mismo idioma: se omite «traduciéndola al …» y se usa «Reescribe COMPLETA la salida del juego en ${nombre} con estilo cosmético…», conservando el resto (el resto de la spec «Estilización cosmética a uiLanguage» exige cambios solo cosméticos cuando coincide el idioma).
- Nombre desconocido: la frase usa «en el idioma ${code}» sin mención redundante del nombre.

### D4: Mensaje de usuario sin cambios

`Salida cruda:\n${raw}\nGlosario:\n${glossary}` se mantiene igual: ya es claro y el builder lo centraliza para que ambos proveedores lo compartan.

### D5: Estrategia de tests

- Nuevo `server/test/style-prompt.test.ts`: nombres por código, fallback de código desconocido, variante mismo idioma vs idiomas distintos, regla de glosario vacío/no vacío.
- `server/test/ollama-provider.test.ts` y `server/test/openai-compatible.test.ts`: aserción de que el mensaje de sistema enviado contiene las instrucciones clave (capturando el body del fetch, como hacen los tests actuales de cada proveedor).

## Risks / Trade-offs

- [El modelo puede seguir desviándose con otras salidas] → el validador de hechos es la red de seguridad: toda salida alterada se entrega como RAW; el prompt solo eleva la tasa de éxito.
- [«traduciéndola» puede animar a paráfrasis excesivas] → «Conserva los números y las direcciones exactos» y la validación la acotan.
- [La variante mismo idioma no está probada contra el modelo real] → la diferencia se limita a la primera frase; los tests la fijan y el validador cubre el resultado.
- [Duplicación residual si alguien edita un proveedor] → tests por proveedor que exigen las instrucciones clave.

## Migration Plan

Despliegue estándar: merge → rebuild de la imagen → force-recreate del contenedor. Rollback: revert del commit y rebuild; no hay cambios de estado, datos ni configuración.

## Open Questions

(Ninguna)

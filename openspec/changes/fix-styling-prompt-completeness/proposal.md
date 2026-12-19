# Proposal

## Why

La estilización falla de forma sistemática en el servidor desplegado. La reproducción de una llamada real de estilización (intro de Advent, Ollama `gemma4:e2b` en CPU, mismo prompt, schema y `temperature: 0`) muestra que el modelo devuelve un `text` degenerado (resumido a la primera línea), vuelca todo el trabajo en `mappings` (12 entradas para un glosario vacío) y el validador de hechos la rechaza correctamente: cada turno consume ~60 s de LLM y termina en RAW. El prompt de `styleTurn` carece de tres instrucciones explícitas: reescritura completa de la salida, idioma de destino identificado por su nombre y `mappings` acotados al glosario. Con el prompt mejorado, el mismo modelo supera la validación (verificado contra el servidor real: 36.9 s, `ok: true`, 0 mappings).

## What Changes

- Mejorar el prompt de sistema de `styleTurn` en los dos proveedores LLM (`ollama-provider.ts` y `openai-compatible.ts`, cuyo texto está duplicado):
  - Exigir que `text` contenga la reescritura completa de la salida cruda, sin resumir, omitir ni acortar.
  - Identificar el idioma de destino por su nombre (tabla código→nombre para los idiomas de la interfaz; idiomas desconocidos: el código tal cual).
  - Acotar `mappings` a los términos del glosario usados en la salida cruda; glosario vacío ⇒ lista vacía.
- Extraer el prompt de estilización a un constructor compartido para que ambos proveedores no diverjan.
- Añadir tests unitarios que verifiquen el contenido del prompt en ambos proveedores.
- No cambia: contratos de la API, validador de hechos, lógica de fallback RAW, ciclo de save ni cliente.

## Capabilities

### New Capabilities

(Ninguna)

### Modified Capabilities

- `output-styling`: nuevo requisito sobre la instrucción de estilización enviada al LLM (reescritura completa, idioma de destino por su nombre y mappings limitados al glosario). Los requisitos existentes (validador de hechos, fallback RAW, glosario por partida) no cambian.

## Impact

- Código: `server/src/llm/ollama-provider.ts`, `server/src/llm/openai-compatible.ts`, nuevo módulo compartido del prompt de estilización y sus tests (`server/test/`).
- Sin impacto en base de datos, API ni cliente. Despliegue: rebuild estándar de la imagen.

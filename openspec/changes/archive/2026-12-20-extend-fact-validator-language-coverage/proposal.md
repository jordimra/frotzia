# Proposal

## Why

El validador de hechos (`server/src/style/fact-validator.ts`) compara números y direcciones con tablas deterministas que solo cubren `en` y `es`, y la comparación es asimétrica: el lado crudo se evalúa con la tabla de `rawLang` y el estilizado con la de `styledLang`. Cuando algún idioma del par carece de tabla, los números en letra o las direcciones de un lado no se cuentan y el otro sí → falso positivo (`number_mismatch` / `direction_mismatch`) → fallback RAW innecesario. Afecta a juegos en idiomas fuera de `en/es` (p. ej. `nl`) y también a interfaces en `de/fr/it/pt`, que son idiomas de la propia lista de la UI.

## What Changes

- Extender las tablas `NUMBER_WORDS` y `DIRECTIONS` del validador a los seis idiomas de la interfaz (`en`, `es`, `de`, `fr`, `it`, `pt`), incluidas las formas flexionadas habituales de direcciones ya contempladas para `es`.
- Regla simétrica: los números en letra solo se comparan cuando `rawLang` y `styledLang` tienen ambos tabla; en caso contrario solo se comparan los números escritos con dígitos. Las direcciones solo se comprueban cuando ambos idiomas tienen tabla; si no, se omiten.
- Sin cambios de contrato para los pares cubiertos hoy (`en`↔`es`): los resultados existentes no cambian.
- La traducción LLM no se toca: ya funciona para cualquier idioma (el prompt solo nombra el idioma destino).

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `output-styling`: «Validador de hechos» (MODIFIED) delega la conservación en requisitos nuevos; «Cobertura de las tablas del validador» y «Simetría de la comparación de números y direcciones» (ADDED) exigen tablas de al menos los seis idiomas de la interfaz y comparación simétrica (cuando un lado carece de tabla, se degrada a dígitos u omite, nunca falla en falso).

## Impact

- `server/src/style/fact-validator.ts`: tablas ampliadas y regla simétrica en `validateStyled`.
- `server/test/fact-validator.test.ts`: casos nuevos (pares `de/fr/it/pt`, idioma sin tabla, asimetría resuelta).
- Sin cambios de persistencia, ni de prompts, ni de contratos de turno; el fallback RAW sigue igual.

# Proposal

## Why

Cuatro tests de `client/src/App.test.tsx` fallan de forma intermitente bajo carga de CPU (~3 fallos en 16 runs completos de la suite del cliente, ≈19%; tests distintos en cada fallo): «Biblioteca» abre el diálogo y en ventana estrecha cierra el panel, «Jugar» abre «Nueva partida» preseleccionada, una partida borrada se retira del acumulado y Ctrl+K abre la búsqueda. Pasan de forma determinista en solitario (47/47). La flakiness erosiona la fiabilidad de la verificación local (`npm test`) y puede enmascarar regresiones reales; se detectó durante la verificación de `centralize-test-infrastructure` (M03), que quedó demostrada como ajena a ella (migración neutra en comportamiento, tests en verde en solitario y en varias corridas completas).

## What Changes

- Identificar la causa raíz de cada test afectado con reproducción bajo contention (protocolo: suites del cliente concurrentes) y capturar el mensaje de error real de cada fallo.
- Convertir a consultas asíncronas (`findByRole`/`findByText`) las consultas síncronas que dependen de renderizado asíncrono tras abrir/transicionar diálogos, y ajustar el presupuesto de tiempo de los `waitFor`/`findBy` cuyos timeouts por defecto (1000 ms) se exceden bajo oversubscription de workers.
- Cero cambios de código de producción y cero cambios en las propiedades verificadas: solo se relaja el _timing_ de las consultas, nunca el comportamiento exigido.
- Protocolo de verificación: N corridas consecutivas en verde (suite cliente en solitario y bajo contention reproducible) más el run integral de M03 como referencia.

## Capabilities

### New Capabilities

(Ninguna: cambio exclusivamente de tests; no hay comportamiento observable del sistema que cambie.)

### Modified Capabilities

(Ninguna.)

El cambio declara `skip_specs: true` en `.openspec.yaml`.

## Impact

- `client/src/App.test.tsx` (único fichero afectado; los cuatro tests son sus únicos síntoma observados hasta ahora).
- Sin cambios en código de producción (`client/src/**` salvo tests), en la configuración de Vitest ni en dependencias. Si el diagnóstico demostrara que el presupuesto de tiempo global es el problema de fondo, la alternativa (reducir el paralelismo de workers del cliente) se evaluaría en `design.md`, pero por defecto el arreglo queda acotado a los tests.
- El suite del servidor y el resto de suites del cliente no se tocan.

# Tasks

## 1. Diagnóstico

- [x] 1.1 Reproducir los fallos bajo contention y capturar el mensaje de error real de cada test afectado («Biblioteca…», «Jugar…», «una partida borrada…», «Ctrl+K…»). Protocolo: 2-3 suites cliente concurrentes por ronda, varias rondas hasta capturar cada error (o documentar los intentos y la tasa si algún test no reproduce). Verificación: mensaje de error capturado de cada test, o intento de reproducción documentado.
- [x] 1.2 Cerrar la causa raíz de cada test mapeando su error capturado al mecanismo correspondiente (consulta síncrona post-apertura, timeout de 1000 ms excedido bajo contention, o residuo `[role="dialog"]`/`[role="menu"]` en el instante del keydown). Verificación: diagnóstico documentado (design.md o notas de esta tarea). Si un residuo resultara ser código de producción: parar y consultar al usuario (fuera de alcance según D2).

## 2. Arreglo en `client/src/App.test.tsx`

- [x] 2.1 Convertir a `findByRole`/`findByText` las consultas síncronas que dependen de renderizado asíncrono tras abrir/transicionar diálogos («Biblioteca…» y «Jugar…», o según diagnóstico). Verificación: `npx vitest run --root client src/App.test.tsx` en verde (47/47) y typecheck del cliente en verde.
- [x] 2.2 Ajustar el presupuesto de tiempo de las esperas afectadas («una partida borrada…», «Ctrl+K…» o según diagnóstico) con timeout explícito acotado a cada espera y comentario del motivo. Verificación: `npx vitest run --root client src/App.test.tsx` en verde (47/47).
- [x] 2.3 Ejecutar `npm run lint`, `npm run format:check` y `npm run typecheck --workspace client`. Verificación: todo en verde.

## 3. Verificación de estabilidad

- [x] 3.1 Ejecutar el protocolo D4: ≥10 runs de la suite cliente en solitario y ≥5 runs con contention reproducible (2-3 suites concurrentes), todos en verde; documentar la tasa de fallo observada antes/después en el resumen de cierre. Verificación: todos los runs en verde y tasa documentada.

## Workflow follow-up

- Commit y push (sin despliegue: solo tests).
- Archivar el cambio cuando el usuario lo confirme.

# Design

## Context

Ver `proposal.md` — Why. Estado actual: cada turno persiste su save Quetzal en `SaveDoc` (bytes opacos en `Binary`, con `turnNumber`); la validación `checkSaveForStory` (`server/src/save/quetzal.ts`) comprueba `FORM`/`IFZS` e `IFhd` contra la cabecera de la historia; el restore con dfrotz `-L` ya existe en el ciclo de save/restore (`server/src/save/save-cycle.ts`) y en la rehidratación. El menú «...» de fila (`GameList.tsx` + `MenuPopover`) ya ofrece «Cambiar título» y «Eliminar»; las peticiones mutantes exigen `origin` + `x-csrf-token` (guardia existente).

## Goals / Non-Goals

- **Goal**: exportar el último save de una partida como fichero e importar uno externo validado, reemplazando el estado de la partida con confirmación explícita.
- **Non-Goal**: importar saves de otra historia (la validación IFhd lo impide por diseño); merge de historiales; versionado de saves importados; exportar turnos concretos individuales (solo el último save).

## Decisions

- **D1 — Export: `GET /sessions/:id/save`.** Dueño únicamente (ajena → 404, patrón existente en `PATCH /sessions/:id/title`). Respuesta: bytes del `SaveDoc` de mayor `turnNumber` como `application/octet-stream` con `Content-Disposition: attachment` y nombre `<sessionId>-<turnNumber>.qzl` (reutiliza `uniqueSaveName`). Sin save → 404.
- **D2 — Import: `POST /sessions/:id/save` con cuerpo crudo.** `Content-Type: application/octet-stream`, límite de tamaño configurado por constante (16 MB, holgado para saves con `CMem` completo; excedido → 413). Validación con `checkSaveForStory` contra la cabecera de la historia antes de tocar nada (inválido → 400, partida intacta). La guardia CSRF existente cubre el `POST`.
- **D3 — Semántica de importación: reemplazo del historial.** La correspondencia entre un save Quetzal y los turnos de la aplicación no se conoce (el save no lleva `turnNumber` de app), por lo que importar no puede insertarse en el historial existente sin romper la coherencia turno↔save que exige `save-persistence`. Decisión: en éxito, se eliminan turnos y saves anteriores y los bytes importados quedan como save base (turno 0); dfrotz se reinicia con `-L` (ruta de restore existente) y la siguiente entrada de usuario continúa desde el estado importado. La conversación avisa con `restoredNotice`. La destructividad se comunica antes mediante `ConfirmDialog` (`restoreSaveWarning`). Alternativa descartada: conservar el historial visible y tratar el import como «último save» (incoherente: el log mostraría turnos posteriores al estado real y el rollback se rompería).
- **D4 — Cliente: acciones en el menú de fila.** «Exportar save» y «Restaurar save…» solo cuando el juego de la partida tiene `savesSupported` (el cliente ya conoce el catálogo). Export: `fetch` del blob + object URL para descargar. Import: input de fichero oculto → bytes → `ConfirmDialog` → `POST` con las cabeceras de mutación habituales → éxito recarga la vista de la partida y muestra `restoredNotice`; 400 → `restoreSaveInvalid`; resto → `errorGeneric`.
- **D5 — i18n**: claves nuevas `exportSave`, `restoreSave`, `restoreSaveWarning`, `restoreSaveInvalid`, `restoredNotice` en los 6 idiomas.
- **D6 — Atomicidad del reemplazo**: la eliminación de turnos/saves y el alta del save base se hacen en la misma transacción que ya usan el resto de operaciones de partidas (`server/src/store/repositories.ts`); si falla, la partida queda sin cambios.

## Risks / Trade-offs

- [El reemplazo del historial al importar es destructivo] → confirmación explícita con aviso (`restoreSaveWarning`) y semántica documentada en la spec; alternativa no destructiva descartada por incoherencia turno↔save (D3).
- [Saves muy grandes lentos de subir/validar] → límite de 16 MB y validación de cabecera antes de procesar; el resto de bytes son opacos (no se interpretan).
- [Un import durante un turno en curso] → la operación se ejecuta con el proceso de dfrotz de la partida detenido/reiniciado por la ruta de restore existente; el estado intermedio no se expone (misma garantía que la rehidratación).

## Migration Plan

Sin datos que migrar. Rollback: revert del commit; las rutas dejan de exponerse y el menú vuelve a sus dos acciones anteriores.

## Open Questions

(ninguna)

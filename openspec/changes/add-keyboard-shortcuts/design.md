# Design

## Context

Ver `proposal.md` — Why. Estado actual: `MenuPopover` ya cierra con Escape; los diálogos (`NewGameDialog`, `SettingsDialog`, `AdminDialog`, `ConfirmDialog`) tienen botones de cancelación pero su comportamiento con Escape hay que unificarlo; el campo de búsqueda llega con `add-global-search` (autoFocus y cierre con Escape ya contemplados allí). Las filas del listado son botones dentro de `<li>` (navegables con Tab y activables con Enter de forma nativa). La entrada de la conversación es un `<textarea>` (los atajos no deben interferir al escribir comandos del juego).

**Dependencia de orden**: se aplica después de `add-global-search` (el atajo de búsqueda necesita su campo) y, por comodidad de diffs en `GameList`, después de los cambios de listado previos. Sin dependencias duras de spec: su delta es solo ADDED.

## Goals / Non-Goals

- **Goal**: atajos mínimos de navegación (búsqueda, Escape por capas, flechas en el listado) sin configuración.
- **Non-Goal**: remapeo de teclas, atajos para acciones de conversación (enviar, editar), ayuda visible de atajos, soporte de teclas de acceso rápido del sistema operativo más allá de Ctrl/Cmd+K.

## Decisions

- **D1 — Listener único en `App`** (`window` keydown): ignora el evento si el objetivo es `input`, `textarea`, `select` o `contenteditable`, salvo Escape; Ctrl/Cmd+K hace `preventDefault` y abre la búsqueda con foco; «/» igual. Si `add-global-search` no está aplicado aún, el atajo queda inerte (sin error).
- **D2 — Escape por capas con orden explícito**: diálogo abierto > menú abierto > campo de búsqueda. Los diálogos y menús gestionan su propio Escape (se unifica que todos lo tengan: cancelar/cerrar); el listener de `App` solo actúa sobre el campo de búsqueda cuando no hay diálogo ni menú open (estado visible en `App`). Alternativa descartada: pirámide de listeners con `stopPropagation` (frágil con portales).
- **D3 — Flechas en el listado**: keydown en el contenedor del `GameList`: con una fila enfocada, ArrowDown/ArrowUp mueven el foco al botón de la fila visible siguiente/anterior en orden de DOM (a través de subsecciones); los extremos no envuelven (decisión: evitar saltos sorpresivos del foco). Enter abre de forma nativa (la fila es un botón). Las filas sin controles enfocabes (indicadores) no participan.
- **D4 — Sin i18n**: los atajos no muestran texto; no se añade help visible (fuera de alcance).
- **D5 — Tests**: `App.test.tsx` (Ctrl+K y «/» abren la búsqueda y focan; escribir en el textarea de la conversación no dispara atajos; Escape con menú abierto no cierra el campo de búsqueda), `GameList.test.tsx` (flecha abajo sube el foco a la fila siguiente, arriba vuelve, Enter abre la enfocada).

## Risks / Trade-offs

- [Conflicto con entradas de texto del juego] → guardia por tipo de objetivo (D1); el textarea de comandos queda excluido.
- [Escape con varias capas abiertas a la vez] → orden explícito diálogo > menú > búsqueda (D2), testeado.
- [Flechas envuelviendo el foco y confundiendo al usuario] → sin wrap en los extremos (D3).

## Migration Plan

Sin datos ni API. Rollback: revert del commit (los atajos dejan de registrarse; el resto de la interfaz no cambia).

## Open Questions

(ninguna)

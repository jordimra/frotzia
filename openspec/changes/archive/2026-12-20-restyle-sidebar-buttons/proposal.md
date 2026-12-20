# Proposal

## Why

Los botones de acción del panel lateral tienen tres apariencias distintas: «Nueva partida» es un botón sólido oscuro, mientras «Ajustes» y «Cerrar sesión» llevan borde y texto centrado. Unificar su aspecto —sin bordes, con texto alineado a la izquierda y un icono identificativo— hace el panel más legible y coherente.

## What Changes

- Los botones «Nueva partida», «Ajustes» y «Cerrar sesión» del panel lateral pasan a un estilo único: sin bordes, texto alineado a la izquierda, icono a la izquierda del texto y el mismo color (el actual de «Ajustes»: texto `zinc-800`, sin fondo, `hover:bg-zinc-100`). «Nueva partida» deja de ser el botón sólido oscuro.
- Iconos nuevos (SVG en línea con `aria-hidden`, mismo patrón que `PanelIcon`/`TrashIcon`): signo más para «Nueva partida» (recuperando el que existía en el botón `+` retirado en `e59516f`), engranaje para «Ajustes» y flecha de salida para «Cerrar sesión».
- Los nombres accesibles no cambian (el texto del botón se conserva), de modo que el comportamiento y los tests existentes no se ven afectados.
- Quedan fuera de alcance el control del panel (ya es solo un icono, sin borde) y los botones de las filas de partida (abrir/borrar).

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: requisito nuevo sobre el estilo de los botones de acción del panel lateral (sin bordes, texto a la izquierda, icono a la izquierda del texto y color unificado).

## Impact

- **Cliente**: `client/src/components/GameList.tsx` (botón «Nueva partida» e icono), `client/src/App.tsx` (botones «Ajustes» y «Cerrar sesión» e iconos nuevos). Sin cambios de tests previstos.
- **Servidor**: sin cambios. **API**: sin cambios. **Dependencias**: ninguna. **Despliegue**: flujo habitual.

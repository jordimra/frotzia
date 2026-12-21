# Proposal

## Why

Tres fricciones de la interfaz de conversación molestan en el uso diario: renombrar una partida exige ir al menú de su fila en el panel lateral (la cabecera muestra el título pero no permite editarlo), el punto azul de «no visto» aparece aunque la respuesta haya llegado estando el usuario dentro de la conversación, y los diálogos de confirmación (editar turno, eliminar conversación, reiniciar, restaurar) ocupan un panel fijo enorme (`h-[75dvh]`, `max-w-4xl`) desproporcionado para un aviso de una o dos frases.

## What Changes

- La cabecera de la conversación añade, a la derecha del título, un botón lápiz visible al pasar el ratón (mismo patrón de visibilidad que el botón de edición de turno) que inicia la edición en línea del título; al confirmar, se aplica vía `PATCH /sessions/:id/title` y la cabecera y el listado se refrescan.
- El punto azul de actividad no vista deja de aparecer cuando la actividad ocurrió mientras la partida estaba abierta: la partida activa se marca como visitada a medida que recibe actividad, no solo al abrirla.
- Los diálogos de confirmación se dimensionan de forma compacta y acorde a su contenido (el fondo oscurecido sigue cubriendo toda la ventana). Afecta a todas las confirmaciones: editar turno, eliminar partida, reiniciar, restaurar guardado y creación en juego sin guardado.

## Capabilities

### New Capabilities

(ninguna)

### Modified Capabilities

- `chat-interface`: «Título de la partida en la cabecera superior» y «Cambio de título de partida» admiten el renombrado desde la cabecera con edición en línea; «Indicadores de actividad en el listado de partidas» trata como vista la actividad recibida con la partida abierta; «Diálogos de confirmación sobre toda la ventana» exige panel compacto ajustado al contenido.

## Impact

- Cliente: `client/src/components/Conversation.tsx` (cabecera + lápiz de título), `client/src/components/ModalShell.tsx` y `client/src/components/ConfirmDialog.tsx` (variante compacta), `client/src/App.tsx` (marcar la partida activa como visitada al recibir actividad; propagar el renombrado desde la cabecera), sus tests y posiblemente claves i18n nuevas.
- Servidor: sin cambios (el endpoint `PATCH /sessions/:id/title` ya existe y valida longitud 1–80).

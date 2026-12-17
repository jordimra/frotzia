# Proposal

## Why

La interfaz actual es una página de estilos básicos: el listado de partidas y la conversación
comparten una sola columna, la barra superior tiene controles sueltos y los formularios aparecen
donde no se espera. En una partida larga el formulario de edición queda fuera de pantalla, lo que
hace que la edición parezca no funcionar. Un diseño tipo chat moderno, con la lista de partidas
siempre a la izquierda, facilita cambiar de partida y localizar los turnos.

## What Changes

- Diseño de la aplicación autenticada con una **barra lateral izquierda** que lista las partidas del
  usuario (la más reciente primero), con botón para crear una nueva, y área principal de
  conversación a la derecha con la entrada de comandos fijada abajo.
- En pantallas estrechas la barra lateral se oculta y se abre con un botón; el contenido ocupa el
  ancho completo.
- La edición de un mensaje se muestra **dentro del turno editado**, no al final de la conversación.
- Estilos con **Tailwind CSS** (v4, plugin de Vite). Los estilos globales de `client/src/index.css`
  se sustituyen por utilidades de Tailwind; los textos y `aria-label` existentes se conservan para
  no romper la E2E ni los tests del cliente.
- La pantalla de login usa el mismo sistema visual, sin cambiar su comportamiento.
- No hay cambios en el servidor, en la API ni en el modelo de datos.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `chat-interface`: se añade el requisito de barra lateral de partidas con selección y creación, se
  añade el requisito de diseño responsivo, y se modifica el requisito de edición de mensajes para
  que el formulario aparezca en el turno editado.

## Impact

- **Cliente** (`client/`): `App.tsx`, `components/GameList.tsx`, `components/Conversation.tsx`,
  `components/Login.tsx`, `index.css`, `vite.config.ts`, `package.json`. Nuevas dependencias de
  desarrollo: `tailwindcss` y `@tailwindcss/vite`.
- **Tests**: los tests de `client/src/**/*.test.tsx` y la E2E `e2e/tests/*.spec.ts` deben seguir
  pasando; los selectores (roles, nombres accesibles, `.player`, `.turn`, `.provisional`) se
  mantienen.
- **Servidor, API, base de datos**: sin cambios.
- **Despliegue**: la imagen de producción cambia solo en el paso de build del cliente.

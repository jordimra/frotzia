# Proposal

## Why

La configuración del servidor (LLM, umbrales, cuotas) solo puede cambiarse editando el `.env` y reiniciando, lo que exige acceso al servidor y corta el servicio. El usuario quiere ajustar en runtime, desde la propia interfaz y por su cuenta, los parámetros que le afectan: el proveedor LLM que usa (URL, modelo, clave, timeout), el idioma de la interfaz y, en una sección avanzada oculta, los umbrales de confianza y las cuotas de uso. Cada parámetro modificado debe afectar solo al usuario que lo cambia.

## What Changes

- Nuevo cuadro de diálogo modal de **Ajustes**, accesible desde un botón "Ajustes" situado en la parte inferior del panel lateral izquierdo, justo encima de "Cerrar sesión".
- **BREAKING** (UI): el selector de idioma de la interfaz y el botón "Cerrar sesión" se retiran de la cabecera superior. "Cerrar sesión" pasa a la parte inferior del panel lateral, debajo de "Ajustes". La cabecera queda solo con el control del panel y el título de la partida.
- El diálogo de Ajustes contiene:
  - **Interfaz**: idioma de la interfaz (antes en la cabecera).
  - **LLM**: proveedor (`openai`/`ollama`), URL de la API, nombre del modelo, clave de API (solo escritura: el servidor nunca la devuelve), timeout y botón "Probar conexión" que valida la configuración contra el proveedor antes de guardarla.
  - **Avanzados** (sección plegable, oculta de primeras): umbrales de detección de idioma del juego y de traducción de entrada, y cuotas de uso del LLM (peticiones por minuto, presupuesto diario de tokens).
- Nuevos endpoints de ajustes del usuario autenticado: consulta y modificación de los parámetros runtime, más la prueba de conexión. Los cambios se aplican de inmediato sin reiniciar el servidor y se persisten en MongoDB.
- Resolución de configuración efectiva **por usuario**: cada parámetro runtime tiene un valor por defecto (el de las variables de entorno) que el usuario puede sobrescribir; el override solo afecta a su usuario. Un usuario puede así activar su propio LLM aunque el servidor arrancara sin `LLM_*`, o usar su propia clave y modelo.
- La clave de API del LLM se guarda por usuario y nunca se expone en respuestas, logs ni mensajes de error.

## Capabilities

### New Capabilities

- `user-runtime-settings`: ajustes runtime por usuario — qué parámetros son configurables, cómo se persisten, cómo se resuelve el valor efectivo (override del usuario sobre el valor de entorno), cómo se protegen los secretos, los endpoints de consulta/modificación/prueba de conexión y la validación de los valores.

### Modified Capabilities

- `chat-interface`: nuevo requisito del cuadro de diálogo de Ajustes y de los controles de cuenta en el panel lateral (Ajustes + Cerrar sesión en la parte inferior, retirados de la cabecera); el cambio de `uiLanguage` se realiza desde el diálogo.
- `llm-provider`: el proveedor usado en cada petición se construye con la configuración LLM efectiva del usuario solicitante (override sobre entorno), incluida su clave de API y su timeout por usuario.
- `runtime-config`: el estado "LLM activo/inactivo" pasa a determinado por la configuración efectiva de cada usuario; la validación del arranque con variables de entorno no cambia.
- `input-translation`: el umbral de desambiguación y los límites de uso del LLM (peticiones por usuario, presupuesto diario) se resuelven por usuario desde los ajustes runtime.
- `game-catalog`: los umbrales de detección de `gameLanguage` (texto mínimo y confianza) se resuelven por usuario desde los ajustes runtime.

## Impact

- **Servidor**: nueva colección y repositorio de ajustes por usuario; resolución de configuración efectiva (LLM, umbrales, cuotas) en `index.ts`/`game-routes.ts` (hoy estáticos desde `config.ts`); nuevas rutas HTTP autenticadas (`GET`/`PATCH` de ajustes, prueba de conexión); `LlmQuota` y la construcción de proveedores (`create-provider.ts`) con parámetros por usuario; validación de overrides con las mismas reglas que el arranque (grupo LLM completo, rangos numéricos).
- **Cliente**: nuevo componente `SettingsDialog` (mismo patrón de portal modal que `ConfirmDialog`/`NewGameDialog`); reordenación de `App.tsx` (cabecera y pie del panel lateral); nuevas claves de traducción en los 6 idiomas de `i18n.ts`; nuevos métodos en `api.ts`.
- **BD**: MongoDB pasa a almacenar ajustes runtime por usuario (incluida la clave de API del LLM, tractada como secreto).
- **Tests**: integración de servidor para los nuevos endpoints y la resolución efectiva; componentes cliente para el diálogo y la recolocación de los controles; actualización de los tests de `App` que cubren el selector de idioma de la cabecera.
- Sin dependencias nuevas. Despliegue y reglas de secretos del `.env` sin cambios.

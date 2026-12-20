/**
 * Geometría compartida de los tres listados de juegos (biblioteca, nueva partida y
 * administración): los tres muestran las mismas columnas base —Juego | Versión | Descripción— y
 * la misma decoración de fila (altura mínima, espaciado, esquinas), de modo que los listados son
 * visualmente idénticos; cada listado añade después sus columnas propias (biblioteca y nueva
 * partida: una columna final de 1,5rem para la acción o la marca de selección; administración:
 * idioma, verbo y acciones).
 *
 * Las clases se escriben completas (sin componerlas) para que el escáner de Tailwind detecte los
 * valores arbitrarios.
 */

/**
 * Columnas de biblioteca y nueva partida: base + columna final (acción/marca de selección).
 * En pantallas estrechas la fila se condensa a juego + columna final (la versión y la
 * descripción se ocultan con `hidden md:block` en las celdas de cada listado); en `md+` la
 * rejilla completa (add-responsive-ui, D3).
 */
export const GAME_ROW_COLS_CLASS =
  "grid-cols-[minmax(0,1fr)_1.5rem] md:grid-cols-[minmax(0,1.4fr)_9rem_minmax(0,2fr)_1.5rem]";

/**
 * Columnas de administración: base + idioma, verbo y acciones. Bajo `md` se condensa a juego
 * + acciones (versión, descripción, idioma y verbo se ocultan con `hidden md:block`); en
 * `md+` la rejilla completa de seis columnas.
 */
export const GAME_ROW_COLS_ADMIN_CLASS =
  "grid-cols-[minmax(0,1fr)_6rem] md:grid-cols-[minmax(0,1.4fr)_9rem_minmax(0,2fr)_7rem_7rem_6rem]";

/** Decoración común a todas las filas de los tres listados. */
export const GAME_ROW_BASE_CLASS = "grid min-h-9 items-center gap-3 rounded-md px-2 py-1.5";

/**
 * Cabecera de columnas: misma geometría que las filas (mismo padding y rejilla), fijada arriba
 * del scroll de la lista y con fondo propio para que las filas no trasluzcan al desplazar.
 */
export const GAME_LIST_HEADER_CLASS =
  "sticky top-0 z-10 grid items-center gap-3 border-b border-zinc-200 bg-white px-2 py-1.5 text-xs font-medium text-zinc-500";

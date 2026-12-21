import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import type { GameItem, SessionSummary } from "../api.js";
import type { Dict } from "../i18n.js";
import { getSessionLastSeen } from "../session-prefs.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { MenuPopover } from "./MenuPopover.js";
import { NewGameDialog, type NewGameOptions } from "./NewGameDialog.js";

/** Orden de la lista: última actividad descendente (no depende del orden que llegue del servidor). */
export function sortSessions(list: readonly SessionSummary[]): SessionSummary[] {
  return [...list].sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
}

interface Props {
  readonly dict: Dict;
  readonly sessions: readonly SessionSummary[];
  readonly games: readonly GameItem[];
  /** Partida abierta en la conversación; se marca en el panel con aria-current. */
  readonly activeId?: string | null;
  /** Partida con turno en curso: su fila muestra un spinner (redesign-main-layout, D5). */
  readonly busyId?: string | null;
  readonly onOpen: (id: string) => void;
  /** Crea la partida; el diálogo queda bloqueado hasta que la promesa se resuelve. */
  readonly onCreate: (gameId: string, options: NewGameOptions) => Promise<void> | void;
  readonly onDelete: (id: string) => void;
  /** Fija o desfija la partida (redesign-main-layout, D3). */
  readonly onTogglePin: (id: string, pinned: boolean) => void;
  /** Archiva la partida (add-session-archive, D2): menú de las partidas en curso. */
  readonly onArchive: (id: string) => void;
  /** Desarchiva la partida (add-session-archive, D2): menú de las partidas archivadas. */
  readonly onUnarchive: (id: string) => void;
  /** Renombra la partida; si la promesa se rechaza se conserva el título y se avisa. */
  readonly onRename: (id: string, title: string) => Promise<void>;
  /** Exporta el último save de la partida (add-save-export-import, D4). */
  readonly onExportSave?: (id: string) => void;
  /** Abre el flujo de restauración de un save externo (add-save-export-import, D4). */
  readonly onRestoreSave?: (id: string) => void;
  /** Informa de un fallo (p. ej. al renombrar) para mostrarlo en la app. */
  readonly onError?: (message: string) => void;
  /**
   * Carga la página siguiente del listado (add-session-infinite-scroll, D2). Su presencia activa
   * el centinela; al no quedar partidas por cargar, el padre omite el callback y no se pide nada
   * más (D3).
   */
  readonly onLoadMore?: () => void;
  /** Mientras se pide la página siguiente se muestra «Cargando más...» (D2). */
  readonly loadingMore?: boolean;
  /**
   * Informa de la apertura/cierre del menú de fila para que App decida el Escape por capas
   * (add-keyboard-shortcuts, D2).
   */
  readonly onRowMenuChange?: (open: boolean) => void;
  /** Acción adicional justo debajo de «Nueva partida» (p. ej. «Biblioteca», placeholder). */
  readonly belowNewGameAction?: ReactNode;
}

/**
 * Panel lateral de partidas (rediseno-interfaz-chat, D3; redesign-main-layout, D7): botón
 * «Nueva partida», subsecciones plegables «Fijados», «Partidas en curso» y «Partidas archivadas»
 * (add-session-archive, D2) y filas con icono de mando, título, última actividad, indicadores de
 * actividad (spinner o punto de no leído) y acciones on hover (fijar y menú «...»).
 *
 * El menú de fila depende del estado (D2): las partidas en curso ofrecen «Cambiar título»,
 * «Archivar» y «Eliminar»; las archivadas, «Desarchivar» y «Eliminar» (sin fijado ni indicadores
 * de actividad, y en solo lectura en la conversación).
 *
 * Las partidas que no pueden continuarse llevan un candado y el título atenuado. «Nueva partida»
 * abre siempre el diálogo de creación (NewGameDialog), donde se elige el juego de la lista completa
 * y se configuran idioma, estilización y streaming (add-game-picker-to-new-game-dialog); el
 * diálogo permanece bloqueado con un indicador de progreso hasta que la creación termina.
 */
export function GameList({
  dict,
  sessions,
  games,
  activeId,
  busyId,
  onOpen,
  onCreate,
  onDelete,
  onTogglePin,
  onArchive,
  onUnarchive,
  onRename,
  onExportSave,
  onRestoreSave,
  onError,
  onLoadMore,
  loadingMore,
  onRowMenuChange,
  belowNewGameAction,
}: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  /** Estado plegado de las subsecciones (vive en el componente; no se persiste, D7). */
  const [pinnedCollapsed, setPinnedCollapsed] = useState(false);
  const [gamesCollapsed, setGamesCollapsed] = useState(false);
  const [archivedCollapsed, setArchivedCollapsed] = useState(false);
  /** Fila cuyo menú «...» está abierto, con su elemento ancla para posicionar el portal. */
  const [rowMenu, setRowMenu] = useState<{ id: string; anchor: HTMLElement } | null>(null);
  /** Fila en edición de título en línea (D4): null si ninguna. */
  const [renaming, setRenaming] = useState<{ id: string; text: string } | null>(null);

  /** Elemento centinela al final del listado (add-session-infinite-scroll, D2). */
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  /** Raíz del panel: de ella se cuelga la navegación con flechas (add-keyboard-shortcuts, D3). */
  const sectionRef = useRef<HTMLElement | null>(null);

  /**
   * Flechas arriba/abajo con el foco en una fila: desplaza el foco al botón principal de la
   * fila visible siguiente/anterior en orden de DOM (a través de subsecciones). Los extremos
   * no envuelven (D3); Enter abre la fila de forma nativa (la fila es un botón).
   */
  function onSectionKeyDown(e: ReactKeyboardEvent<HTMLElement>): void {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const section = sectionRef.current;
    if (section === null) return;
    const li = (e.target as HTMLElement).closest("li");
    if (li === null || !section.contains(li)) return;
    const rows = Array.from(section.querySelectorAll<HTMLButtonElement>("[data-row-button]"));
    const current = rows.findIndex((button) => li.contains(button));
    // Fila sin botón principal (p. ej. en renombrado): no participa en la navegación.
    if (current === -1) return;
    const target = rows[e.key === "ArrowDown" ? current + 1 : current - 1];
    if (target === undefined) return; // Extremos sin wrap (D3).
    e.preventDefault();
    target.focus();
  }

  // El centinela observa su acercamiento al final del contenedor desplazable del panel y pide la
  // página siguiente (D2). La raíz es el ancestro que realmente desplaza su contenido; si no lo
  // hay, se usa el viewport. Al omitirse onLoadMore (fin del listado) no se observa nada (D3).
  useEffect(() => {
    const el = sentinelRef.current;
    if (el === null || onLoadMore === undefined) return;
    let root: Element | null = null;
    for (let p = el.parentElement; p !== null; p = p.parentElement) {
      if (p.scrollHeight > p.clientHeight) {
        root = p;
        break;
      }
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onLoadMore();
      },
      // Se dispara antes de tocar el fondo para que la carga no se note (D2).
      { root, rootMargin: "0px 0px 160px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [onLoadMore]);

  // El estado del menú de fila es visible en App (add-keyboard-shortcuts, D2): se informa de
  // cada cambio para que el listener de Escape por capas sepa si hay menú abierto.
  useEffect(() => {
    onRowMenuChange?.(rowMenu !== null);
  }, [rowMenu, onRowMenuChange]);

  // Agrupación por estado (add-session-archive, D2): las archivadas forman su propia subsección,
  // con precedence sobre el fijado (una archivada fijada sale en «Partidas archivadas»).
  const pinnedSessions = sortSessions(sessions.filter((s) => s.pinned && !s.archived));
  const regularSessions = sortSessions(sessions.filter((s) => !s.pinned && !s.archived));
  const archivedSessions = sortSessions(sessions.filter((s) => s.archived));

  /**
   * El juego de la partida admite guardado: las acciones de exportación e importación de saves
   * solo se ofrecen en ese caso (add-save-export-import, D4). El dato viene del resumen de la
   * partida (disable-games-from-admin, D4): el catálogo público ya no incluye a los juegos
   * deshabilitados y sus partidas siguen necesitando exportación.
   */
  function gameSupportsSaves(id: string): boolean {
    return sessions.find((x) => x.id === id)?.savesSupported === true;
  }

  /** La partida indicada es de solo lectura: su juego está deshabilitado (D7). */
  function sessionReadOnly(id: string): boolean {
    return sessions.find((s) => s.id === id)?.readOnly === true;
  }

  /** Punto de actividad no vista: otra partida con actividad posterior a la última visita (D5). */
  function isUnread(s: SessionSummary): boolean {
    if (s.id === activeId) return false;
    return new Date(s.lastActivityAt).getTime() > getSessionLastSeen(s.id);
  }

  function startRename(id: string): void {
    setRowMenu(null);
    setRenaming({ id, text: sessions.find((s) => s.id === id)?.title ?? "" });
  }

  /** Guarda la edición en línea (Enter o blur); Escape cancela. Ante error se conserva el título. */
  function commitRename(): void {
    if (renaming === null) return;
    const { id, text } = renaming;
    const original = sessions.find((s) => s.id === id)?.title ?? "";
    const trimmed = text.trim();
    setRenaming(null);
    if (!trimmed || trimmed === original) return;
    void onRename(id, trimmed).catch(() => onError?.(dict.errorGeneric));
  }

  function renderRow(s: SessionSummary): ReactNode {
    const active = s.id === activeId;
    const locked = s.continuable === false;
    // El juego de la partida está deshabilitado (disable-games-from-admin, D7): icono propio y
    // título atenuado siguiendo el patrón locked.
    const gameDisabled = s.readOnly;
    const busy = busyId === s.id;
    const unread = isUnread(s);
    // Las filas archivadas no muestran fijado ni indicadores de actividad (add-session-archive D2).
    const archived = s.archived;
    const menuOpen = rowMenu?.id === s.id;
    return (
      <li
        key={s.id}
        aria-current={active ? "true" : undefined}
        className={`group relative flex items-start gap-1 rounded-md pr-1 text-sm ${
          active ? "bg-zinc-100 text-zinc-900" : "text-zinc-700 hover:bg-zinc-100/60"
        }`}
      >
        {/* Icono de fila: ancla a la izquierda con el mismo tono (zinc-800) y arranque (ml-2,
            alineado con los iconos de «Nueva partida» y «Biblioteca», cuyos botones llevan
            px-2) que el resto de la sidebar; el candado va después para no desplazar el mando
            en las filas con y sin guardado. El juego deshabilitado (disable-games-from-admin,
            D7) SUSTITUYE el mando por el icono de bloqueo. */}
        {gameDisabled ? (
          <span
            role="img"
            aria-label={dict.gameDisabled}
            title={dict.gameDisabled}
            className="ml-2 mt-2.5 shrink-0 text-zinc-400"
          >
            <BanIcon />
          </span>
        ) : (
          <span aria-hidden="true" className="gamepad ml-2 mt-2.5 shrink-0 text-zinc-800">
            <GamepadIcon />
          </span>
        )}
        {locked && (
          <span
            role="img"
            aria-label={dict.lockedGame}
            title={dict.lockedGame}
            className="mt-2.5 shrink-0 text-zinc-400"
          >
            <LockIcon />
          </span>
        )}
        {/* px-1 en vez de px-2 en el título y en la edición en línea: el texto de la fila
            arranca en el mismo punto (32px) que el de «Nueva partida» y «Biblioteca»
            (px-2 + icono + gap-2); el gap-1 del li aporta los otros 4px. */}
        {renaming?.id === s.id ? (
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 px-1 py-2">
            <input
              aria-label={dict.renameTitle}
              value={renaming.text}
              autoFocus
              onChange={(e) => setRenaming({ id: s.id, text: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitRename();
                if (e.key === "Escape") setRenaming(null);
              }}
              onBlur={() => commitRename()}
              className="w-full rounded border border-zinc-300 bg-white px-1 py-0.5 text-sm text-zinc-900 focus:outline-none"
            />
            <time className="text-xs text-zinc-400" dateTime={s.lastActivityAt}>
              {dict.lastActivity}: {new Date(s.lastActivityAt).toLocaleString()}
            </time>
          </div>
        ) : (
          <button
            type="button"
            data-row-button=""
            onClick={() => onOpen(s.id)}
            className="flex min-w-0 flex-1 flex-col gap-0.5 px-1 py-2 text-left"
          >
            <span
              className={`title truncate font-medium ${
                locked || gameDisabled ? "text-zinc-400" : ""
              }`}
            >
              {s.title || dict.untitled}
            </span>
            <time className="text-xs text-zinc-400" dateTime={s.lastActivityAt}>
              {dict.lastActivity}: {new Date(s.lastActivityAt).toLocaleString()}
            </time>
          </button>
        )}
        {/* Ranura derecha común (D7): alineada con la línea del título; el indicador se ve sin
            hover y las acciones lo ocupan al pasar el ratón o enfocar la fila. */}
        {!archived && (
          <span
            aria-hidden={!busy}
            className={`row-indicator pointer-events-none absolute right-1 top-2 flex h-5 items-center group-hover:opacity-0 no-hover:hidden ${
              busy ? "text-zinc-400" : ""
            }`}
          >
            {busy ? (
              <span role="img" aria-label={dict.busy} className="flex items-center">
                <SpinnerIcon />
              </span>
            ) : unread ? (
              <span className="unread-dot h-2 w-2 rounded-full bg-blue-500" />
            ) : null}
          </span>
        )}
        <span
          className={`row-actions absolute right-1 top-2 flex h-5 items-center gap-0.5 ${
            menuOpen
              ? ""
              : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 no-hover:opacity-100"
          }`}
        >
          {!archived && (
            <button
              type="button"
              aria-pressed={s.pinned}
              aria-label={s.pinned ? dict.unpin : dict.pin}
              title={s.pinned ? dict.unpin : dict.pin}
              onClick={() => onTogglePin(s.id, !s.pinned)}
              className={`rounded p-1 hover:bg-zinc-200 ${
                s.pinned ? "text-zinc-700" : "text-zinc-400 hover:text-zinc-700"
              }`}
            >
              <PinIcon />
            </button>
          )}
          <button
            type="button"
            aria-label={dict.gameMenu}
            title={dict.gameMenu}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(e) => setRowMenu(menuOpen ? null : { id: s.id, anchor: e.currentTarget })}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700"
          >
            <DotsIcon />
          </button>
        </span>
      </li>
    );
  }

  function renderSection(
    title: string,
    collapsed: boolean,
    onToggleCollapsed: () => void,
    list: readonly SessionSummary[],
  ): ReactNode {
    return (
      <div className="flex flex-col gap-1">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={onToggleCollapsed}
          className="flex w-full items-center gap-1 rounded-md px-2 py-1 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500 hover:bg-zinc-100"
        >
          <span className={`chevron transition-transform ${collapsed ? "-rotate-90" : ""}`}>
            <ChevronIcon />
          </span>
          {title}
        </button>
        {!collapsed && <ul className="flex flex-col gap-1">{list.map(renderRow)}</ul>}
      </div>
    );
  }

  return (
    <section ref={sectionRef} onKeyDown={onSectionKeyDown} className="flex flex-col gap-4">
      {games.length === 0 && <p className="text-sm text-zinc-500">{dict.noStoriesAvailable}</p>}
      {/* «Nueva partida» y su acción adicional (p. ej. «Biblioteca») forman un grupo fijo:
          se ancla arriba del área desplazable del panel y las partidas pasan por debajo. */}
      <div className="sticky top-0 z-10 flex flex-col gap-1 bg-zinc-50">
        <button
          type="button"
          onClick={() => setDialogOpen(true)}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
        >
          <PlusIcon />
          {dict.newGame}
        </button>
        {belowNewGameAction}
      </div>
      {sessions.length === 0 ? (
        <p className="text-sm text-zinc-500">{dict.noGames}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {pinnedSessions.length > 0 &&
            renderSection(
              dict.sidebarPinned,
              pinnedCollapsed,
              () => setPinnedCollapsed((v) => !v),
              pinnedSessions,
            )}
          {regularSessions.length > 0 &&
            renderSection(
              dict.sidebarGames,
              gamesCollapsed,
              () => setGamesCollapsed((v) => !v),
              regularSessions,
            )}
          {archivedSessions.length > 0 &&
            renderSection(
              dict.sidebarArchived,
              archivedCollapsed,
              () => setArchivedCollapsed((v) => !v),
              archivedSessions,
            )}
        </div>
      )}
      {/* Carga progresiva (add-session-infinite-scroll, D2): centinela al final del listado e
          indicador asíncrono mientras se pide la página siguiente. */}
      {onLoadMore !== undefined && sessions.length > 0 && (
        <div ref={sentinelRef} aria-hidden="true" className="h-px" />
      )}
      {loadingMore === true && (
        <p role="status" className="m-0 px-2 text-sm text-zinc-500">
          {dict.loadingMore}
        </p>
      )}
      {rowMenu !== null && (
        <MenuPopover anchor={rowMenu.anchor} onClose={() => setRowMenu(null)}>
          {/* Menú por tipo de fila (add-session-archive, D2): las archivadas ofrecen «Desarchivar»
              y «Eliminar»; el resto, «Cambiar título», «Archivar» y «Eliminar». */}
          {sessions.some((s) => s.id === rowMenu.id && s.archived) ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setRowMenu(null);
                onUnarchive(rowMenu.id);
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
            >
              <UnarchiveIcon />
              {dict.unarchiveSession}
            </button>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => startRename(rowMenu.id)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
              >
                <PencilIcon />
                {dict.renameTitle}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setRowMenu(null);
                  onArchive(rowMenu.id);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
              >
                <ArchiveIcon />
                {dict.archiveSession}
              </button>
              {/* Saves: exportación e importación, solo en juegos con soporte de guardado
                  (add-save-export-import, D4). */}
              {gameSupportsSaves(rowMenu.id) && onExportSave !== undefined && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setRowMenu(null);
                    onExportSave(rowMenu.id);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
                >
                  <DownloadIcon />
                  {dict.exportSave}
                </button>
              )}
              {/* La importación/restauración se oculta en partidas de solo lectura (juego
                  deshabilitado, disable-games-from-admin D7); la exportación se conserva. */}
              {gameSupportsSaves(rowMenu.id) &&
                !sessionReadOnly(rowMenu.id) &&
                onRestoreSave !== undefined && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setRowMenu(null);
                      onRestoreSave(rowMenu.id);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-zinc-800 hover:bg-zinc-100"
                  >
                    <UploadIcon />
                    {dict.restoreSave}
                  </button>
                )}
            </>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => setConfirming(rowMenu.id)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-red-600 hover:bg-zinc-100"
          >
            <TrashIcon />
            {dict.delete}
          </button>
        </MenuPopover>
      )}
      {confirming !== null && (
        <ConfirmDialog
          dict={dict}
          title={dict.delete}
          message={dict.deleteWarning}
          onConfirm={() => {
            onDelete(confirming);
            setConfirming(null);
          }}
          onCancel={() => setConfirming(null)}
        />
      )}
      {dialogOpen && (
        <NewGameDialog
          dict={dict}
          games={games}
          pending={creating}
          onCreate={(gameId, options) => {
            setCreating(true);
            const done = (): void => {
              setCreating(false);
              setDialogOpen(false);
            };
            // onCreate se invoca de forma sincrónica; solo el cierre del diálogo se aplaza
            // hasta que la creación termina (éxito o fallo).
            let result: Promise<void> | void;
            try {
              result = onCreate(gameId, options);
            } catch {
              done();
              return;
            }
            void Promise.resolve(result).then(done, done);
          }}
          onCancel={() => {
            // Durante la creación el diálogo está bloqueado: no se puede cancelar.
            if (!creating) setDialogOpen(false);
          }}
        />
      )}
    </section>
  );
}

function PlusIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

/** Icono de juego deshabilitado (círculo con raya, disable-games-from-admin D7). */
function BanIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="5" y1="5" x2="19" y2="19" />
    </svg>
  );
}

/** Icono de mando (identificador de fila, redesign-main-layout D7). */
function GamepadIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 12h4M8 10v4M15 11h.01M18 13h.01" />
      <path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z" />
    </svg>
  );
}

/** Icono de chincheta (fijar/desfijar); rellena cuando la partida está fijada. */
function PinIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1z" />
    </svg>
  );
}

/** Icono de menú «...» (tres puntos). */
function DotsIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="currentColor"
      stroke="none"
    >
      <circle cx="5" cy="12" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="19" cy="12" r="1.6" />
    </svg>
  );
}

/** Chevron de subsección plegable. */
function ChevronIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

/** Icono de borrado (menú de la fila). */
function TrashIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
    </svg>
  );
}

/** Icono de renombrar (lápiz; menú de la fila). */
function PencilIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

/** Icono de exportar save (flecha hacia abajo; menú de la fila, add-save-export-import D4). */
function DownloadIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="M7 10l5 5 5-5" />
      <path d="M12 15V3" />
    </svg>
  );
}

/** Icono de restaurar save (flecha hacia arriba; menú de la fila, add-save-export-import D4). */
function UploadIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="M17 8l-5-5-5 5" />
      <path d="M12 3v12" />
    </svg>
  );
}
function ArchiveIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="4" width="18" height="4" rx="1" />
      <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" />
      <path d="M10 12h4" />
    </svg>
  );
}

/** Icono de desarchivar (caja con flecha hacia arriba; menú de la fila archivada). */
function UnarchiveIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="4" width="18" height="4" rx="1" />
      <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" />
      <path d="M12 17v-6" />
      <path d="M9 13.5l3-3 3 3" />
    </svg>
  );
}

/** Spinner de partida ocupada (mismo estilo que Conversation). */
function SpinnerIcon() {
  return (
    <svg
      aria-hidden="true"
      className="animate-spin"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

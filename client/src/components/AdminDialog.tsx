/**
 * Diálogo modal de administración (add-admin-panel, D5): pestañas Usuarios, Sesiones, Juegos y
 * Estado. Se inicializa con los datos vigentes de los endpoints admin y cada sección opera de
 * forma independiente; los errores del servidor (salvo las salvaguardas de degradación, con texto
 * propio) se muestran sin cerrarse. El listado de juegos comparte la geometría de la biblioteca y
 * de nueva partida (mismo módulo game-row-grid), con sus columnas propias de idioma y verbo. La
 * edición (admin-game-intro-inputs, D4) no vive en las filas: éstas son de solo visualización y
 * pulsar una fila (o su lápiz) abre un panel de detalle fijo abajo del modal (patrón de la
 * biblioteca) con descripción, idioma, verbo de guardar y editor de entradas de introducción, y
 * las acciones cancelar, guardar y obtener.
 */
import { useEffect, useMemo, useState } from "react";
import {
  api,
  ApiError,
  type AdminSession,
  type AdminStatus,
  type AdminUser,
  type GameItem,
} from "../api.js";
import { UI_LANGUAGES, type Dict } from "../i18n.js";
import {
  GAME_LIST_HEADER_CLASS,
  GAME_ROW_BASE_CLASS,
  GAME_ROW_COLS_ADMIN_CLASS,
} from "./game-row-grid.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { ModalShell } from "./ModalShell.js";

interface Props {
  readonly dict: Dict;
  /** Identificador del usuario actual: marca qué sesión es la suya (aviso de revocación). */
  readonly currentUserId: string;
  readonly onCancel: () => void;
  /**
   * Se invoca tras deshabilitar o habilitar un juego con éxito: la app refresca el listado de
   * partidas para reflejar al instante el estado de solo lectura (disable-games-from-admin, D7).
   */
  readonly onGamesChanged?: () => void;
}

type Tab = "users" | "sessions" | "games" | "status";

/** Confirmación pendiente en la sección Sesiones (revocar una o todas). */
type RevokeConfirm =
  | { readonly kind: "one"; readonly sessionId: string }
  | { readonly kind: "all"; readonly userId: string };

/**
 * Flujo de deshabilitación pendiente en la sección Juegos (disable-games-from-admin, D5):
 * «warning» muestra el aviso de consecuencias y «title» exige el título exacto del juego.
 */
type DisableFlow = {
  readonly game: GameItem;
  readonly step: "warning" | "title";
};

/** Borrador de edición de un juego (panel de detalle inferior). */
interface GameForm {
  /** "" = sin fijar (solo válido si el juego aún no tiene idioma). */
  readonly language: string;
  readonly saveVerb: string;
  /** Descripción curada en el manifiesto; "" = sin descripción declarada. */
  readonly description: string;
  /** Entradas de introducción borrador: cada una se envía al juego tal cual. */
  readonly introInputs: readonly string[];
}

/** Tope de la descripción del manifiesto (esquema del servidor, MAX_DESCRIPTION_CHARS). */
const MAX_DESCRIPTION_CHARS = 2000;
/** Topes del catálogo replicados en cliente (esquema de discovery.ts, admin-game-intro-inputs D5). */
const MAX_INTRO_INPUTS = 16;
const MAX_INTRO_INPUT_CHARS = 200;

/** Si dos listas de entradas de introducción coinciden en contenido (el orden importa). */
function sameIntroInputs(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => b[i] === v);
}

/** Texto de un error admin: las salvaguardas de degradación llevan mensaje propio (D3). */
function adminErrorText(dict: Dict, err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case "self_demotion":
        return dict.adminErrorSelfDemotion;
      case "allowlisted_admin":
        return dict.adminErrorAllowlisted;
      case "last_admin":
        return dict.adminErrorLastAdmin;
      default:
        break;
    }
  }
  return dict.errorGeneric;
}

function userLabel(u: {
  name: string | null;
  email: string | null;
  provider: string | null;
  fallback: string;
}): string {
  return u.name ?? u.email ?? u.provider ?? u.fallback;
}

/** Base común de los iconos de acción (siguiendo el estilo de App.tsx y GameList.tsx). */
const ICON_PROPS = {
  "aria-hidden": "true",
  viewBox: "0 0 24 24",
  width: 16,
  height: 16,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/** Icono de deshabilitar juego (círculo con raya): bloquear del catálogo (D6). */
function DisableIcon() {
  return (
    <svg {...ICON_PROPS}>
      <circle cx="12" cy="12" r="10" />
      <line x1="5" y1="5" x2="19" y2="19" />
    </svg>
  );
}

/** Icono de habilitar juego (cerradura abierta): reactivar la presencia en el catálogo (D6). */
function EnableIcon() {
  return (
    <svg {...ICON_PROPS}>
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 9.9-1" />
    </svg>
  );
}

/** Icono de quitar una entrada (aspa simple). */
function CancelIcon() {
  return (
    <svg {...ICON_PROPS}>
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

/** Icono de revocar sesión (aspa en círculo). */
function RevokeIcon() {
  return (
    <svg {...ICON_PROPS}>
      <circle cx="12" cy="12" r="10" />
      <line x1="15" y1="9" x2="9" y2="15" />
      <line x1="9" y1="9" x2="15" y2="15" />
    </svg>
  );
}

/** Icono de promover a administrador (usuario con más). */
function PromoteIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="8.5" cy="7" r="4" />
      <line x1="20" y1="8" x2="20" y2="14" />
      <line x1="23" y1="11" x2="17" y2="11" />
    </svg>
  );
}

/** Icono de degradar a usuario (usuario con menos). */
function DemoteIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="8.5" cy="7" r="4" />
      <line x1="23" y1="11" x2="17" y2="11" />
    </svg>
  );
}

/**
 * Clases de los botones de acción que solo se ven al pasar el cursor por su fila
 * (o al recibir foco, para navegación por teclado). En dispositivos sin soporte de
 * hover el revelado no existe, así que permanecen visibles (fix-touch-action-visibility).
 */
const HOVER_ACTION_CLASSES =
  "opacity-0 transition-opacity hover:bg-zinc-100 hover:text-zinc-900 focus-visible:opacity-100 group-hover:opacity-100 no-hover:opacity-100";

export function AdminDialog({ dict, currentUserId, onCancel, onGamesChanged }: Props) {
  const [tab, setTab] = useState<Tab>("users");
  const [loadError, setLoadError] = useState<string | null>(null);

  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [usersBusy, setUsersBusy] = useState<string | null>(null);
  const [usersError, setUsersError] = useState<string | null>(null);

  const [sessions, setSessions] = useState<AdminSession[] | null>(null);
  const [sessionsBusy, setSessionsBusy] = useState<string | null>(null);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<RevokeConfirm | null>(null);

  const [games, setGames] = useState<readonly GameItem[] | null>(null);
  const [gameForms, setGameForms] = useState<Record<string, GameForm>>({});
  /** Fila de juegos seleccionada: abre el panel de detalle inferior (null: nada visible). */
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [gamesBusy, setGamesBusy] = useState<string | null>(null);
  const [gamesError, setGamesError] = useState<string | null>(null);
  const [gamesSaved, setGamesSaved] = useState<string | null>(null);
  /** Flujo de deshabilitación de la pestaña de juegos (disable-games-from-admin, D5/D6). */
  const [disableFlow, setDisableFlow] = useState<DisableFlow | null>(null);

  const [status, setStatus] = useState<AdminStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    // El listado de juegos usa el endpoint de administración: incluye los deshabilitados con su
    // flag para poder reactivarlos (disable-games-from-admin, D2).
    Promise.all([
      api.listAdminUsers(),
      api.listAdminSessions(),
      api.listAdminGames(),
      api.adminStatus(),
    ])
      .then(([u, s, g, st]) => {
        if (cancelled) return;
        setUsers(u.users);
        setSessions(s.sessions);
        setGames(g.games);
        setStatus(st);
      })
      .catch(() => {
        if (!cancelled) setLoadError(dict.errorGeneric);
      });
    return () => {
      cancelled = true;
    };
  }, [dict]);

  // Los borradores de juegos se inicializan una vez con los valores vigentes del catálogo.
  useEffect(() => {
    if (games === null) return;
    setGameForms(
      Object.fromEntries(
        games.map((g) => [
          g.id,
          {
            language: g.gameLanguage ?? "",
            saveVerb: g.saveVerb,
            description: g.description ?? "",
            introInputs: g.introInputs ?? [],
          },
        ]),
      ),
    );
  }, [games]);

  /** Sesiones agrupadas por usuario, cada grupo con sus sesiones (más recientes primero). */
  const sessionsByUser = useMemo(() => {
    if (sessions === null) return [] as readonly (readonly [string, AdminSession[]])[];
    const byUser = new Map<string, AdminSession[]>();
    for (const s of sessions) {
      const list = byUser.get(s.userId) ?? [];
      list.push(s);
      byUser.set(s.userId, list);
    }
    return [...byUser.entries()];
  }, [sessions]);

  /** Juego seleccionado para el panel de detalle: sus datos vienen del listado. */
  const selectedGame = games?.find((g) => g.id === selectedGameId);
  const selectedForm: GameForm | undefined =
    selectedGameId !== null ? gameForms[selectedGameId] : undefined;

  async function toggleAdmin(user: AdminUser): Promise<void> {
    setUsersBusy(user.id);
    setUsersError(null);
    try {
      const updated = await api.setUserAdmin(user.id, !user.isAdmin);
      setUsers((list) => (list ? list.map((u) => (u.id === updated.id ? updated : u)) : list));
    } catch (err) {
      setUsersError(adminErrorText(dict, err));
    } finally {
      setUsersBusy(null);
    }
  }

  async function revokeSession(session: AdminSession): Promise<void> {
    setSessionsBusy(session.id);
    setSessionsError(null);
    try {
      await api.revokeAdminSession(session.id);
      setSessions((list) => (list ? list.filter((s) => s.id !== session.id) : list));
    } catch (err) {
      setSessionsError(adminErrorText(dict, err));
    } finally {
      setSessionsBusy(null);
      setConfirm(null);
    }
  }

  async function revokeAll(userId: string): Promise<void> {
    setSessionsBusy(userId);
    setSessionsError(null);
    try {
      await api.revokeUserSessions(userId);
      setSessions((list) => (list ? list.filter((s) => s.userId !== userId) : list));
    } catch (err) {
      setSessionsError(adminErrorText(dict, err));
    } finally {
      setSessionsBusy(null);
      setConfirm(null);
    }
  }

  async function saveGame(game: GameItem): Promise<void> {
    const form = gameForms[game.id];
    if (form === undefined) return;
    const patch: { gameLanguage?: string; saveVerb?: string } = {};
    if (form.language !== "" && form.language !== (game.gameLanguage ?? "")) {
      patch.gameLanguage = form.language;
    }
    if (form.saveVerb !== game.saveVerb) {
      if (!/^[a-z]{2,20}$/.test(form.saveVerb)) {
        setGamesError(dict.errorGeneric);
        return;
      }
      patch.saveVerb = form.saveVerb;
    }
    // La descripción se cura en su propio endpoint (admin-game-curation): solo se envía si
    // cambió tras recortar; vacío significa quitar la declaración del manifiesto.
    const description = form.description.trim();
    const descriptionChanged = description !== (game.description ?? "");
    if (descriptionChanged && description.length > MAX_DESCRIPTION_CHARS) {
      setGamesError(dict.errorGeneric);
      return;
    }
    // Las entradas de introducción se curan en su propio endpoint (admin-game-intro-inputs):
    // se validan con las reglas del catálogo pero NO se recortan (cada entrada es una pulsación;
    // los espacios son significativos y la cadena vacía es Enter).
    const introInputs = form.introInputs;
    const introChanged = !sameIntroInputs(introInputs, game.introInputs ?? []);
    if (
      introChanged &&
      (introInputs.length > MAX_INTRO_INPUTS ||
        introInputs.some((s) => s.length > MAX_INTRO_INPUT_CHARS))
    ) {
      setGamesError(dict.errorGeneric);
      return;
    }
    const hasPatch = Object.keys(patch).length > 0;
    if (!hasPatch && !descriptionChanged && !introChanged) return;
    setGamesBusy(game.id);
    setGamesError(null);
    setGamesSaved(null);
    try {
      let savedLanguage: string | null = game.gameLanguage;
      let savedSaveVerb = game.saveVerb;
      let savedDescription: string | null = game.description ?? null;
      let savedIntroInputs: readonly string[] = game.introInputs ?? [];
      if (hasPatch) {
        const res = await api.updateGameAdmin(game.id, patch);
        savedLanguage = res.gameLanguage.code;
        savedSaveVerb = res.saveVerb;
        setGames((list) =>
          list
            ? list.map((g) =>
                g.id === game.id
                  ? { ...g, gameLanguage: res.gameLanguage.code, saveVerb: res.saveVerb }
                  : g,
              )
            : list,
        );
      }
      if (descriptionChanged) {
        const res = await api.updateGameDescription(game.id, description);
        savedDescription = res.description;
        setGames((list) =>
          list
            ? list.map((g) =>
                g.id === game.id ? { ...g, description: res.description ?? undefined } : g,
              )
            : list,
        );
      }
      if (introChanged) {
        const res = await api.updateGameIntroInputs(game.id, introInputs);
        savedIntroInputs = res.introInputs ?? [];
        setGames((list) =>
          list
            ? list.map((g) =>
                g.id === game.id ? { ...g, introInputs: res.introInputs ?? undefined } : g,
              )
            : list,
        );
      }
      // Sincroniza el borrador con lo guardado: si se vuelve a abrir el panel se ven los valores
      // reales persistidos (descripción recortada, entradas tal cual), no el borrador previo.
      setGameForms((forms) => ({
        ...forms,
        [game.id]: {
          language: savedLanguage ?? "",
          saveVerb: savedSaveVerb,
          description: savedDescription ?? "",
          introInputs: savedIntroInputs,
        },
      }));
      setGamesSaved(game.id);
      // Al confirmar, el panel de detalle se cierra y el listado muestra lo recién guardado.
      setSelectedGameId(null);
    } catch (err) {
      // El error se muestra en el pie sin cerrar el panel: el borrador se conserva para reintentar.
      setGamesError(adminErrorText(dict, err));
    } finally {
      setGamesBusy(null);
    }
  }

  /** Cancelar la edición: el borrador vuelve a los valores vigentes del listado y se cierra. */
  function cancelGameEdit(game: GameItem): void {
    setGameForms((forms) => ({
      ...forms,
      [game.id]: {
        language: game.gameLanguage ?? "",
        saveVerb: game.saveVerb,
        description: game.description ?? "",
        introInputs: game.introInputs ?? [],
      },
    }));
    setSelectedGameId(null);
  }

  /**
   * Conmuta el flag deshabilitado de un juego (disable-games-from-admin, D1): deshabilitado, el
   * juego se oculta del catálogo público y sus partidas quedan en solo lectura. El error se
   * muestra en el pie del modal sin cerrar nada; el flujo de confirmación se cierra al terminar.
   */
  async function toggleGameDisabled(game: GameItem): Promise<void> {
    const next = game.disabled !== true;
    setGamesBusy(game.id);
    setGamesError(null);
    try {
      await api.setGameDisabled(game.id, next);
      setGames((list) =>
        list ? list.map((g) => (g.id === game.id ? { ...g, disabled: next } : g)) : list,
      );
      // El panel lateral depende de este aviso para refrescar el readOnly de sus filas.
      onGamesChanged?.();
    } catch (err) {
      setGamesError(adminErrorText(dict, err));
    } finally {
      setGamesBusy(null);
      setDisableFlow(null);
    }
  }

  /**
   * Obtener de IFDB (admin-game-curation): busca por el título del juego y vuelca la
   * descripción de la primera coincidencia al campo editable. No guarda nada: el administrador
   * revisa el texto y decide. Sin coincidencias o con error, informa y no toca los campos.
   */
  async function fetchDescriptionFromIfdb(game: GameItem): Promise<void> {
    setGamesBusy(game.id);
    setGamesError(null);
    try {
      const { results } = await api.searchIfdb(game.title);
      const first = results[0];
      if (first === undefined) {
        setGamesError(dict.adminGameFetchNone);
        return;
      }
      const ficha = await api.getIfdbGame(first.tuid);
      setGameField(game.id, "description", ficha.description ?? "");
    } catch (err) {
      setGamesError(adminErrorText(dict, err));
    } finally {
      setGamesBusy(null);
    }
  }

  function setGameField(
    gameId: string,
    field: Exclude<keyof GameForm, "introInputs">,
    value: string,
  ): void {
    setGameForms((forms) => ({
      ...forms,
      [gameId]: {
        ...(forms[gameId] ?? { language: "", saveVerb: "", description: "", introInputs: [] }),
        [field]: value,
      },
    }));
  }

  /** Edita la entrada de introducción en la posición i: lo escrito se envía tal cual. */
  function setIntroInput(gameId: string, index: number, value: string): void {
    setGameForms((forms) => {
      const form = forms[gameId];
      if (form === undefined) return forms;
      return {
        ...forms,
        [gameId]: {
          ...form,
          introInputs: form.introInputs.map((v, i) => (i === index ? value : v)),
        },
      };
    });
  }

  /** Añade una entrada vacía al final (una pulsación de Enter); al tope, el botón se deshabilita. */
  function addIntroInput(gameId: string): void {
    setGameForms((forms) => {
      const form = forms[gameId];
      if (form === undefined || form.introInputs.length >= MAX_INTRO_INPUTS) return forms;
      return { ...forms, [gameId]: { ...form, introInputs: [...form.introInputs, ""] } };
    });
  }

  /** Quita la entrada de la posición i (para reordenar se quita y se vuelve a añadir). */
  function removeIntroInput(gameId: string, index: number): void {
    setGameForms((forms) => {
      const form = forms[gameId];
      if (form === undefined) return forms;
      return {
        ...forms,
        [gameId]: {
          ...form,
          introInputs: form.introInputs.filter((_, i) => i !== index),
        },
      };
    });
  }

  const tabs: readonly { readonly id: Tab; readonly label: string }[] = [
    { id: "users", label: dict.adminTabUsers },
    { id: "sessions", label: dict.adminTabSessions },
    { id: "games", label: dict.adminTabGames },
    { id: "status", label: dict.adminTabStatus },
  ];

  return (
    <ModalShell titleId="admin-title" title={dict.admin} onEscape={onCancel}>
      {loadError !== null && (
        <p role="alert" className="m-0 text-sm text-red-700">
          {loadError}
        </p>
      )}
      {loadError === null && (
        <>
          {/* La tira de pestañas se ajusta en varias líneas si no cabe (pantallas estrechas,
                add-responsive-ui, D6). */}
          <div role="tablist" className="flex shrink-0 flex-wrap gap-1 border-b border-zinc-200">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`rounded-t-md px-3 py-1.5 text-sm ${
                  tab === t.id
                    ? "border border-b-0 border-zinc-200 bg-zinc-50 font-medium text-zinc-900"
                    : "text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Área scrollable del panel: el contenido de la pestaña se desplaza sin mover
                título, pestañas ni pie (altura del diálogo fija). */}
          <div role="tabpanel" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
            {tab === "users" && users !== null && (
              <div className="flex flex-col gap-2">
                {users.map((u) => (
                  <div
                    key={u.id}
                    className="group flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-200 px-3 py-2"
                  >
                    <div className="flex flex-col">
                      <span className="text-sm font-medium text-zinc-900">
                        {userLabel({ ...u, fallback: u.id })}
                      </span>
                      <span className="text-xs text-zinc-500">
                        {u.provider} ·{" "}
                        {u.allowlisted
                          ? dict.adminRoleAllowlisted
                          : u.isAdmin
                            ? dict.adminRoleAdmin
                            : dict.adminRoleUser}
                      </span>
                    </div>
                    {!u.allowlisted && (
                      <button
                        type="button"
                        disabled={usersBusy === u.id}
                        aria-busy={usersBusy === u.id}
                        aria-label={u.isAdmin ? dict.adminDemote : dict.adminPromote}
                        onClick={() => void toggleAdmin(u)}
                        className={`rounded-md p-1.5 text-zinc-600 disabled:opacity-50 ${HOVER_ACTION_CLASSES}`}
                      >
                        {u.isAdmin ? <DemoteIcon /> : <PromoteIcon />}
                      </button>
                    )}
                  </div>
                ))}
                {usersError !== null && (
                  <p role="alert" className="m-0 text-sm text-red-700">
                    {usersError}
                  </p>
                )}
              </div>
            )}

            {tab === "sessions" && sessions !== null && (
              <div className="flex flex-col gap-3">
                {sessionsByUser.length === 0 && (
                  <p className="m-0 text-sm text-zinc-500">{dict.adminTabSessions}: 0</p>
                )}
                {sessionsByUser.map(([userId, list]) => (
                  <div
                    key={userId}
                    className="flex flex-col gap-1 rounded-md border border-zinc-200 p-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium text-zinc-900">
                        {userLabel({
                          name: list[0]?.userName ?? null,
                          email: list[0]?.userEmail ?? null,
                          provider: list[0]?.provider ?? null,
                          fallback: userId,
                        })}
                      </span>
                      <button
                        type="button"
                        disabled={sessionsBusy === userId}
                        aria-busy={sessionsBusy === userId}
                        onClick={() =>
                          setConfirm(
                            confirm?.kind === "all" && confirm.userId === userId
                              ? null
                              : { kind: "all", userId },
                          )
                        }
                        className="rounded-md border border-zinc-300 px-3 py-1 text-sm text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                      >
                        {dict.adminRevokeAll}
                      </button>
                    </div>
                    {list.map((s) => (
                      <div
                        key={s.id}
                        className="group flex flex-wrap items-center justify-between gap-2 rounded-md bg-zinc-50 px-2 py-1.5"
                      >
                        <span className="text-xs text-zinc-600">
                          {dict.adminExpires}: {new Date(s.expiresAt).toLocaleString()}
                          {s.userId === currentUserId ? ` · ${dict.adminYourSession}` : ""}
                        </span>
                        <button
                          type="button"
                          disabled={sessionsBusy === s.id}
                          aria-busy={sessionsBusy === s.id}
                          aria-label={dict.adminRevoke}
                          onClick={() =>
                            setConfirm(
                              confirm?.kind === "one" && confirm.sessionId === s.id
                                ? null
                                : { kind: "one", sessionId: s.id },
                            )
                          }
                          className={`rounded-md p-1.5 text-zinc-500 disabled:opacity-50 ${HOVER_ACTION_CLASSES}`}
                        >
                          <RevokeIcon />
                        </button>
                      </div>
                    ))}
                    {confirm?.kind === "all" && confirm.userId === userId && (
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <span className="text-xs text-zinc-600">{dict.adminRevokeAllConfirm}</span>
                        <button
                          type="button"
                          onClick={() => void revokeAll(userId)}
                          className="rounded-md bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-50 hover:bg-zinc-700"
                        >
                          {dict.confirm}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirm(null)}
                          className="rounded-md border border-zinc-300 px-2 py-1 text-xs text-zinc-800 hover:bg-zinc-100"
                        >
                          {dict.cancel}
                        </button>
                      </div>
                    )}
                    {confirm?.kind === "one" && list.some((s) => s.id === confirm.sessionId) && (
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <span className="text-xs text-zinc-600">
                          {list.some(
                            (s) => s.id === confirm.sessionId && s.userId === currentUserId,
                          )
                            ? dict.adminRevokeSelfConfirm
                            : dict.adminRevokeConfirm}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const s = list.find((x) => x.id === confirm.sessionId);
                            if (s) void revokeSession(s);
                          }}
                          className="rounded-md bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-50 hover:bg-zinc-700"
                        >
                          {dict.confirm}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirm(null)}
                          className="rounded-md border border-zinc-300 px-2 py-1 text-xs text-zinc-800 hover:bg-zinc-100"
                        >
                          {dict.cancel}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {sessionsError !== null && (
                  <p role="alert" className="m-0 text-sm text-red-700">
                    {sessionsError}
                  </p>
                )}
              </div>
            )}

            {tab === "games" && games !== null && (
              <div className="flex flex-col">
                {/* Geometría compartida con la biblioteca y nueva partida (mismas columnas
                      base —juego | versión | descripción— más las de administración: idioma y
                      verbo). Bajo `md` la fila se condensa a juego + acciones: las celdas
                      intermedias se ocultan con `hidden md:block` y se recolocan en la
                      plantilla de dos columnas (add-responsive-ui, D3). Las filas son de solo
                      visualización: pulsar una fila (o su lápiz) abre el panel de detalle
                      inferior (admin-game-intro-inputs, D4). */}
                <div className={`${GAME_LIST_HEADER_CLASS} ${GAME_ROW_COLS_ADMIN_CLASS}`}>
                  <span>{dict.gameListColGame}</span>
                  <span className="hidden md:block">{dict.gameListColVersion}</span>
                  <span className="hidden md:block">{dict.libraryDescription}</span>
                  <span className="hidden md:block">{dict.gameLanguage}</span>
                  <span className="hidden md:block">{dict.adminSaveVerb}</span>
                  <span className="text-right">{dict.adminGamesColActions}</span>
                </div>
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {games.map((g) => {
                    const selected = selectedGameId === g.id;
                    return (
                      <li
                        key={g.id}
                        tabIndex={0}
                        onClick={() => setSelectedGameId(selected ? null : g.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedGameId(selected ? null : g.id);
                          }
                        }}
                        className={`group ${GAME_ROW_BASE_CLASS} ${GAME_ROW_COLS_ADMIN_CLASS} cursor-pointer ${
                          selected ? "bg-zinc-100" : "hover:bg-zinc-50"
                        }`}
                      >
                        {/* El juego deshabilitado se marca solo con el título atenuado
                              (disable-games-from-admin, D6): sin etiqueta, que taparía el título.
                              La acción de la fila («Habilitar») deja el estado claro. */}
                        <span
                          className={`truncate text-sm font-medium ${
                            g.disabled === true ? "text-zinc-400" : "text-zinc-900"
                          }`}
                        >
                          {g.title}
                        </span>
                        <span className="hidden text-xs text-zinc-500 md:block">
                          v{g.version} · {dict.libraryRelease} {g.release}
                        </span>
                        <span className="hidden min-w-0 truncate text-zinc-700 md:block">
                          {g.description ?? dict.adminGameNotSet}
                        </span>
                        <span className="hidden min-w-0 truncate text-zinc-700 md:block">
                          {g.gameLanguage ?? dict.adminGameNotSet}
                        </span>
                        <span className="hidden min-w-0 truncate text-zinc-700 md:block">
                          {g.saveVerb}
                        </span>
                        {/* Deshabilitar/habilitar (disable-games-from-admin, D6): sustituye al
                              lápiz. Deshabilitar exige doble confirmación (aviso y título
                              exacto); habilitar es una acción directa. */}
                        <span className="flex items-center justify-end gap-0.5">
                          <button
                            type="button"
                            disabled={gamesBusy === g.id}
                            aria-busy={gamesBusy === g.id}
                            aria-label={g.disabled === true ? dict.enableGame : dict.disableGame}
                            title={g.disabled === true ? dict.enableGame : dict.disableGame}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (g.disabled === true) void toggleGameDisabled(g);
                              else setDisableFlow({ game: g, step: "warning" });
                            }}
                            className={`rounded-md p-1.5 text-zinc-600 disabled:opacity-50 ${HOVER_ACTION_CLASSES}`}
                          >
                            {g.disabled === true ? <EnableIcon /> : <DisableIcon />}
                          </button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {tab === "status" && status !== null && (
              <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="m-0 text-zinc-600">{dict.adminStatusUsers}</dt>
                <dd className="m-0 text-zinc-900">{status.users}</dd>
                <dt className="m-0 text-zinc-600">{dict.adminStatusGames}</dt>
                <dd className="m-0 text-zinc-900">{status.games}</dd>
                <dt className="m-0 text-zinc-600">{dict.adminStatusPlaySessions}</dt>
                <dd className="m-0 text-zinc-900">{status.playSessions}</dd>
                <dt className="m-0 text-zinc-600">{dict.adminStatusTurns}</dt>
                <dd className="m-0 text-zinc-900">{status.turns}</dd>
                <dt className="m-0 text-zinc-600">{dict.adminStatusSaves}</dt>
                <dd className="m-0 text-zinc-900">{status.saves}</dd>
                <dt className="m-0 text-zinc-600">{dict.adminStatusVersion}</dt>
                <dd className="m-0 text-zinc-900">{status.version}</dd>
                <dt className="m-0 text-zinc-600">{dict.adminStatusLlm}</dt>
                <dd className="m-0 text-zinc-900">
                  {status.llmConfigured ? dict.adminYes : dict.adminNo}
                </dd>
              </dl>
            )}
          </div>
          {/* Panel de detalle del juego seleccionado (admin-game-intro-inputs, D4): fijo abajo
                del modal (patrón de la biblioteca). Aquí se editan descripción, idioma, verbo de
                guardar y entradas de introducción —no en las filas—; cancelar restaura el
                borrador, guardar encadena los endpoints que cambiaron y obtener vuelca la
                descripción de IFDB al campo editable. */}
          {tab === "games" && selectedGame !== undefined && selectedForm !== undefined && (
            <div className="relative shrink-0 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2">
              <p className="m-0 text-sm font-medium text-zinc-900">{selectedGame.title}</p>
              <div className="mt-1 flex flex-wrap items-end gap-2">
                <label className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-xs text-zinc-500">{dict.libraryDescription}</span>
                  <input
                    aria-label={dict.libraryDescription}
                    className="h-7 w-full rounded-md border border-zinc-300 bg-zinc-100 px-2 text-sm text-zinc-900"
                    type="text"
                    maxLength={MAX_DESCRIPTION_CHARS}
                    value={selectedForm.description}
                    onChange={(e) => setGameField(selectedGame.id, "description", e.target.value)}
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-xs text-zinc-500">{dict.gameLanguage}</span>
                  <select
                    aria-label={dict.gameLanguage}
                    className="h-7 rounded-md border border-zinc-300 bg-zinc-100 px-2 text-sm text-zinc-900"
                    value={selectedForm.language}
                    onChange={(e) => setGameField(selectedGame.id, "language", e.target.value)}
                  >
                    {selectedGame.gameLanguage === null && (
                      <option value="">{dict.adminGameNotSet}</option>
                    )}
                    {UI_LANGUAGES.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-xs text-zinc-500">{dict.adminSaveVerb}</span>
                  <input
                    aria-label={dict.adminSaveVerb}
                    className="h-7 rounded-md border border-zinc-300 bg-zinc-100 px-2 text-sm text-zinc-900"
                    type="text"
                    value={selectedForm.saveVerb}
                    onChange={(e) => setGameField(selectedGame.id, "saveVerb", e.target.value)}
                  />
                </label>
              </div>
              {/* Editor de entradas de introducción (D5): una fila por entrada; las vacías se
                    distinguen con el placeholder de Enter. Sin reordenación: para reordenar se
                    quita y se vuelve a añadir (non-goal del cambio). */}
              <div className="mt-2 flex flex-col gap-1">
                <span className="text-xs font-medium text-zinc-700">
                  {dict.adminGameIntroInputs}
                </span>
                <p className="m-0 text-xs text-zinc-500">{dict.adminGameIntroInputsHint}</p>
                {selectedForm.introInputs.length > 0 && (
                  <ul className="m-0 flex list-none flex-col gap-1 p-0">
                    {selectedForm.introInputs.map((entry, i) => (
                      <li key={i} className="flex items-center gap-1">
                        <input
                          aria-label={`${dict.adminGameIntroInputs} ${i + 1}`}
                          className="h-7 min-w-0 flex-1 rounded-md border border-zinc-300 bg-zinc-100 px-2 text-sm text-zinc-900"
                          type="text"
                          maxLength={MAX_INTRO_INPUT_CHARS}
                          placeholder={dict.adminGameIntroInputEnter}
                          value={entry}
                          onChange={(e) => setIntroInput(selectedGame.id, i, e.target.value)}
                        />
                        <button
                          type="button"
                          aria-label={dict.adminGameIntroInputRemove}
                          onClick={() => removeIntroInput(selectedGame.id, i)}
                          className="shrink-0 rounded-md p-1 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-800"
                        >
                          <CancelIcon />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  disabled={selectedForm.introInputs.length >= MAX_INTRO_INPUTS}
                  onClick={() => addIntroInput(selectedGame.id)}
                  className="self-start rounded-md border border-zinc-300 px-2 py-1 text-xs text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                >
                  {dict.adminGameIntroInputAdd}
                </button>
              </div>
              <div className="mt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={gamesBusy === selectedGame.id}
                  aria-busy={gamesBusy === selectedGame.id}
                  onClick={() => cancelGameEdit(selectedGame)}
                  className="rounded-md border border-zinc-300 px-2 py-1 text-xs text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                >
                  {dict.cancel}
                </button>
                <button
                  type="button"
                  disabled={gamesBusy === selectedGame.id}
                  aria-busy={gamesBusy === selectedGame.id}
                  onClick={() => void fetchDescriptionFromIfdb(selectedGame)}
                  className="rounded-md border border-zinc-300 px-2 py-1 text-xs text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                >
                  {dict.adminGameFetch}
                </button>
                <button
                  type="button"
                  disabled={gamesBusy === selectedGame.id}
                  aria-busy={gamesBusy === selectedGame.id}
                  onClick={() => void saveGame(selectedGame)}
                  className="rounded-md bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-50 hover:bg-zinc-700 disabled:opacity-50"
                >
                  {dict.settingsSave}
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {/* Pie del diálogo: la confirmación y los errores de la pestaña de juegos se muestran abajo
            a la izquierda del modal (independientes del scroll de la lista) y el botón de cierre a
            la derecha. */}
      <div className="flex shrink-0 items-center justify-end gap-3">
        {tab === "games" && gamesSaved !== null && (
          <p role="status" className="m-0 mr-auto text-sm text-zinc-600">
            {dict.adminGameSaved}
          </p>
        )}
        {tab === "games" && gamesError !== null && (
          <p role="alert" className="m-0 mr-auto text-sm text-red-700">
            {gamesError}
          </p>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="shrink-0 rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100"
        >
          {dict.adminClose}
        </button>
      </div>
      {/* Doble confirmación de deshabilitar (disable-games-from-admin, D5): aviso y, después,
            el título exacto del juego. Se renderiza aquí pero viaja en portal propio (ModalShell),
            por lo que se apila sobre este modal sin anidarse visualmente. */}
      {disableFlow !== null && (
        <ConfirmDialog
          dict={dict}
          title={dict.disableGame}
          message={dict.disableGameWarning}
          {...(disableFlow.step === "title" ? { expectedText: disableFlow.game.title } : {})}
          onConfirm={() => {
            if (disableFlow.step === "warning") {
              setDisableFlow({ game: disableFlow.game, step: "title" });
            } else {
              void toggleGameDisabled(disableFlow.game);
            }
          }}
          onCancel={() => setDisableFlow(null)}
        />
      )}
    </ModalShell>
  );
}

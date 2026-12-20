/**
 * Diálogo modal de administración (add-admin-panel, D5): pestañas Usuarios, Sesiones, Juegos y
 * Estado. Se inicializa con los datos vigentes de los endpoints admin y cada sección opera de
 * forma independiente; los errores del servidor (salvo las salvaguardas de degradación, con texto
 * propio) se muestran sin cerrarse. El listado de juegos comparte la geometría de la biblioteca y
 * de nueva partida (mismo módulo game-row-grid), con sus columnas propias de idioma, verbo y
 * acciones con edición en línea.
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
import { ModalShell } from "./ModalShell.js";

interface Props {
  readonly dict: Dict;
  /** Identificador del usuario actual: marca qué sesión es la suya (aviso de revocación). */
  readonly currentUserId: string;
  readonly onCancel: () => void;
}

type Tab = "users" | "sessions" | "games" | "status";

/** Confirmación pendiente en la sección Sesiones (revocar una o todas). */
type RevokeConfirm =
  | { readonly kind: "one"; readonly sessionId: string }
  | { readonly kind: "all"; readonly userId: string };

/** Formulario de una fila de la sección Juegos. */
interface GameForm {
  /** "" = sin fijar (solo válido si el juego aún no tiene idioma). */
  readonly language: string;
  readonly saveVerb: string;
  /** Descripción curada en el manifiesto; "" = sin descripción declarada. */
  readonly description: string;
}

/** Tope de la descripción del manifiesto (esquema del servidor, MAX_DESCRIPTION_CHARS). */
const MAX_DESCRIPTION_CHARS = 2000;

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

/** Icono de guardar (disquete). */
function SaveIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <polyline points="17 21 17 13 7 13 7 21" />
      <polyline points="7 3 7 8 15 8" />
    </svg>
  );
}

/** Icono de editar juego (lápiz). */
function EditIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
      <path d="m15 5 4 4" />
    </svg>
  );
}

/** Icono de cancelar edición (aspa simple). */
function CancelIcon() {
  return (
    <svg {...ICON_PROPS}>
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

/** Icono de obtener metadatos de IFDB (nube con flecha de descarga). */
function FetchIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2" />
      <path d="M12 12v9" />
      <path d="m8 17 4 4 4-4" />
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
 * (o al recibir foco, para navegación por teclado).
 */
const HOVER_ACTION_CLASSES =
  "opacity-0 transition-opacity hover:bg-zinc-100 hover:text-zinc-900 focus-visible:opacity-100 group-hover:opacity-100";

export function AdminDialog({ dict, currentUserId, onCancel }: Props) {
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
  /** Fila de juegos en edición: los controles solo se montan en esta fila. */
  const [editingGame, setEditingGame] = useState<string | null>(null);
  const [gamesBusy, setGamesBusy] = useState<string | null>(null);
  const [gamesError, setGamesError] = useState<string | null>(null);
  const [gamesSaved, setGamesSaved] = useState<string | null>(null);

  const [status, setStatus] = useState<AdminStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.listAdminUsers(), api.listAdminSessions(), api.listGames(), api.adminStatus()])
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

  // Los formularios de juegos se inicializan una vez con los valores vigentes del catálogo.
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
    const hasPatch = Object.keys(patch).length > 0;
    if (!hasPatch && !descriptionChanged) return;
    setGamesBusy(game.id);
    setGamesError(null);
    setGamesSaved(null);
    try {
      let savedLanguage: string | null = game.gameLanguage;
      let savedSaveVerb = game.saveVerb;
      let savedDescription: string | null = game.description ?? null;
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
      // Sincroniza el formulario con lo guardado: si se vuelve a entrar en edición se ven los
      // valores reales del manifiesto (recortados), no el borrador previo.
      setGameForms((forms) => ({
        ...forms,
        [game.id]: {
          language: savedLanguage ?? "",
          saveVerb: savedSaveVerb,
          description: savedDescription ?? "",
        },
      }));
      setGamesSaved(game.id);
      // Al confirmar, la fila sale del modo edición y vuelve a visualización con los
      // valores recién guardados.
      setEditingGame(null);
    } catch (err) {
      setGamesError(adminErrorText(dict, err));
    } finally {
      setGamesBusy(null);
    }
  }

  /** Cancelar la edición: la fila vuelve a los valores vigentes del listado. */
  function cancelGameEdit(game: GameItem): void {
    setGameForms((forms) => ({
      ...forms,
      [game.id]: {
        language: game.gameLanguage ?? "",
        saveVerb: game.saveVerb,
        description: game.description ?? "",
      },
    }));
    setEditingGame(null);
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

  function setGameField(gameId: string, field: keyof GameForm, value: string): void {
    setGameForms((forms) => ({
      ...forms,
      [gameId]: {
        ...(forms[gameId] ?? { language: "", saveVerb: "", description: "" }),
        [field]: value,
      },
    }));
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
          <div role="tablist" className="flex shrink-0 gap-1 border-b border-zinc-200">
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
                      base —juego | versión | descripción— más las de administración: idioma,
                      verbo y acciones). Los controles de edición solo se montan en la fila
                      pulsada (editingGame); el resto muestra los valores vigentes como texto. */}
                <div className={`${GAME_LIST_HEADER_CLASS} ${GAME_ROW_COLS_ADMIN_CLASS}`}>
                  <span>{dict.gameListColGame}</span>
                  <span>{dict.gameListColVersion}</span>
                  <span>{dict.libraryDescription}</span>
                  <span>{dict.gameLanguage}</span>
                  <span>{dict.adminSaveVerb}</span>
                  <span className="text-right">{dict.adminGamesColActions}</span>
                </div>
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {games.map((g) => {
                    const form = gameForms[g.id];
                    if (form === undefined) return null;
                    const editing = editingGame === g.id;
                    return (
                      <li
                        key={g.id}
                        tabIndex={0}
                        onClick={() => setEditingGame(editing ? null : g.id)}
                        onKeyDown={(e) => {
                          if (!editing && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            setEditingGame(g.id);
                          }
                        }}
                        className={`group ${GAME_ROW_BASE_CLASS} ${GAME_ROW_COLS_ADMIN_CLASS} ${
                          editing ? "bg-zinc-100" : "cursor-pointer hover:bg-zinc-50"
                        }`}
                      >
                        <span className="min-w-0 truncate text-sm font-medium text-zinc-900">
                          {g.title}
                        </span>
                        <span className="text-xs text-zinc-500">
                          v{g.version} · {dict.libraryRelease} {g.release}
                        </span>
                        {/* Descripción curada en el manifiesto (admin-game-curation): en
                                visualización se trunca; en edición, campo de texto. */}
                        {editing ? (
                          <input
                            aria-label={dict.libraryDescription}
                            className="h-6 w-full rounded-md border border-zinc-300 bg-zinc-100 px-2 text-sm text-zinc-900"
                            type="text"
                            value={form.description}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setGameField(g.id, "description", e.target.value)}
                          />
                        ) : (
                          <span className="min-w-0 truncate text-zinc-700">
                            {g.description ?? dict.adminGameNotSet}
                          </span>
                        )}
                        {editing ? (
                          <select
                            aria-label={dict.gameLanguage}
                            className="h-6 w-full rounded-md border border-zinc-300 bg-zinc-100 px-2 text-sm text-zinc-900"
                            value={form.language}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setGameField(g.id, "language", e.target.value)}
                          >
                            {g.gameLanguage === null && (
                              <option value="">{dict.adminGameNotSet}</option>
                            )}
                            {UI_LANGUAGES.map((l) => (
                              <option key={l} value={l}>
                                {l}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="min-w-0 truncate text-zinc-700">
                            {g.gameLanguage ?? dict.adminGameNotSet}
                          </span>
                        )}
                        {editing ? (
                          <input
                            aria-label={dict.adminSaveVerb}
                            className="h-6 w-full rounded-md border border-zinc-300 bg-zinc-100 px-2 text-sm text-zinc-900"
                            type="text"
                            value={form.saveVerb}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setGameField(g.id, "saveVerb", e.target.value)}
                          />
                        ) : (
                          <span className="min-w-0 truncate text-zinc-700">{g.saveVerb}</span>
                        )}
                        {/* Fuera de edición, el icono de lápiz activa la fila (se ve al
                                hover/foco); en edición, cancelar, guardar y obtener. */}
                        <span className="flex items-center justify-end gap-0.5">
                          {editing ? (
                            <>
                              <button
                                type="button"
                                aria-label={dict.cancel}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  cancelGameEdit(g);
                                }}
                                className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                              >
                                <CancelIcon />
                              </button>
                              <button
                                type="button"
                                disabled={gamesBusy === g.id}
                                aria-busy={gamesBusy === g.id}
                                aria-label={dict.settingsSave}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void saveGame(g);
                                }}
                                className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50"
                              >
                                <SaveIcon />
                              </button>
                              <button
                                type="button"
                                disabled={gamesBusy === g.id}
                                aria-busy={gamesBusy === g.id}
                                aria-label={dict.adminGameFetch}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void fetchDescriptionFromIfdb(g);
                                }}
                                className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50"
                              >
                                <FetchIcon />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              aria-label={dict.adminGameEdit}
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingGame(g.id);
                              }}
                              className={`rounded-md p-1.5 text-zinc-600 ${HOVER_ACTION_CLASSES}`}
                            >
                              <EditIcon />
                            </button>
                          )}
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
    </ModalShell>
  );
}

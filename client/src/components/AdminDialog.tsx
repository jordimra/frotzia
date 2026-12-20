/**
 * Diálogo modal de administración (add-admin-panel, D5): pestañas Usuarios, Sesiones, Partidas y
 * Estado. Se inicializa con los datos vigentes de los endpoints admin y cada sección opera de
 * forma independiente; los errores del servidor (salvo las salvaguardas de degradación, con texto
 * propio) se muestran sin cerrarse.
 */
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  api,
  ApiError,
  type AdminSession,
  type AdminStatus,
  type AdminUser,
  type GameItem,
} from "../api.js";
import { UI_LANGUAGES, type Dict } from "../i18n.js";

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

/** Formulario de una fila de la sección Partidas. */
interface GameForm {
  /** "" = sin fijar (solo válido si el juego aún no tiene idioma). */
  readonly language: string;
  readonly saveVerb: string;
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

  // Los formularios de partidas se inicializan una vez con los valores vigentes del catálogo.
  useEffect(() => {
    if (games === null) return;
    setGameForms(
      Object.fromEntries(
        games.map((g) => [g.id, { language: g.gameLanguage ?? "", saveVerb: g.saveVerb }]),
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
    if (Object.keys(patch).length === 0) return;
    setGamesBusy(game.id);
    setGamesError(null);
    setGamesSaved(null);
    try {
      const res = await api.updateGameAdmin(game.id, patch);
      setGames((list) =>
        list
          ? list.map((g) =>
              g.id === game.id
                ? { ...g, gameLanguage: res.gameLanguage.code, saveVerb: res.saveVerb }
                : g,
            )
          : list,
      );
      setGamesSaved(game.id);
    } catch (err) {
      setGamesError(adminErrorText(dict, err));
    } finally {
      setGamesBusy(null);
    }
  }

  function setGameField(gameId: string, field: keyof GameForm, value: string): void {
    setGameForms((forms) => ({
      ...forms,
      [gameId]: { ...(forms[gameId] ?? { language: "", saveVerb: "" }), [field]: value },
    }));
  }

  const tabs: readonly { readonly id: Tab; readonly label: string }[] = [
    { id: "users", label: dict.adminTabUsers },
    { id: "sessions", label: dict.adminTabSessions },
    { id: "games", label: dict.adminTabGames },
    { id: "status", label: dict.adminTabStatus },
  ];

  return createPortal(
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-title"
        className="dialog flex h-[75vh] w-full max-w-2xl flex-col gap-4 rounded-xl border border-zinc-300 bg-white p-5 shadow-2xl"
      >
        <h2 id="admin-title" className="m-0 shrink-0 text-base font-semibold text-zinc-900">
          {dict.admin}
        </h2>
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
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-200 px-3 py-2"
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
                          onClick={() => void toggleAdmin(u)}
                          className="rounded-md border border-zinc-300 px-3 py-1 text-sm text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                        >
                          {u.isAdmin ? dict.adminDemote : dict.adminPromote}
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
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-zinc-50 px-2 py-1.5"
                        >
                          <span className="text-xs text-zinc-600">
                            {dict.adminExpires}: {new Date(s.expiresAt).toLocaleString()}
                            {s.userId === currentUserId ? ` · ${dict.adminYourSession}` : ""}
                          </span>
                          <button
                            type="button"
                            disabled={sessionsBusy === s.id}
                            aria-busy={sessionsBusy === s.id}
                            onClick={() =>
                              setConfirm(
                                confirm?.kind === "one" && confirm.sessionId === s.id
                                  ? null
                                  : { kind: "one", sessionId: s.id },
                              )
                            }
                            className="rounded-md border border-zinc-300 px-2 py-1 text-xs text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                          >
                            {dict.adminRevoke}
                          </button>
                        </div>
                      ))}
                      {confirm?.kind === "all" && confirm.userId === userId && (
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <span className="text-xs text-zinc-600">
                            {dict.adminRevokeAllConfirm}
                          </span>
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
                <div className="flex flex-col gap-2">
                  {/* Filas en cuadrícula con columnas compartidas: título (1fr), etiquetas,
                      desplegable e input de ancho fijo y acción. Los controles de todas las
                      filas quedan alineados en columnas. */}
                  {games.map((g) => {
                    const form = gameForms[g.id];
                    if (form === undefined) return null;
                    const langId = `game-lang-${g.id}`;
                    const verbId = `game-verb-${g.id}`;
                    return (
                      <div
                        key={g.id}
                        className="grid grid-cols-[minmax(0,1fr)_auto_9rem_auto_7rem_auto] items-center gap-2 rounded-md border border-zinc-200 px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-sm font-medium text-zinc-900">
                            {g.title}
                          </span>
                          {gamesSaved === g.id && (
                            <span role="status" className="shrink-0 text-sm text-zinc-600">
                              {dict.adminGameSaved}
                            </span>
                          )}
                        </div>
                        <label htmlFor={langId} className="text-sm text-zinc-700">
                          {dict.gameLanguage}
                        </label>
                        <select
                          id={langId}
                          className="w-full rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-sm text-zinc-900"
                          value={form.language}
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
                        <label htmlFor={verbId} className="text-sm text-zinc-700">
                          {dict.adminSaveVerb}
                        </label>
                        <input
                          id={verbId}
                          className="w-full rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-sm text-zinc-900"
                          type="text"
                          value={form.saveVerb}
                          onChange={(e) => setGameField(g.id, "saveVerb", e.target.value)}
                        />
                        <button
                          type="button"
                          disabled={gamesBusy === g.id}
                          aria-busy={gamesBusy === g.id}
                          onClick={() => void saveGame(g)}
                          className="rounded-md border border-zinc-300 px-3 py-1 text-sm text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                        >
                          {dict.settingsSave}
                        </button>
                      </div>
                    );
                  })}
                  {gamesError !== null && (
                    <p role="alert" className="m-0 text-sm text-red-700">
                      {gamesError}
                    </p>
                  )}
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
        <div className="flex shrink-0 justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100"
          >
            {dict.adminClose}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  api,
  ApiError,
  streamEdit,
  streamIntro,
  streamTurn,
  type AlternativeOption,
  type EditOutcome,
  type InputResult,
  type NoticeView,
  type SessionDetail,
  type TurnView,
} from "../api.js";
import { PLAYER_LANGUAGES, type Dict } from "../i18n.js";
import { getSessionStreaming, setSessionStreaming } from "../session-prefs.js";
import { ConfirmDialog } from "./ConfirmDialog.js";

const RESTART = "/reiniciar";

interface Props {
  readonly dict: Dict;
  readonly sessionId: string;
  /** Título efectivo de la partida para la cabecera fusionada (redesign-main-layout, D1). */
  readonly title?: string | null;
  /** Muestra el control del panel lateral cuando el panel está oculto (D1). */
  readonly showNavToggle?: boolean;
  readonly onShowNav?: () => void;
  /** Notifica si hay turno en curso para el spinner de la fila del panel (D5). */
  readonly onBusyChange?: (busy: boolean) => void;
  /**
   * La partida está archivada: solo lectura (add-session-archive, D3). Se ocultan el campo de
   * entrada y el envío, se muestra el aviso `archivedReadOnly` y se deshabilita la edición de
   * mensajes (el rollback exige escribir turnos nuevos).
   */
  readonly readOnly?: boolean;
  /**
   * El juego de la partida está deshabilitado (disable-games-from-admin, D7): solo lectura con
   * aviso permanente en la cabecera (`readOnlyNotice`); el campo de entrada se deshabilita (a
   * diferencia de las archivadas, que lo ocultan) y se oculta la edición de mensajes.
   */
  readonly gameDisabled?: boolean;
  /** Renombra la partida abierta desde el lápiz de la cabecera (polish-conversation-ui). */
  readonly onRenameTitle?: (title: string) => Promise<void>;
}

/** Mensaje de error al usuario. El texto escrito nunca se borra en un error. */
export function messageFor(dict: Dict, err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "intro_not_reached") return dict.errorIntroNotReached;
    if (err.code === "save_unavailable") return dict.errorSaveUnavailable;
    if (err.code === "session_ended") return dict.errorSessionEnded;
    if (err.code === "creation_lost" || err.code === "start_failed" || err.code === "spawn_failed")
      return dict.errorCreationFailed;
    // El aviso de operación en curso solo corresponde al código `busy`: cualquier otro 409
    // (p. ej. intro_not_reached) tiene su propio mensaje.
    if (err.code === "busy") return dict.busy;
  }
  return dict.errorGeneric;
}

function noticeText(dict: Dict, n: NoticeView): string {
  // Los códigos con traducción disponible se muestran con su mensaje legible
  // (notify-detected-game-language); el resto se cualifica por su código.
  if (n.code === "game_language_detected")
    return `${dict.notice} (${n.activeTurn}): ${dict.noticeGameLanguageDetected}`;
  if (n.code === "input_not_normalized")
    return `${dict.notice} (${n.activeTurn}): ${dict.noticeInputNotNormalized}`;
  return `${dict.notice} (${n.activeTurn}): ${n.code}`;
}

/** Clases de Tailwind por severidad; `notice-<severidad>` se conserva como gancho de test. */
function noticeClass(severity: string): string {
  switch (severity) {
    case "error":
      return "border-red-500 bg-red-50 text-red-800";
    case "warning":
      return "border-amber-500 bg-amber-50 text-amber-900";
    default:
      return "border-zinc-400 bg-zinc-100 text-zinc-800";
  }
}

export function Conversation({
  dict,
  sessionId,
  title,
  showNavToggle,
  onShowNav,
  onBusyChange,
  readOnly = false,
  gameDisabled = false,
  onRenameTitle,
}: Props) {
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [provisional, setProvisional] = useState<string | null>(null);
  const [alternatives, setAlternatives] = useState<readonly AlternativeOption[]>([]);
  const [notices, setNotices] = useState<readonly NoticeView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [restartPending, setRestartPending] = useState(false);
  const [editing, setEditing] = useState<{ turn: number; text: string } | null>(null);
  /** Edición en línea del título en la cabecera (polish-conversation-ui); null = no se edita. */
  const [renamingTitle, setRenamingTitle] = useState<string | null>(null);
  const [editWarning, setEditWarning] = useState<{ turn: number; text: string } | null>(null);
  /** Turno en curso de edición: sus turnos posteriores se ocultan y hay spinner (fix-edit-turn-parity, D3). */
  const [editPending, setEditPending] = useState<number | null>(null);
  // La preferencia de streaming vive por partida en localStorage (D2); el componente se monta
  // con key={sessionId}, así que el inicializador perezoso recupera el valor guardado de cada partida.
  const [streaming, setStreaming] = useState(() => getSessionStreaming(sessionId));
  /** Segundos transcurridos esperando la estilización; se reinicia en cada turno enviado. */
  const [elapsed, setElapsed] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  /** Ref de onBusyChange: el efecto solo depende de `busy`, no de la identidad del callback. */
  const busyChangeRef = useRef(onBusyChange);
  /** Último estado de ocupación notificado al panel (evita repetir el del montaje). */
  const notifiedBusyRef = useRef(false);

  useEffect(() => {
    busyChangeRef.current = onBusyChange;
  });

  // La conversación informa de sus transiciones de ocupación al panel lateral
  // (redesign-main-layout, D5): se notifica en cada cambio de `busy` (no en el montaje, que ya
  // Arranca libre) y al desmontar si quedó ocupada (p. ej. al cambiar de partida con un turno
  // en curso) para que el spinner de la fila se libere.
  useEffect(() => {
    if (notifiedBusyRef.current === busy) return;
    notifiedBusyRef.current = busy;
    busyChangeRef.current?.(busy);
  }, [busy]);

  useEffect(
    () => () => {
      if (notifiedBusyRef.current) busyChangeRef.current?.(false);
    },
    [],
  );

  // Al enviar y al llegar turnos, provisional, avisos o errores, la conversación baja al final.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [detail, provisional, notices, error, busy]);

  // El contador solo avanza mientras hay turno en curso con streaming y estilización activos
  // (D1); la limpieza corre al terminar el turno (busy=false) o al desmontar la conversación.
  // Durante una edición no corre: su indicador no lleva contador (fix-edit-turn-parity, D4).
  useEffect(() => {
    if (!busy || editPending !== null || !streaming || !detail?.stylingEnabled) return;
    const id = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [busy, editPending, streaming, detail?.stylingEnabled]);

  useEffect(() => {
    let alive = true;
    api.getSession(sessionId).then(
      (d) => alive && setDetail(d),
      () => alive && setLoadError(dict.errorGeneric),
    );
    return () => {
      alive = false;
    };
  }, [sessionId, dict.errorGeneric]);

  // Mientras la partida se prepara (status `creating`), la conversación se suscribe al stream de
  // introducción (D2): los tokens solo se muestran con streaming activo; el terminal sustituye el
  // texto provisional (fix-intro-stream-duplication): `final` da paso a la salida del turno 0
  // y `error` lo retira, y ambos disparan una recarga para reflejar `ready` o `failed`.
  useEffect(() => {
    if (detail?.status !== "creating") return;
    let alive = true;
    setProvisional(null);
    const refresh = (): void => {
      void api.getSession(sessionId).then(
        (d) => alive && setDetail(d),
        () => undefined,
      );
    };
    const terminal = (introNotices?: readonly NoticeView[]): void => {
      if (!alive) return;
      setProvisional(null);
      // El `final` de la intro puede llevar avisos (p. ej. idioma detectado en el turno 0,
      // notify-detected-game-language); el resto de terminales no los trae.
      if (introNotices !== undefined) setNotices(introNotices);
      refresh();
    };
    void streamIntro(sessionId, streaming, {
      onToken: (t) => {
        if (alive && streaming) setProvisional((p) => (p ?? "") + t);
      },
      onFinal: (r) => terminal(r.notices),
      onError: () => terminal(),
    }).catch(() => {
      if (alive) {
        setProvisional(null);
        setError(dict.errorGeneric);
      }
    });
    return () => {
      alive = false;
    };
  }, [detail?.status, sessionId, streaming, dict.errorGeneric]);

  async function reload(): Promise<void> {
    setDetail(await api.getSession(sessionId));
  }

  async function applyResult(result: InputResult): Promise<void> {
    if (result.kind === "clarify") {
      setAlternatives(result.alternatives);
      return;
    }
    setInput("");
    if (result.kind === "turn") setNotices(result.notices.filter((n) => n.code !== "raw_output"));
    await reload();
  }

  /** `resolved`: la entrada ya es un comando en el idioma del juego (elección de alternativa). */
  async function runInput(text: string, confirmed = false, resolved = false): Promise<void> {
    setBusy(true);
    setElapsed(0);
    setError(null);
    setNotices([]);
    setAlternatives([]);
    try {
      if (streaming && !text.startsWith("/")) {
        let final: InputResult | null = null;
        // Holder mutable: el callback SSE asigna después del narrowing de TS sobre la variable.
        const streamError = { current: null as { status: number; code: string } | null };
        setProvisional("");
        await streamTurn(
          sessionId,
          text,
          {
            onToken: (t) => setProvisional((p) => (p ?? "") + t),
            onFinal: (r) => {
              final = r;
            },
            onError: (status, code) => {
              streamError.current = { status, code };
            },
          },
          confirmed,
          resolved,
        );
        setProvisional(null);
        if (streamError.current !== null)
          throw new ApiError(streamError.current.status, streamError.current.code);
        if (final === null) throw new ApiError(0, "no_final");
        await applyResult(final);
      } else {
        await applyResult(await api.postTurn(sessionId, text, confirmed, resolved));
      }
    } catch (err) {
      setProvisional(null);
      setError(messageFor(dict, err));
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    if (text === RESTART) {
      setRestartPending(true);
      return;
    }
    void runInput(text);
  }

  /**
   * Aplica el resultado de una edición: la desambiguación muestra las alternativas sin recargar
   * (la partida no cambió); el turno reejecutado refresca la conversación (fix-edit-input-
   * translation, D4).
   */
  async function applyEditOutcome(outcome: EditOutcome): Promise<void> {
    // Narrowing por presencia de `kind`: la rama falsa queda como EditResult.
    if ("kind" in outcome) {
      setAlternatives(outcome.alternatives);
      return;
    }
    setNotices(outcome.notices);
    await reload();
  }

  async function confirmEdit(w: { turn: number; text: string }): Promise<void> {
    setEditWarning(null);
    setEditing(null);
    setBusy(true);
    setError(null);
    setNotices([]);
    setAlternatives([]);
    // Retiro optimista: los turnos que se van a descartar dejan de mostrarse ya (D3).
    setEditPending(w.turn);
    try {
      if (streaming) {
        // Holders mutables: los callbacks SSE asignan después del narrowing de TS.
        const finalRef = { current: null as EditOutcome | null };
        const streamError = { current: null as { status: number; code: string } | null };
        setProvisional("");
        await streamEdit(sessionId, w.turn, w.text.trim(), {
          onToken: (t) => setProvisional((p) => (p ?? "") + t),
          onFinal: (r) => {
            finalRef.current = r;
          },
          onError: (status, code) => {
            streamError.current = { status, code };
          },
        });
        setProvisional(null);
        if (streamError.current !== null)
          throw new ApiError(streamError.current.status, streamError.current.code);
        if (finalRef.current === null) throw new ApiError(0, "no_final");
        await applyEditOutcome(finalRef.current);
      } else {
        await applyEditOutcome(await api.editTurn(sessionId, w.turn, w.text.trim()));
      }
    } catch (err) {
      // El reload restaura la conversación real: el retiro optimista no debe engañar (D3).
      setProvisional(null);
      setError(messageFor(dict, err));
      await reload().catch(() => undefined);
    } finally {
      setEditPending(null);
      setBusy(false);
    }
  }

  async function changeSetting(settings: {
    playerLanguage?: string;
    gameLanguage?: string;
    stylingEnabled?: boolean;
    normalizationEnabled?: boolean;
  }): Promise<void> {
    setError(null);
    try {
      await api.updateSettings(sessionId, settings);
      await reload();
    } catch {
      setError(dict.errorGeneric);
    }
  }

  if (loadError !== null) {
    return (
      <p role="alert" className="m-auto text-sm text-red-600">
        {loadError}
      </p>
    );
  }

  if (!detail) {
    return (
      <p role="status" className="m-auto text-sm text-zinc-500">
        …
      </p>
    );
  }

  // Ajustes de la partida: en la cabecera fusionada, siempre visibles (fuera del scroll).
  // Estilización y streaming son botones-icono con su texto como tooltip (redesign-main-layout, D2).
  const settings = (
    <div className="settings flex flex-wrap items-center gap-2 text-sm text-zinc-500">
      <label className="flex items-center gap-2">
        {dict.playerLanguage}
        <select
          className="rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
          value={detail.playerLanguage}
          disabled={busy}
          onChange={(e) => void changeSetting({ playerLanguage: e.target.value })}
        >
          {PLAYER_LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2">
        {dict.gameLanguage}
        <select
          className="rounded-md border border-zinc-300 bg-zinc-100 px-2 py-1 text-zinc-900"
          value={detail.gameLanguage}
          disabled={busy}
          onChange={(e) => void changeSetting({ gameLanguage: e.target.value })}
        >
          {PLAYER_LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {l === "auto" &&
              detail.gameLanguage === "auto" &&
              detail.effectiveGameLanguage !== null
                ? `auto (${detail.effectiveGameLanguage})`
                : l}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        aria-pressed={detail.stylingEnabled}
        aria-label={dict.styling}
        title={dict.styling}
        disabled={busy}
        onClick={() => void changeSetting({ stylingEnabled: !detail.stylingEnabled })}
        className={`rounded-md p-1.5 hover:bg-zinc-100 ${
          detail.stylingEnabled ? "bg-zinc-200 text-zinc-900" : "text-zinc-400"
        }`}
      >
        <StylingIcon />
      </button>
      <button
        type="button"
        aria-pressed={detail.normalizationEnabled}
        aria-label={dict.normalization}
        title={dict.normalization}
        disabled={busy}
        onClick={() => void changeSetting({ normalizationEnabled: !detail.normalizationEnabled })}
        className={`rounded-md p-1.5 hover:bg-zinc-100 ${
          detail.normalizationEnabled ? "bg-zinc-200 text-zinc-900" : "text-zinc-400"
        }`}
      >
        <NormalizationIcon />
      </button>
      <button
        type="button"
        aria-pressed={streaming}
        aria-label={dict.streaming}
        title={dict.streaming}
        onClick={() => {
          setStreaming(!streaming);
          setSessionStreaming(sessionId, !streaming);
        }}
        className={`rounded-md p-1.5 hover:bg-zinc-100 ${
          streaming ? "bg-zinc-200 text-zinc-900" : "text-zinc-400"
        }`}
      >
        <StreamingIcon />
      </button>
    </div>
  );

  const originalInput = (turn: number): string =>
    detail.turns.find((t) => t.number === turn)?.input ?? "";

  // Entrada bloqueada mientras la partida se crea o si su preparación falló.
  const creating = detail.status === "creating";
  const failed = detail.status === "failed";
  const inputLocked = busy || creating || failed;

  // La edición descarta los turnos posteriores: se ocultan en cuanto se confirma (fix-edit-turn-parity, D3).
  const visibleTurns =
    editPending === null ? detail.turns : detail.turns.filter((t) => t.number < editPending);

  /**
   * Confirma la edición en línea del título (Enter o blur); Escape cancela. Texto vacío o igual al
   * vigente no envía nada; ante rechazo del servidor se conserva el título anterior.
   */
  function commitTitleRename(): void {
    if (renamingTitle === null || onRenameTitle === undefined) return;
    if (title === null || title === undefined) return;
    const trimmed = renamingTitle.trim();
    setRenamingTitle(null);
    if (!trimmed || trimmed === title) return;
    void onRenameTitle(trimmed).catch(() => setError(dict.errorGeneric));
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-label={detail.gameId}>
      {/* Cabecera única (redesign-main-layout, D1): título a la izquierda tras el control del
          panel cuando está oculto, y los ajustes de la partida a la derecha. El lápiz de título
          (polish-conversation-ui) se ve al pasar el ratón por la cabecera o enfocar sus controles. */}
      <header className="group flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          {showNavToggle === true && onShowNav !== undefined && (
            <button
              type="button"
              aria-label={dict.games}
              aria-expanded={false}
              title={dict.games}
              onClick={onShowNav}
              className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
            >
              <PanelIcon />
            </button>
          )}
          {title !== null &&
            title !== undefined &&
            (renamingTitle === null ? (
              <>
                <span className="app-title truncate text-sm font-medium text-zinc-800">
                  {title}
                </span>
                {onRenameTitle !== undefined && (
                  <button
                    type="button"
                    aria-label={dict.renameTitle}
                    title={dict.renameTitle}
                    onClick={() => setRenamingTitle(title)}
                    className="rounded p-1 text-zinc-400 opacity-0 hover:text-zinc-800 focus-visible:opacity-100 group-hover:opacity-100 no-hover:opacity-100"
                  >
                    <PencilIcon />
                  </button>
                )}
              </>
            ) : (
              <input
                aria-label={dict.renameTitle}
                value={renamingTitle}
                autoFocus
                onChange={(e) => setRenamingTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitTitleRename();
                  if (e.key === "Escape") setRenamingTitle(null);
                }}
                onBlur={() => commitTitleRename()}
                className="w-full max-w-[16rem] rounded border border-zinc-300 bg-white px-1 py-0.5 text-sm text-zinc-900 focus:outline-none"
              />
            ))}
        </div>
        {settings}
        {/* Aviso permanente del juego deshabilitado (disable-games-from-admin, D7): `w-full` lo
            baja a su propia línea bajo título y ajustes; no depende de hover. */}
        {gameDisabled && (
          <p
            role="status"
            className="notice notice-readonly m-0 flex w-full items-center gap-2 rounded-md border border-zinc-300 bg-zinc-100 px-3 py-1.5 text-sm text-zinc-700"
          >
            <BanIcon />
            {dict.readOnlyNotice}
          </p>
        )}
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
          {!detail.savesSupported && (
            <p
              role="status"
              className="notice notice-warning m-0 rounded-md border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-sm text-amber-900"
            >
              {dict.noSaveNotice}
            </p>
          )}
          {detail.finished && (
            <p
              role="status"
              className="notice notice-warning m-0 rounded-md border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-sm text-amber-900"
            >
              {dict.errorSessionEnded}
            </p>
          )}
          {readOnly && (
            <p
              role="status"
              className="notice notice-readonly m-0 rounded-md border-l-4 border-zinc-400 bg-zinc-100 px-3 py-2 text-sm text-zinc-800"
            >
              {dict.archivedReadOnly}
            </p>
          )}
          <ol className="m-0 flex list-none flex-col gap-4 p-0">
            {visibleTurns.map((t: TurnView) => (
              <li key={t.number} className="turn group flex flex-col gap-1">
                {t.number > 0 && t.input && editing !== null && editing.turn === t.number ? (
                  <form
                    aria-label={`${dict.edit} ${editing.turn}`}
                    className="ml-auto flex w-full max-w-[80%] flex-col gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (editing.text.trim()) setEditWarning(editing);
                    }}
                  >
                    <textarea
                      aria-label={dict.edit}
                      value={editing.text}
                      rows={3}
                      autoFocus
                      onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                      className="w-full rounded-2xl border border-zinc-400 bg-zinc-100 px-4 py-2 text-zinc-900 focus:border-zinc-400 focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditing(null)}
                        className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100"
                      >
                        {dict.cancel}
                      </button>
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-zinc-50 hover:bg-zinc-700 disabled:opacity-50"
                      >
                        {dict.send}
                      </button>
                    </div>
                  </form>
                ) : (
                  t.number > 0 &&
                  t.input && (
                    <div className="ml-auto flex max-w-[80%] flex-col items-end gap-1">
                      <p className="player m-0 whitespace-pre-wrap rounded-2xl bg-zinc-100 px-4 py-2 text-zinc-900">
                        <span>{t.input}</span>
                      </p>
                      {/* Comando enviado junto al control de edición cuando difiere de la entrada
                          registrada: misma visibilidad por hover que el icono (D4). */}
                      <div className="flex max-w-full items-center gap-1">
                        {t.command !== t.input && (
                          <span
                            className="min-w-0 truncate text-xs text-zinc-400 opacity-0 group-hover:opacity-100 no-hover:opacity-100"
                            title={t.command}
                          >
                            {t.command}
                          </span>
                        )}
                        {/* La edición de mensajes queda deshabilitada en solo lectura (D3) y se
                            oculta en partidas de juego deshabilitado (disable-games-from-admin,
                            D7): el rollback exige escribir turnos nuevos. */}
                        {detail.savesSupported && !readOnly && !gameDisabled && (
                          <button
                            type="button"
                            aria-label={dict.edit}
                            title={dict.edit}
                            disabled={busy}
                            onClick={() =>
                              setEditing({ turn: t.number, text: originalInput(t.number) })
                            }
                            className="rounded p-1 text-zinc-400 opacity-0 hover:text-zinc-800 focus-visible:opacity-100 group-hover:opacity-100 no-hover:opacity-100 disabled:opacity-0"
                          >
                            <PencilIcon />
                          </button>
                        )}
                      </div>
                    </div>
                  )
                )}
                {t.fallbackReason !== null ? (
                  <div
                    className={`notice notice-raw my-2 rounded-md border-l-4 px-3 py-2 text-sm ${noticeClass("warning")}`}
                    role="status"
                  >
                    {dict.rawNotice}
                    <div className="output mt-2 whitespace-pre-wrap">{t.rawOutput.trim()}</div>
                  </div>
                ) : (
                  <div className="output whitespace-pre-wrap leading-relaxed text-zinc-800">
                    {(t.styledOutput ?? t.rawOutput).trim()}
                  </div>
                )}
              </li>
            ))}
          </ol>

          {creating && (
            <div
              role="status"
              aria-live="polite"
              className="styling-progress flex items-center gap-2 text-sm text-zinc-500"
            >
              <SpinnerIcon />
              <span>{dict.creatingGame}</span>
            </div>
          )}

          {failed && (
            <p role="alert" className="error m-0 text-sm text-red-600">
              {messageFor(dict, new ApiError(500, detail.statusError ?? "start_failed"))}
            </p>
          )}

          {editPending !== null && !provisional && (
            <div
              role="status"
              aria-live="polite"
              className="edit-progress flex items-center gap-2 text-sm text-zinc-500"
            >
              <SpinnerIcon />
              <span>{dict.editInProgress}</span>
            </div>
          )}

          {busy && editPending === null && streaming && detail.stylingEnabled && !provisional && (
            <div
              role="status"
              aria-live="polite"
              className="styling-progress flex items-center gap-2 text-sm text-zinc-500"
            >
              <SpinnerIcon />
              <span>
                {dict.styling} · {dict.elapsedSeconds}: {elapsed}s
              </span>
            </div>
          )}

          {provisional !== null && provisional.length > 0 && (
            <div
              className="output provisional whitespace-pre-wrap italic text-zinc-500 opacity-70"
              aria-live="polite"
            >
              {provisional}
            </div>
          )}

          {notices.map((n, i) => (
            <div
              key={`${n.code}-${i}`}
              className={`notice notice-${n.severity} rounded-md border-l-4 px-3 py-2 text-sm ${noticeClass(n.severity)}`}
              role="status"
            >
              {noticeText(dict, n)}
            </div>
          ))}

          {alternatives.length > 0 && (
            <div
              role="group"
              aria-label={dict.alternatives}
              className="alternatives flex flex-col gap-2"
            >
              <p className="m-0 text-sm text-zinc-500">{dict.alternatives}</p>
              <div className="flex flex-wrap gap-2">
                {alternatives.map((a) => (
                  <button
                    key={a.command}
                    type="button"
                    onClick={() => void runInput(a.command, false, true)}
                    className="rounded-full border border-zinc-300 px-3 py-1 text-sm hover:bg-zinc-100"
                  >
                    {a.display || a.command}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error !== null && (
            <p role="alert" className="error m-0 text-sm text-red-600">
              {error}
            </p>
          )}
        </div>
      </div>

      {/* Las partidas archivadas ocultan el campo de entrada y el envío (add-session-archive, D3);
          las de juego deshabilitado lo muestran deshabilitado (disable-games-from-admin, D7). */}
      {!readOnly && (
        <form
          onSubmit={onSubmit}
          className="input-form shrink-0 border-t border-zinc-200 bg-white p-3"
        >
          <div className="mx-auto flex w-full max-w-3xl gap-2">
            <input
              aria-label={dict.inputPlaceholder}
              placeholder={dict.inputPlaceholder}
              value={input}
              disabled={inputLocked || gameDisabled}
              onChange={(e) => setInput(e.target.value)}
              className="flex-1 rounded-md border border-zinc-300 bg-zinc-100 px-3 py-2 text-zinc-900 placeholder:text-zinc-400 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={inputLocked || gameDisabled}
              className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-50 hover:bg-zinc-700 disabled:opacity-50"
            >
              {dict.send}
            </button>
          </div>
        </form>
      )}

      {restartPending && (
        <ConfirmDialog
          dict={dict}
          title={dict.restart}
          message={dict.restartWarning}
          onConfirm={() => {
            setRestartPending(false);
            void runInput(RESTART, true);
          }}
          onCancel={() => setRestartPending(false)}
        />
      )}

      {editWarning !== null && (
        <ConfirmDialog
          dict={dict}
          title={dict.edit}
          message={dict.editWarning}
          onConfirm={() => void confirmEdit(editWarning)}
          onCancel={() => setEditWarning(null)}
        />
      )}
    </section>
  );
}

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

/** Icono de panel lateral (mostrar), igual al de App.tsx (redesign-main-layout, D1). */
function PanelIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </svg>
  );
}

/** Icono de estilización (varita mágica; redesign-main-layout, D2). */
function StylingIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 3v4M3 5h4M6 17v4M4 19h4" />
      <path d="M13 3l2.5 6.5L22 12l-6.5 2.5L13 21l-2.5-6.5L4 12l6.5-2.5L13 3z" />
    </svg>
  );
}

/** Icono de normalización conversacional (prosa que converge en un comando; add-input-normalization, D9). */
function NormalizationIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 5h8M3 9h6M3 13h8" />
      <path d="M14 9h4" />
      <path d="M18 5l4 4-4 4" />
    </svg>
  );
}

/** Icono de streaming (línea de actividad; redesign-main-layout, D2). */
function StreamingIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
    </svg>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import {
  api,
  ApiError,
  streamTurn,
  type InputResult,
  type NoticeView,
  type SessionDetail,
  type TurnView,
} from "../api.js";
import type { Dict } from "../i18n.js";
import { ConfirmDialog } from "./ConfirmDialog.js";

const PLAYER_LANGUAGES = ["auto", "en", "es", "de", "fr", "it", "pt"] as const;
const RESTART = "/reiniciar";

interface Props {
  readonly dict: Dict;
  readonly sessionId: string;
  readonly onBack: () => void;
}

/** Mensaje de error al usuario. El texto escrito nunca se borra en un error. */
export function messageFor(dict: Dict, err: unknown): string {
  if (err instanceof ApiError && (err.status === 409 || err.code === "busy")) return dict.busy;
  return dict.errorGeneric;
}

function noticeText(dict: Dict, n: NoticeView): string {
  return `${dict.notice} (${n.activeTurn}): ${n.code}`;
}

/** Clases de Tailwind por severidad; `notice-<severidad>` se conserva como gancho de test. */
function noticeClass(severity: string): string {
  switch (severity) {
    case "error":
      return "border-red-500 bg-red-950 text-red-200";
    case "warning":
      return "border-amber-500 bg-amber-950 text-amber-100";
    default:
      return "border-zinc-600 bg-zinc-800 text-zinc-200";
  }
}

export function Conversation({ dict, sessionId, onBack }: Props) {
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [provisional, setProvisional] = useState<string | null>(null);
  const [alternatives, setAlternatives] = useState<readonly string[]>([]);
  const [notices, setNotices] = useState<readonly NoticeView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [restartPending, setRestartPending] = useState(false);
  const [editing, setEditing] = useState<{ turn: number; text: string } | null>(null);
  const [editWarning, setEditWarning] = useState<{ turn: number; text: string } | null>(null);
  const [streaming, setStreaming] = useState(false);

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

  async function runInput(text: string, confirmed = false): Promise<void> {
    setBusy(true);
    setError(null);
    setNotices([]);
    setAlternatives([]);
    try {
      if (streaming && !text.startsWith("/")) {
        let final: InputResult | null = null;
        let streamError: string | null = null;
        setProvisional("");
        await streamTurn(
          sessionId,
          text,
          {
            onToken: (t) => setProvisional((p) => (p ?? "") + t),
            onFinal: (r) => {
              final = r;
            },
            onError: (code) => {
              streamError = code;
            },
          },
          confirmed,
        );
        setProvisional(null);
        if (streamError !== null) throw new ApiError(409, streamError);
        if (final === null) throw new ApiError(0, "no_final");
        await applyResult(final);
      } else {
        await applyResult(await api.postTurn(sessionId, text, confirmed));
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

  async function confirmEdit(w: { turn: number; text: string }): Promise<void> {
    setEditWarning(null);
    setEditing(null);
    setBusy(true);
    setError(null);
    try {
      const res = await api.editTurn(sessionId, w.turn, w.text.trim());
      setNotices(res.notices);
      await reload();
    } catch (err) {
      setError(messageFor(dict, err));
    } finally {
      setBusy(false);
    }
  }

  async function changeSetting(settings: {
    playerLanguage?: string;
    stylingEnabled?: boolean;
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
      <p role="alert" className="m-auto text-sm text-red-400">
        {loadError}
      </p>
    );
  }

  if (!detail) {
    return (
      <p role="status" className="m-auto text-sm text-zinc-400">
        …
      </p>
    );
  }

  const originalInput = (turn: number): string =>
    detail.turns.find((t) => t.number === turn)?.input ?? "";

  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-label={detail.gameId}>
      <header className="flex items-center gap-3 border-b border-zinc-800 px-4 py-2">
        <button
          type="button"
          onClick={onBack}
          className="rounded-md border border-zinc-700 px-2 py-1 text-sm hover:bg-zinc-800"
        >
          {dict.back}
        </button>
        <span className="truncate text-sm font-medium text-zinc-200">{detail.gameId}</span>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
          <div className="settings flex flex-wrap items-center gap-4 text-sm text-zinc-400">
            <label className="flex items-center gap-2">
              {dict.playerLanguage}
              <select
                className="rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-zinc-100"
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
              <input
                type="checkbox"
                checked={detail.stylingEnabled}
                disabled={busy}
                onChange={(e) => void changeSetting({ stylingEnabled: e.target.checked })}
              />
              {dict.styling}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={streaming}
                onChange={(e) => setStreaming(e.target.checked)}
              />
              {dict.streaming}
            </label>
          </div>

          <ol className="m-0 flex list-none flex-col gap-4 p-0">
            {detail.turns.map((t: TurnView) => (
              <li key={t.number} className="turn border-b border-zinc-800 pb-4">
                {t.number > 0 && t.input && (
                  <p className="player flex flex-wrap items-baseline gap-2 text-zinc-100">
                    <span className="font-semibold">{t.input}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setEditing({ turn: t.number, text: originalInput(t.number) })}
                      className="text-xs text-zinc-400 underline-offset-2 hover:text-zinc-200 hover:underline disabled:opacity-50"
                    >
                      {dict.edit}
                    </button>
                  </p>
                )}
                {editing !== null && editing.turn === t.number && (
                  <form
                    aria-label={`${dict.edit} ${editing.turn}`}
                    className="mt-2 flex flex-col gap-2 sm:flex-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (editing.text.trim()) setEditWarning(editing);
                    }}
                  >
                    <textarea
                      aria-label={dict.edit}
                      value={editing.text}
                      onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                      className="min-h-16 flex-1 rounded-md border border-zinc-700 bg-zinc-800 px-3 py-2 text-zinc-100"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-md bg-zinc-100 px-3 py-1.5 text-sm font-medium text-zinc-900 disabled:opacity-50"
                      >
                        {dict.send}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(null)}
                        className="rounded-md border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800"
                      >
                        {dict.cancel}
                      </button>
                    </div>
                  </form>
                )}
                {t.fallbackReason !== null ? (
                  <div
                    className={`notice notice-raw my-2 rounded-md border-l-4 px-3 py-2 text-sm ${noticeClass("warning")}`}
                    role="status"
                  >
                    {dict.rawNotice}
                    <div className="output mt-2 whitespace-pre-wrap">{t.rawOutput}</div>
                  </div>
                ) : (
                  <div className="output whitespace-pre-wrap leading-relaxed text-zinc-200">
                    {t.styledOutput ?? t.rawOutput}
                  </div>
                )}
              </li>
            ))}
          </ol>

          {provisional !== null && (
            <div
              className="output provisional whitespace-pre-wrap italic text-zinc-400 opacity-70"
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
              <p className="m-0 text-sm text-zinc-400">{dict.alternatives}</p>
              <div className="flex flex-wrap gap-2">
                {alternatives.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => void runInput(a)}
                    className="rounded-full border border-zinc-700 px-3 py-1 text-sm hover:bg-zinc-800"
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error !== null && (
            <p role="alert" className="error m-0 text-sm text-red-400">
              {error}
            </p>
          )}
        </div>
      </div>

      <form
        onSubmit={onSubmit}
        className="input-form shrink-0 border-t border-zinc-800 bg-zinc-900 p-3"
      >
        <div className="mx-auto flex w-full max-w-3xl gap-2">
          <input
            aria-label={dict.inputPlaceholder}
            placeholder={dict.inputPlaceholder}
            value={input}
            disabled={busy}
            onChange={(e) => setInput(e.target.value)}
            className="flex-1 rounded-md border border-zinc-700 bg-zinc-800 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-white disabled:opacity-50"
          >
            {dict.send}
          </button>
        </div>
      </form>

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

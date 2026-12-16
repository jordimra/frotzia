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

  if (!detail) {
    return <p role={loadError ? "alert" : "status"}>{loadError ?? "…"}</p>;
  }

  const originalInput = (turn: number): string =>
    detail.turns.find((t) => t.number === turn)?.input ?? "";

  return (
    <section className="conversation" aria-label={detail.gameId}>
      <header>
        <button type="button" onClick={onBack}>
          {dict.back}
        </button>
      </header>

      <div className="settings">
        <label>
          {dict.playerLanguage}{" "}
          <select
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
        </label>{" "}
        <label>
          <input
            type="checkbox"
            checked={detail.stylingEnabled}
            disabled={busy}
            onChange={(e) => void changeSetting({ stylingEnabled: e.target.checked })}
          />{" "}
          {dict.styling}
        </label>{" "}
        <label>
          <input
            type="checkbox"
            checked={streaming}
            onChange={(e) => setStreaming(e.target.checked)}
          />{" "}
          {dict.streaming}
        </label>
      </div>

      <ol className="turns">
        {detail.turns.map((t: TurnView) => (
          <li key={t.number} className="turn">
            {t.number > 0 && t.input && (
              <p className="player">
                <span>{t.input}</span>{" "}
                {t.number > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setEditing({ turn: t.number, text: originalInput(t.number) })}
                  >
                    {dict.edit}
                  </button>
                )}
              </p>
            )}
            {editing !== null && editing.turn === t.number && (
              <form
                aria-label={`${dict.edit} ${editing.turn}`}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (editing.text.trim()) setEditWarning(editing);
                }}
              >
                <textarea
                  aria-label={dict.edit}
                  value={editing.text}
                  onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                />
                <button type="submit" disabled={busy}>
                  {dict.send}
                </button>
                <button type="button" onClick={() => setEditing(null)}>
                  {dict.cancel}
                </button>
              </form>
            )}
            {t.fallbackReason !== null ? (
              <div className="notice notice-raw" role="status">
                {dict.rawNotice}
                <div className="output">{t.rawOutput}</div>
              </div>
            ) : (
              <div className="output">{t.styledOutput ?? t.rawOutput}</div>
            )}
          </li>
        ))}
      </ol>

      {provisional !== null && (
        <div className="output provisional" aria-live="polite">
          {provisional}
        </div>
      )}

      {notices.map((n, i) => (
        <div key={`${n.code}-${i}`} className={`notice notice-${n.severity}`} role="status">
          {noticeText(dict, n)}
        </div>
      ))}

      {alternatives.length > 0 && (
        <div role="group" aria-label={dict.alternatives} className="alternatives">
          <p>{dict.alternatives}</p>
          {alternatives.map((a) => (
            <button key={a} type="button" onClick={() => void runInput(a)}>
              {a}
            </button>
          ))}
        </div>
      )}

      {error !== null && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      <form onSubmit={onSubmit} className="input-form">
        <input
          aria-label={dict.inputPlaceholder}
          placeholder={dict.inputPlaceholder}
          value={input}
          disabled={busy}
          onChange={(e) => setInput(e.target.value)}
        />
        <button type="submit" disabled={busy}>
          {dict.send}
        </button>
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

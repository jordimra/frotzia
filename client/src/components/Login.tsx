import { useState, type FormEvent } from "react";
import type { Dict } from "../i18n.js";

interface Props {
  /** Métodos activos según el servidor; null mientras se consultan. */
  readonly methods: readonly string[] | null;
  /** El servidor no respondió: se muestra el aviso y el reintento. */
  readonly serverDown: boolean;
  /** Mensaje traducido del último error de login (?authError=...), o null. */
  readonly error: string | null;
  readonly dict: Dict;
  readonly onRetry: () => void;
  readonly onDevLogin: (name: string) => void;
}

/** Solo muestra los métodos que el servidor declara activos (add-local-dev-onboarding). */
export function Login({ methods, serverDown, error, dict, onRetry, onDevLogin }: Props) {
  const [name, setName] = useState("");

  function submit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    if (name.trim() !== "") onDevLogin(name);
  }

  return (
    <section className="login">
      <h1>frotzia</h1>
      {serverDown ? (
        <>
          <p role="alert" className="error">
            {dict.serverUnavailable}
          </p>
          <button type="button" onClick={onRetry}>
            {dict.retry}
          </button>
        </>
      ) : methods === null ? (
        <p role="status">…</p>
      ) : (
        <>
          {error !== null && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {methods.length === 0 && <p>{dict.loginNoMethods}</p>}
          {methods.includes("google") && (
            <p>
              <a href="/auth/google/login">{dict.loginGoogle}</a>
            </p>
          )}
          {methods.includes("github") && (
            <p>
              <a href="/auth/github/login">{dict.loginGithub}</a>
            </p>
          )}
          {methods.includes("dev") && (
            <form onSubmit={submit} className="dev-login">
              <label>
                {dict.loginDevLabel}{" "}
                <input
                  value={name}
                  maxLength={32}
                  autoComplete="username"
                  onChange={(e) => setName(e.target.value)}
                />
              </label>{" "}
              <button type="submit" disabled={name.trim() === ""}>
                {dict.loginDevSubmit}
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
}

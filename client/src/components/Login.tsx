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

const linkClass =
  "flex w-full items-center justify-center rounded-md border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-100 no-underline hover:bg-zinc-700";

/** Solo muestra los métodos que el servidor declara activos (add-local-dev-onboarding). */
export function Login({ methods, serverDown, error, dict, onRetry, onDevLogin }: Props) {
  const [name, setName] = useState("");

  function submit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    if (name.trim() !== "") onDevLogin(name);
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-zinc-900 p-4 text-zinc-100">
      <section className="login flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-6 shadow-xl">
        <h1 className="m-0 text-center text-xl font-semibold tracking-tight">frotzia</h1>
        {serverDown ? (
          <>
            <p role="alert" className="m-0 text-center text-sm text-red-400">
              {dict.serverUnavailable}
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="rounded-md bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-900 hover:bg-white"
            >
              {dict.retry}
            </button>
          </>
        ) : methods === null ? (
          <p role="status" className="m-0 text-center text-sm text-zinc-400">
            …
          </p>
        ) : (
          <>
            {error !== null && (
              <p role="alert" className="m-0 text-sm text-red-400">
                {error}
              </p>
            )}
            {methods.length === 0 && (
              <p className="m-0 text-sm text-zinc-400">{dict.loginNoMethods}</p>
            )}
            {methods.includes("google") && (
              <a href="/auth/google/login" className={linkClass}>
                {dict.loginGoogle}
              </a>
            )}
            {methods.includes("github") && (
              <a href="/auth/github/login" className={linkClass}>
                {dict.loginGithub}
              </a>
            )}
            {methods.includes("dev") && (
              <form onSubmit={submit} className="dev-login flex flex-col gap-2">
                <label className="flex flex-col gap-1 text-sm text-zinc-300">
                  {dict.loginDevLabel}
                  <input
                    value={name}
                    maxLength={32}
                    autoComplete="username"
                    onChange={(e) => setName(e.target.value)}
                    className="rounded-md border border-zinc-700 bg-zinc-800 px-3 py-2 text-zinc-100"
                  />
                </label>
                <button
                  type="submit"
                  disabled={name.trim() === ""}
                  className="rounded-md bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-900 hover:bg-white disabled:opacity-50"
                >
                  {dict.loginDevSubmit}
                </button>
              </form>
            )}
          </>
        )}
      </section>
    </main>
  );
}

import { useState, type FormEvent } from "react";
import type { Dict } from "../i18n.js";
import frotziaLogo from "../assets/frotzia.svg";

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
  "flex w-full items-center justify-center rounded-md border border-zinc-300 bg-zinc-100 px-4 py-2.5 text-sm font-medium text-zinc-900 no-underline hover:bg-zinc-700";

/** Solo muestra los métodos que el servidor declara activos (add-local-dev-onboarding). */
export function Login({ methods, serverDown, error, dict, onRetry, onDevLogin }: Props) {
  const [name, setName] = useState("");

  function submit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    if (name.trim() !== "") onDevLogin(name);
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-white p-4 text-zinc-900">
      <section className="login flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-zinc-200 bg-zinc-50 p-6 shadow-xl">
        {/* Logotipo (mismo asset que la ventana inicial y el favicon) encima del título. */}
        <img src={frotziaLogo} alt="" className="mx-auto h-24 w-auto" />
        <h1 className="m-0 text-center text-xl font-semibold tracking-tight">frotzia</h1>
        {serverDown ? (
          <>
            <p role="alert" className="m-0 text-center text-sm text-red-600">
              {dict.serverUnavailable}
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-50 hover:bg-zinc-700"
            >
              {dict.retry}
            </button>
          </>
        ) : methods === null ? (
          <p role="status" className="m-0 text-center text-sm text-zinc-500">
            …
          </p>
        ) : (
          <>
            {error !== null && (
              <p role="alert" className="m-0 text-sm text-red-600">
                {error}
              </p>
            )}
            {methods.length === 0 && (
              <p className="m-0 text-sm text-zinc-500">{dict.loginNoMethods}</p>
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
                <label className="flex flex-col gap-1 text-sm text-zinc-700">
                  {dict.loginDevLabel}
                  <input
                    value={name}
                    maxLength={32}
                    autoComplete="username"
                    onChange={(e) => setName(e.target.value)}
                    className="rounded-md border border-zinc-300 bg-zinc-100 px-3 py-2 text-zinc-900"
                  />
                </label>
                <button
                  type="submit"
                  disabled={name.trim() === ""}
                  className="rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-50 hover:bg-zinc-700 disabled:opacity-50"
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

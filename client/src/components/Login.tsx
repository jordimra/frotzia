import type { Dict } from "../i18n.js";

interface Props {
  readonly dict: Dict;
}

export function Login({ dict }: Props) {
  return (
    <section className="login">
      <h1>frotzia</h1>
      <p>
        <a href="/auth/google/login">{dict.loginGoogle}</a>
      </p>
      <p>
        <a href="/auth/github/login">{dict.loginGithub}</a>
      </p>
    </section>
  );
}

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Login } from "./Login.js";
import { dictFor } from "../i18n.js";

const dict = dictFor("en");
afterEach(cleanup);

function renderLogin(over: Partial<Parameters<typeof Login>[0]> = {}) {
  const props = {
    methods: ["google", "github"],
    serverDown: false,
    error: null,
    dict,
    onRetry: vi.fn(),
    onDevLogin: vi.fn(),
    ...over,
  };
  render(<Login {...props} />);
  return props;
}

describe("Login: métodos según el servidor (5.1)", () => {
  it("solo GitHub activo: muestra únicamente la opción de GitHub", () => {
    renderLogin({ methods: ["github"] });
    expect(screen.getByRole("link", { name: "Sign in with GitHub" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Sign in with Google" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("login de desarrollo: campo de nombre y envío con el nombre escrito", () => {
    const props = renderLogin({ methods: ["dev"] });
    expect(screen.queryByRole("link")).toBeNull();
    const button = screen.getByRole("button", { name: "Enter" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  ana " } });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(props.onDevLogin).toHaveBeenCalledWith("  ana ");
  });

  it("sin ningún método muestra el aviso de configuración", () => {
    renderLogin({ methods: [] });
    expect(screen.getByText("No sign-in method is configured on this server.")).toBeTruthy();
  });
});

describe("Login: logotipo", () => {
  it("muestra el logotipo encima del título", () => {
    renderLogin();
    // El SVG se importa como módulo (URL con hash en el build).
    const logo = Array.from(document.querySelectorAll("img")).find((img) =>
      img.getAttribute("src")?.endsWith("frotzia.svg"),
    );
    expect(logo).toBeTruthy();
    // Encima del título «frotzia»: el encabezado lo sigue en el DOM.
    const heading = screen.getByRole("heading", { level: 1, name: "frotzia" });
    expect(logo!.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("Login: servidor no disponible (5.2)", () => {
  it("muestra el aviso y reintentar, y no muestra botones de proveedor", () => {
    const props = renderLogin({ serverDown: true, methods: null });
    expect(screen.getByRole("alert").textContent).toBe("The server cannot be reached right now.");
    expect(screen.queryByRole("link")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(props.onRetry).toHaveBeenCalledOnce();
  });
});

describe("Login: errores del flujo OAuth (5.3)", () => {
  it("muestra el mensaje traducido del error recibido", () => {
    renderLogin({ error: dict.authErrorProviderDisabled });
    expect(screen.getByRole("alert").textContent).toBe(
      "That sign-in method is not configured on the server.",
    );
  });
});

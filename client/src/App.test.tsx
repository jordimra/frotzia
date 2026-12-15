import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, setCsrfToken } from "./api.js";
import { App } from "./App.js";

vi.mock("./api.js", async () => {
  const actual = await vi.importActual<typeof import("./api.js")>("./api.js");
  return {
    ...actual,
    setCsrfToken: vi.fn(),
    api: {
      me: vi.fn(),
      setUiLanguage: vi.fn(),
      logout: vi.fn(),
      listGames: vi.fn(),
      listSessions: vi.fn(),
      createSession: vi.fn(),
      deleteSession: vi.fn(),
    },
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const me = {
  id: "u1",
  provider: "google",
  name: "Ana",
  email: "a@x",
  uiLanguage: "de",
  isAdmin: false,
  csrfToken: "tok",
};

describe("App: idioma de la interfaz (11.5)", () => {
  it("los textos de la interfaz se muestran en el uiLanguage del usuario", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [{ id: "advent", title: "Advent" }] });
    render(<App />);
    expect(await screen.findByText("Du hast noch keine Spiele.")).toBeTruthy();
    expect(setCsrfToken).toHaveBeenCalledWith("tok");
  });

  it("cambiar el idioma llama a PATCH /me/language y actualiza la interfaz", async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.listSessions).mockResolvedValue({ sessions: [] });
    vi.mocked(api.listGames).mockResolvedValue({ games: [] });
    vi.mocked(api.setUiLanguage).mockResolvedValue({ uiLanguage: "fr" });
    render(<App />);
    await screen.findByText("Du hast noch keine Spiele.");
    fireEvent.change(screen.getByLabelText("Oberflächensprache"), { target: { value: "fr" } });
    await waitFor(() => expect(api.setUiLanguage).toHaveBeenCalledWith("fr"));
    expect(await screen.findByText("Tu n’as encore aucune partie.")).toBeTruthy();
  });
});

describe("App: sesión", () => {
  it("sin sesión muestra el acceso con los proveedores OAuth", async () => {
    vi.mocked(api.me).mockRejectedValue(new Error("401"));
    render(<App />);
    const link = await screen.findByRole("link", { name: "Sign in with Google" });
    expect(link.getAttribute("href")).toBe("/auth/google/login");
  });
});

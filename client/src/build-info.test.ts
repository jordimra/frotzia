import { describe, expect, it } from "vitest";
import { APP_VERSION, BUILD_ID } from "./build-info.js";

describe("build-info (versión y build inyectados en el bundle)", () => {
  it("la versión inyectada proviene de server/src/version.ts", () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("el build inyectado es la marca temporal local del bundle (aaaammdd.hhmm)", () => {
    expect(BUILD_ID).toMatch(/^\d{8}\.\d{4}$/);
    // La marca reconstruida como hora local cae dentro del margen de la ejecución del test:
    // si se inyectara UTC, en una zona con desfase (p. ej. Europe/Madrid) la diferencia sería
    // de horas y el test fallaría.
    const m = /^(\d{4})(\d{2})(\d{2})\.(\d{2})(\d{2})$/.exec(BUILD_ID ?? "");
    expect(m).not.toBeNull();
    const parsed = new Date(
      Number(m?.[1]),
      Number(m?.[2]) - 1,
      Number(m?.[3]),
      Number(m?.[4]),
      Number(m?.[5]),
    ).getTime();
    expect(Math.abs(Date.now() - parsed)).toBeLessThan(5 * 60_000);
  });
});

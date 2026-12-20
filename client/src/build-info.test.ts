import { describe, expect, it } from "vitest";
import { APP_VERSION, BUILD_ID } from "./build-info.js";

describe("build-info (versión y build inyectados en el bundle)", () => {
  it("la versión inyectada proviene de server/src/version.ts", () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("el build inyectado es la marca temporal UTC del bundle (aaaammdd.hhmm)", () => {
    expect(BUILD_ID).toMatch(/^\d{8}\.\d{4}$/);
  });
});

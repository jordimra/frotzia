import { describe, it } from "vitest";
import {
  authProvidersSchema,
  meSchema,
  uiLanguageResultSchema,
  type AuthProvidersView,
  type MeView,
  type UiLanguageResult,
} from "../src/index.js";
import { expectAccepts, expectParity, expectRejects } from "./helpers.js";

describe("meSchema", () => {
  const valid: MeView = {
    id: "u1",
    provider: "google",
    name: "Ana",
    email: "ana@example.com",
    uiLanguage: "es",
    isAdmin: false,
    csrfToken: "tok",
  };

  it("acepta la vista real y rechaza campos requeridos ausentes", () => {
    expectParity(meSchema, valid, [
      "id",
      "provider",
      "name",
      "email",
      "uiLanguage",
      "isAdmin",
      "csrfToken",
    ]);
  });

  it("rechaza tipos erróneos", () => {
    expectRejects(meSchema, { ...valid, id: 1 }, "id numérico");
    expectRejects(meSchema, { ...valid, isAdmin: "yes" }, "isAdmin no booleano");
  });

  it("acepta name y email nulos (usuario sin nombre ni email declarados)", () => {
    expectAccepts(meSchema, { ...valid, name: null, email: null }, "name/email nulos");
  });
});

describe("authProvidersSchema", () => {
  const valid: AuthProvidersView = { methods: ["google", "github"] };

  it("acepta el listado real y rechaza formas inválidas", () => {
    expectParity(authProvidersSchema, valid, ["methods"]);
    expectRejects(authProvidersSchema, { methods: "google" }, "methods no array");
    expectRejects(authProvidersSchema, { methods: [1] }, "methods con elementos no string");
    expectAccepts(authProvidersSchema, { methods: [] }, "sin métodos activos");
  });
});

describe("uiLanguageResultSchema", () => {
  const valid: UiLanguageResult = { uiLanguage: "en" };

  it("acepta el resultado real y rechaza formas inválidas", () => {
    expectParity(uiLanguageResultSchema, valid, ["uiLanguage"]);
    expectRejects(uiLanguageResultSchema, { uiLanguage: 5 }, "uiLanguage numérico");
  });
});

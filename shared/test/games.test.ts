import { describe, it } from "vitest";
import {
  gameDescriptionResultSchema,
  gameDetailSchema,
  gameDisabledResultSchema,
  gameIntroInputsResultSchema,
  gameItemSchema,
  gameLanguageUpdateSchema,
  gamesListViewSchema,
  type GameDescriptionResult,
  type GameDetail,
  type GameDisabledResult,
  type GameIntroInputsResult,
  type GameItem,
  type GameLanguageUpdate,
  type GamesListView,
} from "../src/index.js";
import { expectAccepts, expectParity, expectRejects } from "./helpers.js";

describe("gameItemSchema", () => {
  const valid: GameItem = {
    id: "advent",
    title: "Adventure",
    savesSupported: true,
    version: 3,
    release: 8,
    gameLanguage: null,
    languageStatus: "pending",
    saveVerb: "save",
  };

  it("acepta el item real y rechaza campos requeridos ausentes", () => {
    expectParity(gameItemSchema, valid, [
      "id",
      "title",
      "savesSupported",
      "version",
      "release",
      "gameLanguage",
      "languageStatus",
      "saveVerb",
    ]);
  });

  it("rechaza tipos erróneos", () => {
    expectRejects(gameItemSchema, { ...valid, version: "3" }, "version string");
    expectRejects(
      gameItemSchema,
      { ...valid, savesSupported: "yes" },
      "savesSupported no booleano",
    );
    expectRejects(gameItemSchema, { ...valid, gameLanguage: 5 }, "gameLanguage numérico");
  });

  it("acepta los campos del manifiesto y el flag de administración", () => {
    expectAccepts(
      gameItemSchema,
      { ...valid, description: "Un clásico", introInputs: ["open mailbox", ""] },
      "description e introInputs declarados",
    );
    expectAccepts(gameItemSchema, { ...valid, gameLanguage: "en" }, "gameLanguage fijado");
    expectAccepts(gameItemSchema, { ...valid, disabled: true }, "flag disabled (listado admin)");
  });

  it("rechaza introInputs con elementos no string", () => {
    expectRejects(gameItemSchema, { ...valid, introInputs: [1] }, "introInputs no string");
  });
});

describe("gameDetailSchema", () => {
  const valid: GameDetail = {
    id: "advent",
    title: "Adventure",
    version: 3,
    release: 8,
    savesSupported: true,
    gameLanguage: null,
  };

  it("acepta el detalle real y rechaza campos requeridos ausentes", () => {
    expectParity(gameDetailSchema, valid, [
      "id",
      "title",
      "version",
      "release",
      "savesSupported",
      "gameLanguage",
    ]);
    expectRejects(gameDetailSchema, { ...valid, release: "8" }, "release string");
    expectAccepts(gameDetailSchema, { ...valid, description: "Un clásico" }, "con description");
  });
});

describe("gamesListViewSchema", () => {
  const valid: GamesListView = {
    games: [
      {
        id: "advent",
        title: "Adventure",
        savesSupported: true,
        version: 3,
        release: 8,
        gameLanguage: null,
        languageStatus: "pending",
        saveVerb: "save",
      },
    ],
  };

  it("acepta el listado real y rechaza formas inválidas", () => {
    expectParity(gamesListViewSchema, valid, ["games"]);
    expectRejects(gamesListViewSchema, { games: "advent" }, "games no array");
    expectRejects(gamesListViewSchema, { games: [{ id: "advent" }] }, "item incompleto");
  });
});

describe("gameLanguageUpdateSchema", () => {
  const valid: GameLanguageUpdate = {
    gameId: "advent",
    gameLanguage: { code: "en", confidence: 1, source: "manual" },
    saveVerb: "save",
  };

  it("acepta el resultado real y rechaza campos requeridos ausentes", () => {
    expectParity(gameLanguageUpdateSchema, valid, ["gameId", "gameLanguage", "saveVerb"]);
    expectRejects(
      gameLanguageUpdateSchema,
      { ...valid, gameLanguage: { code: "en", confidence: "1", source: "manual" } },
      "confidence string",
    );
    expectAccepts(
      gameLanguageUpdateSchema,
      { ...valid, gameLanguage: { code: null, confidence: 0, source: "auto" } },
      "idioma aún no determinado",
    );
  });
});

describe("resultados de curaduría y administración de juegos", () => {
  it("gameDescriptionResultSchema", () => {
    const valid: GameDescriptionResult = { gameId: "advent", description: "Un clásico" };
    expectParity(gameDescriptionResultSchema, valid, ["gameId", "description"]);
    expectRejects(gameDescriptionResultSchema, { gameId: "advent" }, "description ausente");
    expectAccepts(
      gameDescriptionResultSchema,
      { gameId: "advent", description: null },
      "declaración retirada",
    );
  });

  it("gameIntroInputsResultSchema", () => {
    const valid: GameIntroInputsResult = { gameId: "advent", introInputs: ["open mailbox"] };
    expectParity(gameIntroInputsResultSchema, valid, ["gameId", "introInputs"]);
    expectRejects(gameIntroInputsResultSchema, { gameId: "advent" }, "introInputs ausente");
    expectAccepts(
      gameIntroInputsResultSchema,
      { gameId: "advent", introInputs: null },
      "declaraciones retiradas",
    );
    expectRejects(
      gameIntroInputsResultSchema,
      { gameId: "advent", introInputs: [1] },
      "introInputs no string",
    );
  });

  it("gameDisabledResultSchema", () => {
    const valid: GameDisabledResult = { gameId: "advent", disabled: true };
    expectParity(gameDisabledResultSchema, valid, ["gameId", "disabled"]);
    expectRejects(
      gameDisabledResultSchema,
      { gameId: "advent", disabled: "yes" },
      "disabled no booleano",
    );
  });
});

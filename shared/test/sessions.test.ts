import { describe, it } from "vitest";
import {
  archivedResultSchema,
  clarifyResultSchema,
  editResultSchema,
  editOutcomeSchema,
  errorNoticesSchema,
  inputResultSchema,
  introFinalSchema,
  metaResultSchema,
  noticeViewSchema,
  saveImportResultSchema,
  sessionCreatedSchema,
  sessionDetailSchema,
  sessionSearchResultSchema,
  sessionSearchResultsSchema,
  sessionSettingsPatchSchema,
  sessionStatusSchema,
  sessionSummarySchema,
  sessionsListViewSchema,
  titleResultSchema,
  turnBodySchema,
  turnFailureSchema,
  turnResultSchema,
  turnViewSchema,
  type ArchivedResult,
  type AlternativeOption,
  type ClarifyResult,
  type EditOutcome,
  type EditResult,
  type EditTurn,
  type ErrorNotices,
  type IntroFinal,
  type MetaResult,
  type NoticeView,
  type SaveImportResult,
  type SessionCreated,
  type SessionDetail,
  type SessionSearchResult,
  type SessionSearchResultsView,
  type SessionSettingsPatch,
  type SessionSummary,
  type SessionsListView,
  type TitleResult,
  type TurnFailure,
  type TurnResult,
  type TurnView,
} from "../src/index.js";
import { expectAccepts, expectParity, expectRejects } from "./helpers.js";

const notice: NoticeView = { code: "raw_output", severity: "warning", activeTurn: 2 };

describe("noticeViewSchema", () => {
  it("acepta el aviso real y rechaza severidades o campos inválidos", () => {
    expectParity(noticeViewSchema, notice, ["code", "severity", "activeTurn"]);
    expectRejects(
      noticeViewSchema,
      { ...notice, severity: "critical" },
      "severidad fuera del enum",
    );
    expectRejects(noticeViewSchema, { ...notice, activeTurn: "2" }, "activeTurn string");
    expectAccepts(noticeViewSchema, { ...notice, severity: "info" }, "severidad info");
    expectAccepts(noticeViewSchema, { ...notice, severity: "error" }, "severidad error");
  });
});

describe("turnViewSchema", () => {
  const valid: TurnView = {
    number: 1,
    input: "look",
    command: "look",
    rawOutput: "You are in a brick building.",
    styledOutput: null,
    fallbackReason: null,
  };

  it("acepta el turno real y rechaza campos requeridos ausentes", () => {
    expectParity(turnViewSchema, valid, [
      "number",
      "input",
      "command",
      "rawOutput",
      "styledOutput",
      "fallbackReason",
    ]);
  });

  it("rechaza tipos erróneos", () => {
    expectRejects(turnViewSchema, { ...valid, number: "1" }, "number string");
    expectRejects(turnViewSchema, { ...valid, styledOutput: 5 }, "styledOutput numérico");
    expectRejects(turnViewSchema, { ...valid, fallbackReason: 5 }, "fallbackReason numérico");
  });

  it("acepta salida estilizada y motivo de fallback presentes", () => {
    expectAccepts(
      turnViewSchema,
      { ...valid, styledOutput: "Estás en un edificio.", fallbackReason: "validation_failed" },
      "con estilización y fallback",
    );
  });
});

describe("sessionSummarySchema", () => {
  const valid: SessionSummary = {
    id: "s1",
    gameId: "advent",
    title: "Partida 1",
    activeTurn: 3,
    lastActivityAt: "2026-01-01T00:00:00.000Z",
    pinned: false,
    archived: false,
    continuable: true,
    readOnly: false,
    savesSupported: true,
  };

  it("acepta el resumen real y rechaza campos requeridos ausentes", () => {
    expectParity(sessionSummarySchema, valid, [
      "id",
      "gameId",
      "title",
      "activeTurn",
      "lastActivityAt",
      "pinned",
      "archived",
      "continuable",
      "readOnly",
      "savesSupported",
    ]);
  });

  it("rechaza tipos erróneos", () => {
    expectRejects(sessionSummarySchema, { ...valid, activeTurn: "3" }, "activeTurn string");
    expectRejects(sessionSummarySchema, { ...valid, pinned: "yes" }, "pinned no booleano");
  });
});

describe("sessionSearchResultSchema", () => {
  const valid: SessionSearchResult = {
    id: "s1",
    gameId: "advent",
    title: "Partida 1",
    lastActivityAt: "2026-01-01T00:00:00.000Z",
  };

  it("acepta la coincidencia real y rechaza campos requeridos ausentes", () => {
    expectParity(sessionSearchResultSchema, valid, ["id", "gameId", "title", "lastActivityAt"]);
    expectAccepts(
      sessionSearchResultSchema,
      { ...valid, excerpt: "You are in a brick building." },
      "con extracto de turno",
    );
    expectRejects(sessionSearchResultSchema, { ...valid, excerpt: 5 }, "excerpt numérico");
  });
});

describe("sessionDetailSchema", () => {
  const valid: SessionDetail = {
    id: "s1",
    gameId: "advent",
    playerLanguage: "es",
    gameLanguage: "auto",
    effectiveGameLanguage: null,
    stylingEnabled: true,
    normalizationEnabled: true,
    savesSupported: true,
    readOnly: false,
    finished: false,
    status: "ready",
    activeTurn: 3,
    turns: [
      {
        number: 0,
        input: "",
        command: "",
        rawOutput: "West of House",
        styledOutput: null,
        fallbackReason: null,
      },
    ],
  };

  it("acepta el detalle real y rechaza campos requeridos ausentes", () => {
    expectParity(sessionDetailSchema, valid, [
      "id",
      "gameId",
      "playerLanguage",
      "gameLanguage",
      "effectiveGameLanguage",
      "stylingEnabled",
      "normalizationEnabled",
      "savesSupported",
      "readOnly",
      "finished",
      "status",
      "activeTurn",
      "turns",
    ]);
  });

  it("rechaza estados y tipos erróneos", () => {
    expectRejects(sessionDetailSchema, { ...valid, status: "broken" }, "status fuera del enum");
    expectRejects(sessionDetailSchema, { ...valid, turns: "nope" }, "turns no array");
    expectRejects(sessionDetailSchema, { ...valid, effectiveGameLanguage: 5 }, "idioma numérico");
  });

  it("acepta partida fallida con código y partida en preparación", () => {
    expectAccepts(
      sessionDetailSchema,
      { ...valid, status: "failed", statusError: "intro_not_reached" },
      "failed con statusError",
    );
    expectAccepts(
      sessionDetailSchema,
      { ...valid, status: "creating", turns: [] },
      "creating sin turnos",
    );
  });
});

describe("sessionStatusSchema", () => {
  it("solo acepta los tres estados de preparación", () => {
    expectAccepts(sessionStatusSchema, "creating", "creating");
    expectAccepts(sessionStatusSchema, "ready", "ready");
    expectAccepts(sessionStatusSchema, "failed", "failed");
    expectRejects(sessionStatusSchema, "pending", "estado inexistente");
  });
});

describe("sessionCreatedSchema", () => {
  const valid: SessionCreated = {
    id: "s1",
    gameId: "advent",
    playerLanguage: "es",
    gameLanguage: "auto",
    stylingEnabled: true,
    normalizationEnabled: true,
    savesSupported: true,
  };

  it("acepta la respuesta real y rechaza campos requeridos ausentes", () => {
    expectParity(sessionCreatedSchema, valid, [
      "id",
      "gameId",
      "playerLanguage",
      "gameLanguage",
      "stylingEnabled",
      "normalizationEnabled",
      "savesSupported",
    ]);
    expectRejects(sessionCreatedSchema, { ...valid, stylingEnabled: "yes" }, "no booleano");
  });
});

describe("sessionSettingsPatchSchema", () => {
  it("acepta el parche vacío y campos opcionales, y rechaza tipos erróneos", () => {
    const valid: SessionSettingsPatch = { stylingEnabled: false, pinned: true };
    expectAccepts(sessionSettingsPatchSchema, {}, "parche vacío");
    expectAccepts(sessionSettingsPatchSchema, valid, "con campos opcionales");
    expectRejects(sessionSettingsPatchSchema, { playerLanguage: 5 }, "playerLanguage numérico");
    expectRejects(sessionSettingsPatchSchema, { gameLanguage: 5 }, "gameLanguage numérico");
    expectAccepts(
      sessionSettingsPatchSchema,
      { gameLanguage: null },
      "gameLanguage null (releer efectivo)",
    );
  });
});

describe("resultados triviales de partida", () => {
  it("archivedResultSchema", () => {
    const valid: ArchivedResult = { archived: true };
    expectParity(archivedResultSchema, valid, ["archived"]);
    expectRejects(archivedResultSchema, { archived: "yes" }, "archived no booleano");
  });

  it("titleResultSchema", () => {
    const valid: TitleResult = { title: "La aventura" };
    expectParity(titleResultSchema, valid, ["title"]);
    expectRejects(titleResultSchema, { title: 5 }, "title numérico");
  });

  it("saveImportResultSchema", () => {
    const valid: SaveImportResult = { restored: true };
    expectAccepts(saveImportResultSchema, valid, "restored true");
    expectRejects(saveImportResultSchema, { restored: false }, "restored false");
    expectRejects(saveImportResultSchema, {}, "restored ausente");
  });
});

describe("listados de partidas", () => {
  const summary: SessionSummary = {
    id: "s1",
    gameId: "advent",
    title: "Partida 1",
    activeTurn: 0,
    lastActivityAt: "2026-01-01T00:00:00.000Z",
    pinned: false,
    archived: false,
    continuable: true,
    readOnly: false,
    savesSupported: true,
  };

  it("sessionsListViewSchema", () => {
    const valid: SessionsListView = { sessions: [summary] };
    expectParity(sessionsListViewSchema, valid, ["sessions"]);
    expectRejects(sessionsListViewSchema, { sessions: [{}] }, "resumen incompleto");
  });

  it("sessionSearchResultsSchema", () => {
    const valid: SessionSearchResultsView = { results: [] };
    expectParity(sessionSearchResultsSchema, valid, ["results"]);
    expectRejects(
      sessionSearchResultsSchema,
      { results: [{ id: "s1" }] },
      "coincidencia incompleta",
    );
  });
});

describe("turnResultSchema", () => {
  const valid: TurnResult = {
    kind: "turn",
    ok: true,
    turnNumber: 3,
    rawOutput: "Taken.",
    styledOutput: "Cogido.",
    fallbackReason: null,
    notices: [notice],
  };

  it("acepta el resultado real y rechaza campos requeridos ausentes", () => {
    expectParity(turnResultSchema, valid, [
      "kind",
      "ok",
      "turnNumber",
      "rawOutput",
      "styledOutput",
      "fallbackReason",
      "notices",
    ]);
  });

  it("rechaza kind/ok fuera de los literales y tipos erróneos", () => {
    expectRejects(turnResultSchema, { ...valid, kind: "meta" }, "kind meta");
    expectRejects(turnResultSchema, { ...valid, ok: false }, "ok false (rama de fallo)");
    expectRejects(turnResultSchema, { ...valid, turnNumber: "3" }, "turnNumber string");
    expectRejects(turnResultSchema, { ...valid, notices: "nope" }, "notices no array");
  });

  it("acepta avisos vacíos y fallback presente", () => {
    expectAccepts(
      turnResultSchema,
      { ...valid, notices: [], fallbackReason: "provider_unavailable" },
      "sin avisos y con fallback",
    );
  });
});

describe("turnFailureSchema", () => {
  const valid: TurnFailure = {
    kind: "turn",
    ok: false,
    error: "interpreter_failed",
    reason: "interpreter_failed",
    notices: [],
  };

  it("acepta el cuerpo de fallo real y rechaza campos requeridos ausentes", () => {
    expectParity(turnFailureSchema, valid, ["kind", "ok", "error", "reason", "notices"]);
    expectRejects(turnFailureSchema, { ...valid, ok: true }, "ok true");
    expectRejects(turnFailureSchema, { ...valid, error: 5 }, "error numérico");
  });
});

describe("clarifyResultSchema", () => {
  const alternative: AlternativeOption = { command: "take lamp", display: "coger la lámpara" };
  const valid: ClarifyResult = { kind: "clarify", alternatives: [alternative] };

  it("acepta la desambiguación real y rechaza campos requeridos ausentes", () => {
    expectParity(clarifyResultSchema, valid, ["kind", "alternatives"]);
    expectRejects(clarifyResultSchema, { kind: "clarify" }, "alternatives ausente");
    expectRejects(
      clarifyResultSchema,
      { kind: "clarify", alternatives: [{ command: "take lamp" }] },
      "alternativa sin display",
    );
    expectAccepts(clarifyResultSchema, { kind: "clarify", alternatives: [] }, "sin alternativas");
  });
});

describe("metaResultSchema", () => {
  const valid: MetaResult = { kind: "meta", command: "save", notices: [notice] };

  it("acepta el meta real y rechaza kind inválido", () => {
    expectParity(metaResultSchema, valid, ["kind", "command"]);
    expectRejects(metaResultSchema, { ...valid, kind: "turn" }, "kind turn");
    expectRejects(metaResultSchema, { ...valid, command: 5 }, "command numérico");
  });

  it("acepta restart con intro y meta sin notices (mocks de test)", () => {
    expectAccepts(
      metaResultSchema,
      { kind: "meta", command: "restart", intro: "West of House", notices: [] },
      "restart con intro",
    );
    expectAccepts(metaResultSchema, { kind: "meta", command: "restart" }, "sin notices ni intro");
    expectAccepts(
      metaResultSchema,
      { kind: "meta", command: "restart", intro: null },
      "intro null",
    );
  });
});

describe("inputResultSchema", () => {
  it("acepta las tres ramas de éxito y rechaza cuerpos ajenos", () => {
    expectAccepts(
      inputResultSchema,
      {
        kind: "turn",
        ok: true,
        turnNumber: 1,
        rawOutput: "x",
        styledOutput: null,
        fallbackReason: null,
        notices: [],
      },
      "rama turn",
    );
    expectAccepts(inputResultSchema, { kind: "clarify", alternatives: [] }, "rama clarify");
    expectAccepts(inputResultSchema, { kind: "meta", command: "undo" }, "rama meta");
    expectRejects(inputResultSchema, {}, "cuerpo vacío");
    expectRejects(inputResultSchema, { kind: "nope" }, "kind desconocido");
  });
});

describe("turnBodySchema", () => {
  it("acepta también las ramas de fallo del cuerpo de turnos", () => {
    expectAccepts(
      turnBodySchema,
      { kind: "turn", ok: false, error: "save_failed", reason: "save_failed", notices: [] },
      "rama de fallo tipado",
    );
    expectAccepts(
      turnBodySchema,
      { error: "session_ended", message: "partida terminada", notices: [] },
      "rama de error con avisos (410)",
    );
    expectRejects(turnBodySchema, { kind: "turn", ok: true, turnNumber: 1 }, "turno incompleto");
  });
});

describe("editResultSchema y editOutcomeSchema", () => {
  const turn: EditTurn = {
    ok: true,
    turnNumber: 2,
    rawOutput: "South of House",
    styledOutput: null,
    fallbackReason: null,
  };
  const valid: EditResult = { turn, notices: [notice] };

  it("editResultSchema acepta el resultado real y rechaza formas inválidas", () => {
    expectParity(editResultSchema, valid, ["turn", "notices"]);
    expectRejects(editResultSchema, { turn }, "notices ausente");
    expectRejects(editResultSchema, { ...valid, turn: { ...turn, ok: false } }, "turno fallido");
    expectRejects(
      editResultSchema,
      { ...valid, turn: { ...turn, turnNumber: "2" } },
      "turnNumber string",
    );
    // Los mocks del cliente incluyen la forma superset con kind/notices en el turno (D5): se
    // aceptan como opcionales y los tests existentes no cambian.
    expectAccepts(
      editResultSchema,
      { ...valid, turn: { ...turn, kind: "turn", notices: [] } },
      "turno con kind y notices (forma superset tolerada)",
    );
  });

  it("editOutcomeSchema acepta el resultado y la desambiguación, y rechaza lo ajeno", () => {
    const outcome: EditOutcome = valid;
    expectAccepts(editOutcomeSchema, outcome, "resultado de edición");
    expectAccepts(
      editOutcomeSchema,
      { kind: "clarify", alternatives: [] },
      "desambiguación de la entrada",
    );
    expectRejects(editOutcomeSchema, { error: "x", notices: [] }, "cuerpo de fallo");
    expectRejects(editOutcomeSchema, {}, "cuerpo vacío");
  });
});

describe("errorNoticesSchema", () => {
  const valid: ErrorNotices = { error: "session_ended", notices: [notice] };

  it("acepta el cuerpo real (con y sin message) y rechaza formas inválidas", () => {
    expectParity(errorNoticesSchema, valid, ["error", "notices"]);
    expectAccepts(
      errorNoticesSchema,
      { error: "session_ended", message: "esta partida ha terminado", notices: [] },
      "con message",
    );
    expectRejects(errorNoticesSchema, { error: "x" }, "notices ausente");
    expectRejects(errorNoticesSchema, { notices: [] }, "error ausente");
    expectRejects(errorNoticesSchema, { error: 5, notices: [] }, "error numérico");
  });
});

describe("introFinalSchema", () => {
  const base = {
    number: 0,
    input: "",
    rawOutput: "West of House",
    styledOutput: null,
    fallbackReason: null,
  };

  it("acepta la vía en vivo (con notices) y la vía de BD (con command)", () => {
    const live: IntroFinal = { ...base, notices: [notice] };
    const fromDb: IntroFinal = { ...base, command: "" };
    expectAccepts(introFinalSchema, live, "vía en vivo");
    expectAccepts(introFinalSchema, fromDb, "vía de BD");
  });

  it("rechaza campos requeridos ausentes o de tipo erróneo", () => {
    const valid: IntroFinal = { ...base, notices: [] };
    expectParity(introFinalSchema, valid, [
      "number",
      "input",
      "rawOutput",
      "styledOutput",
      "fallbackReason",
    ]);
    expectRejects(introFinalSchema, { ...valid, rawOutput: 5 }, "rawOutput numérico");
    expectRejects(introFinalSchema, { ...valid, notices: "nope" }, "notices no array");
  });
});

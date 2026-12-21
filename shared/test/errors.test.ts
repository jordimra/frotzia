import { describe, it } from "vitest";
import { errorBodySchema, type ErrorBody } from "../src/index.js";
import { expectAccepts, expectParity, expectRejects } from "./helpers.js";

describe("errorBodySchema", () => {
  const valid: ErrorBody = { error: "not_found", message: "partida no encontrada" };

  it("acepta el cuerpo estándar y rechaza campos requeridos ausentes", () => {
    expectParity(errorBodySchema, valid, ["error"]);
  });

  it("rechaza tipos erróneos", () => {
    expectRejects(errorBodySchema, { error: 404 }, "error numérico");
    expectRejects(errorBodySchema, { error: "x", message: 5 }, "message numérico");
    expectRejects(errorBodySchema, { error: "x", limit: 5 }, "limit numérico");
    expectRejects(errorBodySchema, {}, "cuerpo vacío");
  });

  it("acepta los campos opcionales ausentes o con sus valores reales", () => {
    expectAccepts(errorBodySchema, { error: "empty" }, "sin message ni limit");
    expectAccepts(
      errorBodySchema,
      { error: "llm_limited", limit: "rate_limited" },
      "con limit de cupo",
    );
  });
});

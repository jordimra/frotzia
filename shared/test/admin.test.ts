import { describe, it } from "vitest";
import {
  adminSessionSchema,
  adminSessionsListViewSchema,
  adminStatusSchema,
  adminUserSchema,
  revokedResultSchema,
  usersListViewSchema,
  type AdminSession,
  type AdminStatus,
  type AdminUser,
  type RevokedResult,
  type UsersListView,
} from "../src/index.js";
import { expectAccepts, expectParity, expectRejects } from "./helpers.js";

describe("adminUserSchema", () => {
  const valid: AdminUser = {
    id: "u1",
    provider: "google",
    name: "Ana",
    email: "ana@example.com",
    isAdmin: true,
    allowlisted: false,
  };

  it("acepta el usuario real y rechaza campos requeridos ausentes", () => {
    expectParity(adminUserSchema, valid, [
      "id",
      "provider",
      "name",
      "email",
      "isAdmin",
      "allowlisted",
    ]);
  });

  it("rechaza tipos erróneos y acepta nombre/email nulos", () => {
    expectRejects(adminUserSchema, { ...valid, isAdmin: "yes" }, "isAdmin no booleano");
    expectRejects(adminUserSchema, { ...valid, allowlisted: 1 }, "allowlisted numérico");
    expectAccepts(adminUserSchema, { ...valid, name: null, email: null }, "name/email nulos");
  });
});

describe("adminSessionSchema", () => {
  const valid: AdminSession = {
    id: "tokenhash",
    userId: "u1",
    provider: "github",
    userName: "Bea",
    userEmail: null,
    expiresAt: "2027-01-01T00:00:00.000Z",
  };

  it("acepta la sesión real y rechaza campos requeridos ausentes", () => {
    expectParity(adminSessionSchema, valid, [
      "id",
      "userId",
      "provider",
      "userName",
      "userEmail",
      "expiresAt",
    ]);
  });

  it("rechaza tipos erróneos y acepta datos de usuario nulos", () => {
    expectRejects(adminSessionSchema, { ...valid, expiresAt: 123 }, "expiresAt numérico");
    expectAccepts(
      adminSessionSchema,
      { ...valid, provider: null, userName: null, userEmail: null },
      "usuario desaparecido",
    );
  });
});

describe("adminStatusSchema", () => {
  const valid: AdminStatus = {
    users: 3,
    games: 2,
    playSessions: 5,
    turns: 40,
    saves: 7,
    version: "0.1.0",
    llmConfigured: true,
  };

  it("acepta el estado real y rechaza campos requeridos ausentes", () => {
    expectParity(adminStatusSchema, valid, [
      "users",
      "games",
      "playSessions",
      "turns",
      "saves",
      "version",
      "llmConfigured",
    ]);
    expectRejects(adminStatusSchema, { ...valid, users: "3" }, "users string");
    expectRejects(
      adminStatusSchema,
      { ...valid, llmConfigured: "yes" },
      "llmConfigured no booleano",
    );
  });
});

describe("listados y resultados de administración", () => {
  const user: AdminUser = {
    id: "u1",
    provider: "google",
    name: null,
    email: null,
    isAdmin: false,
    allowlisted: false,
  };
  const session: AdminSession = {
    id: "hash",
    userId: "u1",
    provider: null,
    userName: null,
    userEmail: null,
    expiresAt: "2027-01-01T00:00:00.000Z",
  };

  it("usersListViewSchema", () => {
    const valid: UsersListView = { users: [user] };
    expectParity(usersListViewSchema, valid, ["users"]);
    expectRejects(usersListViewSchema, { users: [{}] }, "usuario incompleto");
  });

  it("adminSessionsListViewSchema", () => {
    expectParity(adminSessionsListViewSchema, { sessions: [session] }, ["sessions"]);
    expectRejects(adminSessionsListViewSchema, { sessions: [{ id: "hash" }] }, "sesión incompleta");
  });

  it("revokedResultSchema", () => {
    const valid: RevokedResult = { revoked: 2 };
    expectParity(revokedResultSchema, valid, ["revoked"]);
    expectRejects(revokedResultSchema, { revoked: "2" }, "revoked string");
  });
});

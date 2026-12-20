import { describe, expect, it } from "vitest";
import type { AdminIdentity } from "../src/config.js";
import type { UserDoc } from "../src/store/repositories.js";
import { leavesNoAdmins } from "../src/web/admin-routes.js";

const user = (id: string, isAdmin = false, provider = "google", externalId = id): UserDoc => ({
  _id: id,
  provider,
  externalId,
  uiLanguage: "es",
  isAdmin,
});

describe("leavesNoAdmins (add-admin-panel, D3)", () => {
  it("true si el objetivo es el único administrador efectivo", () => {
    expect(leavesNoAdmins([user("a", true)], "a", [])).toBe(true);
  });

  it("false si tras la degradación queda otro administrador", () => {
    expect(leavesNoAdmins([user("a", true), user("b", true)], "a", [])).toBe(false);
  });

  it("cuenta como efectivos a los administradores de la allowlist", () => {
    const admins: readonly AdminIdentity[] = [{ provider: "google", externalId: "x" }];
    // b es administrador por allowlist: degradar a a (BD) deja a b.
    expect(leavesNoAdmins([user("a", true), user("b", false, "google", "x")], "a", admins)).toBe(
      false,
    );
  });

  it("false si el objetivo no es administrador y quedan otros", () => {
    expect(leavesNoAdmins([user("a", false), user("b", true)], "a", [])).toBe(false);
  });
});

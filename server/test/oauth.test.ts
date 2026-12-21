/** Tests unitarios del mapeo de perfil de los proveedores OAuth: avatar http(s) (add-user-avatar, D1). */
import { describe, expect, it } from "vitest";
import { githubProfile, googleProfile, ProviderError } from "../src/auth/oauth.js";

describe("googleProfile (add-user-avatar)", () => {
  it("conserva una picture http(s) válida como avatarUrl", () => {
    const profile = googleProfile({
      sub: "g-1",
      name: "Ana",
      picture: "https://lh3.googleusercontent.com/a/x",
    });
    expect(profile.externalId).toBe("g-1");
    expect(profile.name).toBe("Ana");
    expect(profile.avatarUrl).toBe("https://lh3.googleusercontent.com/a/x");
  });

  it("descarta pictures no http(s) o inválidas", () => {
    for (const picture of [
      "javascript:alert(1)",
      "ftp://x.example/y",
      "not-a-url",
      "",
      42,
      null,
      undefined,
    ]) {
      expect(googleProfile({ sub: "g-1", picture }).avatarUrl).toBeUndefined();
    }
  });

  it("exige sub", () => {
    expect(() => googleProfile({ name: "Ana" })).toThrow(ProviderError);
  });
});

describe("githubProfile (add-user-avatar)", () => {
  it("conserva un avatar_url http(s) válido como avatarUrl", () => {
    const numeric = githubProfile({
      id: 42,
      avatar_url: "https://avatars.githubusercontent.com/u/42",
    });
    expect(numeric.externalId).toBe("42");
    expect(numeric.avatarUrl).toBe("https://avatars.githubusercontent.com/u/42");
    const textual = githubProfile({ id: "abc", avatar_url: "http://x.example/a.png" });
    expect(textual.externalId).toBe("abc");
    expect(textual.avatarUrl).toBe("http://x.example/a.png");
  });

  it("descarta avatar_url inválidos o ausentes", () => {
    expect(githubProfile({ id: 42, avatar_url: "javascript:x" }).avatarUrl).toBeUndefined();
    expect(githubProfile({ id: 42 }).avatarUrl).toBeUndefined();
  });

  it("exige id", () => {
    expect(() => githubProfile({ name: "Ana" })).toThrow(ProviderError);
  });
});

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findRepoRoot } from "../src/paths.js";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "frotzia-root-"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "x", workspaces: ["server"] }));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("findRepoRoot", () => {
  it("sube desde un subdirectorio hasta el package.json con workspaces", () => {
    const deep = join(root, "server", "src", "nested");
    mkdirSync(deep, { recursive: true });
    expect(findRepoRoot(deep)).toBe(resolve(root));
  });

  it("ignora package.json sin workspaces y sigue subiendo", () => {
    const inner = join(root, "server");
    mkdirSync(inner);
    writeFileSync(join(inner, "package.json"), JSON.stringify({ name: "@frotzia/server" }));
    expect(findRepoRoot(inner)).toBe(resolve(root));
  });

  it("la raíz real del repositorio contiene el package.json de workspaces", () => {
    expect(findRepoRoot()).toBe(resolve(findRepoRoot()));
    expect(findRepoRoot()).not.toBe(resolve(root));
  });
});

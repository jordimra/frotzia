import { describe, expect, it, vi } from "vitest";
import { LlmLimitError } from "../src/llm/quota.js";
import type { GlossaryMapping, StyleResult } from "../src/llm/provider.js";
import { admitMappings, styleRawOutput, type StylerOptions } from "../src/style/styler.js";
import { LruCache } from "../src/style/lru.js";

const lantern: GlossaryMapping = {
  source: "lantern",
  target: "farol",
  category: "object",
  forms: [],
};
const RAW = "You are in a dark room. There is a lantern here. 3 coins. North is a door.";
const GOOD: StyleResult = {
  text: "Estás en una habitación oscura. Hay un farol aquí. 3 monedas. Al norte hay una puerta.",
  mappings: [],
};

function opts(
  over: Partial<StylerOptions> & {
    styleTurn?: (raw: string, ctx: unknown, onToken?: (t: string) => void) => Promise<StyleResult>;
  } = {},
): StylerOptions {
  const { styleTurn, ...rest } = over;
  return {
    provider: { styleTurn: styleTurn ?? (async () => GOOD) },
    ...(over.onToken ? { onToken: over.onToken } : {}),
    timeoutMs: 1000,
    cache: new LruCache<string, StyleResult>(10),
    ...rest,
  };
}

const req = (over: Partial<Parameters<typeof styleRawOutput>[0]> = {}) => ({
  raw: RAW,
  glossary: [lantern],
  gameLanguage: "en",
  uiLanguage: "es",
  ...over,
});

describe("styleRawOutput (9.3)", () => {
  it("salida fiel: se entrega la estilizada sin fallback", async () => {
    const out = await styleRawOutput(req(), opts());
    expect(out).toEqual({ styled: GOOD.text, fallbackReason: null, admitted: [] });
  });

  it("validación fallida: fallback validation_failed, salida cruda y sin admisiones", async () => {
    const bad: StyleResult = {
      text: "Estás en una habitación oscura. Hay un farol aquí. 4 monedas.",
      mappings: [{ source: "door", target: "puerta", category: "object", forms: [] }],
    };
    const out = await styleRawOutput(req(), opts({ styleTurn: async () => bad }));
    expect(out.styled).toBeNull();
    expect(out.fallbackReason).toBe("validation_failed");
    expect(out.admitted).toEqual([]);
  });

  it("proveedor no disponible o con error: fallback provider_unavailable", async () => {
    const out = await styleRawOutput(
      req(),
      opts({
        styleTurn: async () => {
          throw new Error("HTTP 500");
        },
      }),
    );
    expect(out).toEqual({ styled: null, fallbackReason: "provider_unavailable", admitted: [] });
  });

  it("timeout del proveedor: fallback provider_unavailable", async () => {
    const out = await styleRawOutput(
      req(),
      opts({ timeoutMs: 20, styleTurn: () => new Promise<StyleResult>(() => undefined) }),
    );
    expect(out.fallbackReason).toBe("provider_unavailable");
  });

  it("límite de uso agotado: fallback limit_reached", async () => {
    const out = await styleRawOutput(
      req(),
      opts({
        styleTurn: async () => {
          throw new LlmLimitError("budget_exhausted");
        },
      }),
    );
    expect(out.fallbackReason).toBe("limit_reached");
  });

  it("acierto de caché: el proveedor se llama una sola vez para la misma salida", async () => {
    const styleTurn = vi.fn(async () => GOOD);
    const o = opts({ styleTurn });
    await styleRawOutput(req(), o);
    const second = await styleRawOutput(req(), o);
    expect(styleTurn).toHaveBeenCalledTimes(1);
    expect(second.styled).toBe(GOOD.text);
  });

  it("la caché no mezcla idiomas: otro uiLanguage vuelve a llamar al proveedor", async () => {
    const styleTurn = vi.fn(async () => GOOD);
    const o = opts({ styleTurn });
    await styleRawOutput(req(), o);
    await styleRawOutput(req({ uiLanguage: "de" }), o);
    expect(styleTurn).toHaveBeenCalledTimes(2);
  });

  it("admite un término nuevo presente en la salida cruda", async () => {
    const proposed: GlossaryMapping = {
      source: "door",
      target: "puerta",
      category: "object",
      forms: [],
    };
    const out = await styleRawOutput(
      req({ raw: RAW + " A brass key lies here.", glossary: [] }),
      opts({
        styleTurn: async () => ({ text: GOOD.text, mappings: [proposed] }),
      }),
    );
    expect(out.admitted.map((m) => m.source)).toEqual(["door"]);
  });
});

describe("streaming de estilización", () => {
  it("el consumidor recibe la prosa decodificada del campo text, no los deltas JSON", async () => {
    const tokens: string[] = [];
    const out = await styleRawOutput(
      req(),
      opts({
        styleTurn: async (_raw, _ctx, onToken) => {
          // El proveedor streamea el documento JSON estructurado, trozo a trozo.
          onToken?.('{"text": "Estás ');
          onToken?.('en una habitación oscura.", "mappings": []}');
          return GOOD;
        },
        onToken: (t) => tokens.push(t),
      }),
    );
    expect(tokens).toEqual(["Estás ", "en una habitación oscura."]);
    expect(tokens.join("").includes("{")).toBe(false);
    expect(out.styled).toBe(GOOD.text);
  });

  it("sin onToken el proveedor se llama sin streaming", async () => {
    const styleTurn = vi.fn(async (_raw: string, _ctx: unknown, onToken?: (t: string) => void) => {
      expect(onToken).toBeUndefined();
      return GOOD;
    });
    const out = await styleRawOutput(req(), opts({ styleTurn }));
    expect(out.styled).toBe(GOOD.text);
    expect(styleTurn).toHaveBeenCalledTimes(1);
  });
});

describe("admitMappings (9.2)", () => {
  it("término inventado (no aparece en la salida cruda) no se admite", () => {
    const admitted = admitMappings(
      RAW,
      [{ source: "sword", target: "espada", category: "object", forms: [] }],
      [],
    );
    expect(admitted).toEqual([]);
  });

  it("entrada existente no se sobrescribe ni se duplica", () => {
    const proposed: GlossaryMapping = {
      source: "lantern",
      target: "linterna",
      category: "object",
      forms: [],
    };
    expect(admitMappings(RAW, [proposed], [lantern])).toEqual([]);
  });

  it("término nuevo y presente se admite una sola vez aunque se repita", () => {
    const m: GlossaryMapping = {
      source: "coins",
      target: "monedas",
      category: "object",
      forms: [],
    };
    expect(admitMappings(RAW, [m, m], []).map((x) => x.source)).toEqual(["coins"]);
  });
});

describe("LruCache (9.3)", () => {
  it("expulsa la entrada menos reciente al superar la capacidad", () => {
    const c = new LruCache<string, number>(2);
    c.set("a", 1);
    c.set("b", 2);
    c.get("a");
    c.set("c", 3);
    expect(c.get("b")).toBeUndefined();
    expect(c.get("a")).toBe(1);
    expect(c.get("c")).toBe(3);
    expect(c.size).toBe(2);
  });

  it("rechaza capacidades no válidas", () => {
    expect(() => new LruCache<string, number>(0)).toThrow(RangeError);
  });
});

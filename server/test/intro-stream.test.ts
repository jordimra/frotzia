/**
 * Registro de streams de introducción (fix-new-game-startup-and-header-title, D2): buffer de
 * repetición, suscriptor tardío, terminal y reproducción en trozos sin tokens.
 */
import { describe, expect, it } from "vitest";
import {
  IntroStreamRegistry,
  STREAM_REPLAY_DELAY_MS,
  chunkText,
  type IntroSubscriber,
} from "../src/web/intro-stream.js";

function collector(stream: boolean) {
  const events: Array<{ event: string; data: unknown }> = [];
  let ended = false;
  const sub: IntroSubscriber = {
    stream,
    send: (event, data) => events.push({ event, data }),
    end: () => {
      ended = true;
    },
  };
  return { sub, events, isEnded: () => ended };
}

describe("IntroStreamRegistry", () => {
  it("un suscriptor recibe el buffer ya emitido y luego los eventos en vivo", async () => {
    const reg = new IntroStreamRegistry();
    const early = collector(true);
    reg.subscribe("s1", early.sub);
    await reg.publish("s1", { event: "token", data: { text: "Hola" } });

    const late = collector(true);
    const subscription = reg.subscribe("s1", late.sub);
    // El tardío recibe lo emitido antes de suscribirse…
    expect(subscription.events.map((e) => e.event)).toEqual(["token"]);
    expect(subscription.terminalSeen).toBe(false);
    // …y después los nuevos, sin perder texto.
    for (const ev of subscription.events) late.sub.send(ev.event, ev.data);
    await reg.publish("s1", { event: "token", data: { text: " Mundo" } });
    expect(late.events.map((e) => (e.data as { text: string }).text)).toEqual(["Hola", " Mundo"]);
  });

  it("el terminal cierra a los suscriptores y descarta el registro", async () => {
    const reg = new IntroStreamRegistry();
    const sub = collector(true);
    reg.subscribe("s1", sub.sub);
    await reg.publish("s1", {
      event: "final",
      data: { number: 0, rawOutput: "intro", styledOutput: null, fallbackReason: null },
    });
    expect(sub.events.map((e) => e.event)).toEqual(["token", "final"]);
    expect(sub.isEnded()).toBe(true);
    // Un suscriptor posterior no encuentra registro: el terminal se leerá de la base de datos.
    const after = reg.subscribe("s1", collector(true).sub);
    expect(after.events).toHaveLength(0);
    expect(after.terminalSeen).toBe(false);
  });

  it("un suscriptor que ya ve el terminal lo recibe en el buffer y no queda enlazado", async () => {
    const reg = new IntroStreamRegistry();
    await reg.publish("s1", { event: "error", data: { error: "x" } }); // sin registro: no-op
    const a = collector(true);
    reg.subscribe("s1", a.sub);
    await reg.publish("s1", { event: "error", data: { error: "intro_not_reached" } });
    expect(a.events.map((e) => e.event)).toEqual(["error"]);
    expect(a.isEnded()).toBe(true);
  });

  it("con streaming y sin tokens, el final se reproduce en trozos antes del final", async () => {
    const reg = new IntroStreamRegistry();
    const sub = collector(true);
    reg.subscribe("s1", sub.sub);
    const text = "0123456789abcdefghijklmno"; // 25 caracteres: dos trozos (16 + 9).
    await reg.publish("s1", { event: "final", data: { rawOutput: text } });
    expect(sub.events.map((e) => e.event)).toEqual(["token", "token", "final"]);
    expect(
      sub.events
        .slice(0, -1)
        .map((e) => (e.data as { text: string }).text)
        .join(""),
    ).toBe(text);
    expect(STREAM_REPLAY_DELAY_MS).toBeGreaterThan(0);
  });

  it("sin streaming solo se emite el terminal, sin trozos intermedios", async () => {
    const reg = new IntroStreamRegistry();
    const sub = collector(false);
    reg.subscribe("s1", sub.sub);
    await reg.publish("s1", { event: "final", data: { rawOutput: "abcdef" } });
    expect(sub.events.map((e) => e.event)).toEqual(["final"]);
  });

  it("con tokens de estilización no se reproduce la salida en trozos", async () => {
    const reg = new IntroStreamRegistry();
    const sub = collector(true);
    reg.subscribe("s1", sub.sub);
    await reg.publish("s1", { event: "token", data: { text: "…" } });
    await reg.publish("s1", { event: "final", data: { rawOutput: "abcdef" } });
    expect(sub.events.map((e) => e.event)).toEqual(["token", "final"]);
  });

  it("detach retira el suscriptor: los eventos siguientes no le llegan", async () => {
    const reg = new IntroStreamRegistry();
    const sub = collector(true);
    const subscription = reg.subscribe("s1", sub.sub);
    subscription.detach();
    await reg.publish("s1", { event: "token", data: { text: "x" } });
    expect(sub.events).toHaveLength(0);
  });

  it("chunkText trocea el texto en fragmentos de hasta 16 caracteres", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("abc")).toEqual(["abc"]);
    expect(chunkText("abcdefghijklmno".repeat(2))).toHaveLength(2);
    expect(chunkText(" una línea \n con saltos").join("")).toBe(" una línea \n con saltos");
  });
});

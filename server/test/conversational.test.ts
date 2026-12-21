import { describe, expect, it } from "vitest";
import { looksConversational } from "../src/lang/conversational.js";

describe("looksConversational", () => {
  it("detecta marcadores conversacionales en español", () => {
    expect(looksConversational("Vamos a intentar avanzar hacia el norte", "es")).toBe(true);
    expect(looksConversational("a ver qué ocurre aquí", "es")).toBe(true);
    expect(looksConversational("quisiera abrir la puerta", "es")).toBe(true);
    expect(looksConversational("creo que la llave está en la caja", "es")).toBe(true);
  });

  it("detecta marcadores en los seis idiomas", () => {
    expect(looksConversational("let's try to go north", "en")).toBe(true);
    expect(looksConversational("lass uns nach Norden gehen", "de")).toBe(true);
    expect(looksConversational("j'aimerais aller au nord", "fr")).toBe(true);
    expect(looksConversational("vorrei andare a nord", "it")).toBe(true);
    expect(looksConversational("gostaria de ir para o norte", "pt")).toBe(true);
  });

  it("ignora mayúsculas y diacríticos al comparar marcadores", () => {
    expect(looksConversational("ME GUSTARIA ABRIR LA PUERTA", "es")).toBe(true);
    expect(looksConversational("Let's Go North", "en")).toBe(true);
    expect(looksConversational("podria ser util", "es")).toBe(true);
  });

  it("detecta punto y coma o dos o más comas como señal multiclauscla", () => {
    expect(looksConversational("abrir el buzón, coger la lámpara, mirar el mapa", "es")).toBe(true);
    expect(looksConversational("abrir el buzón; coger la lámpara", "es")).toBe(true);
  });

  it("detecta conjunciones entre cláusulas que delatan multientención", () => {
    expect(looksConversational("avanza al norte y coge la lámpara", "es")).toBe(true);
    expect(looksConversational("go north and take the lamp", "en")).toBe(true);
    expect(looksConversational("vai a norte e pega na lâmpada", "pt")).toBe(true);
  });

  it("no confunde la abreviatura «e» (este) con la conjunción en español", () => {
    expect(looksConversational("e", "es")).toBe(false);
    expect(looksConversational("ir al este", "es")).toBe(false);
  });

  it("detecta entradas largas sin marcadores", () => {
    expect(
      looksConversational("open the very old rusty mailbox with the brass key that I found", "en"),
    ).toBe(true);
  });

  it("no marca comandos cortos ni verbosos breves", () => {
    expect(looksConversational("north", "en")).toBe(false);
    expect(looksConversational("x lamp", "en")).toBe(false);
    expect(looksConversational("open mailbox", "en")).toBe(false);
    expect(looksConversational("coge la lámpara", "es")).toBe(false);
    expect(looksConversational("open the old mailbox", "en")).toBe(false);
    expect(looksConversational("open the mailbox, please", "en")).toBe(false);
  });

  it("solo aplica señales estructurales cuando el idioma no tiene marcadores", () => {
    expect(looksConversational("vamos a avanzar", "nl")).toBe(false);
    expect(looksConversational("avanzar, mirar, abrir", "nl")).toBe(true);
  });
});

import { describe, it } from "vitest";
import {
  ifdbDownloadResultSchema,
  ifdbGameSchema,
  ifdbSearchResultSchema,
  ifdbSearchResultsSchema,
  type IfdbDownloadOption,
  type IfdbDownloadResult,
  type IfdbGame,
  type IfdbSearchResult,
} from "../src/index.js";
import { expectAccepts, expectParity, expectRejects } from "./helpers.js";

describe("ifdbSearchResultSchema", () => {
  const valid: IfdbSearchResult = {
    tuid: "abc123",
    title: "Adventure",
    author: "Someone",
    devsys: "Z-Machine",
    year: "1976",
    rating: 4.5,
  };

  it("acepta el resultado real y rechaza campos requeridos ausentes", () => {
    expectParity(ifdbSearchResultSchema, valid, [
      "tuid",
      "title",
      "author",
      "devsys",
      "year",
      "rating",
    ]);
  });

  it("rechaza tipos erróneos y acepta año/valoración nulos", () => {
    expectRejects(ifdbSearchResultSchema, { ...valid, rating: "4.5" }, "rating string");
    expectRejects(ifdbSearchResultSchema, { ...valid, year: 1976 }, "year numérico");
    expectAccepts(ifdbSearchResultSchema, { ...valid, year: null, rating: null }, "sin datos");
  });
});

describe("ifdbGameSchema", () => {
  const download: IfdbDownloadOption = {
    title: "Adventure (1976)",
    format: "z-code",
    url: "https://ifdb.example.com/file.z5",
    downloadable: true,
  };
  const valid: IfdbGame = {
    tuid: "abc123",
    title: "Adventure",
    author: "Someone",
    format: "z-code",
    series: null,
    firstPublished: "1976",
    genre: "Fantasy",
    language: "en",
    tags: ["classic"],
    coverArtUrl: null,
    rating: null,
    ratingCount: 0,
    downloads: [download],
  };

  it("acepta la ficha real y rechaza campos requeridos ausentes", () => {
    expectParity(ifdbGameSchema, valid, [
      "tuid",
      "title",
      "author",
      "format",
      "series",
      "firstPublished",
      "genre",
      "language",
      "tags",
      "coverArtUrl",
      "rating",
      "ratingCount",
      "downloads",
    ]);
  });

  it("rechaza tipos erróneos en etiquetas y descargas", () => {
    expectRejects(ifdbGameSchema, { ...valid, tags: "classic" }, "tags no array");
    expectRejects(ifdbGameSchema, { ...valid, downloads: [{}] }, "descarga incompleta");
    expectRejects(ifdbGameSchema, { ...valid, ratingCount: "0" }, "ratingCount string");
  });

  it("acepta description opcional y descarga no descargable", () => {
    expectAccepts(
      ifdbGameSchema,
      { ...valid, description: "Un clásico de la narrativa" },
      "con description",
    );
    expectAccepts(
      ifdbGameSchema,
      { ...valid, downloads: [{ ...download, downloadable: false, title: null, format: null }] },
      "opción solo-referencia",
    );
  });
});

describe("ifdbSearchResultsSchema", () => {
  it("acepta el listado real y rechaza formas inválidas", () => {
    expectParity(ifdbSearchResultsSchema, { results: [] }, ["results"]);
    expectRejects(ifdbSearchResultsSchema, { results: [{ tuid: "abc" }] }, "resultado incompleto");
  });
});

describe("ifdbDownloadResultSchema", () => {
  const valid: IfdbDownloadResult = { gameId: "ifdb-abc123", title: "Adventure" };

  it("acepta el resultado real y rechaza campos requeridos ausentes", () => {
    expectParity(ifdbDownloadResultSchema, valid, ["gameId", "title"]);
    expectRejects(ifdbDownloadResultSchema, { gameId: "ifdb-abc123" }, "title ausente");
    expectRejects(ifdbDownloadResultSchema, { gameId: 5, title: "x" }, "gameId numérico");
  });
});

import { defineConfig } from "@playwright/test";

// Ejecutar dentro de la red de docker compose (ver README.md, sección "Tests E2E").
// BASE_URL apunta al servidor de la pila E2E, por ejemplo http://app:3000.
export default defineConfig({
  testDir: "./tests",
  outputDir: "./test-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [["list"]],
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});

/// <reference types="vitest/config" />
import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * Versión canónica de la aplicación: se lee de server/src/version.ts (la misma que reporta
 * /health) para que cliente y servidor nunca diverjan.
 */
const versionSource = readFileSync(new URL("../server/src/version.ts", import.meta.url), "utf8");
const appVersion = /VERSION\s*=\s*"([^"]+)"/.exec(versionSource)?.[1] ?? "0.0.0";

/**
 * Identificador de build: marca temporal UTC (aaaammdd.hhmm) del momento en que se compila el
 * cliente. Cada despliegue genera uno propio; en desarrollo refleja el arranque de Vite.
 */
const now = new Date();
const pad = (n: number): string => String(n).padStart(2, "0");
const buildId = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(
  now.getUTCDate(),
)}.${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`;

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __BUILD_ID__: JSON.stringify(buildId),
  },
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/api": "http://localhost:3000",
      "/auth": "http://localhost:3000",
      "/me": "http://localhost:3000",
      "/games": "http://localhost:3000",
      "/sessions": "http://localhost:3000",
      "/admin": "http://localhost:3000",
      "/health": "http://localhost:3000",
      "/dev": "http://localhost:3000",
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test-setup.ts"],
  },
});

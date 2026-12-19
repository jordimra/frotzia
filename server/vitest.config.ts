import { defineConfig } from "vitest/config";

// Limitar el paralelismo: con los workers por defecto, las 9 suites de integración arrancan instancias
// de `mongod` a la vez y, bajo contención, ninguna alcanza el timeout de arranque de 10 s de
// mongodb-memory-server. Con 2 workers el arranque sucesivo cabe holgadamente en el timeout.
export default defineConfig({
  test: {
    pool: "forks",
    poolOptions: {
      forks: {
        maxForks: 2,
        minForks: 1,
      },
    },
  },
});

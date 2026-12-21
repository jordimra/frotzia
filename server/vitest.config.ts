import { defineConfig } from "vitest/config";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// MongoDB compartido (test/global-setup.ts): una única instancia de mongod por ejecución en vez
// de una por suite. Esto elimina el arranque sucesivo de mongod, que era el cuello de botella de
// la suite y la causa de la contención que motivó el límite histórico de 2 workers. Con 4 forks
// cabe en una máquina de 4 núcleos y el hookTimeout deja margen al trabajo restante de los
// beforeAll (índices, arranque de la aplicación).
//
// testTimeout/hookTimeout amplios: compartiendo el mongod, la contención se traslada al trabajo
// de las pruebas (p. ej. la primera consulta de tinyld en un worker) y algún test que dura
// cientos de milisegundos puede rozar los 5 s por defecto sin que nada haya fallado.
export default defineConfig({
  // @frotzia/shared resuelve a la fuente (no a dist) para que los tests no dependan de un build
  // previo del paquete compartido.
  resolve: {
    alias: {
      "@frotzia/shared": resolve(dirname(fileURLToPath(import.meta.url)), "../shared/src/index.ts"),
    },
  },
  test: {
    globalSetup: ["./test/global-setup.ts"],
    testTimeout: 20_000,
    pool: "forks",
    poolOptions: {
      forks: {
        maxForks: 4,
        minForks: 1,
      },
    },
    hookTimeout: 180_000,
  },
});

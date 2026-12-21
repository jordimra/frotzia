// Arranque de desarrollo (npm run dev): compila una vez, y después vigila los tres paquetes.
//   - tsc -w de shared (shared/dist se regenera con cada cambio en shared/src).
//   - tsc -w del servidor (server/dist se regenera con cada cambio en server/src).
//   - vite build --watch del cliente (client/dist se regenera con cada cambio en client/src).
//   - node --watch server/dist/index.js, que se reinicia al cambiar server/dist.
// Un solo origen (PUBLIC_ORIGIN, por defecto http://localhost:3000): el servidor sirve el cliente
// desde client/dist vía CLIENT_DIST. Para HMR, ver la sección de desarrollo del README.
// Todos los procesos se lanzan con spawn y sin shell; al salir se cierran los hijos.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sharedDir = join(root, "shared");
const serverDir = join(root, "server");
const clientDir = join(root, "client");
const clientDist = join(clientDir, "dist");
const tscBin = join(root, "node_modules", "typescript", "bin", "tsc");
const viteBin = join(root, "node_modules", "vite", "bin", "vite.js");

for (const bin of [tscBin, viteBin]) {
  if (!existsSync(bin)) {
    console.error(`No se encuentra ${bin}. Ejecuta "npm install" en la raíz del repositorio.`);
    process.exit(1);
  }
}

const run = (label, args, cwd) => {
  console.log(`[dev] ${label}`);
  const result = spawnSync(process.execPath, args, { cwd, stdio: "inherit" });
  if (result.status !== 0) {
    console.error(`[dev] Falló: ${label}`);
    process.exit(result.status ?? 1);
  }
};

// Primera compilación síncrona: node --watch no debe arrancar sin server/dist, y el servidor
// necesita shared/dist (tipos y runtime de @frotzia/shared) para compilar.
run("compilando shared", [tscBin, "-p", "tsconfig.json"], sharedDir);
run("compilando servidor", [tscBin, "-p", "tsconfig.json"], serverDir);
run("compilando cliente", [viteBin, "build"], clientDir);

const children = [];
let shuttingDown = false;

const start = (label, args, options = {}) => {
  const child = spawn(process.execPath, args, { stdio: "inherit", ...options });
  children.push(child);
  child.on("exit", (code, signal) => {
    if (shuttingDown) return;
    console.error(
      `[dev] ${label} terminó (código ${code ?? signal}). Se detienen los demás procesos.`,
    );
    shutdown(code ?? 1);
  });
  return child;
};

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
  process.exitCode = code;
  setTimeout(() => process.exit(code), 500).unref();
}

start("tsc -w shared", [tscBin, "-p", "tsconfig.json", "--watch", "--preserveWatchOutput"], {
  cwd: sharedDir,
});
start("tsc -w", [tscBin, "-p", "tsconfig.json", "--watch", "--preserveWatchOutput"], {
  cwd: serverDir,
});
start("vite build --watch", [viteBin, "build", "--watch"], { cwd: clientDir });
start("node --watch", ["--watch", join(serverDir, "dist", "index.js")], {
  cwd: root,
  env: { ...process.env, CLIENT_DIST: clientDist, NODE_ENV: process.env.NODE_ENV ?? "development" },
});

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

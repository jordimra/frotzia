// Despliegue por SSH al servidor (usuario frotzia, sin root ni sudo).
//   npm run deploy                  → tests + sincronización + compose up
//   npm run deploy -- --skip-checks → omite los tests
// Config: deploy.config.json (gitignored) con {"sshTarget", "sshDir", "sshKeyPath"}.
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const configPath = join(root, "deploy.config.json");
if (!existsSync(configPath)) {
  console.error(
    '[deploy] Falta deploy.config.json: {"sshTarget": "frotzia@<host>", "sshDir": "/opt/frotzia", "sshKeyPath": "<clave privada>"}',
  );
  process.exit(1);
}
const config = JSON.parse(readFileSync(configPath, "utf8"));

const run = (bin, binArgs, extra = {}) => {
  const result = spawnSync(bin, binArgs, { cwd: root, stdio: "inherit", ...extra });
  if (result.error) console.error(`[deploy] ${result.error.message}`);
  if (result.status !== 0) {
    console.error(`[deploy] Falló: ${bin} ${binArgs.join(" ")}`);
    process.exit(result.status ?? 1);
  }
};

if (!process.argv.includes("--skip-checks")) {
  // Node >= 20.12 rehúsa ejecutar .cmd/.bat sin shell (parche de seguridad); en Windows se usa shell.
  run("npm", ["run", "test"], process.platform === "win32" ? { shell: true } : {});
}

const excludes = [
  ".git",
  "node_modules",
  "dist",
  "coverage",
  ".env",
  "fixtures",
  "deploy.config.json",
];
const tarPath = join(tmpdir(), "frotzia-deploy.tar");
run("tar", ["-cf", tarPath, "-C", root, ...excludes.map((e) => `--exclude=${e}`), "."]);

const remote = `cd ${config.sshDir} && tar -xf - && docker compose -f docker-compose.prod.yml up -d --build --wait`;
const sshArgs = ["-o", "BatchMode=yes"];
if (config.sshKeyPath) sshArgs.push("-i", config.sshKeyPath);

console.log(`[deploy] Desplegando en ${config.sshTarget}…`);
const fd = openSync(tarPath, "r");
const result = spawnSync("ssh", [...sshArgs, config.sshTarget, remote], {
  cwd: root,
  stdio: [fd, "inherit", "inherit"],
});
closeSync(fd);
rmSync(tarPath, { force: true });
if (result.status !== 0)
  console.error(`[deploy] Despliegue fallido (código ${result.status ?? "?"}).`);
process.exit(result.status ?? 1);

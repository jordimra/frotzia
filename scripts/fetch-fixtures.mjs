// Descarga las historias de prueba listadas en fixtures/stories/manifest.json.
// Idempotente: si el fichero ya existe con el hash esperado, no vuelve a descargarlo.
// Falla si el hash descargado no coincide con el fijado en el manifiesto.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const storiesDir = join(root, "fixtures", "stories");
const manifest = JSON.parse(readFileSync(join(storiesDir, "manifest.json"), "utf8"));

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

let failures = 0;
for (const story of manifest.stories) {
  const target = join(storiesDir, story.file);
  if (existsSync(target) && sha256(readFileSync(target)) === story.sha256) {
    console.log(`OK      ${story.file} (ya presente)`);
    continue;
  }
  const res = await fetch(story.url);
  if (!res.ok) {
    console.error(`ERROR   ${story.file}: HTTP ${res.status} desde ${story.url}`);
    failures++;
    continue;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const actual = sha256(buf);
  if (actual !== story.sha256) {
    console.error(`ERROR   ${story.file}: hash ${actual} no coincide con ${story.sha256}`);
    failures++;
    continue;
  }
  const tmp = `${target}.tmp`;
  writeFileSync(tmp, buf);
  if (existsSync(target)) unlinkSync(target);
  renameSync(tmp, target);
  console.log(`DESCARGADO ${story.file} (${buf.length} bytes)`);
}

if (failures > 0) {
  process.exit(1);
}

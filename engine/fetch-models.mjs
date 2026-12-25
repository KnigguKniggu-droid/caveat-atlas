// Puts the two AI models in public/models/v1. They are too large for the repository.
// Every file must match the size and SHA-256 in model-files.mjs. Files that already match are left alone.
//   node engine/fetch-models.mjs [folder]
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODEL_FILES } from './model-files.mjs';

const root = path.resolve(process.argv[2] ?? fileURLToPath(new URL('../public/models/v1', import.meta.url)));
const TRIES = 4;

async function isRight(file, size, sha256) {
  const info = await stat(file).catch(() => null);
  if (info?.size !== size) return false;
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex') === sha256;
}

/** Writes to a .part file first, so a broken download can never pass for a model. */
async function download(url, to, size, sha256) {
  const part = `${to}.part`, hash = createHash('sha256'), out = await open(part, 'w');
  let got = 0;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
    if (!response.ok) throw new Error(`status ${response.status}`);
    for await (const chunk of response.body) {
      got += chunk.length;
      if (got > size) throw new Error(`more than the expected ${size} bytes`);
      hash.update(chunk); await out.writeFile(chunk);
    }
    if (got !== size) throw new Error(`${got} of ${size} bytes`);
    if (hash.digest('hex') !== sha256) throw new Error('the SHA-256 is not the expected one');
  } catch (error) { await out.close(); await rm(part, { force: true }); throw error; }
  await out.close(); await rename(part, to);
}

let failed = 0;
for (const [name, { repo, revision, files }] of Object.entries(MODEL_FILES)) for (const [file, [size, sha256]] of Object.entries(files)) {
  const to = path.join(root, name, file), label = `${name}/${file}`;
  if (await isRight(to, size, sha256)) { console.log(`ok          ${label}`); continue; }
  await mkdir(path.dirname(to), { recursive: true });
  for (let n = 1; ; n++) {
    try {
      await download(`https://huggingface.co/${repo}/resolve/${revision}/${file}`, to, size, sha256);
      console.log(`downloaded  ${label} (${(size / 1e6).toFixed(1)} MB)`); break;
    } catch (error) {
      console.error(`try ${n} of ${TRIES}  ${label}: ${error.cause?.code ?? error.message}`);
      if (n === TRIES) { failed++; break; }
      await new Promise(done => setTimeout(done, 1000 * 2 ** n));
    }
  }
}
if (failed) { console.error(`${failed} model files are missing. Run this command again.`); process.exitCode = 1; }
else console.log(`Models are ready in ${root}`);

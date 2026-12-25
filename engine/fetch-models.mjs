// Puts the two AI models in public/models/v1. They are too large for the repository.
// Every file must match the size and SHA-256 in model-files.mjs. Files that already match are left alone.
//   node engine/fetch-models.mjs [folder]
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GPU_FILES, MODEL_FILES } from './model-files.mjs';
import { packModel } from './pack-model.mjs';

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
/** Puts one file in place. With `pack`, the download is only the source: it is packed, checked and removed. */
async function get(name, file, size, sha256, pack) {
  const { repo, revision } = MODEL_FILES[name], label = `${name}/${pack ? pack[0] : file}`, last = path.join(root, name, pack ? pack[0] : file), to = pack ? `${last}.source` : last;
  if (await isRight(last, ...(pack ? pack.slice(1) : [size, sha256]))) return console.log(`ok          ${label}`);
  await mkdir(path.dirname(to), { recursive: true });
  for (let n = 1; ; n++) {
    try {
      await download(`https://huggingface.co/${repo}/resolve/${revision}/${file}`, to, size, sha256);
      if (pack) {
        await writeFile(`${last}.part`, packModel(await readFile(to))); await rm(to);
        if (!await isRight(`${last}.part`, ...pack.slice(1))) throw new Error('the packed file is not the expected one');
        await rename(`${last}.part`, last);
      }
      console.log(`${pack ? 'packed    ' : 'downloaded'}  ${label} (${((pack ? pack[1] : size) / 1e6).toFixed(1)} MB)`); break;
    } catch (error) {
      console.error(`try ${n} of ${TRIES}  ${label}: ${error.cause?.code ?? error.message}`);
      if (n === TRIES) { failed++; break; }
      await new Promise(done => setTimeout(done, 1000 * 2 ** n));
    }
  }
}
for (const [name, { files }] of Object.entries(MODEL_FILES)) for (const [file, [size, sha256]] of Object.entries(files)) await get(name, file, size, sha256);
for (const [name, { source, file }] of Object.entries(GPU_FILES)) await get(name, ...source, file);
if (failed) { console.error(`${failed} model files are missing. Run this command again.`); process.exitCode = 1; }
else console.log(`Models are ready in ${root}`);

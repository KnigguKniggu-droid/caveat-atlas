// Bundles the two workers and copies the ONNX runtime next to it.
import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
const dist = 'node_modules/onnxruntime-web/dist/';
await mkdir('public/vendor', { recursive: true }); await mkdir('public/engine', { recursive: true });
await Promise.all(['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'].map(f => copyFile(dist + f, `public/vendor/${f}`)));
for (const name of ['worker', 'figure-worker']) await build({ entryPoints: [`engine/${name}.mjs`], outfile: `public/engine/${name}.js`, bundle: true, format: 'esm', target: 'es2022', minify: true, legalComments: 'linked', conditions: ['onnxruntime-web-use-extern-wasm'] });

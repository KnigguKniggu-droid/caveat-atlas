// Bundles the workers and copies the ONNX runtimes next to them. gpu-worker.js is worker.mjs with the graphics card code. It and the larger asyncify runtime load only when the visitor turns the switch on.
import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
const dist = 'node_modules/onnxruntime-web/dist/';
await mkdir('public/vendor', { recursive: true }); await mkdir('public/engine', { recursive: true });
await Promise.all(['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm'].map(f => copyFile(dist + f, `public/vendor/${f}`)));
for (const [name, from] of [['worker', 'worker'], ['gpu-worker', 'worker'], ['figure-worker', 'figure-worker']]) await build({ entryPoints: [`engine/${from}.mjs`], outfile: `public/engine/${name}.js`, define: { USE_GPU: String(name === 'gpu-worker') }, bundle: true, format: 'esm', target: 'es2022', minify: true, legalComments: 'linked', conditions: ['onnxruntime-web-use-extern-wasm'] });

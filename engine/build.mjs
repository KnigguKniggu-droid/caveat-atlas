// Bundles the workers and copies the ONNX runtimes and pdf.js next to them. gpu-worker.js is worker.mjs with the graphics card code. It and the larger asyncify runtime load only when the visitor turns the switch on.
import { build } from 'esbuild';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
const dist = 'node_modules/onnxruntime-web/dist/';
await mkdir('public/vendor', { recursive: true }); await mkdir('public/engine', { recursive: true });
await Promise.all(['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm'].map(f => copyFile(dist + f, `public/vendor/${f}`)));
// pdf.js reads a PDF in the browser. The legacy build also runs in older browsers. The folder has the version, because /vendor is cached for a year.
const pdf = `public/vendor/pdfjs-${JSON.parse(await readFile('node_modules/pdfjs-dist/package.json', 'utf8')).version}/`; await mkdir(pdf, { recursive: true });
await Promise.all(['legacy/build/pdf.min.mjs', 'legacy/build/pdf.worker.min.mjs', 'LICENSE'].map(f => copyFile(`node_modules/pdfjs-dist/${f}`, pdf + f.split('/').pop())));
for (const [name, from] of [['worker', 'worker'], ['gpu-worker', 'worker'], ['figure-worker', 'figure-worker']]) await build({ entryPoints: [`engine/${from}.mjs`], outfile: `public/engine/${name}.js`, define: { USE_GPU: String(name === 'gpu-worker') }, bundle: true, format: 'esm', target: 'es2022', minify: true, legalComments: 'linked', conditions: ['onnxruntime-web-use-extern-wasm'] });

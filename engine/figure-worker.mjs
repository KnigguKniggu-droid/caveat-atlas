// Names the panels of one figure away from the page's own thread. Message in: { id, image: ImageBitmap | Blob, words: label and caption }. Message out: { id, panels, ms } or { id, error }.
import { FigureModel } from './figure.mjs';

const WEIGHTS = '/trained/figure-kind-v1.onnx';
let model = null;
const load = () => model ??= fetch(WEIGHTS).then(r => { if (!r.ok) throw new Error(`Model file failed to load (${r.status}).`); return r.arrayBuffer(); })
  .then(b => FigureModel.load(new Uint8Array(b))).catch(error => { model = null; throw error; });

// One figure at a time: a session cannot run twice at once.
let tail = Promise.resolve();
self.onmessage = ({ data }) => { tail = tail.then(() => handle(data)); };

async function handle({ id, image, words }) {
  try {
    const net = await load(), bitmap = image instanceof Blob ? await createImageBitmap(image) : image;
    const start = performance.now(), context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    const panels = await net.classify(context.getImageData(0, 0, bitmap.width, bitmap.height), undefined, words);
    bitmap.close();
    self.postMessage({ id, panels, ms: performance.now() - start });
  } catch (error) { console.error(error); self.postMessage({ id, error: 'The figure could not be read on this device.' }); }
}

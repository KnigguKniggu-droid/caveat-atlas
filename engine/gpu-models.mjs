// The same two models with 16-bit floats, packed by pack-model.mjs. Only gpu-worker.js holds this list. The tokenizer files are the ones in models.mjs.
import { MODELS } from './models.mjs';
export const GPU_MODELS = [
  { ...MODELS[0], file: 'onnx/model_gpu.onnx', bytes: 23_862_958 },
  { ...MODELS[1], file: 'onnx/model_gpu.onnx', bytes: 85_706_159 },
];

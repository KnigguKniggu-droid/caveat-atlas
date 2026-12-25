// Where each model file comes from, its size in bytes and its SHA-256. The revisions are fixed, so the files cannot change.
export const MODEL_FILES = {
  // An 8-bit ONNX copy of cross-encoder/ms-marco-MiniLM-L6-v2, Apache-2.0
  'rank-minilm': {
    repo: 'Xenova/ms-marco-MiniLM-L-6-v2', revision: 'a09144355adeed5f58c8ed011d209bf8ee5a1fec', files: {
      'config.json': [824, 'd827779a72d27ae68cf878a6fc2e954542663fe21ca515d9f4783fc96be2d37e'],
      'tokenizer.json': [711_396, 'd241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66'],
      'tokenizer_config.json': [1_242, '0b29c7bfc889e53b36d9dd3e686dd4300f6525110eaa98c76a5dafceb2029f53'],
      'onnx/model_quantized.onnx': [23_143_499, 'e9d8ebf845c413e981c175bfe49a3bfa9b3dcce2a3ba54875ee5df5a58639fbe'],
    },
  },
  // An 8-bit ONNX copy of deepset/tinyroberta-squad2, CC BY 4.0
  'qa-tinyroberta': {
    repo: 'onnx-community/tinyroberta-squad2-ONNX', revision: '7c9f69b7e6228375169a4553bcfa6639152e3a69', files: {
      'config.json': [815, 'c2321a2d8d4945ef0f26abfbb4aa9dded2a7ce14aa35bb8daa2eb94765629538'],
      'tokenizer.json': [3_558_647, '7b62d797c95d1563d3467f48daad0eca3e150f2d587e7e687b557c9ef1b25473'],
      'tokenizer_config.json': [1_250, '84a7845eb414a991a292bc75b709f5996589620e022188839e6a1362d1190c4d'],
      'onnx/model_quantized.onnx': [82_141_214, '4db70e7a019e32bf652fb9d30a5c24d18b6949fae2f1dd00d9fe6d43052b77cd'],
    },
  },
};
// The same two models with 16-bit floats, for visitors who turn on the graphics card. fetch-models.mjs downloads `source` and packs it into `file` with pack-model.mjs.
export const GPU_FILES = {
  'rank-minilm': {
    source: ['onnx/model_fp16.onnx', 45_609_313, 'a8b79f5c22bc717c0082cb30424365f59d6689b86cfa0c4b293832acf158c66f'],
    file: ['onnx/model_gpu.onnx', 23_149_496, 'da8573885a50982cbbede08426cdd2bc6d2b7de345ca2c453d64b0da78dc15ee'],
  },
  'qa-tinyroberta': {
    source: ['onnx/model_fp16.onnx', 163_229_074, 'e8a51309d4931e60ac98e29bff8eb95579e82088673f68c5f735db1cc6facf28'],
    file: ['onnx/model_gpu.onnx', 82_145_447, '95c77273a1b851a663eb23eb517d1611ff43ae7098411a5bce9aa7676aba023c'],
  },
};

// Order matters: ranker, then question answering. The files are listed in model-files.mjs.
// A changed model needs a new folder (v2), because browsers keep these files for a year.
export const MODELS = [
  { base: '/models/v1/rank-minilm', bytes: 23_856_961, maxLength: 256 },
  { base: '/models/v1/qa-tinyroberta', bytes: 85_701_926, maxLength: 384 },
];

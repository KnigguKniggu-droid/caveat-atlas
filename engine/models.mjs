// Order matters: ranker, question answering, inference.
export const MODELS = [
  { base: '/models/rank-minilm', bytes: 23_857_022, maxLength: 256 },
  { base: '/models/qa-tinyroberta', bytes: 85_701_926, maxLength: 384 },
  { base: '/models/nli-deberta-v3-xsmall', bytes: 96_036_091, maxLength: 256 },
];

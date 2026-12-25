import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELS } from '../engine/models.mjs';
import { MODEL_FILES } from '../engine/model-files.mjs';

test('the app asks for the files that the download script puts there', () => {
  assert.deepEqual(MODELS.map(m => m.base), Object.keys(MODEL_FILES).map(name => `/models/v1/${name}`));
});
test('the download bar uses the real sizes', () => {
  assert.deepEqual(MODELS.map(m => m.bytes), Object.values(MODEL_FILES).map(m => Object.values(m.files).reduce((n, [size]) => n + size, 0)));
});
test('every file has a fixed revision and a full hash', () => {
  for (const { revision, files } of Object.values(MODEL_FILES)) { assert.match(revision, /^[0-9a-f]{40}$/); for (const [, sha256] of Object.values(files)) assert.match(sha256, /^[0-9a-f]{64}$/); }
});

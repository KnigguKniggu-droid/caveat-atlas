import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers.mjs';

const { noId } = await load('src/check/load.ts');

test('a DOI with a typing mistake is named as one', () => {
  for (const x of ['10.1073pnas.1015950108', '1O.1073/pnas.1015950108', 'doi:l0.1073/pnas.1015950108', 'https://doi.org/10.1073pnas.1015950108']) assert.match(noId(x), /typing mistake/, x);
});
test('a news link gets the next step, not a request for a DOI', () => {
  for (const x of ['https://www.cnn.com/2024/05/08/health/ultraprocessed-foods/index.html', 'www.bbc.com/news/health-1073']) assert.match(noId(x), /no DOI/, x);
});
test('other text gets the general help', () => { for (const x of ['', 'sleep study', '1073', 'about 100 people']) assert.match(noId(x), /^Enter a DOI/, x); });

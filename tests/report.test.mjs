import test from 'node:test';
import assert from 'node:assert/strict';
import { load, paper, row, result } from './helpers.mjs';

const { report, bibtex } = await load('src/check/report.ts');
const claim = 'Handwriting helps children remember', study = paper(['Forty university students took part.'], { title: 'Writing | typing', authors: 'F. R. Van der Weel, A. L. H. Van der Meer', journal: 'Frontiers in psychology', year: '2024', retracted: false });
const text = report({ claim, paper: study, result: result(row('population', { text: 'children', start: 18, end: 26 }, 'Forty university students')), link: 'https://example.org/#x', date: 'December 25, 2026' });

test('the report holds the claim, the exact quote, its section, the mark and the link', () => {
  for (const part of [claim, '“Forty university students” (Methods)', '**Different**', 'https://example.org/#x', 'https://doi.org/10.1000/x', 'December 25, 2026']) assert.ok(text.includes(part), part);
});
test('a bar in a title cannot break the table or the sentence', () => assert.ok(text.includes('Writing \\| typing')));
test('the report repeats that a missing mark proves nothing', () => assert.match(text, /does not mean no problem/));
test('the BibTeX entry has the facts we know and leaves out the rest', () => {
  const entry = bibtex(study);
  assert.match(entry, /^@article\{weel2024,/); assert.match(entry, /author = \{F\. R\. Van der Weel and A\. L\. H\. Van der Meer\}/);
  assert.match(bibtex({ ...study, authors: 'Van der Weel FRR, Van der Meer ALH' }), /@article\{weel2024,[^]*author = \{Van der Weel, F\. R\. R\. and Van der Meer, A\. L\. H\.\}/);
  assert.doesNotMatch(bibtex(paper(['x'])), /journal|year|author/);
});
test('a retracted paper says so', () => assert.match(report({ claim, paper: { ...study, retracted: true }, result: result(), link: '', date: '' }), /has been retracted/));

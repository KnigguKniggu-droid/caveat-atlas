import test from 'node:test';
import assert from 'node:assert/strict';
import { europeQueries, fromEurope, openAlexQuery, order } from '../src/check/find.ts';
const paper = (title, abstract, more = {}) => ({ title, abstract, year: '2020', journal: null, doi: '10.1/' + title.length, pmid: null, pmcid: null, licence: null, url: '', openFullText: false, retracted: false, citedBy: 0, sources: ['Europe PMC'], ...more });
const first = (claim, ...list) => order(claim, list)[0].title;

test('a paper about the whole claim comes before one that shares a single word', () => assert.match(first('Handwriting helps children remember more than typing',
  paper('High-performance brain-to-text communication via handwriting', 'Handwriting or touch typing might be fast.'), paper('The impact of handwriting and typing practice in children', 'Children in the handwriting groups were more accurate.')), /practice in children/));
test('citations do not lift a famous paper that shares only everyday words', () => assert.match(first('People who write down three things they are grateful for each day feel happier.',
  paper('Introducing focus groups', 'People who cannot write feel that they have three things to say each day.', { citedBy: 90000 }), paper('A gratitude diary and happiness', 'Gratitude raised happiness in adults.')), /gratitude/));
test('an original study comes before a review of the same words, and a journal paper before a preprint', () => {
  const text = 'Coffee drinking and diabetes in adults.';
  assert.match(first('Drinking coffee prevents diabetes', paper('Coffee and diabetes, one', text, { kind: 'review' }), paper('Coffee and diabetes, two', text)), /two/);
  assert.match(first('Drinking coffee prevents diabetes', paper('Coffee and diabetes, one', text, { preprint: true }), paper('Coffee and diabetes, two', text)), /two/);
});
test('the kind of paper is read from its labels', () => {
  const kind = (title, ...pubType) => fromEurope({ title, pubTypeList: { pubType } }).kind;
  assert.equal(kind('Coffee and diabetes', 'Journal Article'), 'study'); assert.equal(kind('Coffee and diabetes', 'Review'), 'review'); assert.equal(kind('Coffee: a meta-analysis', 'Journal Article'), 'pooled'); assert.equal(kind('Coffee', 'Letter'), 'comment');
  assert.equal(fromEurope({ title: 'Coffee', source: 'PPR' }).preprint, true);
});
test('everyday words are not required, and the words of papers are asked for too', () => {
  const [strict] = europeQueries('Raising the minimum wage does not cut jobs in restaurants'); assert.match(strict, /"jobs" OR "job" OR employ/); assert.doesNotMatch(strict, /raising|"cut"/i);
  assert.match(openAlexQuery('Students who take notes by hand remember lectures'), /longhand/); assert.doesNotMatch(openAlexQuery('Lettuce picked with one hand lasts'), /longhand/);
  assert.doesNotMatch(europeQueries('The constructor of bridges was grateful')[0], /function|native/); // names that every JavaScript object has
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers.mjs';

const { nowhere } = await load('src/check/unread.ts');
const paper = text => ({ title: 'Safety of blood tests', sections: [{ title: 'Methods', type: 'methods', sentences: [{ id: 'a', text }] }] });
const row = (claim, words, status) => ({ key: 'population', status, claim: { start: claim.indexOf(words), end: claim.indexOf(words) + words.length, text: words } });

test('a word that the paper never uses is named', () => assert.deepEqual(nowhere('Social media teaches midwives about needle safety', [], paper('Phlebotomists used social media and learned about needles.')), ['midwives']));
test('another form of the word counts as used', () => assert.deepEqual(nowhere('Midwives use social media', [], paper('Each midwife used a social media platform.')), []));
test('everyday words are not named', () => assert.deepEqual(nowhere('It almost doubled in twelve weeks and went away', [], paper('Values rose.')), []));
test('words of a matched condition are left out, words of an open one stay', () => {
  const claim = 'Teenagers sleep longer', text = paper('Adults sleep longer.');
  assert.deepEqual(nowhere(claim, [row(claim, 'Teenagers', 'same')], text), []); assert.deepEqual(nowhere(claim, [row(claim, 'Teenagers', 'not-stated')], text), ['Teenagers']);
});
test('another spelling, an old plural or a hyphen counts as used', () => {
  for (const [claim, text] of [['Losing teeth changes the jaw', 'Tooth loss changes the jaw.'], ['Tumour cells were sorted', 'We sorted tumor cells.'], ['A robot was misunderstood by pupils', 'Pupils had misunderstandings with a robot.'],
    ['Haemoglobin fell in anaemia', 'Hemoglobin fell in anemia.'], ['Mice sleep', 'Each mouse slept.'], ['Nonsmokers cough', 'A non-smoker coughs.'], ['Ageing harms neighbourhoods', 'Aging harms a neighborhood.']])
    assert.deepEqual(nowhere(claim, [], paper(text)), [], claim);
});
test('any form of an everyday word is left out', () => assert.deepEqual(nowhere('The strongest shops sold more, getting bigger and making happier lives', [], paper('Shops and happiness.')), []));
test('a word that is really missing is still named', () => assert.deepEqual(nowhere('Oleander shrubs cool the city', [], paper('Shrubs cool a city.')), ['Oleander']));

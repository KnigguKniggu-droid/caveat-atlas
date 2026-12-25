// The rules on five fixed cases. The models are replaced, so a failure here is a change in the rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { check } from '../engine/check.mjs';
import { load } from './helpers.mjs';

const { verify } = await load('src/check/verify.ts');
const words = t => new Set(t.toLowerCase().match(/[a-z]+/g));
/** The ranker counts shared words. The question model never finds an answer. */
export const quiet = {
  rank: async pairs => pairs.map(([a, b]) => { const w = words(b); return [...words(a)].filter(x => w.has(x)).length; }),
  qaAll: async pairs => pairs.map(() => ({ text: '', at: -1, score: 0, none: 10 })),
  qa: async () => ({ answer: '', noAnswer: 1 }),
};
const study = (methods, results, abstract = []) => ({
  id: 'x', title: '', url: '', source: '', coverage: 'full-text',
  sections: [['abstract', abstract], ['methods', methods], ['results', results]].filter(([, list]) => list.length).map(([type, list]) => ({ title: type, type, sentences: list.map((text, i) => ({ id: `${type}${i}`, text })) })),
});

export const CASES = [
  {
    name: 'children in the claim, university students in the study; memory in the claim, brain signals in the study',
    claim: 'Handwriting helps children remember more than typing',
    paper: study(
      ['We recruited 36 university students.', 'Participants wrote words by hand with a digital pen.', 'They also typed the same words on a keyboard.', 'EEG was recorded during the whole task.'],
      ['EEG connectivity was higher during handwriting than during typing.', 'Brain connectivity increased in the theta band.', 'Brain activity was significantly lower during typing.', 'Connectivity patterns showed a clear difference between handwriting and typing.']),
    want: { population: 'different', method: 'same', setting: 'not-in-claim', measure: 'different', value: 'not-in-claim' },
    quote: /university students/,
  },
  {
    name: 'every condition in the claim matches',
    claim: 'Coffee improves reaction times in university students',
    paper: study(
      ['We recruited 48 university students.', 'Each student drank one cup of coffee or water.', 'Reaction times were measured with a button task.'],
      ['Reaction times were significantly faster after coffee than after water.']),
    want: { population: 'same', method: 'same', setting: 'not-in-claim', measure: 'same', value: 'not-in-claim' },
    quote: /university students/,
  },
  {
    name: 'women in the claim, mice in the study',
    claim: 'Fasting reduces body fat in women',
    paper: study(
      ['Male mice were purchased and housed in groups of four.', 'Mice were randomly assigned to daily fasting or free feeding.', 'Mice were given water at all times.', 'Body fat was measured by scan.'],
      ['Body fat was significantly lower in mice after fasting.', 'Fasting did not change the water intake of the mice.']),
    want: { population: 'different', method: 'same', setting: 'not-in-claim', measure: 'same', value: 'not-in-claim' },
    quote: /mice/i,
  },
  {
    name: 'a number that the paper never gives is not confirmed, and never called different',
    claim: 'Vitamin D cut colds by 40% in adults',
    paper: study(
      ['We enrolled 200 adults.', 'Participants took vitamin D or a placebo each day.', 'We recorded the number of colds.'],
      ['Vitamin D reduced colds by 12% in these adults.', 'The number of colds was lower with vitamin D than with placebo.']),
    want: { population: 'same', method: 'same', setting: 'not-in-claim', measure: 'same', value: 'not-stated' },
  },
  {
    // The rules take the study's length from the abstract. A time that is only in the methods can belong to another step.
    name: 'another length of time in the abstract',
    claim: 'Walking for 12 weeks lowered blood pressure in adults',
    paper: study(
      ['We recruited 60 adults.', 'Participants completed a walking programme for 8 weeks.', 'Blood pressure was measured before and after walking.'],
      ['Blood pressure was significantly lower at the end.'],
      ['We tested whether 8 weeks of walking changes blood pressure in adults.']),
    want: { population: 'same', method: 'same', setting: 'different', measure: 'same', value: 'not-in-claim' },
    quote: /8 weeks/,
  },
];
const statuses = rows => Object.fromEntries(rows.map(r => [r.key, r.status]));

for (const { name, claim, paper, want, quote } of CASES) test(name, async () => {
  const { rows } = verify(await check({ claim, sections: paper.sections }, quiet), claim, paper);
  assert.deepEqual(statuses(rows), want);
  const text = new Map(paper.sections.flatMap(s => s.sentences.map(x => [x.id, x.text])));
  for (const r of rows) {
    if (r.claim) assert.equal(claim.slice(r.claim.start, r.claim.end), r.claim.text);
    if (r.paper) assert.ok(text.get(r.paper.sentenceId).includes(r.paper.quote), r.paper.quote);
    if (r.status === 'same' || r.status === 'different') assert.ok(r.paper, `${r.key} has no quote`);
  }
  if (quote) assert.match(rows.find(r => r.status === 'different' || r.key === 'population').paper.quote, quote);
});

test('a question model that invents words cannot put them on the screen', async () => {
  const invented = '99 imaginary students', { claim, paper } = CASES[0];
  const liar = { ...quiet, qaAll: async pairs => pairs.map(() => ({ text: invented, at: 0, score: 100, none: 0 })) };
  const raw = await check({ claim, sections: paper.sections }, liar);
  assert.ok(raw.rows.some(r => r.paper?.quote === invented), 'the invented words never reached the gate, so this test proves nothing');
  assert.doesNotMatch(JSON.stringify(verify(raw, claim, paper)), /imaginary/);
});

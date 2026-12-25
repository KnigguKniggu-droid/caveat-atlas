import test from 'node:test';
import assert from 'node:assert/strict';
import { load, paper, result, row, span } from './load.mjs';

const { verify, headline, unrelated } = await load('verify.ts');
const text = 'We recorded 36 university students (20 women) at 21 \u00b0C, p < 0.05.';
const claim = 'Handwriting helps children remember.';
const children = span(claim, 'children');
const one = (r, c = claim, p = paper([text])) => verify(result(r), c, p).rows[0];

test('an exact quote is kept as it is', () => {
  const out = one(row('population', children, '36 university students'));
  assert.equal(out.paper.quote, '36 university students');
  assert.equal(out.status, 'different');
});

for (const [name, quote] of Object.entries({
  'one changed digit': '35 university students',
  'other case': '36 University students',
  'a doubled space': '36  university students',
  'a no-break space': '36\u00a0university students',
  'a hyphen for a space': '36 university-students',
  'a letter from another alphabet': '36 university student\u0455',
  'a zero-width space': '36 univer\u200bsity students',
  'an added full stop': '36 university students.',
  'joined text with an ellipsis': '36 university ... p < 0.05',
  'markup': '<b>36 university students</b>',
  'an escaped sign': 'p &lt; 0.05',
  'another form of the degree sign': '21 \u00baC',
})) test(`a quote with ${name} is dropped`, () => {
  const out = one(row('population', children, quote));
  assert.equal(out.paper, null);
  assert.equal(out.status, 'not-stated');
});

test('a quote from the wrong sentence is dropped', () => {
  const p = paper([text, 'Mice were not used.']);
  assert.equal(one(row('population', children, '36 university students', 'different', 's1'), claim, p).paper, null);
  assert.equal(one(row('population', children, '36 university students', 'different', 'nowhere'), claim, p).paper, null);
});

test('an empty or blank quote is no evidence', () => {
  for (const quote of ['', ' ', '\u00a0']) {
    const out = one(row('population', children, quote, 'same'), claim, paper([text, `a\u00a0b`]));
    assert.equal(out.paper, null, JSON.stringify(quote));
    assert.equal(out.status, 'not-stated', JSON.stringify(quote));
  }
});

test('a claim span must be real words at the stated place', () => {
  const bad = {
    'wrong offset': { ...children, start: children.start + 1, end: children.end + 1 },
    'text not in claim': { text: 'adults', start: 0, end: 6 },
    'empty span': { text: '', start: 5, end: 5 },
    'span past the end': { text: '', start: 900, end: 905 },
    'counted from the end': { text: 'remember', start: -9, end: -1 },
  };
  for (const [name, value] of Object.entries(bad)) {
    const out = one(row('population', value, '36 university students'));
    assert.equal(out.claim, null, name);
    assert.equal(out.status, 'not-in-claim', name);
  }
});

test('no row says same or different without both quotes', () => {
  for (const status of ['same', 'different']) {
    assert.equal(one(row('population', null, '36 university students', status)).status, 'not-in-claim');
    assert.equal(one(row('population', children, null, status)).status, 'not-stated');
  }
});

test('markup and other alphabets compare as plain text', () => {
  const cases = [
    ['<img src=x onerror=alert(1)> helps', '<img src=x onerror=alert(1)>', 'We used <script>alert(1)</script> tags.', '<script>alert(1)</script>'],
    ['\u5b66\u751f\u306f\u6f22\u5b57\u3092\u899a\u3048\u308b', '\u5b66\u751f', '\u88ab\u9a13\u8005\u306f\u5927\u5b66\u751f36\u540d\u3067\u3042\u3063\u305f\u3002', '\u5927\u5b66\u751f36\u540d'],
    ['\u0627\u0644\u0623\u0637\u0641\u0627\u0644 \u064a\u062a\u0630\u0643\u0631\u0648\u0646', '\u0627\u0644\u0623\u0637\u0641\u0627\u0644', '\u0634\u0627\u0631\u0643 36 \u0637\u0627\u0644\u0628\u0627', '36 \u0637\u0627\u0644\u0628\u0627'],
    ['\ud83e\uddd2\ud83c\udffd learn', '\ud83e\uddd2\ud83c\udffd', 'We asked \ud83d\udc69\u200d\ud83d\udd2c twice.', '\ud83d\udc69\u200d\ud83d\udd2c'],
  ];
  for (const [c, words, source, quote] of cases) {
    const out = one(row('population', span(c, words), quote), c, paper([source]));
    assert.equal(out.claim.text, words);
    assert.equal(out.paper.quote, quote);
  }
});

test('a note with a quote passes the same gate', () => {
  const base = result(row('population', children, '36 university students'));
  const kept = note => verify({ ...base, notes: [note] }, claim, paper([text])).notes.length;
  assert.equal(kept({ kind: 'cause', words: 'helps', quote: '36 university students', sentenceId: 's0' }), 1);
  assert.equal(kept({ kind: 'cause', words: 'helps', quote: 'a survey', sentenceId: 's0' }), 0);
  assert.equal(kept({ kind: 'cause', words: 'helps', quote: '36 university students', sentenceId: 'nope' }), 0);
  assert.equal(kept({ kind: 'cause', words: 'helps', quote: 'a survey nobody can find' }), 0, 'a quote without a sentence cannot be checked');
  assert.equal(kept({ kind: 'comparison', words: 'more than typing' }), 1);
  assert.deepEqual(verify({ ...base, notes: undefined }, claim, paper([text])).notes, []);
});

test('verify does not change its input, and survives an empty paper', () => {
  const input = result(row('population', children, 'not there'));
  const before = structuredClone(input);
  assert.equal(verify(input, claim, { ...paper([]), sections: [] }).rows[0].status, 'not-stated');
  assert.deepEqual(input, before);
});

test('the headline never sounds more certain than the rows', () => {
  const rows = (...s) => s.map(status => ({ status }));
  assert.equal(headline(rows('different', 'different', 'same', 'not-stated'), 'full-text'), '2 differ, 1 same, 1 not confirmed');
  assert.match(headline(rows('different'), 'full-text'), /^1 differs$/);
  assert.match(headline(rows('not-stated'), 'full-text'), /not confirmed/);
  assert.match(headline(rows('same', 'not-stated'), 'abstract'), /not confirmed.*abstract/);
  assert.doesNotMatch(headline(rows('same', 'not-in-claim'), 'full-text'), /true|proven|verified/i);
  for (const none of [rows('not-in-claim'), []]) assert.match(headline(none, 'full-text'), /could not read a condition/);
  assert.equal(unrelated(rows('different', 'not-stated', 'different')), true);
  assert.equal(unrelated(rows('different', 'not-stated', 'same')), false);
});

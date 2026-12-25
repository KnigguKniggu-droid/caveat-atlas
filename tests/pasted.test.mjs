import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { isId, isPasted, pastedPaper } = await load('pasted.ts');
const all = p => p.sections.flatMap(s => s.sentences);
const long = 'We gave 36 university students a pen. They wrote each word twice. ';

test('identifiers are looked up, not treated as text', () => {
  for (const id of ['10.3389/fpsyg.2023.1219945', 'https://doi.org/10.1002/(SICI)1097-4679(199911)55:11<1243::AID>3.0.CO;2-K', 'doi: 10.7717/peerj.4375', 'PMC10853352', ' PMC10853352\n', ''])
    { assert.equal(isPasted(id), false, id); if (id) assert.equal(isId(id), true, id); }
});

test('text is never taken for an identifier, because identifiers are sent to the server', () => {
  const cases = {
    'long English': long.repeat(5),
    'long Chinese, which has no spaces': '\u6211\u4eec\u7814\u7a76\u4e86\u4e09\u5341\u516d\u540d\u5927\u5b66\u751f\u3002'.repeat(20),
    'a short private abstract': 'We gave 20 mice an unpublished drug.\nThey slept longer.',
    'one short private sentence': 'We gave twenty mice an unpublished drug and they slept two hours longer.',
  };
  for (const [name, value] of Object.entries(cases)) assert.equal(isId(value), false, name);
  assert.equal(isPasted(cases['long English']), true);
  assert.equal(isPasted(cases['long Chinese, which has no spaces']), true, 'long text without spaces is refused as a wrong ID');
});

test('sentences keep every word, in order, with unique ids', () => {
  const p = pastedPaper(`${long}\n\n${long}`);
  assert.equal(p.sections.length, 2);
  assert.equal(all(p).length, 4);
  assert.equal(new Set(all(p).map(s => s.id)).size, 4);
  assert.equal(all(p).map(s => s.text).join(' '), `${long}${long}`.trim());
});

test('200,000 characters take under two seconds, and more is cut there', () => {
  const text = long.repeat(Math.ceil(300_000 / long.length)), t0 = performance.now();
  const p = pastedPaper(text), ms = performance.now() - t0;
  assert.ok(ms < 2000, `${ms} ms`);
  const kept = all(p).map(s => s.text).join(' ').length;
  assert.ok(kept <= 200_000 && kept > 199_000, `${kept} characters`);
});

test('a cut-off paper says so', () => {
  const p = pastedPaper(long.repeat(Math.ceil(300_000 / long.length)));
  assert.equal(p.truncated, true);
  assert.equal(pastedPaper(long).truncated, false);
});

test('one endless line, blank lines and Windows line ends do not hang or crash', () => {
  const t0 = performance.now();
  for (const text of ['a'.repeat(200_000), '\n'.repeat(200_000), ' \n'.repeat(100_000), '. '.repeat(100_000), '<'.repeat(200_000)]) pastedPaper(text);
  assert.ok(performance.now() - t0 < 5000, `${performance.now() - t0} ms`);
  assert.equal(pastedPaper(`${long}\r\n\r\n${long}`).sections.length, 2);
});

test('empty and blank text give an empty paper, not a crash', () => {
  for (const text of ['', ' ', '\n\n\n', '\u00a0']) assert.deepEqual(pastedPaper(text).sections, []);
});

test('other alphabets split into sentences and markup stays plain text', () => {
  assert.equal(all(pastedPaper('\u88ab\u9a13\u8005\u306f36\u540d\u3067\u3042\u308b\u3002\u5168\u54e1\u304c\u66f8\u3044\u305f\u3002')).length, 2);
  assert.equal(all(pastedPaper('\u0936\u094b\u0927 \u092e\u0947\u0902 36 \u091b\u093e\u0924\u094d\u0930 \u0925\u0947\u0964 \u0938\u092c\u0928\u0947 \u0932\u093f\u0916\u093e\u0964')).length, 2);
  assert.equal(all(pastedPaper('\u0634\u0627\u0631\u0643 36 \u0637\u0627\u0644\u0628\u0627. \u0643\u062a\u0628 \u0627\u0644\u062c\u0645\u064a\u0639.')).length, 2);
  assert.equal(all(pastedPaper('<script>alert(1)</script> was used.'))[0].text, '<script>alert(1)</script> was used.');
});

test('common abbreviations do not break a quote in two', () => {
  const texts = all(pastedPaper('Samples were heated (approx. 21 C) by Smith et al. in 2020. We used e.g. mice vs. rats. Fig. 2 shows this.')).map(s => s.text);
  assert.deepEqual(texts.length, 3, JSON.stringify(texts));
});

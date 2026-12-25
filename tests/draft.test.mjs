// Whole-draft check: which paper each claim is linked to, and where notes and red marks go. Nothing here needs the network.
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
registerHooks({ resolve: (name, context, next) => next(name.startsWith('@/') ? new URL(`../src/${name.slice(2)}.ts`, import.meta.url).href : /^\.\.?\/[\w/-]+$/.test(name) ? `${name}.ts` : name, context) });
const { parseDraft } = await import('../src/draft/parse.ts');
const { marksIn, runDraft, withNotes } = await import('../src/draft/run.ts');
const { engine } = await import('../src/check/engine.ts');

const WEEL = '10.3389/fpsyg.2023.1219945', PHONE = '10.1038/s41598-023-36256-4', FAST = '10.1186/s12967-016-1044-0', SLEEP = '10.1038/s41539-019-0055-z';
const NUMBERED = `\n\nReferences\n[1] Weel F. Writing. 2024. doi:${WEEL}\n[2] Skowronek J. Phones. 2023. doi:${PHONE}\n[3] Moro T. Fasting. 2016. doi:${FAST}`;
/** Every test also proves that the offsets point into the untouched draft, because the screen cuts the text with them. */
const read = text => {
  const out = parseDraft(text); let from = 0;
  for (const s of out) { assert.ok(s.start >= from && s.end > s.start && s.end <= text.length, 'offsets go forward'); from = s.end; const first = s.claim.match(/\p{L}{2,}/u)[0]; assert.ok(text.slice(s.start, s.end).toLowerCase().includes(first.toLowerCase()), `"${first}" stands in the draft`); }
  return out;
};
const links = text => read(text).map(s => [s.claim, s.ids]);

test('APA: names, "et al.", particles and several years', () => {
  assert.deepEqual(links(`Writing lights up the brain (Van der Weel & Van der Meer, 2024). Phones hurt memory (see also Skowronek et al., 2023, p. 4; Moro, 2016).\n\nReferences\nMoro, T., & Paoli, A. (2016). Fasting. https://doi.org/${FAST}\nSkowronek, J., Seifert, A., & Lindberg, S. (2023). Phones. https://doi.org/${PHONE}\nVan der Weel, F. R., & Van der Meer, A. L. H. (2024). Writing. https://doi.org/${WEEL}`),
    [['Writing lights up the brain', [WEEL]], ['Phones hurt memory', [PHONE, FAST]]]);
});
test('Vancouver numbers: ranges, neighbours and "[1]-[3]"', () => {
  assert.deepEqual(links(`Trials agree [1–3]. Phones hurt memory [2],[3]. Mice sleep [1]-[3].${NUMBERED}`).map(x => x[1]), [[WEEL, PHONE, FAST], [PHONE, FAST], [WEEL, PHONE, FAST]]);
});
test('a confidence interval is not a citation', () => {
  assert.deepEqual(links(`The effect was small (95% CI [1, 3]) in 40 adults [2]. Values lie in [0, 1]. Recall rose by 2.1 [1, 3] points.${NUMBERED}`).map(x => x[1]), [[PHONE], [], []]);
});
test('superscripts, footnotes and Nature style', () => {
  const list = `\n\nReferences\n1. Weel F. Writing. 2024. doi:${WEEL}\n2. Skowronek J. Phones. 2023. doi:${PHONE}\n3. Moro T. Fasting. Nature 13, 9363 (2016).`;
  assert.deepEqual(links(`Writing helps recall.¹ Phones hurt memory²,³. The R² was high.${list}`), [['Writing helps recall', [WEEL]], ['Phones hurt memory', [PHONE]], ['The R² was high', []]]);
  assert.deepEqual(links(`Writing helps recall.1 Phones hurt memory2,3. It took 24 men in 2016.${list}`).map(x => x[1]), [[WEEL], [PHONE], []]);
  assert.deepEqual(links(`Writing helps recall.[^1] Phones hurt memory.[^2]\n\n[^1]: Weel, F. (2024). Writing. https://doi.org/${WEEL}\n[^2]: Skowronek, J. (2023). Phones. https://doi.org/${PHONE}`).map(x => x[1]), [[WEEL], [PHONE]]);
  assert.deepEqual(links(`We used omega3 oil and vitamin B12.${list}`)[0][1], []);
});
test('each paper is checked against its own part of the sentence', () => {
  assert.deepEqual(links(`Phones hurt memory in students [2], writing helps recall in children [1], and fasting lowers fat mass in men [3].${NUMBERED}`), [['Phones hurt memory in students', [PHONE]], ['Writing helps recall in children', [WEEL]], ['Fasting lowers fat mass in men', [FAST]]]);
  assert.deepEqual(links(`Phones hurt memory (${PHONE}), and sleep helps grades (https://doi.org/${SLEEP}).`), [['Phones hurt memory', [PHONE]], ['Sleep helps grades', [SLEEP]]]);
  for (const text of ['Phones [2] and tablets [1] hurt memory.', 'Sleep helps memory in children [1] and adults [2].', 'Sleep helps memory in young children [1], but not in older adults [2].']) { const [s] = read(text + NUMBERED); assert.deepEqual([s.ids, s.cites, s.mixed], [[], true, true]); }
});
test('two papers that fit the same citation give no link', () => {
  const list = `\n\nReferences\nSmith, J., & Lee, K. (2020). Sleep. https://doi.org/${SLEEP}\nSmith, A., & Moe, P. (2020). Coffee. https://doi.org/${PHONE}`;
  assert.deepEqual(links(`Sleep helps memory (Smith et al., 2020). Coffee hurts sleep (Smith & Moe, 2020). Tea helps too (Smith & Roe, 2020).${list}`).map(x => x[1]), [[], [PHONE], []]);
  assert.deepEqual(links(`Sleep helps memory (Smith, 2020a). Coffee hurts sleep (Smith, 2020b). Tea helps (Smith, 2020).\n\nReferences\nSmith, J. (2020a). Sleep. https://doi.org/${SLEEP}\nSmith, J. (2020b). Coffee. https://doi.org/${PHONE}`).map(x => x[1]), [[SLEEP], [PHONE], []]);
});
test('a list with line breaks inside its entries never gives an entry its neighbour’s DOI', () => {
  assert.deepEqual(links(`A thing is so (Lee, 2019). Phones hurt memory (Skowronek, 2023). A guide says so (World Health Organization, 2020).\n\nReferences\n\nLee, K. (2019). A paper with no DOI that is long and\n   wraps. Journal of Things, 3, 4.\nSkowronek, J. (2023). The mere presence of a\n   smartphone. https://doi.org/${PHONE}\nWorld Health Organization. (2020). Guide\n   book. https://doi.org/${FAST}`).map(x => x[1]), [[], [PHONE], [FAST]]);
  assert.deepEqual(links(`Writing helps [1]. Phones hurt [2].\n\nReferences\n1.\tWeel F. Writing by hand leads to\n14. Front Psychol. 2024.\n2.\tSkowronek J. Phones.\nSci Rep. 2023. doi: 10.1038/s41598-023-\n36256-4`).map(x => x[1]), [[], [PHONE]]);
});
test('an unnumbered list is counted by entries, not by lines', () => {
  assert.deepEqual(links(`Phones hurt memory [1]. Writing helps [2].\n\nReferences\nSkowronek, J. (2023). Phones. https://doi.org/${PHONE}\nVan der Weel, F. (2024). Writing. https://doi.org/${WEEL}`).map(x => x[1]), [[PHONE], [WEEL]]);
});
test('names in other languages, straight and curly apostrophes', () => {
  assert.deepEqual(links(`Sleep helps (Müller-Lüdenscheidt et al., 2020). Coffee hurts (Øvergård & Łukasiewicz, 2021). Tea helps (O’Brien, 2019). Milk helps (García Márquez et al., 2018).\n\nLiteraturverzeichnis\nMüller-Lüdenscheidt, K. (2020). A. https://doi.org/10.1000/a1\nØvergård, K., & Łukasiewicz, J. (2021). B. https://doi.org/10.1000/a2\nO'Brien, P. (2019). C. https://doi.org/10.1000/a3\nGarcía Márquez, G. (2018). D. https://doi.org/10.1000/a4`).map(x => x[1][0]), ['10.1000/a1', '10.1000/a2', '10.1000/a3', '10.1000/a4']);
});
test('links: tracking parameters, "/full", brackets, "%2F", PMC addresses and one paper written twice', () => {
  assert.deepEqual(links(`Phones hurt memory (https://doi.org/${PHONE}?utm_source=chatgpt.com). Writing helps (https://www.frontiersin.org/articles/${WEEL}/full). Aspirin works (https://doi.org/10.1016/S0140-6736(05)67394-1). It works (https://doi.org/10.1016%2FS0140-6736%2805%2967394-1). Typing is fast (https://pmc.ncbi.nlm.nih.gov/articles/PMC10853352/?report=reader#abc). Phones hurt twice (${PHONE}; https://doi.org/${PHONE.toUpperCase()}).`),
    [['Phones hurt memory', [PHONE]], ['Writing helps', [WEEL]], ['Aspirin works', ['10.1016/S0140-6736(05)67394-1']], ['It works', ['10.1016/S0140-6736(05)67394-1']], ['Typing is fast', ['PMC10853352']], ['Phones hurt twice', [PHONE]]]);
});
test('numbered claims are claims, not a reference list', () => {
  assert.deepEqual(links(`1. Phones hurt memory (${PHONE}).\n2. Writing helps recall (${WEEL}).`), [['Phones hurt memory', [PHONE]], ['Writing helps recall', [WEEL]]]);
});
test('lines wrapped by a PDF stay one sentence', () => {
  assert.deepEqual(links(`Writing by hand lights up more of the brain than typing does, as many teachers\nhave long believed [1].${NUMBERED}`), [['Writing by hand lights up more of the brain than typing does, as many teachers have long believed', [WEEL]]]);
});
test('empty text, a lone DOI and a lone list give nothing to check', () => { for (const text of ['', ' \n ', PHONE, `References\nSkowronek, J. (2023). T. https://doi.org/${PHONE}`]) assert.deepEqual(parseDraft(text), []); });
test('the saved example keeps its sentences', () => {
  const saved = JSON.parse(readFileSync(new URL('../src/draft/first-draft.json', import.meta.url), 'utf8')), list = read(saved.text);
  for (const p of saved.pairs) { assert.equal(list[p.sentence].claim, p.claim); assert.ok(list[p.sentence].ids.includes(p.id)); }
});

const row = (claim, text, start = claim.toLowerCase().indexOf(text)) => ({ key: 'population', status: 'different', why: '', claim: { start, end: start + text.length, text }, paper: { quote: 'q', sentenceId: 's1', section: '' } });
test('red marks take whole words, the right one of two, and never a citation', () => {
  const text = `Women and men sleep badly (Men, 2020; 10.1000/men). Old men and young men differ (10.1000/b).\n`, [a, b] = read(text);
  const marked = (s, claim, ...rows) => marksIn(text, s, [{ sentence: 0, claim, id: 'x', state: 'done', rows }]).map(([x, y]) => [x, text.slice(x, y)]);
  assert.deepEqual(marked(a, a.claim, row(a.claim, 'men', a.claim.indexOf(' men') + 1)), [[10, 'men']]);
  assert.deepEqual(marked(b, b.claim, row(b.claim, 'men', b.claim.lastIndexOf('men'))), [[text.lastIndexOf('men'), 'men']]);
});
test('notes stand after the right citation and leave the rest of the draft as it was', () => {
  const text = `Phones hurt memory in students [2], and fasting lowers fat mass in men [3].${NUMBERED}`, list = read(text), pair = (sentence, id, more) => ({ sentence, claim: list[sentence].claim, id, state: 'done', rows: [], ...more });
  const out = withNotes(text, list, [pair(0, PHONE, { caveat: 'A.' }), pair(1, FAST, { retracted: true })]);
  assert.ok(out.startsWith(`Phones hurt memory in students [2] [Check ${PHONE}: A.], and fasting lowers fat mass in men [3]. [Check ${FAST}: This paper was retracted.]`));
  assert.equal(out.replace(/ \[Check [^\]]*\]/g, ''), text);
});
test('one paper is fetched once, and a DOI that does not exist fails alone', async () => {
  const real = globalThis.fetch, asked = []; globalThis.fetch = async url => { asked.push(String(url)); return Response.json({ ok: false, message: 'No paper with this ID was found.' }, { status: 404 }); };
  try { const pairs = await runDraft(read(`Phones hurt memory (${PHONE}). Phones hurt sleep (${PHONE.toUpperCase()}).`), () => {}); assert.equal(asked.length, 1); assert.deepEqual(pairs.map(p => [p.state, p.error]), Array(2).fill(['failed', 'No paper with this ID was found.'])); }
  finally { globalThis.fetch = real; }
});
test('Stop answers at once, also while the models load, and no late result comes in', async () => {
  const real = globalThis.fetch, stop = new AbortController(); let asked = 0, updates = 0, release;
  globalThis.fetch = async () => Response.json({ ok: true, coverage: 'abstract_only', message: '', truncated: false, paper: { title: 'T' }, source: null, sections: [] });
  engine.check = () => { asked++; return new Promise(done => { release = done; }); };
  try {
    const run = runDraft(read(`Phones hurt memory (${PHONE}). Writing helps recall (${WEEL}).`), () => { updates++; }, stop.signal); setTimeout(() => stop.abort(), 30);
    const t0 = performance.now(); await assert.rejects(run, { name: 'AbortError' }); assert.ok(performance.now() - t0 < 1000);
    const before = updates; release({ rows: [] }); await new Promise(done => setTimeout(done, 30)); assert.equal(updates, before); assert.equal(asked, 1);
  } finally { globalThis.fetch = real; }
});

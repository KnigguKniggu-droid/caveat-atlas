import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './helpers.mjs';

const { layout, joinLines, sectionType, NO_TEXT } = await load('src/check/pdf-layout.ts'), { firstDoi, samePaper, withFacts, pdfError } = await load('src/check/pdf.ts');
const box = [0, 0, 612, 792], item = (str, x, y, { size = 10, font = 'body', width = str.length * size * 0.48 } = {}) => ({ str, transform: [size, 0, 0, size, x, y], width, fontName: font });
/** Lines of one column from the top down. A line that starts with * is a heading. */
const column = (lines, x, top = 700, step = 12) => lines.map((l, i) => (l.startsWith('*') ? item(l.slice(1), x, top - i * step, { size: 12, font: 'bold' }) : item(l, x, top - i * step, { width: /[.!?]$/.test(l) && l.length < 40 ? l.length * 4.8 : 240 })));
const sentences = pages => layout(pages).sections.flatMap(s => s.sentences.map(x => x.text)), typed = pages => layout(pages).sections.map(s => `${s.type}: ${s.title}`);
const LEFT = ['*Abstract', 'Adults with insomnia slept longer after eight weeks of', 'therapy than after advice about sleep.', '*1. Introduction', 'Poor sleep is common in older adults and in people who', 'work at night.', '*2. Methods', 'We recruited 120 adults from two clinics in Norway and', 'gave each adult one session of therapy per week for a'];
const RIGHT = ['period of eight weeks.', '*3. Results', 'Total sleep time increased by 42 minutes in the therapy', 'group and by 6 minutes in the control group.', '*4. Discussion', 'Therapy may help other groups of people who sleep badly', 'at night.', '*References', '1. Smith J. Sleep in mice. J Sleep. 2001;1:1-9 and more'];

test('two columns are read left first, and a sentence goes on in the next column', () => {
  const page = { box, items: [...column(LEFT, 50), ...column(RIGHT, 320)] }, all = sentences([page]);
  assert.ok(all.includes('We recruited 120 adults from two clinics in Norway and gave each adult one session of therapy per week for a period of eight weeks.'), all.join(' | '));
  assert.deepEqual(typed([page]), ['abstract: Abstract', 'intro: Introduction', 'methods: Methods', 'results: Results', 'discussion: Discussion']);
  assert.ok(!all.join(' ').includes('Smith'), 'the reference list is left out');
});
test('the order in the file does not matter', () => {
  const items = [...column(LEFT, 50), ...column(RIGHT, 320)]; assert.deepEqual(sentences([{ box, items: [...column(RIGHT, 320), ...column(LEFT, 50)] }]), sentences([{ box, items }]));
});
test('running heads, page numbers, turned text, captions and tables are left out', () => {
  const page = n => ({ box, items: [item('Smith et al. Sleep and therapy', 50, 770, { size: 8 }), item(String(n), 300, 20, { size: 8 }), { ...item('Downloaded from a site', 20, 300), transform: [0, 10, -10, 0, 20, 300] }, ...column(LEFT, 50), ...column(RIGHT.slice(0, 7), 320), item('Table 1. Sleep by group', 320, 600, { size: 8, font: 'small' }), item('Therapy', 320, 590, { size: 8, font: 'small' }), item('42', 480, 590, { size: 8, font: 'small' })] });
  const all = sentences([page(1), page(2)]).join(' '); for (const gone of ['Smith et al', 'Downloaded', 'Table 1', 'Therapy 42']) assert.ok(!all.includes(gone), gone);
});
test('a hyphen at a line end goes away only when it is not part of the word', () => {
  const words = new Set(['treatment', 'double-blind', 'placebo-controlled', 'independent']);
  assert.equal(joinLines('after the treat-', 'ment ended', words), 'after the treatment ended');
  assert.equal(joinLines('a double-', 'blind trial', words), 'a double-blind trial');
  assert.equal(joinLines('levels of IL-', '6 rose', words), 'levels of IL-6 rose');
  assert.equal(joinLines('the pre-', 'and post-test', words), 'the pre- and post-test');
  assert.equal(joinLines('ages 40\u2013', '65 years', words), 'ages 40\u201365 years');
  assert.equal(joinLines('two inde', 'pendent samples', words), 'two independent samples');
  assert.equal(joinLines('we found', 'no effect', words), 'we found no effect');
});
test('signs, Greek letters and ligatures keep their meaning', () => {
  const lines = ['*Methods', 'The mean was 22.3 \u00b1 3.4 \u03bcg/mL (p < 0.001) and the', 'coe\ufb03cient was \u22120.54 in the \ufb01rst group of adults here.'], text = sentences([{ box, items: column([...LEFT.slice(0, 3), ...lines], 50) }]).join(' ');
  assert.ok(text.includes('22.3 \u00b1 3.4 \u03bcg/mL (p < 0.001) and the coefficient was \u22120.54 in the first group'), text);
});
test('a raised citation number is left out, and an exponent stays', () => {
  const y = 664, items = [...column(LEFT.slice(0, 3), 50), item('Methods', 50, 676, { size: 12, font: 'bold' }), item('Sleep loss is common in adults.', 50, y, { width: 150 }), item('12,13', 200, y + 4, { size: 6, width: 15 }), item('We counted 10', 219, y, { width: 60 }), item('5', 279, y + 4, { size: 6, width: 3 }), item('cells per sample.', 286, y, { width: 80 }), item('The studies differed: I', 50, y - 12, { width: 100 }), item('2', 150, y - 8, { size: 6, width: 3 }), item('was 45% in all.', 157, y - 12, { width: 80 })];
  const text = sentences([{ box, items }]).join(' '); assert.ok(text.includes('common in adults. We counted 10\u2075 cells per sample.'), text); assert.ok(text.includes('I\u00b2 was 45%'), text);
});
test('a sign without text is shown as a mark and never guessed', () => {
  const control = sentences([{ box, items: column([...LEFT.slice(0, 3), '*Results', 'The mean difference was \u00000.54 points in the adults who', 'had therapy.'], 50) }]).join(' '); assert.ok(control.includes(`was ${NO_TEXT}0.54 points`), control);
  // A sign font: the page shows a plus-minus sign, and the text layer says 6.
  const row = y => [item('age 22.3', 50, y, { width: 40 }), item('6', 93, y, { font: 'pi', width: 6 }), item('3.4 years in the group of adults', 102, y, { width: 180 })], got = layout([{ box, items: [...column([...LEFT.slice(0, 3), '*Methods'], 50), ...row(652), ...row(640), ...row(628)] }]), text = got.sections.at(-1).sentences.map(s => s.text).join(' ');
  assert.ok(text.includes(`age 22.3 ${NO_TEXT} 3.4 years`), text); assert.equal(got.signs, 3);
});
test('section headings get the type the engine expects', () => {
  for (const [heading, type] of [['Materials and methods', 'methods'], ['Statistical analysis', 'methods'], ['Findings', 'results'], ['Limitations', 'discussion'], ['Conclusions', 'conclusion'], ['Background', 'intro'], ['Supplementary methods', 'other'], ['Related work', 'intro']]) assert.equal(sectionType(heading), type, heading);
  const numbered = typed([{ box, items: column([...LEFT.slice(0, 3), '*2. Materials and Methods', 'We recruited 120 adults from two clinics in Norway.', '*IV. RESULTS', 'Sleep time increased by 42 minutes in the group.'], 50) }]); assert.deepEqual(numbered.slice(1), ['methods: Materials and Methods', 'results: RESULTS']);
});
test('only one clear DOI on the first page is offered', () => {
  assert.equal(firstDoi('Sleep. https://doi.org/10.1093/sleep/zsab001. Received'), '10.1093/sleep/zsab001'); assert.equal(firstDoi('doi: 10.1/a no'), null);
  assert.equal(firstDoi('10.1093/sleep/zsab001 and 10.1371/journal.pone.0000001'), null); assert.equal(firstDoi('10.1371/journal.pone.0000001 10.1371/journal.pone.0000001.g001'), '10.1371/journal.pone.0000001');
  assert.equal(firstDoi('DOI: 10.1371/journal . pone.0293898 September 5'), '10.1371/journal.pone.0293898'); assert.equal(firstDoi('10.1371/journal'), null);
});
test('facts from a lookup are used only for the same paper', () => {
  const pdf = { front: 'Cognitive therapy and\nsleep time in adults', paper: { id: 'pdf', title: 'file', url: '', source: 'PDF', coverage: 'pasted', sections: [] } }, found = { id: '10.1/x', title: 'Cognitive therapy and sleep time in adults', doi: '10.1/x', authors: 'A B', licence: 'CC BY', url: 'https://doi.org/10.1/x', source: 'Europe PMC', coverage: 'abstract', retracted: true, sections: [] };
  assert.equal(samePaper(pdf, found), true); assert.equal(samePaper(pdf, { ...found, title: 'Vitamin D and falls in nursing homes' }), false);
  const both = withFacts(pdf.paper, found); assert.equal(both.coverage, 'pasted'); assert.equal(both.source, 'PDF'); assert.equal(both.retracted, true); assert.equal(both.licence, 'CC BY'); assert.equal(both.doi, '10.1/x');
});
test('each failure has its own message', () => {
  const say = name => pdfError(Object.assign(new Error('x'), { name })); assert.match(say('PasswordException'), /password/); assert.match(say('InvalidPDFException'), /damaged/); assert.match(say('TypeError'), /could not read/);
});

test('a raised exponent keeps every digit, also when the page stores the minus and the number apart', () => {
  const small = (str, x, y) => item(str, x, y, { size: 7, width: str.length * 3.5 }), line = [item('The strain had a peak of 1.0 \u00d7 10', 50, 652, { width: 180 }), small('\u2212', 230, 656), small('21', 233.5, 656), item('in both detectors.', 243, 652, { width: 90 })];
  const got = sentences([{ box, items: [...column([...LEFT.slice(0, 3), '*Results'], 50), ...line] }]).join(' '); assert.ok(got.includes('1.0 \u00d7 10\u207b\u00b2\u00b9'), got);
});
test('errors printed one above the other stay in the sentence', () => {
  const small = (str, x, y) => item(str, x, y, { size: 7, width: str.length * 3.5 });
  const line = [item('The masses are 36', 50, 652, { width: 85 }), small('\u00fe', 135, 656), small('5', 139, 656), small('\u2212', 135, 649), small('4', 139, 649), item('and 29', 146, 652, { width: 30 }), small('+', 176, 656), small('160', 180, 656), small('\u2212', 176, 649), small('0', 180, 649), small('.', 183.5, 649), small('5', 185, 649), item('suns in the frame of', 193, 652, { width: 97 }), item('the source of the signal.', 50, 640, { width: 120 })];
  const got = sentences([{ box, items: [...column([...LEFT.slice(0, 3), '*Results'], 50), ...line] }]).join(' '); assert.ok(got.includes('The masses are 36\u207a\u2075 \u22124 and 29\u207a\u00b9\u2076\u2070 \u22120.5 suns in the frame of the source of the signal.'), got);
});
test('a line of the text that we cannot read leaves a visible mark in the sentence', () => {
  const got = sentences([{ box, items: [...column([...LEFT.slice(0, 3), '*Methods', 'We scale the products of the queries and the keys by'], 50), item('dk', 130, 638, { size: 16, width: 14 }), item('before the softmax function in every layer.', 50, 620, { width: 200 })] }]).join(' '); assert.ok(got.includes('keys by [\u2026] before the softmax'), got);
});

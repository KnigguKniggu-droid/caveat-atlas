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
  // BibTeX reads "F. R. Van der Weel" as a person called Weel, so the family name goes first.
  assert.match(entry, /^@article\{weel2024writing,/); assert.match(entry, /author = \{Van der Weel, F\. R\. and Van der Meer, A\. L\. H\.\}/);
  assert.match(bibtex({ ...study, authors: 'Van der Weel FRR, Van der Meer ALH' }), /@article\{weel2024writing,[^]*author = \{Van der Weel, F\. R\. R\. and Van der Meer, A\. L\. H\.\}/);
  assert.match(bibtex(paper(['x'])), /^@misc\{/); assert.doesNotMatch(bibtex(paper(['x'])), /journal|year|author/);
});
const field = (name, extra) => new RegExp(`^  ${name} = \\{(.*)\\},?$`, 'm').exec(bibtex({ ...study, ...extra }))?.[1];
test('authors keep their family name, their suffix and their group', () => {
  for (const [authors, want] of [
    ['Li X, GBD 2019 Collaborators', 'Li, X. and {GBD 2019 Collaborators}'],
    ['Li X, Genetics and Environment Group, Ng A', 'Li, X. and {Genetics and Environment Group} and Ng, A.'],
    ['Li X, COVID-19 Genomics UK', 'Li, X. and {COVID-19 Genomics UK}'],
    ["Li X, and the Alzheimer's Disease Neuroimaging Initiative", "Li, X. and {Alzheimer's Disease Neuroimaging Initiative}"],
    ['World Health Organization', '{World Health Organization}'],
    ['Smith JA Jr, Lee K', 'Smith, Jr, J. A. and Lee, K.'], ['Martin Luther King, Jr., Amy Lee', 'King, Jr., Martin Luther and Amy Lee'], ['Popov IV, Lee K', 'Popov, I. V. and Lee, K.'],
    ['Emanuela De Beni, Ludwig van Beethoven', 'De Beni, Emanuela and Ludwig van Beethoven'], ['Wei ZHU, Thi Van Nguyen', 'Wei ZHU and Thi Van Nguyen'],
    ['Siyuan TU, Yulian YIN, Hongfeng CHEN', 'Siyuan TU and Yulian YIN and Hongfeng CHEN'], ['Fumiyuki KIUCHI, Gisho HONDA, Michiho ITO', 'Fumiyuki KIUCHI and Gisho HONDA and Michiho ITO'],
    ['LI X, WANG YZ', 'LI, X. and WANG, Y. Z.'], ['Sukarjati, Arif Yachya', 'Sukarjati and Arif Yachya'],
  ]) assert.equal(field('author', { authors }), want, authors);
});
test('LaTeX can print every title and journal', () => {
  for (const [title, want] of [
    ['Gains of 5% & losses of #1 a_b for $5', String.raw`Gains of 5\% \& losses of \#1 a\_b for \$5`],
    ['Role of α-synuclein and Aβ in the UK.', String.raw`Role of {$\alpha$}-synuclein and {A{$\beta$}} in the {UK}`],
    ['A <i>TP53</i> study of low\u2010dose x', 'A {TP53} study of low-dose x'],
    [String.raw`A decay of $$\Gamma (Z^0 \to b\bar b)$$ here`, String.raw`A decay of {$\Gamma (Z^0 \to b\bar b)$} here`],
    ['Lone { brace and \\', String.raw`Lone \textbraceleft{} brace and \textbackslash{}`],
    ['ALL CAPITALS HERE', 'ALL CAPITALS HERE'], ['Farming in the U.S.', 'Farming in the {U}.{S}.'],
  ]) assert.equal(field('title', { title }), want, title);
  assert.equal(field('journal', { journal: 'Parasites & vectors' }), String.raw`Parasites \& vectors`);
});
test('an old DOI stays exact and its link still opens', () => {
  const doi = '10.1002/1521-3773(20010316)40:6<1064::aid-anie>3.0.co;2-5';
  assert.equal(field('doi', { doi }), doi); assert.equal(field('url', { doi }), 'https://doi.org/10.1002/1521-3773(20010316)40:6%3C1064::aid-anie%3E3.0.co;2-5');
});
test('two papers by the same person in one year get two keys', () => assert.notEqual(bibtex({ ...study, title: 'Sleep and memory' }).split(',')[0], bibtex({ ...study, title: 'The noise of roads' }).split(',')[0]));
// What a Markdown reader shows: a backslash before a sign is dropped.
const shown = s => s.replace(/\\([\\`*_~$|\]<&])/g, '$1');
test('signs in a quote cannot become bold, code, maths, tags, links or a new column', () => {
  for (const quote of ['a | b || c', '*p < 0.05 and **p < 0.01', 'the _in vivo_ dose of x_1', 'see [12](Table 1) and [a][b]', 'a <b>bold</b> <10', 'C:\\new \\| pipe', 'code `x`', '~~5 mg~~', 'costs $5 and $x^2$', 'R&amp;D and Q&A']) {
    const lines = report({ claim: quote, paper: study, result: result(row('population', { text: quote, start: 0, end: quote.length }, quote)), link: '', date: '' }).split('\n'), line = lines.find(l => l.startsWith('| Who or what')), cells = line.split(/(?<!(?<!\\)(?:\\\\)*\\)\|/);
    assert.equal(cells.length, 6, line); assert.ok(shown(line).includes(`“${quote}”`), line);
    assert.doesNotMatch(cells.slice(2, 4).join(' '), /(?<!\\)[*`~$]|(?<!\\)\]\(|(?<!\\)<b/); assert.ok(shown(lines.find(l => l.startsWith('> '))).includes(`“${quote}”`));
  }
});
test('a line break in the claim cannot end the quoted note', () => {
  const lines = report({ claim: 'a\n\nb', paper: study, result: result(row('population', { text: 'a\n\nb', start: 0, end: 4 }, 'Forty')), link: '', date: '' }).split('\n');
  assert.equal(lines.filter(l => l === 'b' || l.startsWith('b”')).length, 0);
});
test('pasted text gets no made-up reference, and an abstract is named as one', () => {
  const pasted = report({ claim, paper: { ...paper(['x']), title: 'Your pasted text', doi: undefined, url: '', coverage: 'pasted' }, result: result({ ...row('population', { text: 'children', start: 18, end: 26 }, 'Forty'), paper: { quote: 'Forty', sentenceId: 's0', section: '' } }), link: '', date: '' });
  assert.doesNotMatch(pasted, /@\w+\{|\*\*Reference\*\*|\(\)|1 sentences/); assert.match(pasted, /\*\*Text read:\*\* pasted text, 1 sentence\. We could not look up a retraction\./);
  assert.match(report({ claim, paper: { ...study, coverage: 'abstract' }, result: result(), link: '', date: '' }), /abstract only, 1 sentence\. The full paper may say more\. No retraction notice found\./);
});
test('a retracted paper says so', () => assert.match(report({ claim, paper: { ...study, retracted: true }, result: result(), link: '', date: '' }), /has been retracted/));

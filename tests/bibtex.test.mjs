import test from 'node:test';
import assert from 'node:assert/strict';
const { parseDraft } = await import('../src/draft/parse.ts');

const bib = `
@article{vdw2024, title={Handwriting but not {Typewriting}}, author={Van der Weel, F. R. and Van der Meer, Audrey}, year={2024}, doi={10.3389/fpsyg.2023.1219945}}
@article{ward2017,
  title = "Brain Drain: The Mere Presence of One's Own Smartphone",
  author = {Adrian Ward and Kristen Duke}, year = 2017 }`;
test('LaTeX citations are matched to BibTeX entries', () => {
  const list = parseDraft(`Handwriting helps \\emph{children} by 20\\% \\citep[see][p. 3]{vdw2024}. Phones~reduce attention \\cite{ward2017,vdw2024}. This one cites nothing.${bib}`);
  assert.deepEqual(list.map(s => s.claim), ['Handwriting helps children by 20%', 'Phones reduce attention', 'This one cites nothing']);
  assert.deepEqual(list[0].ids, ['10.3389/fpsyg.2023.1219945']);
  assert.deepEqual(list[1].ids, ["Brain Drain: The Mere Presence of One's Own Smartphone", '10.3389/fpsyg.2023.1219945']);
  assert.equal(list[2].cites, false);
});
test('Pandoc citations and unknown keys', () => {
  const list = parseDraft(`Phones reduce attention [@ward2017; @vdw2024]. Sleep helps memory [@nobody].${bib}`);
  assert.equal(list[0].ids.length, 2); assert.equal(list[1].ids.length, 0); assert.equal(list[1].cites, true);
});
test('a plain paragraph with DOIs still works', () => {
  const list = parseDraft('Handwriting helps children (10.3389/fpsyg.2023.1219945). Phones distract [1].\n\nReferences\n[1] Ward A. Brain drain. 2017. doi:10.1086/691462');
  assert.deepEqual(list.map(s => s.ids), [['10.3389/fpsyg.2023.1219945'], ['10.1086/691462']]);
});
test('a numbered list and a BibTeX block work together', () => {
  const list = parseDraft(`Handwriting helps children \\cite{vdw2024}. Phones distract students [2].\n\nReferences\n1. Smith A. Other. 2019. doi:10.1000/one\n2. Ward A. Brain drain. 2017. doi:10.1086/691462\n${bib}`);
  assert.deepEqual(list.map(s => s.ids), [['10.3389/fpsyg.2023.1219945'], ['10.1086/691462']]);
});

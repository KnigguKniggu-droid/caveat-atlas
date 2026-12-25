import test from 'node:test';
import assert from 'node:assert/strict';
import { findId, isPasted } from '../src/check/pasted.ts';
test('a Nature article link gives the DOI', () => {
  assert.equal(findId('https://www.nature.com/articles/nature08221'), '10.1038/nature08221');
  assert.equal(findId('https://www.nature.com/articles/s41586-020-2649-2?fromPaywallRec=true'), '10.1038/s41586-020-2649-2');
  assert.equal(findId('https://www.nature.com/subjects/ecology'), null);
});

const bib = `@article{prather2015,
  title={Behaviorally assessed sleep and susceptibility to the common cold},
  author={Prather, Aric A and Cohen, Sheldon},
  journal={Sleep}, volume={38}, number={9}, year={2015},
  doi={10.5665/sleep.4968}
}`;
test('one pasted reference gives its DOI, and is not read as the text of the paper', () => {
  for (const [name, value, want] of [
    ['BibTeX', bib, '10.5665/sleep.4968'],
    ['BibTeX with the DOI twice', bib.replace('\n}', ',\n  url={https://doi.org/10.5665/SLEEP.4968}\n}'), '10.5665/sleep.4968'],
    ['BibTeX with an escaped line', '@inproceedings{x, title={A chapter}, doi = "10.1007/978-3-030\\_12"}', '10.1007/978-3-030_12'],
    ['RIS', 'TY  - JOUR\nTI  - Behaviorally assessed sleep\nPY  - 2015\nDO  - 10.5665/sleep.4968\nER  - ', '10.5665/sleep.4968'],
    ['APA', 'Prather, A. A., Janicki-Deverts, D., Hall, M. H., & Cohen, S. (2015). Behaviorally assessed sleep and susceptibility to the common cold. Sleep, 38(9), 1353-1359. https://doi.org/10.5665/sleep.4968', '10.5665/sleep.4968'],
    ['PubMed', 'Prather AA, Cohen S. Behaviorally Assessed Sleep. Sleep. 2015 Sep 1;38(9):1353-9. doi: 10.5665/sleep.4968. PMID: 26118561; PMCID: PMC4531403.', '10.5665/sleep.4968'],
    ['a DOI with brackets', 'Lancet G. (2005). A trial. Lancet, 365(1), 1-9. https://doi.org/10.1016/S0140-6736(05)17709-5', '10.1016/S0140-6736(05)17709-5'],
  ]) { assert.equal(findId(value), want, name); assert.equal(isPasted(value), false, name); }
});
test('the text of a paper stays text, also when it holds a DOI', () => {
  const body = 'We gave 36 students a pen. They wrote each word twice and slept for 8 h. ';
  for (const [name, value] of [
    ['a PDF page that starts with its citation', `J Sleep. 2012 April ; 11(4): 548-552. doi:10.1016/j.jand.2011.12.002.\n${body}`],
    ['a long text that ends with its DOI', `(2015) ${body.repeat(12)} doi:10.1000/x`],
    ['a private note that names a DOI', `${body}See 10.1000/x`],
    ['two references', `${bib}\n${bib.replace('4968', '5000')}`],
  ]) { assert.equal(findId(value), null, name); assert.equal(isPasted(value), true, name); }
});

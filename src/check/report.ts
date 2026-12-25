import { signed, caveat } from './caveat';
import { LABELS, STATUS, type Note, type Paper, type Result } from './types';

const cell = (text: string) => text.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
const NOTE: Record<Note['kind'], (n: Note) => string> = {
  none: n => `The paper also reports finding no difference or no link: “${n.quote}”`,
  direction: n => `Check the direction. The claim says “${n.words}”. Compare it with: “${n.quote}”`,
  unsure: n => `Not checked: whether the effect goes the way “${n.words}” says.`,
  cause: n => `The claim says “${n.words}”. The paper describes itself as “${n.quote}”, which cannot show cause on its own.`,
  comparison: n => (n.quote ? `The claim says “${n.words}”. The paper says “${n.quote}”.` : `Not checked: the comparison “${n.words}”.`),
  review: n => `The paper says “${n.quote}”. It pools other studies, so conditions can vary between them.`,
};

/** "Van der Weel FRR" becomes "Van der Weel, F. R. R.", the form BibTeX sorts by. Other forms stay as they are. */
const person = (name: string) => name.trim().replace(/^(.*\p{Ll}.*?) (\p{Lu}{1,4})$/u, (_, last: string, first: string) => `${last}, ${[...first].map(x => `${x}.`).join(' ')}`);

/** A BibTeX entry from the facts we have. Nothing is guessed: a missing field is left out. */
export function bibtex(paper: Paper) {
  const people = (paper.authors ?? '').split(/,? (?:and|&) |[,;] /).filter(x => x.trim()).map(person), first = people[0] ?? 'paper';
  const key = `${(first.includes(',') ? first.split(',')[0] : first).trim().split(/\s+/).pop()}${paper.year ?? ''}`.normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toLowerCase() || 'paper';
  const fields = { title: paper.title, author: people.join(' and '), journal: paper.journal, year: paper.year, doi: paper.doi, url: paper.doi ? `https://doi.org/${paper.doi}` : paper.url };
  return `@article{${key},\n${Object.entries(fields).filter(([, v]) => v).map(([k, v]) => `  ${k} = {${String(v).replace(/[{}]/g, '')}}`).join(',\n')}\n}`;
}

/** The whole check as Markdown: for a review, a grade note or a lab book. */
export function report({ claim, paper, result, link, date }: { claim: string; paper: Paper; result: Result; link: string; date: string }) {
  const rows = result.rows.filter(r => r.claim), text = caveat(result.rows, paper);
  const where = [paper.authors, paper.journal, paper.year].filter(Boolean).join(', ');
  return [
    '# Citation check', '',
    `**Claim:** ${cell(claim)}`, '',
    `**Paper:** ${cell(paper.title)}${where ? ` (${cell(where)})` : ''}. ${paper.doi ? `https://doi.org/${paper.doi}` : paper.url}`, '',
    `**Text read:** ${paper.coverage === 'full-text' ? 'open full text' : paper.coverage === 'abstract' ? 'abstract only' : 'pasted text'}, ${result.sentences} sentences.${paper.retracted ? ' **This paper has been retracted.**' : paper.retracted === false ? ' No retraction notice found.' : ' We could not look up a retraction.'}`, '',
    '| Condition | The claim says | The paper says | Mark |', '| --- | --- | --- | --- |',
    ...rows.map(r => `| ${LABELS[r.key].name} | ${cell(r.claim!.text)} | ${r.paper ? `“${cell(r.paper.quote)}” (${cell(r.paper.section)})` : 'No clear sentence found'} | **${STATUS[r.status]}** |`), '',
    ...(text ? [`> ${signed(text, paper)}`, ''] : []),
    ...(result.notes.length ? ['**Also read**', '', ...result.notes.map(n => `- ${cell(NOTE[n.kind](n))}`), ''] : []),
    '**Reference**', '', '```bibtex', bibtex(paper), '```', '',
    `Checked on ${date} with Caveat Atlas: ${link}`, '',
    'The quotes are word for word. The marks come from written rules and can be wrong. The app misses many real differences, so no “Different” does not mean no problem. Read the paper before you rely on this.',
  ].join('\n');
}

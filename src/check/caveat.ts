import type { Paper, Row } from './types';

const NAMES: Record<Row['key'], string> = { population: 'who or what was studied', method: 'the method', setting: 'the setting', measure: 'what was measured', value: 'the number' };

/** A note to paste after the claim. A fixed template around exact words; no AI writes any of it. */
export function caveat(rows: Row[], paper: Paper): string {
  const differs = rows.filter(r => r.status === 'different' && r.claim && r.paper), missing = rows.filter(r => r.status === 'not-stated' && r.claim);
  if (!differs.length) return paper.retracted ? 'This paper has been retracted.' : '';
  const parts = differs.map(r => `On ${NAMES[r.key]}, the claim says \u201c${r.claim!.text}\u201d and the paper says \u201c${r.paper!.quote.replace(/[.\s]+$/, '')}\u201d.`);
  if (missing.length) parts.push(`We could not confirm ${missing.map(r => `\u201c${r.claim!.text}\u201d`).join(' or ')} in the ${paper.coverage === 'abstract' ? 'abstract' : 'text we read'}.`);
  return [paper.retracted && 'This paper has been retracted.', ...parts].filter(Boolean).join(' ');
}

/** The copied version also says where it comes from. */
export function signed(text: string, paper: Paper) {
  const where = [paper.journal, paper.year, paper.doi ? `https://doi.org/${paper.doi}` : paper.url].filter(Boolean).join(', ');
  return `Caveat: ${text}${where ? ` (${where})` : ''} Checked with Caveat Atlas, an AI-assisted tool. Read the paper before you rely on this.`;
}

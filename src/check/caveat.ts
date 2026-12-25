import { LABELS, type Paper, type Row } from './types';

const list = (parts: string[]) => parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
const lower = (s: string) => /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;

/** A note the reader can paste after the claim. Plain templates around exact quotes; no generated text. */
export function caveat(rows: Row[], paper: Paper): string {
  const cite = [paper.journal, paper.year].filter(Boolean).join(', ');
  const where = [cite, paper.doi ? `https://doi.org/${paper.doi}` : paper.url].filter(Boolean).join(', ');
  const differs = rows.filter(r => r.status === 'different' && r.claim && r.paper);
  const missing = rows.filter(r => r.status === 'not-stated' && r.claim);
  const parts: string[] = [];
  for (const row of differs) {
    const says = `\u201c${row.paper!.quote}\u201d`, claimed = lower(row.claim!.text);
    parts.push(row.key === 'population' ? `The cited study describes ${says}, not ${claimed}.`
      : row.key === 'measure' ? `What it reports is ${says}, not ${claimed}.`
        : `For ${LABELS[row.key].name.toLowerCase()}, it states ${says}; the claim says ${claimed}.`);
  }
  if (missing.length) parts.push(`We did not find ${list(missing.map(r => `\u201c${r.claim!.text}\u201d`))} in the ${paper.coverage === 'abstract' ? 'abstract' : 'text we read'}.`);
  return parts.length ? `Caveat: ${parts.join(' ')}${where ? ` (${where})` : ''}` : '';
}

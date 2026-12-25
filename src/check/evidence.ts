import type { Line } from './papers';
import { LABELS, STATUS, type ConditionKey } from './types';

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
/** A spreadsheet runs a cell that starts with one of these signs as a formula. The mark in front makes it text. */
const safe = (text: string) => (/^[=+\-@\t]/.test(text) ? `'${text}` : text);
const html = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The comparison as a table for a literature review: one row for each paper, with the mark and the exact quote for each condition. */
export function evidence(claim: string, lines: Line[], keys: ConditionKey[], date: string) {
  const read = lines.filter(l => l.state === 'done' && l.rows);
  const head = ['Paper', 'Journal', 'Year', 'Link', 'Text read', ...keys.map(k => LABELS[k].name)];
  const rows = read.map(l => {
    const link = /^10\.\d{4,9}\//.test(l.id) ? `https://doi.org/${l.id}` : /^PMC\d+$/.test(l.id) ? `https://pmc.ncbi.nlm.nih.gov/articles/${l.id}/` : '';
    return [`${l.title}${l.retracted ? ' (RETRACTED)' : ''}`, l.journal ?? '', String(l.year ?? ''), link, l.coverage === 'abstract' ? 'abstract only' : 'full text',
      ...keys.map(k => { const r = l.rows!.find(x => x.key === k); return r ? `${STATUS[r.status]}${r.paper ? `: “${r.paper.quote}”` : ''}` : ''; })].map(x => safe(flat(x)));
  });
  const note = `Claim: “${flat(claim)}”. Made with Caveat Atlas, an AI-assisted tool, on ${date}. A mark can be wrong: read the quote and the paper.`;
  return {
    text: [head, ...rows].map(r => r.join('\t')).concat(note).join('\n'),
    html: `<table><thead><tr>${head.map(x => `<th>${html(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(x => `<td>${html(x)}</td>`).join('')}</tr>`).join('')}</tbody></table><p>${html(note)}</p>`,
  };
}

/** Word and Docs take the table, a spreadsheet takes the cells. */
export async function copyTable(table: { text: string; html: string }) {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard.write) return navigator.clipboard.writeText(table.text);
  await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([table.text], { type: 'text/plain' }), 'text/html': new Blob([table.html], { type: 'text/html' }) })]);
}

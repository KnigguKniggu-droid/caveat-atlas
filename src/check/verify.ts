import type { Paper, Result, Row } from './types';

/** Drops anything the source text does not contain word for word. The engine proposes; this decides what may be shown. */
export function verify(result: Result, claim: string, paper: Paper): Result {
  const text = new Map(paper.sections.flatMap(s => s.sentences.map(x => [x.id, x.text] as const)));
  const exact = (id?: string, quote?: string) => !!id && !!quote && quote.trim().length > 1 && !!text.get(id)?.includes(quote);
  const lost = paper.coverage === 'abstract' ? 'We read only the abstract. The full paper may state it.' : paper.truncated ? 'We did not find this. The text was cut because it is very long.' : 'We did not find this in the text we read. It may be in a table, a figure or a supplement.';
  const rows = result.rows.map((row): Row => {
    const inClaim = row.claim && row.claim.start >= 0 && row.claim.text.trim() && claim.slice(row.claim.start, row.claim.end) === row.claim.text ? row.claim : null;
    if (!inClaim) return { ...row, claim: null, paper: null, status: 'not-in-claim', why: '' };
    const quoted = exact(row.paper?.sentenceId, row.paper?.quote) ? row.paper : null;
    if (row.status === 'not-stated') return { ...row, claim: inClaim, paper: quoted, why: quoted ? `We could not decide this one. Does this sentence fit “${inClaim.text}”?` : row.key === 'value' ? 'We did not find this number in the text we read.' : lost };
    // Without its proof, a row may not say Same or Different.
    if (!quoted) return { ...row, claim: inClaim, paper: null, status: 'not-stated', why: lost };
    return { ...row, claim: inClaim, paper: quoted };
  });
  return { ...result, rows, notes: (result.notes ?? []).filter(n => !n.quote || exact(n.sentenceId, n.quote)) };
}

/** The row that needs a reader most: a difference, then an open question with a sentence to read, then a match. */
export const opensFirst = (rows: Row[]): Row | undefined => rows.find(r => r.status === 'different') ?? rows.find(r => r.status === 'not-stated' && r.claim && r.paper) ?? rows.find(r => r.status === 'same') ?? rows.find(r => r.claim);

const count = (rows: Row[], status: Row['status']) => rows.filter(r => r.status === status).length;

/** Always gives every count, so an unread condition cannot hide behind a good one. */
export function headline(rows: Row[], coverage: Paper['coverage'], unread = 0) {
  const different = count(rows, 'different'), same = count(rows, 'same'), missing = count(rows, 'not-stated'), named = different + same + missing;
  if (!named) return 'We could not read a condition in this claim';
  const parts = [different && `${different} ${different > 1 ? 'differ' : 'differs'}`, same && `${same} same`, missing && `${missing} not confirmed`].filter(Boolean).join(', ');
  // One matching word must not look like a checked claim.
  if (named === 1 && unread > 2) return `We could read only one part of this claim: ${parts}${coverage === 'abstract' ? ' (abstract only)' : ''}`;
  return `${parts}${coverage === 'abstract' ? ' (abstract only)' : ''}`;
}

/** Nothing matched: the usual cause is the wrong paper. A row that only the question model read is always open, so it is no sign of that. */
export const unrelated = (rows: Row[]) => count(rows, 'same') === 0 && count(rows, 'different') + count(rows.filter(r => !r.asked), 'not-stated') >= 3;

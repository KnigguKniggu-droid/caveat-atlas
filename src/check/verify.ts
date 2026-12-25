import type { Paper, Result, Row } from './types';

/** Drops anything the source text does not contain word for word. The AI proposes; this decides what may be shown. */
export function verify(result: Result, claim: string, paper: Paper): Result {
  const text = new Map(paper.sections.flatMap(s => s.sentences.map(x => [x.id, x.text] as const)));
  const rows = result.rows.map((row): Row => {
    const inClaim = row.claim && claim.slice(row.claim.start, row.claim.end) === row.claim.text ? row.claim : null;
    const quoted = row.paper && row.paper.quote && text.get(row.paper.sentenceId)?.includes(row.paper.quote) ? row.paper : null;
    if (!inClaim) return { ...row, claim: null, paper: quoted, status: 'not-in-claim', why: 'Your claim does not state this condition.' };
    if (!quoted) return { ...row, claim: inClaim, paper: null, status: 'not-stated', why: row.paper ? 'The suggested quote was not found word for word, so it was dropped.' : row.why };
    return { ...row, claim: inClaim, paper: quoted };
  });
  const stance = result.stance && text.has(result.stance.sentenceId) ? result.stance : null;
  return { ...result, rows, stance };
}

export function headline(rows: Row[], coverage: Paper['coverage']) {
  const count = (s: Row['status']) => rows.filter(r => r.status === s).length;
  const different = count('different'), missing = count('not-stated'), same = count('same');
  if (different) return `${different} condition${different > 1 ? 's differ' : ' differs'} from the paper`;
  if (missing && !same) return 'Could not verify the conditions';
  if (missing) return `${same} match, ${missing} could not be verified${coverage === 'abstract' ? ' from the abstract' : ''}`;
  if (same) return 'Every condition we could read matches';
  return 'Your claim states no conditions to check';
}

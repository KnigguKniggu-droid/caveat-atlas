import { engine } from './engine';
import { loadPaper } from './load';
import { verify } from './verify';
import { byFit, type Candidate } from './find';
import type { Paper, Row } from './types';

export type Line = {
  id: string; title: string; year?: string; journal?: string; url: string; retracted: boolean;
  state: 'waiting' | 'reading' | 'done' | 'failed'; error?: string; coverage?: Paper['coverage']; rows?: Row[];
};
const MOST = 5;

/** Finds papers about the claim and runs the same five-condition check on each. `onUpdate` gets the whole table after every step. */
export async function comparePapers(claim: string, onUpdate: (lines: Line[]) => void, signal?: AbortSignal): Promise<Line[]> {
  const stop = signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000);
  const reply = await fetch('/api/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ claim }), signal: stop }).catch(error => { if (signal?.aborted) throw error; return null; });
  const body = await reply?.json().catch(() => null) as { ok: true; candidates: Candidate[] } | { ok: false; message: string } | null;
  if (!body) throw new Error('The paper search did not answer. Try again.');
  if (!body.ok) throw new Error(body.message);
  let lines: Line[] = byFit(claim, body.candidates.filter(c => c.doi || c.pmcid)).slice(0, MOST).map(c => ({
    id: (c.doi ?? c.pmcid)!, title: c.title, url: c.url, retracted: c.retracted, state: 'waiting', ...(c.year && { year: c.year }), ...(c.journal && { journal: c.journal }),
  }));
  if (!lines.length) throw new Error('No papers matched the words in this claim. Try simpler words.');
  // Stop answers at once, as in the draft check.
  const stopped = new Promise<never>((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason), { once: true })); stopped.catch(() => {});
  const set = (i: number, change: Partial<Line>) => { lines = lines.map((l, j) => (j === i ? { ...l, ...change } : l)); onUpdate(lines); };
  onUpdate(lines);
  // Papers download side by side; the models read them one at a time.
  await Promise.all(lines.map(async (line, i) => {
    try {
      const paper = await loadPaper(line.id, signal ? AbortSignal.any([signal, AbortSignal.timeout(25_000)]) : AbortSignal.timeout(25_000));
      set(i, { state: 'reading' });
      const { rows } = verify(await Promise.race([engine.check(claim, paper), stopped]), claim, paper);
      signal?.throwIfAborted();
      set(i, { state: 'done', rows, coverage: paper.coverage, retracted: line.retracted || paper.retracted === true });
    } catch (error) {
      if (signal?.aborted) throw error;
      set(i, { state: 'failed', error: (error as Error).name === 'TimeoutError' ? 'The paper took too long to load.' : (error as Error).message });
    }
  }));
  return lines;
}

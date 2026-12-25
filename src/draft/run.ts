import { caveat } from '@/check/caveat';
import { engine } from '@/check/engine';
import { loadPaper } from '@/check/load';
import type { Paper, Row } from '@/check/types';
import { verify } from '@/check/verify';
import type { Sentence } from './parse';

export type Pair = { sentence: number; claim: string; id: string; state: 'waiting' | 'reading' | 'done' | 'failed'; error?: string; title?: string; source?: string; retracted?: boolean; coverage?: Paper['coverage']; rows?: Row[]; none?: string; against?: string; caveat?: string };
export const MOST = 12;

/** Runs the same check on every cited sentence. Papers download side by side; the models read them one at a time. */
export async function runDraft(sentences: Sentence[], onUpdate: (pairs: Pair[]) => void, signal?: AbortSignal): Promise<Pair[]> {
  let pairs: Pair[] = sentences.flatMap((s, sentence) => s.ids.map(id => ({ sentence, claim: s.claim, id, state: 'waiting' as const }))).slice(0, MOST);
  const set = (i: number, change: Partial<Pair>) => { pairs = pairs.map((p, k) => (k === i ? { ...p, ...change } : p)); onUpdate(pairs); };
  onUpdate(pairs);
  const papers = new Map<string, Promise<Paper>>(), open = (id: string) => { const key = id.toLowerCase(); let p = papers.get(key); if (!p) papers.set(key, (p = loadPaper(id, signal ? AbortSignal.any([signal, AbortSignal.timeout(25_000)]) : AbortSignal.timeout(25_000)))); return p; };
  // Stop answers at once. The models get one claim at a time, so at most one is still being read after a stop.
  const stopped = new Promise<never>((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason), { once: true })); stopped.catch(() => {});
  let turn: Promise<unknown> = Promise.resolve();
  const read = (claim: string, paper: Paper) => { const mine = turn.then(() => { signal?.throwIfAborted(); return engine.check(claim, paper); }); turn = mine.catch(() => {}); return Promise.race([mine, stopped]); };
  await Promise.all(pairs.map(async (pair, i) => {
    try {
      const paper = await open(pair.id); set(i, { state: 'reading', title: paper.title });
      const { rows, notes } = verify(await read(pair.claim, paper), pair.claim, paper); signal?.throwIfAborted();
      set(i, { state: 'done', rows, coverage: paper.coverage, retracted: paper.retracted === true, source: [paper.journal, paper.year].filter(Boolean).join(', '), caveat: caveat(rows, paper), none: notes.find(n => n.kind === 'none')?.quote, against: notes.find(n => n.kind === 'direction')?.quote });
    } catch (error) {
      if (signal?.aborted) throw error;
      set(i, { state: 'failed', error: (error as Error).name === 'TimeoutError' ? 'The paper took too long to load.' : (error as Error).message });
    }
  }));
  return pairs;
}

/** The places in the draft of the claim words that differ from the paper. "men" is not marked inside "women", in a DOI or in an author's name. */
export function marksIn(text: string, sentence: Sentence, pairs: Pair[]): [number, number][] {
  const out: [number, number][] = [];
  for (const p of pairs) for (const r of p.rows ?? []) if (r.status === 'different' && r.claim) {
    const word = new RegExp(`(?<![\\p{L}\\d])${r.claim.text.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\p{L}\\d])`, 'giu');
    const nth = [...p.claim.matchAll(word)].filter(m => m.index < r.claim!.start).length; // the same word can stand twice in a claim
    const spots = [...text.slice(sentence.start, sentence.end).matchAll(word)].map(m => [sentence.start + m.index, sentence.start + m.index + m[0].length] as [number, number]).filter(([a, b]) => !sentence.refs.some(([x, y]) => a < y && x < b));
    const spot = spots[nth] ?? spots[0]; if (spot && !out.some(([a, b]) => spot[0] < b && a < spot[1])) out.push(spot);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** The draft with a note after each sentence that differs from its paper. Fixed words around exact quotes; no AI writes any of it. */
export function withNotes(text: string, sentences: Sentence[], pairs: Pair[]) {
  let out = text;
  for (let i = sentences.length - 1; i >= 0; i--) { const notes = pairs.filter(p => p.sentence === i && (p.caveat || p.none || p.against || p.retracted)).map(p => `[Check ${p.id}: ${[p.retracted && 'This paper was retracted.', p.caveat, p.against && `Check the direction against: “${p.against}”`, p.none && `The paper also reports: “${p.none}”`].filter(Boolean).join(' ')}]`); if (notes.length) out = `${out.slice(0, sentences[i].end)} ${notes.join(' ')}${out.slice(sentences[i].end)}`; }
  return out;
}

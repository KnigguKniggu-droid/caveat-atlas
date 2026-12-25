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
  const papers = new Map<string, Promise<Paper>>(), open = (id: string) => { let p = papers.get(id); if (!p) papers.set(id, (p = loadPaper(id, signal ? AbortSignal.any([signal, AbortSignal.timeout(25_000)]) : AbortSignal.timeout(25_000)))); return p; };
  await Promise.all(pairs.map(async (pair, i) => {
    try {
      const paper = await open(pair.id); set(i, { state: 'reading', title: paper.title });
      const { rows, notes } = verify(await engine.check(pair.claim, paper), pair.claim, paper); signal?.throwIfAborted();
      set(i, { state: 'done', rows, coverage: paper.coverage, retracted: paper.retracted === true, source: [paper.journal, paper.year].filter(Boolean).join(', '), caveat: caveat(rows, paper), none: notes.find(n => n.kind === 'none')?.quote, against: notes.find(n => n.kind === 'direction')?.quote });
    } catch (error) {
      if (signal?.aborted) throw error;
      set(i, { state: 'failed', error: (error as Error).name === 'TimeoutError' ? 'The paper took too long to load.' : (error as Error).message });
    }
  }));
  return pairs;
}

/** The draft with a note after each sentence that differs from its paper. Fixed words around exact quotes; no AI writes any of it. */
export function withNotes(text: string, sentences: Sentence[], pairs: Pair[]) {
  let out = text;
  for (let i = sentences.length - 1; i >= 0; i--) { const notes = pairs.filter(p => p.sentence === i && (p.caveat || p.none || p.against)).map(p => `[Check ${p.id}: ${[p.caveat, p.against && `Check the direction against: “${p.against}”`, p.none && `The paper also reports: “${p.none}”`].filter(Boolean).join(' ')}]`); if (notes.length) out = `${out.slice(0, sentences[i].end)} ${notes.join(' ')}${out.slice(sentences[i].end)}`; }
  return out;
}

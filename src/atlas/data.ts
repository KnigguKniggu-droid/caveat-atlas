import claims from './claims.json';
import type { ConditionKey, Status } from '@/check/types';

/** Saved output of the real engine for the five examples (public/examples). Nothing here is written by hand. */
export type Saved = {
  slug: string; name: string; claim: string; paperId: string; saved: string;
  paper: { title: string; authors: string; journal: string; year: string; licence: string; url: string };
  rows: { key: ConditionKey; status: Status; claim: string | null; quote: string | null; why: string }[];
};
export const SAVED = claims as unknown as Saved[];
/** The order on the drum: it opens on a claim that the page has not shown yet. */
export const DRUM = ['blue-light', 'phone', 'fasting', 'learning-styles', 'handwriting'].map(slug => SAVED.find(s => s.slug === slug)!);

/** One recorded run of the models on one paper (public/examples/trace, written by scripts/trace.mjs). 50 to 115 KB, so load it late. */
export type TraceSentence = { id: string; text: string; type: 'abstract' | 'intro' | 'methods' | 'results' | 'discussion' | 'conclusion' | 'other'; kind: string; section: string; score: number };
export type Trace = {
  claim: string; title: string; doi: string; licence: string; read: number;
  sentences: TraceSentence[];
  calls: { model: 'reader' | 'ranker'; question: string; sentences: { id: string; words?: string; sure?: number; score?: number }[] }[];
  rows: { key: ConditionKey; status: Status; why: string; claim: { text: string; start: number; end: number } | null; paper: { quote: string; sentenceId: string; section: string } | null }[];
};
const cache = new Map<string, Promise<Trace>>();
export function trace(slug: string): Promise<Trace> {
  let found = cache.get(slug);
  if (!found) { found = fetch(`/examples/trace/${slug}.json`).then(r => { if (!r.ok) throw new Error('The recorded run did not load.'); return r.json() as Promise<Trace>; }); found.catch(() => cache.delete(slug)); cache.set(slug, found); }
  return found;
}

import type { Paper, Result } from './types';
import first from './first-example.json';

/** Real output of the shipped engine, written by scripts/save-examples.mjs. */
export type Example = { name: string; slug: string; claim: string; paperId: string; saved: { date: string; commit: string }; paper: Paper; result: Result };
/** `peer` is a published comment on the same paper by other researchers. */
export type ExampleLink = Pick<Example, 'name' | 'slug' | 'claim' | 'paperId'> & { peer?: { text: string; by: string; doi: string } };

export const FIRST = first as unknown as Example;
export const EXAMPLES: ExampleLink[] = [
  { name: 'Handwriting', slug: 'handwriting', claim: 'Handwriting helps children remember more than typing', paperId: '10.3389/fpsyg.2023.1219945', peer: { text: 'the paper also gives advice about children, and a published commentary raised these same two gaps.', by: 'Pinet and Longcamp, 2025', doi: '10.3389/fpsyg.2024.1517235' } },
  { name: '16:8 fasting', slug: 'fasting', claim: '16:8 fasting cuts fat in women without costing muscle', paperId: '10.1186/s12967-016-1044-0' },
  { name: 'Blue light', slug: 'blue-light', claim: 'Blue light from your phone kills cells in your eyes', paperId: '10.1038/s41598-018-28254-8' },
  { name: 'Phone on desk', slug: 'phone', claim: 'Just having your phone on the desk makes you forget things', paperId: '10.1038/s41598-023-36256-4' },
  { name: 'Learning styles', slug: 'learning-styles', claim: 'For fifth graders, matching lessons to learning style did not boost comprehension', paperId: '10.3389/fpsyg.2020.00164' },
];
const cache = new Map<string, Promise<Example>>([[FIRST.slug, Promise.resolve(FIRST)]]);
export function example(slug: string): Promise<Example> {
  let found = cache.get(slug);
  if (!found) { found = fetch(`/examples/${slug}.json`).then(r => { if (!r.ok) throw new Error('The saved example did not load. Press Run it live.'); return r.json(); }); found.catch(() => cache.delete(slug)); cache.set(slug, found); }
  return found;
}

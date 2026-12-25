import type { Paper, Section } from './types';

export const isPasted = (value: string) => value.length > 200 && /\s/.test(value.trim());

/** Reads a pasted paper on this device. Nothing is sent anywhere. */
export function pastedPaper(value: string): Paper {
  const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
  let n = 0;
  const sections: Section[] = value.slice(0, 200_000).split(/\n\s*\n+/).map(block => ({
    title: '',
    sentences: Array.from(segmenter.segment(block.replace(/\s+/g, ' ').trim()), s => s.segment.trim()).filter(Boolean).map(text => ({ id: `p${n++}`, text })),
  })).filter(s => s.sentences.length);
  return { id: 'pasted', title: 'Your pasted text', url: '', source: 'Pasted', coverage: 'pasted', sections };
}

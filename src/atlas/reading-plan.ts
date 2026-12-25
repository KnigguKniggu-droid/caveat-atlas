import type { TraceSentence } from './data';

/** Where each part of the section begins and ends, as a share of its scroll. The words and the scene both read this. */
export const TIMES = { open: [0.03, 0.15], title: 0.155 } as const;
export const STEPS = [[0.15, 0.54], [0.55, 0.69], [0.7, 0.83], [0.84, 1]] as const;
export const TRAP = { lift: 0.22, say: 0.25, so: 0.315, aside: 0.365, done: 0.44 } as const;

export const COLUMNS = 3, ROWS = 60;
/** The sentences the engine compared: prose outside the introduction and the discussion. 95 in this paper, as recorded. */
export const kept = (s: TraceSentence) => s.kind === 'prose' && s.type !== 'intro' && s.type !== 'discussion';
export const layout = (list: TraceSentence[]) => {
  const longest = Math.max(...list.map(s => s.text.length));
  return list.map((s, i) => ({ col: Math.floor(i / ROWS), row: i % ROWS, len: s.text.length / longest }));
};
export const place = (s: TraceSentence) => s.section.split(' > ')[0];
/** The first line of a section carries the section's title in the recorded text. */
export const untitled = (s: TraceSentence) => { const t = place(s); return s.text.startsWith(`${t} `) && /^\p{Lu}/u.test(s.text.slice(t.length + 1)) ? s.text.slice(t.length + 1) : s.text; };

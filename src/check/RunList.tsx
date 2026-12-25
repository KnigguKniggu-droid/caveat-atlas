import './run.css';
// @ts-expect-error A plain JavaScript file without types. It holds the real size of each model.
import { MODELS } from '../../engine/models.mjs';
import type { Paper, Progress } from './types';

// The worker loads the ranker first, then the answer reader, and reports one sum of bytes.
const [RANKER, READER] = (MODELS as { bytes: number }[]).map(m => m.bytes), ALL = RANKER + READER;
type Stage = 'paper' | 'ranker' | 'reader' | 'sentences' | 'conditions';

/** What a run has reported so far. No number goes down. */
export type Run = { from: number; paper: number | null; bytes: number; ready: boolean; read: number; sentences: number | null; compared: number; conditions: number; ms: number | null; broke: Stage | null };

/** `bytes` is what a load in the background has reported already. */
export const begin = (ready: boolean, bytes: number): Run => ({ from: performance.now(), paper: null, bytes: ready ? ALL : bytes, ready, read: 0, sentences: null, compared: 0, conditions: 5, ms: null, broke: null });
/** Table rows and figure captions are not sentences. */
export const opened = (run: Run | null, paper: Paper) => run && { ...run, paper: paper.sections.reduce((n, s) => (s.kind === 'table' || s.kind === 'figure' ? n : n + s.sentences.length), 0) };
export const finished = (run: Run | null) => run && { ...run, ms: performance.now() - run.from };

export function advance(run: Run | null, p: Progress): Run | null {
  if (!run || run.ms !== null || run.broke) return run;
  if (p.step === 'models') return { ...run, bytes: Math.max(run.bytes, p.done) };
  const ready = { ...run, ready: true, bytes: ALL };
  if (p.step === 'rank') return { ...ready, sentences: p.total };
  // The first of the engine's steps is the reading of the sentences. The other five are the conditions.
  return { ...ready, read: run.sentences ?? 0, compared: Math.max(run.compared, p.done - 1), conditions: p.total - 1 };
}

export function failed(run: Run | null): Run | null {
  if (!run || run.ms !== null) return run;
  return { ...run, broke: run.paper === null ? 'paper' : !run.ready ? (run.bytes > RANKER + 10_000 ? 'reader' : 'ranker') : run.sentences === null || !run.read ? 'sentences' : 'conditions' };
}

const mb = (done: number, size: number) => `${done >= size ? Math.round(size / 1e6) : Math.floor(done / 1e6)} of ${Math.round(size / 1e6)} MB`;

/** One line for each stage. The status sentence above says the same in words, so screen readers skip the list. */
export function RunList({ run }: { run: Run }) {
  const ranker = Math.min(run.bytes, RANKER), reader = Math.max(0, run.bytes - RANKER);
  const lines: [Stage, string, string, number][] = [
    ['paper', run.paper === null ? 'Opening the paper' : 'Paper opened', run.paper === null ? '' : `${run.paper.toLocaleString('en')} ${run.paper === 1 ? 'sentence' : 'sentences'}`, run.paper === null ? 0 : 1],
    // The second model starts to load only when the first one is ready. The files for a graphics card are up to 6 KB larger.
    ['ranker', 'Sentence ranker', run.ready || reader > 10_000 ? 'ready' : mb(ranker, RANKER), ranker / RANKER],
    ['reader', 'Answer reader', run.ready ? 'ready' : mb(reader, READER), reader / READER],
    ['sentences', 'Sentences read', run.sentences === null ? 'waiting' : `${run.read.toLocaleString('en')} of ${run.sentences.toLocaleString('en')}`, run.sentences ? run.read / run.sentences : 0],
    ['conditions', 'Conditions compared', `${run.compared} of ${run.conditions}`, run.compared / run.conditions],
  ];
  return (
    <ol className="runlist" aria-hidden="true">
      {lines.map(([key, name, value, part]) => <li key={key} data-failed={run.broke === key || undefined}><span>{name}</span><span>{run.broke === key ? 'failed' : value}</span><i style={{ transform: `scaleX(${part})` }} /></li>)}
      <li className="whole">{run.ms !== null && <><span>From press to result</span><span>{(run.ms / 1000).toFixed(1)} s</span></>}</li>
    </ol>
  );
}

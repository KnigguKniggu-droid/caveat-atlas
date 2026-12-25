import type { Paper, Progress, Result } from './types';

type Reply =
  | { id: number; type: 'progress'; progress: Progress }
  | { id: number; type: 'path'; card: boolean }
  | { id: number; type: 'result'; result: Result }
  | { id: number; type: 'error'; message: string };

/** One worker for the page. Models load once and stay warm. */
export class Engine {
  /** True once every model has loaded in this worker. */
  ready = false;
  /** True when the graphics card runs the models in this worker. Only gpu-worker.js can set it. */
  card = false;
  /** The visitor turned the switch on. */
  asked = false;
  private broken = false;
  private worker: Worker | null = null;
  private next = 1;
  private pending = new Map<number, { message: { type: string }; resolve: (r: Result) => void; reject: (e: Error) => void; onProgress: (p: Progress) => void }>();

  private open() {
    if (this.worker) return this.worker;
    const gpu = this.asked && !this.broken;
    const worker = gpu ? new Worker('/engine/gpu-worker.js', { type: 'module', name: 'condition-check' }) : new Worker('/engine/worker.js', { type: 'module', name: 'condition-check' });
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      const job = this.pending.get(data.id);
      if (!job) return;
      if (data.type === 'progress') return job.onProgress(data.progress);
      if (data.type === 'path') { this.card = data.card; return; }
      this.pending.delete(data.id);
      if (data.type === 'result') { this.ready = true; job.resolve(data.result); }
      else job.reject(new Error(data.message));
    };
    worker.onerror = event => {
      event.preventDefault();
      if (gpu) { this.broken = true; return this.restart(); } // the whole graphics worker failed, so the normal one takes its work
      for (const job of this.pending.values()) job.reject(new Error('The AI models could not start in this browser.'));
      this.pending.clear();
      worker.terminate();
      this.worker = null;
      this.ready = false;
    };
    return (this.worker = worker);
  }

  private send(message: { type: string; [more: string]: unknown }, onProgress: (p: Progress) => void) {
    const id = this.next++;
    return new Promise<Result>((resolve, reject) => {
      this.pending.set(id, { message, resolve, reject, onProgress });
      this.open().postMessage({ id, ...message });
    });
  }

  warm(onProgress: (p: Progress) => void) {
    return this.send({ type: 'warm' }, onProgress);
  }

  check(claim: string, paper: Paper, onProgress: (p: Progress) => void = () => {}) {
    return this.send({ type: 'check', claim, sections: paper.sections }, onProgress);
  }

  /** Turns the graphics card on or off for every check on the page. Checks that wait or run start again in the new worker. */
  use(card: boolean) {
    if (card === this.asked) return;
    this.asked = card; this.broken = false;
    for (const [id, job] of this.pending) if (job.message.type === 'warm') { this.pending.delete(id); job.reject(new DOMException('Stopped', 'AbortError')); }
    this.restart();
  }

  private restart() {
    this.ready = false; this.card = false;
    this.worker?.terminate();
    this.worker = null;
    for (const [id, job] of this.pending) this.open().postMessage({ id, ...job.message });
  }

  /** Stops the current run. The next run starts a fresh worker and reads the models from the browser cache. */
  /** With `sections`, only the check of that paper stops. The comparison and the draft go on in the fresh worker. */
  stop(sections?: Paper['sections']) {
    for (const [id, job] of this.pending) if (!sections || job.message.type === 'warm' || (job.message as { sections?: unknown }).sections === sections) { this.pending.delete(id); job.reject(new DOMException('Stopped', 'AbortError')); }
    this.restart();
  }
}

/** Shared by the check, the comparison table and the test page, so the models load once. */
export const engine = new Engine();

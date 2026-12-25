import type { Paper, Progress, Result } from './types';

type Reply =
  | { id: number; type: 'progress'; progress: Progress }
  | { id: number; type: 'result'; result: Result }
  | { id: number; type: 'error'; message: string };

/** One worker for the page. Models load once and stay warm. */
export class Engine {
  /** True once every model has loaded in this worker. */
  ready = false;
  private worker: Worker | null = null;
  private next = 1;
  private pending = new Map<number, { resolve: (r: Result) => void; reject: (e: Error) => void; onProgress: (p: Progress) => void }>();

  private open() {
    if (this.worker) return this.worker;
    const worker = new Worker('/engine/worker.js', { type: 'module', name: 'condition-check' });
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      const job = this.pending.get(data.id);
      if (!job) return;
      if (data.type === 'progress') return job.onProgress(data.progress);
      this.pending.delete(data.id);
      if (data.type === 'result') { this.ready = true; job.resolve(data.result); }
      else job.reject(new Error(data.message));
    };
    worker.onerror = event => {
      event.preventDefault();
      for (const job of this.pending.values()) job.reject(new Error('The AI models could not start in this browser.'));
      this.pending.clear();
      worker.terminate();
      this.worker = null;
      this.ready = false;
    };
    return (this.worker = worker);
  }

  private send(message: object, onProgress: (p: Progress) => void) {
    const id = this.next++;
    return new Promise<Result>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onProgress });
      this.open().postMessage({ id, ...message });
    });
  }

  warm(onProgress: (p: Progress) => void) {
    return this.send({ type: 'warm' }, onProgress);
  }

  check(claim: string, paper: Paper, onProgress: (p: Progress) => void = () => {}) {
    return this.send({ type: 'check', claim, sections: paper.sections }, onProgress);
  }

  /** Stops the current run. The next run starts a fresh worker and reads the models from the browser cache. */
  stop() {
    this.ready = false;
    this.worker?.terminate();
    this.worker = null;
    for (const job of this.pending.values()) job.reject(new DOMException('Stopped', 'AbortError'));
    this.pending.clear();
  }
}

/** Shared by the check, the comparison table and the test page, so the models load once. */
export const engine = new Engine();

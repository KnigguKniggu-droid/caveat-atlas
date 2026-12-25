import { useEffect, useState } from 'react';
import type { Pixels } from './chart';

/** One panel of a figure, named by our own small image model and the caption. `kind` is null when they are not sure. */
export type Panel = { box: [x: number, y: number, width: number, height: number]; kind: string | null; name: string; check: string };

let worker: Worker | null = null, last = 0;

/** Names the panels of a figure. `words` is its label and caption, or '' when it has none. The model (5 MB) loads when a reader first has a figure on screen. */
export function usePanels(image: Pixels | null, near: boolean, words: string) {
  const [panels, setPanels] = useState<Panel[] | null>(null);
  useEffect(() => {
    setPanels(null);
    if (!image || !near) return;
    const id = ++last, own = worker ??= new Worker('/engine/figure-worker.js', { type: 'module' });
    const read = ({ data }: MessageEvent<{ id: number; panels?: Panel[] }>) => { if (data.id === id) setPanels(data.panels ?? []); };
    own.addEventListener('message', read);
    void createImageBitmap(image as ImageData).then(bitmap => own.postMessage({ id, image: bitmap, words }, [bitmap]));
    return () => own.removeEventListener('message', read);
  }, [image, near, words]);
  return panels;
}

/** The kinds to show: only the panel being read, or every kind in the figure once. */
export function kindsOf(panels: Panel[] | null, at: { x: number; y: number } | null) {
  const named = (panels ?? []).filter(p => p.kind && (!at || (at.x >= p.box[0] && at.x <= p.box[0] + p.box[2] && at.y >= p.box[1] && at.y <= p.box[1] + p.box[3])));
  return [...new Map(named.map(p => [p.kind, p])).values()].slice(0, 4);
}

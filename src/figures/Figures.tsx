'use client';

import { useState } from 'react';
import { goTo } from '@/atlas/core';
import { mayShow } from '@/check/load';
import { session } from '@/check/session';
import { FigureReader, type Start } from './FigureReader';
import type { Figure, PaperFigures } from './types';
import css from './Figures.module.css';

type Shown = { title: string; url: string; licence: string; figures: Figure[]; start?: Start };
// A real published chart with a break in its y axis. CC BY, stored with this app so the section opens at once.
const FIRST: Shown = {
  title: 'Learning styles and comprehension in fifth graders, Frontiers in Psychology, 2020', url: 'https://doi.org/10.3389/fpsyg.2020.00164', licence: 'CC BY',
  figures: [{ id: 'f1', label: 'Figure 1', caption: ['Listening and reading scores of the same fifth graders.'], images: ['/figures/learning-styles-fig1.jpg'], rights: null }],
  start: { at: { x: 360, y: 200 }, rows: [12, 267], values: ['38', '30'] },
};

/** The paper of the first example in the checker. */
const EXAMPLE = { title: 'Handwriting but not typewriting leads to widespread brain connectivity: a high-density EEG study with implications for the classroom', doi: '10.3389/fpsyg.2023.1219945', pmcid: 'PMC10853352', coverage: 'full-text' as const, licence: 'CC BY' };

/** The figures of the paper that was checked last, with a reader for bars and lines. */
export function Figures() {
  const [paper] = useState(() => (session.open ? session.open.paper : EXAMPLE));
  const [shown, setShown] = useState<Shown>(FIRST);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const id = paper && paper.coverage !== 'pasted' ? paper.pmcid ?? paper.doi : undefined;

  const load = async () => {
    if (!id || !paper) return;
    setBusy(true); setMessage('Opening the figures');
    try {
      const response = await fetch(`/api/figures?id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(20_000) }), body = await response.json();
      if (!response.ok) throw new Error(body.error);
      const found = body as PaperFigures, open = mayShow({ ...paper, coverage: 'full-text', licence: found.licence }), figures = found.figures.filter(f => f.images.length && !f.rights);
      if (!open) setMessage('This paper’s licence does not clearly let us show its figures. Open them at the source.');
      else if (!figures.length) setMessage('The open collection holds no figure images for this paper.');
      else { setShown({ title: paper.title, url: found.url, licence: found.licence, figures }); setIndex(0); setMessage(`${figures.length} ${figures.length === 1 ? 'figure' : 'figures'}. We can read bars and lines with a y axis. Some papers have none.`); goTo('#figures'); }
    } catch (error) { setMessage((error as Error).name === 'TimeoutError' ? 'The figures took too long to load.' : (error as Error).message || 'The figures did not load.'); }
    finally { setBusy(false); }
  };

  const figure = shown.figures[Math.min(index, shown.figures.length - 1)];
  return (
    <section className={css.section} id="figures" data-ground="blue" aria-labelledby="figures-title">
      <FigureReader figure={figure} paper={shown} start={index === 0 ? shown.start : undefined}
        head={<h1 id="figures-title">Is the graph fair?</h1>}
        tabs={shown.figures.length > 1 && <div className={`${css.tabs} scale`} role="group" aria-label="Figures">{shown.figures.map((f, i) => <button key={f.id} type="button" aria-pressed={i === index} onClick={() => setIndex(i)}>{f.label}</button>)}</div>}
        run={<div className={css.run}>
          <button type="button" className="go" onClick={() => void load()} disabled={!id || busy}>Open this paper&rsquo;s figures</button>
          <p role="status">{message || (paper ? `Your paper: ${paper.title}` : 'Check a paper first.')}</p>
        </div>}
        lead={<p className={css.lead}>Bars can look further apart than their numbers. Click a chart, type two values from its axis, and compare what you see with what was measured.</p>}
        legend={<p className={css.source}><b>{figure.label}.</b> {figure.caption[0]} <a href={shown.url} target="_blank" rel="noreferrer">{shown.title}</a>, {shown.licence}. Marks added by us.</p>} />
    </section>
  );
}

'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { confirmAxis, findPanels, findTicks, readBars, readPoint, scaleOf, type Box, type Estimate, type Pixels, type Scale } from './chart';
import { kindsOf, usePanels } from './kind';
import type { Figure } from './types';
import css from './FigureReader.module.css';

const MAX_SIDE = 3000;

async function pixels(url: string, signal: AbortSignal): Promise<Pixels> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`http_${response.status}`);
  const image = await createImageBitmap(await response.blob());
  // Resizing would blur the edges that the reader measures, so a very large image is refused instead.
  if (Math.max(image.width, image.height) > MAX_SIDE) throw new Error('too_large');
  const canvas = new OffscreenCanvas(image.width, image.height), context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.fillStyle = '#fff'; context.fillRect(0, 0, image.width, image.height); context.drawImage(image, 0, 0); image.close();
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** Accepts 1,204 and 50% and −3.5. */
const number = (text: string) => { const t = text.trim().replace(/[−–]/g, '-').replace(/,(?=\d{3})/g, '').replace(/%$/, ''); return t && Number.isFinite(Number(t)) ? Number(t) : null; };
/** Shows no more digits than the range supports. */
function short(e: Estimate) {
  const places = Math.min(6, Math.max(0, -Math.floor(Math.log10((e.high - e.low) / 2 || 1))));
  return [e.value, e.low, e.high].map(v => v.toFixed(places));
}

/** A chart that opens already read: a point inside it, two pixel rows on its y axis and the values printed there. */
export type Start = { at: { x: number; y: number }; rows: [number, number]; values: [string, string] };
const times = (n: number) => (n < 2 ? `${Math.round((n - 1) * 100)}% taller` : `${n.toFixed(1)} times as tall`);
const higher = (n: number) => (n < 2 ? `${Math.round((n - 1) * 100)}% higher` : `${n.toFixed(1)} times as high`);

/** Reads approximate values from a figure. It shows estimates only and never feeds a verdict. */
export function FigureReader({ figure, paper, index = 0, start }: { figure: Figure; paper: { url: string }; index?: number; start?: Start }) {
  const image = figure.rights ? undefined : figure.images[index];
  const [px, setPx] = useState<Pixels | null>(null), [error, setError] = useState('');
  const [box, setBox] = useState<Box | null>(null), [rows, setRows] = useState<[number, number]>([0, 0]), [values, setValues] = useState(['', '']), [log, setLog] = useState(false);
  const [points, setPoints] = useState<{ x: number; y: number }[]>([]), [cursor, setCursor] = useState<{ x: number; y: number } | null>(null), [miss, setMiss] = useState('');

  const frame = useRef<HTMLDivElement>(null), [near, setNear] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setNear(true); watch.disconnect(); } }, { rootMargin: '300px' });
    if (frame.current) watch.observe(frame.current);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const stop = new AbortController();
    setPx(null); setError(''); setBox(null); setPoints([]); setValues(['', '']); setCursor(null); setMiss('');
    if (image) pixels(image, stop.signal).then(next => {
      const open = start && findPanels(next).find(b => start.at.x > b.left && start.at.x < b.right && start.at.y > b.top && start.at.y < b.bottom);
      if (open) { setBox(open); setRows(start.rows); setValues(start.values); }
      setPx(next);
    }).catch(e => { if (!stop.signal.aborted) setError(e.message === 'too_large' ? 'This image is too large to read here.' : 'This image could not be opened.'); });
    return () => stop.abort();
  }, [image, start]);

  const panels = useMemo(() => (px ? findPanels(px) : []), [px]);
  const ticks = useMemo(() => (px && box ? findTicks(px, box) : []), [px, box]);
  const axis = useMemo(() => {
    const [a, b] = values.map(number);
    if (a === null || b === null || a === b || Math.abs(rows[0] - rows[1]) < 10 || (log && Math.min(a, b) <= 0)) return null;
    return confirmAxis(ticks, { y: rows[0], value: a }, { y: rows[1], value: b }, log);
  }, [values, rows, ticks, log]);
  const bars = useMemo(() => (px && box && axis ? readBars(px, box, axis) : null), [px, box, axis]);
  const picked = useMemo(() => (px && box && axis ? points.map(p => readPoint(px, box, axis, p)).filter(p => p !== null) : []), [px, box, axis, points]);
  const kinds = kindsOf(usePanels(px, near, figure.caption.length ? `${figure.label}. ${figure.caption.join(' ')}` : ''), box && { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });
  const shown = picked.length ? picked : bars?.items ?? [];
  const scale = useMemo(() => (bars && box && axis ? scaleOf(bars, box, axis, ticks) : null), [bars, box, axis, ticks]);

  function choose(at: { x: number; y: number }) {
    if (!px) return;
    setMiss('');
    const inside = (b: Box) => at.x > b.left && at.x < b.right && at.y > b.top - 8 && at.y < b.bottom + 8;
    const apart = (b: Box) => !box || b.right <= box.left || b.left >= box.right || b.bottom <= box.top || b.top >= box.bottom;
    const next = panels.find(b => inside(b) && apart(b));
    if (box && !next && inside(box) && at.x > box.left + 4) {
      if (!axis) return setMiss('Type the two axis values first.');
      if (!readPoint(px, box, axis, at)) return setMiss('No line or marker was found there.');
      return setPoints([...points, at]);
    }
    if (box && !next && at.x <= box.left + 4 && at.x > box.left - px.width / 4 && at.y > box.top - 20 && at.y < box.bottom + 20) { // beside the axis: move the nearer mark
      const near = ticks.reduce((n, t) => (Math.abs(t - at.y) < Math.abs(n - at.y) ? t : n), Infinity), y = Math.abs(near - at.y) <= 7 ? near : at.y;
      return setRows(Math.abs(rows[0] - at.y) < Math.abs(rows[1] - at.y) ? [y, rows[1]] : [rows[0], y]);
    }
    if (!next) return setMiss('No plot area with a y axis was found there.');
    const found = findTicks(px, next);
    setBox(next); setRows(found.length > 1 ? [found[0], found[found.length - 1]] : [next.top, next.bottom]); setValues(['', '']); setPoints([]);
  }
  function place(event: PointerEvent<SVGSVGElement>) {
    const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(event.currentTarget.getScreenCTM()!.inverse());
    choose({ x: at.x, y: at.y });
  }
  function keys(event: KeyboardEvent) {
    if (!px) return;
    const step = event.shiftKey ? 20 : 2, from = cursor ?? { x: px.width / 2, y: px.height / 2 };
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (move) { event.preventDefault(); setCursor({ x: Math.min(px.width - 1, Math.max(0, from.x + move[0])), y: Math.min(px.height - 1, Math.max(0, from.y + move[1])) }); }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(from); }
  }

  const unit = px ? Math.max(px.width, px.height) / 600 : 1; // keeps the marks the same size on every image
  const step = !px && error ? '' : !px ? 'Opening the figure.' : !box ? 'Click inside the chart you want to read.' : !axis ? 'Type the axis values that stand beside marks A and B. Click beside the axis to move a mark.' : bars?.items.length ? 'Bars are read. Touching bars of the same height count as one. Click a line or a marker to read it instead.' : `${bars?.note ?? ''} Click a line or a marker to read it.`;
  if (!image) return <p className={css.state}>{figure.rights ? `${figure.label} belongs to another source: “${figure.rights}”` : `The open collection holds no image for ${figure.label}.`} <a href={paper.url} target="_blank" rel="noreferrer">See it in the paper</a>.</p>;
  return (
    <div className={css.reader} ref={frame}>
      <div className={css.picture} data-reading={!!box}>
        <img src={image} alt={`${figure.label}. ${figure.caption[0] ?? ''}`} />
        {px && <svg viewBox={`0 0 ${px.width} ${px.height}`} role="application" aria-label={`${figure.label}: move with the arrow keys, choose with Enter`} tabIndex={0} onPointerDown={place} onKeyDown={keys}>
          {!box && panels.slice(0, 1).map(b => <rect key="hint" className={css.hint} x={b.left} y={b.top} width={b.right - b.left} height={b.bottom - b.top} />)}
          {box && <rect className={css.area} x={box.left} y={box.top} width={box.right - box.left} height={box.bottom - box.top} />}
          {box && rows.map((y, i) => <g key={i}><line className={css.tick} x1={box.left - 14 * unit} x2={box.left + 14 * unit} y1={y} y2={y} /><circle className={css.dot} cx={box.left + 22 * unit} cy={y} r={9 * unit} /><text className={css.letter} x={box.left + 22 * unit} y={y} fontSize={13 * unit}>{'AB'[i]}</text></g>)}
          {shown.map((e, i) => <g key={i}><line className={css.read} x1={e.left} x2={e.right} y1={e.y} y2={e.y} /><text className={css.count} x={e.x} y={e.y - 5 * unit} fontSize={11 * unit}>{i + 1}</text></g>)}
          {cursor && <path className={css.cursor} d={`M${cursor.x - 9 * unit} ${cursor.y}h${18 * unit}M${cursor.x} ${cursor.y - 9 * unit}v${18 * unit}`} />}
        </svg>}
      </div>
      <div className={css.side}>
      {scale && !picked.length && <Verdict scale={scale} names={[bars!.items.indexOf(scale.high) + 1, bars!.items.indexOf(scale.low) + 1]} floor={box?.floor} />}
      <p className={css.state} role="status">{error || miss || step}</p>
      {kinds.length > 0 && <div className={css.kinds}><h3>What to check in this figure</h3>{kinds.map(k => <p key={k.kind}><b>{k.name}.</b> {k.check}</p>)}<small>Our own small image model named {kinds.length > 1 ? 'these kinds' : 'this kind'} of picture{figure.caption.length ? ', with help from the caption' : ''}. It can be wrong.</small></div>}
      {box && <div className={css.axis}>
        {(['A', 'B'] as const).map((name, i) => <label key={name}>Value at {name}<input inputMode="decimal" value={values[i]} onChange={e => setValues(values.map((v, k) => (k === i ? e.target.value : v)))} /></label>)}
        <label className={css.box}><input type="checkbox" checked={log} onChange={e => setLog(e.target.checked)} />Log axis</label>
        {points.length > 0 && <button type="button" onClick={() => setPoints([])}>Clear points</button>}
      </div>}
      {shown.length > 0 && <>
        <ol className={css.list}>{shown.map((e, i) => { const [value, low, high] = short(e); return <li key={i}><i style={{ background: `rgb(${e.color.join()})` }} />about <b>{value}</b> <span>({low} to {high})</span></li>; })}</ol>
        <p className={css.note}>Estimates read from the pixels of the figure, not values that the paper states. They do not change the result of the check.</p>
      </>}
      </div>
    </div>
  );
}

function Verdict({ scale, names, floor }: { scale: Scale; names: [number, number]; floor?: number }) {
  if (scale.fair) return <p className={css.fair}><b>Drawn to scale.</b> The axis starts at zero, so bar height matches the value.</p>;
  return (
    <p className={css.cut}>
      <b>Looks {times(scale.looks)}.</b> <b>Is {higher(scale.is)}.</b>
      <span>{floor ? 'The y axis has a break' : `The y axis starts near ${Number(scale.base.toPrecision(2))}`}, so bar {names[0]} stands further above bar {names[1]} than the numbers do. These are the highest and the lowest bar that we could read. Many good papers cut the axis; it is not a sign of cheating.</span>
    </p>
  );
}

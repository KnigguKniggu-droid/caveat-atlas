'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { onFrame, still } from '@/atlas/core';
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

const REDRAWN = 'Redrawn by us from our estimates. Error bars and labels are left out.';
/** Goes from 0 to 1 in 600 ms when `on` turns true, and is 0 again at once when it turns false. */
function useRise(on: boolean) {
  const [part, setPart] = useState(0);
  useEffect(() => {
    if (!on) return setPart(0);
    const from = performance.now();
    const stop = onFrame(() => {
      const t = still() ? 1 : Math.min(1, (performance.now() - from) / 600);
      setPart(1 - (1 - t) ** 3);
      if (t === 1) stop();
    });
    return stop;
  }, [on]);
  return on ? (still() ? 1 : part) : 0;
}

/** What the page puts around the chart: its heading, the names of the figures, the way to open a paper, how to use it and the source line. */
type Around = { head?: ReactNode; tabs?: ReactNode; run?: ReactNode; lead?: ReactNode; legend?: ReactNode };

/** Reads approximate values from a figure. It shows estimates only and never feeds a verdict. */
export function FigureReader({ figure, paper, index = 0, start, head, tabs, run, lead, legend }: { figure: Figure; paper: { url: string }; index?: number; start?: Start } & Around) {
  const image = figure.rights ? undefined : figure.images[index];
  const [px, setPx] = useState<Pixels | null>(null), [error, setError] = useState('');
  const [box, setBox] = useState<Box | null>(null), [rows, setRows] = useState<[number, number]>([0, 0]), [values, setValues] = useState(['', '']), [log, setLog] = useState(false);
  const [points, setPoints] = useState<{ x: number; y: number }[]>([]), [cursor, setCursor] = useState<{ x: number; y: number } | null>(null), [miss, setMiss] = useState(''), [view, setView] = useState<'printed' | 'zero'>('printed');
  const [asked, setAsked] = useState(false); // the two axis values are the job now, so their fields stand beside the chart
  const [ratio, setRatio] = useState(649 / 434); // the shape of the stored chart, until another image has loaded
  // Another figure starts from nothing at once, so it never carries the reading of the one before.
  const [of, setOf] = useState(image);
  if (of !== image) { setOf(image); setPx(null); setError(''); setBox(null); setPoints([]); setValues(['', '']); setLog(false); setCursor(null); setMiss(''); setAsked(false); }

  const frame = useRef<HTMLDivElement>(null), [near, setNear] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setNear(true); watch.disconnect(); } }, { rootMargin: '300px' });
    if (frame.current) watch.observe(frame.current);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const stop = new AbortController();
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
  const scale = useMemo(() => (bars && box && axis ? scaleOf(bars, box, axis, ticks) : null), [bars, box, axis, ticks]);
  const cut = !!scale && !scale.fair && !log, zero = cut && view === 'zero', rise = useRise(zero);
  useEffect(() => setView('printed'), [image, box, cut]);
  const shown = picked.length && !zero ? picked : bars?.items ?? [];
  // The highest bar keeps its printed top. The others move to their share of it, measured from zero.
  const redrawn = useMemo(() => {
    if (!cut || !bars || !box || !px) return null;
    const all = bars.items.filter(e => e.value > 0), base = box.floor ?? box.bottom, beside = all.slice(1).map((e, i) => ({ gap: e.left - all[i].right, pitch: e.x - all[i].x }));
    const top = short(scale.high)[0], narrow = px.width / 340; // the smallest width on a phone
    const meets = scale.high.x - box.left < (top.length * 10 + 16) * narrow, space = scale.high.y > 42 * narrow; // the value would touch the number of the highest bar
    return {
      base, top, items: all.map(e => ({ ...e, real: base - ((base - scale.high.y) * e.value) / scale.high.value, name: bars.items.indexOf(e) + 1, named: e === scale.high ? !meets || space : e === scale.low || Math.min(...beside.map(b => b.pitch)) > 20 * narrow })),
      out: Math.max(0, Math.min(0.02 * px.width, ...beside.map(b => b.gap / 2 - 1))), // how far a printed line stands out beside its bar
      up: meets && space, // the value goes above that number
      under: all[0].left - box.left < 20 * narrow, // the first bar stands where the 0 would be
    };
  }, [cut, bars, box, px, scale]);

  function choose(at: { x: number; y: number }) {
    if (!px || zero) return;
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
    setBox(next); setRows(found.length > 1 ? [found[0], found[found.length - 1]] : [next.top, next.bottom]); setValues(['', '']); setPoints([]); setAsked(true);
  }
  function place(event: PointerEvent<SVGSVGElement>) {
    const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(event.currentTarget.getScreenCTM()!.inverse());
    choose({ x: at.x, y: at.y });
  }
  function keys(event: KeyboardEvent) {
    if (!px || zero) return;
    const step = event.shiftKey ? 20 : 2, from = cursor ?? { x: px.width / 2, y: px.height / 2 };
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (move) { event.preventDefault(); setCursor({ x: Math.min(px.width - 1, Math.max(0, from.x + move[0])), y: Math.min(px.height - 1, Math.max(0, from.y + move[1])) }); }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(from); }
  }

  const unit = px ? Math.max(px.width, px.height) / 600 : 1; // keeps the marks the same size on every image
  const step = !px && error ? '' : !px ? 'Opening the figure.' : !box ? 'Click inside the chart you want to read.' : !axis ? 'Type the axis values that stand beside marks A and B. Click beside the axis to move a mark.' : bars?.items.length ? 'Bars are read. Touching bars of the same height count as one. Click a line or a marker to read it instead.' : `${bars?.note ?? ''} Click a line or a marker to read it.`;
  const told = !!scale && (zero || !picked.length), row = !!box && !asked; // the axis fields are in the list under the chart
  const said = zero ? `${REDRAWN} Thin lines mark the tops as printed. Switch to As printed to read points.` : error || miss || step;
  const job = !told && !shown.length && !!(px || error), known = told && !zero && !error && !miss; // `known`: the verdict says it, so the words stand in the list
  if (!image) return <div className={css.reader}>{head}<div className={css.none}><p>{figure.rights ? `${figure.label} belongs to another source: “${figure.rights}”` : `The open collection holds no image for ${figure.label}.`} <a href={paper.url} target="_blank" rel="noreferrer">See it in the paper</a>.</p>{legend}</div>{run}</div>;

  const fields = <div className={css.strip}>
    {(['A', 'B'] as const).map((name, i) => <label key={name} className={css.value}>Value at {name}<i data-mark={name} aria-hidden="true" /><input inputMode="decimal" value={values[i]} onChange={e => setValues(values.map((v, k) => (k === i ? e.target.value : v)))} /></label>)}
    <label className={css.log}><input type="checkbox" checked={log} onChange={e => setLog(e.target.checked)} />Log axis</label>
  </div>;
  const readings = shown.length > 0 && <>
    <ol className={css.list}>{shown.map((e, i) => { const [value, low, high] = short(e); return <li key={i}><i style={{ background: `rgb(${e.color.join()})` }} />about <b>{value}</b> <span>({low} to {high})</span></li>; })}</ol>
    {points.length > 0 && <button type="button" className="quiet" onClick={() => setPoints([])}>Clear points</button>}
    <p className={css.note}>Estimates read from the pixels of the figure, not values that the paper states. They do not change the result of the check.</p>
  </>;
  return (
    <>
      <div className={css.reader} data-tabs={tabs ? true : undefined} style={{ '--ratio': ratio } as CSSProperties}>
        {head}
        <div className={css.plate} ref={frame}>
          {tabs}
          {/* The degree frame has its own box, so the image and the marks on it keep exactly the same one. */}
          <div className={`${css.edge} neatline`}>
          <div className={css.picture} data-reading={!!box} data-zero={zero || undefined}>
            <img src={image} alt={`${figure.label}. ${figure.caption[0] ?? ''}`} onLoad={e => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight || 1.5)} />
            {px && <svg viewBox={`0 0 ${px.width} ${px.height}`} role={zero ? 'img' : 'application'} aria-label={zero ? `${figure.label}, redrawn from zero` : `${figure.label}: move with the arrow keys, choose with Enter`} tabIndex={zero ? undefined : 0} onPointerDown={place} onKeyDown={keys}>
              {!box && panels.slice(0, 1).map(b => <rect key="hint" className={css.hint} x={b.left} y={b.top} width={b.right - b.left} height={b.bottom - b.top} />)}
              {box && !zero && <rect className={css.area} x={box.left} y={box.top} width={box.right - box.left} height={box.bottom - box.top} />}
              {box && !zero && rows.map((y, i) => <g key={i}><line className={css.tick} x1={box.left - 14 * unit} x2={box.left + 14 * unit} y1={y} y2={y} /><circle className={css.dot} cx={box.left + 22 * unit} cy={y} r={9 * unit} /><text className={css.letter} x={box.left + 22 * unit} y={y} fontSize={13 * unit}>{'AB'[i]}</text></g>)}
              {!zero && shown.map((e, i) => <g key={i}><line className={css.read} x1={e.left} x2={e.right} y1={e.y} y2={e.y} /><text className={css.count} x={e.x} y={e.y - 5 * unit} fontSize={11 * unit}>{i + 1}</text></g>)}
              {zero && redrawn && box && <>
                {/* The printed axis numbers do not fit the new scale. */}
                <rect className={css.cover} x={0} y={0} width={box.left - 8 * unit} height={redrawn.base + 14 * unit} />
                <rect className={css.cover} x={box.left} y={box.top} width={box.right - box.left} height={redrawn.base - box.top} />
                {redrawn.items.map(e => { const y = e.y + (e.real - e.y) * rise; return <rect key={e.name} data-bar={e.name} x={e.left} y={y} width={e.right - e.left} height={redrawn.base - y} fill={`rgb(${e.color.join()})`} />; })}
                {redrawn.items.map(e => <g key={e.name}>{[css.gap, css.printed].map(name => <line key={name} className={name} x1={e.left - redrawn.out} x2={e.right + redrawn.out} y1={e.y} y2={e.y} />)}</g>)}
                <path className={css.base} d={`M${box.left - 6 * unit} ${scale!.high.y}H${box.left}V${redrawn.base}M${box.left - 6 * unit} ${redrawn.base}H${box.right}`} />
              </>}
              {cursor && <path className={css.cursor} d={`M${cursor.x - 9 * unit} ${cursor.y}h${18 * unit}M${cursor.x} ${cursor.y - 9 * unit}v${18 * unit}`} />}
            </svg>}
            {zero && redrawn && px && box && <div aria-hidden="true">
              <span className={css.end} data-up={redrawn.up || undefined} style={{ left: `${(box.left / px.width) * 100}%`, top: `max(19px, ${(scale!.high.y / px.height) * 100}%)` }}>{redrawn.top}</span>
              <span className={css.end} data-under={redrawn.under || undefined} style={{ left: `${(box.left / px.width) * 100}%`, top: `${(redrawn.base / px.height) * 100}%` }}>0</span>
              {redrawn.items.filter(e => e.named).map(e => <span key={e.name} className={css.number} style={{ left: `${(e.x / px.width) * 100}%`, top: `max(19px, ${((e.y + (e.real - e.y) * rise) / px.height) * 100}%)` }}>{e.name}</span>)}
            </div>}
          </div>
          </div>
          {cut && <div className={`${css.views} scale`} role="group" aria-label="Show the chart">
            <button type="button" aria-pressed={!zero} onClick={() => setView('printed')}>As printed</button>
            <button type="button" aria-pressed={zero} onClick={() => { setMiss(''); setCursor(null); setView('zero'); }}>From zero</button>
          </div>}
        </div>
        {run}
        <div className={css.side}>
          {told && <Verdict scale={scale} />}
          {told && <p className={`${css.note} ${css.estimate}`}>Estimates read from the pixels of the figure, not values that the paper states.</p>}
          <p className={known ? 'visually-hidden' : css.state} data-job={job || undefined} role="status">{said}</p>
          {!box && !error && lead}
          {!told && readings}
          {asked && !zero && fields}
        </div>
      </div>
      <div className={css.rows}>
        {told && <Row name="What we read">
          {!scale.fair && <p>{box?.floor ? 'The y axis has a break' : `The y axis starts near ${Number(scale.base.toPrecision(2))}`}, so bar {bars!.items.indexOf(scale.high) + 1} stands further above bar {bars!.items.indexOf(scale.low) + 1} than the numbers do. These are the highest and the lowest bar that we could read.</p>}
          {readings}
          <p>{step}</p>
        </Row>}
        {/* Closed without two good values, the fields go back beside the chart, where the question is. */}
        {row && <Row name="Set the axis" onClose={() => { if (!axis) setAsked(true); }}>{lead}{fields}</Row>}
        {legend && <Row name="Source and licence">{legend}</Row>}
        {kinds.length > 0 && <Row name="What to check in this figure">
          {kinds.map(k => <p key={k.kind}><b>{k.name}.</b> {k.check}</p>)}
          <p className={css.note}>Our own small image model named {kinds.length > 1 ? 'these kinds' : 'this kind'} of picture{figure.caption.length ? ', with help from the caption' : ''}. It can be wrong.</p>
        </Row>}
      </div>
    </>
  );
}

/** One line of the list under the chart. One is open at a time. */
function Row({ name, onClose, children }: { name: string; onClose?: () => void; children: ReactNode }) {
  return <details className={`more ${css.row}`} name="figure" onToggle={e => { if (!e.currentTarget.open) onClose?.(); }}><summary className="quiet"><h2>{name}</h2></summary><div>{children}</div></details>;
}

/** One half of the verdict: the first word of `text` is the number, and its size is its share of the larger number. */
function Said({ lead, text, size }: { lead: string; text: string; size: number }) {
  const cut = text.indexOf(' '), digits = text.slice(0, cut);
  return <b style={{ '--share': size, '--long': Math.max(3, digits.length) } as CSSProperties}><span>{lead}</span> <strong>{digits}</strong> <span>{text.slice(cut + 1)}.</span></b>;
}

function Verdict({ scale }: { scale: Scale }) {
  if (scale.fair) return <p className={`${css.verdict} ${css.fair}`}><b>Drawn to scale.</b> <span className={css.why}>The axis starts at zero, so bar height matches the value.</span></p>;
  return (
    <p className={`${css.verdict} ${css.cut}`}>
      <Said lead="Looks" text={times(scale.looks)} size={1} /> <Said lead="Is" text={higher(scale.is)} size={Math.min(1, Math.max(0.3, (scale.is - 1) / (scale.looks - 1) || 0))} />{' '}
      <span className={css.why}>Many good papers cut the axis; it is not a sign of cheating.</span>
    </p>
  );
}

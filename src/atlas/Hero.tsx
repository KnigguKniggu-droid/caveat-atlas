'use client';
import './hero.css';
import Link from 'next/link';
import { useRef } from 'react';
import { useScene } from './core';
import { SAVED } from './data';
import { PARAGRAPH, QUOTE_WORDS } from './hero-text';

const check = SAVED[0], row = check.rows[0];
const quotes = SAVED.flatMap(s => s.rows.filter(r => r.quote && r.quote.length < 175).slice(0, 1).map(r => r.quote as string));

function Claim() {
  const [before, after] = check.claim.split(row.claim as string);
  return <>{before}<b>{row.claim}</b>{after}</>;
}

export function Hero() {
  const root = useRef<HTMLElement>(null);
  useScene(root, () => import('./hero-scene'));
  return (
    <section className="hero" data-ground="yellow" ref={root} aria-labelledby="hero-title">
      <div className="hero-stage">
        <div className="hero-copy">
          <h1 id="hero-title">Does the study match the claim?</h1>
          <p>A citation checker asks if the paper exists. This asks if it tested what you say.</p>
          <div><Link className="hero-go" href="/check">Check conditions</Link></div>
        </div>
        <div className="hero-white" />
        <p className="hero-word" aria-hidden="true"><span>Caveat</span> <span>Atlas</span></p>
        <canvas className="hero-ring hero-back" aria-hidden="true" />
        <div className="hero-globe" aria-hidden="true"><p>{[...quotes, ...PARAGRAPH, ...quotes, ...PARAGRAPH].join(' ')}</p></div>
        <canvas className="hero-canvas" aria-hidden="true" />
        <div className="hero-sheet">
          <article className="hero-paper">
            <header>
              <h2>{check.paper.title}</h2>
              <p>{check.paper.authors}. {check.paper.journal}, {check.paper.year}. <a href={check.paper.url}>{check.paper.licence}</a></p>
            </header>
            <p className="hero-para">
              <i className="hero-base" />
              {PARAGRAPH.map((s, i) => (
                <span key={i} className={i ? 'hero-rest' : 'hero-line'}>
                  {s.split(' ').map((w, n) => <span key={n}><span className={!i && n < QUOTE_WORDS ? 'w q' : 'w'}>{w}</span>{' '}</span>)}
                </span>
              ))}
            </p>
          </article>
          <div className="hero-verdict">
            <p className="hero-claim"><Claim /></p>
            <p className="hero-mark">Different</p>
            <p className="hero-why">{row.why}</p>
          </div>
        </div>
        <canvas className="hero-ring hero-front" aria-hidden="true" />
        <strong className="hero-tag" aria-hidden="true">Different</strong>
      </div>
    </section>
  );
}

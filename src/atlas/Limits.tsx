'use client';
import './entries.css';
import './limits.css';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { SAVED } from './data';
import { rows } from './limits-acts';
import { lens } from './limits-lens';
import { PAGE, QUOTE } from './limits-page';

const paper = SAVED[0].paper;

const RESULTS: { word: string; sign: 'not-equal' | 'equal' | 'broken'; text: string }[] = [
  { word: 'Different', sign: 'not-equal', text: 'the sentence we quote describes something other than your claim. It does not mean the claim is false, the paper is wrong or anyone made a mistake. Another study may support the claim.' },
  { word: 'Same', sign: 'equal', text: 'the words for that condition match. It does not mean the result is true or the study is strong.' },
  { word: 'Not confirmed', sign: 'broken', text: 'we did not find a clear sentence in the text we read. The paper may still state it.' },
];

function Sign({ kind }: { kind: (typeof RESULTS)[number]['sign'] }) {
  if (kind === 'broken') return <span className="lim-sign" aria-hidden="true">{[0, 1, 2, 3].map(i => <i key={i} className="lim-dash" data-part={`dash:${i}`} style={{ '--c': i % 2, '--r': i < 2 ? 0 : 1 } as CSSProperties} />)}</span>;
  const part = kind === 'equal' ? 'meet' : 'apart';
  return (
    <span className="lim-sign" aria-hidden="true">
      <i className="lim-bar" data-part={`${part}:0`} style={{ '--r': 0 } as CSSProperties} />
      <i className="lim-bar" data-part={`${part}:1`} style={{ '--r': 1 } as CSSProperties} />
      {kind === 'not-equal' && <i className="lim-slash" data-part="slash" />}
    </span>
  );
}

const Letters = ({ word }: { word: string }) => (
  <span className="lim-letters" aria-hidden="true">{Array.from(word, (c, i) => <span key={i} style={{ '--i': i } as CSSProperties}>{c === ' ' ? '\u00a0' : c}</span>)}</span>
);

export function Limits() {
  const root = useRef<HTMLElement>(null), list = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null);
  const [whole, setWhole] = useState(false);
  useEffect(() => {
    root.current!.dataset.scene = 'live';
    const offRows = rows(list.current!), offLens = lens(sheet.current!);
    return () => { offRows(); offLens(); };
  }, []);

  return (
    <section className="limits" id="limits" data-ground="yellow" aria-labelledby="limits-title" ref={root}>
      <div className="lim-key">
        <h1 className="lim-title" id="limits-title">What a result means, and what it does not</h1>
        <div className="lim-rows" ref={list}>
          {RESULTS.map((r, i) => (
            <details className="lim-row" name="result" key={r.word} open={i === 0}>
              <summary>
                <Sign kind={r.sign} /><h2><span className="visually-hidden">{r.word}:</span><Letters word={`${r.word}:`} /></h2>
                <span className="lim-flip" aria-hidden="true"><span className="lim-flip-in"><span className="lim-again"><Sign kind={r.sign} /><b><Letters word={`${r.word}:`} /></b></span></span></span>
              </summary>
              <p>{r.text}</p>
            </details>
          ))}
        </div>
      </div>

      <div className="lim-look">
        <div className="lim-say">
          <h2>The AI can choose the wrong sentence, including one about an earlier study.</h2>
          <p>Read the quote in its place before you use it.</p>
        </div>
        <figure className="lim-figure">
          <div className="lim-sheet" ref={sheet}>
            <div className="lim-page" id="lim-page" data-whole={whole ? '' : undefined}>
              <p className="lim-running"><span>{paper.journal}</span><span>{paper.year}</span></p>
              {PAGE.map((part, n) => (
                <div className="lim-part" key={part.section}>
                  <p className="lim-section">{part.section}</p>
                  <p>
                    {n === 0 && '… '}
                    {part.sentences.map(s => s.id === QUOTE.in
                      ? <span key={s.id}><mark>{QUOTE.text}</mark>{s.text.slice(QUOTE.text.length)} </span>
                      : <span key={s.id}>{s.text} </span>)}
                    {n === PAGE.length - 1 && '…'}
                  </p>
                </div>
              ))}
            </div>
            <button type="button" className="lim-lens" aria-label="Lens over the paper. Move it with the arrow keys."><span className="lim-rings" aria-hidden="true" inert /><span className="lim-rim" aria-hidden="true" /></button>
          </div>
          <figcaption>
            <a href={paper.url}>{paper.title}</a>
            <span>{paper.authors}. {paper.journal}, {paper.year}. {paper.licence}.</span>
          </figcaption>
        </figure>
        <div className="lim-help">
          <p>Drag the lens, or tap the page to move it.</p>
          <button type="button" className="quiet" aria-expanded={whole} aria-controls="lim-page" onClick={() => setWhole(!whole)}>The rest of this page</button>
        </div>
      </div>

      <div className="lim-end" data-ground="ink">
        <h2 className="lim-never">Do not use it to grade a student, accuse an author or make a <span>health decision.</span></h2>
        <div className="entries">
          <details className="entry" name="limits" id="your-data" open>
            <summary><h2>Your data</h2></summary>
            <div>
              <p className="lim-lead">The AI runs in your browser.</p>
              <p>When you check one paper, or a draft, your words and any pasted text stay on your device; our server receives only the DOI or PMC number, or the title of a reference that has no DOI, and asks the open databases for the paper.</p>
              <p>A PDF that you open is read in your browser. The file and its text are never sent.</p>
              <p>When you press &ldquo;Find papers for this claim&rdquo;, the claim goes through our server to Europe PMC, OpenAlex, arXiv, DOAJ and ERIC.</p>
              <p>Our host may log requests and IP addresses. We have no accounts, no analytics and no database. A link you copy contains your claim.</p>
            </div>
          </details>
          <details className="entry" name="limits">
            <summary><h2>What it reads</h2></summary>
            <div>
              <p className="lim-lead">It reads English text.</p>
              <p>It does not judge study quality, sample size, statistics or bias. Sometimes only the abstract is open, and we say so.</p>
            </div>
          </details>
          <details className="entry" name="limits">
            <summary><h2>The graph reader</h2></summary>
            <div>
              <p className="lim-lead">The graph reader gives estimates from pixels.</p>
              <p>It found every bar in 17 of 25 test charts, and 213 of those 223 values were inside its range. Compare the marks with the chart.</p>
            </div>
          </details>
        </div>
      </div>
    </section>
  );
}

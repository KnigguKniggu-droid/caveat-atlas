'use client';
import './entries.css';
import './credits.css';
import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import { SPACE, WORDS, wave, widthOf } from './frame-wordmark';

const Out = ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>;

export function Credits() {
  const mark = useRef<HTMLParagraphElement>(null);
  useEffect(() => (mark.current ? wave(mark.current) : undefined), []);
  return (
    <section id="credits" aria-labelledby="credits-title" className="credits-sheet" data-ground="ink">
      <div className="credits-top">
        <h1 id="credits-title">Credits</h1>
        <div className="entries">
          <details className="entry" name="credits" open>
            <summary><h2>What is new</h2></summary>
            <div>
              <p>Caveat Atlas began as our entry to the STEM2Connect AI Hackathon, where it won Gold Tier. That version showed saved examples. For SLAY HACKS we wrote a new app: the live check, the condition engine, the paper service, the comparison table, the draft check, the graph reader with its image model, and this screen. We kept the name and the idea. AI coding assistants wrote much of the code under our direction.</p>
            </div>
          </details>
          <details className="entry" name="credits">
            <summary><h2>AI models</h2></summary>
            <div>
              <p><b>Finding sentences:</b> <span><Out href="https://huggingface.co/cross-encoder/ms-marco-MiniLM-L6-v2">ms-marco-MiniLM-L-6-v2</Out> by cross-encoder, Apache-2.0, trained on MS MARCO, which Microsoft offers for non-commercial research. ONNX copy by Xenova.</span></p>
              <p><b>Picking exact words:</b> <span><Out href="https://huggingface.co/deepset/tinyroberta-squad2">tinyroberta-squad2</Out> by deepset, CC BY 4.0, trained on SQuAD 2.0. ONNX copy by onnx-community.</span></p>
              <p><b>Naming figures:</b> <span>our own model, trained from MobileNetV4-small (timm, Apache-2.0). Training, tuning and test used panels from <Out href="/trained/figure-kind-v3-papers.json">2,388 open-access papers</Out>, CC BY or CC0.</span></p>
            </div>
          </details>
          <details className="entry" name="credits">
            <summary><h2>Papers and data</h2></summary>
            <div>
              <p>PubMed Central open data, NCBI BioC, <Out href="https://europepmc.org">Europe PMC</Out>, <Out href="https://openalex.org">OpenAlex</Out>, <Out href="https://arxiv.org">arXiv</Out> and Copernicus Publications. The paper search also asks arXiv, <Out href="https://doaj.org">DOAJ</Out> and <Out href="https://eric.ed.gov">ERIC</Out>. Crossref finds the DOI for a title. Each paper keeps its own licence, shown above its text. SciFact, by the Allen Institute for AI, was used for testing only.</p>
            </div>
          </details>
          <details className="entry" name="credits">
            <summary><h2>Software and fonts</h2></summary>
            <div>
              <p>ONNX Runtime Web, Next.js and React, MIT. <Out href="https://threejs.org">three.js</Out>, MIT. <Out href="https://github.com/darkroomengineering/lenis">Lenis</Out>, MIT. Hugging Face Tokenizers, Apache-2.0. <Out href="/vendor/pdfjs-6.5.438/LICENSE">PDF.js</Out> by Mozilla, Apache-2.0. Zalando Sans and STIX Two Text, SIL Open Font License 1.1.</p>
              <p>This project is not connected with or approved by any author, journal or database named here.</p>
            </div>
          </details>
        </div>
      </div>
      <div className="credits-end"><div className="credits-under">
        <p className="credits-rule">Written rules, not the AI, decide Same or Different.</p>
        <p className="credits-mark" ref={mark}>
          <span className="visually-hidden">Caveat Atlas</span>
          {WORDS.map((word, w) => (
            <Fragment key={w}>
              {w > 0 && <span className="credits-space" aria-hidden="true" style={{ width: `${SPACE}em` }} />}
              <span className="credits-word" aria-hidden="true" style={{ '--em': widthOf(word).toFixed(3) } as React.CSSProperties}>
                {word.map(([ch, step, own], i) => (
                  <span className="credits-box" key={i} style={{ width: `${step}em` }}><span data-letter="" style={{ left: `${own / 2}em` }}>{ch}</span></span>
                ))}
              </span>
            </Fragment>
          ))}
        </p>
      </div></div>
    </section>
  );
}

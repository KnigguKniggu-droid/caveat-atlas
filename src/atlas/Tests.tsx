'use client';
import './tests.css';
import Link from 'next/link';
import type { MouseEvent, ReactNode } from 'react';
import { DAILY, REJECTED, SEALED, TEST } from '@/app/numbers';
import { WHO } from './accuracy-data';
import { goTo, smooth } from './core';

const of = (a: number, b: number) => (b ? `${a} of ${b}` : 'never said');

/** One small square per judgement: filled first, then hollow. The words beside it carry the same count. The squares join into the scale bar of a map, with one unit in the whole table. */
function Squares({ right, all, className }: { right: number; all: number; className: string }) {
  return <span className={className} aria-hidden="true">{Array.from({ length: all }, (_, i) => <i key={i} data-on={i < right || undefined} />)}</span>;
}
/** The random-paper runs are too many for one square each, so their bars keep the length and drop the squares. */
const MOST = Math.max(...DAILY.rows.map(([, , all]) => all));
const Length = ({ right, all }: { right: number; all: number }) => <span className="tst-len" aria-hidden="true" style={{ width: `${(100 * all) / MOST}%` }}><i data-on style={{ flexGrow: right }} />{all > right && <i style={{ flexGrow: all - right }} />}</span>;
const Cell = ({ a, b }: { a: number; b: number }) => <td><span className="tst-of">{of(a, b)}</span>{b > 0 && <Squares right={a} all={b} className="tst-mini" />}</td>;
/** What a rule set found: a scale of one length, filled as far as the rules came. */
const Try = ({ children, found }: { children: ReactNode; found: readonly [number, number] }) => <span className="tst-try"><span>{children}</span><Squares right={found[0]} all={found[1]} className="tst-bar" /></span>;

/** One name in the list. The browser keeps one open at a time, because they share a name, and it opens a part when a search on the page finds a word in it. */
const Part = ({ name, children }: { name: string; children: ReactNode }) => <details className="tst-part" name="tests"><summary><h2>{name}</h2></summary><div className="tst-in">{children}</div></details>;
const Model = ({ name, open, children }: { name: string; open?: boolean; children: ReactNode }) => <details className="tst-model" name="models" open={open}><summary><h3>{name}</h3></summary><p data-ground="blue">{children}</p></details>;

/** Closing the part above moves the list up, so the pressed name is held in its place. If its part ends below the screen, the page then travels to it. */
function settle(e: MouseEvent) {
  const name = (e.target as Element).closest('summary');
  if (!name) return;
  const top = name.getBoundingClientRect().top;
  requestAnimationFrame(() => {
    const part = name.parentElement as HTMLDetailsElement, y = window.scrollY + name.getBoundingClientRect().top - top, soft = smooth();
    soft?.resize();
    if (soft) soft.scrollTo(y, { immediate: true, force: true }); else window.scrollTo({ top: y, behavior: 'instant' });
    if (part.open && part.getBoundingClientRect().bottom > window.innerHeight) goTo(part);
  });
}

export function Tests() {
  return (
    <section className="tst" aria-labelledby="tests-title" data-ground="white">
      <h1 id="tests-title">We tested it blind three times, on {SEALED.claims} new claims about {SEALED.papers} <span>open-access</span> papers.</h1>
      <p className="tst-who">{WHO}</p>

      <div className="tst-list" onClick={settle}>
        <Part name="How we tested">
          <p>Each time we froze the engine first and ran the new set once.</p>
          <p>Earlier versions ran once on two other sets. They were right 5 of 8 and then 7 of 8 times for Different, and 70 of 82 and then 83 of 90 times for Same. The new sets have more changed details in each claim, so they are harder.</p>
        </Part>

        <Part name="By condition">
          <table className="tst-blind">
            <caption>All three blind tests by condition</caption>
            <thead><tr><th scope="col">Condition</th><th scope="col">Different, right</th><th scope="col">Same, right</th><th scope="col">Real differences found</th></tr></thead>
            <tbody>{TEST.map(([name, a, b, c, d, e, f]) => <tr key={name}><th scope="row">{name}</th><Cell a={a} b={b} /><Cell a={c} b={d} /><Cell a={e} b={f} /></tr>)}</tbody>
          </table>
        </Part>

        <Part name="Random papers">
          <table className="tst-daily">
            <caption>{DAILY.papers} random new papers, one change at a time</caption>
            <thead><tr><th scope="col">Five runs on December 25, 2026</th><th scope="col">Passed</th></tr></thead>
            <tbody>{DAILY.rows.map(([name, right, all]) => <tr key={name}><th scope="row">{name}</th><td><span className="tst-of">{right} of {all}</span><Length right={right} all={all} /></td></tr>)}</tbody>
          </table>
          <p>A <a href="https://github.com/KnigguKniggu-droid/caveat-atlas/actions/workflows/upkeep.yml">GitHub job</a> is scheduled every day, with papers that nobody picks. Each paper&rsquo;s own finding is the answer key, so these claims are easier than real ones.</p>
        </Part>

        <Part name="Rules we left out">
          <p className="tst-out" data-ground="blue">
            <b>We also tried new rules, and left them out.</b>{' '}
            <Try found={REJECTED.practice}>On our own practice claims they found <strong>{of(...REJECTED.practice)}</strong> real differences.</Try>{' '}
            <Try found={REJECTED.sealed}>In the second blind test they found only <strong>{of(...REJECTED.sealed)},</strong></Try>{' '}
            <Try found={REJECTED.old}>and the old rules found <strong>{of(...REJECTED.old)}.</strong></Try>{' '}
            <span>They had learned our practice claims, so the old rules stay.</span>
          </p>
        </Part>

        <Part name="Models we tested">
          {/* In each text one number stands on a line of its own, at the place in the sentence where it belongs. */}
          <Model name="Our own direction model." open>It learned from labels that medical doctors gave to trial reports. On 1,908 passages it never saw, the directions it stated were right <strong>443 of 489</strong> times. Our old rules were right 317 of 395 times. In the app it must also find the passage: there, its warnings were right 252 of 297 times.</Model>
          <Model name="A stock model that labels claims.">On 340 public SciFact pairs it was right 215 times. When it said &ldquo;contradicts&rdquo;, it was right <strong>37 of 69</strong> times. That is why this app never decides that a paper contradicts a claim.</Model>
          <Model name="Our own claim model.">On 125 new claims, written by an AI assistant, it answered 50 and was right 48 times. On a second set it backed <strong>15 of 30</strong> claims that had one wrong detail, so we left it out.</Model>
          <Model name="Our own figure model.">On 390 panels from 290 papers it never saw, it named 227 from the picture alone and was right 217 times. The app also reads the caption: picture and caption together <strong>named 228 and were right 220 times.</strong> It stays silent on the rest, and it never says &ldquo;scatter plot&rdquo;, because that name was wrong too often in earlier tests.</Model>
        </Part>
      </div>

      <Link className="quiet" href="/accuracy">How often is it right?</Link>
    </section>
  );
}

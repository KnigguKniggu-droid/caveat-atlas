import Link from 'next/link';
import './index.css';

/** The four tools, each with the question it answers. */
const PLACES: [string, string, string][] = [
  ['Check conditions', 'Does the study match the claim?', '/check'],
  ['Compare papers', 'Did anyone test the whole claim?', '/compare'],
  ['Whole draft', 'Does each cited sentence fit its own paper?', '/draft'],
  ['Graphs', 'Is the graph fair?', '/graphs'],
];

export function Index() {
  return (
    <section className="index" data-ground="yellow" aria-label="Tools">
      <ul>{PLACES.map(([name, asks, href]) => <li key={href}><Link href={href}><b>{name}</b><span>{asks}</span></Link></li>)}</ul>
    </section>
  );
}

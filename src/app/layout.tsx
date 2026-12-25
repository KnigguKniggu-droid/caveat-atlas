import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/zalando-sans';
import '@fontsource-variable/zalando-sans-expanded';
import '@fontsource/stix-two-text/400.css';
import '@fontsource/stix-two-text/600.css';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Caveat Atlas: does the study match the claim?', template: '%s | Caveat Atlas' },
  description: 'Paste a research claim and a paper. See which study conditions match, which differ and which we could not confirm, each with the exact sentence.',
};
export const viewport: Viewport = { themeColor: '#ffe100', width: 'device-width', initialScale: 1 };

// The app was one page. Links from that time, shared checks among them, open on the page that has their part now.
// The part after '#' never reaches a server, so the browser has to do this, before it paints, and again when a link is pasted into an open tab.
const MOVED = `(()=>{const go=()=>{const h=location.hash.slice(1),to={check:'check',conditions:'check',compare:'compare',draft:'draft',figures:'graphs',how:'how',accuracy:'accuracy',limits:'limits',credits:'credits'}[h];if(location.pathname==='/'&&(to||/(claim|example)=/.test(h)))location.replace(to?'/'+to:'/check#'+h)};go();addEventListener('hashchange',go)})()`;

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head><script dangerouslySetInnerHTML={{ __html: MOVED }} /></head>
      <body>{children}</body>
    </html>
  );
}

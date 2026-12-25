import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/bricolage-grotesque/index.css';
import '@fontsource/stix-two-text/400.css';
import '@fontsource/stix-two-text/600.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Caveat Atlas: does the study match the claim?',
  description: 'Paste a research claim and a paper. See which study conditions match, which differ and which the paper never states, each with the exact sentence.',
};
export const viewport: Viewport = { themeColor: '#ffe100', width: 'device-width', initialScale: 1 };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

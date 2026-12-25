import type { Metadata } from 'next';
import { Draft } from '@/draft/Draft';

export const metadata: Metadata = { title: 'Check a whole draft', description: 'Paste a paragraph with its DOIs. We check each cited sentence against its own paper.' };
export default function Page() { return <main id="content"><Draft /></main>; }

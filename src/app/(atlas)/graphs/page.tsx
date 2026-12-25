import type { Metadata } from 'next';
import { Figures } from '@/figures/Figures';

export const metadata: Metadata = { title: 'Is the graph fair?', description: 'Bars can look further apart than their numbers. Compare what you see with what was measured.' };
export default function Page() { return <main id="content"><Figures /></main>; }

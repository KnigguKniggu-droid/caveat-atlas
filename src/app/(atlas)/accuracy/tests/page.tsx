import type { Metadata } from 'next';
import { Tests } from '@/atlas/Tests';

export const metadata: Metadata = { title: 'All tests', description: 'Three blind tests, 300 random papers, the rules we left out and the models we tested, with every count.' };
export default function Page() { return <main id="content"><Tests /></main>; }

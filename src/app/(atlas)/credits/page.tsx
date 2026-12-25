import type { Metadata } from 'next';
import { Credits } from '@/atlas/Credits';

export const metadata: Metadata = { title: 'Credits', description: 'The models, papers and libraries behind Caveat Atlas.' };
export default function Page() { return <main id="content"><Credits /></main>; }

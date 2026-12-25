import type { Metadata } from 'next';
import { Limits } from '@/atlas/Limits';

export const metadata: Metadata = { title: 'What a result means, and what it does not', description: 'What Same, Different and Not confirmed mean, and what happens to your data.' };
export default function Page() { return <main id="content"><Limits /></main>; }

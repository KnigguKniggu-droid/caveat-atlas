import type { Metadata } from 'next';
import { Accuracy } from '@/atlas/Accuracy';

export const metadata: Metadata = { title: 'How often is it right?', description: 'Blind tests on real claims, with the mistakes it still makes.' };
export default function Page() { return <main id="content"><Accuracy /></main>; }

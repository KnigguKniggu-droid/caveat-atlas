import type { Metadata } from 'next';
import { Wheel } from '@/atlas/Wheel';

export const metadata: Metadata = { title: 'Examples', description: 'Five claims that real papers do or do not support. Saved output from our engine.' };
export default function Page() { return <main id="content"><Wheel /></main>; }

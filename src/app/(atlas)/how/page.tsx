import type { Metadata } from 'next';
import { Reading } from '@/atlas/Reading';
import { Statement } from '@/atlas/Statement';
import { Thrown } from '@/atlas/Thrown';

export const metadata: Metadata = { title: 'How it works', description: 'What the AI does, and what it may not do.' };
export default function Page() { return <main id="content"><Statement /><Reading /><Thrown /></main>; }

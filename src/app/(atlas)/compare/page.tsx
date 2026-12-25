import type { Metadata } from 'next';
import { Compare } from '@/check/Compare';

export const metadata: Metadata = { title: 'Did anyone test the whole claim?', description: 'One claim against five open papers. A row with no red and no gaps is a study worth reading first.' };
export default function Page() { return <main id="content"><Compare /></main>; }

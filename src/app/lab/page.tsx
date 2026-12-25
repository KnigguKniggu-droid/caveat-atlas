import type { Metadata } from 'next';
import { Lab } from './Lab';

// Used by the test scripts. It runs the same code as the first screen, with no interface around it.
export const metadata: Metadata = { title: 'Caveat Atlas test page', robots: { index: false } };
export default function Page() { return <Lab />; }

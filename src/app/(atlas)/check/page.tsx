import type { Metadata } from 'next';
import { Check } from '@/check/Check';

export const metadata: Metadata = { title: 'Does the study match the claim?', description: 'Paste a research claim and a paper. See which study conditions match, which differ and which we could not confirm, each with the exact sentence.' };
export default function Page() { return <Check />; }

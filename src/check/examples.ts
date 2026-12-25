import type { Paper, Result } from './types';
import sample from './layout-sample.json';

export type Example = { name: string; claim: string; paperId: string; paper: Paper; result: Result };

// LAYOUT ONLY: hand-made rows. Replace with saved engine output before release.
export const EXAMPLES = [sample] as unknown as [Example, ...Example[]];

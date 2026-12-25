export type ConditionKey = 'population' | 'method' | 'setting' | 'measure' | 'value';
export type Status = 'same' | 'different' | 'not-stated' | 'not-in-claim';

export type Sentence = { id: string; text: string };
export type Section = {
  title: string;
  type?: 'abstract' | 'intro' | 'methods' | 'results' | 'discussion' | 'conclusion' | 'other';
  kind?: 'prose' | 'table' | 'figure';
  sentences: Sentence[];
  rows?: string[][];
};
export type Paper = {
  id: string;
  title: string;
  journal?: string;
  year?: string;
  doi?: string;
  pmcid?: string;
  licence?: string;
  url: string;
  source: string;
  coverage: 'full-text' | 'abstract' | 'pasted';
  retracted?: boolean;
  note?: string;
  sections: Section[];
};

/** `start` and `end` are character offsets into the claim. */
export type ClaimSpan = { text: string; start: number; end: number };
/** `quote` is always an exact substring of the sentence with id `sentenceId`. */
export type PaperSpan = { quote: string; sentenceId: string; section: string };

export type Row = {
  key: ConditionKey;
  claim: ClaimSpan | null;
  paper: PaperSpan | null;
  status: Status;
  why: string;
};

export type Stance = { label: 'supports' | 'possible-conflict' | 'does-not-settle'; sentenceId: string; score: number };
export type Result = {
  rows: Row[];
  stance: Stance | null;
  sentences: number;
  ms: { rank: number; compare: number; total: number };
};

export type Progress = { step: 'models' | 'rank' | 'compare'; done: number; total: number };

export const LABELS: Record<ConditionKey, { name: string; ask: string }> = {
  population: { name: 'Who or what', ask: 'Who or what was studied' },
  method: { name: 'Method', ask: 'What was done' },
  setting: { name: 'Setting', ask: 'Dose, place, time or temperature' },
  measure: { name: 'Measure', ask: 'What was measured' },
  value: { name: 'Value', ask: 'The number reported' },
};

export const STATUS: Record<Status, string> = {
  same: 'Same',
  different: 'Different',
  'not-stated': 'Not stated',
  'not-in-claim': 'Not in claim',
};

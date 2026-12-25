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
  authors?: string;
  journal?: string;
  year?: string;
  doi?: string;
  pmcid?: string;
  licence?: string;
  url: string;
  source: string;
  coverage: 'full-text' | 'abstract' | 'pasted';
  /** null means no database could tell. */
  retracted?: boolean | null;
  truncated?: boolean;
  /** What the reader must know about the copy that was read, and where the whole paper is open. */
  note?: { text: string; url: string };
  sections: Section[];
};

/** `start` and `end` are character offsets into the claim. */
export type ClaimSpan = { text: string; start: number; end: number };
/** `quote` is always an exact substring of the sentence with id `sentenceId`. */
export type PaperSpan = { quote: string; sentenceId: string; section: string };
/** `asked`: only the question model read the claim's words, so the row is always open. */
export type Row = { key: ConditionKey; claim: ClaimSpan | null; paper: PaperSpan | null; status: Status; why: string; asked?: boolean };
/** Things worth knowing that are not one of the five conditions. */
export type Note = { kind: 'none' | 'direction' | 'unsure' | 'cause' | 'comparison' | 'review'; words: string; quote?: string; sentenceId?: string };
export type Result = { rows: Row[]; notes: Note[]; sentences: number; ms: { rank: number; compare: number; total: number } };
export type Progress = { step: 'models' | 'rank' | 'compare'; done: number; total: number };

export const KEYS: ConditionKey[] = ['population', 'method', 'setting', 'measure', 'value'];
export const LABELS: Record<ConditionKey, { name: string; ask: string }> = {
  population: { name: 'Who or what', ask: 'Who or what was studied' },
  method: { name: 'Method', ask: 'What was done' },
  setting: { name: 'Setting', ask: 'Dose, place or time' },
  measure: { name: 'Measure', ask: 'What was measured' },
  value: { name: 'Value', ask: 'The number reported' },
};
export const STATUS: Record<Status, string> = { same: 'Same', different: 'Different', 'not-stated': 'Not confirmed', 'not-in-claim': 'None read in claim' };

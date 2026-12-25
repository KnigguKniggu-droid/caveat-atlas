import type { Paper, Section } from './types';
import { isPasted, pastedPaper } from './pasted';

type Reply =
  | { ok: false; message: string }
  | {
      ok: true; coverage: 'full_text' | 'abstract_only' | 'metadata_only'; message: string;
      paper: { doi: string | null; pmcid: string | null; title: string | null; year: number | null; journal: string | null; license: string | null; isRetracted: boolean | null; doiUrl: string | null; pmcUrl: string | null };
      source: { name: string; url: string } | null;
      sections: (Omit<Section, 'title'> & { heading: string })[];
    };

/** Only the paper's ID is sent. The claim and any pasted text stay on this device. */
export async function loadPaper(id: string): Promise<Paper> {
  if (isPasted(id)) return pastedPaper(id);
  const response = await fetch(`/api/paper?id=${encodeURIComponent(id.trim())}`).catch(() => null);
  const body = await response?.json().catch(() => null) as Reply | null;
  if (!body) throw new Error('The paper service did not answer. Try again, or paste the text.');
  if (!body.ok) throw new Error(body.message);
  if (body.coverage === 'metadata_only') throw new Error(body.message);
  const { paper, source } = body;
  return {
    id: paper.doi ?? paper.pmcid ?? id, title: paper.title ?? 'Untitled paper', url: paper.doiUrl ?? paper.pmcUrl ?? source?.url ?? '', source: source?.name ?? '',
    coverage: body.coverage === 'full_text' ? 'full-text' : 'abstract', note: body.message,
    ...(paper.journal && { journal: paper.journal }), ...(paper.year && { year: String(paper.year) }), ...(paper.doi && { doi: paper.doi }), ...(paper.pmcid && { pmcid: paper.pmcid }),
    ...(paper.license && { licence: paper.license }), ...(paper.isRetracted && { retracted: true }),
    sections: body.sections.map(({ heading, ...s }) => ({ ...s, title: heading })),
  };
}

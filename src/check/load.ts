import type { Paper, Section } from './types';
import { findId, isPasted, isTitle, pastedPaper } from './pasted';

type Reply =
  | { ok: false; message: string }
  | {
      ok: true; coverage: 'full_text' | 'abstract_only' | 'metadata_only'; message: string; truncated: boolean;
      paper: { doi: string | null; pmcid: string | null; title: string | null; authors: string | null; year: number | null; journal: string | null; license: string | null; isRetracted: boolean | null; doiUrl: string | null; pmcUrl: string | null; arxiv?: { url: string; note: string } };
      source: { name: string; url: string } | null;
      sections: (Omit<Section, 'title'> & { heading: string })[];
    };

const plain = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Looks up a pasted title. Only an equal title counts, so the reader never gets a similar paper by mistake. */
async function byTitle(title: string, signal?: AbortSignal): Promise<string> {
  const want = plain(title), longer: { title: string; doi?: string | null; pmcid?: string | null }[] = [], ask = async (body: object) => {
    const response = await fetch('/api/search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal }).catch(error => { if (signal?.aborted) throw error; return null; });
    const found = await response?.json().catch(() => null) as { candidates?: { title: string; doi?: string | null; pmcid?: string | null }[] } | null;
    longer.push(...found?.candidates?.filter(c => want.length > 40 && plain(c.title).startsWith(want + ' ')) ?? []);
    return found?.candidates?.find(c => plain(c.title) === want);
  };
  const hit = await ask({ title: title.trim() }) ?? await ask({ claim: title.trim() });
  const near = longer.find(c => c.doi || c.pmcid);
  if (!hit?.doi && !hit?.pmcid && near) throw new Error(`We found a longer title: \u201c${near.title}\u201d. If that is your paper, paste ${near.doi ?? near.pmcid}.`);
  if (!hit?.doi && !hit?.pmcid) throw new Error('We found no paper with exactly this title. Paste its DOI, or at least two sentences of its text.');
  return hit.doi ?? hit.pmcid!;
}

/** Says what is wrong with the text in the Paper box, so the next try can work. */
export function noId(id: string) {
  const text = id.trim();
  if (/^(?:doi:?\s*|(?:https?:\/\/)?(?:dx\.)?doi\.org\/)?[1lI][0oO][.,]?\d{3,9}\S*$/i.test(text)) return 'This looks like a DOI with a typing mistake. A DOI starts with 10. and has a slash, like 10.1073/pnas.1015950108.';
  if (/^(?:https?:\/\/|www\.)/i.test(text)) return 'This link has no DOI, so we cannot tell which paper it is about. Look for the study\u2019s title in the text, or press Find papers for this claim below.';
  return 'Enter a DOI, a PMC number, a link that contains one, or the paper\u2019s title. You can also paste its text.';
}

/** Only the paper's ID, or its title when you paste one, is sent. The claim and any pasted text stay on this device. */
export async function loadPaper(id: string, signal?: AbortSignal): Promise<Paper> {
  if (isPasted(id)) return pastedPaper(id);
  const known = findId(id) ?? (isTitle(id) ? await byTitle(id, signal) : null);
  if (!known) throw new Error(noId(id));
  const response = await fetch(`/api/paper?id=${encodeURIComponent(known)}`, { signal }).catch(error => { if (signal?.aborted) throw error; return null; });
  const body = await response?.json().catch(() => null) as Reply | null;
  if (!body) throw new Error('The paper service did not answer. Try again, or paste the text of the paper.');
  if (!body.ok || body.coverage === 'metadata_only') throw new Error(body.message);
  const { paper, source } = body;
  return {
    id: paper.doi ?? paper.pmcid ?? known, title: paper.title ?? 'Untitled paper', url: paper.doiUrl ?? paper.pmcUrl ?? source?.url ?? '', source: source?.name ?? '',
    coverage: body.coverage === 'full_text' ? 'full-text' : 'abstract', retracted: paper.isRetracted, truncated: body.truncated,
    ...(paper.authors && { authors: paper.authors }), ...(paper.journal && { journal: paper.journal }), ...(paper.year && { year: String(paper.year) }), ...(paper.doi && { doi: paper.doi }), ...(paper.pmcid && { pmcid: paper.pmcid }),
    ...(paper.license && { licence: paper.license }), ...(paper.arxiv && { note: { text: paper.arxiv.note, url: paper.arxiv.url } }),
    sections: body.sections.map(({ heading, ...s }) => ({ ...s, title: heading })),
  };
}

/** Licences that clearly let us show the whole text. For any other paper we show only the sentences we used. */
export const mayShow = (paper: Pick<Paper, 'coverage' | 'licence'>) => paper.coverage !== 'full-text' || /^(?:CC0|CC BY(?:-NC)?(?:-SA)?)(?:\s|$)/i.test(paper.licence ?? '');

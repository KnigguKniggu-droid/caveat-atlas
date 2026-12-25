import type { Paper, Section } from './types';

const PLAIN = /^(?:doi:\s*)?(?:10\.\d{4,9}\/\S+|PMC\d+(?:\.\d+)?)$/i;
/** The DOI of one pasted reference: a BibTeX or RIS entry, or a citation that ends with its DOI. A longer text is a paper and stays on this device. */
function referenceId(text: string): string | null {
  const entry = /^(?:@[a-z]+\s*\{|TY\s+-\s)/i.test(text), found = [...text.replace(/\\_/g, '_').matchAll(/\b10\.\d{4,9}\/[^\s"<>{}]+/g)].map(m => m[0].replace(/[.,;:]+$/, ''));
  if (new Set(found.map(d => d.toLowerCase())).size !== 1 || text.length > (entry ? 6000 : 600)) return null;
  const at = text.indexOf(found[0]), before = text.slice(0, at), after = text.slice(at + found[0].length);
  const cited = /\((?:19|20)\d\d\b[^)]*\)|\b(?:19|20)\d\d\b[^.;]{0,12};|\d\s?\(\d+[^)]*\)\s*[:,]/.test(before) && /^[\s.,;]*(?:(?:Epub|PMID|PMCID)\b[^\n]{0,90})?$/i.test(after);
  return entry || cited ? found[0] : null;
}
/** The DOI or PMC number inside a pasted link or citation: publisher pages, PubMed Central, arXiv. Null when there is none. */
export function findId(value: string): string | null {
  const text = value.trim();
  if (PLAIN.test(text)) return text.replace(/^doi:\s*/i, '');
  const reference = referenceId(text); if (reference) return reference;
  if (/\s/.test(text) || !/^(?:https?:\/\/|www\.|doi\.org|arxiv)/i.test(text)) return null;
  let link = text; try { link = decodeURIComponent(text); } catch { /* keep the link as it is */ }
  const pmc = /\bPMC[1-9]\d{0,9}\b/i.exec(link); if (pmc) return pmc[0].toUpperCase();
  const arxiv = /arxiv(?:\.org\/(?:abs|pdf|html)\/|:)(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})/i.exec(link); if (arxiv) return `10.48550/arXiv.${arxiv[1].replace(/\.[a-z]{2}\//i, '/')}`; // the DOI of math.DG/0211159 is math/0211159
  // The last part of a Nature link is the last part of its DOI.
  const nature = /^(?:https?:\/\/)?(?:www\.)?nature\.com\/articles\/([a-z]*\d[\w-]*)/i.exec(link); if (nature) return `10.1038/${nature[1]}`;
  const doi = /10\.\d{4,9}\/[^\s?#&"<>]+/.exec(link); if (!doi) return null;
  return doi[0].replace(/(?:\/(?:full|abstract|pdf|epdf|html|fulltext|meta|figures?|tables?))+\/?$/i, '').replace(/(?:\.pdf|\/|[.,;)])$/i, '');
}
export const isId = (value: string) => findId(value) !== null;
const ENDS = /[.!?](?=\s|$)|[\u3002\uff01\uff1f]/g;
/** One line with fewer than two sentences is a title, not the text of a paper. */
export const isTitle = (value: string) => { const t = value.trim(); return !isId(t) && !/^(?:https?:|www\.)/i.test(t) && !/\n/.test(t) && t.length >= 15 && t.length <= 300 && t.split(/\s+/).length >= 3 && (t.match(ENDS)?.length ?? 0) < 2 && !/[\u3002\uff01\uff1f]/.test(t); };
export const isPasted = (value: string) => !isId(value) && !isTitle(value) && value.trim().length >= 80 && /[\s\u3002\uff01\uff1f]/.test(value.trim());

// A full stop after these does not end a sentence.
const SHORT = /(?:^|[\s(])(?:e\.g|i\.e|vs|cf|ca|approx|al|figs?|eqs?|refs?|nos?|dr|prof|spp?)\.$/i;
const join = (all: string[], text: string) => { if (SHORT.test(all.at(-1) ?? '')) all.push(`${all.pop()} ${text}`); else all.push(text); return all; };

/** Reads a pasted paper on this device. Nothing is sent anywhere. */
export function pastedPaper(value: string): Paper {
  const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
  let n = 0;
  const sections: Section[] = value.slice(0, 200_000).split(/\n\s*\n+/).map(block => ({
    title: '',
    sentences: Array.from(segmenter.segment(block.replace(/\s+/g, ' ').trim()), s => s.segment.trim()).filter(Boolean).reduce(join, []).map(text => ({ id: `p${n++}`, text })),
  })).filter(s => s.sentences.length);
  return { id: 'pasted', title: 'Your pasted text', url: '', source: 'Pasted', coverage: 'pasted', truncated: value.length > 200_000, sections };
}

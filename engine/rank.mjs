// Finds the sentences of a paper that hold the evidence for a claim. Same code in the browser worker and in Node tests.
const STOP = new Set('a an the and or but of in on at to for from by with into than then that this these those it its is are was were be been has have had do does did can could may might not no as if such both which who we our their they he she you i'.split(' '));
const words = text => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(w => !STOP.has(w)).map(w => (w.length > 5 ? w.replace(/(?:ations?|ating|ated|ates?|ings?|ies|ed|es|s|e)$/, '') : w.length > 3 ? w.replace(/s$/, '') : w));

/** Plain BM25 with the paper itself as the collection. No model, no download. */
export function bm25(claim, sentences, k = 1.2, b = 0.75) {
  const docs = sentences.map(words), df = new Map(), mean = docs.reduce((n, d) => n + d.length, 0) / (docs.length || 1) || 1;
  for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) ?? 0) + 1);
  const ask = [...new Set(words(claim))];
  return docs.map(d => ask.reduce((sum, w) => {
    const n = d.filter(x => x === w).length; if (!n) return sum;
    return sum + Math.log(1 + (docs.length - df.get(w) + 0.5) / (df.get(w) + 0.5)) * n * (k + 1) / (n + k * (1 - b + b * d.length / mean));
  }, 0));
}
/** Puts scores of different systems on one scale before they are added. */
export function zscore(list) {
  const mean = list.reduce((a, b) => a + b, 0) / (list.length || 1), sd = Math.sqrt(list.reduce((a, b) => a + (b - mean) ** 2, 0) / (list.length || 1)) || 1;
  return list.map(x => (x - mean) / sd);
}

const NAMED = /\b\p{Lu}[\p{L}'’-]+(?: (?:and|&) (?:\p{Lu}[\p{L}'’-]+|colleagues|co-?workers|associates)| et al\.?,?)|\((?:e\.g\.,? |see |reviewed in )?\p{Lu}[^()]*\b(?:19|20)\d\d[a-z]?\b[^()]*\)|\[\d{1,3}(?:\s?[,–-]\s?\d{1,3})*\]/u;
const REPORTED = /\b(?:(?:previous|prior|earlier|recent|other|several|many|some|numerous|two|few|various)\s+(?:\w+\s+){0,2}(?:stud(?:y|ies)|work|reports?|research|authors|researchers|investigators|experiments|trials|surveys|findings)|(?:has|have) (?:also |previously |recently |often |long )?been (?:shown|reported|suggested|demonstrated|implicated|observed|described|found|proposed|associated|linked|confirmed)|(?:is|are) (?:known|thought|believed) to|it (?:is|was) (?:well[- ])?(?:known|shown|established|reported)|in the literature)\b/i;
const OWN = /\b(?:we|our|ours|us|here|herein|(?:the )?(?:present|current) (?:study|work|paper|experiments?|findings|results|analysis|trial|investigation)|(?:this|these) (?:study|work|paper|experiments?|results?|findings?|data|analys[ei]s|trial))\b/i;
/** True when a sentence only reports what other people found. Sentences that also speak about this study are left alone. */
export const reportsOthers = text => (NAMED.test(text) || REPORTED.test(text)) && !OWN.test(text);

/** How much to add for where a sentence stands, in standard deviations of the ranking score. */
export const SECTION = { abstract: 0.3, methods: 0, results: 0.3, conclusion: 0.2, discussion: 0, intro: -0.5, other: 0 };
export const OTHERS = -1;

/**
 * Orders a paper's sentences by how much evidence they hold for the claim.
 * BM25 picks the sentences the model reads, so a long paper costs no more than a short one.
 * @param {string} claim
 * @param {{ id: string, text: string, type?: string }[]} lines  type is the section type from /api/paper
 * @param {(pairs: [string, string][]) => Promise<ArrayLike<number>>} rank  models.rank from the worker
 */
export async function rankSentences(claim, lines, rank, limit = 8, read = 64) {
  const others = lines.map(s => s.type !== 'methods' && reportsOthers(s.text)), prior = lines.map((s, i) => (SECTION[s.type] ?? 0) + (others[i] ? OTHERS : 0));
  const rough = zscore(bm25(claim, lines.map(s => s.text))).map((x, i) => x + prior[i]);
  const picked = lines.map((_, i) => i).sort((a, b) => rough[b] - rough[a] || a - b).slice(0, read);
  if (!picked.length) return [];
  const score = zscore(Array.from(await rank(picked.map(i => [claim, lines[i].text]))));
  return picked.map((i, k) => ({ ...lines[i], score: score[k] + prior[i], others: others[i] })).sort((a, b) => b.score - a.score).slice(0, limit);
}

// Sentence splitting by offset, so every quote is source.slice(a, b).
const ABBR = /(?:\b(?:et al|i\.e|e\.g|cf|vs|approx|Figs?|Eqs?|Refs?|Dr|Prof|Mr|Mrs|Ms|St|No|Nos|spp|sp|subsp|var|ca|Co|Ltd|Inc|Corp|resp|Sect|Tab|Vol|pp|(?<!\d\s?|°\s?)[A-Z])|\bi\.p|\bs\.c|\bi\.v|\bp\.o)\.$/;
export function splitSentences(src) {
  const out = []; let a = 0;
  const push = b => { let s = a, e = b; while (s < e && /\s/.test(src[s])) s++; while (e > s && /\s/.test(src[e - 1])) e--; if (e - s > 2) out.push({ a: s, b: e, text: src.slice(s, e) }); a = b; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\n') {
      const ls = src.lastIndexOf('\n', i - 1) + 1, line = src.slice(ls, i), next = src.slice(i + 1, i + 60);
      const wrapped = line.length > 45 && line.length < 100 && !/^[#|*]/.test(line) && !/[.!?:]\s*$/.test(line) && /^[a-z(\d$\\"“A-Z]/.test(next) && !/^(#|\||\*|-{3})/.test(next);
      if (!wrapped) push(i + 1);
    } else if ((c === '.' || c === '!' || c === '?') && /^["”')\]]*\s+["“'(\[]?[A-Z0-9α-ω]/.test(src.slice(i + 1, i + 8)) && !ABBR.test(src.slice(Math.max(a, i - 12), i + 1))) push(i + 1);
  }
  push(src.length); return out;
}
// Cuts the reference list so cited titles are never read as this study's conditions.
export function bodyEnd(src) {
  const m = [...src.matchAll(/\n#*\s*(?:\*\*)?(?:references|bibliography|literature cited)(?:\*\*)?\s*\n/gi)].pop(); let end = m && m.index > src.length * .3 ? m.index : src.length;
  const l = src.slice(0, end).search(/\n\s*\*?\s*\[1\]\s+[A-Z]/); if (l > src.length * .3) end = Math.min(end, l); return end;
}
const PRIOR = /\bet al\b|\bprevious(?:ly)?\b|\bpreviously described\b|\b(?:have|has) (?:been )?(?:shown|reported|demonstrated|found|suggested|described|confirmed|established|indicated)\b|\b(?:studies|reports|authors|others|literature|review)\b|\breported (?:that|in|by)\b|\bfound in a\b|\baccording to\b|\bepidemiolog|\bestimated\b|\bworldwide\b|\bgenerally\b|\bin (?:19|20)\d\d, /i;
const OWN = /\b(?:we|our|this study|present study|current study|this (?:paper|work|trial))\b|\b(?:were|was) (?:\w+ly )?(?:purchased|obtained|housed|recruited|enrolled|included|randomi[sz]ed|divided|assigned|treated|injected|administered|exposed|cultured|maintained|grown|incubated|collected|measured|assessed|performed|analy[sz]ed|sacrificed|killed|given|fed|contacted|followed|examined|seeded|transfected|kept|selected|excluded)\b|\bFig(?:ure|\.)? ?\d|\bTable \d|\(n ?= ?\d|\bP ?[<=]/i;
/** "The authors used a trial" is the study itself when the text never says "we" and the sentence cites nobody. */
const THIRD = /\b[Tt]he authors\b/g, CITED = /\bet al\b|\[\d|\((?:19|20)\d\d\)/;
export function annotate(src) {
  const end = bodyEnd(src), sents = splitSentences(src.slice(0, end)), third = !/\b(?:we|our)\b/i.test(src);
  sents.forEach((s, i) => { s.i = i; s.pos = s.a / src.length; s.own = OWN.test(s.text); s.prior = PRIOR.test(third && !CITED.test(s.text) ? s.text.replace(THIRD, 'they') : s.text) && !/\b(?:we|our|this study|present study)\b/i.test(s.text); s.table = (s.text.match(/\||\s-{3,}|\d\s+\d/g) || []).length > 4 || (s.text.match(/\d/g) || []).length > .18 * s.text.length && s.text.length > 80 || (s.text.match(/[a-z)][A-Z][a-z]{2}/g) || []).length > 4; s.weight = (s.own ? 2 : s.pos < .12 ? .4 : 1) * (s.prior ? .3 : 1) * (s.table ? .5 : 1); });
  return sents;
}
// A quote around one match: the whole sentence, or an exact slice of it when the sentence is very long.
export function quoteOf(src, s, at = 0, max = 420) {
  if (s.b - s.a <= max) return { a: s.a, b: s.b, text: src.slice(s.a, s.b) };
  let a = Math.max(s.a, s.a + at - max / 2 | 0), b = Math.min(s.b, a + max); while (a > s.a && /\S/.test(src[a - 1])) a--; while (b < s.b && /\S/.test(src[b])) b++; return { a, b, text: src.slice(a, b) };
}
const STOP = new Set('the a an of in on at to for and or with without by from as is are was were be been than that this these those it its their there after before during when who whom which had has have did does do not no only more most less least over under between across into using used use given compared both same each per about can could may might will would new found show shows showed shown study studies paper result results effect effects group groups level levels high higher low lower increase increased increases reduce reduced reduces reducing improve improved improves lowers lowered raised raise raises cause causes caused prevent prevented prevents change changes changed make makes made take takes keep keeps several among one two three four five six seven eight nine ten first second whole people patients percent significantly significant slow slows slowed based help helps helped work works worked let lets different similar many little loss like within added adding only own mostly due'.split(' '));
export const stem = w => w.toLowerCase().replace(/[-’']/g, '').replace(/(?:ization|isation)$/, 'ize').replace(/(?:ations?|ing|ies|ied|ers?|ed|es|s|ly|al|ic)$/, m => m === 'ies' || m === 'ied' ? 'y' : '');
export const terms = t => [...new Set((t.match(/[A-Za-zα-ω][A-Za-zα-ω0-9]*(?:[-/.][A-Za-z0-9]+)*/g) || []).filter(w => w.length > 2 && !STOP.has(w.toLowerCase())).flatMap(w => /-/.test(w) && !/\d/.test(w) ? [w, ...w.split('-').filter(x => x.length > 3)] : [w]).map(stem).filter(w => w.length > 2))];

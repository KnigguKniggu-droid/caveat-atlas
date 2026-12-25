// Finds the study's own sentence for a condition that the rules left open. It never changes a status: the judge in judge.py missed its ship rule.
// Pure ES module: no imports, no network. The weights come from closest.weights.json.
// Two small linear models: `cheap` sorts all own sentences without a neural model, `full` re-sorts the best ones with the ranker.

const W = (src, flags = 'i') => new RegExp(`(?<![\\w-])(?:${src})(?![\\w])`, flags);
const PEOPLE = W('participants?|subjects|volunteers?|students?|pupils|patients?|children|adolescents?|teenagers?|adults?|men|women|males?|females?|girls|boys|respondents?|graders?|players|people|individuals|undergraduates?|parents|guardians|persons|dyads|sample|cohort');
const BEASTS = W('mice|mouse|rats?|dogs?|cats?|pigs?|rabbits?|zebrafish|flies|cells?|cell lines?|bacteria|cultures?|C57BL\\S*|Sprague|Wistar');
const SYSTEM = W('ChatGPT\\S*|GPT\\S*|Gemini|Claude|Llama\\S*|Bard|models?|networks?|algorithms?|datasets?|dataset|images?|radiographs?|corpus|repositor(?:y|ies)|questions|papers|studies|articles|publications|databases?');
const JOIN = W('recruit\\w*|took part|participat\\w+|enrol\\w+|included|randomi[sz]ed|randomly|assigned|completed|consist\\w*|compris\\w*|aged?|years old|eligible|volunteered|invited|respond\\w*|survey\\w*|obtained from|purchased|selected|analy[sz]ed|distributed');
const PLACE = W('laborator(?:y|ies)|lab|room|rooms|classrooms?|schools?|hospitals?|clinics?|clinical|universit(?:y|ies)|home|city|cities|centers?|centres?|department|online|country|region|province|examination|exam|session|conducted|performed|carried out|took place|Japan|China|Germany|Italy|Spain|France|India|USA|UK|Barcelona');
const DID = W('administered|instructed|asked|treated|treatment|given|gave|used|using|performed|trained|training|played|exposed|exposure|fed|assigned|intervention|consist\\w*|group|groups|condition|conditions|allowed|cultured|injected|gavage|cut|collected|required|continued|divided|compris\\w*|proposes?d?|diet|supplement\\w*|abstinence|retriev\\w*|task');
const MEASURED = W('measur\\w+|assess\\w+|scores?|scored|test|tests|tested|questionnaires?|scales?|evaluat\\w+|accuracy|outcomes?|recorded|index|performance|percentage|proportion|rate|recall\\w*|analy[sz]ed|primary|calculated|examined|monitored|viability|concentrations?|volume');
const FOUND = /\b(?:significant\w*|higher|lower|increas\w+|decreas\w+|reduc\w+|improv\w+|associated|respectively|achieved|showed|found|compared|difference|versus|vs)\b|\bp ?[<=>]|\bCI\b|\bORs?\b|\b[td] ?\(?\d* ?\)?=/i;
const OURS = /\b(?:we|our|this study|present study|current study|the study|this work)\b/i;
const ADVICE = /\b(?:should|must|future|recommend\w*|limitation\w*|could be|may be|might|further (?:studies|research)|suggest\w*|et al|previous\w*)\b/i;
const NEGATED = /\b(?:did not|not assess\w*|no relation|excluded|without|rather than|instead of)\b/i;

// ---------- numbers ----------
const ONES = { a: 1, an: 1, one: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90 };
const N = `(\\d{1,3}(?:,\\d{3})+|\\d+(?:[.·]\\d+)?|${Object.keys(ONES).join('|')})`;
const num = s => /^\d/.test(s) ? +s.replace(/,/g, '').replace('·', '.') : ONES[s.toLowerCase()];
const DAYS = u => /^s/i.test(u) ? 1 / 86400 : /^mi/i.test(u) ? 1 / 1440 : /^h/i.test(u) ? 1 / 24 : /^(?:d|n)/i.test(u) ? 1 : /^w/i.test(u) ? 7 : /^mo/i.test(u) ? 30.4 : /^(?:se|t)/i.test(u) ? 120 : 365;
const KINDS = [
  ['duration', new RegExp(`(?<![\\w.])${N}(?:[\\s-]+(?:whole|full|single))?[\\s-]*(seconds?|secs?|minutes?|min|hours?|hrs?|h|days?|nights?|weeks?|wks?|months?|semesters?|years?|yrs?)\\b(?![\\s-]*(?:old|of age))`, 'gi'), m => num(m[1]) * DAYS(m[2])],
  ['percent', /(?<![\w.])(\d+(?:[.,]\d+)?)\s?(?:%|per ?cent\b)(?!\s*(?:CIs?\b|confidence|credible|power))/gi, m => +m[1].replace(',', '.')],
  ['dose', new RegExp(`(?<![\\w.])${N}\\s*(mg|g|µg|μg|mcg|IU|ml|mL|l|litres?|liters?|µM|μM|mM|nM)(?:\\s*\\/\\s*\\w+)?\\b`, 'g'), m => num(m[1])],
  ['ratio', /\b(?:odds ratio|ORs?|RR|HR|hazard ratio|relative risk)\b[^0-9]{0,24}(\d+(?:\.\d+)?)/g, m => +m[1]],
];
/** Quantities in a text: [{ kind, value, at, end }]. */
export function quantities(text) { const out = []; for (const [kind, rx, f] of KINDS) for (const m of text.matchAll(rx)) { const value = f(m); if (Number.isFinite(value)) out.push({ kind, value, at: m.index, end: m.index + m[0].length }); } return out; }
const SHARE = { half: 50, third: 33.3, quarter: 25, quarters: 75 };
/** The kind of number the claim words carry. */
export function numberIn(words) {
  const t = words.toLowerCase(), one = /\bone in (two|three|four|five|six|eight|ten|\d+)\b/.exec(t), share = /\b(half|third|quarters?)\b/.exec(t), times = /\b(?:(twice|doubl\w*)|(tripl\w*)|(\w+(?:\.\d+)?) times)\b/.exec(t), of = /\b(\d+) (?:out )?of (\d+)\b/.exec(t);
  if (one) return { kind: 'percent', value: 100 / num(one[1]) }; if (of) return { kind: 'percent', value: 100 * of[1] / of[2] };
  if (times) { const v = times[1] ? 2 : times[2] ? 3 : num(times[3]); if (Number.isFinite(v)) return { kind: 'ratio', value: v }; }
  const q = quantities(words)[0]; if (q) return q; if (share) return { kind: 'percent', value: SHARE[share[1]] };
  const any = new RegExp(`(?<![\\w.])${N}(?![\\w])`, 'i').exec(words.replace(/\b(?:an?)\b/gi, '')); return any ? { kind: 'other', value: num(any[1]) } : null;
}
/** "28% higher odds" and "OR 1.28" say the same thing. */
const ODDS = /\b(?:odds|risk|likely|likelihood|chances?)\b/i;
export const near = (x, y, tol = .05) => Math.abs(x - y) <= tol * Math.max(Math.abs(x), Math.abs(y)) + 1e-9;

// ---------- words ----------
const STOP = new Set('the a an of in on at to for and or with without by from as is are was were be been than that this these those it its their there after before during when who which had has have did does do not no only more most less least over under between into using used use same each about can could may will would people percent just whole while they them his her how what'.split(' '));
const stem = w => w.toLowerCase().replace(/(?:ations?|ing|ies|ied|ers?|ed|es|s|ly|al|ic)$/, m => m === 'ies' || m === 'ied' ? 'y' : '');
export const stems = t => [...new Set((t.match(/[A-Za-z][A-Za-z0-9]+/g) ?? []).filter(w => w.length > 2 && !STOP.has(w.toLowerCase())).map(stem))];
const share = (list, text) => list.length ? list.filter(t => text.has(t)).length / list.length : 0;

/** duration, place or occasion for a setting; otherwise the condition key. */
export function kindOf(key, words) {
  if (key !== 'setting') return key;
  const n = numberIn(words); if (n?.kind === 'duration' || /\b(?:daily|every|semester|dose|month|week|day|hour|year|night)s?\b/i.test(words) && !/\bbefore\b/i.test(words)) return 'duration'; if (n?.kind === 'dose') return 'dose';
  return 'place';
}
/** One fixed question for each kind. The ranker gets it with every sentence of the pool. */
export const QUESTION = {
  population: 'Who or what took part in the study?', method: 'What did the study do to or use with the participants?', measure: 'What was measured or recorded?',
  value: 'What was the main result in numbers?', duration: 'How long did it last?', place: 'Where and when was the study done?', dose: 'What dose was given?',
};

// ---------- features ----------
const CHEAP = ['abstract', 'methods', 'results', 'pos', 'early', 'ours', 'prior', 'long', 'short', 'words', 'claim', 'advice', 'negated', 'digits', 'samekind', 'nearvalue', 'people', 'beasts', 'system', 'join', 'counted', 'place', 'did', 'measured', 'found'];
const NEURAL = ['rankAsk', 'rankWords', 'topAsk', 'topWords', 'cheap'];
export const NAMES = { cheap: CHEAP, full: [...CHEAP, ...NEURAL] };
const bit = x => x ? 1 : 0;

/** Features that need no model. `list` holds the study's own sentences in reading order. */
export function cheapFeatures({ key, words, claim, list }) {
  const w = stems(words), rest = stems(claim).filter(t => !w.includes(t)), n = numberIn(words), kind = kindOf(key, words), seen = {};
  const total = list.length, inType = {}; for (const s of list) inType[s.type] = (inType[s.type] ?? 0) + 1;
  return list.map((s, i) => {
    const t = s.text, has = new Set(stems(t)), q = quantities(t), at = seen[s.type] = (seen[s.type] ?? 0) + 1;
    const want = key === 'value' ? (n?.kind === 'other' ? null : n?.kind) : kind === 'duration' ? 'duration' : kind === 'dose' ? 'dose' : null, odds = want === 'percent' && ODDS.test(claim), same = want ? q.filter(x => x.kind === want || odds && x.kind === 'ratio') : [];
    return [bit(s.type === 'abstract'), bit(s.type === 'methods'), bit(s.type === 'results'), i / total, bit(at <= Math.max(2, inType[s.type] * .25)), bit(OURS.test(t)), bit(s.prior), bit(t.length > 320), bit(t.length < 50),
      share(w, has), share(rest, has), bit(ADVICE.test(t)), bit(NEGATED.test(t)), bit(/\d/.test(t)), bit(same.length), bit(n && same.some(x => near(x.value, n.value) || x.kind === 'ratio' && want === 'percent' && (near(x.value, 1 + n.value / 100, .005) || near(x.value, 1 - n.value / 100, .005)))),
      bit(PEOPLE.test(t)), bit(BEASTS.test(t)), bit(SYSTEM.test(t)), bit(JOIN.test(t)), bit(/\bn ?= ?\d|\b\d+ (?:\w+ ){0,3}(?:participants|students|patients|children|adults|mice|rats|men|women|people|subjects|questions)\b/i.test(t)), bit(PLACE.test(t)), bit(DID.test(t)), bit(MEASURED.test(t)), bit(FOUND.test(t))];
  });
}
/** Adds the ranker numbers. `rankAsk` and `rankWords` are the raw logits for the fixed question and for the claim. */
export function fullFeatures(rows, list, cheapScores) {
  const topA = Math.max(...list.map(s => s.rankAsk)), topW = Math.max(...list.map(s => s.rankWords)), topC = Math.max(...cheapScores);
  return rows.map((f, i) => { const s = list[i]; return [...f, s.rankAsk / 5, s.rankWords / 5, (s.rankAsk - topA) / 5, (s.rankWords - topW) / 5, cheapScores[i] - topC]; });
}
/** Shared weights plus a correction for each kind of condition. */
export const linear = (model, kind, f) => { const own = model.kinds[kind] ?? []; let v = 0; for (let j = 0; j < f.length; j++) v += f[j] * (model.all[j] + (own[j] ?? 0)); return v; };

/** The best `size` own sentences by cheap features. Only these go to the neural models. */
export function shortlist({ key, words, claim, list }, weights, size = weights.pool) {
  const kind = kindOf(key, words), rows = cheapFeatures({ key, words, claim, list });
  return rows.map((f, i) => ({ s: list[i], f, cheap: linear(weights.cheap, kind, f) })).sort((a, b) => b.cheap - a.cheap).slice(0, size);
}

// ---------- entry points ----------
/**
 * Picks the closest own sentence from a pool made by shortlist(). Each pool sentence also carries rankAsk and rankWords.
 * `score` is the share of the softmax over the pool, 0 to 1. It is not a calibrated probability.
 * @returns {{ sentenceId: string, quote: string, status: 'not-stated', score: number } | null}
 */
export function closest({ key, words, pool }, weights) {
  if (!pool.length) return null;
  const kind = kindOf(key, words), rows = fullFeatures(pool.map(x => x.f), pool.map(x => x.s), pool.map(x => x.cheap)), raw = rows.map(f => linear(weights.full, kind, f)), top = Math.max(...raw), s = pool[raw.indexOf(top)].s;
  return { sentenceId: s.id, quote: s.text, status: 'not-stated', score: 1 / raw.reduce((a, x) => a + Math.exp(x - top), 0) };
}
/** Everything in one call for check.mjs: cheap sort, ranker, pick. `own` is ownText(sections).own, `rank` is models.rank. */
export async function findClosest({ key, words, claim, own }, rank, weights) {
  const pool = shortlist({ key, words, claim, list: own }, weights); if (!pool.length || !rank) return null;
  const ask = QUESTION[kindOf(key, words)], n = pool.length, scores = await rank([...pool.map(x => [ask, x.s.text]), ...pool.map(x => [`${words}. ${claim}`, x.s.text])]);
  return closest({ key, words, pool: pool.map((x, i) => ({ ...x, s: { ...x.s, rankAsk: scores[i], rankWords: scores[n + i] } })) }, weights);
}

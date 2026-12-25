// Rules for claims outside medicine and psychology: years, counts, units, materials, models and school subjects.
// "Different" needs two things: the claim's word is missing from the study's own text, and the study names another item of the same kind.
import { terms } from './conditions/text.mjs';
import * as L from './conditions/lexicon.mjs';
import { parseNum, plainNumbers } from './conditions/numbers.mjs';

const word = (source, flags = 'i') => new RegExp(`(?<![\\w-])(?:${source})(?![\\w])`, flags);
const at = (claim, m) => ({ start: m.index, end: m.index + m[0].length, text: claim.slice(m.index, m.index + m[0].length) });

const THINGS = 'accessions?|cultivars?|genotypes?|varieties|landraces|plots|specimens|households|schools|farms|firms|companies|colonies|seedlings|images|species|countries|cities|villages|strains|isolates|models|languages';

/** Lists of things that exclude each other. `row` is the condition they belong to. */
export const KINDS = [
  { row: 'population', kinds: { steel: '(?:\\w+ )?(?:stainless |carbon )steels?|steels?', titanium: 'titanium(?! (?:di)?oxide| nitride| carbide)', aluminium: 'alumini?um(?! (?:hydr)?oxide| chloride| nitrate| sul)', concrete: 'concretes?', wood: 'wood|timber|bamboo', asphalt: 'asphalt|bitumen' } },
  { row: 'method', kinds: { polyethylene: 'polyethylene(?! (?:glycol|terephthalate))', polypropylene: 'polypropylene', polystyrene: 'polystyrene', polyurethane: 'polyurethane', 'polyvinyl chloride': 'polyvinyl chloride|PVC', 'polyethylene terephthalate': 'polyethylene terephthalate', polycarbonate: 'polycarbonate', 'polylactic acid': 'poly-?\\(?lactic acid\\)?|polylactide' } },
  { row: 'method', kinds: { 'random forests': 'random forests?', 'support vector machines': 'support[- ]vector (?:machines?|classifiers?|regression)|SVMs?', 'convolutional neural networks': 'convolutional (?:neural )?net(?:work)?s?|CNNs?', 'recurrent neural networks': 'recurrent (?:neural )?net(?:work)?s?|LSTMs?|long short-term memory', 'gradient boosting': 'gradient[- ]boost\\w*|XGBoost|LightGBM|CatBoost', 'logistic regression': 'logistic regressions?', 'decision trees': 'decision trees?', 'nearest neighbours': 'k-?nearest[- ]neighbou?rs?|k-?NN', 'naive Bayes': 'na[iï]ve Bayes', 'k-means': 'k-?means' } },
  { row: 'method', kinds: { 'fly ash': 'fly ash(?:es)?', 'rice husk ash': 'rice[- ]husk ash(?:es)?|RHA', 'bagasse ash': '(?:sugar ?cane )?bagasse ash(?:es)?', 'wood ash': 'wood ash(?:es)?', 'volcanic ash': 'volcanic ash(?:es)?', 'blast furnace slag': '(?:blast[- ]furnace )?slag|GGBF?S', 'silica fume': 'silica fume', metakaolin: 'metakaolin' } },
  { row: 'population', exact: true, kinds: { lead: 'Pb(?:2\\+)?|(?<!(?:can|may|could|will|to|not|might|would|that|which|they|should) )[Ll]ead(?= (?:ions?|from|contamination|exposure|levels?|poisoning|pollution|removal|uptake|concentrations?))', copper: '[Cc]opper|Cu(?:2\\+)?', cadmium: '[Cc]admium|Cd(?:2\\+)?', mercury: '[Mm]ercury|Hg(?:2\\+)?', arsenic: '[Aa]rsenic|As\\((?:III|V)\\)', chromium: '[Cc]hromium|Cr\\((?:III|VI)\\)', nickel: '[Nn]ickel|Ni(?:2\\+)?' } },
  { row: 'measure', kinds: { 'compressive strength': 'compressive strengths?', 'tensile strength': 'tensile strengths?', 'flexural strength': 'flexural strengths?|bending strengths?', 'shear strength': 'shear strengths?', 'bond strength': 'bond strengths?' } },
  { row: 'setting', near: '(?: \\w+)? (?:courses?|class(?:es)?|lessons?|lectures?|exams?|curriculum)', kinds: { mathematics: 'math(?:s|ematics)?|algebra|calculus', physics: 'physics', chemistry: 'chemistry', biology: 'biology', history: 'history', geography: 'geography', statistics: 'statistics', anatomy: 'anatomy', physiology: 'physiology', haematology: 'ha?ematology', pharmacology: 'pharmacology', programming: 'programming|computer science|coding', economics: 'economics' } },
];
export function kind(claim, row, own, all) {
  for (const list of KINDS) {
    if (list.row !== row) continue;
    const flags = list.exact ? '' : 'i', kinds = Object.entries(list.kinds).map(([k, s]) => ({ k, rx: word(s, flags), m: word(list.near ? `(?:${s})${list.near}` : s, flags).exec(claim) })), mine = kinds.filter(x => x.m); if (mine.length !== 1) continue;
    const [{ k, rx, m }] = mine, hit = own.filter(s => rx.test(s.text)), claimed = { claim: at(claim, m), sure: true };
    const other = kinds.filter(o => o.k !== k).map(o => ({ ...o, s: own.filter(s => o.rx.test(s.text)) })).sort((x, y) => y.s.length - x.s.length)[0];
    // A paper on timber may mention steel in passing. Without the abstract, a mention confirms nothing while the abstract names another kind.
    if (hit.some(s => s.type === 'abstract') || (hit.length >= 2 && !other.s.some(s => s.type === 'abstract'))) return { ...claimed, status: 'same', lines: hit, rx };
    if (!hit.length && all.filter(s => rx.test(s.text)).length <= 2 && other.s.length >= 3 && (!list.near || other.s.some(s => word(`(?:${list.kinds[other.k]})${list.near}`).test(s.text))) && other.s.some(s => s.type === 'abstract')) return { ...claimed, status: 'different', lines: other.s, label: other.k, rx: other.rx };
    return { ...claimed, status: 'not-stated', lines: hit };
  }
  return null;
}

// ---------- years ----------
const MONTH = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)', YEAR = '(?:19[4-9]\\d|20[0-4]\\d)';
const WHEN = new RegExp(`(?<![\\w-])(?:(${MONTH})\\.? )?(${YEAR})(?:(?: ?[-–] ?| to | and | through )(?:${MONTH} )?(${YEAR}))?(?![\\w%])`), RANGE = new RegExp(`(${YEAR})(?: ?[-–] ?| to | and | through | until )(?:the )?(?:${MONTH} )?(${YEAR})`, 'g');
/** A year inside a citation says when another paper came out, not when this study was done. */
const uncite = t => t.replace(/\([^()]*\b(?:19|20)\d\d[a-z]?\b[^()]*\)/g, m => (/\p{Lu}\p{L}+[^()]*,? (?:19|20)\d\d|^\((?:19|20)\d\d[a-z]?\)$/u.test(m) && !new RegExp(MONTH).test(m) ? ' '.repeat(m.length) : m));
/** "2005 to 2022" says more than its last year. */
const period = (lines, year) => { for (const s of lines) for (const r of uncite(s.text).matchAll(RANGE)) if (+r[1] < +r[2] && (r[1] === year || r[2] === year)) return `${r[1]} to ${r[2]}`; return year; };
export function when(claim, own, all) {
  const m = WHEN.exec(claim); if (!m) return null; const next = claim.slice(m.index + m[0].length);
  // "A 2019 study" gives the date of the paper, and "2000 students" is a count.
  if (/^\s*(?:study|paper|article|review|report|survey|trial)\b/i.test(next) || (!m[1] && !m[3] && (new RegExp(`^\\s+(?:[a-z-]+\\s+){0,2}?(?:${L.HUMAN}|${THINGS}|mice|rats|animals|samples|cases|steps|calories|words|hours|days|genes|proteins|questions|trials|studies|records|units|times|[kKm]?g|mg|IU|kcal|m|ppm|Hz)(?![\\w-])`, 'i').test(next) || !/\b(?:in|from|since|during|between|by|until|before|after|early|late|mid|of|spring|summer|autumn|fall|winter|season|year|the)[ -]$/i.test(claim.slice(0, m.index))))) return null;
  const [, month, ...rest] = m, years = rest.filter(Boolean), has = (s, y) => new RegExp(`(?<!\\d)${y}(?!\\d)`).test(uncite(s.text)), span = at(claim, m), short = month?.slice(0, 3);
  const both = y => s => has(s, y) && (!short || new RegExp(`\\b${short}\\w*\\.? (?:\\d{1,2},? )?${y}`, 'i').test(s.text));
  const lines = own.filter(s => years.every(y => both(y)(s))); if (lines.length) return { claim: span, status: 'same', lines, year: true };
  const covered = own.some(s => [...uncite(s.text).matchAll(RANGE)].some(r => years.some(y => +y >= +r[1] && +y <= +r[2])));
  const tally = new Map(), cue = new RegExp(short ? `\\b${short}\\w*\\.? (?:\\d{1,2},? )?(${YEAR})` : `\\b(?:in|during|from|between|since|to|through|and|until|season|year|${MONTH}|[-–]) ?(${YEAR})`, 'gi');
  for (const s of own) if (s.type === 'abstract' || s.type === 'methods' || s.type === 'results') for (const y of new Set([...uncite(s.text).matchAll(cue)].map(x => x[1]))) tally.set(y, [...(tally.get(y) ?? []), s]);
  const top = [...tally].sort((a, b) => b[1].length - a[1].length)[0], unnamed = !all.some(s => years.some(y => both(y)(s)));
  // One year, shortly after the study's own years, may be the date of the paper.
  const latest = Math.max(0, ...[...tally.keys()].map(Number)), dated = !short && years.length === 1 && +years[0] > latest && +years[0] <= latest + 4;
  if (unnamed && !dated && top && (top[1].length >= 3 || top[1].some(s => s.type === 'abstract')) && (short ? top[1].length >= 3 : !covered)) return { claim: span, status: 'different', lines: top[1], label: short ? `${m[1]} ${top[0]}` : period(top[1], top[0]), rx: new RegExp(top[0]), year: true };
  return { claim: span, status: 'not-stated', lines: [], year: true };
}

// ---------- pH ----------
/** Different only when the claim's pH lies outside every pH the study gives. */
export function acidity(claim, own) {
  const RX = /\bpH(?: (?:values?|levels?|range|of|was|is|from|at|between|=|≈|~))*\s?[=(:]?\s?(\d{1,2}(?:\.\d+)?)((?:\s?(?:[-–,]|to|and|or)\s?(?:pH )?\d{1,2}(?:\.\d+)?(?!\d| ?(?:°|%|[a-zA-Zµμ]+\b)))*)/g, m = [...claim.matchAll(RX)][0]; if (!m || +m[1] > 14) return null;
  const v = +m[1], found = own.flatMap(s => [...s.text.matchAll(RX)].flatMap(x => [x[1], ...(x[2].match(/\d+(?:\.\d+)?/g) ?? [])].map(n => ({ s, n: +n })).filter(x => x.n <= 14))), claimed = { claim: { start: m.index, end: m.index + m[0].trimEnd().length, text: m[0].trimEnd() } };
  const hit = found.filter(x => Math.abs(x.n - v) < 0.051); if (hit.length) return { ...claimed, status: 'same', lines: hit.map(x => x.s) };
  const lo = Math.min(...found.map(x => x.n)), hi = Math.max(...found.map(x => x.n));
  if (found.length >= 2 && (v < lo - 0.5 || v > hi + 0.5)) return { ...claimed, status: 'different', lines: found.map(x => x.s), label: lo === hi ? `pH ${lo}` : `pH ${lo} to ${hi}` };
  return { ...claimed, status: 'not-stated', lines: [] };
}

// ---------- how many things ----------
const WORDY = 'five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety', N = `\\d[\\d,]*|${WORDY}`, ROUGH = /\b(?:about|around|almost|nearly|roughly|approximately|over|under|than|up to|some|least|most)\s*$/i;
/** Every total that some of the groups add up to. "90 plots" is right when the paper has 40 and 50. */
const sums = sizes => sizes.slice(0, 10).reduce((all, v) => new Set([...all, ...[...all].map(x => x + v)]), new Set([0]));
/** The number stands in the paper without another thing right after it, so it could be the claim's number. */
const free = (n, all) => all.some(s => plainNumbers(s.text).some(p => p.value === n && s.text[p.a - 1] !== '[' && !/^(?: [\w-]+){0,2} [a-z-]{3,}s\b/.test(s.text.slice(p.b))));
export function count(claim, own, all) {
  const m = new RegExp(`(?<![\\w.,-])(${N}) ((?:[\\w-]+ ){0,3}?(${THINGS}))(?![\\w-])`, 'i').exec(claim); if (!m) return null;
  const n = parseNum(m[1]), noun = m[3].toLowerCase().replace(/(?:ies|s)$/, ''), claimed = { claim: at(claim, m), count: true }; if (n < 5) return null;
  // "Large language models (LLMs)": the short form counts as the same thing.
  const short = all.map(s => new RegExp(`${m[2].replace(/s$/i, '')}s? ?\\(([A-Z][A-Za-z]{1,6}?)s?\\)`, 'i').exec(s.text)?.[1]).find(Boolean);
  const rx = new RegExp(`(?<![\\w.,–-])(${N})(?! ?%) (?:[\\w-]+ ){0,3}?(?:${noun}${short ? `|${short}` : ''})`, 'gi'), found = own.flatMap(s => [...s.text.matchAll(rx)].map(x => ({ s, n: parseNum(x[1]), shown: x[1] }))).filter(x => x.n >= 5 && !(x.n > 1900 && x.n < 2050));
  const hit = found.filter(x => x.n === n); if (hit.length) return { ...claimed, status: 'same', lines: hit.map(x => x.s), label: hit[0].shown };
  const sizes = [...new Set(found.map(x => x.n))], top = sizes.map(v => ({ shown: found.find(x => x.n === v).shown, s: found.filter(x => x.n === v).map(x => x.s) })).sort((a, b) => b.s.length - a.s.length)[0];
  if (top && !ROUGH.test(claim.slice(0, m.index)) && !sums(sizes).has(n) && !free(n, all) && (top.s.length >= 3 || top.s.some(s => s.type === 'abstract'))) return { ...claimed, status: 'different', lines: top.s, label: top.shown };
  return { ...claimed, status: 'not-stated', lines: [] };
}
/** People: only when the abstract says "a study of 100 students" and the claim's number is nowhere in the paper. */
export function crowd(claim, own, all) {
  const m = new RegExp(`(?<![\\w.,-])(\\d[\\d,]*) (?:[\\w-]+ ){0,3}?(?:${L.HUMAN})(?![\\w-])`, 'i').exec(claim); if (!m || ROUGH.test(claim.slice(0, m.index))) return null;
  const n = parseNum(m[1]), rx = new RegExp(`\\b(?:study|sample|total|cohort|panel|survey|group) of (\\d[\\d,]*) (?:[\\w-]+ ){0,3}?(?:${L.HUMAN})(?![\\w-])`, 'gi'); if (n < 5 || all.some(s => plainNumbers(s.text).some(p => p.value === n))) return null;
  const found = own.filter(s => s.type === 'abstract').flatMap(s => [...s.text.matchAll(rx)].map(x => ({ s, shown: x[1], n: parseNum(x[1]) }))), sizes = [...new Set(found.map(x => x.n))];
  return sizes.length === 1 ? { claim: at(claim, m), status: 'different', lines: found.map(x => x.s), label: found[0].shown, count: true } : null;
}

// ---------- a result with a unit, such as 434.89 mg/g. Same or not confirmed, never different: a paper gives many numbers ----------
const UNIT = '(?:[kMGmµμn]?(?:Pa|W|V|A|J|Hz|F|eV|Wh|N|m|g|L|l|mol|M)|t|kg|dB|K|°C|ha|h|s|min|ppm|dS)(?:(?: ?[/·] ?|⁻| per )[\\w²³⁻¹°]+)*';
export function figure(claim, sentences) {
  const m = new RegExp(`(?<![\\w.])(\\d+(?:,\\d{3})*(?:\\.\\d+)?) ?(${UNIT})(?![\\w])`).exec(claim); if (!m || /^(?:min|h|s)$/.test(m[2]) || /\d[A-Z]$/.test(m[0])) return null; // "316L" is a name, not litres
  const n = +m[1].replace(/,/g, ''), unit = m[2].split(/ ?[/·⁻]| per /)[0], mine = terms(claim), rx = new RegExp(`(?<![\\w])${unit}(?![a-zA-Z])`);
  const digits = `${n}`.replace(/\B(?=(?:\d{3})+$)/g, ',?').replace('.', '\\.'), pair = new RegExp(`(?<![\\w.,])${digits}(?:\\.0+)?(?![\\d]|,\\d{3})(?:[\\s\\d.,;±()–−+-]|and|to|or)*(?:${unit})(?![a-zA-Z])`);
  const lines = sentences.filter(s => pair.test(s.text) && plainNumbers(s.text).some(p => p.value === n) && rx.test(s.text.replace(/\d(?=[a-zµμ°])/gi, '$& ')) && terms(s.text).some(t => mine.includes(t)));
  return { claim: at(claim, m), status: lines.length ? 'same' : 'not-stated', lines };
}

// ---------- measures outside medicine. They confirm a match and never create a difference ----------
const MEASURED = '(?:permanent |plastic )?deformation|rutting|ductility|toughness|thermal stability|removal (?:rates?|efficienc(?:y|ies))|food (?:in)?security|hand[- ](?:washing|cleaning|hygiene)|state of (?:charge|health)|voltage|battery (?:capacity|life)|(?:coral )?bleaching|(?:maximum )?adsorption capacit(?:y|ies)|(?:power conversion |energy |water use |nitrogen use )?efficienc(?:y|ies)|(?:thermal |electrical |hydraulic |stomatal )?conductivity|(?:grain |crop |fruit )?yields?|(?:above-?ground )?biomass|plant height|(?:shoot |root )?(?:fresh|dry) weight|root length|germination(?: rate)?|chlorophyll(?: content)?|photosynthe\\w+(?: rate)?|productivity|wages|incomes?|employment|unemployment|poverty|prices?|emissions?|foraging(?: trips?)?|flight speed|species richness|biodiversity|abundance|porosity|viscosity|hardness|stiffness|elastic modulus|corrosion(?: rate)?|water absorption|workability|marker[- ]trait associations?|disease severity|blast severity|heritability|(?:average )?grades?';
const MEASURED_IN = new RegExp(`(?<![\\w-])(?:${MEASURED})(?![\\w])`, 'i');
export function measured(claim, own) {
  const m = MEASURED_IN.exec(claim); if (!m) return null; const key = terms(m[0]); if (!key.length) return null;
  // A paper often defines a short form once, "power conversion efficiency (PCE)", and uses only that.
  const short = own.map(s => new RegExp(`${m[0].replace(/\s+/g, '\\s+')}s? ?\\(([A-Z][A-Za-z]{1,6})\\)`, 'i').exec(s.text)?.[1]).find(Boolean), lines = own.filter(s => { const t = terms(s.text); return key.every(k => t.includes(k)) || (short && word(`${short}s?`, '').test(s.text)); });
  return { claim: at(claim, m), status: lines.length >= 2 ? 'same' : 'not-stated', lines };
}

// ---------- places ----------
const HERE = /\b(?:we|our|this study|present study|the (?:company|firm|site|field)s?|(?:was|were) (?:conducted|recruited|collected|sampled|grown|carried out|located))\b/i;
/** "English-to-German" and "English into French" name two languages, not the place of a study. */
const unpaired = text => text.replace(/\b\p{Lu}\p{Ll}+(?:[-\u2013](?:to[-\u2013])?|\s(?:in)?to\s)\p{Lu}\p{Ll}+\b/gu, m => ' '.repeat(m.length));
/** The claim's country is nowhere in the paper, and the study places itself in another one. */
export function country(claim, all) {
  const list = Object.entries(L.COUNTRIES).map(([k, r]) => ({ k, rx: new RegExp(`(?<![\\w-])(?<!(?:learn|learning|speak|speaking|teach|teaching|study|studying|foreign) )(?:${r})(?![\\w])${L.NOT_PLACE}`) })), mine = list.find(c => c.rx.test(unpaired(claim))); if (!mine || all.some(s => mine.rx.test(s.text) || mine.rx.test(s.text.replace(/[-\u2013]/g, ' ')))) return null;
  const top = list.map(c => ({ ...c, s: all.filter(s => HERE.test(s.text) && c.rx.test(unpaired(s.text)) && !/\((?:[^()]*\b(?:Inc|Ltd|Co|Corp|GmbH)\b[^()]*)\)/.test(s.text)) })).sort((a, b) => b.s.length - a.s.length);
  return top[0].s.length >= 2 && top[1].s.length * 2 <= top[0].s.length ? { claim: at(claim, mine.rx.exec(unpaired(claim))), status: 'different', lines: top[0].s, label: top[0].k, rx: top[0].rx } : null;
}

// ---------- a claim word the paper never uses ----------
/** True when a phrase holds a word that is nowhere in the paper. Such a phrase is not confirmed by its other words. */
export function unseen(text, all) {
  const have = new Set(all.flatMap(s => terms(s.text))), list = [...have];
  if (plainNumbers(text).some(p => /\d/.test(p.shown) && !all.some(s => plainNumbers(s.text).some(q => q.value === p.value)))) return true;
  return terms(text).some(t => t.length > 3 && !have.has(t) && !list.some(h => h.startsWith(t.slice(0, 5)) || (h.length > 4 && t.startsWith(h))));
}
/** Cuts a dose, place or year out of a phrase, so each condition keeps its own words. */
export function trim(span, inner) {
  if (!span || !inner || inner.start < span.start || inner.end > span.end) return span;
  const head = span.text.slice(0, inner.start - span.start).replace(/\s+(?:of|at|in|to|up|with|under|for|from|by|the|a|an|about|around|over|until|between|during|and|than)(?=\s|$)(?:\s+(?:of|at|in|to|up|the|a|an|about))*\s*$/i, '').trimEnd(); let tail = span.text.slice(inner.end - span.start), lead = 0;
  tail = tail.replace(/^(?:-(?:long|old)\b)?[\s,;:]+/, ''); lead = span.end - inner.end - tail.length;
  if (terms(head).length >= terms(tail).length && terms(head).length) return { start: span.start, end: span.start + head.length, text: head };
  return terms(tail).length ? { start: inner.end + lead, end: span.end, text: tail } : span;
}

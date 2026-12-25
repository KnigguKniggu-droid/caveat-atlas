// Reads everyday claims: who took part, what was done and what was measured.
// Rules decide. A model only chooses which exact words to show.
import { terms } from './conditions/text.mjs';
import * as L from './conditions/lexicon.mjs';
import { parseNum } from './conditions/numbers.mjs';
import { AGENTS, EXPOSURES, IN_PAPER, OUTCOMES } from './words.mjs';

export const word = (source, flags = 'i') => new RegExp(`(?<![\\w-])(?:${source})(?![\\w])`, flags);
const escapeText = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const compile = map => Object.entries(map).map(([key, source]) => ({ key, rx: word(source) }));
const outcomes = compile(OUTCOMES).map(o => ({ ...o, say: o.rx, rx: IN_PAPER[o.key] ? word(IN_PAPER[o.key]) : o.rx })), exposures = compile(EXPOSURES), agents = compile(AGENTS);
const span = (claim, m, from = 0) => ({ start: from + m.index, end: from + m.index + m[0].length, text: m[0] });

// ---------- people ----------
const AGE = {
  child: '(?:school-?age(?:d)? |young |primary[- ]school |elementary[- ]school |preschool )?(?:children|kids|child)|toddlers?|infants?|bab(?:y|ies)|newborns?|preschoolers?|kindergart\\w+|(?:primary|elementary|grade)[- ]school(?:ers| (?:students|pupils))?|(?:first|second|third|fourth|fifth|sixth|1st|2nd|3rd|4th|5th|6th)[- ]grad(?:ers?|e(?: students)?)|schoolchildren|pupils',
  teen: 'teen(?:s|agers?|aged?)|adolescents?|high[- ]school(?:ers?| students)?|youths?|secondary[- ]school(?: students)?',
  adult: '(?:healthy |young |middle-aged )?adults?|(?:university|college|undergraduate|graduate|medical|nursing) (?:students?|women|men)|undergraduates?|(?<!wo)men|women|nurses?|physicians?|doctors?|employees|(?:office |shift )?workers?|parents?|mothers?|fathers?|pregnant women|teachers?|drivers?',
  older: '(?:older|elderly) (?:adults?|people|women|men|persons?|patients)|elderly|seniors?|retirees|the over-?\\d0s',
};
const SEX = { female: '(?:pregnant |postmenopausal |young |older |healthy )?women|females?|girls?|mothers?|pregnant', male: '(?:trained |young |older |healthy )?(?<!wo)men|(?<!fe)males?|boys?|fathers?' };
const age = compile(AGE), sex = compile(SEX);
const PART = /\b(?:participants?|subjects|volunteers?|students?|pupils|patients?|children|adolescents?|teenagers?|adults?|men|women|males?|females?|girls|boys|respondents?|graders?|athletes|players|people|individuals|undergraduates|users)\b/i;
const JOIN = /\b(?:recruit\w*|took part|participat\w+|enrol\w+|included|randomi[sz]ed|randomly|assigned|completed|consist\w*|compris\w*|sample|aged?|years|n ?= ?\d|eligible|volunteered|recorded in|performed in|tested|invited|respond\w*|survey\w*)\b/i;

const band = n => n < 13 ? 'child' : n < 18 ? 'teen' : n < 65 ? 'adult' : 'older';
function ages(text) {
  const out = [];
  for (const m of text.matchAll(/\b(?:aged?|ages|age of|age(?:s)? (?:was|were|range\w*)|mean age|average age|M ?age|years? of age)\D{0,24}?(\d{1,2}(?:\.\d+)?)(?:\s*(?:±|\(|\[)[^)\]]{0,14}[)\]]?)?(?:\s*(?:-|–|to|and)\s*(\d{1,2}(?:\.\d+)?))?/gi)) out.push(+m[1], ...(m[2] ? [+m[2]] : []));
  for (const m of text.matchAll(/\b(\d{1,2}(?:\.\d+)?)(?:\s*(?:±|\()\s*[\d.]+\)?)?(?:\s*(?:-|–|to|and)\s*(\d{1,2}(?:\.\d+)?))?[\s-]*(?:years?|yrs?)[\s-]*(?:old|of age)/gi)) out.push(+m[1], ...(m[2] ? [+m[2]] : []));
  return out.filter(n => n > 0 && n < 100);
}
const kinds = (list, text) => list.filter(x => x.rx.test(text)).map(x => x.key);

/** The people the study itself describes, with the sentences that say so. */
function participants(own) {
  const lines = own.filter(s => s.type !== 'conclusion' && PART.test(s.text) && JOIN.test(s.text) && !/\b(?:should|must|urge|recommend\w*|future (?:studies|research)|exclu\w+ criteri\w+)\b/i.test(s.text));
  const seen = { age: new Map(), sex: new Map() };
  const add = (map, key, s) => map.set(key, [...(map.get(key) ?? []), s]);
  for (const s of lines) {
    const numbers = ages(s.text);
    for (const k of new Set([...kinds(age, s.text), ...numbers.map(band)])) add(seen.age, k, s);
    for (const k of kinds(sex, s.text)) add(seen.sex, k, s);
  }
  return { lines, ...seen };
}
const FIT = { child: ['child'], teen: ['teen'], adult: ['adult', 'older'], older: ['older'] };
const APART = { child: ['adult', 'older'], teen: ['older'], adult: ['child', 'teen'], older: ['child', 'teen'] };
const NAMES = { child: 'children', teen: 'teenagers', adult: 'adults', older: 'older adults', female: 'women or girls', male: 'men or boys' };

/** Compares one describing word at a time. One clear mismatch is enough. */
export function people(claim, own) {
  const found = [], group = participants(own);
  const check = (list, map, fit, apart) => {
    for (const { key, rx } of list) {
      const m = rx.exec(claim); if (!m) continue;
      if (key === 'adult' && /\b(?:parents?|mothers?|fathers?|teachers?|doctors?|physicians?|nurses?|drivers?|workers?|employees)\b/i.test(m[0])) continue;
      const hit = fit(key).flatMap(k => map.get(k) ?? []);
      const out = apart(key).flatMap(k => (map.get(k) ?? []).map(s => ({ s, k })));
      const row = { claim: span(claim, m), key };
      if (hit.length) found.push({ ...row, status: 'same', lines: hit });
      else if (out.length) found.push({ ...row, status: 'different', lines: out.map(x => x.s), label: NAMES[out[0].k], kinds: out.map(x => x.k) });
      else found.push({ ...row, status: 'not-stated', lines: group.lines.slice(0, 4) });
    }
  };
  const aged = /\b(?:aged? (\d{1,2})|([\w-]+?)-year-olds?)\b/i.exec(claim), years = aged ? parseNum(aged[1] ?? aged[2]) : 0;
  if (years > 0 && !age.some(a => a.rx.test(claim))) check([{ key: band(years), rx: new RegExp(escapeText(aged[0]), 'i') }], group.age, k => FIT[k], k => APART[k]);
  check(age, group.age, k => FIT[k], k => APART[k]);
  check(sex, group.sex, k => [k], k => [k === 'female' ? 'male' : 'female']);
  return { found, lines: group.lines };
}

export function agent(claim, own, all) {
  const named = agents.filter(a => a.rx.test(claim)); if (!named.length) return null;
  const pick = named.find(a => a.key !== 'AI') ?? named[0], m = pick.rx.exec(claim), lines = own.filter(s => pick.rx.test(s.text));
  if (lines.length) return { claim: span(claim, m), status: 'same', lines, rx: pick.rx };
  const other = agents.filter(a => a.key !== 'AI' && a.key !== pick.key).map(a => ({ a, s: own.filter(s => a.rx.test(s.text)) })).sort((x, y) => y.s.length - x.s.length)[0];
  if (pick.key !== 'AI' && other?.s.length >= 3 && !all.some(s => pick.rx.test(s.text))) return { claim: span(claim, m), status: 'different', lines: other.s, label: other.a.key, rx: other.a.rx };
  return { claim: span(claim, m), status: 'not-stated', lines: [] };
}

// ---------- what was done, what was measured ----------
const VERB = word("(?:(?:can|could|may|might|will|would|does|do|did|has|have|is|are|was|were)(?: not|n't)? )?(?:(?:significantly|really|actually|directly|always|never|also|greatly) )?(?:improv(?:es?|ed)|boost(?:s|ed)?|help(?:s|ed)?|increas(?:es?|ed)|rais(?:es?|ed)|reduc(?:es?|ed)|lower(?:s|ed)?|decreas(?:es?|ed)|cuts?|caus(?:es?|ed)|leads? to|led to|mak(?:es?)|made|prevent(?:s|ed)?|protect(?:s|ed)?|kill(?:s|ed)?|harm(?:s|ed)?|hurts?|damag(?:es?|ed)|affect(?:s|ed)?|impair(?:s|ed)?|slow(?:s|ed)?|speed(?:s|ed)? up|strengthen(?:s|ed)?|enhanc(?:es?|ed)|linked (?:to|with)|associated with|tied to|predict(?:s|ed)?|trigger(?:s|ed)?|treat(?:s|ed)?|cur(?:es?|ed)|beats?|outperform(?:s|ed)?|pass(?:es|ed)?|shrinks?|shrank|burn(?:s|ed)?|los(?:es?|t)|gain(?:s|ed)?|gets?|got|feels?|felt|sleeps?|slept|scor(?:es?|ed)|perform(?:s|ed)?|remember(?:s|ed)?|learn(?:s|ed)?|liv(?:es?|ed)|works?|worked|giv(?:es?)|gave|relie(?:ves?|ved)|eas(?:es?|ed)|ha(?:s|ve|d)|doubl(?:es?|ed)|tripl(?:es?|ed)|halv(?:es?|ed)|explain(?:s|ed)?|build(?:s)?|built|grew|grows?|answer(?:s|ed)?|need(?:s|ed)?|refus(?:es?|ed)|wip(?:es?|ed) out|(?:is|are|was|were) (?:\\w+ times |twice |half )?(?:as |more |less )likely(?: to)?|shows?(?: that)?|found(?: that)?)");
const OPEN = /^(?:(?:just|only|simply|even|new study:|study:|scientists say|studies show(?: that)?|research shows(?: that)?|in fact,?)\s+|(?:for|in|among|with) [^,]{3,50},\s*)+/i;

export function parse(claim) {
  // "A review found that ..." reports the claim; the claim itself starts after it.
  const intro = /^.{0,60}?\b(?:found|shows?|showed|says?|suggests?|reveals?)(?: that)? /i.exec(claim), rest = intro ? claim.slice(intro[0].length) : '';
  const from = (intro && VERB.exec(rest)?.index > 2 ? intro[0].length : 0) || (OPEN.exec(claim)?.[0].length ?? 0); let verb = null;
  // Skip a verb inside "teenagers who sleep less": the main verb comes later.
  for (const v of claim.slice(from).matchAll(new RegExp(VERB.source, 'gi'))) {
    const start = from + v.index; if (v.index < 3 || /\b(?:who|that|which|to|of|by|for|without)\s+$/i.test(claim.slice(from, start))) continue;
    verb = { start, end: start + v[0].length }; break;
  }
  const before = verb ? claim.slice(from, verb.start) : '', after = verb ? claim.slice(verb.end) : claim;
  const outs = outcomes.flatMap(o => { const m = o.say.exec(after) ?? null; return m ? [{ ...o, claim: span(claim, m, verb ? verb.end : 0) }] : []; }).sort((a, b) => a.claim.start - b.claim.start || b.claim.text.length - a.claim.text.length);
  // Some claims carry the outcome in the verb: "sleep worse", "remember more", "kills cells", "passed the exam".
  if (verb) for (const o of outcomes) { const m = o.say.exec(claim.slice(verb.start)); if (m && m.index < 3 && !['learning'].includes(o.key)) outs.unshift({ ...o, claim: span(claim, m, verb.start) }); }
  const left = exposures.flatMap(x => { const m = x.rx.exec(before || claim); return m ? [{ ...x, claim: span(claim, m, before ? from : 0) }] : []; }).sort((a, b) => a.claim.start - b.claim.start || b.claim.text.length - a.claim.text.length);
  const right = left.length ? left : exposures.flatMap(x => { const m = x.rx.exec(after); return m && !outs.some(o => o.claim.start < (verb?.end ?? 0) + m.index + m[0].length && o.claim.end > (verb?.end ?? 0) + m.index) ? [{ ...x, claim: span(claim, m, verb?.end ?? 0) }] : []; });
  const clean = o => o.filter((x, i) => !o.some((y, j) => j < i && y.claim.start < x.claim.end && y.claim.end > x.claim.start));
  const did = clean(right); return { verb, before: { text: before, start: from }, outcomes: clean(outs).filter(o => !did.some(x => x.claim.start < o.claim.end && x.claim.end > o.claim.start)), exposures: did };
}

const about = (list, own) => list.map(o => ({ o, s: own.filter(s => o.rx.test(s.text)) })).filter(x => x.s.length).sort((a, b) => b.s.length - a.s.length);
const TESTED = /\b(?:measur\w+|assess\w+|test(?:s|ed)?|record\w*|evaluat\w+|scor\w+|outcome|questionnaire|scale|task|found|showed?|significant\w*|increas\w+|decreas\w+|reduc\w+|improv\w+|higher|lower|difference|effect|compared|p ?[<=])\b/i;

export function outcome(parsed, own, all) {
  const first = parsed.outcomes[0]; if (!first) return null;
  const lines = own.filter(s => first.rx.test(s.text) && TESTED.test(s.text) && s.type !== 'conclusion');
  if (lines.some(s => s.type === 'abstract') || lines.length >= 2) return { claim: first.claim, status: 'same', lines, rx: first.rx };
  const main = about(outcomes.filter(o => o.key !== first.key), own.filter(s => s.type === 'abstract' || s.type === 'results' || s.type === 'methods'))[0];
  const never = own.filter(s => first.rx.test(s.text) && TESTED.test(s.text)).length === 0;
  if (never && main?.s.length >= 4) return { claim: first.claim, status: 'different', lines: main.s, label: main.o.key, rx: main.o.rx, strong: !all.some(s => first.rx.test(s.text)) };
  return { claim: first.claim, status: 'not-stated', lines };
}

export function exposure(parsed, claim, own, all) {
  const first = parsed.exposures[0];
  if (first) {
    const lines = own.filter(s => first.rx.test(s.text));
    if (lines.length >= 2 || lines.some(s => s.type === 'abstract')) return { claim: first.claim, status: 'same', lines, rx: first.rx };
    const main = about(exposures.filter(x => x.key !== first.key), own)[0];
    if (!all.some(s => first.rx.test(s.text)) && main?.s.length >= 5) return { claim: first.claim, status: 'different', lines: main.s, label: main.o.key, rx: main.o.rx };
    return { claim: first.claim, status: 'not-stated', lines };
  }
  // No everyday word fits: use the words in front of the verb.
  const text = parsed.before.text.replace(/\s+(?:for|after|during|before|at|on|every|within|in|from|over)\s.*$/i, '').replace(/\s+$/, ''), stems = terms(text); if (!stems.length || PART.test(text) && stems.length < 3) return null;
  const lines = own.map(s => ({ s, n: stems.filter(t => terms(s.text).includes(t)).length })).filter(x => x.n >= Math.max(1, Math.ceil(stems.length * 0.6))).sort((a, b) => b.n - a.n).map(x => x.s);
  return { claim: { start: parsed.before.start, end: parsed.before.start + text.length, text }, status: lines.length ? 'same' : 'not-stated', lines };
}

// ---------- notes that are not one of the five conditions ----------
const CAUSE = word('caus(?:es?|ed)|makes?|made|leads? to|led to|prevents?|prevented|kills?|cures?|improves?|improved|boosts?|reduces?|reduced|raises?|lowers?|cuts?|triggers?|because of|thanks to|protects?');
const SURVEY = /\b(?:cross-sectional|observational|correlational|online survey|questionnaire survey|cohort study|retrospective(?:ly)?|survey(?:ed)? (?:of|data))\b/i, TRIAL = /\b(?:randomi[sz]ed|randomly (?:assigned|allocated)|experiment(?:al|s)?|controlled trial|crossover|intervention group|treated with|incubated)\b/i;
export function notes(claim, own, all) {
  const out = [], cause = CAUSE.exec(claim), design = own.find(s => (s.type === 'abstract' || s.type === 'methods') && SURVEY.test(s.text));
  if (cause && design && !own.some(s => (s.type === 'abstract' || s.type === 'methods') && TRIAL.test(s.text))) out.push({ kind: 'cause', words: cause[0], quote: SURVEY.exec(design.text)[0], sentenceId: design.id });
  const versus = /\b(?:more|better|worse|less|fewer|higher|lower|faster) than [^,.;]{3,40}|\b(?:compared (?:with|to)|versus|vs\.?|instead of) [^,.;]{3,40}/i.exec(claim);
  if (versus) out.push({ kind: 'comparison', words: versus[0].trim() });
  const review = all.find(s => s.type === 'abstract' && /\b(?:systematic review|meta-analys[ie]s|we (?:searched|reviewed)|scoping review)\b/i.test(s.text));
  if (review) out.push({ kind: 'review', words: '', quote: /systematic review|meta-analys[ie]s|we (?:searched|reviewed)|scoping review/i.exec(review.text)[0], sentenceId: review.id });
  return out;
}
export { L };

// ---------- phrases that the word lists do not know ----------
/** Checks a phrase from the claim against the study's own sentences. */
export function phrase(claimSpan, own) {
  const stems = terms(claimSpan.text); if (!stems.length) return null;
  const lines = own.map(s => { const t = terms(s.text); return { s, n: stems.filter(x => t.includes(x)).length }; }).filter(x => x.n >= Math.max(1, Math.ceil(stems.length * 0.6)) && (stems.length > 1 || x.n)).sort((a, b) => b.n - a.n).map(x => x.s);
  return { claim: claimSpan, status: lines.length >= 2 ? 'same' : 'not-stated', lines };
}
const DESIGN = [['randomised trial', /\brandomi[sz]ed(?: controlled)? (?:trials?|stud(?:y|ies)|experiments?)\b/i, /\brandomi[sz]\w+|\brandomly (?:assigned|allocated)/i], ['survey', /\b(?:online )?survey\b/i, /\bsurvey\w*|\bquestionnaire/i], ['review of studies', /\b(?:review|meta-analysis) of (?:\d+ )?(?:studies|trials)\b/i, /\b(?:systematic review|meta-analy\w+|we (?:searched|reviewed))/i]];
export function design(claim, own) {
  for (const [key, inClaim, inPaper] of DESIGN) {
    const m = inClaim.exec(claim); if (!m) continue;
    const lines = own.filter(s => (s.type === 'abstract' || s.type === 'methods') && inPaper.test(s.text)); if (lines.length) return { claim: span(claim, m), status: 'same', lines };
    const other = DESIGN.filter(d => d[0] !== key).map(d => ({ d, s: own.filter(s => (s.type === 'abstract' || s.type === 'methods') && d[2].test(s.text)) })).concat([{ d: ['an observational study', null, SURVEY], s: own.filter(s => (s.type === 'abstract' || s.type === 'methods') && SURVEY.test(s.text)) }]).sort((a, b) => b.s.length - a.s.length)[0];
    return key === 'randomised trial' && other.s.length ? { claim: span(claim, m), status: 'different', lines: other.s, label: other.d[0], rx: other.d[2] ?? SURVEY } : { claim: span(claim, m), status: 'not-stated', lines: [] };
  }
  return null;
}
const TIME = { day: 1, night: 1, week: 7, month: 30.4, semester: 120, term: 90, year: 365, hour: 1 / 24, minute: 1 / 1440 };
const PLACE = /\b(?:the night before (?:an? |the )?\w+|before (?:bed(?:time)?|sleep|an? exam)|at (?:school|home|work|night|bedtime)|in (?:the )?(?:class(?:rooms?)?|schools?|hospitals?|(?:real |everyday )?life|lab(?:oratory| dishes)?|a dish|a lab|space|(?:\w+ )?hospitals)|during (?:the )?(?:\w+ )?(?:pregnancy|lockdowns?|pandemic|exams?|class|lectures?|lessons?|winter|summer|childhood)|on (?:the |a |your )?(?:desk|plane|moon)|every (?:day|night|morning|week)|daily)\b/i;
const CITY = /\b(?:in|from|across) ([A-Z][a-z]{3,}(?: [A-Z][a-z]+)?)(?:'s)?\b/;
export function where(claim, own, all) {
  const m = /\b(?:(?:just|only|for|within|after|over) ){0,2}(?:an?|one|a single|a whole|a full) (day|night|week|month|semester|term|year|hour|minute)s?\b(?: later)?/i.exec(claim);
  const text = s => s.text, city = CITY.exec(claim);
  if (city && !/^(?:The|This|Children|Adults|Students)$/.test(city[1])) {
    const at = { start: city.index + city[0].indexOf(city[1]), end: city.index + city[0].indexOf(city[1]) + city[1].length, text: city[1] }, lines = own.filter(s => s.text.includes(city[1])); if (lines.length) return { claim: at, status: 'same', lines };
    const names = new Map(); for (const s of own) for (const x of s.text.matchAll(/\b(?:in|from|of|across) ([A-Z][a-z]{3,})\b/g)) if (!/^(?:Table|Figure|Experiment|Section|Study|Group|Health|University|School|Department|Ethic\w*|Helsinki|Declaration)$/.test(x[1])) names.set(x[1], [...(names.get(x[1]) ?? []), s]);
    const top = [...names].sort((a, b) => b[1].length - a[1].length)[0], known = top && all.filter(s => s.text.includes(top[0])).length >= 3;
    return known && !all.some(s => s.text.includes(city[1])) ? { claim: at, status: 'different', lines: top[1], label: top[0], rx: word(top[0], '') } : { claim: at, status: 'not-stated', lines: [] };
  }
  if (m) {
    const days = TIME[m[1].toLowerCase()], rx = days === 1 ? /\b(?:one|1|a|single|24)[- ](?:day|night|hours?)\b/i : new RegExp(`\\b(?:one|1|a|an|single)[- ]${m[1]}\\b`, 'i'), lines = own.filter(s => rx.test(s.text));
    return { claim: span(claim, m), status: lines.length ? 'same' : 'not-stated', lines };
  }
  const p = PLACE.exec(claim); if (!p) return null;
  const key = terms(p[0]), stems = key.length ? key : [p[0].toLowerCase()], lines = own.filter(s => stems.every(t => terms(s.text).includes(t)));
  return { claim: span(claim, p), status: lines.length ? 'same' : 'not-stated', lines };
}
const PART_WORDS = { half: 50, 'a third': 33.3, 'one third': 33.3, 'two thirds': 66.7, 'a quarter': 25, 'three quarters': 75 };
const LOOSE = /\b(?:about|around|almost|nearly|roughly|over|more than|up to|some)\s*$/i;
export function amount(claim, sentences) {
  const w = /(?<!and a |and )\b(half|a third|one third|two thirds|a quarter|three quarters)\b(?! (?:an? )?(?:day|hour|year|time))/i.exec(claim), t = /\b(?:twice|doubl(?:es?|ed)|tripl(?:es?|ed)|(?:two|three|four|five|ten|\d+) times)\b/i.exec(claim);
  const n = /(?<![\w.-])(\d+(?:\.\d+)?) ?(?:%|per ?cent)/i.exec(claim), m = n ?? w ?? t; if (!m) return null;
  if (m === t) return { claim: span(claim, m), status: 'not-stated', lines: [] };
  const value = n ? +n[1] : PART_WORDS[w[1].toLowerCase()], places = n ? (n[1].split('.')[1] ?? '').length : 0, loose = !!w || LOOSE.test(claim.slice(0, m.index)), stems = terms(claim);
  const near = sentences.flatMap(s => [...s.text.matchAll(/(?<![\w.])(\d+(?:\.\d+)?)\s*%/g)].map(x => ({ s, off: Math.abs(+x[1] - value), shown: x[0], n: terms(s.text).filter(q => stems.includes(q)).length }))).filter(x => x.off <= (loose ? 2 : 0.5 * 10 ** -places + 1e-6) && x.n >= 2).sort((a, b) => a.off - b.off || b.n - a.n);
  return { claim: span(claim, m), status: near.length ? 'same' : 'not-stated', lines: near.map(x => x.s), shown: near[0]?.shown };
}

/** "by practising recall", "who quiz themselves", "when they slept longer" */
export function clause(claim, parsed) {
  const who = /\b(?:who|that) ([^,.]{4,60})/i.exec(claim); if (who && parsed.verb && parsed.verb.start > who.index + 6) { const start = who.index + who[0].indexOf(who[1]), text = claim.slice(start, Math.min(parsed.verb.start, start + who[1].length)).trimEnd(); return { start, end: start + text.length, text }; }
  const m = /\b(?:by|after|when they|while|from) ((?:\w+ing|\w+ed|\w+) (?:(?!than|instead|and|or|over|for|in)\w+ ?){1,4})/i.exec(claim); if (!m) return null;
  const start = m.index + m[0].indexOf(m[1]), text = m[1].trimEnd(); return /\b(?:year|day|week|month|hour|minute)s?\b/i.test(text) ? null : { start, end: start + text.length, text };
}

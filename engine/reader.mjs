// Reads everyday claims: who took part, what was done and what was measured.
// Rules decide. A model only chooses which exact words to show.
import { terms } from './conditions/text.mjs';
import * as L from './conditions/lexicon.mjs';
import { rival } from './dosing.mjs';
import { near, parseNum, quantities } from './conditions/numbers.mjs';
import { AGENTS, EXPOSURES, IN_PAPER, OUTCOMES } from './words.mjs';
import { readDirection } from './direction.mjs';
import WAYS from './direction.weights.json' with { type: 'json' };

export const word = (source, flags = 'i') => new RegExp(`(?<![\\w-])(?:${source})(?![\\w])`, flags);
const escapeText = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const compile = map => Object.entries(map).map(([key, source]) => ({ key, rx: word(source) }));
const outcomes = compile(OUTCOMES).map(o => ({ ...o, say: o.rx, rx: IN_PAPER[o.key] ? word(IN_PAPER[o.key]) : o.rx })), exposures = compile(EXPOSURES), agents = compile(AGENTS);
const span = (claim, m, from = 0) => ({ start: from + m.index, end: from + m.index + m[0].length, text: m[0] });

// ---------- people ----------
const AGE = {
  child: '(?:school-?age(?:d)? |young |primary[- ]school |elementary[- ]school |preschool )?(?:children|kids|child)|toddlers?|infants?|bab(?:y|ies)|newborns?|preschoolers?|kindergart\\w+|(?:primary|elementary|grade)[- ]school(?:ers| (?:students|pupils))?|(?:first|second|third|fourth|fifth|sixth|1st|2nd|3rd|4th|5th|6th)[- ]grad(?:ers?|e(?: students)?)|schoolchildren|pupils',
  teen: 'teen(?:s|agers?|aged?)|adolescents?|(?:middle|high)[- ]school(?:ers?| students?| seniors?)?|youths?|secondary[- ]school(?: students)?',
  adult: '(?:healthy |young |middle-aged )?adults?|(?:university|college|undergraduate|graduate|med(?:ical)?|nursing) (?:students?|women|men)|(?:people|men|women) in their (?:twenties|thirties|forties|fifties)|undergraduates?|(?<!wo)men|women|nurses?|physicians?|doctors?|employees|(?:office |shift )?workers?|parents?|mothers?|fathers?|pregnant women|teachers?|drivers?',
  older: '(?:older|elderly) (?:adults?|people|women|men|persons?|patients)|elderly|(?<!school )seniors?|retirees|pensioners?|the over-?\\d0s',
};
const SEX = { female: '(?:pregnant |postmenopausal |young |older |healthy )?women|females?|girls?|mothers?|pregnant', male: '(?:trained |young |older |healthy )?(?<!wo)men|(?<!fe)males?|boys?|fathers?' };
// School levels exclude each other even when the ages are close.
const LEVEL = { 'primary school pupils': '(?:primary|elementary|grade)[- ]school(?:ers| (?:students|pupils|children))?|(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th)[- ]graders?', 'middle school students': 'middle[- ]school(?:ers?| students?)?', 'high school students': 'high[- ]school(?:ers?| students?| seniors?)?|secondary[- ]school students', 'university students': '(?:university|college|undergraduate|graduate|med(?:ical)?|nursing) students?|undergraduates?' };
const age = compile(AGE), sex = compile(SEX), level = compile(LEVEL);
const ANIMAL = word(Object.values(L.ORGANISMS).join('|'));
const PART = /\b(?:participants?|subjects|volunteers?|students?|pupils|patients?|children|adolescents?|teenagers?|adults?|men|women|males?|females?|girls|boys|respondents?|graders?|athletes|players|people|individuals|undergraduates?|users|year[- ]olds?)\b/i;
const JOIN = /\b(?:recruit\w*|took part|participat\w+|enrol\w+|included|randomi[sz]ed|randomly|assigned|completed|consist\w*|compris\w*|sample|aged?|years|n ?= ?\d|eligible|volunteered|recorded in|performed in|tested|invited|respond\w*|survey\w*|undergraduate|year[- ]olds?|trained|taught|practi[cs]ed|(?:observations?|data|samples?) (?:came|come|were (?:obtained|collected|taken)) from|(?:study|work|trial|experiment|analysis|we|authors) (?:examined|studied|observed) (?:\d[\d,]* )?(?:[\w-]+ ){0,3}(?:students?|pupils|patients?|children|adolescents?|teenagers?|adults?|learners|trainees|men|women|males?|females?|mice|rats|zebrafish))\b/i;

const band = n => n < 13 ? 'child' : n < 18 ? 'teen' : n < 65 ? 'adult' : 'older';
function ages(raw) {
  const text = raw.replace(/\b(?:Tables?|Fig(?:ure)?s?|Appendix)\b\.?\s*[A-Z]?\d+\w*/gi, ' ');
  const out = [], upper = n => Math.max(1, +n - 1); // "40 to 65" does not make a study one of people over 65
  for (const m of text.matchAll(/\b(?:aged?|ages|age of|age(?:s)? (?:was|were|range\w*)|mean age|average age|M ?age|years? of age)\D{0,24}?(\d{1,2}(?:\.\d+)?)(?![\d,]*\d|:\d|\s*(?:%|doses?|sites?|cent(?:er|re)s?|hospitals?|characters|words|items|participants|patients|people|children|students|groups|men|women|males?|females?|boys|girls|cases|controls|studies|trials|items|kg|cm|mm|ml|mg|h|min)\b)(?:\s*(?:±|\(|\[)[^)\]]{0,14}[)\]]?)?(?:\s*(?:-|–|to|and)\s*(\d{1,2}(?:\.\d+)?))?/gi)) out.push(+m[1], ...(m[2] ? [upper(m[2])] : []));
  for (const m of text.matchAll(/\b(\d{1,2}(?:\.\d+)?)(?:\s*(?:±|\()\s*[\d.]+\)?)?(?:\s*(?:-|–|to|and)\s*(\d{1,2}(?:\.\d+)?))?[\s-]*(?:years?|yrs?)[\s-]*(?:old|of age)/gi)) out.push(+m[1], ...(m[2] ? [upper(m[2])] : []));
  return out.filter(n => n > 0 && n < 100);
}
const kinds = (list, text) => list.filter(x => x.rx.test(text)).map(x => x.key);

/** The people the study itself describes, with the sentences that say so. */
function participants(own, animal) {
  const lines = own.filter(s => s.type !== 'conclusion' && (animal ? ANIMAL : PART).test(s.text) && JOIN.test(s.text) && !/\b(?:should|must|urge|recommend\w*|future (?:studies|research)|exclu\w+ criteri\w+|excluded (?:if|when|because|for))\b/i.test(s.text));
  const seen = { age: new Map(), sex: new Map(), level: new Map() };
  const add = (map, key, s) => map.set(key, [...(map.get(key) ?? []), s]);
  for (const s of lines) {
    const numbers = ages(s.text);
    for (const k of new Set([...kinds(age, s.text), ...numbers.map(band)])) add(seen.age, k, s);
    for (const k of kinds(sex, s.text)) add(seen.sex, k, s);
    for (const k of kinds(level, s.text)) add(seen.level, k, s);
  }
  return { lines, ...seen };
}
const FIT = { child: ['child'], teen: ['teen'], adult: ['adult', 'older'], older: ['older'] };
const APART = { child: ['adult', 'older'], teen: ['older'], adult: ['child', 'teen'], older: ['child', 'teen'] };
const NAMES = { child: 'children', teen: 'teenagers', adult: 'adults', older: 'older adults', female: 'women or girls', male: 'men or boys' };

/** "Students with dyslexia": the illness is a part of who was studied. Without it in the study's own text, the group is not confirmed. */
const ILL = /\b(?:patients?|participants?|people|persons?|individuals|men|women|adults?|children|kids|teen(?:s|agers?)|adolescents?|girls|boys|students?|pupils|workers?|athletes|cyclists|runners|veterans|smokers?|mice|rats|dogs|cats) (?:with|who have|who had|living with|diagnosed with|suffering from) ((?:[\w-]+ ?){1,4})/i;
/** "Healthy adults", "novice nurses", "rural families": a describing word that the study never uses leaves the group open. Each has the words that count as the same. */
const TRAITS = { healthy: 'health(?:y|ier)|volunteers', novice: 'novices?|beginners?|inexperienced|untrained', beginner: 'novices?|beginners?|inexperienced|untrained', expert: 'experts?|experienced|professional', elite: 'elite|professional|national|international|competitive', trained: 'trained|athletes?|experienced|training experience', untrained: 'untrained|sedentary|inactive|recreational', sedentary: 'sedentary|inactive|untrained|physical inactivity', rural: 'rural|villages?|remote', urban: 'urban|city|cities|metropolitan', 'low-income': 'low[- ]income|poverty|poor|disadvantaged|deprived|socio-?economic\\w*', pregnant: 'pregnan\\w+|gestation\\w*', postmenopausal: 'post-?menopaus\\w+', diabetic: 'diabet\\w+|T[12]DM?', obese: 'obes\\w+|BMI|body mass index', overweight: 'overweight|obes\\w+|BMI|body mass index', autistic: 'autis\\w+|ASD', depressed: 'depress\\w+|MDD', deaf: 'deaf\\w*|hearing', hospitalized: 'hospitali[sz]ed|in-?patients?|admitted|hospital', hospitalised: 'hospitali[sz]ed|in-?patients?|admitted|hospital', premature: 'premature|pre-?term', preterm: 'premature|pre-?term' };
const TRAIT_BEFORE = new RegExp(`\\b(${Object.keys(TRAITS).join('|')}) (?:[\\w-]+ ){0,2}?(?:pensioners?|seniors?|patients?|participants?|people|volunteers?|individuals|men|women|adults?|children|kids|teen(?:s|agers?)|adolescents?|girls|boys|students?|pupils|workers?|nurses?|athletes|cyclists|runners|smokers?|infants?|babies|families|residents|mothers|drivers?|programmers?|mice|rats)\\b`, 'i');
function trait(claim, own) {
  const m = TRAIT_BEFORE.exec(claim); if (!m) return null; const same = new RegExp(`\\b(?:${TRAITS[m[1].toLowerCase()]})\\b`, 'i');
  return own.some(s => same.test(s.text)) ? null : { start: m.index, end: m.index + m[0].length, text: m[0], words: m[1] };
}
/** A claim about mice is not confirmed by a study that never names a mouse. */
const BEAST = /\b(?:mice|mouse|rats?|rabbits?|dogs?|cats?|pigs?|piglets?|monkeys?|macaques?|zebrafish|flies|sheep|cows?|cattle|horses?|chickens?|hamsters?|ferrets?|bees|bumblebees|honeybees)\b/i;
function beast(claim, own) {
  const m = BEAST.exec(claim); if (!m) return null; const kind = Object.values(L.ORGANISMS).map(x => word(x)).find(rx => rx.test(m[0])) ?? new RegExp(`\\b${m[0].replace(/s$/i, '')}s?\\b`, 'i');
  return own.some(s => PART.test(s.text)) && !own.some(s => kind.test(s.text)) ? { start: m.index, end: m.index + m[0].length, text: m[0], words: m[0] } : null;
}
export function illness(claim, own) {
  const other = beast(claim, own); if (other) return other;
  // "Patients" need a study that speaks of patients, a clinic or an illness of its own.
  const sick = /\b(?:in)?patients?\b/i.exec(claim); if (sick && !own.some(s => /\b(?:in|out)?patients?\b|\bhospital|\bclinic|\bdiagnos|\bdisease|\bdisorder|\bsymptom|\bsurg|\bcancer|\bsyndrome/i.test(s.text))) return { start: sick.index, end: sick.index + sick[0].length, text: sick[0], words: sick[0] };
  const m = ILL.exec(claim); if (!m) return trait(claim, own);
  const words = m[1].split(/\b(?:who|that|and|or|by|in|on|at|for|after|during|when|than|to|from|more|less|remember\w*|improv\w*|reduc\w*|increas\w*|lower\w*|had|have|has|gets?|is|are|was|were|can|did|do|does)\b/i)[0].trim(), keys = terms(words); if (!keys.length) return null;
  const known = keys.some(k => own.some(s => terms(s.text).some(t => t === k || (k.length > 4 && t.slice(0, 4) === k.slice(0, 4)))));
  const start = m.index, end = m.index + m[0].length - m[1].length + words.length;
  return known ? trait(claim, own) : { start, end, text: claim.slice(start, end), words };
}

const NTH = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'], GRADE = new RegExp(`\\b(?:(${NTH.join('|')})|(\\d{1,2})(?:st|nd|rd|th))[- ]grade(?:rs?)?\\b`, 'i');
/** School grades named in a text, as numbers. */
const grades = text => [...new Set([...text.matchAll(new RegExp(GRADE.source, 'gi'))].map(m => (m[1] ? NTH.indexOf(m[1].toLowerCase()) + 1 : +m[2])))];
// "Children's Cancer Research Fund" pays for a study and "Women's Health Initiative" runs one. They are not the people in it.
const BODY = /(?:\b[A-Z][\w-]*(?:['’]s?)?\s+(?:(?:of|for|the|and|on)\s+)*)+(?:Fund|Foundation|Hospitals?|Institutes?|University|Cent(?:er|re)|Society|Association|Initiative|Council|College|Department|Ministry|Journal|Organi[sz]ation|Agency|Alliance|Trust|Charity|Clinic)\b/g;
/** The claim with the names of organisations blanked out. Every other word keeps its place. */
export const unnamed = claim => claim.replace(BODY, name => ' '.repeat(name.length));
/** Compares one describing word at a time. One clear mismatch is enough. */
export function people(full, own) {
  const claim = unnamed(full);
  const found = [], animal = ANIMAL.test(claim) && !PART.test(claim.replace(/\b(?:fe)?males?\b/gi, '')), group = participants(own, animal);
  const check = (list, map, fit, apart) => {
    for (const { key, rx } of list) {
      const m = rx.exec(claim); if (!m) continue;
      // "Adolescent mice" are not adolescents.
      const beast = /^[\w'’-]*\s+(?:[\w-]+\s+)?([\w-]+)/.exec(claim.slice(m.index + m[0].length)), next = beast && /^[\w'’-]*\s+([\w-]+)/.exec(claim.slice(m.index + m[0].length))?.[1], kindOf = [next, beast?.[1]].find(w => w && ANIMAL.test(w));
      if (kindOf && !own.some(s => s.type !== 'conclusion' && new RegExp(`\\b${escapeText(kindOf)}\\b`, 'i').test(s.text))) { found.push({ claim: span(claim, m), key, status: 'not-stated', lines: [] }); continue; }
      if (key === 'adult' && /\b(?:parents?|mothers?|fathers?|teachers?|doctors?|physicians?|nurses?|drivers?|workers?|employees)\b/i.test(m[0])) continue;
      const kind = list === age && sex.find(x => x.rx.test(m[0])), fits = fit(key).flatMap(k => map.get(k) ?? []), hit = kind ? fits.filter(s => kind.rx.test(s.text)) : fits; if (kind && fits.length && !hit.length) continue;
      const out = apart(key).flatMap(k => (map.get(k) ?? []).map(s => ({ s, k })));
      // Teenagers against adults: only when every age the study gives is 20 or more.
      if (list === age && key === 'teen' && !out.length) { const all = group.lines.flatMap(s => ages(s.text)); if (all.length && all.every(n => n >= 20)) out.push(...group.lines.filter(s => ages(s.text).length).map(s => ({ s, k: 'adult' }))); }
      const row = { claim: span(claim, m), key };
      if (hit.length) found.push({ ...row, status: 'same', lines: hit, shows: t => fit(key).some(k => list.find(x => x.key === k)?.rx.test(t)) || (list === age && ages(t).some(n => fit(key).includes(band(n)))) });
      else if (out.length) found.push({ ...row, status: 'different', lines: out.map(x => x.s), label: NAMES[out[0].k] ?? out[0].k, kinds: out.map(x => x.k) });
      else found.push({ ...row, status: 'not-stated', lines: group.lines.slice(0, 4) });
    }
  };
  const aged = /\b(?:aged? (\d{1,2})|([\w-]+?)-year-olds?)\b/i.exec(claim), years = aged ? parseNum(aged[1] ?? aged[2]) : 0;
  if (years > 0 && !age.some(a => a.rx.test(claim))) check([{ key: band(years), rx: new RegExp(escapeText(aged[0]), 'i') }], group.age, k => FIT[k], k => APART[k]);
  const decade = /\bin their (twenties|thirties|forties|fifties|sixties|seventies)\b/i.exec(claim);
  if (decade) {
    const lo = 20 + 10 * ['twenties', 'thirties', 'forties', 'fifties', 'sixties', 'seventies'].indexOf(decade[1].toLowerCase()), far = group.lines.filter(s => ages(s.text).length && ages(s.text).every(n => n > lo + 9 || n < lo));
    if (far.length && !group.lines.some(s => ages(s.text).some(n => n >= lo && n <= lo + 9))) found.push({ claim: span(claim, decade), key: 'decade', status: 'different', lines: far, label: `other ages (${[...new Set(ages(far[0].text))].slice(0, 2).join(', ')})`, kinds: [] });
  }
  check(age, group.age, k => FIT[k], k => APART[k]);
  check(level, group.level, k => [k], k => Object.keys(LEVEL).filter(x => x !== k));
  const mine = grades(claim), told = mine.length === 1 ? group.lines.filter(s => grades(s.text).length) : [];
  if (told.length && !own.some(s => grades(s.text).includes(mine[0])) && !own.some(s => /\bgrades? (?:K|\d{1,2}) ?(?:-|–|to|and|through) ?\d/i.test(s.text))) { const m = GRADE.exec(claim); found.push({ claim: span(claim, m), key: 'grade', status: 'different', lines: told, label: new RegExp(GRADE.source, 'i').exec(told[0].text)[0], kinds: [] }); }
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

// ---------- words that narrow a confirmed word ----------
const PLAINLY = /^(?:the|an?|all|some|most|many|few|more|other|these|those|our|and|or|of|in|on|to|for|from|by|with|than|that|young|old|older|aged|adult|baby|male|female|lab|laboratory|wild|pet|healthy|normal|obese|fat|lean|sick|living|real|human)$/i, CODE = /^(?=[A-Za-z])[A-Za-z-]*\d[\w-]*$/;
const widen = (claim, start, end) => ({ start, end, text: claim.slice(start, end) });
/** Returns the wider claim words when the paper confirms the head word but not the word that narrows it. It only ever takes a "same" away. */
export function narrowed(claim, at, group, own, all) {
  const before = /([\w-]+)\s+$/.exec(claim.slice(0, at.start)), after = claim.slice(at.end), prior = before?.[1] ?? '', from = at.start - (before?.[0].length ?? 0), says = w => all.some(s => new RegExp(`(?<![\\w-])${escapeText(w)}`, 'i').test(s.text));
  if (CODE.test(prior) && !says(prior)) return { claim: widen(claim, from, at.end), lines: [] };
  if (PRODUCT.test(at.text) && !says(at.text.replace(/(?:ies|s)$/i, ''))) return { claim: at, lines: [] };
  if (!group) return null;
  // The same kind of animal, but the paper names another sort of it.
  if (prior && !PLAINLY.test(prior) && !VERB.test(prior) && ANIMAL.test(at.text) && !says(prior)) {
    const rx = new RegExp(`(?<![\\w-])([a-z]+)[ -]?${escapeText(at.text.replace(/s$/i, ''))}s?(?![\\w])`, 'i'), lines = own.filter(s => { const m = rx.exec(s.text); return m && !PLAINLY.test(m[1]) && !VERB.test(m[1]); });
    if (lines.length >= 2) return { claim: widen(claim, from, at.end), lines };
  }
  const age = /^(?: aged)? (under|below|younger than|over|above|older than) (?:the age of )?(\d{1,2})(?![\d%])/i.exec(after);
  if (age) { const n = +age[2], low = /under|below|younger/i.test(age[1]), told = group.lines.filter(s => ages(s.text).length); if (told.length && !told.some(s => ages(s.text).some(a => low ? a < n : a >= n))) return { claim: widen(claim, at.start, at.end + age[0].length), lines: told }; }
  const ill = /^ (?:with|who have|who had|living with) (?:an? |early |mild |severe |chronic |type [12] )*([a-z][\w-]{4,})/i.exec(after);
  if (ill && !/^(?:their|these|those|better|worse|other|lower|higher|access|little|about|three|seven|eight)$/i.test(ill[1])) {
    const key = ill[1].slice(0, Math.max(5, ill[1].length - 3)), rx = new RegExp(`(?<![\\w-])${escapeText(key)}`, 'i'), not = new RegExp(`\\b(?:without|did not have|do not have|had no|no (?:known |prior )?(?:history|diagnosis) of|free (?:of|from)|exclud\\w+)\\b[^.;]{0,60}${escapeText(key)}`, 'i');
    const named = own.filter(s => rx.test(s.text)); if (named.length && named.some(s => not.test(s.text)) && !named.some(s => !not.test(s.text) && PART.test(s.text))) return { claim: widen(claim, at.start, at.end + ill[0].length), lines: named.filter(s => not.test(s.text)) };
  }
  return null;
}
const PRODUCT = /^(?:Instagram|TikTok|Facebook|Snapchat|wine|beer|THC|CBD|almonds?|walnuts?|blueberr(?:y|ies)|yogh?urt|aspartame|sucralose|Mozart|green tea|black tea|kittens|puppies|chess|Zoom|podcasts?|flash ?cards?|sprint\w*|treadmill\w*)$/i;

// ---------- what was done, what was measured ----------
const VERB = word("(?:(?:can|could|may|might|will|would|does|do|did|has|have|is|are|was|were)(?: not|n't)? )?(?:(?:significantly|really|actually|directly|always|never|also|greatly) )?(?:improv(?:es?|ed)|boost(?:s|ed)?|help(?:s|ed)?|increas(?:es?|ed)|rais(?:es?|ed)|reduc(?:es?|ed)|lower(?:s|ed)?|decreas(?:es?|ed)|cuts?|caus(?:es?|ed)|leads? to|led to|result(?:s|ed)? in|mak(?:es?)|made|prevent(?:s|ed)?|protect(?:s|ed)?|kill(?:s|ed)?|harm(?:s|ed)?|hurts?|damag(?:es?|ed)|affect(?:s|ed)?|impair(?:s|ed)?|slow(?:s|ed)?|speed(?:s|ed)? up|strengthen(?:s|ed)?|enhanc(?:es?|ed)|linked (?:to|with)|associated with|tied to|predict(?:s|ed)?|trigger(?:s|ed)?|treat(?:s|ed)?|cur(?:es?|ed)|beats?|outperform(?:s|ed)?|reach(?:es|ed)?|achiev(?:es?|ed)|pass(?:es|ed)?|shrinks?|shrank|burn(?:s|ed)?|los(?:es?|t)|gain(?:s|ed)?|gets?|got|feels?|felt|sleeps?|slept|scor(?:es?|ed)|perform(?:s|ed)?|remember(?:s|ed)?|learn(?:s|ed)?|liv(?:es?|ed)|works?|worked|giv(?:es?)|gave|relie(?:ves?|ved)|eas(?:es?|ed)|ha(?:s|ve|d)|doubl(?:es?|ed)|tripl(?:es?|ed)|halv(?:es?|ed)|explain(?:s|ed)?|build(?:s)?|built|grew|grows?|answer(?:s|ed)?|need(?:s|ed)?|refus(?:es?|ed)|wip(?:es?|ed) out|(?:is|are|was|were) (?:\\w+ times |twice |half )?(?:as |more |less )likely(?: to)?|remov(?:es?|ed)|reach(?:es|ed)|achiev(?:es?|ed)|(?:ad|ab)sorb(?:s|ed)?|degrad(?:es?|ed)|classif(?:y|ies|ied)|produc(?:es?|ed)|generat(?:es?|ed)|emit(?:s|ted)?|averaged|resist(?:s|ed)?|withst(?:ands?|ood)|becomes?|became|flew|shows?(?: that)?|found(?: that)?)");
const OPEN = /^(?:(?:just|only|simply|even|new study:|study:|scientists say|studies show(?: that)?|research shows(?: that)?|in fact,?)\s+|(?:for|in|among|with|on|at|under|across|since|from|between) [^,]{3,50},\s*)+/i;

const TRAIT = /\b(?:patients?|participants?|people|persons?|men|women|adults?|children|kids|teen(?:s|agers?)|adolescents?|girls|boys|students?|workers?|nurses?|smokers?|mice|rats) (?:with|without|who have|who had|living with|at (?:high )?risk (?:of|for)) (?:[\w-]+ ){0,2}$/i;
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
  const outs = outcomes.flatMap(o => { const m = o.say.exec(after) ?? null; return m ? [{ ...o, trait: TRAIT.test(after.slice(0, m.index)), claim: span(claim, m, verb ? verb.end : 0) }] : []; }).sort((a, b) => a.claim.start - b.claim.start || b.claim.text.length - a.claim.text.length);
  // Some claims carry the outcome in the verb: "sleep worse", "remember more", "kills cells", "passed the exam".
  if (verb) for (const o of outcomes) { const m = o.say.exec(claim.slice(verb.start)); if (m && m.index < 3 && !['learning'].includes(o.key)) outs.unshift({ ...o, claim: span(claim, m, verb.start) }); }
  const left = exposures.flatMap(x => { const m = x.rx.exec(before || claim); return m ? [{ ...x, claim: span(claim, m, before ? from : 0) }] : []; }).sort((a, b) => a.claim.start - b.claim.start || b.claim.text.length - a.claim.text.length);
  const right = left.length ? left : exposures.flatMap(x => { const m = x.rx.exec(after); return m && !outs.some(o => o.claim.start < (verb?.end ?? 0) + m.index + m[0].length && o.claim.end > (verb?.end ?? 0) + m.index) ? [{ ...x, claim: span(claim, m, verb?.end ?? 0) }] : []; });
  const clean = o => o.filter((x, i) => !o.some((y, j) => j < i && y.claim.start < x.claim.end && y.claim.end > x.claim.start));
  const did = clean(right); return { verb, before: { text: before, start: from }, outcomes: clean(outs.some(o => !o.trait) ? outs.filter(o => !o.trait) : outs).filter(o => !did.some(x => x.claim.start < o.claim.end && x.claim.end > o.claim.start)), exposures: did };
}

const about = (list, own) => list.map(o => ({ o, s: own.filter(s => o.rx.test(s.text)) })).filter(x => x.s.length).sort((a, b) => b.s.length - a.s.length);
const TESTED = /\b(?:end[- ]?points?|measur\w+|assess\w+|test(?:s|ed)?|record\w*|evaluat\w+|scor\w+|outcome|questionnaire|scale|task|found|showed?|significant\w*|increas\w+|decreas\w+|reduc\w+|improv\w+|higher|lower|difference|effect|compared|p ?[<=])\b/i;

// One of these is a part of the other, so a paper on one is no proof that the other was not tested.
const PART_OF = { 'F1 score': 'accuracy', AUC: 'accuracy', sensitivity: 'accuracy', memory: 'thinking', attention: 'thinking', intelligence: 'thinking', 'reaction time': 'thinking', 'test scores': 'grades', fat: 'weight' };
const kin = (a, b) => PART_OF[a] === b || PART_OF[b] === a;
// "We found no test of that" needs a claim in which the word is what the verb acts on: "shrinks tumours", "helps children remember".
// In "obstructive sleep apnea", "ill informed" or "a person who died" the word only describes something else.
const LINK = /\b(?:of|in|from|by|who|whom|whose|that|which|where|for|as|during|after|before|against|between|through|because|and|or|but|while)\b|[,;:()]/i;
const TAIL = /^(?:['’]s?)?(?:$|[.,;:!?)]|\s+(?:(?:rates?|scores?|levels?|marks?|grades?|results?|risks?|performance|skills?|abilit(?:y|ies)|quality|tests?|exams?|symptoms?)\b|(?:more|less|better|worse|longer|shorter|faster|slower|earlier|later|sooner|well|badly|often|easily|too|than|as|and|or|but|in|on|at|by|with|without|for|from|of|to|after|before|during|when|while|if|over|within|among|compared|a|an|the|it|them|themselves|itself|much|many|every|each|per|all|most|some|one|two|three|four|five|six|seven|eight|nine|ten|twelve|\d[\d.,]*%?)\b))/i;
export function direct(parsed, found, claim) {
  const odds = parsed.verb ? null : /\blikely to \w+/i.exec(claim), verb = parsed.verb ?? (odds && span(claim, odds)); // "40% less likely to develop dementia"
  return !!verb && found.end > verb.start && (found.start <= verb.end || !LINK.test(claim.slice(verb.end, found.start))) && TAIL.test(claim.slice(found.end));
}
export function outcome(parsed, own, all, claim) {
  const first = parsed.outcomes[0]; if (!first) return null;
  // "Body-weight change" is a test of weight, so a hyphen in front of the word does not hide it.
  const rx = new RegExp(first.rx.source.replace('(?<![\\w-])', '(?<!\\w)'), first.rx.flags), lines = own.filter(s => rx.test(s.text) && TESTED.test(s.text) && s.type !== 'conclusion');
  const wide = lines.filter(s => !/^(?:Another|One|A single|Only one) (?:[\w-]+ )?(?:study|trial)\b/i.test(s.text));
  if (lines.some(s => s.type === 'abstract') || lines.length >= 2) return { claim: first.claim, status: 'same', lines: wide.length ? wide : lines, rx: first.rx };
  const main = about(outcomes.filter(o => o.key !== first.key), own.filter(s => s.type === 'abstract' || s.type === 'results' || s.type === 'methods'))[0];
  const never = own.filter(s => rx.test(s.text) && TESTED.test(s.text)).length === 0;
  if (never && main?.s.length >= 4 && !kin(first.key, main.o.key) && (!claim || direct(parsed, first.claim, claim))) return { claim: first.claim, status: 'different', lines: main.s, label: main.o.key, rx: main.o.rx, strong: !all.some(s => first.rx.test(s.text)) };
  return { claim: first.claim, status: 'not-stated', lines };
}

const DOSE = /^(?:(?:an?|the|taking|giving|one|two|three|four|single|daily|weekly|monthly|once-weekly|high|low|\d[\d.,]*(?: ?(?:mg|g|µg|μg|mcg|IU|ml)(?:\/(?:day|kg))?)?)[ -]+)*(?:doses?|injections?|shots?|capsules?|tablets?|pills?|(?:mg|g|µg|μg|mcg|IU)|daily|weekly|\d[\d.,]* ?(?:mg|g|µg|μg|mcg|IU))\s+(?:of\s+)?/i;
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
  const head = parsed.before.text.replace(/\s+(?:for|after|during|before|at|on|every|within|in|from|over)\s.*$/i, '').replace(/\s+$/, ''), cut = DOSE.exec(head)?.[0].length ?? 0, text = head.slice(cut), at = parsed.before.start + cut, stems = terms(text.replace(/\d[\d.,]*\s*(?:%|°?[A-Za-zµμ]{1,3}(?: ?[A-Z]\w{0,3})?(?:\/\w+)?(?![\w-]))?/g, ' ')); if (!stems.length || PART.test(text) && stems.length < 3) return null;
  const lines = own.map(s => ({ s, n: stems.filter(t => terms(claims(s.text)).includes(t)).length })).filter(x => (!/^(?:no|not|never|without)\b/i.test(text) || NONE.test(x.s.text)) && x.n >= Math.max(1, Math.ceil(stems.length * 0.6))).sort((a, b) => b.n - a.n).map(x => x.s);
  return { claim: { start: at, end: at + text.length, text }, status: lines.length ? 'same' : 'not-stated', lines };
}

// ---------- notes that are not one of the five conditions ----------
const CAUSE = word('caus(?:es?|ed)|makes?|made|leads? to|led to|prevents?|prevented|kills?|cures?|improves?|improved|boosts?|reduces?|reduced|raises?|lowers?|cuts?|triggers?|because of|thanks to|protects?');
const SURVEY = /\b(?:cross-sectional|observational|correlational|online survey|questionnaire survey|cohort study|retrospective(?:ly)?|survey(?:ed)? (?:of|data))\b/i, TRIAL = /\b(?:randomi[sz]ed|randomly (?:assigned|allocated)|experiment(?:al|s)?|controlled trial|crossover|intervention group|treated with|incubated)\b/i;
const NONE = /\b(?:not (?:show|find|detect|observe|reveal|see) (?:an?|any) (?:statistically )?(?:significant )?(?:differences?|effects?|changes?|improvements?|associations?|correlations?|benefits?)\b|no (?:statistically )?(?:significant )?(?:differences?|effects?|changes?|improvements?|associations?|correlations?|benefits?|interactions?)\b|(?:did|does|do|was|were|is|are) not (?:statistically |significantly )*(?:differ|improve|change|affect|reduce|increase|enhance|boost|significant|different|associated|related|correlated)|not (?:reach|statistically|significantly)|failed to)/i;
// Compares doses or subgroups with each other, not the treatment with no treatment.
const INNER = /\bbetween (?:the |any )?(?:[\w-]+ ){0,5}(?:groups|arms|doses|sexes|genders|subgroups)\b|\binteractions?\b|\bregardless of\b|\bsex differences?\b/i;
const START = /\b(?:baseline|before the (?:intervention|study|experiment|trial)|pre-?test|demographic|gender|at the start|between the groups in age)\b/i;
const mainPart = text => { const rest = text.replace(/^(?:Despite|Although|While|Whereas|Even though)\b[^,]*,/, ''); return NONE.test(rest) ? rest : text; };
export function notes(claim, own, all) {
  const out = [], cause = CAUSE.exec(claim), design = own.find(s => (s.type === 'abstract' || s.type === 'methods') && SURVEY.test(s.text));
  if (cause && design && !own.some(s => (s.type === 'abstract' || s.type === 'methods') && TRIAL.test(s.text))) out.push({ kind: 'cause', words: cause[0], quote: SURVEY.exec(design.text)[0], sentenceId: design.id });
  const versus = /\b(?:more|better|worse|less|fewer|higher|lower|faster) than [^,.;]{3,40}(?![\w-])|\b(?:compared (?:with|to)|versus|vs\.?|instead of) [^,.;]{3,40}(?![\w-])/i.exec(claim);
  if (versus) { const s = rival(claim, own, all); out.push({ kind: 'comparison', words: versus[0].trim(), ...(s && { quote: s.text, sentenceId: s.id }) }); }
  // The conditions can all match while the result does not. The paper's own "no difference" sentence is shown for the reader to judge.
  const asked = NONE.test(claim) || /\b(?:not?|never|nothing|without)\b/i.test(claim) ? [] : parse(claim).outcomes.slice(0, 2), did = parse(claim).exposures;
  const about = own.filter(s => ['abstract', 'results', 'conclusion'].includes(s.type) && s.text.length < 420 && NONE.test(s.text) && !START.test(s.text) && !INNER.test(s.text) && asked.some(o => o.rx.test(mainPart(s.text))));
  const none = about.find(s => s.type === 'abstract') ?? about.find(s => did.some(x => x.rx?.test(s.text)));
  if (none) out.push({ kind: 'none', words: '', quote: none.text, sentenceId: none.id });
  const way = towards(claim, own); if (way) out.push(way);
  const review = all.find(s => s.type === 'abstract' && !/\b(?:an?|previous|prior|earlier|recent|subsequent|another) (?:[\w-]+ ){0,2}meta-analys[ie]s (?:of [^.;]{0,60} )?(?:found|ha[sd]|have|suggest\w*|show\w*|report\w*|question\w*)/i.test(s.text) && /\b(?:systematic review|meta-analys[ie]s|we (?:searched|reviewed)|scoping review)\b/i.test(s.text));
  if (review) out.push({ kind: 'review', words: '', quote: /systematic review|meta-analys[ie]s|we (?:searched|reviewed)|scoping review/i.exec(review.text)[0], sentenceId: review.id });
  return out;
}
// ---------- does the effect go the way the claim says? ----------
const UP = /\b(?:increas\w*|rais(?:e|es|ed|ing)|elevat\w*|higher|greater|grew|grow(?:s|th)?|boost\w*|enhanc\w*|improv\w*|better|rose)\b/gi, DOWN = /\b(?:reduc\w*|decreas\w*|lower(?:s|ed|ing)?|declin\w*|drop(?:s|ped)?|fell|fewer|less|cut(?:s|ting)?|diminish\w*|impair\w*|worse\w*|shorter|mitigat\w*|alleviat\w*|attenuat\w*)\b/gi;
const RISE = /^(?:increas|rais|elevat|boost|enhanc|improv)/i, FALL = /^(?:reduc|decreas|lower|cut|halv|slash|diminish|impair|worsen|mitigat|alleviat|attenuat)/i;
const LESS_IS_BETTER = word('pain|head ?aches?|migraines?|depress\\w*|anxi\\w*|stress\\w*|lonel\\w*|burnout|aggress\\w*|fatigue|tired\\w*|insomnia|symptoms?|inflammat\\w*|blood pressure|hypertensi\\w*|LDL|(?<!HDL )cholesterol|blood (?:sugar|glucose)|glucose|HbA1c|insulin resistance|reaction times?|error\\w*|risks?|side effects?|adverse \\w+|mortality|deaths?|infections?|nausea|vomiting|myopia|acne');
/** Reads the claim's main verb and the paper's own sentences about the same outcome. It only ever asks the reader to look; it never sets a status. */
export function direction(claim, own, hint = null, lean = 0.4) {
  const read = parse(claim); if (!read.verb || /\b(?:not?|never|without)\b/i.test(claim)) return null;
  const verb = claim.slice(read.verb.start, read.verb.end), main = verb.split(' ').pop(), up = RISE.test(main), down = FALL.test(main); if (!up && !down) return null;
  if (/^lower$/i.test(main) && /^(?:-|\s+(?:body|back|limbs?|legs?|extremit\w+|respiratory|abdom\w+)\b)/i.test(claim.slice(read.verb.end))) return null;
  // What follows the verb: the known outcome, or the claim's own noun phrase.
  const known = read.outcomes[0], tail = claim.slice(read.verb.end).split(/\b(?:by|in|for|among|with|when|after|during|within|at|to|from)\b|[,.;]/i)[0], words = known ? null : terms(tail);
  if (!known && !words.length) return null;
  const names = s => known ? known.rx.exec(s) : words.every(w => terms(s).includes(w)) ? new RegExp(escapeText(words.at(-1).slice(0, 6)), 'i').exec(s) : null;
  // "Improves" means less of it when the outcome is pain or blood pressure.
  const named = known ? `${known.claim.text} ${tail}` : tail, better = /^(?:improv|enhanc)/i.test(main), worse = /^(?:impair|worsen)/i.test(main), want = (up !== ((better || worse) && LESS_IS_BETTER.test(named))) ? 'up' : 'down', against = want === 'up' ? 'down' : 'up', did = read.exposures[0], causes = read.exposures.filter(x => x.rx);
  let sure = false, maybe = false, best = null;
  for (const s of own) {
    const said = hint?.sentenceId === s.id; if (!said && (!['abstract', 'results', 'conclusion'].includes(s.type) || s.text.length > 500 || START.test(s.text))) continue;
    const at = names(s.text); if (!at && !said) continue;
    // A small model trained on doctors' labels reads which way this sentence says the outcome went.
    const r = readDirection(s.text, known && at ? `${named} ${at[0]}` : named, did ? `${did.claim.text} ${did.rx.exec(s.text)?.[0] ?? ''}` : read.before.text, WAYS), p = r.chances[against];
    // "Suicide deaths rose" agrees with "minimum wages raised suicide deaths" only if the sentence also names the minimum wage.
    const about = !causes.length || causes.some(x => x.rx.test(s.text));
    if (r.direction === want) { maybe = true; sure ||= about; } if (r.chances[want] >= 0.5) maybe = true;
    // The direction word nearest to the outcome counts as a second vote when the model leans the same way.
    const near = rx => at ? [...s.text.matchAll(rx)].filter(m => !/[,;:]/.test(m.index < at.index ? s.text.slice(m.index, at.index) : s.text.slice(at.index, m.index))).map(m => m.index < at.index ? at.index - m.index - m[0].length : m.index - at.index - at[0].length).filter(d => d >= 0 && d < 45).sort((a, b) => a - b)[0] ?? Infinity : Infinity;
    const u = near(UP), d = near(DOWN), vote = u === d || NONE.test(s.text) ? null : u < d ? 'up' : 'down';
    if (vote === want && r.chances[want] >= lean) { maybe = true; sure ||= about; }
    if ((r.direction === against || (said || vote === against) && p >= lean) && p > (best?.p ?? 0)) best = { p, s };
  }
  if (!maybe && best) return { kind: 'direction', words: main, quote: best.s.text, sentenceId: best.s.id };
  return { kind: sure ? 'agrees' : 'unsure', words: main };
}
/** One direction note at most. A sentence that repeats most of the claim with the opposite word stands on its own; otherwise the trained reader decides. */
export function towards(claim, own) {
  // The paper's own sentence cannot point away from itself.
  const flat = t => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), mine = flat(claim); if (own.some(s => flat(s.text).includes(mine))) return null;
  const hint = reversed(claim, own), keys = terms(claim), has = hint ? new Set(terms(hint.quote)) : null;
  if (hint && keys.length >= 6 && keys.filter(k => has.has(k)).length / keys.length >= 0.75) return hint;
  const read = direction(claim, own, hint); return read ? read.kind === 'agrees' ? null : read : hint;
}
// Every form of a direction word, for claims that stay close to the paper's own sentence.
const TURN = { up: /^(?:increas\w*|rais(?:e[sd]?|ing)|elevat\w*|higher|greater|larger|more|enhanc\w*|improv\w*|better|rose|grew|longer|faster|strengthen\w*|promot\w*)$/i, down: /^(?:decreas\w*|reduc\w*|lower(?:s|ed|ing)?|smaller|fewer|less|impair\w*|worsen\w*|worse|declin\w*|fell|shorter|slower|weaken\w*|inhibit\w*|suppress\w*|diminish\w*|mitigat\w*|alleviat\w*|attenuat\w*)$/i };
const turnOf = w => TURN.up.test(w) ? 'up' : TURN.down.test(w) ? 'down' : null;
/** "did not increase", "no significant increase": the direction word is denied. "not only increased" is not. */
const denied = (words, i) => { for (let k = i - 1; k >= Math.max(0, i - 5); k--) { if (/^(?:but|and|while|whereas|[,;:])$/i.test(words[k])) return false; if (/^(?:not|no|never|neither|nor|without|cannot|failed|fails|didn|doesn|don|unable)$/i.test(words[k])) return !/^only$/i.test(words[k + 1]); } return false; };
/** Lists each direction word with the content words around it. */
function turns(text) {
  const words = [...text.matchAll(/[\p{L}][\p{L}\p{N}-]*|[,;:]/gu)].map(m => m[0]), out = [];
  words.forEach((w, i) => { let way = turnOf(w); if (!way) return; if (denied(words, i)) way = `not ${way}`; const side = list => terms(list.filter(x => !turnOf(x)).join(' ')); out.push({ way, word: w, near: new Set([...side(words.slice(i + 1, i + 6)).slice(0, 3), ...side(words.slice(Math.max(0, i - 6), i)).slice(-3)]) }); });
  return out;
}
/** Finds a sentence of the study that says nearly the same as the claim, but with the opposite direction word at the same place. */
export function reversed(claim, own) {
  const mine = turns(claim.replace(/\([^()]*\)/g, ' ')); if (!mine.length) return null; // words in brackets are an aside
  const keys = terms(claim.replace(/[\p{L}-]+/gu, w => turnOf(w) ? ' ' : w)); if (keys.length < 3) return null;
  const agree = new Set(), against = [];
  for (const s of own) {
    if (!['abstract', 'results', 'conclusion', 'discussion'].includes(s.type) || s.text.length > 600) continue;
    const has = new Set(terms(s.text)), part = keys.filter(k => has.has(k)).length / keys.length; if (part < 0.6) continue;
    const theirs = turns(s.text);
    for (const m of mine) {
      const best = theirs.map(t => ({ t, n: [...m.near].filter(x => t.near.has(x)).length })).sort((a, b) => b.n - a.n)[0];
      if (!best || best.n < Math.min(3, Math.max(2, Math.ceil(m.near.size * 0.6)))) continue;
      if (best.t.way === m.way) agree.add(m); else if (!(m.way.startsWith('not ') && best.t.way !== m.way.slice(4))) against.push({ m, s, part }); // "did not rise" agrees with "fell"
    }
  }
  const hit = against.filter(x => !agree.has(x.m)).sort((a, b) => b.part - a.part)[0];
  return hit ? { kind: 'direction', words: hit.m.word, quote: hit.s.text, sentenceId: hit.s.id } : null;
}
/** Sentences in which the study itself reports almost the whole claim. */
export function reported(claim, own) {
  const keys = terms(claim); if (keys.length < 5) return [];
  return own.filter(s => ['abstract', 'results', 'conclusion'].includes(s.type) && !/\b(?:whether|unknown|unclear|aim(?:ed|s)?|hypothes\w*|previous\w*|purpose|objective)\b/i.test(s.text)).map(s => ({ s, has: new Set(terms(s.text)) })).filter(x => keys.filter(k => x.has.has(k)).length / keys.length >= 0.8);
}
const FIGURE = /\d[\d,.]*|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|single|half|twice|double)\b/gi, figures = text => (text.match(FIGURE) ?? []).map(n => { const v = /^\d/.test(n) ? +n.replace(/[,.]$/, '').replace(/,/g, '') : parseNum(n); return v || n.toLowerCase(); });
export const saysAll = (x, words) => { const t = terms(words), given = figures(x.s.text); return t.length > 0 && t.every(k => x.has.has(k)) && figures(words).every(n => given.includes(n)); };
export { L };

// ---------- phrases that the word lists do not know ----------
/** Checks a phrase from the claim against the study's own sentences. */
/** "A decrease of 13 percent in cell migration distance with X": the words after "in" are what was measured. */
export function changed(claim) {
  const m = /\b(?:increase|decrease|reduction|rise|drop|decline|gain|improvement|change)s?(?: of (?:about |around |nearly |almost |up to )?\d+(?:\.\d+)? ?(?:%|per ?cent\b))? in ((?:the |their )?)((?:[\w-]+ ){0,4}?[\w-]+)(?=[,.;]|$| (?:with|after|for|among|compared|when|under|following|than|by|using|from|at|on|during|in|versus|vs|and|or|was|were|is|are)\b)/i.exec(claim);
  if (!m) return null; const end = m.index + m[0].length; return { start: end - m[2].length, end, text: m[2] };
}
const TELLS = /\b(?:(?:primary|main|secondary) (?:outcome|end ?point|measure)|outcomes?|metrics?|measured|assessed|recorded)\b/i;
/** One sentence is enough when it names the measure as a measure and holds every word of it. */
export function measuredAs(span, own) { const stems = terms(span.text), lines = own.filter(s => TELLS.test(s.text) && stems.every(t => terms(s.text).includes(t))); return stems.length && lines.length ? { claim: span, status: 'same', lines } : null; }
/** The sentence without the part that it leaves out or denies: "time rather than success rate", "excluded general titles". */
const claims = text => text.replace(/\b(?:rather than|instead of|exclud(?:ed|es|ing)|(?:do|does|did) not (?:confirm|measure|assess|test|include|examine|support)|(?:was|were) not (?:measured|assessed|tested|included|supported))\b[^,.;]*/gi, ' ');
export function phrase(claimSpan, own) {
  const stems = terms(claimSpan.text); if (!stems.length || /^(?:their|his|her|its|they|it)\b/i.test(claimSpan.text)) return null;
  const none = /^(?:no|not|never|without)\b/i.test(claimSpan.text), lines = own.map(s => { const t = terms(claims(s.text)); return { s, n: stems.filter(x => t.includes(x)).length }; }).filter(x => x.n >= Math.max(1, Math.ceil(stems.length * 0.6)) && (stems.length > 1 || x.n) && (!none || NONE.test(x.s.text))).sort((a, b) => b.n - a.n).map(x => x.s);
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
const PLACE = /\b(?:the night before (?:an? |the )?\w+|before (?:bed(?:time)?|sleep|an? exam)|at (?:school|home|work|night|bedtime)|in (?:the )?(?:class(?:rooms?)?|schools?|hospitals?|clinics?|(?:real |everyday )?life|lab(?:oratory| dishes)?|a dish|a lab|space|(?:[\w-]+ ){0,4}(?:hospitals?|clinics?))|during (?:the )?(?:\w+ )?(?:pregnancy|lockdowns?|pandemic|exams?|class|lectures?|lessons?|winter|summer|childhood)|on (?:the |a |your )?(?:desk|plane|moon)|every (?:day|night|morning|week)|daily)\b/i;
const CITY = /\b(?:in|from|across) ([A-Z][a-z]{3,}(?: [A-Z][a-z]+)?)(?:'s)?\b/;
/** The claim's length of time against the ones the study gives. */
export function length(claim, own, topic, rx) {
  const q = quantities(claim).find(x => x.dim === 'duration' && !AMOUNT_AFTER.test(claim.slice(x.b)) && !/\b(?:aged?|over|under)\s*$/i.test(claim.slice(0, x.a))); if (!q) return null;
  const text = claim.slice(q.a, q.b), at = { start: q.a, end: q.b, text }, times = own.flatMap(s => quantities(s.text).filter(x => x.dim === 'duration').map(x => ({ s, x })));
  const same = times.filter(t => near(t.x.value, q.value, 0.05));
  const close = same.filter(t => rx?.test(t.s.text) || topic.some(k => terms(t.s.text).includes(k)));
  if (close.length) return { claim: at, status: 'same', lines: close.map(t => t.s) };
  const main = times.filter(t => t.s.type === 'abstract' && (q.value >= 1 ? t.x.value >= 1 : t.x.value < 3));
  // "Clears the virus within 48 hours" gives the time to an effect. A treatment length in the paper is not the same kind of time.
  if (/\b(?:within|after|in|in just|in only|in under)\s*$/i.test(claim.slice(0, q.a)) && !same.length && main.length) return { claim: at, status: 'not-stated', lines: main.filter(t => !rx || topic.some(k => terms(t.s.text).includes(k))).map(t => t.s) };
  const COUNT = { two: 2, three: 3, four: 4, five: 5, six: 6 }, sums = main.filter(t => { const n = /\b(two|three|four|five|six|\d{1,2})(?: [a-z]+)?(?: ?[x×])? $/i.exec(t.s.text.slice(0, t.x.a)); return n && near(t.x.value * (COUNT[n[1].toLowerCase()] ?? +n[1]), q.value, 0.05); });
  if (!same.length && sums.length) return { claim: at, status: 'not-stated', lines: sums.map(t => t.s) };
  if (!same.length && times.some(t => near(t.x.value, q.value, 0.1))) return { claim: at, status: 'not-stated', lines: times.filter(t => near(t.x.value, q.value, 0.1)).map(t => t.s) };
  if (!same.length && main.length) return { claim: at, status: 'different', lines: main.map(t => t.s), label: [...new Set(main.map(t => t.x.shown))].slice(0, 3).join(', '), rx: new RegExp(escapeText(main[0].x.shown), 'i'), time: true };
  return { claim: at, status: 'not-stated', lines: [] };
}
const AMOUNT_AFTER = /^\s*(?:more|less|longer|extra|fewer|shorter|off|of (?:extra )?sleep)\b/i;

export function where(claim, own, all) {
  const m = /\b(?:(?:just|only|for|within|after|over) ){0,2}(?:an?|one|a single|a whole|a full) (day|night|week|month|semester|term|year|hour|minute)s?\b(?: later)?/i.exec(claim);
  const text = s => s.text, city = CITY.exec(claim);
  if (city && !/^(?:The|This|Children|Adults|Students)$/.test(city[1]) && !Object.values(L.COUNTRIES).some(c => word(c, '').test(city[1]))) {
    const at = { start: city.index + city[0].indexOf(city[1]), end: city.index + city[0].indexOf(city[1]) + city[1].length, text: city[1] }, lines = own.filter(s => s.text.includes(city[1])); if (lines.length) return { claim: at, status: 'same', lines };
    const names = new Map(); for (const s of own) for (const x of s.text.matchAll(/\b(?:in|from|of|across) ([A-Z][a-z]{3,})\b/g)) if (!/^(?:Table|Figure|Experiment|Section|Study|Group|Health|University|School|Department|Ethic\w*|Helsinki|Declaration)$/.test(x[1])) names.set(x[1], [...(names.get(x[1]) ?? []), s]);
    const top = [...names].sort((a, b) => b[1].length - a[1].length)[0], known = top && all.filter(s => s.text.includes(top[0])).length >= 3;
    return known && !all.some(s => s.text.includes(city[1])) ? { claim: at, status: 'different', lines: top[1], label: top[0], rx: word(top[0], '') } : { claim: at, status: 'not-stated', lines: [] };
  }
  const often = m && /^an? /i.test(m[0]) && !/\b(?:in|during|about|under|than|nearly|almost)\s*$/i.test(claim.slice(0, m.index)) && /\b(?:\d[\d,.]*|one|two|three|four|five|six|seven|eight|nine|ten|once|twice|times|few|several|many)\b[^,.;]{0,40}$/i.test(claim.slice(0, m.index));
  if (m && !often && !/hours? later/i.test(m[0])) {
    const days = TIME[m[1].toLowerCase()], rx = days === 1 ? /\b(?:one|1|a|single|24)[- ](?:day|night|hours?)\b/i : new RegExp(`\\b(?:one|1|a|an|single)[- ]${m[1]}\\b`, 'i'), lines = own.filter(s => rx.test(s.text));
    return { claim: span(claim, m), status: lines.length ? 'same' : 'not-stated', lines };
  }
  const p = PLACE.exec(claim); if (!p) return null;
  const key = terms(p[0]), stems = key.length ? key : [p[0].toLowerCase()], unit = /^every (\w+)$/i.exec(p[0])?.[1], rhythm = unit && new RegExp(`\\b(?:every|each|per|an?) ${unit}\\b`, 'i'), lines = own.filter(s => stems.every(t => terms(s.text).includes(t)) && (!rhythm || rhythm.test(s.text)));
  return { claim: span(claim, p), status: lines.length ? 'same' : 'not-stated', lines };
}
const PART_WORDS = { half: 50, halves: 50, halved: 50, 'a third': 33.3, 'one third': 33.3, 'two thirds': 66.7, 'a quarter': 25, 'three quarters': 75 };
const LOOSE = /\b(?:about|around|almost|nearly|roughly|over|more than|up to|some)\s*$/i;
/** True for a cut-off such as "50% or more", and for "did not reduce it by more than 50%": the study did not find that number. */
const limit = (text, m) => /^\s*(?:CIs?\b|confidence|credible)/i.test(text.slice(m.index + m[0].length)) || /^[^.;]{0,40}\b(?:was|were|is|are) not (?:supported|confirmed|observed|found|reached)\b/i.test(text.slice(m.index + m[0].length)) || /^\s*\)?\s*(?:or (?:more|less|greater|higher|lower|fewer)|cut-?off|threshold)\b/i.test(text.slice(m.index + m[0].length)) || (/\b(?:more|less|greater|fewer|higher|lower) than\s*$|\bat least\s*$/i.test(text.slice(0, m.index)) && /\b(?:not|no|neither|nor|never|none)\b/i.test(text.slice(0, m.index)));
const RISES = /\b(?:increas\w*|rise|rose|gain\w*|higher|greater|more|improvement)\b/i, DROPS = /\b(?:decreas\w*|reduc\w*|declin\w*|drop\w*|fell|lower\w*|less|fewer)\b/i;
/** Which way a percentage goes: "an increase of 13%", "rose by 13%", "13% lower". Null when the words next to it do not say. */
const turn = w => (RISES.test(w) ? 'up' : DROPS.test(w) ? 'down' : null), TURNS = new RegExp(`${RISES.source}|${DROPS.source}`, 'gi');
const way = (text, a, b) => { const head = text.slice(0, a), by = /\bby(?: (?:about|around|nearly|almost|over|up to|a further))?\s*$/i.test(head), words = by ? head.split(/[.,;:]\s/).pop().slice(-90).match(TURNS) : null, noun = /(\w+) of(?: (?:about|around|nearly|almost|over|up to))?\s*$/i.exec(head)?.[1]; return turn(words?.at(-1) ?? '') ?? turn(noun ?? '') ?? turn(/^\s*(\w+)/.exec(text.slice(b))?.[1] ?? ''); };
export function amount(claim, sentences) {
  const at = m => span(claim, m), stems = terms(claim), overlap = s => terms(s.text).filter(q => stems.includes(q)).length;
  const share = /(?<![\w.-])(\d+(?:\.\d+)?) ?(?:%|per ?cent)/i.exec(claim), words = /(?<!and a |and )\b(halves|halved|half|a third|one third|two thirds|a quarter|three quarters)\b(?! (?:an? )?(?:day|hour|year|time))/i.exec(claim), of = /\b(\d+) (?:out )?of (\d+)\b/i.exec(claim), one = /\bone in (two|three|four|five|six|eight|ten|\d+)\b/i.exec(claim);
  const times = /\b(twice|doubl(?:es?|ed)|tripl(?:es?|ed)|(two|three|four|five|six|ten|\d+(?:\.\d+)?) times)\b/i.exec(claim), gain = /\b(\d+(?:\.\d+)?|two|three|four|five|six|seven|eight|nine|ten) (minutes?|hours?|points?|kg|kilos?|pounds?|cm|mmHg|words?|steps?)(?: (?:more|less|longer|extra|fewer|off|at the median))\b/i.exec(claim);
  const percent = (m, value, tol) => { const goes = way(claim, m.index, m.index + m[0].length), hits = sentences.flatMap(s => [...s.text.matchAll(/(?<![\w.])(\d+(?:\.\d+)?)\s*(?:%|per ?cent\b)/gi)].filter(x => !limit(s.text, x)).map(x => ({ s, off: Math.abs(+x[1] - value), n: overlap(s), goes: way(s.text, x.index, x.index + x[0].length) }))).filter(x => x.off <= tol), near = hits.filter(x => !(goes && x.goes && goes !== x.goes) && (x.n >= (x.s.type === 'abstract' || x.s.type === 'results' ? 1 : 2) || (goes && goes === x.goes && x.s.type === 'abstract'))).sort((a, b) => a.off - b.off || b.n - a.n); const rest = near.length ? [] : sentences.filter(s => /\d\s*(?:%|per ?cent\b)/i.test(s.text) && overlap(s) >= 2).sort((a, b) => overlap(b) - overlap(a)).slice(0, 6); return { claim: at(m), status: near.length ? 'same' : 'not-stated', lines: rest.length ? rest : near.filter(x => x.off - near[0].off < 1e-9).map(x => x.s) }; };
  const ratio = (m, value, tol) => { const near = sentences.filter(s => /\b(?:odds|OR|RR|HR|hazard|relative risk|risk ratio|times (?:as|more|higher|greater))\b/.test(s.text) && [...s.text.matchAll(/(?<![\w.])(\d+\.\d+|\d+)(?![\w%])/g)].some(x => Math.abs(+x[1] - value) <= tol) && overlap(s) >= 1); return { claim: at(m), status: near.length ? 'same' : 'not-stated', lines: near }; };
  if (share) {
    const value = +share[1], places = (share[1].split('.')[1] ?? '').length, exact = Math.min(0.5 * 10 ** -places, value * 0.2) + 1e-6, tol = LOOSE.test(claim.slice(0, share.index)) ? Math.max(exact, Math.min(1.5, value / 10)) : exact;
    if (/^\s*(?:higher|greater|increased|more|lower|less|reduced) (?:odds|risk|likel\w+|chance)/i.test(claim.slice(share.index + share[0].length)) || /\bodds\b/i.test(claim)) { const r = ratio(share, /lower|less|reduced/i.test(claim.slice(share.index)) ? 1 - value / 100 : 1 + value / 100, 0.0051); if (r.status === 'same') return r; }
    return percent(share, value, tol);
  }
  if (of) { const both = sentences.filter(s => new RegExp(`\\b${of[1]}\\b`).test(s.text) && new RegExp(`\\b${of[2]}\\b`).test(s.text)); return both.length ? { claim: at(of), status: 'same', lines: both } : percent(of, 100 * of[1] / of[2], 0.5); }
  if (one) return percent(one, 100 / parseNum(one[1]), 1.5);
  if (words) return percent(words, PART_WORDS[words[1].toLowerCase()], 2);
  if (times) { const value = /twice|doubl/i.test(times[1]) ? 2 : /tripl/i.test(times[1]) ? 3 : parseNum(times[2]); return ratio(times, value, value * 0.06); }
  if (gain) { const rx = new RegExp(`(?<![\\w.])${gain[1]}(?:\\.0)?[\\s-]*${gain[2].slice(0, 3)}`, 'i'), lines = sentences.filter(s => rx.test(s.text) && overlap(s) >= 1); return { claim: at(gain), status: lines.length ? 'same' : 'not-stated', lines }; }
  // Any other number with a word after it: "28.4 BLEU", "7,000 steps". The paper must give the same number near one of the claim's words.
  const plain = /(?<![\w.,*/#-])(?!(?:19|20)\d\d\b)(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(?= [A-Za-z])(?! (?:[ap]\.?m|o'clock|to|or|and|years?|months?|weeks?|days?|hours?|minutes?|%|percent|of)\b)/i.exec(claim);
  if (plain && +plain[1].replace(/,/g, '') > 3) {
    const digits = plain[1].replace(/,/g, ''), rx = new RegExp(`(?<![\\w.,])${digits.length > 3 && !digits.includes('.') ? digits.replace(/\B(?=(?:\d{3})+$)/g, '[, \u2009]?') : escapeText(digits)}(?:\\.0+)?(?![\\w,]*\\d)`), lines = sentences.filter(s => rx.test(s.text) && overlap(s) >= 2);
    return { claim: at(plain), status: lines.length ? 'same' : 'not-stated', lines };
  }
  return null;
}
/** The number of doses. It never says "different". */
export function doses(claim, own) {
  const m = /\b(one|two|three|four|(?:a )?single) (?:[a-z\d.]+ ){0,3}doses?\b/i.exec(claim); if (!m) return null;
  const n = /one|single/i.test(m[1]) ? 1 : parseNum(m[1]), word = ['', '(?:one|1|single)', '(?:two|2)', '(?:three|3)', '(?:four|4)'][n], rx = new RegExp(`\\b${word}[- ](?:[a-z]+ )?doses?\\b`, 'i'), told = own.filter(s => s.type === 'abstract' || s.type === 'methods');
  const lines = told.filter(s => rx.test(s.text)), more = n === 1 && told.some(s => /\b(?:two|three|2|3)[- ](?:[a-z]+ )?doses\b/i.test(s.text));
  return { claim: span(claim, m), status: lines.length && !more ? 'same' : 'not-stated', lines };
}
/** "by practising recall", "who quiz themselves", "when they slept longer" */
export function clause(claim, parsed) {
  const who = /\b(?:who|that) ([^,.]{4,60})/i.exec(claim); if (who && parsed.verb && parsed.verb.start > who.index + 6) { const start = who.index + who[0].indexOf(who[1]), text = claim.slice(start, Math.min(parsed.verb.start, start + who[1].length)).trimEnd(); return { start, end: start + text.length, text }; }
  const m = /\b(?:by|after|when they|while|from|given|giving|taking|took|using|used|wearing|wore|playing|played|went to|reading|on|with|without) ((?:\w+ing|\w+ed|\w+) (?:(?!than|instead|and|or|over|for|in)\w+ ?){1,4})/i.exec(claim); if (!m || TRAIT.test(claim.slice(0, m.index + m[0].indexOf(m[1])))) return null;
  const start = m.index + m[0].indexOf(m[1]), text = (/^[.,]?\d|^%/.test(claim.slice(start + m[1].length)) && /\d$/.test(m[1]) ? m[1].replace(/\s*\S+$/, '') : m[1]).trimEnd(); return !text || /\b(?:year|day|week|month|hour|minute)s?\b/i.test(text) ? null : { start, end: start + text.length, text };
}

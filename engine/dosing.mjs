// How often, by which route, and against which group a treatment was given.
// "Different" needs a study with one schedule or one route for the claim's own treatment. A study with several gives "not confirmed".
import { terms } from './conditions/text.mjs';
import * as L from './conditions/lexicon.mjs';
import { parseNum } from './conditions/numbers.mjs';

const word = (source, flags = 'i') => new RegExp(`(?<![\\w-])(?:${source})(?![\\w])`, flags);
const at = m => ({ start: m.index, end: m.index + m[0].length, text: m[0] });

// ---------- how often ----------
const N = '(?:\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)', PER = '(?: ?[/·] ?| (?:an?|per|each|every|in a|of the) | )', DAY = '(?:days?|daily|d)', WEEK = '(?:weeks?|weekly|wk)', num = s => /^once/i.test(s) ? 1 : /^twice/i.test(s) ? 2 : /^thrice/i.test(s) ? 3 : parseNum(/\d+|[a-z]+/i.exec(s)[0]);
/** Each rule turns its words into a number of times per week. "every" means each day, without a count of times. */
const RATES = [
  // Words that hide a schedule count as another one, so they block a "different".
  ['(?:in |into )?(?:\\w+ )?(?:divided|split) doses|(?:at |with )?(?:breakfast|lunch|morning) and (?:dinner|supper|bedtime)', () => ({ v: NaN })],
  [`${N} (?:[a-z-]+ ){0,3}(?:sessions?|classes|doses|injections?|infusions?|treatments?) (?:over|in|during|within|across|for) (?:an? |the |${N} )?(?:[a-z]+ )?(?:days?|weeks?|months?)`, () => ({ v: NaN })],
  [`(?:once|twice|thrice|${N} times)[- ]?(?:daily|weekly|a day|a week)?,? ?(?:to|or|and|versus|vs\\.?|/) ?(?:once|twice|thrice|${N}[- ]times)[- ]?${PER.replace('| )', '| |-)')}?(?:${DAY}|${WEEK})`, () => ({ v: NaN })],
  [`(${N}) days?${PER}${WEEK}(?:[−⁻-]1)?`, m => num(m[1]) === 7 ? { every: true, v: 7 } : { v: num(m[1]) }],
  [`(once|twice|thrice|${N}(?:[ -](?:to|or)[ -]|[-–])${N}[ -]?(?:times|x|×)|${N}[ -]?(?:times|x|×| (?:(?:\\d+|[a-z]+)[- ](?:min(?:ute)?s?|hours?)[- ])?(?:[a-z]+ ){0,2}(?:sessions?|classes|doses|applications)))[ -]?${PER.replace('| )', '| |-)')}?(${DAY}|${WEEK})(?:[−⁻-]1)?`, m => /\d ?[-–] ?\d| (?:to|or) /.test(m[1]) ? { v: NaN } : { v: num(m[1]) * (/^d/i.test(m[2]) ? 7 : 1) }],
  [`(once|twice|${N} times) (?:an?|per|each|every) month`, m => ({ v: num(m[1]) * 12 / 52.18 })],
  ['every (?:other|second) day|(?:on )?alternate days', () => ({ v: 3.5 })],
  [`(?:every|q) ?(\\d{1,2}|two|three|four|six|eight|twelve)[ -]?(?:h|hours?|hourly)`, m => ({ v: 168 / num(m[1]) })],
  [`every (${N}) (days|weeks|months)`, m => ({ v: (/^d/i.test(m[2]) ? 7 : /^w/i.test(m[2]) ? 1 : 12 / 52.18) / num(m[1]) })],
  ['once-monthly|every month', () => ({ v: 12 / 52.18 })], ['monthly', () => ({ loose: true, v: 12 / 52.18 })],
  ['every other week|every second week|fortnightly|biweekly|bi-weekly', () => ({ v: 0.5 })],
  ['b\\.?i\\.?d\\b\\.?', () => ({ v: 14 })], ['t\\.?i\\.?d\\b\\.?', () => ({ v: 21 })], ['q\\.?i\\.?d\\b\\.?', () => ({ v: 28 })], ['QD|q\\.d\\.|o\\.d\\.', () => ({ v: 7 }), ''],
  ['(?:every |each |in the |the )?morning and (?:in the |the |every |each )?(?:evening|night)', () => ({ v: 14 })],
  ['(?:every|each) (?:single )?(?:day|morning|evening|night)', () => ({ every: true, v: 7 })],
  ['(?:every|each|per|a) week|weekly', () => ({ loose: true, v: 1 })],
  ['daily', () => ({ loose: true, every: true, v: 7 })],
].map(([source, read, flags = 'i']) => ({ rx: word(source, `g${flags}`), read }));
/** "30 minutes a day", "daily life" and "4 mg daily total" are amounts or habits, not a schedule. */
const HABIT = /^ (?:life|living|activit\w+|routines?|functions?|functioning|tasks?|basis|screen|steps?|intake|calor\w+|energy|total|average|mean|diar\w+|records?|symptoms?|pain|stress|mood|use of|number|amount|smok\w+|consumption|percentage)\b/i;
const LOOKED = /\b(?:measur|assess|record|monitor|weigh|check|visit|follow|contact|call|remind|diar|questionnaire|collect|sampl|report|evaluat|review|brush|meal|eat)\w*/i;
export function rates(text) {
  const out = [];
  for (const { rx, read } of RATES) for (const m of text.matchAll(rx)) {
    const s = at(m); if (out.some(o => o.start < s.end && o.end > s.start)) continue;
    const r = read(m); if (r.loose && (HABIT.test(text.slice(s.end)) || /\b(?:total|mean|average|usual|normal)\s*$/i.test(text.slice(0, s.start)))) continue;
    out.push({ ...s, ...r });
  }
  return out;
}
/** "Once a month" and "every 4 weeks" are the same schedule. */
const near = (x, y) => Math.abs(x - y) < (Math.max(x, y) <= 0.5 ? 0.12 : 0.02) * Math.max(x, y);
/** "Every day" fits any schedule of once a day or more. "Twice a day" fits only itself. */
const fits = (mine, theirs) => mine.every ? theirs.v >= 6.9 : near(mine.v, theirs.v) && !theirs.loose;
const OTHER_ARM = /\b(?:usual care|standard care|control(?:s| group| arm)?|CG|background|run-in|washout|previous\w*)\b/i;

/** The claim's treatment words, with the short form that the paper defines for them. */
function treatment(claim, read, all, spot) {
  // The treatment stands on the same side of the main verb as its schedule or route.
  const from = read.before.start, until = read.verb?.start ?? spot.end, side = spot.start < until || !read.verb ? [from, Math.max(until, spot.end)] : [read.verb.end, claim.length], outs = read.outcomes.map(o => o.claim);
  const cut = [spot, ...outs].filter(o => o.start >= side[0] && o.end <= side[1]).sort((a, b) => b.start - a.start).reduce((t, o) => t.slice(0, o.start - side[0]) + ' '.repeat(o.end - o.start) + t.slice(o.end - side[0]), claim.slice(...side)), whole = cut.trim() ? cut : claim.slice(spot.end);
  const text = whole.replace(word(L.HUMAN, 'gi'), ' ').replace(/\b(?:taken|taking|used|using|applied|given|compared|usual|care|placebo|treatments?|therap(?:y|ies)|dos(?:es?|ing)|adding|doing|high|low|daily|weekly|spray|pills?|tablets?|capsules?|cream|ointment|injections?|infusions?)\b/gi, ' '), stems = terms(text);
  const named = text.trim().split(/\s+/).filter(w => w.length > 3).slice(0, 2).map(w => w.replace(/[^\w-]/g, '')).join('\\s+'), short = named && all.map(s => new RegExp(`${named}[\\w\\s-]{0,24}\\(([A-Z][A-Za-z0-9-]{1,7})\\b`, 'i').exec(s.text)?.[1]).find(Boolean);
  const abbr = short ? word(short, '') : null, last = t => Math.max(-1, ...stems.map(k => t.toLowerCase().lastIndexOf(k.slice(0, 6))), ...(abbr ? [...t.matchAll(new RegExp(abbr.source, 'g'))].map(m => m.index) : []));
  return { stems, last, in: t => abbr?.test(t) || (stems.length > 0 && stems.filter(k => terms(t).includes(k)).length >= Math.ceil(stems.length / 2)) };
}

const BESIDE = /\b(?:visits?|medications?|concomitant|average|follow-?up|assessments?|questionnaires?)\b/i;
export function schedule(claim, own, all, read) {
  const [mine, more] = rates(claim).filter(r => !Number.isNaN(r.v)); if (!mine || more) return null;
  if (mine.loose && !mine.every && !/weekly|monthly/i.test(mine.text)) return null; // "a week" alone is often a length of time
  if (/\b(?:hours?|hrs?|minutes?|min|cups?|glasses|grams?|g|mg|steps|servings?|portions?|cigarettes|drinks|times (?:more|less|as)|litres?|liters?)\s*$/i.test(claim.slice(0, mine.start))) return null;
  const drug = treatment(claim, read, all, mine), claimed = { claim: { start: mine.start, end: mine.end, text: mine.text } };
  const ids = new Set(own.map(s => s.id)), told = own.filter(s => s.type !== 'discussion' && s.type !== 'intro').flatMap(s => rates(s.text).map(r => ({ s, r }))).filter(x => !x.r.loose || !LOOKED.test(x.s.text));
  const given = told.filter(x => !LOOKED.test(x.s.text.slice(Math.max(0, x.r.start - 45), x.r.start))), // Study visits and other medicines have their own rhythm. They say nothing about this treatment.
  firm = given.filter(x => !x.r.loose && (drug.in(x.s.text) || !BESIDE.test(x.s.text))), kinds = [...new Set(firm.map(x => Number.isNaN(x.r.v) ? -1 : +x.r.v.toFixed(2)))];
  // With several schedules, the claim's treatment must stand right in front of its own schedule.
  const tied = x => { const before = x.s.text.slice(0, x.r.start), last = Math.max(0, ...rates(before).map(r => r.end)); return drug.in(before.slice(last)) || drug.in(x.s.text.slice(x.r.end, x.r.end + 40).split(/[,;.]/)[0]); };
  const same = given.filter(x => (fits(mine, x.r) || (/weekly|monthly|(?:every|each) week/i.test(x.r.text) && near(mine.v, x.r.v) && tied(x))) && (kinds.length <= 1 ? drug.in(x.s.text) || x.s.type === 'abstract' : tied(x)));
  if (same.length) return { ...claimed, status: 'same', lines: same.map(x => x.s) };
  const open = { ...claimed, status: 'not-stated', lines: firm.filter(x => drug.in(x.s.text)).map(x => x.s).slice(0, 4) };
  if (kinds.length !== 1 || !(kinds[0] > 0) || all.some(s => (ids.has(s.id) || drug.in(s.text) || /\b(?:our|this|present)\b/i.test(s.text)) && rates(s.text).some(r => (fits(mine, r) || near(mine.v, r.v)) && !(r.loose && LOOKED.test(s.text)) && !(r.every && !drug.in(s.text) && BESIDE.test(s.text))))) return mine.every && !open.lines.length ? null : open;
  // "Daily" is loose for five or six days a week.
  if (mine.every && kinds[0] > 4) return open;
  // The paper's own "daily" for the treatment does not say how many times a day.
  if (!mine.every && given.some(x => x.r.loose && x.r.every && !near(kinds[0], 7) && drug.in(x.s.text))) return open;
  // "Aspirin and metformin 500 mg twice daily": the schedule belongs to the second medicine.
  const second = x => { const before = x.s.text.slice(0, x.r.start), i = drug.last(before); return i >= 0 && /\b(?:and|plus|with|alongside)\b[^.;]*\d ?(?:mg|g|µg|μg|mcg|IU|m[lL])\b/.test(before.slice(i)); };
  const other = firm.filter(x => tied(x) && !second(x) && !OTHER_ARM.test(x.s.text.slice(Math.max(0, x.r.start - 60), x.r.start)));
  if (!other.some(x => x.s.type === 'abstract') && new Set(other.map(x => x.s)).size < 2) return open;
  return { ...claimed, status: 'different', lines: other.map(x => x.s), label: other[0].r.text };
}

// ---------- by which route ----------
const NOT_ORAL = '(?! (?:mucos\\w+|hygiene|health|cancer|cavity|carcinoma|squamous|micro\\w+|bacteria|ulcers?|lichen|surger\\w+|surgical|lesions?|reading|exams?|examination|presentations?|language|history|temperature|glucose|toxicity|contracept\\w+|cortico\\w+|steroids?|prednis\\w+|antidiab\\w+|hypoglyc\\w+|glucose-lowering|antibiotics?|anticoag\\w+|intake|food|feeding|candid\\w+|swabs?|and written|or written|consent|informed|assent|radiation|epitheli\\w+|tissue|complications?|function|pain|symptoms?|disease|submucous))';
const ROUTES = {
  oral: `oral(?:ly)?${NOT_ORAL}|by mouth|per os|p\\.o\\.|gavage|(?<!\\b(?:on|or|and|a) (?:a |an |the )?|laptop |phone |computer |vaginal |rectal )tablets?(?! (?:computers?|devices?|screens?|apps?))|pills?|(?<!\\b(?:inhal\\w+|vaginal|rectal) )capsules?(?! (?:for|by|via) inhal)|lozenges?|caplets?|softgels?|swallow(?:ed|ing)`,
  injected: 'inject(?:ed|ions?|ing|able)|intravenous(?:ly)?|subcutaneous(?:ly)?|intramuscular(?:ly)?|intraperitoneal(?:ly)?|intradermal(?:ly)?|i\\.v\\.|s\\.c\\.|i\\.m\\.|i\\.p\\.|infus(?:ed|ions?)',
  inhaled: 'inhal(?:ed|ers?|ation|ing)|nebuli[sz]\\w+',
  topical: 'topical(?:ly)?|(?<!ice )creams?|ointments?|transdermal(?:ly)?|skin patch(?:es)?',
  nasal: 'intranasal(?:ly)?|nasal(?:ly)?(?= (?:sprays?|drops?|deliver\\w+|administ\\w+|insulin|oxytocin))|nasal sprays?|nostrils?',
};
const SHORT = /(?<![\w-])(?<!(?:[Pp]hase|[Ss]tage|[Gg]rade|[Tt]ype|[Cc]lass|[Gg]roup|[Ff]actor|and|or|to) )(?:IV|SC)(?![\w])/;
const routes = Object.entries(ROUTES).map(([k, s]) => ({ k, rx: word(s), find: t => word(s).exec(t)?.[0] ?? (k === 'injected' ? SHORT.exec(t)?.[0] : undefined) }));
const NEEDLE = /\b(?:intravenous|subcutaneous|intramuscular|intraperitoneal|intradermal)/i;
/** Blood draws, contrast agents and anaesthesia use a needle in nearly every trial. They are not the treatment. */
const ASIDE = /\b(?:contrast|blood (?:sample|draw|collection)|an(?:a)?esthe\w+|excluded|exclusion|ineligible|prohibited|rescue)\b/i;
/** Other words for a route. They confirm nothing, but they block a "different". */
const HINT = { oral: /\b(?:tablets?|capsules?|syrup|sachets?|(?<!dry )powder|drinks?|drank|diet\w*|ingest\w*|chew\w*|gumm(?:y|ies)|supplementation)\b/i, injected: /\b(?:vaccin\w*|inoculat\w*|bolus|drip|shots?|jabs?|needles?|parenteral\w*)\b/i, inhaled: /\b(?:aerosol\w*|puffs?|vap(?:ing|or|our)\w*|breath\w*)\b/i, topical: /\b(?:gels?|lotions?|patch(?:es)?|skin|rubbed|applied to|eye ?drops|mouth(?:wash|rinse))\b/i, nasal: /\b(?:nose|sniff\w*|nasal)\b/i };
/** Lay words mix these up: "inhaled oxytocin" is often a nasal spray, and a nasal spray is also topical. */
const CLOSE = ['inhaled', 'topical', 'nasal'], JOIN = /[,;]|\b(?:and|or|plus|with|versus|vs|than|after|before)\b/i;
export function route(claim, own, all, read) {
  const mine = routes.map(r => ({ ...r, m: r.rx.exec(claim) })).filter(r => r.m); if (mine.length !== 1) return null;
  const [{ k, m, find }] = mine, claimed = { claim: at(m) }, drug = treatment(claim, read, all, claimed.claim), said = own.filter(s => find(s.text));
  const exact = NEEDLE.exec(m[0])?.[0], fine = s => !exact || new RegExp(exact, 'i').test(s.text);
  const hit = said.filter(s => fine(s) && drug.in(s.text)); if (hit.length) return { ...claimed, status: 'same', lines: hit };
  const open = { ...claimed, status: 'not-stated', lines: [] };
  if (!drug.stems.length || said.length || own.some(s => HINT[k].test(s.text) && drug.in(s.text)) || all.some(s => find(s.text) && drug.in(s.text)) || own.some(s => /\bdouble-dummy\b/i.test(s.text))) return open;
  // "Aspirin and intravenous alteplase": the route must stand next to the treatment itself.
  const beside = (text, r) => [...text.matchAll(new RegExp(r.rx.source, 'gi'))].some(m => drug.in(text.slice(m.index + m[0].length, m.index + m[0].length + 45).split(JOIN)[0]) || drug.in(text.slice(Math.max(0, m.index - 60), m.index).split(JOIN).pop()));
  const rest = routes.filter(r => r.k !== k).map(r => ({ ...r, s: own.filter(s => r.find(s.text) && drug.in(s.text) && !ASIDE.test(s.text)) })).filter(r => r.s.length);
  if (rest.length !== 1 || (CLOSE.includes(k) && CLOSE.includes(rest[0].k)) || !rest[0].s.some(s => beside(s.text, rest[0])) || !(rest[0].s.some(s => s.type === 'abstract') && rest[0].s.length >= 2)) return open;
  return { ...claimed, status: 'different', lines: rest[0].s, label: rest[0].find(rest[0].s[0].text) };
}

// ---------- against which group ----------
const INERT = /\b(?:placebo\w*|sham|vehicle|saline|dummy|mock|inert|inactive|blank)\b/i, CARE = /\b(?:usual[- ]care|standard[- ](?:of[- ])?care|standard (?:treatment|therapy|medical)|routine care|treatment as usual|care as usual|conventional (?:care|treatment|therapy)|wait(?:ing)?[- ]?list\w*|no[- ](?:treatment|intervention)|active[- ](?:control\w*|comparator)|best supportive care)\b/i;
const VERSUS = /\b(?:compared (?:with|to)|versus|vs\.?|than(?: with| on)?|against)\s+(?:an? |the )?(placebo|sham|dummy pills?|usual care|standard care|standard of care|treatment as usual|no treatment)\b/i;
const NAMES_GROUP = '(?:randomi[sz]\\w+|assign\\w+|allocat\\w+|receiv\\w+|control(?:led)? group|compar\\w+|versus|vs\\.?|or)';
/** A sentence of the study that names another kind of comparison group than the claim. It only asks the reader to look. */
export function rival(claim, own, all) {
  const m = VERSUS.exec(claim); if (!m) return null; const inert = INERT.test(m[1]), [mine, other] = inert ? [INERT, CARE] : [CARE, INERT]; if (all.some(s => mine.test(s.text))) return null;
  const rx = new RegExp(`\\b${NAMES_GROUP}\\b[^.;]{0,120}${other.source}|${inert ? 'active-controlled' : 'placebo-controlled'}`, 'i');
  return own.find(s => (s.type === 'abstract' || s.type === 'methods') && !ASIDE.test(s.text) && rx.test(s.text)) ?? null;
}

// One check: rules decide each condition, models choose the exact words to show, and every quote stays word for word.
import { checkConditions } from './conditions/engine.mjs';
import { annotate, quoteOf, terms } from './conditions/text.mjs';
import * as L from './conditions/lexicon.mjs';
import { acidity, count, country, crowd, figure, kind, measured, trim, unseen, when } from './fields.mjs';
import { findClosest } from './closest.mjs';
import { readClaim } from './claim-reader.mjs';
import CLOSEST from './closest.weights.json' with { type: 'json' };
import { route, schedule } from './dosing.mjs';
import { doses, narrowed, agent, amount, clause, design, length, exposure, notes, outcome, parse, people, phrase, where as place, word, reported, saysAll, changed, measuredAs, illness, unnamed } from './reader.mjs';

const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const YOU = /\b(?:(?:cells|neurons|bacteria) in your \w+|[Yy]our (?:eyes|brain|heart|body|gut|skin|bones|muscles|lungs|teeth|liver|joints|blood|life|risk|memory|grades)|[Yy]ou)\b/;
const SOMEONE = new RegExp(`(?<![\\w-])(?:${L.HUMAN}|males?|females?|graders?|mice|rats|cells?|undergraduates?)(?![\\w])`, 'i');

/** The study's own text. The introduction and discussion mostly describe other people's work. */
export function ownText(sections) {
  const prose = sections.filter(s => s.kind !== 'table' && s.kind !== 'figure'), typed = prose.some(s => s.type === 'methods') || prose.some(s => s.type === 'results');
  const short = prose.reduce((n, s) => n + s.sentences.length, 0) < 45, used = typed ? prose.filter(s => s.type !== 'intro' && s.type !== 'discussion') : prose;
  const read = (list, sink) => { let text = ''; for (const section of list) { if (section.title) text += `\n## ${section.title}\n\n`; for (const s of section.sentences) { sink.push({ a: text.length, b: text.length + s.text.length, id: s.id, text: s.text, section: section.title, type: typed || section.type === 'abstract' ? section.type : short ? 'abstract' : 'methods' }); text += s.text + ' '; } text += '\n'; } return text; };
  const at = [], all = [], text = read(used, at); read(prose, all);
  const marks = annotate(text); let i = 0;
  for (const s of at) { while (i < marks.length - 1 && marks[i].b <= s.a) i++; s.prior = !!marks[i]?.prior && !(s.type === 'abstract' && /\bestimated\b/i.test(s.text) && /\d/.test(s.text) && !/\bet al\b|\bprevious|\b(?:have|has) (?:been )?(?:shown|reported|found|suggested)\b|\bworldwide\b/i.test(s.text)); }
  return { text, at, all, own: at.filter(s => !s.prior) };
}

/** Finds the claim's own words for a condition that the word lists matched. */
function claimSpan(claim, label, source) {
  const hit = (source && word(source).exec(claim)) || (label && new RegExp(escape(label), 'i').exec(claim));
  return hit ? { start: hit.index, end: hit.index + hit[0].length, text: hit[0] } : null;
}
/** A quote can cover two sentences. The one that holds the paper's own words is the proof. */
const located = (at, quote, words) => { const list = quote ? at.filter(x => quote.a < x.b && quote.b > x.a) : [], want = words?.split(', ')[0], s = (want && list.find(x => x.text.includes(want))) || list[0]; return s ? { s, text: s.text.slice(Math.max(0, quote.a - s.a), Math.min(s.text.length, quote.b - s.a)) } : null; };
const cite = (s, quote = s.text) => ({ quote: quote.length > 420 ? quoteOf(s.text, { a: 0, b: s.text.length }).text : quote, sentenceId: s.id, section: s.section });

export async function check({ claim, sections }, models, onProgress = () => {}) {
  const t0 = performance.now(), { text, at, all, own } = ownText(sections), total = 6; let done = 0;
  const step = () => onProgress({ step: 'compare', done: ++done, total });
  onProgress({ step: 'rank', done: 0, total: at.length });
  const human = SOMEONE.test(claim.replace(YOU, ' ')) ? null : YOU.exec(claim), asked = unnamed(human ? claim.replace(YOU, 'people') : claim);
  const base = await checkConditions({ claim: asked, paper: text });
  // The ranker never changes a status here, only the sentence to show. So it runs when a shown row needs that sentence, always with the same full list: 8-bit scores move when a batch changes.
  let ranks; const pick = async of => { ranks ??= checkConditions({ claim: asked, paper: text, models }).then(r => Object.fromEntries(r.rows.map(x => [x.condition, x]))); const spot = located(at, ...of(await ranks)); return spot ? [spot.s] : []; };
  // An open row gets its sentence from the finder at the end, so the models do not look for one before that.
  const shown = async part => { if (!part || (part.status === 'not-stated' && own.length && models?.rank)) return false; if (part.pick) part.lines = await pick(part.pick); return part.lines.length > 0; };
  const ranked = performance.now(); step();
  const old = Object.fromEntries(base.rows.map(r => [r.condition, r])), read = parse(claim);
  const ask = async (question, lines, ok, max = 95) => {
    const pool = lines.slice(0, 8); if (!pool.length) return null;
    const answers = models?.qaAll ? await models.qaAll(pool.map(s => [question, s.text])) : [];
    const best = answers.map((a, i) => ({ ...a, s: pool[i], margin: a.score - a.none + (pool[i].type === 'abstract' ? 1 : 0) + (/\d/.test(a.text) ? 1.5 : 0) })).filter(a => a.text && a.text.length <= max && a.margin > 0 && ok(a.text)).sort((x, y) => y.margin - x.margin)[0];
    return best ? cite(best.s, best.text) : null;
  };
  const closest = async (query, lines) => {
    if (!lines.length) return null; if (lines.length === 1 || !models?.rank) return cite(lines[0]);
    const pool = lines.slice(0, 24), scores = await models.rank(pool.map(s => [query, s.text]));
    return cite(pool[scores.map((v, i) => [v + (pool[i].type === 'abstract' ? 1 : 0) - (WEAK.test(pool[i].text) ? 4 : 0), i]).sort((a, b) => b[0] - a[0])[0][1]]);
  };

  // When no word list fits, the question model reads the claim itself.
  const tell = async question => { const [a] = await models?.qaAll?.([[question, claim]]) ?? []; if (!a?.text || a.score - a.none < 0 || a.text.length > claim.length * 0.7) return null; const start = claim.indexOf(a.text); return start < 0 ? null : { start, end: start + a.text.length, text: a.text }; };

  // Who or what
  const parts = [], group = people(claim, own), ai = agent(claim, own, all), who = old.who;
  const whoSpan = claimSpan(claim, who.claim, L.GROUPS[who.claim] ?? L.ORGANISMS[who.claim]) ?? (human && { start: human.index, end: human.index + human[0].length, text: human[0] }) ?? (who.claim === 'people' ? claimSpan(claim, '', L.HUMAN) : null);
  if (ai) parts.push({ ...ai, ai: true });
  if (who.side !== 'claim' && whoSpan && !who.soft && !(ai && who.status !== 'different')) {
    // Kinds of people are compared by age and sex below. This rule decides people against animals, cells and data.
    const species = who.status !== 'different' || !L.GROUPS[who.claim] || !L.GROUPS[who.paper];
    const spot = located(at, who.quote);
    // "You" only names a group when the study was not done in people.
    if (species && !(human && who.status !== 'different') && !(group.found.length && who.status !== 'different')) parts.push({ claim: whoSpan, status: who.status === 'not_stated' || (who.status === 'same' && !named(whoSpan.text, own)) ? 'not-stated' : who.status, lines: spot ? [spot.s] : [], label: who.paper, pick: r => [r.who.quote] });
  }
  parts.push(...group.found);
  // A dish is not a patient: the claim names people, the study names no participants and calls itself in vitro.
  const dish = !group.lines.length && SOMEONE.test(claim) && !/\b(?:cells?|embryos?|zygotes?|oocytes?|sperm|tissues?|organoids?)\b/i.test(claim) && at.filter(s => s.type === 'abstract' && /\bin vitro\b|\bcell culture\b|\bcell lines?\b/i.test(s.text));
  if (dish?.length && !parts.some(p => p.status !== 'not-stated')) { const put = claimSpan(claim, '', L.HUMAN); if (put) { parts.length = 0; parts.push({ claim: put, status: 'different', lines: dish, label: 'cells in a dish' }); } }
  const size = (old.setting.details ?? []).find(d => /^sample size/.test(d.why) && d.claim);
  if (size) { const spot = located(at, size.quote), put = claimSpan(claim, size.claim); if (put) parts.push({ claim: put, status: size.status === 'not_stated' ? 'not-stated' : size.status, lines: spot ? [spot.s] : [], label: size.paper, count: true, pick: r => [r.setting.details[old.setting.details.indexOf(size)].quote] }); }
  const many = !size && count(claim, own, all), metal = kind(claim, 'population', own, all);
  if (many) parts.push(many);
  const whole = size?.status === 'not_stated' && crowd(claim, own, all); if (whole) { const i = parts.findIndex(p => p.count); parts[i < 0 ? parts.length : i] = whole; }
  if (metal && !parts.length) parts.push(metal);
  let lead = worst(parts); const less = lead?.status === 'same' && !lead.ai && !lead.count && narrowed(claim, lead.claim, group, own, all); if (less) lead = { claim: less.claim, status: 'not-stated', lines: less.lines.length ? less.lines : lead.lines };
  const population = row('population', lead);
  if (await shown(lead)) {
    const fits = lead.rx ? t => lead.rx.test(t) : t => SOMEONE.test(t) && (!lead.count || t.includes(lead.label)) && (!lead.shows || lead.shows(t) || !OTHERS.test(t));
    const lines = [...lead.lines].sort((a, b) => weigh(b) - weigh(a));
    population.paper = await ask(lead.ai ? 'What system was tested?' : 'Who or what took part in the study?', lines, fits) ?? cite(lines[0]);
    if (lead.status === 'different') population.why = lead.count ? `The claim says ${lead.claim.text}. The paper reports ${lead.label}.` : `The claim says ${lead.claim.text}. The study's own participants were ${lead.label}.`;
    if (lead.status === 'different' && !lead.kinds && !lead.count) population.why = `The claim says ${lead.claim.text}. The study used ${lead.label.replace(/^mouse$/i, 'mice').replace(/^(?:rat|rabbit|pig|dog|cat|monkey|hamster)$/i, '$&s')}.`;
  }
  step();

  // Method
  // "Tablets" that name a route are not the everyday word for a screen.
  const way = route(claim, own, all, read); if (way) read.exposures = read.exposures.filter(x => !overlap(x.claim, way.claim));
  let did = design(claim, own) ?? exposure(read, claim, own, all);
  if (!did || (did.status === 'not-stated' && !read.exposures.length)) { const free = t => t && !read.outcomes.some(o => o.claim.start < t.end && o.claim.end > t.start) ? t : null, told = free(clause(claim, read)) ?? free(await tell('What causes the effect?')); if (told && !(population.claim && told.start < population.claim.end && told.end > population.claim.start)) did = phrase(told, own) ?? did; }
  const sort = kind(claim, 'method', own, all); if (sort && (sort.status === 'different' || did?.status !== 'same' || (sort.status !== 'same' && overlap(sort.claim, did.claim)))) did = sort;
  // The other words of a phrase do not confirm a word that the paper never uses.
  if (did?.status === 'same' && !did.rx && !design(claim, own) && unseen(did.claim.text, all)) did = { claim: did.claim, status: 'not-stated', lines: [] };
  const tag = did?.status === 'same' && narrowed(claim, did.claim, null, own, all); if (tag) did = { claim: tag.claim, status: 'not-stated', lines: did.lines };
  const method = row('method', did);
  if (await shown(did)) { method.paper = await closest(`${did.claim.text}: what the study did`, did.lines.filter(s => !ADVICE.test(s.text)).length ? did.lines.filter(s => !ADVICE.test(s.text)) : did.lines); if (did.status === 'different') method.why = `The claim is about ${did.claim.text}. The study is about ${did.label}.`; }
  step();

  // Setting: dose, duration, temperature or place. Every stated part must be found before the row says "same".
  const topic = terms(claim).filter(t => !/^\d/.test(t)), found = [];
  // "Five days a week" is a schedule. Its words must not count again as a length of time or as a value.
  const often = schedule(claim, own, all, read), rest = often ? claim.slice(0, often.claim.start) + ' '.repeat(often.claim.text.length) + claim.slice(often.claim.end) : claim;
  for (const x of [often, length(rest, own, topic, read.exposures[0]?.rx), place(rest, own, all), doses(rest, own), way?.status === 'not-stated' ? null : way]) if (x && !found.some(f => f.claim.start < x.claim.end && f.claim.end > x.claim.start)) found.push(x);
  for (const d of (old.setting.details ?? []).filter(d => !/^(?:sample size|duration|route)/.test(d.why) && d.claim)) { const put = claimSpan(claim, d.claim, L.COUNTRIES[d.claim]), spot = located(at, d.quote, d.paper); if (put && d.status === 'same' && NATION.test(put.text) && !all.some(s => new RegExp(`\\b${put.text.slice(0, 5)}`).test(s.text))) d.status = 'not_stated'; if (put && !found.some(f => f.claim.start < put.end && f.claim.end > put.start)) found.push({ claim: put, status: d.status === 'not_stated' ? 'not-stated' : d.status, lines: spot ? [spot.s] : [], label: d.paper, pick: r => [r.setting.details[old.setting.details.indexOf(d)].quote, d.paper] }); }
  for (const x of [when(claim, own, all), acidity(claim, own), kind(claim, 'setting', own, all)]) if (x && !found.some(f => overlap(f.claim, x.claim))) found.push({ ...x, rx: null });
  const land = country(claim, all); if (land) { const i = found.findIndex(f => overlap(f.claim, land.claim)); land.rx = null; if (i < 0) found.push(land); else if (found[i].status === 'not-stated') found[i] = land; }
  if (!found.length && way) found.push(way);
  if (method.claim && !did.sure) for (const f of found) method.claim = trim(method.claim, f.claim);
  // "240 German students": a different place keeps its own row, and the group keeps the other words.
  if (population.claim && population.status !== 'different') for (const f of found) if (f.status === 'different') population.claim = trim(population.claim, f.claim);
  const clear = found.filter(f => !population.claim || !overlap(f.claim, population.claim)), spotted = worst(clear.length ? clear : found), setting = row('setting', spotted);
  if (await shown(spotted)) {
    setting.paper = (spotted.rx && await ask(spotted.time ? 'How long did it last?' : 'Where was the study done?', spotted.lines, t => spotted.rx.test(t))) ?? await closest(`${spotted.claim.text} ${claim}`, spotted.lines);
    if (spotted.status === 'different') setting.why = `The claim says ${spotted.claim.text}. The paper gives ${spotted.label}.`;
  }
  step();

  // Measure
  let what = outcome(read, own, all, claim);
  const exact = kind(claim, 'measure', own, all); if (exact) what = exact;
  what ??= measured(claim, own);
  const put = (!what || what.status === 'not-stated') && changed(claim), sure = put && measuredAs(put, own); if (sure) what = sure;
  if (!what) { const told = put || await tell('What outcome changed?'); if (told) what = phrase(told, own); }
  const measure = row('measure', what);
  if (await shown(what)) {
    if (what.status === 'different') { measure.paper = await ask('What was measured or recorded?', what.lines, t => what.rx.test(t)) ?? await closest('what the study measured', what.lines); measure.why = `The claim says ${what.claim.text}. We found no test of that in the study's own methods or results.`; }
    else measure.paper = await closest(claim, what.lines);
  }
  step();

  // Value: a percentage, or a word such as "half"
  const numbers = at.filter(s => !s.prior).concat(tableLines(sections)), sum = result(amount(rest, numbers), figure(claim, numbers)), value = row('value', sum);
  // A number keeps its own row. The method keeps the words around it.
  if (method.claim && value.claim && !did?.sure) method.claim = trim(method.claim, value.claim);
  if (measure.claim && value.claim && !what?.rx) measure.claim = trim(measure.claim, value.claim);
  if (await shown(sum)) value.paper = await closest(claim, sum.lines);
  step();

  const rows = [population, method, setting, measure, value];
  // The study's own finding, nearly word for word, cannot differ from the study.
  const told = rows.some(r => r.status === 'different') ? reported(claim, own) : [];
  for (const r of rows) if (r.status === 'different') { const hit = told.find(x => saysAll(x, r.claim.text)); if (hit) { r.status = 'same'; r.paper = cite(hit.s); r.why = ''; } }
  // A group with an illness that the study never names is not the study's group.
  const ill = population.status === 'same' ? illness(claim, own) : null;
  if (ill) { population.status = 'not-stated'; population.claim = { start: ill.start, end: ill.end, text: ill.text }; population.paper = null; population.why = `We did not find “${ill.words}” in the study's own text.`; for (const r of rows) if (r !== population && r.claim && overlap(r.claim, population.claim)) { r.claim = null; r.paper = null; r.status = 'not-stated'; r.why = ''; } }
  // One claim word belongs to one condition.
  const taken = []; for (const r of rows) { if (!r.claim) continue; if (taken.some(t => t.start < r.claim.end && t.end > r.claim.start)) { r.claim = null; r.paper = null; r.status = 'not-stated'; r.why = ''; } else taken.push(r.claim); }
  // A condition that the word lists did not read: the question model names the claim's own words. The row stays "not confirmed".
  const more = await readClaim(claim, rows, models?.qaAll); for (const r of rows) if (!r.claim && more[r.key]) { r.claim = more[r.key]; r.asked = true; }
  // For an open row, a small trained model picks the study's own sentence that a reader should look at. It never sets a status.
  for (const r of rows) if (r.claim && r.status === 'not-stated') { const c = await findClosest({ key: r.key, words: r.claim.text, claim, own }, models?.rank, r.asked ? { ...CLOSEST, pool: 8 } : CLOSEST), s = c && own.find(x => x.id === c.sentenceId); if (s) r.paper = cite(s); }
  return { rows, notes: notes(claim, own, all), stance: null, sentences: at.length, ms: { rank: ranked - t0, compare: performance.now() - ranked, total: performance.now() - t0 } };
}
/** Parts of the United Kingdom. The word list holds them as one country. */
const NATION = /^(?:England|English|Scotland|Scottish|Wales|Welsh)$/;
/** Table rows as sentences, so a number in a table can confirm a value. */
const tableLines = sections => sections.filter(s => s.kind === 'table').flatMap(t => t.sentences.map(s => ({ id: s.id, text: s.text, section: t.title, type: 'results' })));
/** People around the participants. Their words must not stand as proof for the participants themselves. */
const OTHERS = /\b(?:parents?|guardians?|mothers?|fathers?|caregivers?|teachers?|clinicians?|experimenters?)\b/i;
const ADVICE = /\b(?:should|must|urge|recommend\w*|future|suggest\w*)\b/i;
/** True of the text, but no proof of what the study did. */
const WEAK = /\b(?:excluded|exclusion criteria|we searched|evidence before this study|(?:is|are) defined as)\b/i;
/** A number with its unit says more than the bare number. */
const result = (plain, unit) => (!plain || (unit && /^[\d.,]+$/.test(plain.claim.text) && overlap(plain.claim, unit.claim)) ? unit ?? plain : plain);
const overlap = (a, b) => a.start < b.end && a.end > b.start;
const weigh = s => (WEAK.test(s.text) ? -4 : 0) + (/\d/.test(s.text) ? 2 : 0) + (s.type === 'abstract' ? 2 : 0) + (/\b(?:recruit|enrol|took part|participated|randomi|were included)\w*/i.test(s.text) ? 1 : 0);
const worst = list => list.find(p => p.status === 'different') ?? list.find(p => p.status === 'not-stated') ?? list[0];
const row = (key, part) => ({ key, claim: part?.claim ?? null, paper: null, status: part?.status ?? 'not-stated', why: '' });

/** 'Some people took part' does not confirm a named group such as nurses or soldiers: the paper must use the word. */
const BROAD = /^(?:patients?|participants?|people|persons?|humans?|volunteers?|respondents?|mice|rats|cells?)$/i;
const named = (group, own) => BROAD.test(group) || own.some(s => new RegExp(`\\b${escape(group.split(' ').pop().replace(/s$/i, ''))}s?\\b`, 'i').test(s.text));

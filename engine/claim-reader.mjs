// Finds the claim's own words for a condition that the word lists did not read. The question model reads the one sentence of the claim; a few grammar rules check the shape of its answer.
// It only names words of the claim. It never sets a status: such a row stays "not confirmed" and the reader compares by eye.

/** Questions for each condition, each with the least lead over "no answer". The claim is one sentence, so all questions go to the model together. */
export const ASK = {
  population: [['Which group is this about?', -4], ['Who had this result?', -4], ['Who was affected?', -4]],
  method: [['What causes the effect?', -3], ['What did they do, take or use?', 3], ['How was it tested?', 6]],
  setting: [['Where, when, or for how long did this happen?', 0.5]],
  measure: [['What was the effect?', -3], ['What outcome, score, or effect was measured?', -3], ['What did it do?', 3]],
  value: [['What percentage or number was reported?', -3], ['By how much?', -3]],
};
const ORDER = ['population', 'setting', 'method', 'measure', 'value'];
/** The longest answer in words. A longer one is most of the claim, and says nothing about one condition. */
const LONGEST = 8;
/** Many claims name no group, and the model then points at some other noun. So two questions must agree on the group, and one of them must be sure. */
const SURE = 0.5, SHORT = 6;

const PLACE = 'in|at|on|during|for|after|within|over|across|throughout|inside|outside|near|under|before|between|since|until|along|around|aboard|beneath|above|below|from|off';
const LEAD = new RegExp(`(?:^|\\s)((?:${PLACE})\\s+(?:(?:the|a|an|just|only|about|around|nearly|almost|over|under|at least|up to|more than|less than)\\s+)*)$`, 'i');
const STARTS = new RegExp(`^(?:${PLACE})\\s`, 'i');
const EDGE = 'a|an|the|and|or|but|of|to|with|by|via|through|into|onto|than|that|which|who|is|are|was|were|be|been|has|have|had|as|their|its|his|her|it|they|them|these|those|this|not|so|then';
const HEAD = new RegExp(`^(?:[\\s,;:.()'"“”‘’–—-]+|(?:${EDGE})(?=[\\s,;:.]))+`, 'i'), KEPT = /^[\s,;:.()"“”–—-]+/, TAIL = new RegExp(`(?:[\\s,;:.("“”–—-]+(?:(?:${EDGE}|${PLACE})(?=[\\s,;:.]|$))?)+$`, 'i');
const COMMON = new Set(`${EDGE}|${PLACE}|what|some|any|all|more|most|less|much|many|such|very|also|only|just|can|could|may|might|will|would|did|does|do|people|things|we|you|i|he|she|when|where|how|there|here|other|others`.split('|'));
const content = text => (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) ?? []).filter(w => !COMMON.has(w.toLowerCase()) && (w.length > 1 || /\d/.test(w)));
const words = text => text.trim().split(/\s+/).length;
const overlap = (a, b) => a.start < b.end && a.end > b.start;

const make = (claim, start, end, edge = HEAD) => {
  while (end < claim.length && /[\p{L}\p{N}]/u.test(claim[end]) && /[\p{L}\p{N}]/u.test(claim[end - 1])) end++;
  if (/^['’]s\b/.test(claim.slice(start))) start += 2; else while (start > 0 && /[\p{L}\p{N}]/u.test(claim[start]) && /[\p{L}\p{N}'’-]/u.test(claim[start - 1])) start--;
  let text = claim.slice(start, end); const head = edge.exec(text)?.[0].length ?? 0; start += head; text = text.slice(head).replace(TAIL, '');
  return text && content(text).length ? { start, end: start + text.length, text } : null;
};
/** A cut inside a name leaves half a name: "National Disability" of "National Disability Survey". A small word or a comma must stand at the cut. */
const OPENS = new RegExp(`^[\\s,;:.()]*(?:[,;:.(]|(?:${EDGE}|${PLACE})\\s)`, 'i'), CLOSES = new RegExp(`(?:[,;:.)]|\\s(?:${EDGE}|${PLACE}))\\s*$`, 'i');
/** The part of the answer that no other condition has. A piece between two others is kept only when it is the longest one. */
function free(claim, span, taken, edge) {
  let parts = [span]; for (const t of taken) parts = parts.flatMap(p => overlap(p, t) ? [{ start: p.start, end: t.start }, { start: t.end, end: p.end }].filter(x => x.end > x.start) : [p]);
  const whole = parts.length === 1 && parts[0] === span, split = p => p.end < span.end && !OPENS.test(claim.slice(p.end)) && !CLOSES.test(claim.slice(p.start, p.end));
  const list = parts.filter(p => !split(p)).map(p => make(claim, p.start, p.end, p.start === span.start ? edge : HEAD)).filter(Boolean).sort((a, b) => content(b.text).length - content(a.text).length);
  // The rest must hold most of the answer. The number of a value is no loss: "One in three Germans".
  const lost = taken.filter(t => t.number && overlap(span, t)).reduce((n, t) => n + content(t.text).length, 0);
  return list[0] && (whole || content(list[0].text).length >= 0.6 * (content(claim.slice(span.start, span.end)).length - lost)) ? list[0] : null;
}

const COUNT = '(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a hundred|a thousand|\\d+(?:[.,]\\d+)*)';
const PIECE = '(?:hal(?:f|ves)|thirds?|quarters?|fourths?|fifths?|sixths?|sevenths?|eighths?|ninths?|tenths?|hundredths?|thousandths?|millionths?)';
const ABOUT = '(?:(?:about|around|nearly|almost|roughly|only|just|over|under|up to|at least|more than|less than|fewer than|some) )?';
/** Shares, multiples and "one in ten". This is the grammar of numbers, so it holds in every field. */
const SHARES = [
  `${ABOUT}(?:a|an|one|two|three|four|five|\\d+)[ -]${PIECE}(?: (?:of|as|more|less|fewer)(?: the)? [\\w-]+)`, `${ABOUT}half (?:of|as|the|that)(?: \\w+)?`, `${ABOUT}${COUNT}(?:[ -]?fold| times)(?: (?:as|more|less|fewer|higher|lower|greater|larger|smaller|faster|slower|longer|the) \\w+)?`,
  `${ABOUT}(?:one|two|three|four|\\d+) (?:in|out of) (?:every )?${COUNT}`, `${ABOUT}\\d+(?:[.,]\\d+)?(?: ?%| per ?cent)(?: (?:more|less|fewer|higher|lower|greater|larger|smaller|faster|slower|longer))?`, 'twice(?: (?:as|the) \\w+)?', '(?:doubled|tripled|quadrupled|halved)',
].map(s => new RegExp(`(?<![\\w.-])${s}(?![\\w%])`, 'i'));
const NUMBER = new RegExp(`\\d|\\b(?:${COUNT}|${PIECE}|twice|double\\w*|triple\\w*|dozens?|hundreds?|thousands?|millions?|billions?)\\b`, 'i');
function share(claim, taken) {
  for (const rx of SHARES) { const m = rx.exec(claim); if (!m) continue; const s = make(claim, m.index, m.index + m[0].length, KEPT); if (s && !taken.some(t => overlap(s, t))) return s; }
  return null;
}

const TIME = '(?:seconds?|minutes?|hours?|days?|nights?|weeks?|weekends?|months?|semesters?|terms?|seasons?|years?|decades?|centur(?:y|ies))', SPELL = new RegExp(`(?<![\\w-])${TIME}(?![\\w-])`, 'i');
/** What happened then is no place and no time: "when they studied the list again". */
const CLAUSE = /^(?:when|while|once|if|because|whether|as)\b/i;
/** Place and time stand in a phrase with a small word in front: "in the Baltic Sea", "during a storm". The phrase must have one. */
function placed(claim, a) {
  const lead = LEAD.exec(claim.slice(0, a.start)); if (lead) return { start: a.start - lead[1].length, end: a.end };
  const text = claim.slice(a.start, a.end); if (CLAUSE.test(text)) return null; return STARTS.test(text) || SPELL.test(text) ? a : null;
}

/** The group that two questions name. The surer answer counts, unless it is long: then the shorter one. */
function agreed(answers, least) {
  const pairs = answers.flatMap((a, i) => answers.slice(i + 1).map(b => [a, b])).filter(([a, b]) => overlap(a.span, b.span) && Math.max(a.lead, b.lead) + least >= SURE).map(p => p.sort((a, b) => b.lead - a.lead));
  const best = pairs.sort((p, q) => q[0].lead + q[1].lead - p[0].lead - p[1].lead)[0]; if (!best) return null;
  const size = f => words(f.span.text); return size(best[0]) > SHORT && size(best[1]) < size(best[0]) ? { ...best[1], lead: best[0].lead } : best[0];
}

/** @returns {Promise<Record<string, {start:number,end:number,text:string}>>} the claim's words for each open condition that it could read */
export async function readClaim(claim, rows, qaAll) {
  const out = {}, open = new Set(rows.filter(r => !r.claim).map(r => r.key)), taken = rows.filter(r => r.claim).map(r => ({ ...r.claim, number: r.key === 'value' }));
  if (open.has('value')) { const s = share(claim, taken); if (s) { out.value = s; taken.push({ ...s, number: true }); } }
  const asks = ORDER.filter(k => open.has(k)).flatMap(key => ASK[key].map(([q, least]) => ({ key, q, least }))); if (!asks.length || !qaAll) return out;
  const answers = await qaAll(asks.map(a => [a.q, claim])), found = [];
  answers.forEach((a, i) => {
    const { key, least } = asks[i], lead = a.score - a.none - least; if (!a.text || lead < 0 || a.text.length > claim.length * 0.7) return;
    const start = a.at ?? claim.indexOf(a.text); if (start < 0) return;
    const raw = { start, end: start + a.text.length, text: a.text }, span = key === 'setting' ? placed(claim, raw) : raw; if (span) found.push({ key, lead, span });
  });
  const who = agreed(found.filter(f => f.key === 'population'), ASK.population[0][1]), list = [...found.filter(f => f.key !== 'population'), ...(who ? [who] : [])].sort((x, y) => y.lead - x.lead);
  for (const f of list) {
    if (out[f.key]) continue;
    const s = free(claim, f.span, taken, f.key === 'setting' ? KEPT : HEAD); if (!s || words(s.text) > LONGEST || (f.key === 'setting' && !STARTS.test(s.text) && !SPELL.test(s.text)) || (f.key === 'value' && !NUMBER.test(s.text))) continue;
    out[f.key] = { start: s.start, end: s.end, text: s.text }; taken.push(out[f.key]);
  }
  return out;
}

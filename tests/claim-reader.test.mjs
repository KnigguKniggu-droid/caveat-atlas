// The claim reader on sentences from many fields. The answers of the question model are recorded, so a failure here is a change in the rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ASK, readClaim } from '../engine/claim-reader.mjs';
import { check } from '../engine/check.mjs';

const KEYS = ['population', 'method', 'setting', 'measure', 'value'];
const open = (claim, read = {}) => KEYS.map(key => ({ key, claim: read[key] ? { text: read[key], start: claim.indexOf(read[key]), end: claim.indexOf(read[key]) + read[key].length } : null }));
/** Gives the recorded answer to each question, and its lead over "no answer". */
const says = said => async pairs => pairs.map(([q, c]) => { const [text, lead] = said[q] ?? ['', -20]; return { text, at: text ? c.indexOf(text) : -1, score: lead, none: 0 }; });
const texts = out => Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.text]));

// Recorded with tinyroberta, one line for each claim.
const CASES = [
  {"claim":"Harbour porpoises in the Baltic Sea avoid boats at night.","want":{"population":"Harbour porpoises","measure":"avoid boats"},"said":{"Which group is this about?":["Harbour porpoises",10.3],"Who had this result?":["Harbour porpoises",10.2],"Who was affected?":["Harbour porpoises",3.9],"What causes the effect?":["Harbour porpoises",-1],"What did they do, take or use?":["avoid boats",2.9],"How was it tested?":["avoid boats",-0.6],"Where, when, or for how long did this happen?":["the Baltic Sea",0.4],"What was the effect?":["avoid boats",7],"What did it do?":["avoid boats at night",6.7]}},
  {"claim":"Lithium batteries lost a fifth of their capacity within 300 cycles.","want":{"value":"a fifth","population":"Lithium batteries","setting":"within 300 cycles"},"said":{"Which group is this about?":["Lithium batteries",-2.9],"Who had this result?":["Lithium batteries",8.7],"Who was affected?":["Lithium batteries",0.4],"What causes the effect?":["Lithium batteries lost a fifth of their capacity",-3],"How was it tested?":["Lithium batteries lost a fifth of their capacity within 300 cycles",-2.5],"Where, when, or for how long did this happen?":["300 cycles",5.5],"What was the effect?":["lost a fifth of their capacity within 300 cycles",1],"What did it do?":["lost a fifth of their capacity",1.7]}},
  {"claim":"Bricklayers who wore knee pads reported less pain.","want":{"population":"Bricklayers","measure":"less pain","method":"knee pads"},"said":{"Which group is this about?":["Bricklayers",13.8],"Who had this result?":["Bricklayers",13],"Who was affected?":["Bricklayers",9.1],"What did they do, take or use?":["knee pads",8.7],"How was it tested?":["knee pads",3.4],"What was the effect?":["less pain",7.8],"What did it do?":["less pain",7.5]}},
  {"claim":"Voters in Ghana who heard a radio debate trusted the parties more.","want":{"population":"Voters","measure":"trusted the parties more","method":"radio debate","setting":"in Ghana"},"said":{"Which group is this about?":["Voters",10.7],"Who had this result?":["Voters",9.3],"Who was affected?":["Voters in Ghana who heard a radio debate trusted the parties",2],"What causes the effect?":["Voters in Ghana who heard a radio debate trusted the parties",2.2],"What did they do, take or use?":["radio debate",5.7],"How was it tested?":["Voters in Ghana who heard a radio",3],"Where, when, or for how long did this happen?":["Ghana",1.7],"What was the effect?":["Voters in Ghana who heard a radio debate trusted the parties more",10],"What did it do?":["trusted the parties more",8.5]}},
  {"claim":"Honeybees near busy roads carried fewer pollen grains.","want":{"population":"Honeybees","measure":"fewer pollen grains","setting":"near busy roads"},"said":{"Which group is this about?":["Honeybees",11.7],"Who had this result?":["Honeybees",12.7],"Who was affected?":["Honeybees",8.3],"What causes the effect?":["fewer pollen grains",5.7],"What did they do, take or use?":["pollen grains",3.2],"How was it tested?":["Honeybees near busy roads carried fewer pollen grains",4.1],"Where, when, or for how long did this happen?":["near busy roads",8.5],"What was the effect?":["fewer pollen grains",11.4],"What did it do?":["carried fewer pollen grains",8.5]}},
  {"claim":"Glaciers in the Andes shrank by a third between 1980 and 2010.","want":{"population":"Glaciers in the Andes shrank","setting":"between 1980 and 2010"},"said":{"Which group is this about?":["Glaciers",4.6],"Who had this result?":["Glaciers in the Andes shrank",5.7],"Who was affected?":["Glaciers",-0.1],"Where, when, or for how long did this happen?":["between 1980 and 2010",0.9],"What was the effect?":["shrank by a third",4.7],"What did it do?":["shrank",1.8]}},
  {"claim":"Lasers cut the steel plates three times as fast as saws.","want":{"value":"three times as fast","method":"Lasers","measure":"cut the steel plates"},"said":{"Who had this result?":["Lasers",8.6],"What causes the effect?":["Lasers",2.6],"What did they do, take or use?":["cut the steel plates",3],"How was it tested?":["Lasers cut the steel plates",2],"What was the effect?":["Lasers cut the steel plates three times as fast",6.2],"What did it do?":["cut the steel plates",6.4]}},
  {"claim":"Copper conducts heat better than iron.","want":{},"said":{}},
  {"claim":"Gravity bends light.","want":{},"said":{"Which group is this about?":["Gravity",-2.1],"Who had this result?":["Gravity",0.1],"What causes the effect?":["Gravity bends light",5.9],"What did they do, take or use?":["bends light",-2.4],"How was it tested?":["Gravity bends light",0.9],"What was the effect?":["Gravity bends light",10],"What did it do?":["Gravity bends light",10.3]}},
];
for (const { claim, want, said } of CASES) test(`reads: ${claim}`, async () => {
  const out = await readClaim(claim, open(claim), says(said));
  assert.deepEqual(texts(out), want);
  for (const s of Object.values(out)) assert.equal(claim.slice(s.start, s.end), s.text);
});

test('never takes words that a rule has read, and never answers for a read condition', async () => {
  const claim = 'Harbour porpoises in the Baltic Sea avoid boats at night.', all = Object.fromEntries(Object.values(ASK).flat().map(([q]) => [q, ['Harbour porpoises', 9]]));
  assert.deepEqual(await readClaim(claim, open(claim, { population: 'Harbour porpoises' }), says(all)), {});
});
test('a place needs its small word, and a clause is no place', async () => {
  const [q] = ASK.setting[0], claim = 'Bakers slept less when ovens ran in the cellar.';
  assert.equal(texts(await readClaim(claim, open(claim), says({ [q]: ['cellar', 5] }))).setting, 'in the cellar');
  assert.equal((await readClaim(claim, open(claim), says({ [q]: ['when ovens ran', 5] }))).setting, undefined);
});
test('one question alone does not name a group', async () => {
  const claim = 'Copper conducts heat better than iron.';
  assert.deepEqual(await readClaim(claim, open(claim), says({ 'Who had this result?': ['heat', 8] })), {});
});
test('without the question model only the number grammar answers', async () => {
  const claim = 'The new kiln needs a thousandth of the fuel.';
  assert.deepEqual(texts(await readClaim(claim, open(claim), undefined)), { value: 'a thousandth of the fuel' });
});
test('in a whole check the new row stays open and shows an exact sentence of the paper', async () => {
  const claim = 'Harbour porpoises avoid boats in the Baltic Sea.', lines = ['We followed 12 harbour porpoises in the North Sea.', 'The animals swam away from boats in most cases.', 'Tags recorded each dive.'];
  const [q] = ASK.setting[0], sections = [{ title: 'Methods', type: 'methods', sentences: lines.map((text, i) => ({ id: `m${i}`, text })) }];
  const none = { rank: async p => p.map(() => 0), qaAll: says({}) }, r0 = await check({ claim, sections }, none), r1 = await check({ claim, sections }, { ...none, qaAll: says({ [q]: ['in the Baltic Sea', 9] }) });
  const a = r0.rows.find(r => r.key === 'setting'), b = r1.rows.find(r => r.key === 'setting');
  if (!a.claim) { assert.equal(b.claim.text, 'in the Baltic Sea'); assert.equal(b.status, 'not-stated'); assert.ok(lines.includes(b.paper.quote)); }
  for (const r of r0.rows) if (r.claim) assert.deepEqual(r1.rows.find(x => x.key === r.key), r);
});

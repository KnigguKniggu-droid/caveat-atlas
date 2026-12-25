// Rules for how often, by which route and against which group. All text here is made up; each case names the one status the setting must or must not get.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check } from '../engine/check.mjs';
import { rates } from '../engine/dosing.mjs';

const run = async (claim, abstract, methods = []) => {
  let i = 0; const section = (type, list) => ({ type, title: type, kind: 'prose', sentences: list.map(text => ({ id: 's' + ++i, text })) });
  const { rows, notes } = await check({ claim, sections: [section('abstract', abstract), section('methods', methods), section('results', ['We report the results here.'])] }, null);
  return { ...Object.fromEntries(rows.map(r => [r.key, r])), note: notes.find(n => n.kind === 'comparison') };
};
const T = [
 ['other schedule', 'Zorvane tablets taken twice a day lower blood pressure.', ['Adults received zorvane 5 mg once daily or placebo.'], 'different'],
 ['other days', 'Rowing three times a week improves sleep.', ['The rowing group trained five days per week for 8 weeks.'], 'different'],
 ['every day against weekly', 'Daily zorvane lowers blood pressure.', ['Adults received zorvane once weekly or placebo.'], 'different'],
 ['daily is once a day', 'Zorvane taken every day lowers blood pressure.', ['Adults received zorvane 5 mg once daily or placebo.'], 'same'],
 ['seven days a week is daily', 'Rowing seven days a week improves sleep.', ['The rowing group trained every day for 8 weeks.'], 'same'],
 ['b.i.d.', 'Zorvane twice a day lowers blood pressure.', ['Adults received zorvane 5 mg b.i.d. or placebo.'], 'same'],
 ['every 12 hours', 'Zorvane twice a day lowers blood pressure.', ['Adults received zorvane 5 mg every 12 h or placebo.'], 'same'],
 ['a month is four weeks', 'Zorvane injections once a month lower blood pressure.', ['Adults received zorvane 5 mg every 4 weeks or placebo.'], 'same'],
 ['daily may be twice a day', 'Zorvane twice a day lowers blood pressure.', ['Adults received daily zorvane or placebo.'], '!different'],
 ['daily fits twice daily', 'Daily zorvane lowers blood pressure.', ['Adults received zorvane 5 mg twice daily or placebo.'], '!different'],
 ['several schedules', 'Zorvane three times a day lowers blood pressure.', ['Adults received zorvane once daily, zorvane twice daily or placebo.'], 'not-stated'],
 ['once or twice', 'Zorvane three times a day lowers blood pressure.', ['Adults received zorvane once or twice daily, or placebo.'], 'not-stated'],
 ['divided doses', 'Zorvane twice a day lowers blood pressure.', ['Adults received zorvane 10 mg in divided doses.', 'Zorvane capsules were refilled once a week.'], '!different'],
 ['the control group\'s schedule', 'Rowing twice a week improves sleep.', ['Adults were assigned to rowing or to usual care with rowing advice five days per week.'], '!different'],
 ['another medicine\'s schedule', 'Zorvane once a day lowers blood pressure.', ['Adults received zorvane and metformin 500 mg twice daily.'], '!different'],
 ['a visit is not a treatment', 'Zorvane once a day lowers blood pressure.', ['Adults received zorvane 5 mg or placebo.', 'Blood pressure was measured twice a week.'], '!different'],
 ['an amount per day', 'Rowing for an hour a day improves sleep.', ['The rowing group trained three times per week.'], '!different'],
 ['three times as likely', 'Rowers are three times as likely to sleep well.', ['The rowing group trained five days per week.'], '!different'],
 ['other route', 'Oral zorvane lowers blood pressure.', ['Adults received intravenous zorvane or saline.', 'Intravenous zorvane lowered blood pressure.'], 'different'],
 ['a tablet can be a route', 'Zorvane tablets lower blood pressure.', ['Adults received intravenous zorvane or saline.', 'Intravenous zorvane lowered blood pressure.'], 'different'],
 ['a tablet can be a screen', 'Reading on a tablet harms sleep.', ['Adults read on a screen in bed.', 'Adults received intravenous zorvane.', 'Intravenous zorvane lowered blood pressure.'], '!different'],
 ['same route', 'Zorvane pills lower blood pressure.', ['Adults received zorvane capsules or placebo.'], 'same'],
 ['both routes', 'Oral zorvane lowers blood pressure.', ['Adults received intravenous zorvane, then oral zorvane.', 'Intravenous zorvane lowered blood pressure.'], '!different'],
 ['the route of another medicine', 'Zorvane tablets lower blood pressure.', ['Adults received zorvane and intravenous alteplase.', 'Zorvane with intravenous alteplase was safe.'], '!different'],
 ['inhaled or nasal', 'Inhaled zorvane lowers blood pressure.', ['Adults received intranasal zorvane or placebo.', 'Intranasal zorvane lowered blood pressure.'], '!different'],
];
for (const [name, claim, abstract, want] of T) test(name, async () => {
  const { setting } = await run(claim, abstract), got = setting.claim ? setting.status : 'none';
  if (want[0] === '!') assert.notEqual(got, want.slice(1), setting.why); else assert.equal(got, want, `${setting.claim?.text} ${setting.why}`);
  if (setting.paper) assert.ok(abstract.some(s => s.includes(setting.paper.quote)), 'the quote is word for word');
});
test('a schedule is not a length of time or a value', async () => {
  const r = await run('Rowing five days a week improves sleep.', ['The rowing group trained five days per week for 8 weeks.']);
  assert.equal(r.setting.claim.text, 'five days a week'); assert.equal(r.setting.status, 'same'); assert.equal(r.value.claim, null);
});
test('the comparison group', async () => {
  const placebo = ['Adults were randomly assigned to zorvane or placebo.'], care = ['Adults were randomly assigned to zorvane or usual care.'];
  assert.equal((await run('Zorvane lowers blood pressure compared with usual care.', placebo)).note.quote, placebo[0]);
  assert.equal((await run('Zorvane lowers blood pressure compared with placebo.', care)).note.quote, care[0]);
  assert.equal((await run('Zorvane lowers blood pressure compared with placebo.', placebo)).note.quote, undefined);
  assert.equal((await run('Zorvane lowers blood pressure compared with placebo.', [...care, 'A sham group was added.'])).note.quote, undefined);
  assert.equal((await run('Zorvane lowers blood pressure compared with placebo.', ['Adults took zorvane.'])).note.quote, undefined);
});
test('reads schedules', () => {
  const v = t => rates(t).map(r => r.v);
  for (const [t, n] of [['once daily', 7], ['3x/week', 3], ['BID', 14], ['every 8 hours', 21], ['three 60-minute sessions per week', 3], ['every other day', 3.5], ['once every 12 h', 14]]) assert.deepEqual(v(t), [n], t);
  for (const t of ['daily life', '4 mg daily total', 'an hour a day', 'three times as likely']) assert.deepEqual(v(t), [], t);
  assert.ok(Number.isNaN(v('2–3 times per week')[0]));
});

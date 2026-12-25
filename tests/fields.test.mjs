// Rules for claims outside medicine and psychology. All text here is made up; each case names the one status a condition must or must not get.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check } from '../engine/check.mjs';

const run = async (claim, abstract, methods = []) => {
  let i = 0; const section = (type, list) => ({ type, title: type, kind: 'prose', sentences: list.map(text => ({ id: 's' + ++i, text })) });
  const { rows } = await check({ claim, sections: [section('abstract', abstract), section('methods', methods), section('results', ['We report the results here.'])] }, null);
  return Object.fromEntries(rows.map(r => [r.key, r]));
};
const T = [
 ['°F equals °C', 'Bees flew slower at 104 °F.', ['We kept bees at 40 °C and 24 °C.', 'Bees flew slower at 40 °C.'], 'setting', 'same'],
 ['K equals °C', 'Lead uptake was highest at 25 °C.', ['We measured lead uptake at 298 K.', 'Lead uptake was highest at 298 K, and we dried samples at 500 °C.'], 'setting', 'same'],
 ['publication year', 'In 2018, researchers found that phones distract students.', ['We tested 80 students in 2016 with phones.', 'Phones distracted students in 2016.', 'Data were collected in 2016.'], 'setting', '!different'],
 ['a count is not a year', 'Phones distracted 2000 students.', ['We tested students in 2016 with phones.', 'Phones distracted students in 2016.', 'Data were collected in 2016.'], 'setting', '!different'],
 ['other year', 'In 1998, phones distracted students.', ['We tested students in 2016 with phones.', 'Phones distracted students in 2016.', 'Data were collected in 2016.'], 'setting', 'different'],
 ['year inside a range', 'In 2012, wages rose.', ['We used survey data from 2010 to 2016.', 'Wages rose from 2010 to 2016.', 'We used 2016 prices.'], 'setting', '!different'],
 ['language is not a country', 'Flipped classes improve English writing.', ['We taught 60 students in China.', 'Students at a university in China wrote better essays.', 'Chinese students were recruited.'], 'setting', '!different'],
 ['a language pair is not a place', 'The Transformer beats recurrent networks at translating English to German.', ['We show that our model works on two translation tasks.', 'Our model achieves 28.4 BLEU on the WMT 2014 English-to-German translation task.', 'On the English-to-French translation task, our model needs less training.'], 'setting', '!different'],
 ['another language pair is not a place', 'Attention is enough to translate English into Chinese.', ['Our model achieves 28.4 BLEU on the English-to-German translation task.', 'On the English-to-French task, our model needs less training.'], 'setting', '!different'],
 ['a real other country still counts', 'In German schools, phones distracted students.', ['We tested 80 students in Norway with phones.', 'Our study was conducted in Norway.', 'We recruited students from Norway.'], 'setting', 'different'],
 ['South American is not the US', 'South American farmers use less fertilizer.', ['We surveyed farmers in Brazil.', 'Farmers in Brazil used less fertilizer.', 'The study region is in Brazil.'], 'setting', '!different'],
 ['about 300 is near 280', 'A study of about 300 rice accessions found new genes.', ['A set of 280 rice accessions was grown.', 'We found new genes in 280 rice accessions.'], 'population', '!different'],
 ['a sum of groups', 'The test covered 90 plots.', ['We used 40 plots with compost and 50 plots without.', 'The 40 plots were sown in May.'], 'population', '!different'],
 ['pH in range', 'Adsorption was best at pH 6.', ['We tested pH 2 to 9.', 'We set the pH to pH 5 in each batch.'], 'setting', '!different'],
 ['pH outside', 'Adsorption was best at pH 11.', ['We tested pH 2 to 6.', 'We set the solution at pH 5 in each batch.'], 'setting', 'different'],
 ['fertiliser rate', 'Applying 200 kg N/ha raised maize yield.', ['We applied 0, 40 and 80 kg N ha⁻¹ to maize plots.', 'Maize yield was highest at 80 kg N ha⁻¹.'], 'setting', 'different'],
 ['fertiliser rate same', 'Applying 80 kg N/ha raised maize yield.', ['We applied 0, 40 and 80 kg N·ha−1 to maize plots.', 'Maize yield was highest at 80 kg N·ha−1.'], 'setting', 'same'],
 ['Pb is lead', 'The clay removed lead from water.', ['The clay removed Pb2+ from water.', 'We measured Pb2+ in water.'], 'population', 'same'],
 ['verb lead', 'Longer lessons lead to better grades.', ['We measured mercury and copper.', 'Mercury was high.', 'Mercury fell.', 'Mercury rose.'], 'population', '!different'],
 ['tensile is not compressive', 'Fly ash raised the tensile strength of concrete.', ['We measured the compressive strength of concrete with fly ash.', 'Fly ash raised compressive strength.', 'The compressive strength was 40 MPa.'], 'measure', 'different'],
 ['tomato juice in people', 'Tomato juice improves sleep.', ['We recruited 60 adults who drank tomato juice.', 'Participants slept better.'], 'population', '!different'],
 ['a hyphen does not hide the measure', 'Plastic in soil lowered the weight of earthworms.', ['Earthworms lived in soil with plastic.', 'Mean body-weight change was lower with plastic.', 'Survival was measured.', 'Deaths were recorded.', 'Mortality was tested.', 'Mortality did not differ.'], 'measure', '!different'],
 ['steel in passing does not confirm steel', 'Fibre sheets made steel beams stronger.', ['We tested timber beams with fibre sheets.', 'The timber beams were stronger.'], 'population', '!same', ['Older work glued steel bars to a beam.', 'Steel plates were an early method.']],
];
for (const [name, claim, abstract, key, want, methods] of T) test(name, async () => {
  const row = (await run(claim, abstract, methods))[key], got = row.claim ? row.status : 'none';
  if (want[0] === '!') assert.notEqual(got, want.slice(1)); else assert.equal(got, want);
});

test('years stay in order in the reason', async () => {
  const { setting } = await run('Soybean yield fell in 1995.', ['We grew soybean in 2018 and 2019.', 'Yield was highest in 2019 and 2018, respectively.', 'Yield fell in 2019.'], ['Soybean was sown in 2019 and 2018.', 'Plots were cut in 2019.']);
  assert.equal(setting.status, 'different'); assert.ok(!/2019 to 2018/.test(setting.why));
});

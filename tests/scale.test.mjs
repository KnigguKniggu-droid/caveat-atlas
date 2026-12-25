// "Is the graph fair?": the statement must be right, and it must stay silent when bar heights cannot be compared with values.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLUE, chart, sheet } from './draw.mjs';
const { confirmAxis, findPanels, findTicks, readBars, scaleOf } = await import('../src/figures/chart.ts');

/** Does what the page does: open the plot at a point, take two axis values, read the bars, compare. */
function look(g, { axis = g.axis, at = { x: 300, y: 200 }, log = false } = {}) {
  const box = findPanels(g.px).find(b => at.x > b.left && at.x < b.right && at.y > b.top && at.y < b.bottom); if (!box) return { bars: [], scale: null };
  const ticks = findTicks(g.px, box), real = confirmAxis(ticks, axis.a, axis.b, log), bars = readBars(g.px, box, real);
  return { box, ticks, bars: bars.items.map(e => e.value), scale: scaleOf(bars, box, real, ticks) };
}
const near = (a, b, off) => assert.ok(Math.abs(a - b) <= off, `${a} is not within ${off} of ${b}`);
const silent = (name, g, options) => test(`silent: ${name}`, () => assert.equal(look(g, options).scale, null));

test('an axis from zero is called fair', () => { const { bars, scale } = look(chart({ bars: [3, 8, 5] })); bars.forEach((v, i) => near(v, [3, 8, 5][i], 0.1)); assert.equal(scale.fair, true); });
test('a cut axis: the drawn and the real ratio are both right, with and without error bars', () => {
  for (const error of [0, 0.6]) { const { scale } = look(chart({ lo: 30, hi: 38, bars: [32, 37, 35], error })); assert.equal(scale.fair, false); near(scale.looks, 3.5, 0.15); near(scale.is, 37 / 32, 0.01); near(scale.base, 30, 0.1); }
});
test('wide bars that cover most of the plot are still read as bars', () => {
  const g = chart({ bars: [] }); [7, 9].forEach((v, i) => g.rect(92 + i * 236, g.y(v), 92 + i * 236 + 212, 359, BLUE));
  const { bars, scale } = look(g); assert.equal(bars.length, 2); near(bars[0], 7, 0.1); near(bars[1], 9, 0.1); assert.equal(scale.fair, true);
});
test('two charts close above each other are not a broken axis', () => {
  const s = sheet(600, 600), a = chart({ s, top: 20, foot: 400, bars: [3, 8, 5] }); chart({ s, top: 416, foot: 560, step: 5, bars: [6, 9, 7] });
  const { box, scale } = look(a); assert.equal(box.floor, undefined); assert.equal(scale.fair, true); near(scale.looks, 8 / 3, 0.05);
});
test('a digit that touches the axis does not become a tick mark', () => { const g = chart({ lo: 2, hi: 5, step: 1, bars: [3.6, 2.6] }); g.rect(73, 14, 79, 15); assert.equal(look(g).ticks.length, 4); });

silent('bars around a zero line', chart({ lo: -10, hi: 10, step: 5, base: 0, bars: [3, 8, -5] }));
silent('bars above a zero line inside the plot', chart({ lo: -10, hi: 10, step: 5, base: 0, bars: [3, 8, 5] }));
silent('only negative bars', chart({ lo: -10, hi: 0, base: 0, bars: [-3, -8, -5] }));
silent('stacked bars', chart({ bars: [[3, 2], [4, 4], [2, 5]] }));
silent('a log axis that the reader ticked', chart({ log: true, lo: 1, hi: 1000, bars: [30, 400, 90] }), { log: true });
for (const [lo, hi] of [[1, 1000], [10, 1000], [0.1, 10], [1, 10]]) silent(`a log axis from ${lo} to ${hi} that nobody ticked`, chart({ log: true, lo, hi, bars: [lo * 3, hi * 0.6, hi * 0.2] }));
silent('a lowest bar of a few pixels', chart({ lo: 30, hi: 38, bars: [30.1, 37, 35] }));
silent('bars that are nearly the same', chart({ lo: 30, hi: 38, bars: [35, 35.1, 35.2] }));
silent('an axis that starts so low that the picture is nearly right', chart({ lo: 1, hi: 11, bars: [9, 10, 8] }));
silent('no tick marks to prove the scale', chart({ lo: 30, hi: 38, bars: [32, 37, 35], ticks: false }));
{ const g = chart({ bars: [] }); [7, 4, 9].forEach((v, i) => g.rect(82, 40 + i * 110, 82 + v * 45, 100 + i * 110, BLUE)); silent('horizontal bars', g); }
{ const g = chart({ lo: 30, hi: 38 }); g.line(100, g.y(32), 250, g.y(37), BLUE, 2); g.line(250, g.y(37), 540, g.y(34), BLUE, 2); silent('a line chart', g); }
{ const g = chart({ lo: 30, hi: 38 }); for (let i = 0; i < 40; i++) { const x = 110 + i * 11, h = 6 + ((i * 37) % 50); g.rect(x, 359 - h, x + 8, 359 - h + 8); g.rect(x, 354, x + 8, 359); } silent('dots of a scatter plot on the axis', g); }
{ const g = chart({ lo: 30, hi: 38, bars: [32, 37, 35] }), { a, b } = g.axis; silent('zero typed where the axis starts at 30', g, { axis: { a, b: { ...b, value: 0 } } }); silent('a typing mistake, 380 for 38', g, { axis: { a: { ...a, value: 380 }, b } }); silent('the two values the wrong way round', g, { axis: { a: { ...a, value: 30 }, b: { ...b, value: 38 } } }); }
test('silent: the foot of the plot is only a grid line and the bars run on below it', () => {
  const g = chart({ lo: 0, hi: 10, bars: [5, 8, 7] }), box = { left: 81, top: 20, right: 560, bottom: Math.round(g.y(2)) }, ticks = findTicks(g.px, box), axis = confirmAxis(ticks, g.axis.a, { y: g.y(2), value: 2 }), bars = readBars(g.px, box, axis);
  assert.equal(bars.items.length, 3); assert.equal(bars.deeper, true); assert.equal(scaleOf(bars, box, axis, ticks), null);
});

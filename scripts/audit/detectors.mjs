// Proves that the browser checks can fail: a page with planted faults must trip every one, a clean page none.
//   node scripts/audit/detectors.mjs     (needs Chrome, so it is not part of npm test)
import { launch } from './chrome.mjs';
import { focusReport, focusStep, layout } from './inspect.mjs';

const page = body => `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>t</title><style>body{margin:20px;font:16px sans-serif}button{min-height:30px}</style><h1>Title</h1>${body}`)}`;
const clean = '<p style="font-size:40px;line-height:1.02">Two tight lines of large text that wrap and share their boxes but not their letters at all</p><button>Press me</button> <a href="#there">Jump</a><p id="there" style="color:oklch(0.3 0.02 250)">Dark text</p><div style="height:60px;overflow:auto" tabindex="0">Scrolls<br>inside<br>its<br>own<br>box <b>and hides this</b></div><p>Below the box</p>';
const faults = {
  sideways: '<div style="width:2000px">wide</div>', spill: '<p style="position:relative;left:900px;white-space:nowrap">pushed out of the window on a phone or a desktop, sideways</p>',
  overlap: '<p>First line of text</p><p style="margin-top:-30px">Second line of text</p>', covered: '<div style="position:relative"><button>Under</button><div style="position:absolute;inset:-5px;background:#fff"></div></div>',
  cut: '<button style="width:40px;overflow:hidden;white-space:nowrap">A long label</button>', small: '<button style="min-height:0;height:12px;width:12px;padding:0;font-size:8px;color:#000">x</button>',
  faint: '<p style="color:color(srgb 0.65 0.65 0.65)">Pale grey text</p>', unnamed: '<button></button>', dead: '<a href="#nowhere">Gone</a>', twice: '<i id="a">1</i><i id="a">2</i>', basics: '<h1>Second title</h1>',
};
const chrome = await launch();
let wrong = 0;
const say = (ok, text) => { if (!ok) wrong++; console.log(`${ok ? 'ok ' : 'BAD'} ${text}`); };
const count = v => typeof v === 'number' ? Math.max(0, v) : v.length;
const see = async body => { const tab = await chrome.open(page(body), { width: 800, height: 600 }), m = await tab.ev(layout); await tab.close(); return m; };
const none = await see(clean);
for (const key of Object.keys(faults)) say(!count(none[key]), `clean page, ${key}: ${JSON.stringify(none[key])}`);
for (const [key, body] of Object.entries(faults)) { const m = await see(body); say(count(m[key]), `planted ${key}: ${JSON.stringify(m[key]).slice(0, 130)}`); }

const tab = await chrome.open(page('<style>.n:focus{outline:0}</style><button>Good</button><button class="n">No ring</button><button style="position:fixed;left:-900px">Off screen</button><div role="button" tabindex="0" onfocus="this.blur()">Unreachable</div>'), { width: 800, height: 600 });
for (let i = 0; i < 8; i++) { await tab.key('Tab', 'Tab', 9); await tab.ev(focusStep); }
const r = await tab.ev(focusReport);
say(r.plain.length === 1 && /No ring/.test(r.plain[0]), `focus without a ring: ${r.plain}`);
say(r.hidden.some(x => /Off screen/.test(x)), `focus off screen: ${r.hidden}`);
say(r.missed.some(x => /Unreachable/.test(x)), `not reachable by Tab: ${r.missed}`);
await tab.ev(() => { setTimeout(() => { throw new Error('planted page error'); }); new Worker(URL.createObjectURL(new Blob(['fetch("http://127.0.0.1:9/x").catch(()=>{}); setTimeout(()=>{throw new Error("planted worker error")},50)']))); });
await tab.until(() => new Promise(done => setTimeout(() => done(true), 600)), 2000);
say(tab.errors.some(e => /planted page error/.test(e.text)), 'an error in the page is seen');
say(tab.errors.some(e => /planted worker error/.test(e.text)), 'an error in a worker is seen');
say([...tab.requests.values()].some(q => q.failed && /127\.0\.0\.1:9/.test(q.url)), 'a failed request in a worker is seen');
await chrome.close();
console.log(wrong ? `${wrong} detectors are wrong` : 'every detector works');
process.exit(wrong ? 1 : 0);

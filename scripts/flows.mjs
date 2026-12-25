// Presses every main control in a real Chrome and fails if one does not do its job. BASE=<url> node scripts/flows.mjs
import { chrome } from './browser.mjs';

const base = process.env.BASE || 'http://localhost:3000', browser = await chrome(), results = [];
const text = (page, s) => page.$eval(s, e => e.textContent);
const until = (page, fn, arg, timeout = 45_000) => page.waitForFunction(fn, { timeout, polling: 60 }, arg);
const press = (page, label) => page.evaluate(label => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === label); if (!b || b.disabled) throw new Error(`No usable button "${label}"`); b.click(); }, label);
const fill = async (page, selector, value) => { await page.focus(selector); await page.$eval(selector, e => e.select()); await page.keyboard.press('Backspace'); await page.evaluate((s, v) => { document.querySelector(s).focus(); document.execCommand('insertText', false, v); }, selector, value); };
const done = page => until(page, () => /^Checked on this device/.test(document.querySelector('.state').textContent));

async function flow(name, run, setup = async () => {}, path = '/check') {
  const context = await browser.createBrowserContext(), page = await context.newPage(), errors = [], t0 = Date.now();
  await page.setViewport({ width: 1440, height: 900 });
  page.on('console', m => m.type() === 'error' && !/status of 404/.test(m.text()) && errors.push(m.text())); // the unknown DOI answers 404 on purpose
  page.on('pageerror', e => errors.push(e.message));
  try {
    await setup(page);
    await page.goto(new URL(path, base).href, { waitUntil: 'load' });
    const note = await run(page, errors);
    results.push(true); console.log('PASS', name, `${Date.now() - t0} ms`, note ?? '');
    if (errors.length) { results.push(false); console.log('FAIL console', name, errors.slice(0, 3)); }
  } catch (error) { results.push(false); console.log('FAIL', name, error.message, '| state:', await text(page, '.state').catch(() => ''), errors.slice(0, 3)); }
  await context.close();
}
const expect = (ok, message) => { if (!ok) throw new Error(message); };

await Promise.all([
  flow('run it live, then the saved and live rows agree', async page => {
    const before = await page.$$eval('.cond .tag', x => x.map(e => e.textContent).join());
    await press(page, 'Run it live'); await done(page);
    expect(before === await page.$$eval('.cond .tag', x => x.map(e => e.textContent).join()), 'rows changed');
    return text(page, '.state');
  }),
  flow('new claim and new paper by DOI', async page => {
    await press(page, 'Edit claim'); await fill(page, 'textarea.words', 'ChatGPT passed the medical licensing exam');
    await fill(page, '#paper', 'https://doi.org/10.1371/journal.pdig.0000198'); await page.keyboard.press('Enter'); await done(page);
    expect(/USMLE/.test(await text(page, '.paper')), 'wrong paper'); return `${await text(page, '.verdict h2')} | ${await text(page, '.state')}`;
  }),
  flow('pasted text stays on the device', async page => {
    const sent = []; page.on('request', r => r.url().includes('/api/') && sent.push(r.url()));
    await press(page, 'Edit claim'); await fill(page, 'textarea.words', 'Coffee improves memory in older adults');
    await fill(page, '#paper', 'We recruited 48 undergraduate students. Each student drank one cup of coffee.\n\nWe then measured reaction time with a button test. Coffee made reactions faster.');
    await press(page, 'Check conditions'); await done(page); expect(!sent.length, 'sent ' + sent); return text(page, '.verdict h2');
  }),
  flow('a wrong DOI gives a clear message', async page => {
    await fill(page, '#paper', '10.1234/does-not-exist-9'); await press(page, 'Check conditions');
    await until(page, () => document.querySelector('main').dataset.phase === 'error', null, 30_000); return text(page, '.state');
  }),
  flow('stop, then run again', async page => {
    await press(page, 'Run it live'); await press(page, 'Stop'); expect(/Press Check conditions/.test(await text(page, '.state')), 'did not stop');
    await press(page, 'Check conditions'); await done(page);
  }),
  flow('if the models fail, the saved result comes back', async page => {
    await until(page, () => /did not load/.test(document.querySelector('.state').textContent)); await press(page, 'Run it live');
    await until(page, () => /This is the saved result/.test(document.querySelector('.state').textContent)); return text(page, '.state');
  }, async page => { await page.setRequestInterception(true); page.on('request', r => (/\/engine\/worker/.test(r.url()) ? r.abort() : r.continue())); }),
  flow('examples, conditions and the keyboard', async page => {
    for (const name of ['16:8 fasting', 'Blue light', 'Phone on desk', 'Learning styles']) { await press(page, name); await until(page, n => [...document.querySelectorAll('.examples button')].find(b => b.textContent === n).getAttribute('aria-pressed') === 'true', name, 8_000); }
    await page.focus('.mark'); await page.keyboard.press('Enter');
    return page.$$eval('.paper .proof mark', x => x.length + ' proof marked');
  }),
  flow('compare papers, then open one', async page => {
    await press(page, 'Find papers for this claim'); await until(page, () => /^Checked \d+ papers/.test(document.querySelector('.run p').textContent), null, 55_000);
    const note = await text(page, '.run p'); await page.click('.compare tbody a'); await done(page); await until(page, () => scrollY < 5, null, 3_000); return note.slice(0, 60);
  }, undefined, '/compare'),
  flow('the claim and its result stay while the visitor looks at other pages', async page => {
    await press(page, '16:8 fasting'); await until(page, () => /fasting/.test(document.querySelector('.words').textContent));
    const found = await text(page, '.verdict h2'), to = path => page.evaluate(p => document.querySelector(`nav a[href='${p}']`).click(), path);
    await to('/compare'); await until(page, () => /fasting/.test(document.querySelector('.compare-claim textarea')?.value ?? ''), null, 5_000);
    await to('/graphs'); await until(page, () => document.querySelector('#figures'), null, 5_000);
    await to('/check'); await until(page, () => document.querySelector('.verdict h2'), null, 5_000); expect(found === await text(page, '.verdict h2'), 'another result'); return found;
  }),
  flow('links from the time of one page still work', async page => {
    for (const [old, now] of [['/#compare', '/compare'], ['/#figures', '/graphs'], ['/#example=fasting', '/check']]) { await page.goto(new URL(old, base).href, { waitUntil: 'load' }); await until(page, p => location.pathname === p, now, 5_000); }
    await until(page, () => /fasting/.test(document.querySelector('.words').textContent), null, 5_000);
  }, undefined, '/'),
]);
await browser.close();
if (results.includes(false)) process.exit(1);

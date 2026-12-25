// Opens a real PDF in a real Chrome and proves that the check sends no file and no text. BASE=<url> node tests/pdf-browser.mjs [paper.pdf]
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chrome } from '../scripts/browser.mjs';
import { makePdf } from './make-pdf.mjs';

const base = process.env.BASE || 'http://localhost:3000', folder = await mkdtemp(join(tmpdir(), 'pdf-')), made = join(folder, 'trial.pdf');
await writeFile(made, makePdf());
const file = process.argv[2] ?? made, browser = await chrome(), page = await browser.newPage(), log = [], errors = [];
const until = (fn, arg, timeout = 90_000) => page.waitForFunction(fn, { timeout, polling: 60 }, arg), text = s => page.$eval(s, e => e.textContent);
try {
  await page.setViewport({ width: 1440, height: 900 });
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  browser.on('targetcreated', t => t.type() !== 'page' && log.push({ worker: t.url() }));
  page.on('request', r => log.push({ at: Date.now(), method: r.method(), url: r.url(), body: r.postData()?.length ?? 0 }));
  await page.goto(base, { waitUntil: 'load' }); await until(() => /AI/.test(document.querySelector('.state').textContent)); // the page is ready for a press
  assert.equal(log.filter(r => /pdfjs|pdf\.(?:worker|min)/.test(r.url ?? '')).length, 0, 'pdf.js must not load before a PDF is opened');
  await until(() => /The AI is ready/.test(document.querySelector('.state').textContent));

  // Keyboard: the button takes the focus, and Enter opens the file window.
  const button = await page.evaluateHandle(() => [...document.querySelectorAll('button')].find(b => b.textContent === 'Open a PDF')); await button.focus();
  const opened = page.waitForFileChooser(); await new Promise(r => setTimeout(r, 300)); // Chrome needs a moment before it reports the window
  await page.keyboard.press('Enter'); const chooser = await opened;
  const from = log.length; await chooser.accept([file]);
  await until(() => /^Checked on this device/.test(document.querySelector('.state').textContent) || /error/.test(document.querySelector('.check').dataset.phase));
  assert.match(await text('.state'), /^Checked on this device/); assert.match(await text('.paper .meta'), /Text of your PDF/);
  const after = log.slice(from).filter(r => r.url && !/^(?:blob|data):/.test(r.url) && !/_next\/|__nextjs/.test(r.url));
  console.log('Requests after the file was chosen:'); for (const r of after) console.log(' ', r.method, r.url, r.body ? `${r.body} characters in the body` : 'no body');
  for (const r of after) { assert.equal(r.method, 'GET', r.url); assert.equal(r.body, 0); assert.match(new URL(r.url).pathname, /^\/(?:vendor|models|engine|trained)\//, 'only our own static files'); assert.equal(new URL(r.url).search, ''); assert.equal(new URL(r.url).origin, new URL(base).origin); }
  console.log(await page.$$eval('[role=status]', all => all.map(e => e.textContent).filter(Boolean)));

  // Each file that we cannot read gets its own message, and the page stays as it is.
  const input = await page.$('input[type=file]'), told = async words => { await until(words => [...document.querySelectorAll('[role=status]')].some(e => e.textContent.includes(words)), words); console.log('  told:', words); };
  const give = async (name, data, words) => { const path = join(folder, name); await writeFile(path, data); await input.uploadFile(path); await told(words); };
  const whole = makePdf(), locked = '/Encrypt << /Filter /Standard /V 1 /R 2 /P -44 /O <' + '41'.repeat(32) + '> /U <' + '42'.repeat(32) + '> >> /ID [<' + '43'.repeat(16) + '> <' + '43'.repeat(16) + '>]';
  await give('notes.pdf', 'These are my notes.', 'is not a PDF');
  await give('scan.pdf', makePdf({ words: false }), 'is a scan');
  await give('long.pdf', makePdf({ pages: 81 }), 'has 81 pages');
  await give('damaged.pdf', whole.subarray(0, 300), 'is damaged');
  await give('locked.pdf', makePdf({ trailer: locked }), 'has a password');
  await give('large.pdf', Buffer.concat([whole, Buffer.alloc(41_000_000, 32)]), 'We read files up to 40 MB');

  // A script and a link inside the PDF do nothing.
  let asked = 0; page.on('dialog', d => { asked++; void d.dismiss(); }); const quiet = log.length;
  await give('script.pdf', makePdf({ extra: '/OpenAction << /S /JavaScript /JS (app.alert\\(1\\); this.submitForm\\("https://example.com"\\)) >> /AA << /O << /S /URI /URI (https://example.com/open) >> >>' }), 'Read script.pdf');
  await until(() => /^Checked on this device/.test(document.querySelector('.state').textContent)); assert.equal(asked, 0); assert.ok(!log.slice(quiet).some(r => /example\.com/.test(r.url ?? '')));

  // The Paper box holds a DOI with an open abstract only: the title, licence and retraction mark stay, and the text is that of the PDF.
  await page.setRequestInterception(true);
  page.on('request', r => (r.url().includes('/api/paper') ? r.respond({ contentType: 'application/json', body: JSON.stringify({ ok: true, coverage: 'abstract_only', message: '', truncated: false, paper: { doi: '10.1000/trial', pmcid: null, title: new URL(r.url()).searchParams.get('id').includes('trial') ? 'Cognitive therapy and sleep time in adults: a randomized trial' : 'Vitamin D and falls in nursing homes', authors: 'Smith J', year: 2024, journal: 'Sleep Trials', license: 'CC BY', isRetracted: true, doiUrl: 'https://doi.org/10.1000/trial', pmcUrl: null }, source: { name: 'Europe PMC', url: '' }, sections: [{ type: 'abstract', kind: 'prose', heading: 'Abstract', sentences: [{ id: 's1', text: 'Adults slept longer after therapy than after advice about sleep.' }] }] }) }) : r.continue()));
  const box = async doi => { await page.focus('#paper'); await page.$eval('#paper', e => e.select()); await page.keyboard.type(doi); await page.keyboard.press('Enter'); await until(() => /Only the abstract is open/.test(document.querySelector('.state').textContent)); };
  await box('10.1000/trial'); await told('Only the abstract is open'); assert.match(await text('.claim'), /Have the PDF\?Open it hereIt stays on this device\./);
  // This time the file is dropped on the paper.
  await page.evaluate(bytes => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(bytes)], 'trial.pdf', { type: 'application/pdf' })); const to = document.querySelector('.paper'); for (const type of ['dragover', 'drop']) to.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: d })); }, [...whole]);
  await until(() => /^Checked on this device/.test(document.querySelector('.state').textContent) && /Text of your PDF/.test(document.querySelector('.paper .meta')?.textContent));
  assert.match(await text('.paper .meta'), /Text of your PDF.*Sleep Trials.*2024.*CC BY/); assert.match(await text('.paper'), /This paper has been retracted/); assert.match(await text('.paper'), /We recruited 120 adults aged 40 to 65 years/); assert.equal(await page.$eval('#paper', e => e.value), '10.1000/trial');
  // Another paper in the box: its title must not go on this PDF.
  await box('10.1000/other'); await input.uploadFile(made); await until(() => /Text of your PDF/.test(document.querySelector('.paper .meta')?.textContent));
  assert.doesNotMatch(await text('.paper'), /Vitamin D|retracted|CC BY/); assert.equal(await page.$eval('#paper', e => e.value), '');
  assert.deepEqual(errors, []); console.log('PASS');
} finally { await browser.close(); }

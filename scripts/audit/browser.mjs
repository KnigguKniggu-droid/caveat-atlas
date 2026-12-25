// Opens the app as a visitor would: four window sizes, the keyboard, and the whole flow on a desktop and a phone.
import { launch, sleep } from './chrome.mjs';
import { focusReport, focusStep, layout, middle, screen } from './inspect.mjs';

/** Every page with words of its own. The checker is tested first, and more. */
const PAGES = ['/', '/compare', '/draft', '/graphs', '/examples', '/how', '/accuracy', '/accuracy/tests', '/limits', '/credits'];
const SIZES = [[1440, 900], [1080, 1740], [390, 844], [320, 568]];
const LONG = 'Writing by hand with a digital pen for twenty minutes every school day improves the long-term memory and reading comprehension scores of primary school children aged seven to nine years in Norwegian classrooms by about thirty-five percent compared with typing the same words on a tablet keyboard at 21 C.';
const PASTED = `Forty adult mice received 5 mg of the unpublished compound each day for six weeks. ${'The control group received water under the same conditions. '.repeat(6)}\n\nMemory was measured with a water maze. Treated mice found the platform in 12 seconds.`;
const EDITED = 'Typing improves memory in 90 adults more than handwriting does.';
const RAW = /failed to fetch|networkerror|unexpected token|is not valid json|undefined|\[object|internal server error/i;
// The layout tabs look at boxes, not at AI. The flow tabs run the real worker.
const NO_ENGINE = 'window.Worker = class extends EventTarget {  postMessage() {} terminate() {} };';

export async function browserChecks({ base, check, shots, liveMs }) {
  const chrome = await launch();
  const home = new URL(base).origin, page = path => new URL(path, base).href;
  try {
    await Promise.all([sizes().then(pages), flow(1440, 900).then(() => flow(390, 844))]);
  } finally { await chrome.close(); }

  async function sizes() {
    for (const [width, height] of SIZES) {
      const at = `${width}x${height}`;
      await guard('layout', at, async () => {
        const tab = await chrome.open(page('/check'), { width, height, mobile: width < 500, before: NO_ENGINE });
        await tab.ev(() => document.fonts.ready.then(() => 1));
        await sleep(500);
        quiet(tab, at);
        boxes(await tab.ev(layout), at, 'first screen');
        await shots?.(tab, `first-${at}`);
        await keyboard(tab, at);
        await fill(tab, LONG);
        await sleep(150);
        boxes(await tab.ev(layout), at, 'longest claim', ['sideways', 'overlap', 'covered', 'cut']);
        await shots?.(tab, `long-${at}`);
        await tab.close();
      });
    }
  }

  async function pages() {
    for (const path of PAGES) for (const [width, height] of [SIZES[0], SIZES[2]]) {
      const at = `${path} ${width}x${height}`;
      await guard('layout', at, async () => {
        const tab = await chrome.open(page(path), { width, height, mobile: width < 500, before: NO_ENGINE });
        await tab.ev(() => document.fonts.ready.then(() => 1));
        await sleep(500);
        quiet(tab, at);
        boxes(await tab.ev(layout), at, 'as it opens');
        await shots?.(tab, `page-${path.slice(1).replace('/', '-') || 'home'}-${width}`);
        await tab.close();
      });
    }
  }

  function quiet(tab, at) {
    check('load', `No console errors at ${at}`, !tab.errors.length, tab.errors.map(e => e.text));
    const bad = [...tab.requests.values()].filter(r => (r.status >= 400 || (r.failed && r.failed !== 'canceled')) && r.url.startsWith('http'));
    check('load', `No failed requests at ${at}`, !bad.length, bad.map(r => `${r.status ?? r.failed} ${r.url}`));
  }

  function boxes(m, at, state, only) {
    const tests = {
      sideways: ['No sideways scroll', m.sideways > 0 ? [`${m.sideways} px too wide`] : [], ...m.spill],
      overlap: ['No text on top of other text', m.overlap], covered: ['Every control can be pressed', m.covered], cut: ['No button text is cut off', m.cut],
      faint: ['Text contrast meets WCAG AA', m.faint], small: ['Controls are at least 24 px', m.small], unnamed: ['Every control has a name', m.unnamed],
      dead: ['Every in-page link has a target', m.dead], basics: ['Language, title and headings', [...m.basics, ...m.twice.map(id => `id ${id} used twice`)]],
    };
    for (const [key, [title, found, ...more]] of Object.entries(tests)) {
      if (only && !only.includes(key)) continue;
      const all = [...found, ...more];
      check('layout', `${title} at ${at}, ${state}`, !all.length, all);
    }
  }

  async function keyboard(tab, at) {
    // Smooth scrolling would still be on its way when the position is read.
    await tab.ev(() => { document.documentElement.style.scrollBehavior = 'auto'; document.activeElement?.blur(); window.scrollTo(0, 0); });
    let out = 0;
    for (let i = 0; i < 250 && out < 2; i++) {
      await tab.key('Tab', 'Tab', 9);
      const step = await tab.ev(focusStep);
      if (step === 'again') break;
      if (step === 'out') out++;
      // A box may still be scrolling, or a picture that loads late may have moved the control. Wait, let the browser focus it again, and look once more. A control under something stays hidden.
      if (await tab.ev(() => window.__audit.hidden.length > (window.__audit.known ??= 0))) {
        await sleep(600);
        await tab.ev(() => { const m = window.__audit, el = document.activeElement; el.blur(); el.focus(); const r = el.getClientRects()[0]; if (r && r.top >= 0 && r.bottom <= innerHeight && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) m.hidden.pop(); m.known = m.hidden.length; });
      }
    }
    const r = await tab.ev(focusReport);
    check('keyboard', `Tab reaches every control at ${at}`, r.total > 0 && !r.missed.length, r.missed.length ? r.missed : `${r.total} controls`);
    check('keyboard', `Focus is visible at ${at}`, !r.plain.length, r.plain);
    check('keyboard', `Focus is never off screen or covered at ${at}`, !r.hidden.length, r.hidden);
  }

  async function flow(width, height) {
    const phone = width < 500, at = phone ? 'phone' : 'desktop';
    let tab;
    const step = (name, work) => guard('flow', `${name}, ${at}`, async () => {
      const found = (await work()).filter(Boolean);
      check('flow', `${name}, ${at}`, !found.length, found);
    });
    const look = () => tab.ev(screen);
    const settled = ms => tab.until(() => !/^(paper|models|check)$/.test(document.querySelector('main')?.dataset.phase ?? 'paper'), ms);
    const busy = () => tab.until(() => /^(paper|models|check)$/.test(document.querySelector('main')?.dataset.phase ?? ''), 3000);
    const press = async what => {
      const p = await tab.ev(middle, what);
      if (!p) throw new Error(`The control ${what} is missing or disabled.`);
      await tab.press(p.x, p.y);
    };
    const pick = async i => {
      // The page may still be scrolling after the step before. A press that misses the button is tried once more.
      for (let tries = 0; tries < 2; tries++) {
        const p = await tab.ev(n => { const b = document.querySelectorAll('.examples button')[n]; if (!b || b.disabled) return null; b.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, i);
        if (!p) throw new Error(`Example ${i + 1} cannot be pressed.`);
        await tab.press(p.x, p.y);
        if (await tab.until(n => document.querySelectorAll('.examples button')[n]?.ariaPressed === 'true' && document.querySelector('main').dataset.phase === 'done', 5000, i)) return;
      }
      throw new Error(`Example ${i + 1} did not open after two presses.`);
    };
    const run = async (ms = liveMs) => {
      await press('.go');
      if (!await busy()) { const s = await look(); if (s.phase !== 'done' || !s.live) return s; }
      if (!await settled(ms)) throw new Error(`Still "${(await look()).state}" after ${ms / 1000} s.`);
      return look();
    };
    const honest = s => [
      s.loose.length && `quotes that are not in the text shown: ${s.loose.join('; ')}`,
      s.halves.length && `same or different without both quotes: ${s.halves.join(', ')}`,
    ];

    await guard('flow', `Page opens, ${at}`, async () => { tab = await chrome.open(page('/check'), { width, height, mobile: phone }); });
    if (!tab) return;
    const start = await look();
    check('flow', `Page is ours and not a login wall, ${at}`, /caveat atlas/i.test(await tab.ev(() => document.title)), [await tab.ev(() => document.title)]);
    if (phone) { // a first visit: nothing is stored yet, and the page waits for a press before it downloads the AI
      await tab.send('Network.clearBrowserCache');
      await tab.send('Storage.clearDataForOrigin', { origin: home, storageTypes: 'cache_storage,indexeddb' });
      await step('Stop also stops the first AI download', async () => {
        await press('.go');
        const model = () => [...tab.requests.values()].filter(r => /\/models\//.test(r.url));
        for (let i = 0; i < 50 && !model().length; i++) await sleep(40);
        if (!model().length) return [`no download started: ${(await look()).state}`];
        if (!await tab.ev(middle, '=^stop$')) return ['there is no Stop button during the download'];
        const before = model().length, old = new Set(model().map(r => r.session));
        await press('=^stop$');
        await sleep(250); // a file that was asked for just before Stop does not count
        const settledAt = model().length;
        await sleep(900);
        const again = model().slice(before).filter(r => !old.has(r.session)).length, late = model().length - settledAt;
        return [again && `the download starts again after Stop: ${again} new requests`, !again && late && `the old download goes on after Stop: ${late} new requests`];
      });
    }
    if (!phone) check('flow', 'AI may use several CPU threads (cross-origin isolated)', await tab.ev(() => crossOriginIsolated), ['crossOriginIsolated is false, so the models run on one thread']);

    await step('Every example opens', async () => {
      const bad = [], names = await tab.ev(() => [...document.querySelectorAll('.examples button')].map(b => b.textContent));
      if (!names.length) return ['no example button found'];
      for (const [i, name] of names.entries()) {
        await pick(i);
        const s = await look();
        bad.push(...honest(s).filter(Boolean).map(x => `${name}: ${x}`), s.rows.length !== 5 && `${name}: ${s.rows.length} rows, not 5`, !s.saved && `${name}: not marked as a saved result`, /retract/i.test(s.title) && `${name}: retracted paper`);
      }
      await pick(0);
      return bad;
    });

    if (!phone) await step('The copied caveat quotes the paper word for word', async () => {
      await tab.ev(() => { navigator.clipboard.writeText = async text => { window.__copied = text; }; });
      await press('=^copy the caveat$');
      const text = await tab.until(() => window.__copied, 2000), source = await tab.ev(() => document.querySelector('.paper').textContent + document.querySelector('.words').textContent);
      if (!text) return ['nothing was copied'];
      const quotes = [...text.matchAll(/\u201c(.+?)\u201d/g)].map(m => m[1]);
      return [!/^Caveat: /.test(text) && `starts with "${text.slice(0, 30)}"`, !quotes.length && 'no quote in it', !/https:\/\//.test(text) && 'no link to the paper', /undefined|null|\(\)/.test(text) && text, ...quotes.filter(q => !source.includes(q)).map(q => `not in the paper or the claim: ${q}`)];
    });

    await step('Example runs live, pressed while the models load', async () => {
      const s = await run();
      const paper = [...tab.requests.values()].filter(r => /\/api\/paper/.test(r.url)).at(-1);
      const served = paper ? await tab.body(paper) : '';
      const strings = []; try { JSON.parse(served, (k, v) => { if (typeof v === 'string') strings.push(v); return v; }); } catch { /* reported below */ }
      const foreign = s.rows.filter(r => r.quote && strings.length && !strings.some(t => t.includes(r.quote))).map(r => r.quote.slice(0, 60));
      const moved = s.phase === 'done' && s.live ? s.rows.filter((r, i) => r.status !== start.rows[i]?.status || r.quote !== start.rows[i]?.quote).map(r => `${r.name}: ${r.status} "${r.quote.slice(0, 50)}"`) : [];
      await shots?.(tab, `live-${at}`);
      const why = tab.errors.map(e => e.text.slice(0, 160));
      return [s.phase !== 'done' && `ended as "${s.phase}": ${s.state}`, ...(s.phase === 'done' ? [] : why), s.phase === 'done' && !s.live && `not marked as live: ${s.state}`,
        s.phase === 'done' && s.rows.length !== 5 && `${s.rows.length} rows, not 5`, s.claim !== start.claim && 'the claim text changed', moved.length && `the live result differs from the saved one: ${moved.join('; ')}`, foreign.length && `quotes the paper service never sent: ${foreign.join('; ')}`, ...honest(s)];
    });
    const live = await look();
    if (live.phase === 'done' && live.live) boxes(await tab.ev(layout), `${width}x${height}`, 'live result', ['sideways', 'overlap', 'covered', 'cut', 'faint']);

    await step('Stop stops', async () => {
      const sent = () => [...tab.requests.values()].filter(r => /\/api\/paper/.test(r.url)).length;
      // On a fast device a check can end before the test presses Stop, so it tries again.
      for (let n = 0; n < 4; n++) {
        if (!(await look()).rows.length || (await look()).phase !== 'done') await pick(0);
        await press('.go');
        if (!await busy()) continue;
        const before = sent();
        try { await press('=^stop$'); } catch (error) { if ((await look()).phase === 'done') continue; throw error; }
        await sleep(900);
        const s = await look();
        return [/^(paper|models|check)$/.test(s.phase) && `still running after Stop: "${s.state}"`, sent() > before && 'Stop sent the paper request again', s.phase === 'error' && `shows an error: ${s.state}`];
      }
      // Every run was faster than the test. Hold the paper request open, so that there is something to stop.
      await tab.ev(() => { const real = window.fetch; window.__fetch = real; window.fetch = (u, o) => (/\/api\/paper/.test(String(u?.url ?? u)) ? new Promise((_, no) => o?.signal?.addEventListener('abort', () => no(o.signal.reason))) : real(u, o)); });
      try {
        await put(tab, '#paper', '10.1371/journal.pone.0115069'); await press('.go');
        if (!await busy()) return ['a run that waits for the paper does not show as busy'];
        await press('=^stop$'); await sleep(900);
        const s = await look();
        return [/^(paper|models|check)$/.test(s.phase) && `still running after Stop: "${s.state}"`, s.phase === 'error' && `shows an error: ${s.state}`];
      } finally { await tab.ev(() => { window.fetch = window.__fetch; }); await pick(0); }
    });
    await settled(liveMs);

    await step('An edited claim runs with Enter', async () => {
      await pick(0);
      await fill(tab, `  ${EDITED}`); // a pasted claim often brings spaces along
      const cleared = await look();
      await tab.key('Enter', 'Enter', 13, '\r');
      if (!await busy()) return [`Enter did not start a run: ${(await look()).state}`];
      if (!await settled(liveMs)) return ['did not finish'];
      const s = await look();
      return [cleared.rows.some(r => r.claim) && 'old rows stay on screen while the claim is edited', s.phase !== 'done' && `ended as "${s.phase}": ${s.state}`, s.claim.trim() !== EDITED && `claim shown: "${s.claim}"`, ...honest(s)];
    });

    if (!phone) await step('Pasted text stays on this device', async () => {
      await put(tab, '#paper', PASTED);
      const mark = tab.requests.size, s = await run();
      const left = [...tab.requests.values()].slice(mark).filter(r => /unpublished|water maze/i.test(decodeURIComponent(safe(r.url)) + r.body));
      return [s.phase !== 'done' && `ended as "${s.phase}": ${s.state}`, !/pasted/i.test(s.meta) && `paper is labelled "${s.meta}"`, left.length && `the text was sent to ${left[0].url}`, s.sentences < 9 && `${s.sentences} sentences read, not 9 or more`, ...honest(s)];
    });

    if (!phone) await step('Changing the paper clears the old result', async () => {
      await pick(0);
      await put(tab, '#paper', '10.7717/peerj.4375');
      const s = await look();
      return [s.rows.some(r => /^(same|different|not-stated)$/.test(r.status)) && `"${s.headline}" stays on screen for a paper that was not read`];
    });

    if (!phone) await step('A short private paste stays on this device', async () => {
      await put(tab, '#paper', 'We gave 20 mice an unpublished drug. They slept longer.');
      const mark = tab.requests.size;
      await run();
      const left = [...tab.requests.values()].slice(mark).filter(r => /unpublished/i.test(decodeURIComponent(safe(r.url)) + r.body));
      return [left.length && `the text was sent to ${new URL(left[0].url).pathname}`];
    });

    await step('A wrong DOI is explained', async () => {
      await put(tab, '#paper', '10.9999/no-such-paper-000');
      const s = await run(30_000);
      return [s.phase !== 'error' && `ended as "${s.phase}": ${s.state}`, s.state.length < 15 && `message: "${s.state}"`, RAW.test(s.state) && `raw error shown: ${s.state}`,
        !/found|check|find/i.test(s.state) && `does not say that the paper was not found: ${s.state}`, s.title && !/appears here/.test(s.title) && `still shows the last paper: ${s.title.slice(0, 50)}`];
    });

    await step('No connection is explained, and it recovers', async () => {
      await put(tab, '#paper', phone ? 'PMC4267717' : '10.1371/journal.pone.0115069'); // not opened before, so the browser cache cannot answer
      await tab.offline(true);
      if (!await tab.until(() => fetch(`/icon.svg?${Math.random()}`).then(() => false, () => true), 5000)) return ['the audit could not take the page offline'];
      let s;
      try { s = await run(30_000); } finally { await tab.offline(false); }
      const back = await run();
      return [s.phase !== 'error' && `ended as "${s.phase}": ${s.state}`, RAW.test(s.state) && `raw error shown: ${s.state}`, !/offline|connect|network|internet|answer/i.test(s.state) && `does not mention the connection: ${s.state}`, back.phase !== 'done' && `after reconnecting: ${back.state}`];
    });

    if (!phone) await step('A retracted paper carries a warning', async () => {
      await put(tab, '#paper', '10.1016/S0140-6736(97)11096-0');
      const s = await run();
      return [!s.retracted && `the page never says the paper was retracted (${s.phase}: ${s.state.slice(0, 90)})`];
    });

    // The visitor changes the page with the links of the app, so the loaded models and the open claim come along.
    const visit = async (path, wait) => { await tab.ev(p => document.querySelector(`nav a[href="${p}"], footer a[href="${p}"]`).click(), path); if (!await tab.until(s => Boolean(document.querySelector(s)), 8000, wait)) throw new Error(`The page ${path} did not open.`); await sleep(700); };
    if (!phone) await step('One claim is compared with several papers', async () => {
      await pick(0);
      await visit('/compare', '#compare .go');
      await press('#compare .go');
      const over = () => tab.until(() => document.querySelector('#compare .go')?.textContent !== 'Stop', liveMs);
      await tab.until(() => document.querySelector('#compare .go')?.textContent === 'Stop', 2000);
      if (!await over()) return ['did not finish'];
      const t = await tab.ev(() => ({ said: document.querySelector('#compare [role=status]').textContent, rows: [...document.querySelectorAll('#compare tbody tr')].map(r => ({ title: r.querySelector('th').innerText, bare: [...r.querySelectorAll('td[data-status=same],td[data-status=different]')].filter(c => !c.querySelector('q')?.textContent.trim()).length, failed: r.querySelector('td[data-status=waiting]')?.textContent })) }));
      check.note('comparison', t.said.slice(0, 90));
      const bad = [!t.rows.length && `no papers: ${t.said}`, t.rows.length && t.rows.every(r => r.failed) && `every paper failed: ${t.rows[0].failed}`, t.rows.some(r => r.bare) && 'a cell says same or different without a quote', RAW.test(t.rows.map(r => r.failed ?? '').join(' ')) && 'a raw error is shown'];
      const link = await tab.ev(middle, '#compare tbody a');
      if (link) {
        // The models are warm, so this check can end before anyone sees it run. The address and the Paper box must change to the pressed paper.
        const opened = () => { const at = new URLSearchParams(location.hash.slice(1)).get('paper'); return at && document.querySelector('#paper')?.value === at ? at : ''; };
        const wanted = await tab.ev(() => new URLSearchParams(document.querySelector('#compare tbody a').hash.slice(1)).get('paper')), before = await tab.ev(opened);
        await tab.press(link.x, link.y);
        if (!wanted || before === wanted) bad.push(`the test cannot tell if the paper opened: it was open before (${before})`);
        else if (!await tab.until(opened, 3000) || await tab.ev(opened) !== wanted) bad.push('pressing a paper in the table does not open it in the checker');
        else { await settled(liveMs); const s = await look(); if (s.phase !== 'done') bad.push(`opening a paper from the table ended as "${s.phase}": ${s.state}`); }
      }
      return bad;
    });

    if (!await tab.ev(() => Boolean(document.querySelector('#paper')))) await visit('/check', '#paper');
    await step('The stored graph is read, and a paper shows its own figures', async () => {
      await pick(0);
      const title = await tab.ev(() => document.querySelector('.paper h2').textContent.trim());
      await visit('/graphs', '#figures');
      const values = await tab.until(() => { const all = [...document.querySelectorAll('#figures ol b')].map(b => Number(b.textContent)); return all.length ? all : null; }, 8000);
      const bad = [!values && 'no value was read from the stored graph', values && values.some(v => !(v >= 25 && v <= 45)) && `values outside its axis of 30 to 38: ${values}`];
      if (phone) return bad;
      if (!await tab.until(name => document.querySelector('#figures [role=status]').textContent.includes(name), 5000, title)) bad.push('the page does not name the paper that is open');
      await press('#figures .go');
      const shown = () => tab.ev(() => { const i = document.querySelector('#figures img'); return { drawn: Boolean(i?.complete && i.naturalWidth), from: i?.getAttribute('src') ?? '', said: document.querySelector('#figures [role=status]').textContent, tabs: document.querySelectorAll('#figures [aria-pressed]').length }; });
      if (!await tab.until(() => { const i = document.querySelector('#figures img'); return i?.getAttribute('src').startsWith('/api/figure-image') && i.complete; }, 25_000)) return [...bad, `the figures of the paper did not open: ${(await shown()).said} ${[...tab.requests.values()].filter(r => /api\/figures/.test(r.url)).at(-1)?.url}`];
      const s = await shown();
      check.note('figures', `${s.tabs || 1} opened from the example paper`);
      return [...bad, !s.drawn && `the image did not draw: ${s.from}`];
    });

    if (!phone) await step('A shared link opens the same check', async () => {
      const from = tab.requests.size;
      await tab.send('Page.navigate', { url: `${home}/check#${new URLSearchParams({ claim: '  Handwriting helps children remember.', paper: start.input })}` });
      await tab.ev(() => { window.before = true; });
      await tab.send('Page.reload');
      await sleep(400);
      if (!await tab.until(() => !window.before && /^(done|error)$/.test(document.querySelector('main')?.dataset.phase) && !/^saved/i.test(document.querySelector('.state').textContent), liveMs)) return ['did not finish'];
      const s = await look();
      const wrong = s.rows.filter(r => r.claim && !s.claim.includes(r.claim)).map(r => r.name);
      const marks = await tab.ev(() => [...document.querySelectorAll('.mark')].map(m => m.textContent));
      const plain = s.claim.trim() !== 'Handwriting helps children remember.';
      return [s.phase !== 'done' && `ended as "${s.phase}": ${s.state}`, wrong.length && `claim words not in the claim: ${wrong.join(', ')}`, plain && `the claim is shown as "${s.claim}" with ${marks.length} highlights`,
        [...tab.requests.values()].slice(from).some(r => /Handwriting(\+|%20| )helps/.test(r.url.split('#')[0] + r.body)) && 'the claim was sent to the server'];
    });

    const all = [...tab.requests.values()].filter(r => r.url.startsWith('http'));
    const told = all.filter(r => /Writing by hand improves|Typing improves memory/i.test(decodeURIComponent(safe(r.url)) + r.body));
    check('privacy', `The claim never leaves the browser, ${at}`, !told.length, told.map(r => r.url));
    const others = [...new Set(all.map(r => new URL(r.url).origin))].filter(o => o !== home);
    check('privacy', `No other site is contacted, ${at}`, !others.length, others);
    const crashed = tab.errors.filter(e => /exception|crash/.test(e.kind));
    check('flow', `No uncaught error in the page or its worker, ${at}`, !crashed.length, crashed.map(e => e.text));
    const parts = all.filter(r => /\/(models|vendor)\//.test(r.url)), mb = Math.round(parts.reduce((sum, r) => sum + r.bytes, 0) / 1e6);
    check.note(`AI files over the network, ${at}`, `${mb} MB in ${parts.length} requests`);
    const said = Number(start.state.match(/(\d+) MB/)?.[1]);
    if (said) check.note(`download size on the page, ${at}`, `${said} MB. The count above includes files that were stopped or asked for twice.`);
    if (live.live) check.note(`first live run, ${at}`, live.state);
    await tab.close();
  }

  async function guard(area, name, work) { try { await work(); } catch (error) { check(area, name, false, [error.message]); } }
  async function fill(tab, text) {
    if (!await tab.ev(() => Boolean(document.querySelector('textarea.words')))) {
      const p = await tab.ev(middle, '=^edit claim$');
      if (!p) throw new Error('There is no "Edit claim" button.');
      await tab.press(p.x, p.y);
      await tab.until(() => document.activeElement?.matches('textarea.words'), 2000);
    }
    await put(tab, 'textarea.words', text);
  }
  async function put(tab, selector, text) {
    if (!await tab.until(s => { const e = document.querySelector(s); if (!e || e.disabled) return false; e.focus(); e.select(); return true; }, 5000, selector)) throw new Error(`The field ${selector} is missing or disabled.`);
    await tab.type(text);
  }
}

const safe = url => url.replace(/%(?![0-9a-f]{2})/gi, '%25');

// A small driver for headless Chrome over its own DevTools protocol, so the audit needs no package.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const sleep = ms => new Promise(done => setTimeout(done, ms));

const CHROME = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
];

export async function launch() {
  const exe = CHROME.find(p => p && existsSync(p));
  if (!exe) throw new Error('Chrome was not found. Set CHROME_PATH.');
  const home = process.env.AUDIT_TMP ?? tmpdir(), remove = dir => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); } catch { /* removed by a later run */ } };
  // A run that was cut off leaves about 200 MB behind.
  for (const name of readdirSync(home)) if (name.startsWith('audit-chrome-')) { const dir = path.join(home, name); if (Date.now() - statSync(dir).mtimeMs > 3_600_000) remove(dir); }
  const profile = mkdtempSync(path.join(home, 'audit-chrome-'));
  // Ubuntu runners can refuse Chrome's sandbox. There it opens only our own site, on a machine that is thrown away.
  const extra = process.env.CI && process.platform === 'linux' ? ['--no-sandbox'] : [];
  const proc = spawn(exe, [...extra, '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank'], { stdio: 'ignore' });
  let port = '', where = '';
  for (let i = 0; i < 150 && !where; i++) {
    await sleep(100);
    try { [port, where] = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); } catch { /* not started yet */ }
  }
  if (!where) { proc.kill(); throw new Error('Chrome did not start within 15 seconds.'); }
  const socket = new WebSocket(`ws://127.0.0.1:${port}${where.trim()}`);
  await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = () => no(new Error('Chrome refused the connection.')); });

  let next = 0;
  const waiting = new Map(), tabs = new Map(); // session id -> tab; a tab's workers have sessions of their own
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
    const id = ++next;
    const timer = setTimeout(() => { waiting.delete(id); no(new Error(`${method} did not answer in 30 s`)); }, 30_000);
    waiting.set(id, { ok: v => { clearTimeout(timer); ok(v); }, no: e => { clearTimeout(timer); no(e); } });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) {
      const job = waiting.get(m.id);
      waiting.delete(m.id);
      return m.error ? job?.no(new Error(`${m.error.message}`)) : job?.ok(m.result);
    }
    tabs.get(m.sessionId)?.on(m.method, m.params, m.sessionId);
  };

  async function open(url, { width, height, mobile = false, before = '' }) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const errors = [], requests = new Map(), workers = new Set();
    let offline = false;
    const network = s => send('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }, s);
    const tab = {
      errors, requests,
      on(method, p, from) {
        if (method === 'Target.attachedToTarget') {
          const s = p.sessionId;
          tabs.set(s, tab); workers.add(s);
          // The worker is paused until its errors and requests can be seen.
          Promise.all([send('Runtime.enable', {}, s), send('Network.enable', {}, s), offline && network(s)]).catch(() => {})
            .finally(() => send('Runtime.runIfWaitingForDebugger', {}, s).catch(() => {}));
        }
        if (method === 'Target.detachedFromTarget') { workers.delete(p.sessionId); tabs.delete(p.sessionId); }
        if (method === 'Inspector.targetCrashed') errors.push({ kind: 'crash', text: 'The page or its worker crashed.' });
        if (method === 'Runtime.exceptionThrown') errors.push({ kind: 'exception', text: (p.exceptionDetails.exception?.description ?? p.exceptionDetails.text).slice(0, 300) });
        if (method === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push({ kind: 'console', text: p.args.map(a => a.value ?? a.description).join(' ').slice(0, 300) });
        if (method === 'Log.entryAdded' && p.entry.level === 'error') errors.push({ kind: 'log', text: `${p.entry.text} ${p.entry.url ?? ''}`.slice(0, 300) });
        if (method === 'Network.requestWillBeSent') requests.set(p.requestId, { id: p.requestId, session: from, url: p.request.url, method: p.request.method, body: p.request.postData ?? '', bytes: 0 });
        const r = requests.get(p?.requestId);
        if (!r) return;
        if (method === 'Network.responseReceived') Object.assign(r, { status: p.response.status, cached: Boolean(p.response.fromDiskCache) });
        if (method === 'Network.dataReceived') r.bytes += p.encodedDataLength; // a download that is stopped never reports its total
        if (method === 'Network.loadingFinished') Object.assign(r, { done: true, bytes: p.encodedDataLength });
        if (method === 'Network.loadingFailed') Object.assign(r, { done: true, failed: p.canceled ? 'canceled' : p.errorText });
      },
      send: (method, params) => send(method, params, sessionId),
      async ev(fn, ...args) {
        const expression = `(${fn})(${args.map(a => JSON.stringify(a) ?? 'undefined').join(',')})`;
        const r = await tab.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
        if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).slice(0, 300));
        return r.result.value;
      },
      async until(fn, ms, ...args) {
        for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) { const v = await tab.ev(fn, ...args); if (v) return v; }
        return null;
      },
      async key(key, code, number, text) {
        const base = { key, code, windowsVirtualKeyCode: number };
        await tab.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...base });
        await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
      },
      type: text => tab.send('Input.insertText', { text }),
      async press(x, y) {
        // A phone page that is too wide is zoomed out, and the pointer works in screen pixels.
        const zoom = mobile ? width / Math.max(width, await tab.ev(() => innerWidth)) : 1;
        x *= zoom; y *= zoom;
        for (const type of ['mousePressed', 'mouseReleased']) await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      },
      size: (w, h, m = false) => tab.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: m }),
      async offline(value) { offline = value; await Promise.all([sessionId, ...workers].map(s => network(s).catch(() => {}))); },
      body: r => send('Network.getResponseBody', { requestId: r.id }, r.session).then(b => b.body, () => ''),
      shot: async () => Buffer.from((await tab.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'),
      close: () => send('Target.closeTarget', { targetId }).catch(() => {}),
    };
    tabs.set(sessionId, tab);
    for (const domain of ['Runtime', 'Page', 'Log', 'Inspector']) await tab.send(`${domain}.enable`);
    await tab.send('Network.enable', { maxPostDataSize: 1_000_000 });
    await tab.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    await tab.size(width, height, mobile);
    if (mobile) await tab.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    if (before) await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: before });
    const loaded = await tab.send('Page.navigate', { url });
    if (loaded.errorText) throw new Error(`${url} did not open: ${loaded.errorText}`);
    if (!await tab.until(() => document.readyState === 'complete', 30_000)) throw new Error(`${url} did not finish loading in 30 s`);
    return tab;
  }

  async function close() {
    await send('Browser.close').catch(() => {});
    for (let i = 0; i < 30 && proc.exitCode === null; i++) await sleep(100);
    if (proc.exitCode === null) proc.kill();
    remove(profile);
  }
  return { open, close, pid: proc.pid };
}

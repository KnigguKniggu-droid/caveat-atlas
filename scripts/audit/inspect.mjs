// These functions run inside the page. Each one stands alone, because only its source text is sent there.

export function layout() {
  const visible = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const name = el => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''} "${(el.ariaLabel || el.value || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
  const clip = (rect, el) => {
    let { left, top, right, bottom } = rect;
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).overflow === 'visible') continue;
      const b = p.getBoundingClientRect();
      left = Math.max(left, b.left); top = Math.max(top, b.top); right = Math.min(right, b.right); bottom = Math.min(bottom, b.bottom);
    }
    return right - left > 1 && bottom - top > 1 ? { left, top, right, bottom } : null;
  };
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = css => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = css; pen.fillRect(0, 0, 1, 1); const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const over = (top, under) => [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const backdrop = el => {
    const layers = [];
    for (let p = el; p; p = p.parentElement) { const c = rgba(getComputedStyle(p).backgroundColor); if (c[3]) layers.push(c); if (c[3] === 1) break; }
    return layers.reduceRight((under, top) => over(top, under), [255, 255, 255, 1]);
  };
  const light = c => c.slice(0, 3).map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

  const items = [], faint = new Set(), spill = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!node.data.trim() || el.closest('script,style,noscript,next-route-announcer') || !visible(el)) continue;
    const style = getComputedStyle(el), px = parseFloat(style.fontSize), range = document.createRange();
    range.selectNodeContents(node);
    let shown = false;
    for (const r of range.getClientRects()) {
      // A line box is taller than its letters. Tight lines share boxes but not letters, so compare the letters.
      const mid = (r.top + r.bottom) / 2, seen = clip({ left: r.left + 1, right: r.right - 1, top: mid - px * 0.32, bottom: mid + px * 0.32 }, el);
      if (!seen) continue;
      shown = true;
      items.push({ el, node, ...seen });
      if (seen.right > innerWidth + 1 || seen.left < -1) spill.add(name(el));
    }
    if (!shown || el.closest(':disabled')) continue;
    const back = backdrop(el), have = ratio(over(rgba(style.webkitTextFillColor || style.color), back), back);
    const need = px >= 24 || (px >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
    if (have < need - 0.005) faint.add(`${name(el)} ${have.toFixed(2)} to 1, needs ${need}`);
  }
  const controls = [...document.querySelectorAll('a[href],button,input,textarea,select,[role=button]')].filter(visible);
  for (const el of controls) for (const r of getComputedStyle(el).display === 'inline' ? [] : el.getClientRects()) { const seen = clip(r, el.parentElement); if (seen) items.push({ el, ...seen }); if (r.right > innerWidth + 1 || r.left < -1) spill.add(name(el)); }

  // Text may scroll behind a bar that stays in place, so only compare things in the same layer.
  const layers = new Map(), layer = el => { if (!layers.has(el)) { let p = el; while (p && !/sticky|fixed/.test(getComputedStyle(p).position)) p = p.parentElement; layers.set(el, p); } return layers.get(el); };
  const overlap = new Set();
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    if ((a.node && a.node === b.node) || a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w > 2 && h > 2 && layer(a.el) === layer(b.el)) overlap.add(`${name(a.el)} and ${name(b.el)}, ${Math.round(w)} by ${Math.round(h)} px`);
  }

  const from = [scrollX, scrollY], covered = [], small = [], cut = [];
  for (const el of controls) {
    if (el.closest('.paper') && el.tagName === 'A') continue; // inside a scrolling sheet
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const area = el.closest('label')?.getBoundingClientRect() ?? el.getClientRects()[0]; // a label is part of its control
    const r = el.getClientRects()[0], hit = r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (r && !el.contains(hit)) covered.push(`${name(el)} is under ${hit ? name(hit) : 'nothing (outside the window)'}`);
    if (r && !el.disabled && getComputedStyle(el).display !== 'inline' && (area.width < 24 || area.height < 24)) small.push(`${name(el)} ${Math.round(area.width)} by ${Math.round(area.height)} px`);
    if (el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 1) cut.push(name(el));
  }
  scrollTo({ left: from[0], top: from[1], behavior: 'instant' });

  const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
  const unnamed = controls.filter(e => !(e.ariaLabel || e.textContent.trim() || e.labels?.length || e.getAttribute('aria-labelledby'))).map(name);
  return {
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    spill: [...spill], overlap: [...overlap], covered, cut, small, faint: [...faint], unnamed,
    dead: [...document.querySelectorAll('a[href^="#"]')].filter(a => a.hash.length > 1 && !a.hash.includes('=') && !document.getElementById(decodeURIComponent(a.hash.slice(1)))).map(a => a.getAttribute('href')),
    twice: [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))],
    basics: [!document.documentElement.lang && 'no page language', !document.title && 'no title', document.querySelectorAll('h1').length !== 1 && 'not exactly one h1',
      ...[...document.images].filter(i => !i.hasAttribute('alt')).map(i => `image without alt ${i.src.slice(-40)}`)].filter(Boolean),
  };
}

/** Call once per Tab press. Compares how the last control looked with focus and looks now without it. */
export function focusStep() {
  const memo = (window.__audit ??= { seen: new Set(), plain: [], hidden: [], last: null });
  const name = el => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''} "${(el.ariaLabel || el.value || el.textContent || '').trim().slice(0, 30)}"`;
  const look = el => { const s = getComputedStyle(el); return [s.outlineStyle === 'none' || !parseFloat(s.outlineWidth) ? 'none' : s.outline, s.boxShadow, s.borderColor, s.borderWidth, s.backgroundColor, s.textDecoration].join('|'); };
  if (memo.last?.el.isConnected && memo.last.look === look(memo.last.el)) memo.plain.push(name(memo.last.el));
  const el = document.activeElement;
  if (!el || el === document.body || memo.seen.has(el)) { memo.last = null; return el !== document.body && memo.seen.has(el) ? 'again' : 'out'; }
  memo.seen.add(el);
  const r = el.getClientRects()[0], x = r && Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1), y = r && Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1);
  const hit = r && document.elementFromPoint(x, y);
  if (!el.contains(hit) || r.right <= 0 || r.left >= innerWidth || r.bottom <= 0 || r.top >= innerHeight) memo.hidden.push(name(el));
  memo.last = { el, look: look(el) };
  return 'ok';
}

export function focusReport() {
  const memo = window.__audit ?? { seen: new Set(), plain: [], hidden: [] };
  const all = [...document.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex]')]
    .filter(e => e.tabIndex >= 0 && e.checkVisibility({ visibilityProperty: true }) && !e.closest('nextjs-portal'));
  const missed = all.filter(e => !memo.seen.has(e)).map(e => `${e.tagName.toLowerCase()} "${(e.ariaLabel || e.textContent || '').trim().slice(0, 30)}"`);
  delete window.__audit;
  return { total: all.length, missed, plain: memo.plain, hidden: memo.hidden };
}

/** What the page shows now, read the way a visitor would read it. */
export function screen() {
  const text = s => document.querySelector(s)?.textContent.trim() ?? '';
  const part = (li, label) => [...li.querySelectorAll('.pair')].find(p => p.querySelector('i')?.textContent.trim() === label)?.lastChild.textContent ?? '';
  const source = [...document.querySelectorAll('.paper [data-id]')].map(s => s.textContent);
  const rows = [...document.querySelectorAll('.cond')].map(li => ({ name: li.querySelector('.name')?.textContent, status: li.dataset.status, claim: part(li, 'Claim'), quote: part(li, 'Paper') }));
  return {
    phase: document.querySelector('main')?.dataset.phase, state: text('.state'), headline: text('.ledger h2'), meta: text('.paper .meta'), title: text('.paper h2'),
    claim: document.querySelector('textarea.words')?.value ?? document.querySelector('.words')?.textContent ?? '', editing: Boolean(document.querySelector('textarea.words')),
    input: document.querySelector('#paper')?.value ?? '', buttons: [...document.querySelectorAll('button')].map(b => b.textContent.trim()), sentences: source.length, rows,
    retracted: /(was|has been|is) retracted/i.test(document.body.innerText), live: /^checked (live )?on this device/i.test(text('.state')), saved: /^saved/i.test(text('.state')),
    loose: rows.filter(r => r.quote && !source.some(s => s.includes(r.quote))).map(r => `${r.name}: ${r.quote.slice(0, 60)}`),
    halves: rows.filter(r => /^(same|different)$/.test(r.status) && !(r.quote.trim() && r.claim.trim())).map(r => r.name),
  };
}

/** Finds a control by selector or by its words, brings it into view and returns its middle. */
export function middle(what) {
  const el = what.startsWith('=') ? [...document.querySelectorAll('button,a')].find(b => new RegExp(what.slice(1), 'i').test(b.textContent)) : document.querySelector(what);
  if (!el || el.disabled) return null;
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
  const r = el.getClientRects()[0];
  return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

'use client';
import './frame.css';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { hold, onMotion, setStopped, still } from './core';
import { drive } from './frame-bar';

/** The tools stand in the bar. Everything about them stands at the foot of each page. */
const TOOLS: [string, string][] = [['Check conditions', '/check'], ['Compare papers', '/compare'], ['Whole draft', '/draft'], ['Graphs', '/graphs']];
const ABOUT: [string, string][] = [['Examples', '/examples'], ['How it works', '/how'], ['Accuracy', '/accuracy'], ['Limits', '/limits'], ['Credits', '/credits']];
const here = (path: string, href: string) => (path === href || path.startsWith(`${href}/`) ? 'page' as const : undefined);

function Motion() {
  const off = useSyncExternalStore(onMotion, still, () => false);
  return <button type="button" className="nav-motion" onClick={() => setStopped(!off)}>{off ? 'Play motion' : 'Pause motion'}</button>;
}

function Face({ path, ghost = false, open, onOpen }: { path: string; ghost?: boolean; open: boolean; onOpen: () => void }) {
  const tab = ghost ? -1 : undefined;
  return (
    <div className="nav-face" data-ground="paper" aria-hidden={ghost || undefined} style={ghost ? { clipPath: 'inset(100% 0 0 0)', visibility: 'hidden' } : undefined}>
      <Link className="nav-brand" href="/" tabIndex={tab}><span>Caveat</span> <span>Atlas</span></Link>
      <div className="nav-links">{TOOLS.map(([name, href]) => <Link key={href} href={href} tabIndex={tab} aria-current={here(path, href)}><span>{name}</span></Link>)}</div>
      <button type="button" className="nav-menu" tabIndex={tab} aria-haspopup="dialog" aria-expanded={open} onClick={onOpen}>Menu</button>
    </div>
  );
}

export function Nav({ path }: { path: string }) {
  const bar = useRef<HTMLElement>(null), sheet = useRef<HTMLDialogElement>(null), back = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  // Each page has its own grounds, so the bar reads them again on every page.
  useEffect(() => (bar.current ? drive(bar.current) : undefined), [path]);

  const show = () => {
    const d = sheet.current;
    if (!d || d.open) return;
    back.current = document.activeElement as HTMLElement | null;
    hold(true);
    d.showModal();
    setOpen(true);
  };
  const free = useCallback(() => {
    hold(false);
    setOpen(false);
  }, []);
  /** Plays the wipe backwards, then hands the focus back. A new page closes it at once. */
  const hide = useCallback(async (now = false) => {
    const d = sheet.current;
    if (!d?.open || d.dataset.closing) return;
    if (!now && !still()) {
      d.dataset.closing = 'yes';
      await Promise.all(d.getAnimations({ subtree: true }).map(a => a.finished.catch(() => {})));
    }
    d.close(); delete d.dataset.closing; free();
    if (!now) back.current?.focus({ preventScroll: true });
  }, [free]);
  useEffect(() => { void hide(true); }, [path, hide]);

  useEffect(() => {
    const d = sheet.current;
    if (!d) return;
    const cancel = (e: Event) => { e.preventDefault(); void hide(); };
    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const stops = [...d.querySelectorAll<HTMLElement>('a[href], button')].filter(x => x.offsetParent !== null), at = document.activeElement;
      if (e.shiftKey && at === stops[0]) { e.preventDefault(); stops.at(-1)?.focus(); }
      else if (!e.shiftKey && at === stops.at(-1)) { e.preventDefault(); stops[0].focus(); }
    };
    d.addEventListener('cancel', cancel); d.addEventListener('keydown', trap);
    return () => { d.removeEventListener('cancel', cancel); d.removeEventListener('keydown', trap); if (d.open) d.close(); free(); };
  }, [hide, free]);

  // A press on the page you are already on only closes the menu.
  const row = ([name, href]: [string, string]) => <li key={href}><Link href={href} aria-current={here(path, href)} onClick={() => { if (path === href) void hide(true); }}><span>{name}</span></Link></li>;
  return (
    <>
      <nav className="nav" ref={bar} aria-label="Caveat Atlas" data-top="">
        <a className="nav-skip" href="#content">Skip to the content</a>
        <Face path={path} open={open} onOpen={show} />
        <Face path={path} open={open} onOpen={show} ghost />
      </nav>
      <dialog className="menu" ref={sheet} aria-label="Menu">
        <div className="menu-bar"><Link href="/" onClick={() => { if (path === '/') void hide(true); }}>Caveat Atlas</Link><button type="button" onClick={() => void hide()}>Close</button></div>
        <ul className="menu-tools">{TOOLS.map(row)}</ul>
        <ul className="menu-about">{ABOUT.map(row)}</ul>
        <div className="menu-foot"><Motion /></div>
      </dialog>
    </>
  );
}

/** The end of every page: where else to go. */
export function Foot({ path }: { path: string }) {
  return (
    <footer className="foot-bar" data-ground="paper">
      <nav aria-label="About this app">{ABOUT.map(([name, href]) => <Link key={href} href={href} aria-current={here(path, href)}>{name}</Link>)}</nav>
      <Motion />
    </footer>
  );
}

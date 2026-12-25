'use client';

import './atlas.css';
import './controls.css';
import './more.css';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { session } from '@/check/session';
import { goTo, smooth, still, useSmoothScroll } from './core';
import { Foot, Nav } from './Frame';
import { groundOf } from './frame-ground';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
/** What every page shares: the bar, the foot, the smooth scroller and the way links behave. */
export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname(), first = useRef(true), back = useRef(false), turn = useRef<HTMLDivElement>(null);
  useSmoothScroll();
  // A new page starts at its top. Back and Forward keep the place that the browser remembers.
  useEffect(() => {
    const pop = () => { back.current = true; };
    addEventListener('popstate', pop);
    return () => removeEventListener('popstate', pop);
  }, []);
  useIsoLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    const id = location.hash.slice(1), place = id && !id.includes('=') ? document.getElementById(id) : null;
    if (place) goTo(place, true);
    else if (!back.current) { smooth()?.scrollTo(0, { immediate: true, force: true }); scrollTo({ top: 0, behavior: 'instant' }); }
    back.current = false;
    // The next sheet of the atlas: the page before it is wiped away upwards.
    if (!still()) turn.current?.animate([{ transform: 'none' }, { transform: 'translateY(-100%)' }], { duration: 460, easing: 'cubic-bezier(.76, 0, .24, 1)' });
  }, [path]);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const link = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]');
      if (!link || link.origin !== location.origin) return;
      if (turn.current) turn.current.style.background = groundOf(document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('[data-ground]') ?? null).paint;
      if (/(claim|example)=/.test(link.hash)) { session.pressed = true; return; }
      // A place on this page: travel there and take the keyboard along.
      const id = link.hash.slice(1), target = id && link.pathname === location.pathname && !id.includes('=') ? document.getElementById(id) : null;
      if (!target || e.defaultPrevented) return;
      e.preventDefault(); goTo(target);
      if (!target.matches('a[href], button, input, textarea, select, [tabindex]')) target.tabIndex = -1;
      target.focus({ preventScroll: true });
    };
    document.addEventListener('click', click, true);
    return () => document.removeEventListener('click', click, true);
  }, []);
  return (
    <div className="atlas">
      <Nav path={path} />
      {children}
      <Foot path={path} />
      <div className="turn" ref={turn} aria-hidden="true" />
    </div>
  );
}

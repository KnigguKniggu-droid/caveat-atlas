'use client';

import { useEffect } from 'react';
import { comparePapers } from '@/check/papers';
import { engine } from '@/check/engine';
import { loadPaper } from '@/check/load';
import { verify } from '@/check/verify';

export function Lab() {
  useEffect(() => {
    Object.assign(window, {
      checkLive: async (claim: string, id: string) => { const paper = await loadPaper(id); return { paper, result: verify(await engine.check(claim, paper), claim, paper) }; },
      compareLive: (claim: string) => comparePapers(claim, () => {}),
    });
    return () => engine.stop();
  }, []);
  return <p>Test page for the scripts in this repository.</p>;
}

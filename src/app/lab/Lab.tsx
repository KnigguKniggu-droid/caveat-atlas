'use client';

import { useEffect } from 'react';
import { parseDraft } from '@/draft/parse';
import { runDraft } from '@/draft/run';
import { comparePapers } from '@/check/papers';
import { engine } from '@/check/engine';
import { loadPaper } from '@/check/load';
import { verify } from '@/check/verify';
import { readPdf } from '@/check/pdf';

export function Lab() {
  useEffect(() => {
    Object.assign(window, {
      checkLive: async (claim: string, id: string) => { const paper = await loadPaper(id); return { paper, result: verify(await engine.check(claim, paper), claim, paper) }; },
      pdfLive: async (claim: string, input: HTMLInputElement) => { const { paper, ...pdf } = await readPdf(input.files![0]); return { pdf, paper, result: verify(await engine.check(claim, paper), claim, paper) }; },
      draftLive: (text: string) => runDraft(parseDraft(text), () => {}),
      compareLive: (claim: string) => comparePapers(claim, () => {}),
    });
    return () => engine.stop();
  }, []);
  return <p>Test page for the scripts in this repository.</p>;
}

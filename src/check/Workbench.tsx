'use client';

import { useState } from 'react';
import { Draft } from '@/draft/Draft';
import { Figures } from '@/figures/Figures';
import { Check } from './Check';
import { Compare } from './Compare';
import { FIRST } from './examples';
import type { Paper } from './types';

export function Workbench() {
  const [claim, setClaim] = useState(FIRST.claim), [paper, setPaper] = useState<Paper | null>(FIRST.paper);
  return <><Check onClaim={setClaim} onPaper={setPaper} /><Compare claim={claim} /><Draft /><Figures paper={paper} /></>;
}

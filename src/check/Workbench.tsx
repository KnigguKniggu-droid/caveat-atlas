'use client';

import { useState } from 'react';
import { Check } from './Check';
import { Compare } from './Compare';
import { FIRST } from './examples';

export function Workbench() {
  const [claim, setClaim] = useState(FIRST.claim);
  return <><Check onClaim={setClaim} /><Compare claim={claim} /></>;
}

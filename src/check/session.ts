import type { Where } from './card';
import type { Paper, Result } from './types';

export type Origin = { kind: 'live'; on: Where } | { kind: 'saved'; date: string };
export type Open = { claim: string; source: string; paper: Paper | null; result: Result | null; origin: Origin };

/**
 * What the visitor has open, kept while they move between the pages. Only the browser writes to it, and only in this tab:
 * nothing is stored or sent. `ran` is the address of the last shared check, `pressed` says that a link asked for one.
 */
export const session: { open: Open | null; kept: Open | null; ran: string; pressed: boolean; table?: unknown; draft?: unknown } = { open: null, kept: null, ran: '', pressed: false };
/** The address of one check. Everything after '#' stays in the browser. */
export const checkLink = (claim: string, paper: string) => `/check#${new URLSearchParams({ claim, paper })}`;

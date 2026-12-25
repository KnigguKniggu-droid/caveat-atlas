import { SEALED } from '@/app/numbers';

const [differentRight, different] = SEALED.different, [found, real] = SEALED.found, [sameRight, same] = SEALED.same;
/** The three counts, in the order of the page. The first two share their 30 filled squares, so the misses are seen to arrive. `cols` keeps each block close to a square; 30 filled tiles end at the end of a row. */
export const COUNTS = [
  { right: differentRight, all: different, cols: 6, yes: 'Right', no: 'Wrong' },
  { right: found, all: real, cols: 15, yes: 'Found', no: 'Missed' },
  { right: sameRight, all: same, cols: 18, yes: 'Right', no: 'Wrong' },
];
/** Who made the blind tests. It stands wherever their counts are shown. */
export const WHO = 'An AI assistant wrote the test claims and the answers. No outside expert has reviewed them, and real claims can be harder than ours.';

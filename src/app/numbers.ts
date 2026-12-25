// Every test number the page shows. The page only lays them out, so a new design cannot change a number and a new test needs no new design.

/** Sealed test C: 42 claims on 14 open-access papers, run once on the engine at tag engine-freeze. */
export const SEALED = { claims: 42, papers: 14, tag: 'engine-freeze', different: [12, 13], same: [66, 80], found: [12, 47] } as const;

/** The same test by condition: right and said for Different, right and said for Same, real differences found and present. */
export const TEST: [string, number, number, number, number, number, number][] = [
  ['Who or what', 7, 7, 20, 21, 7, 13],
  ['Method', 0, 1, 13, 18, 0, 10],
  ['Setting', 3, 3, 11, 16, 3, 8],
  ['Measure', 2, 2, 17, 20, 2, 8],
  ['Value', 0, 0, 5, 5, 0, 8],
];

/** The daily GitHub job, .github/workflows/upkeep.yml, on 60 random papers. */
export const DAILY = {
  run: 'https://github.com/KnigguKniggu-droid/caveat-atlas/actions/runs/51833274529',
  papers: 60,
  rows: [
    ['The paper’s own finding is not called Different', 60, 60],
    ['A reversed finding gets a warning', 11, 13],
    ['A denied finding gets a warning', 5, 6],
    ['Swapped people or animals are not called Same', 6, 6],
    ['The wrong paper matches at most one condition', 57, 57],
  ] as [string, number, number][],
};

/** Real sentences from Wikipedia with the one paper each cites. Two AI readers judged every red mark. */
export const WIKIPEDIA = { sentences: 60, articles: 54, different: 3, differentRight: 0, sameRead: 40, sameRight: 35 } as const;

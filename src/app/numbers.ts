// Every test number the page shows. The page only lays them out, so a new design cannot change a number and a new test needs no new design.

/** Two sealed tests of 42 claims on 14 open-access papers each, with no paper in both. Each ran once on the engine rules at tag engine-freeze. First 12 of 13, 66 of 80, 12 of 47; then 8 of 9, 60 of 70, 8 of 39. */
export const SEALED = { claims: 84, papers: 28, tag: 'engine-freeze', different: [20, 22], same: [126, 150], found: [20, 86] } as const;

/** New rules that we wrote between the two tests: real differences found on our own practice claims, then in the second sealed test. The old rules found 8 of the same 39, so the new ones are not in the app. */
export const REJECTED = { practice: [75, 108], sealed: [7, 39], old: [8, 39] } as const;

/** Both tests by condition: right and said for Different, right and said for Same, real differences found and present. */
export const TEST: [string, number, number, number, number, number, number][] = [
  ['Who or what', 10, 10, 41, 45, 10, 23],
  ['Method', 1, 2, 22, 29, 1, 18],
  ['Setting', 6, 7, 26, 34, 6, 15],
  ['Measure', 3, 3, 26, 31, 3, 13],
  ['Value', 0, 0, 11, 11, 0, 17],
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

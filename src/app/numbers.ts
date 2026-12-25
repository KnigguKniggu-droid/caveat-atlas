// Every test number the page shows. The page only lays them out, so a new design cannot change a number and a new test needs no new design.

/** Three sealed tests on open-access papers, with no paper in two of them: 42 claims on 14 papers, 42 on 14 and 45 on 15. Each set was blind when it ran, once, on the version of that time. Different right 12 of 13, 8 of 9, 10 of 12. Same right 66 of 80, 60 of 70, 67 of 76. Found 12 of 47, 8 of 39, 10 of 45. */
export const SEALED = { claims: 129, papers: 43, tag: 'engine-freeze-3', different: [30, 34], same: [193, 226], found: [30, 131] } as const;

/** The third sealed test, run once on the version before and once on the version after we made one rule stricter. Both found 10 of 45. */
export const STRICTER = { before: [10, 17], after: [10, 12] } as const;

/** New rules that we wrote between the two tests: real differences found on our own practice claims, then in the second sealed test. The old rules found 8 of the same 39, so the new ones are not in the app. */
export const REJECTED = { practice: [75, 108], sealed: [7, 39], old: [8, 39] } as const;

/** All three tests by condition: right and said for Different, right and said for Same, real differences found and present. */
export const TEST: [string, number, number, number, number, number, number][] = [
  ['Who or what', 13, 13, 64, 70, 13, 32],
  ['Method', 1, 3, 36, 44, 1, 27],
  ['Setting', 13, 15, 46, 58, 13, 24],
  ['Measure', 3, 3, 33, 39, 3, 22],
  ['Value', 0, 0, 14, 15, 0, 26],
];

/** The daily GitHub job, .github/workflows/upkeep.yml: all five runs since we froze the rules, 60 random papers each. The last two ran on versions after the third blind test. 51844851588: 60 of 60, 6 of 6, 3 of 3, 9 of 9, 58 of 59. 51846758001: 60 of 60, 16 of 18, 8 of 8, 8 of 8, 59 of 59. Runs before: 51833274529, 51837248030, 51838045606. */
export const DAILY = {
  papers: 300,
  rows: [
    ['The paper’s own finding is not called Different', 299, 300],
    ['A reversed finding gets a warning', 51, 61],
    ['A denied finding gets a warning', 22, 28],
    ['Swapped people or animals are not called Same', 42, 45],
    ['The wrong paper matches at most one condition', 289, 290],
  ] as [string, number, number][],
};

/** Real sentences from Wikipedia with the one paper each cites. Two AI readers judged every red mark. */
export const WIKIPEDIA = { sentences: 60, articles: 54, different: 3, differentRight: 0, sameRead: 40, sameRight: 35, others: 131, before: 8, after: 2 } as const; // others: sentences that we did not use to write the stricter rule

// Reads which kinds of picture a caption talks about, and adds that to what the image model saw. No pictures and no network here.
// The numbers were fitted on the captions of 520 training papers (3215 panels). Order of every row: bar, line, scatter, box, heat, photo, gel, diagram, table, forest, other.
const LABELS = ['bar', 'line', 'scatter', 'box', 'heat', 'photo', 'gel', 'diagram', 'table', 'forest', 'other'];

// kind: [words that name it, weights when the figure is one panel, weights when it has several panels]
const WORDS = {
  bar: [/\b(?:bar|column) (?:charts?|graphs?|plots?|diagrams?)|\bbar[- ]?plots?|\bhistograms?|\bbars (?:represent|show|indicate|are)|\bstacked bars?/i,
    [1.75, .09, -.59, .07, -.28, -.07, -.47, -1.48, -.16, -.32, 1.48],
    [.94, .38, -.29, .15, -.31, .35, -.52, .1, -.26, -.81, .27]],
  line: [/\bkaplan[- –]meier|\bsurvival curves?|\bROC\b|\breceiver operating|\bdose[- –]response|\btime[- ]courses?|\bline (?:graphs?|charts?|plots?)|\b(?:growth|melting|calibration|standard|titration|fitted|learning|epidemic|cumulative incidence) curves?|\bspectr(?:a|um)\b|\btraces?\b|\bchromatograms?|\bcurves?\b/i,
    [-.22, 2.71, .55, .1, -.41, -1.1, -.53, -1.43, -.2, -.55, 1.07],
    [-.3, 2.09, -.72, .07, -.03, -.59, -.61, -.25, .2, .15, 0]],
  scatter: [/\bscatter[- ]?(?:plots?|grams?|graphs?|diagrams?)|\bvolcano plots?|\bPCA\b|\bprincipal component|\bfunnel plots?|\bt-?SNE\b|\bUMAP\b|\bmanhattan plots?|\bbland[- –]altman|\bcorrelations? between/i,
    [-.69, -.74, 3.38, -.58, .09, -.74, -.35, -1.14, -.13, -.79, 1.69],
    [-.41, -1.31, 2.57, .24, .26, -.83, -.74, -.86, -.33, 1.08, .35]],
  box: [/\bbox[- ]?(?:and[- ]whiskers?[- ]?)?(?:plots?|graphs?|charts?)|\bviolin[- ]?plots?|\bwhiskers?\b|\binterquartile|\bviolins?\b/i,
    [-.36, -.21, -.83, 3.05, -.3, -.63, -.42, -.9, -.14, -.34, 1.09],
    [-.48, -.04, -.08, 2.54, -.27, -.09, -.73, -.42, .01, -.7, .26]],
  heat: [/\bheat[- ]?maps?|\b(?:confusion|correlation) matri(?:x|ces)|\bhierarchical cluster/i,
    [.03, -1.14, -1.15, -.66, 3.34, .29, -.37, -1.29, -.23, -.52, 1.71],
    [-.49, -.08, -.31, -.78, 3.07, .27, -.57, -.33, -.42, -.7, .33]],
  photo: [/\bmicrographs?|\bmicroscop\w*|\bscale[- ]bars?|\bphoto(?:graph\w*|micrograph\w*|s)?\b|\bimmunofluorescen\w*|\bimmunohistochem\w*|\bhistolog\w*|\bhistopath\w*|\bMRI\b|\bCT (?:scans?|images?)|\bradiograph\w*|\bx-ray images?|\bstain(?:ed|ing)\b|\b(?:SEM|TEM) images?|\bH ?& ?E\b|\bultrasound|\bangiogra\w*|\bmagnification/i,
    [-.98, -.77, -.18, -.71, -.59, 2.78, .16, -.39, -.32, -.62, 1.62],
    [.16, .08, .09, -.02, -1.19, 2.78, -.38, -.03, -.45, -1.32, .28]],
  gel: [/\bwestern[- ]?blot\w*|\bimmuno[- ]?blot\w*|\bagarose|\bSDS[- –]PAGE|\bblots?\b|\bgel electrophoresis|\bEMSA\b|\bnorthern blot\w*|\bmolecular weight markers?/i,
    [-.29, -1.13, -.34, -.68, -.32, -.8, 3.77, -.78, -.24, -.52, 1.33],
    [.73, -.22, -.99, -.88, -.95, -.41, 4.14, -.04, -.78, -.82, .2]],
  diagram: [/\bflow[- ]?(?:charts?|diagrams?)|\bschematics?|\bPRISMA|\bCONSORT|\bdiagrams?\b|\bworkflows?|\bframework|\billustrat\w*|\boverview of|\bconceptual|\bstudy design|\bpathways?\b|\bstructures? of|\bpipeline|\barchitecture|\bmechanisms?\b/i,
    [-.53, -.89, -1.01, -.55, -.23, 0, -1.02, 3.15, .71, -.93, 1.29],
    [-.5, -.38, -.14, -.68, -.09, -.28, -.16, 2.41, .07, -.84, .6]],
  table: [/\btables?\b/i,
    [.59, -.32, -.5, .06, .36, .71, -.23, -.99, -.14, -.19, .66],
    [.17, .31, .01, -.85, .04, -1.03, -.19, .53, 1.55, -.57, .03]],
  forest: [/\bforest[- ]?plots?|\bmeta[- ]?analys\w*|\bpooled|\bhazard ratios?|\bodds ratios?/i,
    [-.87, -1.08, .39, -.46, -.27, -.68, -.29, -.24, -.19, 4.33, -.64],
    [-.73, -.6, .31, -.5, -.65, -.98, -.77, -.36, 1.09, 3.97, -.79]],
};
const START = [3.01, 2.94, 2.86, 3.38, 2, 2.34, 1.39, 2.4, 3.46, 2.55, 2.68];
const ONE = [-.28, -.1, -.05, -.84, .51, .37, .65, .39, -.89, .45, -.21];
const SILENT_ONE = [.44, .2, .14, -.78, -.51, .22, -.47, .84, -.26, -.34, .52]; // no kind is named, one panel
const SILENT_MANY = [.33, .34, .35, -.98, .57, .06, .18, -.11, -.23, -.76, .25]; // no kind is named, several panels
const EACH = [.21, -.1, -.02, .03, .42, -.03, .1, -.29, .01, -.43, .11]; // per kind named, several panels

// The caption counts 0.7 as much as the picture. Picked on validation papers.
const SHARE = 0.7;
// Below these scores a name was wrong too often on the papers used for choosing. A name that had help from a caption needs a little more.
export const SURE = 0.8, SURE_WITH_WORDS = 0.82;
// "Scatter plot" was right 26 of 33 times on unseen papers, under our bar of 80%, so readers do not see that name.
const UNNAMED = ['other', 'scatter'];

/** The kinds a caption names. */
export const named = words => Object.keys(WORDS).filter(k => WORDS[k][0].test(words));

/** Joins the image scores of one panel with the caption of its figure. `kind` is null when the two together are not sure.
 *  @param {Record<string, number>} scores image score of every kind  @param {string} words label and caption, or ''  @param {number} count panels in the figure */
export function decide(scores, words, count) {
  const seen = LABELS.reduce((a, b) => (scores[b] > scores[a] ? b : a));
  if (!words) return { guess: seen, score: scores[seen], kind: scores[seen] >= SURE && !UNNAMED.includes(seen) ? seen : null };
  const one = count === 1, found = named(words), rows = [START, ...found.map(k => WORDS[k][one ? 1 : 2])];
  if (one) rows.push(ONE);
  if (!found.length) rows.push(one ? SILENT_ONE : SILENT_MANY);
  if (!one) for (let i = 0; i < Math.min(found.length, 4); i++) rows.push(EACH);
  const sum = LABELS.map((l, i) => Math.log(scores[l] + 1e-9) + SHARE * rows.reduce((a, r) => a + r[i], 0)), top = Math.max(...sum);
  const guess = LABELS[sum.indexOf(top)], score = 1 / sum.reduce((a, v) => a + Math.exp(v - top), 0);
  // A caption covers the whole figure. With several panels it can confirm or silence a name, but not replace what the model saw.
  return { guess, score, kind: score >= SURE_WITH_WORDS && !UNNAMED.includes(guess) && (one || guess === seen) ? guess : null };
}

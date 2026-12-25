/** `images` are same-origin addresses, served by /api/figure-image. `rights` quotes the paper when it says that the
 *  figure comes from another source, whose licence can differ. Link to such a figure instead of showing it. */
export type Figure = { id: string; label: string; caption: string[]; images: string[]; rights: string | null };
/** Merged cells repeat their text in `head` and `rows`, so every cell keeps its headings.
 *  `merged` lists [row, column, height, width] for display; rows count from the first head row. */
export type Table = {
  id: string; label: string; caption: string[]; notes: string[];
  head: string[][]; rows: string[][]; merged: [number, number, number, number][];
  images: string[];
};
export type PaperFigures = {
  pmcid: string; doi: string | null; title: string; licence: string; url: string; source: string;
  figures: Figure[]; tables: Table[];
};

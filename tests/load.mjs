// The app's TypeScript is written for a bundler, so './types' has no extension. This lets Node 22.18+ read it as it is.
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

registerHooks({
  resolve(name, context, next) {
    try { return next(name, context); } catch (error) {
      if (error.code === 'ERR_MODULE_NOT_FOUND' && /^\.{1,2}\//.test(name)) return next(`${name}.ts`, context);
      throw error;
    }
  },
});

const src = process.env.AUDIT_ROOT ? pathToFileURL(`${process.env.AUDIT_ROOT}/src/check/`) : new URL('../src/check/', import.meta.url);
export const load = name => import(new URL(name, src).href);

export const paper = (sentences, extra = {}) => ({
  id: 'x', title: 'A study', url: 'https://doi.org/10.1/x', doi: '10.1/x', source: 'test', coverage: 'full-text',
  sections: [{ title: 'Methods', sentences: sentences.map((text, i) => ({ id: `s${i}`, text })) }], ...extra,
});
export const span = (claim, text) => ({ text, start: claim.indexOf(text), end: claim.indexOf(text) + text.length });
export const row = (key, claim, quote, status = 'different', sentenceId = 's0') => ({
  key, claim, paper: quote === null ? null : { quote, sentenceId, section: 'Methods' }, status, why: 'because',
});
export const result = (...rows) => ({ rows, notes: [], sentences: 1, ms: { rank: 1, compare: 1, total: 2 } });

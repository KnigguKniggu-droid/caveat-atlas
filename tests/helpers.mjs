// Shared by the tests. esbuild reads the TypeScript, so no Node flag is needed.
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
export async function bundle(entry, options = {}) {
  const out = await build({ entryPoints: [entry], absWorkingDir: root, bundle: true, write: false, platform: 'node', format: 'esm', target: 'es2022', logLevel: 'silent', define: { USE_GPU: 'false' }, ...options });
  return out.outputFiles[0].text;
}
export const load = async entry => import(`data:text/javascript;base64,${Buffer.from(await bundle(entry)).toString('base64')}`);

export const paper = (sentences, extra = {}) => ({
  id: 'x', title: 'A study', url: 'https://doi.org/10.1000/x', doi: '10.1000/x', source: 'test', coverage: 'full-text',
  sections: [{ title: 'Methods', sentences: sentences.map((text, i) => ({ id: `s${i}`, text })) }], ...extra,
});
export const span = (claim, text) => ({ text, start: claim.indexOf(text), end: claim.indexOf(text) + text.length });
export const row = (key, claim, quote, status = 'different', sentenceId = 's0') => ({ key, claim, paper: quote === null ? null : { quote, sentenceId, section: 'Methods' }, status, why: '' });
export const result = (...rows) => ({ rows, notes: [], sentences: 1, ms: { rank: 1, compare: 1, total: 2 } });

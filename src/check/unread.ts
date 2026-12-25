import { claimWords } from './find';
import type { Paper, Row } from './types';

const VERBS = /^(?:help|helps|helped|boost|boosts|boosted|raise|raises|raised|cut|cuts|half|halve|halves|halved|slash|slashes|kill|kills|stop|stops|give|gives|gave|get|gets|got|let|lets|keep|keeps|need|needs|work|works|people|someone|really|actually|always|never|even|new|scientist|scientists|prove|proves|proven|test|tests|tested|find|finds|found|say|says)$/;

/** Content words of the claim that no row compared. The reader sees them, so nothing is skipped in silence. */
export function unread(claim: string, rows: Row[], extra: string[] = []): string[] {
  let left = claim;
  for (const r of rows) if (r.claim) left = left.slice(0, r.claim.start) + ' '.repeat(r.claim.end - r.claim.start) + left.slice(r.claim.end);
  for (const words of extra) if (words) left = left.replace(words, ' ');
  const numbers = [...left.matchAll(/(?<![\w.,-])\d+(?:,\d{3})*(?:\.\d+)?%?(?![\w-])/g)].map(m => m[0]);
  return [...claimWords(left).filter(w => w.weight > 1 && !VERBS.test(w.key)).map(w => w.text), ...numbers].slice(0, 8);
}

const OTHER = /(?<![\p{L}])(?:el|los|las|una|del|que|por|para|con|les|des|une|est|dans|pour|avec|sur|der|die|das|und|ist|nicht|mit|bei|il|della|che|gli|sono|com|não|uma|dos)(?![\p{L}])/giu;
/** The word lists and the models read English only. */
export const foreign = (claim: string) => (claim.match(OTHER)?.length ?? 0) >= 2 || (claim.match(/[^\p{Script=Latin}\P{L}]/gu)?.length ?? 0) > claim.length / 3;

const stem = (word: string) => word.toLowerCase().replace(/(?:ings?|ed|es|s|e|y|ic|al|ally|er|ers)$/, '').slice(0, 9);
/** True when the paper's title and abstract hold almost none of the words that say what the claim is about. */
export function offTopic(claim: string, paper: Paper): boolean {
  const words = claimWords(claim).filter(w => w.weight > 1 && !VERBS.test(w.key)).map(w => stem(w.key)).filter(w => w.length > 2);
  if (words.length < 3) return false;
  const abstract = paper.sections.filter(s => s.type === 'abstract'), used = abstract.length ? abstract : paper.sections.slice(0, 6);
  const text = `${paper.title} ${used.flatMap(s => s.sentences.map(x => x.text)).join(' ')}`.toLowerCase();
  return words.filter(w => text.includes(w)).length < 2;
}

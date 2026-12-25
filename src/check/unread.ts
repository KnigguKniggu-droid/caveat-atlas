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

const EVERYDAY = new Set(('sell sold make makes made making able almost add added again ago alone along already anyone anything appear appeared around ask asked away back bad badly become became begin began behave believe better best big bigger biggest bit blame both bring brought build built burn burned call called came carry catch catching caught cause causes change changes check checked choose chose clearly close come comes common copy cost could count cover covered covering daily day days did die died different do does doing done double doubled down drift drifting drop dropped early easily easy eat eaten end ended enough even evening ever everyone everything exactly extra fall fallen far fast faster fell feel felt few fewer fill filled first fit five fix follow followed four fresh full fully gain go goes going gone good got great grew grow grown guess guessed guide had happen happened hard harder hardly heavy held here hit hold home hour hours huge idea important improve inside instead join judge just kind kinds knew know known large last late later lead learn learned learnt least leave left lie life light like likely little live lived long longer look looked looking lose lost lot loud love main many matter mean means meant meet met middle miss missing modern month months morning move moved much near nearly next nice night normal noticeable noticeably often old older once one only open ordinary other others out own part parts pass past pay person pick picked picture pictured place plain play played point poor possible put question quick quickly quite ran rare rarely reach read real report reported rest rise rose round run running safe safely said same sat save saw see seem seems seen send sent serve set share sharp shine shone short shorter show showed shown shows shrank shrink shrinks shrunk side simple simply single sit slightly slim slimmer slow slower slowly small smaller soon speed spend spent spot spread stand start started stay stayed steady step still stood strong stronger such sure swap switch switched take taken talk tell ten tend tenth than thing things think third thought thousand thousandth three time times tiny today together told took top total touch travel tried tries true try turn turned twelve twice two under unlike up upper use used useful uses using usual usually very wait wake want wants watch watched water way weak weaker week weeks weigh well went whole why wide will win without woke won word words teach nobody somebody teaches teaching taught wore wear worse worst would wrong year years yes young younger hundred hundreds six seven eight nine quarter fifth sixth eighth ninth eleven twenty thirty forty fifty sixty least amount amounts blood body bodies women woman men man').split(' '));
// One word, two spellings or an old plural. Folding too much only hides a note, folding too little says that a word is missing when it is not.
const ODD: Record<string, string> = Object.fromEntries('mice mouse,teeth tooth,feet foot,geese goose,wolves wolf,fungi fungus,nuclei nucleus,stimuli stimulus,bacterium bacteria,phenomena phenomenon,matrices matrix,indices index,vertices vertex,slept sleep,swam swim,flew fly,sold sell,understood understand,misunderstood misunderstand,taught teach,thought think,bought buy,brought bring,grey gray,mould mold,plough plow,tyre tire,sulphur sulfur,aluminium aluminum,manoeuvre maneuver,viral virus,democratic democracy,epileptic epilepsy,autistic autism,α alpha,β beta,γ gamma,δ delta,κ kappa'.split(',').map(x => x.split(' ') as [string, string]));
const fold = (w: string) => (Object.hasOwn(ODD, w) ? ODD[w] : w).replace(/^(?:ae|oe)/, 'e').replace(/(?<=[^aeiou])[ao]e(?=[^aeiou]|[iou])/g, 'e').replace(/ageing/, 'aging').replace(/our(?=$|s$|ed$|ing$|al$|ally$|ful$|less$|hood$|hoods$|ist$|ists$|able$)/, 'or').replace(/ys(?=e$|es$|ed$|ing$)/, 'yz').replace(/is(?=e$|es$|ed$|ing$)/, 'iz').replace(/(?<=[^aeiou])re(s?)$/, 'er$1').replace(/(?<=def|lic|off|pret)en[cs]e/, 'ense');
const root = (word: string) => { const w = fold(word.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '')); return w.replace(/(?:isations?|izations?|ations?|ating|ated|ities|ity|ically|ical|ings?|ies|ied|ers?|ions?|ely|ed|es|al|ly|ic|s|e|y)$/, '').replace(/(w|l|kn)iv$/, '$1if').replace(/eav$/, 'eaf') || w; };

const everyday = (key: string) => [key, key.replace(/(?:s|es|ing|ed)$/, ''), key.replace(/(?:ing|es|ed)$/, 'e'), key.replace(/(.)\1(?:ing|ed|er|est)$/, '$1'), key.replace(/(?:er|est)$/, ''), key.replace(/i(?:er|est)$/, 'y'), key.replace(/(?:r|st)$/, '')].some(w => EVERYDAY.has(w) || VERBS.test(w));

/** Telling words of the claim that the text we read never uses, in any form. A fact about the text, not a verdict: the paper may use another word. */
export function nowhere(claim: string, rows: Row[], paper: Paper): string[] {
  let left = claim;
  for (const r of rows) if (r.claim && r.status !== 'not-stated') left = left.slice(0, r.claim.start) + ' '.repeat(r.claim.end - r.claim.start) + left.slice(r.claim.end);
  const text = `${paper.title} ${paper.sections.flatMap(s => [s.title, ...s.sentences.map(x => x.text)]).join(' ')}`;
  const roots = [...new Set([...(text.match(/[\p{L}\p{N}]+/gu) ?? []), ...(text.match(/[\p{L}\p{N}]+(?:[-\u2010\u2011][\p{L}\p{N}]+)+/gu) ?? []).map(w => w.replace(/[-\u2010\u2011]/g, ''))].map(root))];
  const used = (word: string) => word.split(/[-'’.]/).filter(Boolean).some(part => { const r = root(part); return r.length < 3 || roots.some(t => t === r || (r.length > 3 && t.length > 3 && (t.startsWith(r) || r.startsWith(t)))); });
  return claimWords(left).filter(w => w.weight > 1 && w.key.length > 3 && !VERBS.test(w.key) && !everyday(w.key) && !used(w.text)).map(w => w.text).slice(0, 4);
}

/** The switch "Use my graphics card". Off for everyone who has not turned it on. */
const KEY = 'caveat-atlas-graphics-card';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

// Private windows can block the store. Then the switch works until the page closes.
export function remembered(store: () => Store = () => localStorage) { try { return store().getItem(KEY) === 'on'; } catch { return false; } }
export function remember(on: boolean, store: () => Store = () => localStorage) { try { if (on) store().setItem(KEY, 'on'); else store().removeItem(KEY); } catch { /* the choice lasts for this visit */ } }

type Adapter = { info?: { isFallbackAdapter?: boolean }; features: { has(name: string): boolean } };
type Gpu = { requestAdapter(options?: object): Promise<Adapter | null> };
/** The same rule as usable() in engine/gpu.mjs: a real card, not a software one, with 16-bit floats. */
export async function hasCard(gpu = (navigator as Navigator & { gpu?: Gpu }).gpu) {
  const adapter = await gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
  return !!adapter && !adapter.info?.isFallbackAdapter && adapter.features.has('shader-f16');
}

/** Where a check ran. `fallback`: the visitor asked for the card, and the processor did the work. */
export type Where = 'processor' | 'card' | 'fallback';
export const where = (asked: boolean, card: boolean): Where => (!asked ? 'processor' : card ? 'card' : 'fallback');
export const CHECKED: Record<Where, string> = { processor: 'Checked on this device', card: 'Checked on your graphics card', fallback: 'Your graphics card could not run the AI models, so your processor did this check' };
/** Added to a result that ran somewhere else than the next check will. */
export const NEXT: Record<Where, string> = { processor: '', card: ' Your graphics card is ready for the next check.', fallback: ' Your graphics card could not run the AI models, so checks stay on your processor.' };
export const READY: Record<Where, string> = {
  processor: 'The AI is ready: run it live on this device.',
  card: 'The AI is ready: run it live on your graphics card.',
  fallback: 'Your graphics card could not run the AI models, so your processor will. Run it live on this device.',
};

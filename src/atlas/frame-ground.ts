/** What lies under the bar: a section says so with data-ground, otherwise its own background colour is read. */
export type Ground = { paint: string; light: boolean; name: string };

const NAMED: Record<string, Ground> = {
  yellow: { name: 'yellow', paint: 'var(--mark)', light: false },
  field: { name: 'yellow', paint: 'var(--field)', light: false },
  white: { name: 'white', paint: 'var(--sheet)', light: false },
  paper: { name: 'paper', paint: 'var(--paper)', light: false },
  ink: { name: 'ink', paint: 'var(--ink)', light: true },
  red: { name: 'red', paint: 'var(--diff)', light: true },
  blue: { name: 'blue', paint: 'var(--sea)', light: true },
};
const ALIAS: Record<string, string> = { mark: 'yellow', sheet: 'white', light: 'paper', dark: 'ink', black: 'ink', diff: 'red' };

function painted(el: Element): Ground | null {
  const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g)?.map(Number);
  if (!m || m.length < 3 || (m.length > 3 && m[3] < 0.9)) return null;
  const [r, g, b] = m, light = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.42;
  return { paint: `rgb(${r} ${g} ${b})`, light, name: light ? (r > 120 ? 'red' : b > 180 ? 'blue' : 'ink') : b < 90 ? 'yellow' : 'white' };
}
export function groundOf(el: Element | null): Ground {
  if (!el) return NAMED.paper;
  const said = (el as HTMLElement).dataset.ground;
  if (said) return NAMED[ALIAS[said] ?? said] ?? NAMED.paper;
  const own = painted(el) ?? (el.firstElementChild ? painted(el.firstElementChild) : null);
  if (own) return own;
  // Nothing painted here, so the surface behind it shows.
  return el.parentElement && el !== document.body ? groundOf(el.parentElement) : NAMED.paper;
}

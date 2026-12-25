import { useEffect } from 'react';
import { remembered } from './card';
import { engine } from './engine';

/** Phones, data savers and small machines wait for a press. */
export const mayWarm = () => {
  const net = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  return !matchMedia('(pointer: coarse)').matches && !net.connection?.saveData && (net.deviceMemory ?? 8) >= 4;
};
/** Loads the models while the visitor reads, for a page that has no progress line of its own. */
export function useWarm() {
  useEffect(() => { engine.use(remembered()); if (mayWarm() && !engine.ready) void engine.warm(() => {}).catch(() => {}); }, []);
}

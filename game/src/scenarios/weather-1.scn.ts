// The weather of the Greenmark, the Ashlands, and the Undermarches (11939). The model is Strong Gusting Winds: modifiers, and an event at the end of each round.
import { on, surface } from '../engine/space.ts';
import type { ScenarioFile } from './types.ts';

const WIND = 'wea.greenmark.strong-gusting-winds';
export default {
  batch: 'weather-1',
  source: '11939-11976',
  weathers: [{ id: WIND, rules: [WIND] }],
  fns: {
    /** In the air: higher than the ground under them. */
    aloft: (c, a?: number) => { const u = c.s.units[a ?? c.self]; return u && on(u) && u.z > surface(c.s, u) ? 1 : 0; },
  },
  specs: {
    [WIND]: {
      name: 'Strong Gusting Winds',
      mods: [
        { q: 'finalDmg', v: -1, if: 'atk.ranged && atk.weapon' },
        { q: 'custom', if: "e('k') == 'windy'" },
      ],
      on: [{ at: 'roundEnd', do: [{ op: 'each', of: 'all()', if: "fn('aloft', tgt)", do: [{ op: 'table', die: 6, rows: [[1, 3, [{ op: 'slide', to: 'tgt', d: 1, dir: 'random' }]], [4, 6, []]] }] }] }],
    },
  },
} satisfies ScenarioFile;

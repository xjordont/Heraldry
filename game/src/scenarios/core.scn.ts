// What every adventure uses: picking up, carrying, handing over, and opening (11023 to 11031, 7.6.1).
import { FNS as DUE, OPS as ARRIVE } from './arrivals.ts';
import { FNS, OPS, RULES } from './objects.ts';
import type { ScenarioFile } from './types.ts';

export default { batch: 'core-adventure', source: '11019-11041', ops: { ...OPS, ...ARRIVE }, fns: { ...FNS, ...DUE }, specs: { ...RULES, 'core.arrivals': { name: 'Arrivals', on: [{ at: 'roundStart', if: "fn('dueNow')", do: [{ op: 'custom', fn: 'arriveDue' }] }, { at: 'monsterPhaseEnd', if: "fn('lateNow')", do: [{ op: 'custom', fn: 'arriveLate' }] }] } } } satisfies ScenarioFile;

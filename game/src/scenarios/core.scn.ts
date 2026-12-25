// What every adventure uses: picking up, carrying, handing over, and opening (11023 to 11031, 7.6.1).
import { OPS as ARRIVE } from './arrivals.ts';
import { FNS, OPS, RULES } from './objects.ts';
import type { ScenarioFile } from './types.ts';

export default { batch: 'core-adventure', source: '11019-11041', ops: { ...OPS, ...ARRIVE }, fns: FNS, specs: { ...RULES, 'core.arrivals': { name: 'Arrivals', on: [{ at: 'roundStart', do: [{ op: 'custom', fn: 'arriveDue' }] }, { at: 'monsterPhaseEnd', do: [{ op: 'custom', fn: 'arriveLate' }] }] } } } satisfies ScenarioFile;

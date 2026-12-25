// What every adventure uses: picking up, carrying, handing over, and opening (11023 to 11031, 7.6.1).
import { FNS, OPS, RULES } from './objects.ts';
import type { ScenarioFile } from './types.ts';

export default { batch: 'core-adventure', source: '11019-11041', ops: OPS, fns: FNS, specs: RULES } satisfies ScenarioFile;

// The printed Monster AI (9.5, 3.4, and the Boss rules). Importing this module registers everything.
import './script.ts';
import './strike.ts';
import './ops.ts';
import './auto.ts';
export { threat, type Intent, type ThreatView } from './threat.ts';
export { explain } from './trace.ts';
export { decide, lookAt, primaryNow, stepsOf, uses } from './plan.ts';
export { primaryOf, choose, foes, priority } from './target.ts';
export { perception, sees, visible } from './sight.ts';
export { placements } from './area.ts';
export { spend } from './script.ts';

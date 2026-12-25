// `npm run accept`: every gate in order, then the final sample. Exit 0 means that the game is finished.
import { GATES } from './gates.ts';
import { runGate } from './gate.ts';

let ok = true;
for (let n = 0; n <= 10; n++) {
  if (!GATES[n]) { console.log(`NOT PASSED  G${n}: not built yet`); ok = false; continue; }
  if (!(await runGate(n))) ok = false;
}
console.log(ok ? 'ACCEPTED' : 'NOT ACCEPTED');
process.exit(ok ? 0 : 1);

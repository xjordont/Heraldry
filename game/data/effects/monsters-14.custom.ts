// Drag Under (10120): whom the Mire Titan can Pull into the reach of their Bite: somebody not beside them yet, whom no rule keeps from being Pulled.
import type { CustomFile } from '../../src/engine/custom.ts';
import { flag } from '../../src/engine/query.ts';
import { adj } from '../../src/engine/space.ts';
import type { ECtx } from '../../src/engine/expr.ts';
import type { Uid } from '../../src/engine/types.ts';

export default {
  fns: {
    'monsters-14.drag': (c: ECtx, me: Uid, t: Uid) => (!adj(c.s, c.s.units[me], c.s.units[t]) && !flag(c.s, 'noForced', t, { by: me, e: { kind: 'pull' } }) ? 1 : 0),
  },
} satisfies CustomFile;

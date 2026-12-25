// A flat-AV shield has a +X AV and no AD die (3769). No word of the vocabulary reads a shield's AD.
import type { CustomFile } from '../../src/engine/custom.ts';
import type { ECtx } from '../../src/engine/expr.ts';
import { gear } from '../../src/engine/unit.ts';

export default {
  fns: { 'armour.flatShield': (c: ECtx) => { const sh = gear(c.s, c.s.units[c.self]).shield; return !!sh && !sh.adN; } },
} satisfies CustomFile;

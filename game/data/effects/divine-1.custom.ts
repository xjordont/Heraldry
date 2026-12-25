// What the vocabulary cannot ask: whether a rule keeps somebody from the Stand action, which Steadfast Word lets them take.
import type { CustomFile } from '../../src/engine/custom.ts';
import { mods } from '../../src/engine/query.ts';

export default {
  fns: {
    'divine1.mayStand': (c, u: number) => !mods(c.s, 'noUse', u).some((m) => String(m.m.raw).split(' ').includes('stand')),
  },
} satisfies CustomFile;

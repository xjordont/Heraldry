// What the vocabulary cannot ask: whether the object that was chosen for Mage Hand is loose, while its square is still being chosen.
import type { CustomFile } from '../../src/engine/custom.ts';
import { isGoal } from '../../src/engine/object.ts';
import { objOf } from '../../src/engine/query.ts';

export default {
  fns: {
    'arcane1.loose': (c) => { const i = c.sel?.[0]?.o?.[0], o = i === undefined ? undefined : objOf(c.s, i); return !!o && !!o.x?.carry && !isGoal(o); },
  },
} satisfies CustomFile;

// What the vocabulary cannot ask: whether the object that was chosen for Mage Hand is loose, while its square is still being chosen.
import type { CustomFile } from '../../src/engine/custom.ts';
import { C } from '../../src/engine/content.ts';
import { isGoal, takes } from '../../src/engine/object.ts';
import { objOf } from '../../src/engine/query.ts';

export default {
  fns: {
    /** Something to lift, or to Interact with: a marker that only shows a place is neither (5480). */
    'arcane1.handy': (c) => { const o = objOf(c.s, Number(c.names?.obj ?? -1)); return !!o && (!!o.acts?.length || (!!o.x?.carry && !isGoal(o))); },
    /** Nothing can be done with it but to lift and place it (D-538). */
    'arcane1.bare': (c) => { const i = c.sel?.[0]?.o?.[0], o = i === undefined ? undefined : objOf(c.s, i); return !!o && !!o.x?.carry && !isGoal(o) && !(o.acts ?? []).some((h) => ((a) => !!a && !takes(a))(C.acts.get(h))); },
    'arcane1.loose': (c) => { const i = c.sel?.[0]?.o?.[0], o = i === undefined ? undefined : objOf(c.s, i); return !!o && !!o.x?.carry && !isGoal(o); },
  },
} satisfies CustomFile;

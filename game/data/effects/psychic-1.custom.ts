// Telekinetic Hand (7173) may not touch "any object that requires an Interact Check", which no fact of an
// object says, and closes a door only where that is legal.
import type { CustomFile } from '../../src/engine/custom.ts';
import { C, cells, inPlay, sqOf } from '../../src/engine/custom.ts';
import { PATHS } from '../../src/engine/target.ts';

export default {
  fns: {
    /** Nothing that an Interact with the object at hand does would roll a Check. An act that nobody can read counts as one that would. */
    tkNoCheck: (c) => {
      const o = c.s.objs.find((x) => x.id === c.names?.obj);
      if (!o || o.tags?.includes('trap')) return 0;
      const acts = [...(o.acts ?? []).map((p) => C.acts.get(p)?.spec), ...(o.r ? C.rules.get(o.r)?.spec.acts ?? [] : [])];
      return acts.some((a) => !a || JSON.stringify(a).includes('"op":"check"')) ? 0 : 1;
    },
    /** The object can come to that square within 2", and not through a wall. The limit is in half inches. */
    tkWay: (c, at) => {
      const o = c.s.objs.find((x) => x.id === c.names?.obj), u = c.s.units[c.self];
      return o && u && PATHS.to(c.s, u, o, 4).includes(sqOf(Number(at))) ? 1 : 0;
    },
    /** "Open or close it if legal": an open door has nobody in it. */
    tkClear: (c) => {
      const o = c.s.objs.find((x) => x.id === c.names?.obj);
      if (!o || o.kind !== 'door' || !o.x?.open) return 1;
      const l = o.cells ?? [o.sq];
      return c.s.units.some((u) => u.sq >= 0 && inPlay(u) && cells(c.s, u).some((q) => l.includes(q))) ? 0 : 1;
    },
  },
} satisfies CustomFile;

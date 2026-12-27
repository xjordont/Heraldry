// Monster Stampede (7119): no op moves somebody else's Monsters toward an enemy of their own, chosen as the Monster AI chooses.
import { dist, take, type Ctx, type CustomFile, type G, type Uid } from '../../src/engine/custom.ts';
import { nav, toReach, toward, within } from '../../src/monsters/route.ts';
import { visible } from '../../src/monsters/sight.ts';
import { choose, settle } from '../../src/monsters/target.ts';

export default {
  ops: {
    /** R-193: forced movement toward `point` goes by the origin square alone. */
    'druidic3.originSquare'(g) { return g.pop({ names: { mid: null } }); },
    /** 8.2: the extra die of a Critical Cast goes to one damage roll of the Power, the first that its zone makes. `$die` is 1 for that roll, and 0 for the others. */
    'druidic3.zoneDie'(g, f) {
      const c = f.v.c as Ctx, z = g.s.zones.find((x) => x.id === c.names?.home), die = z?.v?.die ?? 0;
      if (z?.v) z.v.die = 0;
      return g.pop({ names: { die } });
    },
    /**
     * Each Monster of the Group of the first target goes up to 6" toward the nearest enemy that it can see. Afterwards `$struck` holds, once for each
     * Monster within 1" of the enemy chosen for it, that enemy.
     */
    druidStampede(g: G, f) {
      const c = f.v.c as Ctx, s = g.s, x = (f.v.x ??= { i: 0, at: [] }) as { i: number; at: [Uid, Uid][] };
      const group = s.groups[s.units[c.tgt!].group - 1].units;
      take(f);
      while (x.i < group.length) {
        const u = s.units[group[x.i++]];
        if (u.at !== 'in' || u.hp <= 0) continue;
        // A Knocked Out Hero is still an enemy that it can see (7673).
        const seen = visible(s, u);
        if (!seen.length) continue;
        const tgt = settle(g, choose(s, u, seen).tied, `${u.name}: toward whom`);
        x.at.push([u.id, tgt]);
        // The 6" are the Power's, whatever the Monster's Speed (12 half inches).
        const n = nav(s, u), v = s.units[tgt];
        for (const k of n.modes) k.max = 12;
        const near = within(n, v.sq, v.sz, 3), there = toReach(n, near), go = (there.length ? there : toward(n, near))?.[0];
        if (go?.path.length) { g.push('move', { u: u.id, mode: go.mode, path: go.path, max: go.cost, ...(go.mode === 'shift' ? {} : { move: 1 }) }); return; }
      }
      // Within 1" takes in a diagonal neighbour (owner's section 9): 3 half inches. Whoever fell on the way is not there to strike.
      const struck = x.at.filter(([m, t]) => s.units[m].at === 'in' && s.units[m].hp > 0 && dist(s, s.units[m], s.units[t]) <= 3).map(([, t]) => t);
      g.pop({ names: { struck } });
    },
  },
} satisfies CustomFile;

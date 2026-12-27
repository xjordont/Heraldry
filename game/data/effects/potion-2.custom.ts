// Potion of Superior Blindsight (4277): whoever has ordinary Cover from its user stays Hidden from everybody (5.9), although the user ignores that Cover.
// The vocabulary answers only with what the user ignores already counted, so it cannot ask what the smoke or the Darkness would still hide.
import type { CustomFile } from '../../src/engine/custom.ts';
import type { ECtx } from '../../src/engine/expr.ts';
import { aim, EYES, footprint, grid } from '../../src/engine/geom.ts';
import { best } from '../../src/engine/query.ts';
import { darkMap, dist, occ, on, seesInDark, terrainAt } from '../../src/engine/space.ts';
import type { State, Unit } from '../../src/engine/types.ts';

/** Does Darkness give `t` Cover from `u`, whatever a potion lets them see? Darkvision helps in ordinary Darkness alone. */
const inTheDark = (s: State, u: Unit, t: Unit): boolean => {
  const g = grid(s), dark = darkMap(s), far = 2 * (best(s, 'darkvision', u.id, 'max') ?? 0);
  return !!dark && footprint(g.w, t.sz).every((d) => { const k = dark[t.sq + d]; return k === 2 || (k === 1 && dist(s, u, t) > far); });
};
const hides = (s: State, u: Unit, t: Unit, smoke: boolean, bodies = false): boolean => {
  const g = smoke ? grid(s) : grid({ map: s.map, terrKey: `${s.terrKey}|clear`, patches: s.patches, zones: s.zones.filter((z) => !z.cover) });
  const line = aim(g, u.sq, u.sz, u.z, t.sq, t.sz, t.z, 999, bodies ? occ(s) : null, u.id, t.id, EYES.through | (smoke ? 0 : EYES.noVeil));
  return !line.ok || line.cover;
};

export default {
  fns: {
    /** Would `b` have Cover from `a` without the potion that ignores it (D-383)? `any` is 1 for every Cover (Truesight), and 0 for that of smoke and Darkness alone (Superior Blindsight). */
    potionCover: (c: ECtx, a: number, b: number, any: number): boolean => {
      const s = c.s, u = s.units[a], t = s.units[b];
      if (!u || !t || !on(u) || !on(t)) return false;
      return inTheDark(s, u, t) || (any ? terrainAt(s, t, 'cover') : false) || (hides(s, u, t, true, !!any) && (!!any || !hides(s, u, t, false)));
    },
    /** Is there no Cover Terrain between `a` and `b`, so that all the Cover there comes from smoke or another area? No word of `ignoreCover` tells the two apart. */
    potionHaze: (c: ECtx, a: number, b: number): boolean => {
      const s = c.s, u = s.units[a], t = s.units[b];
      if (!u || !t || !on(u) || !on(t) || !s.zones.some((z) => z.cover)) return false;
      return !aim(grid({ map: s.map, terrKey: `${s.terrKey}|clear`, patches: s.patches, zones: s.zones.filter((z) => !z.cover) }), u.sq, u.sz, u.z, t.sq, t.sz, t.z, 999, null, a, b, EYES.through | EYES.noVeil).cover;
    },
    /** Would `b` have Cover from `a`, or be out of sight, if `a` ignored no smoke and no Darkness? */
    potionShrouded: (c: ECtx, a: number, b: number): boolean => {
      const s = c.s, u = s.units[a], t = s.units[b];
      if (!u || !t || !on(u) || !on(t)) return false;
      if (terrainAt(s, t, 'cover')) return true;
      const g = grid(s), dark = darkMap(s);
      if (dark && footprint(g.w, t.sz).every((d) => { const k = dark[t.sq + d]; return k > 0 && !seesInDark(s, u, k as 1 | 2, dist(s, u, t), b); })) return true;
      const line = aim(g, u.sq, u.sz, u.z, t.sq, t.sz, t.z, 999, null, a, b, EYES.through);
      return !line.ok || line.cover;
    },
  },
} satisfies CustomFile;

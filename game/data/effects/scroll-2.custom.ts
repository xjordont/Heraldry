// What the vocabulary cannot say for four of these scrolls.
import { D, type CustomFile, type ECtx, type Uid } from '../../src/engine/custom.ts';
import { surface } from '../../src/engine/space.ts';
import { effects } from '../../src/engine/spells.ts';

export default {
  ops: {
    // R-193: forced movement "from point" goes by the origin square alone, not by the middle block that an area with even sides has (720).
    'scroll2.originSquare'(g) { return g.pop({ names: { mid: null } }); },
  },
  fns: {
    // Mind Blank (4545): "attacks made by special items", and what such an attack leaves to burn later (4798). Other effects of special items are not named here, as they are in 4627.
    'scroll2.specialAttack': (c: ECtx) => {
      const src = c.src, u = src && src.by >= 0 ? c.s.units[src.by] : null;
      if (!src || !u) return 0;
      if (src.k === 'zone') return src.ent.startsWith('itm.') && D.weapon({ e: src.ent, q: 1 }) ? 1 : 0;
      if (src.k !== 'attack' || src.weapon === undefined) return 0;
      const w = u.weapons[src.weapon];
      return w && u.items[w.i]?.e.startsWith('itm.') ? 1 : 0;
    },
    // Dispel Magic (4524, R-110): how many effects of a Power or a special item it could end. `ongoing` counts the Summons of a scroll too.
    'scroll2.dispellable': (c: ECtx) => effects(c, { of: 'power item summon', los: true, with: "e('made') == 'power' || e('made') == 'item'" }, null, 24).length,
    // Glyph of Warding (4531): did the flight end on the ground, and not in the air (4289)?
    'scroll2.landed': (c: ECtx, u: Uid) => (surface(c.s, c.s.units[u]) === c.s.units[u].z ? 1 : 0),
  },
} satisfies CustomFile;

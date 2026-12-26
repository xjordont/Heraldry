// The ready-made Heroes and the Heroes of Learn to Play: only what their printed sheets say and no other entry does.
import type { EffectFile, RuleSpec } from '../../src/engine/types.ts';

/** 16769, 16807, 17489: the INT Check that inspects a treasure marker in the Traps variant (17669), and not the DEX Check of Remove Trap (17670). No other sheet and no other mode has it. */
const PICKS: RuleSpec = { name: 'Lockpicks', mods: [{ q: 'checkAdv', type: 'INT', if: "e('ent') == 'variant.traps' && item(self, 'gear.lockpicks') > 0" }] };

export default {
  batch: 'heroes',
  source: '16175-17575',
  rules: {
    'hero.basic.blackknife': PICKS,
    'hero.basic.sootfinger': PICKS,
    'hero.basic.nightloom': PICKS,
    // 17333: Gnawthought's own sheet says that a Healing Potion may be given to an adjacent ally, as R-88 lets everybody do.
    'hero.basic.gnawthought': {
      acts: [{ id: 'give', name: 'Give a Healing Potion', cost: { ap: 1, item: { e: 'pot.t1.healing-potion' } }, harmful: false, target: [{ t: 'unit', who: 'ally', if: 'adj(self, tgt)' }], do: [{ op: 'heal', to: 'tgt', roll: '1d6' }] }],
    },
  },
  powers: {
    // 17525: a false sound or image at a point. The first enemy's Spot Check or ranged attack within 3" of it has Disadvantage.
    'scr.arcane.basic.scroll-of-minor-illusion': {
      id: 'scr.arcane.basic.scroll-of-minor-illusion',
      harmful: false,
      target: [{ t: 'point', range: 6 }],
      do: [{ op: 'zone', at: 't0', shape: { aura: 3 }, still: true, until: 'roundEnd', name: 'Minor Illusion', rule: { name: 'Minor Illusion', mods: [
        { q: 'checkDis', once: 'next', if: "enemy(own, self) && kind == 'spot'" },
        { q: 'dmgDis', once: 'next', if: 'enemy(own, self) && atk.attack && atk.ranged' },
      ] } }],
    },
  },
} satisfies EffectFile;

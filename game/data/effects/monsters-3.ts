// The Bestiary from the Werewolf to the Spectre (8163-8334). Universal abilities, plain Multi-Attacks, and the statistics are true already.
import type { EffectFile, Op, RuleSpec } from '../../src/engine/types.ts';
import { onHit } from './universal-2.ts';

/** A Multi-Attack that only lists its attacks. */
const plain: RuleSpec = {};
/** The target must pass a STR Check or suffer the condition. */
const orElse = (c: 'bleeding' | 'slowed' | 'poisoned', d?: number): Op[] => [{ op: 'check', who: 'tgt', ab: 'STR', against: c, fail: [{ op: 'cond', to: 'tgt', c, ...(d ? { d } : {}) }] }];

export default {
  batch: 'monsters-3',
  source: '8256-8427',
  rules: {
    /* Werewolf */
    // R-319: valid only if the attack can then be made.
    'mon.werewolf.run-down': { acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', prefer: 'tgt.bleeding' }], do: [{ op: 'approach', to: 'tgt' }, { op: 'strike', at: 'tgt' }] }] },
    'mon.werewolf.multi-attack': plain,
    'mon.werewolf.savage-bite': onHit(orElse('bleeding'), 'mon.werewolf.savage-bite'),
    'mon.werewolf.scent-of-blood': { mods: [{ q: 'dmgAdv', if: 'atk.attack && tgt.bleeding' }] },

    /* Green Dragon: the gate and the ending of the step are on the profile */
    'mon.green-dragon.poison-breath': { acts: [{ id: 'step', cost: {}, target: [{ t: 'area', shape: { cone: 5 }, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '4d8', type: 'poison' }] }] },
    'mon.green-dragon.multi-attack': plain,

    /* Undead Warrior and Crossbowman */
    'mon.undead-warrior.shield-wall': { mods: [{ q: 'av', v: 1, if: "count('allies', self, adj, it.undead) > 0" }] },
    'mon.undead-crossbowman.focused-volley': { mods: [{ q: 'dmgAdv', if: "atk.ent == 'mon.undead-crossbowman.crossbow' && dist(self, tgt) <= 8 && !tgt.knockedOut && count('allies', self, 99, it.undead && adj(it, tgt)) > 0" }] },

    /* Ghoul */
    'mon.ghoul.bite': onHit(orElse('slowed'), 'mon.ghoul.bite'),

    /* Possessed Corpse */
    'mon.possessed-corpse.carrion-burst': { on: [{ at: 'zeroAfter', do: [{ op: 'each', of: 'nearest(others(self, 2, it.hp > 0 || it.hero))', do: [{ op: 'check', who: 'it', ab: 'STR', against: 'poisoned', fail: [{ op: 'cond', to: 'it', c: 'poisoned', d: 4 }] }] }] }] },

    /* Ember Skull */
    'mon.ember-skull.multi-attack': { multi: [{ seq: [{ nat: 'mon.ember-skull.fire-ray', n: 2 }], pick: 'near', spread: 'only' }] },
    'mon.ember-skull.light-source': { mods: [{ q: 'light', v: 2 }] },

    /* Wererat */
    'mon.wererat.bite': onHit(orElse('poisoned', 4), 'mon.wererat.bite'),
    'mon.wererat.skitter': { on: [{ at: 'attackDone', do: [{ op: 'approach', to: 'cover', mode: 'shift', d: 2 }] }] },

    /* Spectre. R-09: of two reductions the larger one counts. */
    'mon.spectre.draining-touch': {
      on: [{ at: 'attackDamaged', if: "atk.ent == 'mon.spectre.draining-touch'", do: [{ op: 'grant', to: 'tgt', until: 'adventure', v: { n: 'amount' }, rule: { name: 'Draining Touch', strength: "v('n')", mods: [{ q: 'hpMax', v: "0 - v('n')" }] } }] }],
    },
  },
  numbers: { 'mon.undead-crossbowman.focused-volley': '99: an allied Undead at any distance' },
} satisfies EffectFile;

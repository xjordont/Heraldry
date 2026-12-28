// The Bestiary from the Blue Dragon to the Crocodile. Universal abilities (9.6) are the shared `sa.*` rules; only what an entry adds stands here.
import type { EffectFile, RuleSpec } from '../../src/engine/types.ts';
import { onHit } from './universal-2.ts';

/** Lurk: Hide where they meet its conditions, and go on with the activation. */
const lurk: RuleSpec = { acts: [{ id: 'step', cost: {}, if: '!self.hidden && canHide(self)', do: [{ op: 'hide', who: 'self' }] }] };
const DRAIN = 'mon.stirge.blood-drain';

export default {
  batch: 'monsters-12',
  source: '9823-9996',
  rules: {
    'mon.blue-dragon.lightning-breath': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'area', shape: { line: [16, 1] }, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '4d8', type: 'lightning' }] }],
    },
    'mon.blue-dragon.multi-attack': {},

    'mon.swamp-goblin.lurk': lurk,
    'mon.swamp-goblin.blowpipe': onHit([{ op: 'check', who: 'tgt', ab: 'STR', against: 'poisoned', fail: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 4 }] }], 'mon.swamp-goblin.blowpipe'),

    // R-176: a target that is already Bleeding gets no second instance, and theirs keeps its own end.
    [DRAIN]: onHit([
      { op: 'heal', to: 'self', roll: '1' },
      { op: 'if', if: '!tgt.bleeding', then: [
        // 1850: `adventure` marks it as the one that ends after one loss. A lasting Bleeding that comes on top is longer, clears the mark, and stays.
        { op: 'cond', to: 'tgt', c: 'bleeding', until: 'adventure' },
        { op: 'grant', to: 'tgt', if: 'tgt.bleeding', until: 'adventure', rule: { name: 'Blood Drain', on: [
          { at: 'lostHp', if: "e('ent') == 'cond.bleeding'", do: [
            { op: 'if', if: "fn('monsters-12.drain', self)", then: [{ op: 'uncond', to: 'self', c: 'bleeding' }], else: [{ op: 'revoke', to: 'self', rule: DRAIN }] },
          ] },
          { at: 'condEnded', if: "cname == 'bleeding'", do: [{ op: 'revoke', to: 'self', rule: DRAIN }] },
        ] } },
      ] },
    ], DRAIN),

    // 9845: sight and coming near do not wake them (`stillForm`, R-171); damage and their own attacks do so by the engine.
    'mon.will-o-wisp.deceptive-light': {
      mods: [{ q: 'custom', if: "e('k') == 'stillForm'" }],
      on: [{ at: 'actEnd', who: 'enemy', within: 4, if: '!self.awake && los(it, self)', do: [{ op: 'wake', who: 'group' }] }],
    },

    'mon.lizardfolk-hunter.lurk': lurk,
    'mon.lizardfolk-hunter.barbed-harpoon': onHit([{ op: 'check', who: 'tgt', ab: 'STR', fail: [{ op: 'pull', to: 'tgt', d: 2 }] }], 'mon.lizardfolk-hunter.barbed-harpoon'),
    // "Lacks LOS" is read as "cannot see them": Hidden does not block the sight line (686), and a target who sees through it gives no bonus.
    'mon.lizardfolk-hunter.ambush': { mods: [{ q: 'dmg', v: '1d6', type: 'piercing', if: 'atk.attack && atk.hiddenAtStart' }] }, // D-712: any attack from Hidden.

    'mon.crocodile.bite': onHit([{ op: 'check', who: 'tgt', ab: 'STR', against: 'immobilized', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }] }], 'mon.crocodile.bite'),
    'mon.crocodile.death-roll': { mods: [{ q: 'dmgAdv', if: "atk.ent == 'mon.crocodile.bite' && tgt.immobilized" }] },
  },
} satisfies EffectFile;

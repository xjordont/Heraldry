// The Bestiary from the Imp (9389) to the Wind Elemental (9548). Universal abilities (9.6) are the sa.* rules that every Monster shares, and are not written here.
import type { EffectFile, RuleSpec } from '../../src/engine/types.ts';
import { onHit } from './universal-2.ts';

/** A Multi-Attack that only lists attacks: the profile carries the sequence. */
const plain: RuleSpec = {};

export default {
  batch: 'monsters-10',
  source: '9389-9548',
  rules: {
    'mon.imp.stinger': onHit([{ op: 'check', who: 'tgt', ab: 'STR', against: 'poisoned', fail: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 4 }] }], 'mon.imp.stinger'),

    // "Moves at least 4" before attacking": any way they went, and only the first attack of the activation, whether or not it rolls damage.
    'mon.corpsehound.loping-gait': {
      on: [{ at: 'attackDeclared', once: 'act', if: 'self.acting', do: [
        { op: 'grant', to: 'self', until: 'source', if: 'atk.moved >= 4', rule: { name: 'Loping Gait', mods: [{ q: 'dmgAdv' }] } },
      ] }],
    },

    // Toward the nearest visible enemy above 0 HP (RC531 9545), so a Knocked Out one does not count. The Shift is an extra one, and stops beside them.
    'mon.gnoll.rampage': {
      on: [{ at: 'defeats', if: 'enemy(self, tgt)', do: [{ op: 'approach', to: 'nearest(enemies(self, 99, perceives(self, it) && it.hp > 0))', mode: 'shift', d: 3, nat: 'mon.gnoll.spear', extra: true }] }],
    },

    'mon.giant-scorpion.multi-attack': plain,

    // Engaged is adjacent to an enemy, and nobody Knocked Out is (1475). Reach does not change it (1173).
    'mon.skeleton-archer.focused-volley': {
      mods: [{ q: 'dmgAdv', if: "atk.ent == 'mon.skeleton-archer.tomb-bow' && dist(self, tgt) <= 8 && !tgt.knockedOut && count('allies', self, 99, it.undead && adj(it, tgt)) > 0" }],
    },

    'mon.mummy.dread-gaze': {
      acts: [{
        id: 'step', cost: {}, if: '!self.engaged', target: [{ t: 'unit', who: 'enemy', range: 6, rank: '-dist(self, tgt)' }],
        do: [{ op: 'check', who: 'tgt', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'tgt', c: 'frightened' }] }],
      }],
    },
    'mon.mummy.rotting-fist': onHit([{ op: 'check', who: 'tgt', ab: 'STR', against: 'cursed', fail: [{ op: 'cond', to: 'tgt', c: 'cursed' }] }], 'mon.mummy.rotting-fist'),

    'mon.skeletal-beast.run-down': {
      acts: [{
        id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', rank: '-dist(self, tgt)' }],
        do: [
          { op: 'approach', to: 'tgt', line: true, full: true },
          { op: 'strike', if: 'self.engaged', able: true, at: 'tgt', nat: 'mon.skeletal-beast.bone-jaws', mods: [{ q: 'dmgAdv' }] },
        ],
      }],
    },
    'mon.skeletal-beast.multi-attack': plain,

    'mon.wind-elemental.multi-attack': plain,
    'mon.wind-elemental.buffet': onHit([{ op: 'check', who: 'tgt', ab: 'STR', fail: [{ op: 'push', to: 'tgt', d: 2 }] }], 'mon.wind-elemental.gust-slam'),
  },
  numbers: { 'mon.gnoll.rampage': '99: the nearest, at any distance', 'mon.skeleton-archer.focused-volley': '99: an allied Undead at any distance; 0: at least one' },
} satisfies EffectFile;

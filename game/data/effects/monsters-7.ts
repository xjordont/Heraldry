// Batch monsters-7: the Gloom Hulk to the Ratkin Scavenger. Statistics, attacks, Recharge, gates, and the universal abilities come from the data
// and the sa.* rules. Here stands what each entry prints beyond them.
import type { EffectFile, Op } from '../../src/engine/types.ts';
import { onHit } from './universal-2.ts';

const BROOD = "it.tag('vrymk') || it.tag('vaultfang')";

/** 8977: the replaced activation. Nobody to go to, and it does nothing but end. The Move and the attack cost their normal AP, and any other AP stays (R-185). */
const dominated: Op = {
  op: 'grant', to: 'tgt', until: 'nextActEnd', rule: { name: 'Dominate', on: [{ at: 'actStart', do: [
    { op: 'each', of: 'nearest(allies(self))', do: [
      { op: 'custom', fn: 'dominatedPays', a: { k: 'move' } }, { op: 'approach', to: 'it', if: "n('paid')" },
      { op: 'custom', fn: 'dominatedPays', a: { k: 'attack' } }, { op: 'attack', who: 'self', at: 'it', how: 'melee', any: true, pick: 'random', if: "n('paid')" },
    ] },
    { op: 'endAct', who: 'self' },
  ] }] },
};

export default {
  batch: 'monsters-7',
  source: '8868-9042',
  rules: {
    /* ------------------------------------------------------------ Gloom Hulk */
    'mon.gloom-hulk.disorienting-gaze': {
      acts: [{ id: 'step', cost: {}, if: "count('enemies', self, 6, los(self, it)) > 0", do: [
        { op: 'check', who: 'enemies(self, 6, los)', ab: 'INT', against: 'stunned', fail: [{ op: 'cond', to: 'tgt', c: 'stunned' }] },
      ] }],
    },
    'mon.gloom-hulk.multi-attack': {},

    /* -------------------------------------------------------- Cryptstrangler */
    'mon.cryptstrangler.multi-attack': {},
    'mon.cryptstrangler.reeling-tendril': onHit([{ op: 'pull', to: 'tgt', d: 4 }, { op: 'cond', to: 'tgt', c: 'immobilized' }], 'mon.cryptstrangler.reeling-tendril'),
    'mon.cryptstrangler.reel-and-devour': { mods: [{ q: 'dmgAdv', if: "atk.ent == 'mon.cryptstrangler.bite' && tgt.immobilized" }] },

    /* ----------------------------------------------------------- Elder Vrymk */
    'mon.elder-vrymk.direct-the-brood': {
      acts: [{ id: 'step', cost: {}, if: `count('allies', self, 99, ${BROOD}) > 0`, do: [
        { op: 'approach', to: `allies(self, 99, ${BROOD})`, within: 6, most: true, able: true },
        { op: 'strike', pick: 'near', able: true },
      ] }],
    },
    'mon.elder-vrymk.multi-attack': {},
    'mon.elder-vrymk.crushing-tentacles': onHit([{ op: 'check', who: 'tgt', ab: 'STR', fail: [{ op: 'pull', to: 'tgt', d: 2 }] }], 'mon.elder-vrymk.crushing-tentacles'),
    'mon.elder-vrymk.cave-tyrant': { aura: [{ r: 6, who: 'ally', mods: [{ q: 'dmgAdv', if: "atk.attack && (self.tag('vrymk') || self.tag('vaultfang'))" }] }] },

    /* -------------------------------------------------------------- Evil Eye */
    'mon.evil-eye.eye-rays': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 10 }], do: [
        { op: 'table', die: 4, rows: [
          [1, 1, [{ op: 'check', who: 'tgt', ab: 'SPI', against: 'immobilized', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] }]],
          [2, 2, [{ op: 'check', who: 'tgt', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'tgt', c: 'frightened' }] }]],
          [3, 3, [{ op: 'damage', to: 'tgt', roll: '3d8', type: 'arcane' }]],
          [4, 4, [{ op: 'check', who: 'tgt', ab: 'STR', against: 'prone', fail: [{ op: 'push', to: 'tgt', d: 4 }, { op: 'cond', to: 'tgt', c: 'prone' }] }]],
        ] },
      ] }],
    },
    // A visible enemy is one within the perception range too (7641, 7661).
    'mon.evil-eye.antimagic-cone': {
      on: [{ at: 'actStart', if: "count('enemies', self, 99, perceives(self, it)) > 0", do: [
        { op: 'area', at: 'self', shape: { cone: 10 }, toward: 'nearest(enemies(self, 99, perceives(self, it)))' },
        { op: 'zone', at: 'area', name: 'Antimagic Cone', seal: true },
      ] }],
    },

    /* ------------------------------------------------------------- Burrowmaw */
    'mon.burrowmaw.surface-ambush': {
      // It has to end Engaged with the nearest visible enemy, and nobody is Engaged with a Knocked Out one (1475): then the step is not valid.
      // Of several equally near, those Knocked Out are no valid targets, so that the tie is among the others (7685).
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', if: "tgt.hp > 0 && count('enemies', self, 99, perceives(self, it) && dist(self, it) < dist(self, tgt)) == 0" }], do: [
        // They burrow only if a Burrow route makes the whole move (D-688).
        { op: 'approach', to: 'tgt', mode: 'burrow', if: "fn('monsters-7.burrows', self, tgt) == 1" },
        { op: 'approach', to: 'tgt', if: "!adj(self, tgt) && fn('monsters-7.burrows', self, tgt) == 0" },
        // "The target" of this Bite: a Dodge leaves nobody to make the Check.
        { op: 'grant', to: 'self', until: 'actEnd', rule: { name: 'Surface Ambush', on: [{ at: 'attackHit', once: 'next', do: [
          { op: 'check', who: 'tgt', ab: 'STR', against: 'prone', fail: [{ op: 'cond', to: 'tgt', c: 'prone' }] },
        ] }] } },
        { op: 'strike', at: 'tgt', nat: 'mon.burrowmaw.bite', n: 1, mods: [{ q: 'dmg', v: '1d12', type: 'piercing' }] },
      ] }],
    },

    /* --------------------------------------------------------- Thought-Eater */
    'mon.thought-eater.mind-blast': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'area', shape: { cone: 8 }, hits: 'enemy' }], do: [
        { op: 'check', who: 'area', ab: 'INT', against: 'psychic stunned', as: 'blast' },
        { op: 'damage', to: '$blastFailed', roll: '3d6', type: 'psychic' },
        { op: 'cond', to: '$blastFailed', c: 'stunned' },
      ] }],
    },
    // Neither Knocked Out nor Engaged with this Monster (D-690).
    'mon.thought-eater.dominate': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 12, if: '!adj(self, tgt) && tgt.hp > 0' }], do: [
        { op: 'check', who: 'tgt', ab: 'SPI', against: 'choice move', fail: [dominated] },
      ] }],
    },
    'mon.thought-eater.multi-attack': { multi: [{ pick: 'near' }] },
    'mon.thought-eater.tentacles': onHit([{ op: 'check', who: 'tgt', ab: 'INT', against: 'sleeping', fail: [{ op: 'cond', to: 'tgt', c: 'sleeping' }] }], 'mon.thought-eater.tentacles'),

    /* ----------------------------------------------------------- Snow Goblin */
    'mon.snow-goblin.lurk': { acts: [{ id: 'step', cost: {}, if: '!self.hidden && canHide(self)', do: [{ op: 'hide', who: 'self' }] }] },

    /* ------------------------------------------------------ Ratkin Scavenger */
    'mon.ratkin-scavenger.scurry': { on: [{ at: 'attackDone', do: [{ op: 'approach', to: 'cover', mode: 'shift', d: 2 }] }] },
  },
  numbers: {
    'mon.elder-vrymk.direct-the-brood': '99: anywhere on the battlefield',
    'mon.evil-eye.antimagic-cone': '99: at any distance',
    'mon.burrowmaw.surface-ambush': '99: at any distance that it perceives',
  },
} satisfies EffectFile;

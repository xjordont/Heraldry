// Bestiary, monsters-4: from the Undead Sentinel to the Forsaken Duelist (8336-8515). Statistics, attacks, and the universal abilities are data
// already; what stands here is what each entry adds. The Gargoyle is in monsters-basic.
import type { EffectFile, Op, RuleSpec } from '../../src/engine/types.ts';
import { onHit } from './universal-2.ts';

/** One that only lists its attacks. */
const listed: RuleSpec = {};
const curses: Op[] = [{ op: 'cond', to: 'tgt', c: 'cursed' }];
/**
 * 8370: any combatant but the target and the Champion, ties at random (R-174). Orthogonal neighbours are 1" away, and diagonal ones farther.
 * Adjacent is within 1" in height as well (469), which a distance does not measure, and an object is no combatant.
 */
const other = (x: string): string => `${x} != n('struck') && adj(self, ${x}) && !${x}.thing`;
const beside = (range: 1 | 'melee'): Op => ({
  op: 'pickUnits', as: 'swept', title: 'Sweeping Blow', random: true,
  from: { t: 'unit', who: 'other', range, los: false, unseen: true, if: other('tgt') },
});
const MOVED = 'fx.monsters-4.moved';
const marks: Op[] = [{ op: 'grant', to: 'self', until: 'adventure', rule: MOVED }];
/** 8405: with an ally on the battlefield, and without one. */
const MATE = "count('allies', self, 99, it.monster) > 0";

export default {
  batch: 'monsters-4',
  source: '8336-8515',
  rules: {
    /* --------------------------------------------------------- Undead Sentinel */
    'mon.undead-sentinel.hold-the-wall': {
      acts: [{
        id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', if: "count('allies', self, 3, it.undead) == 0 || inReach(self, tgt)" }],
        do: [{ op: 'approach', to: 'tgt', if: "count('allies', self, 3, it.undead) == 0" }, { op: 'strike', at: 'tgt' }],
      }],
    },
    // "Has not moved during their activation": whatever takes them from their square while they act, until their next activation begins.
    'mon.undead-sentinel.guardian-stance': {
      aura: [{ r: 3, who: 'ally', if: `self.undead && !has(own, '${MOVED}')`, mods: [{ q: 'av', v: 1 }] }],
      on: [
        { at: 'actStart', do: [{ op: 'revoke', to: 'self', rule: MOVED }] },
        { at: 'moveStep', if: 'self.acting', do: marks },
        { at: 'teleported', if: 'self.acting', do: marks },
        { at: 'forcedEnd', if: 'self.acting', do: marks },
      ],
    },
    [MOVED]: { name: 'Has moved' },

    /* --------------------------------------------------------- Undead Champion */
    'mon.undead-champion.sweeping-blow': {
      on: [{ at: 'attackCrit', do: [
        { op: 'set', key: 'struck', v: 'tgt' },
        { op: 'if', if: `count('others', self, 1, ${other('it')}) > 0`, then: [beside(1)], else: [beside('melee')] },
        { op: 'damage', to: '$swept', roll: '1d6', type: 'blunt' },
      ] }],
    },

    /* ---------------------------------------------------------- Stone Sentinel */
    'mon.stone-sentinel.guard-post': {
      acts: [{
        id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', if: `!(${MATE}) || fn('guardPost', self, tgt) >= 0` }],
        do: [
          { op: 'if', if: MATE, then: [{ op: 'set', key: 'post', v: "fn('guardPost', self, tgt)" }, { op: 'approach', to: '$post' }, { op: 'strike', at: 'tgt' }] },
          { op: 'approach', to: 'tgt', if: `!(${MATE})` },
          { op: 'strike', at: 'tgt', able: true, if: `!(${MATE})` },
        ],
      }],
    },
    'mon.stone-sentinel.multi-attack': listed,

    /* ---------------------------------------------------------------- Minotaur */
    'mon.minotaur.gore-rush': {
      acts: [{
        id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy' }],
        do: [
          { op: 'approach', to: 'tgt', line: true, full: true },
          { op: 'strike', if: 'self.engaged', able: true, free: true, at: 'tgt', nat: 'mon.minotaur.goring-horns' },
          { op: 'check', who: '$hurt', if: "n('hit') > 0", ab: 'STR', against: 'prone', fail: [{ op: 'push', to: 'tgt', d: 2 }, { op: 'cond', to: 'tgt', c: 'prone' }] },
        ],
      }],
    },
    // An attack, and not a harmful Power, which 1896 names beside it.
    'mon.minotaur.labyrinthine-sense': { mods: [{ q: 'noHiddenAdv', if: 'atk.attack' }] },

    /* --------------------------------------------------------------- Night Hag */
    'mon.night-hag.nightmare-curse': {
      acts: [{
        id: 'step', cost: {}, if: '!self.engaged', target: [{ t: 'unit', who: 'enemy', range: 12 }],
        do: [{ op: 'check', who: 'tgt', ab: 'SPI', dis: 'tgt.sleeping', against: 'cursed', fail: curses }],
      }],
    },
    'mon.night-hag.ethereal-step': {
      acts: [{
        id: 'step', cost: {}, if: 'self.hp * 2 <= self.maxHp',
        do: [{ op: 'grant', to: 'self', until: 'roundEnd', rule: 'sa.incorporeal' }, { op: 'approach', to: 'edge', able: true }],
      }],
    },
    'mon.night-hag.cursed-claws': onHit(curses, 'mon.night-hag.cursed-claws'),

    /* --------------------------------------------------------- Forsaken Archer */
    'mon.forsaken-archer.mark-the-cursed': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 20, prefer: 'tgt.cursed' }], do: [{ op: 'strike', at: 'tgt', range: 20 }] }],
    },
    'mon.forsaken-archer.cursed-longbow': onHit(curses, 'mon.forsaken-archer.cursed-longbow'),
    'mon.forsaken-archer.deadeye': { mods: [{ q: 'ignoreCover', v: 'area dark' }] },
    'mon.forsaken-archer.hateful-volley': { mods: [{ q: 'dmgAdv', if: "atk.ent == 'mon.forsaken-archer.cursed-longbow' && tgt.cursed" }] },

    /* --------------------------------------------------------- Forsaken Knight */
    'mon.forsaken-knight.doomed-advance': { mods: [{ q: 'ignoreTerrain' }, { q: 'condImmune', v: 'slowed' }] },

    /* -------------------------------------------------------- Forsaken Duelist */
    'mon.forsaken-duelist.duelists-thrust': {
      acts: [{ id: 'step', cost: {}, if: 'self.engaged', do: [{ op: 'strike' }] }],
    },
    'mon.forsaken-duelist.multi-attack': listed,
    'mon.forsaken-duelist.counterthrust': {
      // A Total Miss ends the attack (1548), and with it Hidden (1902). Then they answer.
      on: [{ at: 'attackMissed', who: 'enemy', after: true, if: 'atk.melee && atk.at(self)', do: [{ op: 'attack', who: 'self', at: 'it' }] }],
    },
  },
  numbers: {
    'mon.stone-sentinel.guard-post': '99: at any distance',
    'mon.forsaken-archer.mark-the-cursed': '20: the Range of the Cursed Longbow (8470)',
  },
} satisfies EffectFile;

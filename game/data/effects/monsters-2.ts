// The Bestiary from the Harpy to the Forest Troll (7987-8161). The Gorebeak Bear is in monsters-basic.ts.
import type { EffectFile } from '../../src/engine/types.ts';
import { onHit, rend, smothers } from './universal-2.ts';

export default {
  batch: 'monsters-2',
  source: '7987-8161',
  rules: {
    /* ---------------------------------------------------------------- Harpy */
    'mon.harpy.diving-snatch': {
      acts: [{ id: 'step', cost: {}, if: '!self.engaged', target: [{ t: 'unit', who: 'enemy' }], do: [
        { op: 'approach', to: 'tgt', mode: 'fly', nat: 'mon.harpy.talons' },
        { op: 'strike', at: 'tgt', nat: 'mon.harpy.talons' },
        { op: 'slide', to: '$hurt', d: 4, dir: 'random', if: "n('hit') > 0" },
      ] }],
    },

    /* -------------------------------------------------------- Goblin Shaman */
    'mon.goblin-shaman.spiteful-hex': {
      acts: [{ id: 'step', cost: {}, if: '!self.engaged', target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [
        { op: 'strike', at: 'tgt', nat: 'mon.goblin-shaman.hex-bolt' },
        { op: 'cond', to: '$hurt', c: 'weakened', until: 'roundEnd', if: "n('hit') > 0" },
      ] }],
    },

    /* ------------------------------------------------------- Bandit Captain */
    // R-08: Resting allies take no free attack.
    'mon.bandit-captain.press-the-advantage': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'ally', los: false, unseen: true, if: "tgt.tag('bandit') && tgt.awake" }], do: [{ op: 'attack', who: 'tgt', at: 'choose', free: true }] }],
    },
    'mon.bandit-captain.dirty-fighting': { mods: [{ q: 'dmg', v: 2, if: 'atk.attack && (tgt.prone || tgt.stunned || tgt.immobilized)' }] },

    /* ------------------------------------------------------------ Dire Bear */
    'mon.dire-bear.maul-down': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy' }], do: [
        { op: 'approach', to: 'tgt' },
        { op: 'strike', at: 'tgt', mods: [{ q: 'dmgAdv', if: 'tgt.prone' }] },
      ] }],
    },
    'mon.dire-bear.multi-attack': {},
    'mon.dire-bear.overbear': rend([{ op: 'check', who: 'tgt', ab: 'STR', against: 'prone', fail: [{ op: 'cond', to: 'tgt', c: 'prone' }] }]),

    /* ------------------------------------------------------------ Blood Ape */
    // Nobody at 0 HP is Engaged (1475). So they are never the target, and once nobody else is left the second Pummel has none (7749).
    'mon.blood-ape.beat-the-chest': {
      acts: [{ id: 'step', cost: {}, if: 'self.bloodied', target: [{ t: 'unit', who: 'enemy', range: 'melee', if: 'tgt.hp > 0' }], do: [
        { op: 'strike', at: 't0', nat: 'mon.blood-ape.pummel', n: 1, pick: 'near', prefer: 'tgt.hp > 0', mods: [{ q: 'dmgAdv' }] },
        { op: 'strike', if: 'self.engaged', at: 't0', nat: 'mon.blood-ape.pummel', n: 1, pick: 'near', prefer: 'tgt.hp > 0', mods: [{ q: 'dmgAdv' }] },
      ] }],
    },
    'mon.blood-ape.multi-attack': {},
    'mon.blood-ape.frenzy': { mods: [{ q: 'baseDice', v: 1, if: "atk.ent == 'mon.blood-ape.pummel' && self.bloodied" }] },

    /* ----------------------------------------------------------------- Ogre */
    // R-174: any combatant but the target and the Ogre, and a tie is random. An orthogonal neighbour, 1" away, is nearer than a diagonal one, 1.5" (604), but only if it is adjacent in height too (469).
    'mon.ogre.sweeping-blow': {
      on: [{ at: 'attackCrit', do: [
        { op: 'set', key: 'struck', v: 'tgt' },
        { op: 'pickUnits', from: { t: 'unit', who: 'other', range: 'melee', los: false, unseen: true, if: "tgt != n('struck') && (dist(self, tgt) <= 1 || count('others', self, 1, it != n('struck') && adj(self, it)) == 0)" }, as: 'swept', title: 'Sweeping Blow', random: true },
        { op: 'damage', to: '$swept', roll: '1d8', type: 'blunt' },
      ] }],
    },

    /* ---------------------------------------------------- Dryad Grovewarden */
    'mon.dryad-grovewarden.binding-roots': {
      acts: [{ id: 'step', cost: {}, if: '!self.engaged', target: [{ t: 'unit', who: 'enemy', range: 10 }], do: [
        { op: 'check', who: 'tgt', ab: 'STR', against: 'immobilized', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] },
        { op: 'terrain', at: 'sq:tgt', add: ['difficult'], until: 'roundEnd' },
      ] }],
    },
    'mon.dryad-grovewarden.thorn-volley': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 10 }], do: [{ op: 'damage', to: 'tgt', roll: '2d6', type: 'piercing' }] }],
    },
    'mon.dryad-grovewarden.entangling-staff': onHit([{ op: 'check', who: 'tgt', ab: 'STR', against: 'slowed', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }], 'mon.dryad-grovewarden.entangling-staff'),

    /* --------------------------------------------------------- Forest Troll */
    'mon.forest-troll.multi-attack': {},
    'mon.forest-troll.rend': rend([{ op: 'check', who: 'tgt', ab: 'STR', against: 'bleeding', fail: [{ op: 'cond', to: 'tgt', c: 'bleeding' }] }]),
    'mon.forest-troll.regenerate': smothers('fire acid'),
  },
  numbers: { 'mon.dire-bear.overbear': '2: both attacks', 'mon.forest-troll.rend': '2: both attacks' },
} satisfies EffectFile;

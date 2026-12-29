// The Paladin's Class Talents (2988 to 3004). The class, its abilities, and its Starting Packages are true through the parsed data.
import type { EffectFile, Op, Trigger } from '../../src/engine/types.ts';

/** Immune (2995): a Frightened that was there before has no hold either. */
const calm = (to: string): Op[] => [{ op: 'uncond', to, c: 'frightened' }];
/** Where somebody can come within the Aura, or the Aura can come to them. */
const MOMENTS = ['actStart', 'moveEnd', 'forcedEnd', 'teleported'] as const;
const LIT: Op = { op: 'grant', to: 'self', rule: 'fx.class-4.beacon', until: 'curActEnd' };

export default {
  batch: 'class-4',
  source: '3037-3071',
  rules: {
    'tal.paladin.lay-on-hands': {
      acts: [{ id: 'use', name: 'Lay on Hands', cost: { ap: 1, nrg: 1 }, target: [{ t: 'unit', who: 'allyOrSelf', if: 'same(self, tgt) || adj(self, tgt)' }], do: [{ op: 'heal', to: 'tgt', roll: '1d4 + SPI' }] }],
    },
    'tal.paladin.oath-of-protection': {
      reacts: [{ id: 'oath', name: 'Oath of Protection', on: 'declare', cost: { ap: 1, nrg: 1 }, protects: 'choose', who: 'ally', if: 'atk.damaging && dist(self, tgt) <= 6 && (atk.hazard || sees(self, by))', effect: { k: 'reduce', roll: '1d4 + SPI' } }],
    },
    'tal.paladin.divine-challenge': {
      acts: [{
        id: 'challenge', name: 'Divine Challenge', cost: { ap: 1, nrg: 2 }, limit: 'round', target: [{ t: 'unit', who: 'enemy' }],
        do: [
          { op: 'move', who: 'self', d: 'self.spd', toward: 't0' },
          // Neither may go farther from the other: the enemy from whoever challenged them, and the Paladin from the enemy.
          { op: 'set', key: 'foe', v: 'tgt.id' },
          { op: 'grant', to: 't0', if: 'adj(self, tgt)', until: 'roundEnd', rule: { name: 'Divine Challenge', mods: [{ q: 'custom', v: 'own', if: "e('k') == 'tether'" }] } },
          { op: 'grant', to: 'self', if: "count('enemies', self, adj, it.id == n('foe')) > 0", until: 'roundEnd', v: { foe: "n('foe')" }, rule: { name: 'Divine Challenge (bound)', mods: [{ q: 'custom', v: "v('foe')", if: "e('k') == 'tether'" }] } },
        ],
      }],
    },
    'tal.paladin.sanctified-weapon': {
      // The first melee weapon attack of the activation has the bonus, whatever becomes of it (R-68).
      on: [{ at: 'attackDeclared', once: 'act', if: 'self.acting && atk.melee && atk.weapon', do: [{ op: 'grant', to: 'self', until: 'source', rule: { name: 'Sanctified Weapon', mods: [{ q: 'dmg', v: 3, type: 'holy' }] } }] }],
    },
    'tal.paladin.aura-of-courage': {
      aura: [{ r: 4, who: 'allyOrSelf', mods: [{ q: 'condImmune', v: 'frightened' }, { q: 'speed', v: 1 }], on: MOMENTS.map((at): Trigger => ({ at, who: 'any', do: calm('it') })) }],
      on: MOMENTS.map((at): Trigger => ({ at, do: calm('alliesOrSelf(self, 4)') })),
    },
    'tal.paladin.holy-retribution': {
      reacts: [{
        id: 'retribution', name: 'Holy Retribution', on: ['declare', 'loss'], cost: { ap: 1, nrg: 1 }, protects: 'none', if: '(atk.harmful || atk.loss) && enemy(self, by) && adj(self, by) && in(atk.aff, self)',
        do: [{ op: 'later', if: 'atk.dealtTo(self) > 0', do: [{ op: 'damage', to: 'by', roll: '1d4 + SPI', type: 'holy' }] }],
      }],
    },
    'tal.paladin.shield-of-faith': {
      reacts: [{ id: 'shield', name: 'Shield of Faith', on: 'declare', cost: { ap: 1, nrg: 2 }, limit: 'round', protects: 'choose', who: 'allyOrSelf', if: 'atk.attack && (same(self, tgt) || adj(self, tgt))', effect: { k: 'reduce', roll: '1d8 + SPI' } }],
    },
    'tal.paladin.zealous-smite': {
      on: [{ at: 'attackRolled', once: 'act', may: 'Zealous Smite', if: 'self.acting && atk.melee && atk.weapon', do: [{ op: 'extra', to: 'targets', roll: '1d4', type: 'holy' }] }],
    },
    'tal.paladin.crusaders-charge': {
      on: [{
        // Of a Sweep, any target will do that the Paladin has charged at, whichever was named first.
        at: 'attackDeclared', once: 'act', may: "Crusader's Charge: 1d6 holy damage and Push 2\"", if: "self.acting && atk.melee && atk.weapon && count('enemies', self, 99, in(atk.tg, it) && run(self, it, 'act') >= 3) > 0",
        do: [{ op: 'grant', to: 'self', until: 'source', rule: { name: "Crusader's Charge", mods: [{ q: 'bonusDice', v: '1d6', type: 'holy' }], on: [{ at: 'attackDamaged', if: "run(self, tgt, 'act') >= 3", do: [{ op: 'push', to: 'tgt', d: 2, from: 'self' }] }] } }],
      }],
    },
    'tal.paladin.beacon-of-the-just': {
      on: [
        { at: 'dealtDamage', if: "self.acting && in(e('types'), 'holy')", do: [LIT] },
        { at: 'healed', who: 'any', if: 'self.acting && by == self', do: [LIT] },
        {
          at: 'actEnd', once: 'round', may: 'Beacon of the Just', if: "has(self, 'fx.class-4.beacon') && count('allies', self, 6, it.hp * 2 <= it.maxHp) > 0",
          do: [
            { op: 'pickUnits', from: { t: 'unit', who: 'ally', range: 6, los: false, if: 'tgt.hp * 2 <= tgt.maxHp' }, as: 'x', title: 'Beacon of the Just' },
            { op: 'heal', to: '$x', roll: '1d8 + SPI' },
          ],
        },
      ],
    },
    // What the Paladin has done in this activation that lights the Beacon.
    'fx.class-4.beacon': { name: 'Beacon of the Just (lit)' },
    'tal.paladin.avenging-step': {
      reacts: [{
        id: 'step', name: 'Avenging Step', on: ['declare', 'loss'], cost: { ap: 1 }, limit: 'round', protects: 'none',
        if: "(atk.damaging || atk.loss) && enemy(self, by) && dist(self, by) <= 6 && count('allies', self, 99, in(atk.aff, it)) > 0",
        commit: { at: ['damaged', 'lostHp'], who: 'ally', if: "enemy(self, by) && dist(self, by) <= 6 && e('was') * 2 > it.maxHp && it.hp * 2 <= it.maxHp" },
        do: [
          { op: 'shift', who: 'self', d: 3, toward: 'by' },
          { op: 'grant', to: 'self', if: 'inReach(self, by)', v: { foe: 'by.id' }, until: 'roundEnd', rule: { name: 'Avenging Step', mods: [{ q: 'dmg', v: '1d4', once: 'next', if: "atk.melee && atk.weapon && tgt.id == v('foe')" }] } },
        ],
      }],
    },
  },
  numbers: { 'tal.paladin.crusaders-charge': '99 is "at any distance": the attack itself decides whom it reaches', 'tal.paladin.avenging-step': '99 is "at any distance": only the enemy has to be within 6"' },
} satisfies EffectFile;

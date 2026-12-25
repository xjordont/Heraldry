// Arcane Powers, Tier 0 and 1 (8.3). Costs, range, Tier, and NRG of Empower come from the data.
import type { EffectFile, Mod, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const one = (range: number, who: 'any' | 'enemy' | 'ally' | 'allyOrSelf' = 'any', more: Partial<TargetSpec> = {}): TargetSpec => ({ t: 'unit', who, range, ...more });
const ANY = (range: number): TargetSpec[] => [one(range)];
/** A penalty or bonus that lasts until the end of the round (5313). */
const give = (to: string, name: string, rule: Omit<RuleSpec, 'name'>, v?: Record<string, string>): Op => ({ op: 'grant', to, rule: { name, ...rule }, until: 'roundEnd', ...(v ? { v } : {}) });
const av = (n: string): Op => give('t0', 'Arcane Ward', { mods: [{ q: 'av', v: "v('n')" } as Mod] }, { n });
const mark = (v: number | string, strength: number): Op => give('t0', 'Arcane Mark', { strength, mods: [{ q: 'defDmg', v, type: 'arcane', once: 'next' }] });
const salvo = (n: number): TargetSpec[] => Array.from({ length: n }, () => one(24));
const AIM = 'Spell Lance';
const ids = (l: Record<string, Omit<PowerSpec, 'id'>>): Record<string, PowerSpec> => Object.fromEntries(Object.entries(l).map(([id, x]) => [id, { id, ...x }]));

export default {
  batch: 'arcane-1',
  source: '5466-5640',
  powers: ids({
    'pow.arcane.arcane-dart': { target: ANY(12), do: [{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }], crit: [{ op: 'shift', who: 'self', d: 1, may: true }] },
    'pow.arcane.mage-hand': {
      // Lifting or placing is a move of a loose object that is no objective. Everything else is an Interact from afar.
      target: [{ t: 'object', range: 8, if: "!o('locked')" }, { t: 'square', range: 8, path: 0, upTo: true, if: "fn('arcane1.loose')", label: 'Where to set it down (only for a loose object)' }],
      harmful: false,
      do: [{ op: 'if', if: "at('t1') >= 0", then: [{ op: 'object', how: 'move', of: 't0', at: 't1' }], else: [{ op: 'object', how: 'use', of: 't0' }] }],
    },
    'pow.arcane.spark-ward': { target: [{ t: 'self' }], do: [give('self', 'Spark Ward', { mods: [{ q: 'av', v: 3, once: 'next' }] })] },
    'pow.arcane.glamour-shard': { target: ANY(2), do: [{ op: 'damage', to: 't0', roll: '1d6 + INT', type: 'arcane' }, { op: 'shift', who: 'self', d: 2, may: true }] },
    'pow.arcane.false-footing': { target: [one(2, 'enemy')], do: [{ op: 'cond', to: 't0', c: 'prone' }] },
    'pow.arcane.stage-smoke': { target: [{ t: 'point', range: 6 }], harmful: false, do: [{ op: 'zone', at: 't0', shape: { aura: 2 }, cover: true, until: 'roundEnd', name: 'Stage Smoke' }] },
    'pow.arcane.arcane-salvo': {
      target: salvo(3),
      do: [{ op: 'each', of: 't0 + t1 + t2 + t3', own: true, share: 'self.INT', do: [{ op: 'damage', to: 'tgt', roll: "1d4 + 2 + n('share')", type: 'arcane' }] }],
      emp: [{ nrg: 1, label: 'A fourth damage instance', target: salvo(4) }],
    },
    'pow.arcane.arcane-bolt': {
      target: ANY(20),
      do: [{ op: 'damage', to: 't0', roll: "(n('n', 1))d(n('d', 12)) + INT", type: 'lightning' }],
      emp: [{ nrg: 1, label: '2d8', set: { n: 2, d: 8 } }],
    },
    'pow.arcane.burning-hands': {
      target: [{ t: 'area', shape: { cone: 3 }, hits: 'enemy' }],
      do: [{ op: 'damage', to: 'area', roll: '1d6 + INT', type: 'fire' }],
      emp: [{ nrg: 1, label: 'Cone 6"', target: [{ t: 'area', shape: { cone: 6 }, hits: 'enemy' }] }],
    },
    'pow.arcane.ice-ray': {
      target: ANY(18),
      do: [{ op: 'damage', to: 't0', roll: '1d10 + INT', type: 'ice' }, give('t0', 'Ice Ray', { mods: [{ q: 'speed', v: "-v('s')" }] }, { s: "n('slow', 3)" })],
      emp: [{ nrg: 1, label: 'Speed -5"', set: { slow: 5 } }],
    },
    'pow.arcane.force-push': {
      target: ANY(12),
      do: [{ op: 'push', to: 't0', d: "n('d', 2)" }, { op: 'damage', to: 't0', if: "n('collided') > 0", roll: '1d4 + INT', type: 'arcane' }],
      emp: [{ nrg: 1, label: 'Push 4"', set: { d: 4 } }],
    },
    'pow.arcane.arcane-mark': {
      target: ANY(20), crit: 'control', harmful: true,
      do: [{ op: 'if', if: "n('big') > 0", then: [mark('1d4', 4)], else: [mark(2, 2)] }],
      emp: [{ nrg: 1, label: '1d4 instead of 2', set: { big: 1 } }],
    },
    // Offered before the damage dice, and only to somebody who was chosen as a target (R-191).
    'pow.arcane.spell-shield': { react: { on: 'resolve', protects: 'self', if: 'atk.power && in(atk.tg, self)', effect: { k: 'reduce', roll: '2 * INT' } }, do: [] },
    'pow.arcane.feather-fall': { react: { on: 'fall', if: 'dist(self, tgt) <= 12 && los(self, tgt)', effect: { k: 'cancel' } }, do: [] },
    'pow.arcane.grease': {
      target: [{ t: 'area', shape: { rect: [2, 2] }, range: 18 }], harmful: false,
      do: [{ op: 'zone', at: 'area', terrain: { tags: ['slippery'] }, until: 'roundEnd', name: 'Grease' }],
    },
    'pow.arcane.energize': {
      target: [one(6, 'allyOrSelf')],
      do: [{ op: 'ap', to: 't0', n: "n('g', 1)" }],
      emp: [{ nrg: 1, label: '+2 AP', set: { g: 2 } }],
    },
    'pow.arcane.static-field': {
      target: ANY(12),
      do: [{ op: 'damage', to: 't0', roll: '1d4 + INT', type: 'lightning' }, { op: 'check', who: 't0', ab: 'INT', fail: [give('tgt', 'Static Field', { mods: [{ q: 'noReact' }] })] }],
    },
    'pow.arcane.lull': {
      target: [one(1, 'enemy')],
      do: [{ op: 'check', who: 't0 + t1', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'sleeping' }] }],
      // R-189: the second target is also within Range and in LOS.
      emp: [{ nrg: 1, label: 'A second enemy within 3"', target: [one(1, 'enemy'), one(1, 'enemy', { near: [0, 3], distinct: true })] }],
    },
    'pow.arcane.shield-pulse': {
      react: { on: 'declare', protects: 'self', if: 'atk.damaging', effect: { k: 'reduce', roll: '1d6 + INT' } },
      do: [{ op: 'later', do: [give('self', 'Shield Pulse', { mods: [{ q: 'av', v: 1 }] })] }],
    },
    'pow.arcane.mana-siphon': {
      target: [one(12, 'any', { if: 'tgt.nrg > 0' })],
      do: [
        { op: 'each', of: 't0', do: [
          { op: 'set', key: 'had', v: 'tgt.nrg' },
          { op: 'nrg', to: 'tgt', n: -1 }, { op: 'nrg', to: 'self', n: 1 },
          { op: 'if', if: "n('more') > 0 && tgt.nrg < n('had')", then: [{ op: 'nrg', to: 'tgt', n: -1 }, { op: 'nrg', to: 'self', n: 1 }] },
        ] },
      ],
      emp: [{ nrg: 1, label: '1 more NRG', set: { more: 1 } }],
    },
    'pow.arcane.phase-step': { target: [{ t: 'self' }], do: [{ op: 'teleport', who: 'self', d: 6, los: true, clear: true }] },
    'pow.arcane.arcane-ward': { target: [one(12, 'allyOrSelf')], do: [av("n('a', 2)")], emp: [{ nrg: 1, label: 'AV +3', set: { a: 3 } }] },
    'pow.arcane.disrupt-focus': {
      target: ANY(18),
      do: [{ op: 'each', of: 't0', do: [{
        op: 'if', if: 'tgt.monster',
        then: [{ op: 'grant', to: 'tgt', rule: { name: 'Disrupt Focus', mods: [{ q: 'noAiSteps' }] }, until: 'nextActEnd' }],
        else: [{ op: 'check', who: 'tgt', ab: 'INT', fail: [{ op: 'ap', to: 'tgt', n: -1 }] }],
      }] }],
    },
    'pow.arcane.arcane-snare': { target: ANY(12), do: [{ op: 'cond', to: 't0', c: 'immobilized' }] },
    'pow.arcane.mage-armour': {
      target: [{ t: 'self' }],
      do: [give('self', 'Mage Armour', { mods: [{ q: 'av', v: 2 }] }), { op: 'thp', to: 'self', n: "n('t', 0)" }],
      emp: [{ nrg: 1, label: 'Temporary HP 5', set: { t: 5 } }],
    },
    'pow.arcane.spell-lance': {
      // The target spec asks for LOS itself, so that the Casting Check does not meet Cover, and the granted rule does the same for the damage roll.
      target: [one(24, 'any', { los: false, if: 'los(self, tgt)' })],
      do: [
        give('self', AIM, { mods: [{ q: 'ignoreCover', if: "atk.ent == 'pow.arcane.spell-lance'" }] }),
        { op: 'damage', to: 't0', roll: '1d12 + INT', type: 'arcane' },
      ],
    },
  }),
} satisfies EffectFile;

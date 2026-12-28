// Arcane Powers, Tier 2 (8.3). Costs, range, Tier, and NRG of Empower come from the data.
import type { EffectFile, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const one = (range: number, who: 'any' | 'ally' = 'any', more: Partial<TargetSpec> = {}): TargetSpec => ({ t: 'unit', who, range, ...more });
const square = (n: number, range: number, hits: 'any' | 'enemy' = 'any'): TargetSpec => ({ t: 'area', shape: { rect: [n, n] }, range, hits });
const give = (to: string, name: string, rule: Omit<RuleSpec, 'name'>, v?: Record<string, string>): Op => ({ op: 'grant', to, rule: { name, ...rule }, until: 'roundEnd', ...(v ? { v } : {}) });
const ids = (l: Record<string, Omit<PowerSpec, 'id'>>): Record<string, PowerSpec> => Object.fromEntries(Object.entries(l).map(([id, x]) => [id, { id, ...x }]));
const wall = (n: number): TargetSpec => ({ t: 'area', shape: { wall: n }, range: 18 });
/** The secondary targets of Chain Spark: each within 4" of the one before, and within Range (R-189). */
const chain = (n: number): TargetSpec[] => [one(18), one(18, 'any', { n, upTo: true, chain: 4, distinct: true })];
const convert = (label: string, type: string): { label: string; do: Op[] } => ({ label, do: [give('self', 'Elemental Conversion', { mods: [{ q: 'dmgType', v: type, type: 'all', if: "atk.trad == 'arcane' && !atk.scroll && (!same(tgt, self) || atk.area)" }] })] });
/** The next Tier 1 Arcane Spell that they cast, which a scroll is not. */
const SPELL = "e('kind') == 'power' && e('tier') == 1 && e('trad') == 'arcane'";

export default {
  batch: 'arcane-2',
  source: '5648-5776',
  powers: ids({
    'pow.arcane.fireball': {
      target: [square(4, 24, 'enemy')],
      do: [{ op: 'damage', to: 'area', roll: "(n('n', 3))d6 + INT", type: 'fire' }],
      emp: [{ nrg: 2, label: '4d6', set: { n: 4 } }],
    },
    'pow.arcane.lightning-line': {
      // A line with no length of its own is as long as the Range.
      target: [{ t: 'area', shape: { line: ['range', 1] }, range: 20, hits: 'enemy' }],
      do: [{ op: 'damage', to: 'area', roll: '2d6 + INT', type: 'lightning' }],
      emp: [{ nrg: 1, label: 'Line 24"', target: [{ t: 'area', shape: { line: [24, 1] }, hits: 'enemy' }] }],
    },
    'pow.arcane.ice-prison': {
      // A Damaging Power: the die of a Critical Cast goes to the damage that comes later (8.2).
      target: [one(12)], crit: 'damage',
      do: [{ op: 'check', who: 't0', ab: 'STR', fail: [
        { op: 'cond', to: 'tgt', c: 'immobilized' },
        { op: 'ap', to: 'tgt', n: -1, if: "n('lose') > 0" },
        // R-11: damage that spending AP triggers never reaches a Monster.
        give('tgt', 'Ice Prison', { on: [{ at: 'apSpent', once: 'adventure', if: 'self.immobilized && !self.monster', do: [{ op: 'damage', to: 'self', roll: "(1 + v('die'))d8 + own.INT", type: 'ice', noDodge: true }] }] }, { die: "n('critDie')" }),
      ] }],
      emp: [{ nrg: 1, label: 'Also lose 1 AP', set: { lose: 1 } }],
    },
    'pow.arcane.web-field': {
      target: [square(4, 18)], harmful: true, crit: 'control',
      do: [{ op: 'zone', at: 'area', name: 'Web Field', terrain: { tags: ['difficult'] }, until: 'roundEnd', rule: { on: [
        { at: 'actStart', who: 'any', do: [{ op: 'check', who: 'self', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }] }] },
      ] } }],
    },
    // 3476 (RC531): what a Power made and that still lasts, its Summons, conditions, and Temporary HP too, never a scroll's or a potion's.
    'pow.arcane.dispel': {
      if: "ongoing('power marks', 20, true) > 0", target: [], harmful: false,
      // A Critical Cast affects one more legal target (5326): it ends one more effect.
      crit: [{ op: 'dispel', of: 'power marks', within: 20, los: true }],
      do: [{ op: 'dispel', of: 'power marks', within: 20, los: true, n: "n('two', 1)" }],
      emp: [{ nrg: 1, label: 'End 2 effects', set: { two: 2 } }],
    },
    // R-10: a conjured wall is Blocking Terrain, laid where nobody stands.
    'pow.arcane.arcane-barrier': {
      target: [wall(6)], harmful: false, crit: 'control',
      do: [{ op: 'zone', at: 'area', name: 'Arcane Barrier', terrain: { type: 3 }, until: 'roundEnd' }],
      emp: [{ nrg: 1, label: 'Wall 8"', target: [wall(8)] }],
    },
    'pow.arcane.haste': {
      target: [one(12, 'ally')],
      do: [give('t0', 'Haste', { mods: [{ q: 'speed', v: "v('s')" }] }, { s: "n('s', 2)" }), { op: 'ap', to: 't0', n: 1 }],
      emp: [{ nrg: 1, label: 'Speed +4"', set: { s: 4 } }],
    },
    // R-193, R-194: everyone in the square, and 3d8 for the objects there that have HP.
    'pow.arcane.shatter': {
      target: [square(4, 24)],
      do: [
        { op: 'damage', to: 'area', if: '!tgt.thing', roll: '2d8 + INT', type: 'lightning' },
        { op: 'damage', to: 'area', if: 'tgt.thing', roll: '3d8 + INT', type: 'lightning' },
        // R-193: the origin square itself, not the middle block of an area with even sides.
        { op: 'custom', fn: 'arcane2.originSquare' },
        { op: 'push', to: 'area', if: "n('push') > 0 && !tgt.thing", d: 2, from: 'point' },
      ],
      emp: [{ nrg: 1, label: 'Push 2"', set: { push: 1 } }],
    },
    'pow.arcane.phantom-strike': {
      target: [one(12), { t: 'square', range: 12, los: true, near: [0, 1], label: 'Where to appear' }],
      do: [{ op: 'teleport', who: 'self', d: 12, to: 't1' }, { op: 'damage', to: 't0', roll: '2d8 + INT', type: 'arcane' }],
    },
    // The core condition ends after the first attack and the like (1934).
    'pow.arcane.invisibility-veil': { target: [{ t: 'self' }], do: [{ op: 'cond', to: 'self', c: 'invisible', until: 'roundEnd' }] },
    'pow.arcane.spellbreak': {
      // Reading a scroll declares no Power (R-81, R-110).
      react: { on: 'cast', if: "!trig.scroll && dist(self, by) <= 18 && los(self, by) && trig.tier <= 2 && (trig.trad == 'arcane' || trig.trad == 'sorcery')", effect: { k: 'cancel' } },
      do: [],
    },
    'pow.arcane.arcane-aegis': {
      react: { on: 'declare', protects: 'self', if: 'atk.damaging', effect: { k: 'reduce', roll: '1d8 + INT' } },
      do: [],
      emp: [{ nrg: 1, label: 'Then +1 AV', do: [{ op: 'later', do: [give('self', 'Arcane Aegis', { mods: [{ q: 'av', v: 1 }] })] }] }],
    },
    // An attack whose target is no longer legal fails by itself.
    'pow.arcane.blink': {
      react: { on: 'declare', protects: 'self', if: 'atk.attack && in(atk.tg, self)', effect: { k: 'none' } },
      do: [{ op: 'teleport', who: 'self', d: 4, los: true, may: true }],
    },
    // R-189, R-190: one roll for the first target, and one for all the others.
    'pow.arcane.chain-spark': {
      target: chain(2),
      do: [{ op: 'damage', to: 't0', roll: '2d6 + INT', type: 'lightning' }, { op: 'damage', to: 't1', roll: '2d4 + INT', type: 'lightning' }],
      emp: [{ nrg: 1, label: 'A third secondary target', target: chain(3) }],
    },
    'pow.arcane.sleep': {
      target: [one(12)],
      do: [{ op: 'check', who: 't0 + t1', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'sleeping' }] }],
      emp: [{ nrg: 1, label: 'A second target within 4"', target: [one(12), one(12, 'any', { near: [0, 4], distinct: true })] }],
    },
    // Temporary HP always expires at the end of the round (1588), so there is nothing for a Critical Cast to lengthen or raise.
    'pow.arcane.mana-shield': { target: [one(12, 'ally')], crit: 'none', do: [{ op: 'thp', to: 't0', n: 12 }] },
    'pow.arcane.gravity-knot': {
      target: [square(2, 18)], crit: 'damage',
      do: [
        { op: 'cond', to: 'area', c: 'slowed' },
        // The die of a Critical Cast joins the first of these damage rolls, and no other.
        { op: 'zone', at: 'area', name: 'Gravity Knot', until: 'roundEnd', v: { die: "n('critDie')" }, rule: { on: [{ at: 'leaves', who: 'any', once: 'adventure', do: [
          { op: 'custom', fn: 'arcane2.zoneDie' },
          { op: 'damage', to: 'self', roll: "(1 + n('die'))d6 + own.INT", type: 'arcane', noDodge: true },
        ] }] } },
      ],
      emp: [{ nrg: 1, label: 'Area 4"x4"', target: [square(4, 18)] }],
    },
    'pow.arcane.elemental-conversion': {
      target: [{ t: 'self' }],
      do: [{ op: 'choose', title: 'Elemental Conversion', opts: [convert('Fire', 'fire'), convert('Ice', 'ice'), convert('Lightning', 'lightning')] }],
    },
    'pow.arcane.arcane-overload': {
      target: [one(18)],
      do: [{ op: 'damage', to: 't0', roll: '3d8 + INT', type: 'arcane' }, { op: 'damage', to: 'self', roll: '1d4', type: 'arcane', noDodge: true }],
    },
    'pow.arcane.arcane-momentum': {
      target: [{ t: 'self' }],
      do: [give('self', 'Arcane Momentum', {
        mods: [{ q: 'costAp', v: -1, min: 1, if: SPELL }, { q: 'costNrg', v: "-v('n')", min: 0, if: SPELL }],
        // The next such spell uses it up, whether or not there was anything to take off.
        on: [{ at: 'castDeclared', if: "e('tier') == 1 && e('trad') == 'arcane' && !atk.scroll", do: [{ op: 'revoke', to: 'self', rule: 'pow.arcane.arcane-momentum' }] }],
      }, { n: "n('less', 0)" })],
      emp: [{ nrg: 1, label: '1 less NRG too', set: { less: 1 } }],
    },
  }),
  numbers: { 'pow.arcane.arcane-barrier': 'type 3 is Blocking Terrain (R-10).' },
} satisfies EffectFile;

// Arcane Powers, Tier 3 (8.3). Costs, range, Tier, and NRG of Empower come from the data.
import type { EffectFile, Mod, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const one = (range: number, who: 'any' | 'allyOrSelf' = 'any', more: Partial<TargetSpec> = {}): TargetSpec => ({ t: 'unit', who, range, ...more });
const square = (n: number, range: number, hits: 'any' | 'enemy' = 'enemy'): TargetSpec => ({ t: 'area', shape: { rect: [n, n] }, range, hits });
const give = (to: string, name: string, rule: Omit<RuleSpec, 'name'>, v?: Record<string, string>): Op => ({ op: 'grant', to, rule: { name, ...rule }, until: 'roundEnd', ...(v ? { v } : {}) });
const ids = (l: Record<string, Omit<PowerSpec, 'id'>>): Record<string, PowerSpec> => Object.fromEntries(Object.entries(l).map(([id, x]) => [id, { id, ...x }]));
/** The secondary targets of Chain Lightning: each within 6" of the one before, and within Range (R-189). */
const chain = (n: number): TargetSpec[] => [one(20), one(20, 'any', { n, upTo: true, chain: 6, distinct: true })];
const lose2 = (to: string, when?: string): Op => ({ op: 'check', who: to, ab: 'SPI', ...(when ? { if: when } : {}), fail: [{ op: 'ap', to: 'tgt', n: -2 }] });
/** One of the six types of Prismatic Burst, if a d6 showed it. It gets past Resistant to that type alone. */
const prism = (label: string, face: number, type: string): { label: string; if: string; do: Op[] } => ({
  label, if: `n('a') == ${face} || n('b') == ${face}`,
  do: [
    { op: 'grant', to: 'self', until: 'source', rule: { name: 'Prismatic Burst', mods: [{ q: 'ignoreResist', v: type }] } },
    { op: 'damage', to: 'area', roll: '4d8 + INT', type },
  ],
});
const POWER = "e('kind') == 'power'";

export default {
  batch: 'arcane-3',
  source: '5783-5913',
  powers: ids({
    'pow.arcane.meteor-impact': {
      target: [square(4, 24)],
      do: [{ op: 'damage', to: 'area', roll: "(n('n', 4))d6 + INT", type: 'fire', also: [{ roll: '2d6', type: 'arcane' }] }],
      emp: [{ nrg: 1, label: '5d6 fire', set: { n: 5 } }],
    },
    // R-189, R-190: one roll for the first target, and one for all the others.
    'pow.arcane.chain-lightning': {
      target: chain(2),
      do: [{ op: 'damage', to: 't0', roll: '4d6 + INT', type: 'lightning' }, { op: 'damage', to: 't1', roll: '3d6 + INT', type: 'lightning' }],
      emp: [{ nrg: 1, label: 'A fourth target', target: chain(3) }],
    },
    'pow.arcane.disintegrate': {
      target: [one(18)],
      do: [
        // Laid before the damage, so that nothing answers the fall, and taken back from whoever still stands.
        // It holds at 0 HP alone: who is left on 1 HP "instead" (2807, 5908) was never reduced to 0 HP.
        // Who lies at 0 HP already is not "reduced to 0 HP" by it.
        { ...give('t0', 'Disintegrate', { mods: [{ q: 'noRise', if: 'self.hp <= 0' }] }), if: 'tgt.hp > 0' } as Op,
        { op: 'damage', to: 't0', roll: '6d8 + INT', type: 'arcane' },
        { op: 'revoke', to: 't0', rule: 'pow.arcane.disintegrate', if: 'tgt.hp > 0' },
      ],
      emp: [{ nrg: 1, label: 'SPI Check or lose 2 AP', do: [lose2('t0', 'tgt.hp > 0')] }],
    },
    // R-195: what is gained is spent first, and what is left of it is lost with the activation.
    'pow.arcane.time-break': {
      limit: 'round',
      do: [
        { op: 'ap', to: 'self', n: 2, until: 'curActEnd' },
        { op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Time Break', on: [{ at: 'actStart', once: 'next', do: [{ op: 'ap', to: 'self', n: -1 }] }] } },
      ],
    },
    // Suppression of what Powers have left is `quell`. R-101: 5813 does not name scrolls, as 4552 does, so one may be read inside.
    'pow.arcane.antimagic-zone': {
      target: [square(6, 18, 'any')], harmful: false, crit: 'control',
      do: [{ op: 'zone', at: 'area', name: 'Antimagic Zone', quell: 'powers', until: 'roundEnd', rule: { mods: [{ q: 'noPower', if: "!e('scroll')" }] } }],
    },
    // R-193: the centre is the chosen origin square.
    'pow.arcane.gravity-well': {
      target: [square(4, 18, 'any')],
      do: [
        // The origin square itself, not the middle block of an area with even sides.
        { op: 'custom', fn: 'arcane3.originSquare' },
        { op: 'pull', to: 'area', if: '!tgt.thing', d: "n('d', 2)", from: 'point', collide: [give('tgt', 'Gravity Well', {})] },
        { op: 'damage', to: 'area', if: "has(tgt, 'pow.arcane.gravity-well')", roll: '2d6 + INT', type: 'arcane', noDodge: true },
        { op: 'revoke', to: 'area', rule: 'pow.arcane.gravity-well' },
      ],
      emp: [{ nrg: 1, label: 'Pull 4"', set: { d: 4 } }],
    },
    'pow.arcane.arcane-cataclysm': {
      // Centred on the caster: the origin is their own square.
      target: [square(8, 0)],
      do: [{ op: 'damage', to: 'area', roll: '4d8 + INT', type: 'arcane' }, { op: 'damage', to: 'self', roll: '1d8', type: 'arcane', noDodge: true }],
    },
    'pow.arcane.dominate-beast': {
      target: [one(12, 'any', { if: 'tgt.monster && tgt.beast' })], harmful: true,
      do: [
        { op: 'grant', to: 't0', if: '!tgt.acted', until: 'nextActEnd', v: { r: 'round', s: "n('s', 0)" }, rule: { name: 'Dominate Beast', mods: [
          { q: 'steer', v: 'path targets attacks', if: "round == v('r')" },
          { q: 'speed', v: "v('s')", if: "round == v('r') && self.acting" },
        ] } },
      ],
      emp: [{ nrg: 1, label: 'Speed +2"', set: { s: 2 } }],
    },
    'pow.arcane.absolute-spellbreak': {
      react: { on: 'cast', if: '!trig.scroll && dist(self, by) <= 24 && los(self, by)', effect: { k: 'cancel' } },
      // Reading a scroll declares no Power (R-81, R-110). A Power that cost no NRG has nothing to give back.
      do: [{ op: 'nrg', to: 'by', n: 'max(0, trig.nrg - 1)', if: 'trig.tier == 3' }],
    },
    'pow.arcane.foresight': {
      // A Check that follows damage opens nothing by itself (1433): for that one, Foresight is declared before the damage dice, and paid only if the Check fails.
      react: {
        on: ['check', 'declare'], protects: 'none', commit: { at: 'check', who: 'any', if: "!e('rx') && ((same(it, self) && !e('r')) || (enemy(self, it) && e('nat') == 20))" },
        if: "(atk.damaging && in(atk.aff, self) && (!atk.attack || atk.causes('condition'))) || (e('nat') > 0 && ((self == by && !e('r')) || (enemy(self, by) && e('nat') == 20 && in(atk.aff, self))))",
        effect: { k: 'reroll' },
      },
      do: [],
    },
    'pow.arcane.storm-of-annihilation': {
      target: [{ t: 'area', shape: { line: ['range', 1] }, range: 24, hits: 'enemy' }],
      do: [
        { op: 'damage', to: 'area', roll: '6d6 + INT', type: 'lightning' },
        { op: 'if', if: "n('push') > 0", then: [{ op: 'custom', fn: 'arcane3.scatter', a: { d: 2 } }] },
      ],
      emp: [{ nrg: 1, label: 'Push 2" from the centreline', set: { push: 1 } }],
    },
    'pow.arcane.rift-step': { target: [{ t: 'self' }], do: [{ op: 'teleport', who: 'self', d: 18, los: true }] },
    // R-198: the caster chooses the space, and sees it.
    'pow.arcane.reality-warp': {
      target: [one(18)],
      do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [
        { op: 'teleport', who: 'tgt', d: "n('d', 8)", los: true },
        { op: 'damage', to: 'tgt', roll: '2d6 + INT', type: 'arcane' },
      ] }],
      emp: [{ nrg: 1, label: 'Teleport 12"', set: { d: 12 } }],
    },
    // R-31: no script of a Monster names a gate. An act of a zone is for Heroes and Summons under a player.
    'pow.arcane.arcane-gate': {
      target: [{ t: 'square', range: 18, n: 2, los: true, if: "count('any', at($sq), 0) == 0", label: 'The two gates' }], harmful: false, crit: 'control',
      do: [{ op: 'zone', at: 't0', name: 'Arcane Gate', until: 'roundEnd', rule: { name: 'Arcane Gate', acts: [
        { id: 'step', name: 'Step through the gate', cost: {}, limit: 'act', if: "!inZoneOf(self, 'Arcane Gate')", do: [{ op: 'teleport', who: 'self', d: 99, los: false, near: ['there', 'adj'] }] },
      ] } }],
    },
    'pow.arcane.prismatic-burst': {
      target: [square(4, 18)],
      do: [
        { op: 'set', key: 'a', v: '1d6' },
        { op: 'if', if: "n('two') > 0", then: [{ op: 'set', key: 'b', v: '1d6' }] },
        { op: 'choose', title: 'Prismatic Burst: damage type', opts: [prism('Fire', 1, 'fire'), prism('Ice', 2, 'ice'), prism('Lightning', 3, 'lightning'), prism('Arcane', 4, 'arcane'), prism('Psychic', 5, 'psychic'), prism('Holy', 6, 'holy')] },
      ],
      emp: [{ nrg: 1, label: 'Roll twice and choose', set: { two: 1 } }],
    },
    'pow.arcane.mind-shatter': {
      target: [one(18)],
      do: [{ op: 'damage', to: 't0', roll: '4d8 + INT', type: 'psychic' }, lose2('t0')],
    },
    'pow.arcane.arcane-dominion': {
      target: [{ t: 'self' }],
      do: [give('self', 'Arcane Dominion', { mods: [
        { q: 'costAp', v: -1, min: 1, if: POWER },
        // "You suffer 1d4" is nothing that they deal, but a caster among those whom the Power affects shares its one roll (5282).
        { q: 'dmg', v: '1d6', type: 'arcane', if: "atk.of('power') && !atk.scroll && (!same(tgt, self) || fn('arcane3.shared', self) > 0)" } as Mod,
      ] })],
      emp: [{ nrg: 1, label: '+2 AV', do: [give('self', 'Arcane Dominion (AV)', { mods: [{ q: 'av', v: 2 }] })] }],
    },
    'pow.arcane.vacuum-sphere': {
      target: [square(4, 18)],
      do: [
        { op: 'damage', to: 'area', roll: '3d6 + INT', type: 'arcane' },
        give('area', 'Vacuum Sphere', { mods: [{ q: 'noReact' }] }),
        { op: 'zone', at: 'area', name: 'Vacuum Sphere', until: 'roundEnd', rule: { on: [
          { at: 'leaves', who: 'any', once: 'adventure', if: "has(self, 'pow.arcane.vacuum-sphere')", do: [{ op: 'damage', to: 'self', roll: '1d6 + own.INT', type: 'arcane', noDodge: true }] },
        ] } },
      ],
      emp: [{ nrg: 1, label: 'Area 6"x6"', target: [square(6, 18)] }],
    },
    'pow.arcane.null-lance': {
      target: [one(24)],
      do: [{ op: 'damage', to: 't0', roll: '5d8 + INT', type: 'arcane' }, { op: 'dispel', of: 'power scroll marks', to: 't0' }],
    },
    'pow.arcane.chrono-reversal': {
      react: { on: ['declare', 'loss'], protects: 'choose', who: 'allyOrSelf', if: '(atk.damaging || atk.loss) && dist(self, tgt) <= 12', commit: 'zeroBefore' },
      do: [{ op: 'survive', to: 'tgt', hp: 1, then: [
        { op: 'thp', to: 'tgt', n: "n('t', 0)" },
        { op: 'teleport', who: 'tgt', d: 3, los: true },
        { op: 'cond', to: 'tgt', c: 'slowed' },
        give('tgt', 'Chrono Reversal', { mods: [{ q: 'noReact' }] }),
      ] }],
      emp: [{ nrg: 1, label: 'Temporary HP 12', set: { t: 12 } }],
    },
  }),
  numbers: {
    'pow.arcane.arcane-cataclysm': 'Range 0 is Self: the area is centred on the caster.',
    'pow.arcane.arcane-gate': '99 is any distance: the other gate is wherever it was placed.',
  },
} satisfies EffectFile;

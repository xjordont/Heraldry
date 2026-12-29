// Druidic Powers, Tier 2 (6909-7029). The summoned creatures' own riders are the mon.summon.* entries.
import type { EffectFile, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const P = 'pow.druidic.';
type Printed = Omit<PowerSpec, 'id'>;
type Grant = Extract<Op, { op: 'grant' }>;
const one = (range: number): TargetSpec[] => [{ t: 'unit', who: 'any', range }];
const square = (range: number, n: number, hits?: 'enemy'): TargetSpec[] => [{ t: 'area', shape: { rect: [n, n] }, range, ...(hits ? { hits } : {}) }];
/** "A point you can see", and the allies around it. You are not your own ally (461). */
const around = (range: number, r: number): TargetSpec[] => [{ t: 'area', shape: { burst: r }, range, hits: 'ally' }];
/** A rule on somebody until the end of the round, or until what is given. */
const give = (to: Grant['to'], rule: RuleSpec, x: Partial<Grant> = {}): Op => ({ op: 'grant', to, until: 'roundEnd', rule, ...x });
const summon = (key: string, range: number): Printed => ({ target: [{ t: 'square', range }], do: [{ op: 'summon', key, at: 't0', range }] });
/** Every Monster of the chosen one's Group. */
const GROUP = 'monsters(t0, 999, it.group == tgt.group)';
/** The first time each enemy enters or starts an activation: one mark for both. The die of a Critical Cast joins the first of these rolls (8.2).
 * The mark is asked about when the program runs, because two areas can be entered with one step. */
const spikes: Op[] = [{ op: 'if', if: "!has(self, 'fx.druidic-2.spiked')", then: [
  { op: 'custom', fn: 'druidic2.zoneDie' },
  { op: 'damage', to: 'self', roll: "(1 + n('die'))d8 + v('spi')", type: 'piercing' },
  { op: 'grant', to: 'self', rule: 'fx.druidic-2.spiked', until: 'roundEnd' },
] }];

const specs: Record<string, Printed> = {
  [`${P}call-lightning`]: { target: one(24), do: [{ op: 'damage', to: 't0', roll: '3d6 + SPI', type: 'lightning' }] },
  [`${P}thorn-burst`]: { target: square(18, 4, 'enemy'), do: [{ op: 'damage', to: 'area', roll: '2d10 + SPI', type: 'piercing' }] },
  [`${P}spike-growth`]: {
    target: square(18, 4), crit: 'damage',
    do: [{ op: 'zone', at: 'area', until: 'roundEnd', name: 'Spike Growth', v: { spi: 'SPI', die: "n('critDie')" }, rule: { name: 'Spike Growth', on: [{ at: 'enters', who: 'enemy', do: spikes }, { at: 'actStart', who: 'enemy', do: spikes }] } }],
  },
  // R-10: Blocking Terrain. Those beside it when it is made touch it, and so does whoever comes beside it.
  [`${P}wall-of-vines`]: {
    target: [{ t: 'area', shape: { wall: 6 }, range: 18, empty: true }], crit: 'damage',
    do: [{ op: 'zone', at: 'area', terrain: { type: 3 }, rim: true, until: 'roundEnd', name: 'Wall of Vines', v: { spi: 'SPI', die: "n('critDie')" }, rule: { name: 'Wall of Vines', on: [{ at: 'enters', who: 'enemy', once: 'adventure', do: [{ op: 'custom', fn: 'druidic2.zoneDie' }, { op: 'damage', to: 'self', roll: "(1 + n('die'))d6 + v('spi')", type: 'slashing' }] }] } }],
  },
  [`${P}winter-bite`]: { target: one(18), do: [{ op: 'damage', to: 't0', roll: '2d8 + SPI', type: 'ice' }, give('t0', { name: 'Winter Bite', mods: [{ q: 'speed', v: -4 }] })] },
  [`${P}quicksand`]: {
    target: square(18, 4),
    do: [{ op: 'zone', at: 'area', terrain: { tags: ['difficult'] }, until: 'roundEnd', name: 'Quicksand', rule: { name: 'Quicksand', on: [{ at: 'actStart', who: 'enemy', do: [give('self', { name: 'Quicksand Slow', mods: [{ q: 'speed', v: -4 }] }, { until: 'actEnd' })] }] } }],
  },
  [`${P}renewal`]: { target: around(12, 6), do: [{ op: 'heal', to: 'area', roll: '1d8 + SPI' }] },
  // R-210: those in the area as it resolves.
  [`${P}pack-hunt`]: { target: around(12, 6), do: [give('area', { name: 'Pack Hunt', mods: [{ q: 'speed', v: 2 }, { q: 'dmg', v: 1, if: 'atk.weapon' }] })] },
  [`${P}spore-cloud`]: {
    target: square(18, 4, 'enemy'),
    do: [{ op: 'damage', to: 'area', roll: '1d6 + SPI', type: 'poison' }, give('area', { name: 'Spore Cloud', mods: [{ q: 'dmgDis', if: 'atk.attack' }] })],
  },
  [`${P}weather-shift-downpour`]: {
    do: [{ op: 'weather', until: 'roundEnd', rule: { name: 'Downpour', mods: [{ q: 'dmg', v: '-1d6', type: 'fire', if: "atk.hasType('fire')" }, { q: 'dmg', v: '1d4', type: 'lightning', if: "atk.hasType('lightning')" }] } }],
  },
  [`${P}stone-shell`]: { do: [give('self', { name: 'Stone Shell', mods: [{ q: 'av', v: 2 }] })] },
  // R-205: committed at the declaration, and paid and cast only if the attack damaged the caster.
  [`${P}roots-of-retaliation`]: {
    react: { on: 'declare', protects: 'none', if: 'trig.attack && trig.melee && in(trig.tg, self) && enemy(self, by)', commit: 'damaged', after: true },
    do: [{ op: 'cond', to: 'by', c: 'immobilized', until: 'curActEnd' }],
  },
  [`${P}natures-intercept`]: {
    react: { on: 'declare', protects: 'tgt', if: 'trig.attack && ally(self, tgt) && in(trig.tg, tgt) && dist(self, tgt) <= 6 && los(self, tgt)' },
    do: [give('tgt', { name: "Nature's Intercept", mods: [{ q: 'av', v: 2 }] }, { until: 'source' }), { op: 'later', do: [{ op: 'push', to: 'by', d: 2, from: 'tgt' }] }],
  },
  [`${P}summon-dire-wolf`]: summon('mon.summon.dire-wolf', 6),
  [`${P}summon-great-hawk`]: summon('mon.summon.great-hawk', 12),
  [`${P}summon-thornwight`]: summon('mon.summon.thornwight', 6),
  // R-12: an enemy of that Group, whom one of them sees, and perhaps one of the caster's own party. Once that enemy is no legal target, the normal priorities apply.
  [`${P}monster-lure`]: {
    target: [{ t: 'unit', who: 'monster', range: 12, if: "fn('druidNeutral', tgt)", label: 'A neutral Monster Group. It will go for an enemy of its own that you choose' },
      { t: 'unit', who: 'any', range: 99, los: false, unseen: true, if: "tgt.hp > 0 && count('monsters', tgt, 12, it.group == fn('druidLured') && enemy(it, tgt) && sees(it, tgt)) > 0", label: 'An enemy of that Group whom it sees, within 12" of any of them, and perhaps an ally of yours: its Primary Target this round' }],
    do: [{ op: 'each', of: 't1', do: [{ op: 'set', key: 'prey', v: 'it.id' }] }, give(GROUP, { name: 'Monster Lure', mods: [{ q: 'priority', v: 12, if: "same(tgt, v('m'))" }] }, { v: { m: "n('prey')" } })],
  },
  // R-215: only damage from now on ends it, and ends it for the whole Group, also when it kills the one who took it (so nothing is measured from them).
  [`${P}beast-pacification`]: {
    target: [{ t: 'unit', who: 'monster', range: 12, if: "fn('druidNeutral', tgt) && fn('druidBeasts', tgt)", label: 'A neutral Monster Group of Beasts alone' }],
    do: [give(GROUP, {
      name: 'Beast Pacification',
      mods: [{ q: 'noAttack' }],
      on: [{ at: 'damaged', if: 'amount > 0', do: [{ op: 'revoke', to: 'monsters()', if: 'tgt.group == self.group', rule: 'Beast Pacification' }] }],
    })],
  },
  // R-193: "the centre" is the chosen origin square itself, not the middle block of an area with even sides.
  [`${P}river-surge`]: { target: square(18, 4, 'enemy'), do: [{ op: 'custom', fn: 'druidic2.originSquare' }, { op: 'push', to: 'area', d: 4, from: 'point' }, { op: 'cond', to: 'area', c: 'prone' }] },
  [`${P}wild-dominion`]: {
    do: [give('self', { name: 'Wild Dominion', mods: [{ q: 'dmg', v: '1d6', if: "atk.trad == 'druidic'" }, { q: 'heal', v: '1d6', if: "e('trad') == 'druidic'" }] })],
  },
};
const powers = Object.fromEntries(Object.entries(specs).map(([id, p]) => [id, { id, ...p }]));

export default {
  batch: 'druidic-2',
  source: '6984-7104',
  // The mark of those whom Spike Growth has had this round.
  rules: { 'fx.druidic-2.spiked': { name: 'Spiked' } },
  powers,
  numbers: {
    [`${P}monster-lure`]: '999 is the whole Group, at any distance; 12 is both the printed range and a value above every printed Target Priority',
    [`${P}beast-pacification`]: '999 is the whole Group, at any distance',
  },
} satisfies EffectFile;

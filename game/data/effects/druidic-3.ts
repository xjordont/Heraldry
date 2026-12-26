// Druidic Powers, Tier 3 (7036-7153). The summoned creatures' own riders are the mon.summon.* entries.
// Monster Stampede is in druidic-3.custom.ts. Its Group and Beast Commander's are named as in druidic-2 (R-216).
import type { EffectFile, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const P = 'pow.druidic.';
type Printed = Omit<PowerSpec, 'id'>;
type Grant = Extract<Op, { op: 'grant' }>;
const one = (range: number): TargetSpec[] => [{ t: 'unit', who: 'any', range }];
const square = (range: number, n: number, hits?: 'enemy'): TargetSpec[] => [{ t: 'area', shape: { rect: [n, n] }, range, ...(hits ? { hits } : {}) }];
const around = (range: number, r: number): TargetSpec[] => [{ t: 'area', shape: { burst: r }, range, hits: 'ally' }];
const give = (to: Grant['to'], rule: RuleSpec, x: Partial<Grant> = {}): Op => ({ op: 'grant', to, until: 'roundEnd', rule, ...x });
const summon = (key: string): Printed => ({ target: [{ t: 'square', range: 6 }], do: [{ op: 'summon', key, at: 't0', range: 6 }] });
const weather = (rule: RuleSpec): Printed => ({ do: [{ op: 'weather', until: 'roundEnd', rule }] });
const GROUP = 'monsters(t0, 999, it.group == tgt.group)';
/** One mark for going in and for going out. The die of a Critical Cast joins the first of these rolls (8.2).
 * The mark is asked about when the program runs, because two rings can be crossed with one step. */
const burnt: Op[] = [{ op: 'if', if: "!has(self, 'fx.druidic-3.burnt')", then: [
  { op: 'custom', fn: 'druidic3.zoneDie' },
  { op: 'damage', to: 'self', roll: "(3 + n('die'))d8 + v('spi')", type: 'fire' },
  { op: 'grant', to: 'self', rule: 'fx.druidic-3.burnt', until: 'roundEnd' },
] }];
/** Verdant Dominion: more of the roll's own type, and more healing. */
const dominion: RuleSpec = { name: 'Verdant Dominion', mods: [{ q: 'dmg', v: '1d8', if: "atk.trad == 'druidic'" }, { q: 'heal', v: '1d8', if: "e('trad') == 'druidic'" }] };

// Blizzard: "non-flying" is whoever has no Fly Speed, because a Speed is asked about before anybody is in the air.
const specs: Record<string, Printed> = {
  [`${P}tempest-strike`]: { target: one(24), do: [{ op: 'damage', to: 't0', roll: '5d6 + SPI', type: 'lightning' }] },
  [`${P}earthshaker`]: { target: square(18, 6, 'enemy'), do: [{ op: 'damage', to: 'area', roll: '4d6 + SPI', type: 'blunt' }, { op: 'cond', to: 'area', c: 'prone' }] },
  [`${P}weather-shift-blizzard`]: weather({
    name: 'Blizzard',
    mods: [
      { q: 'speed', v: -2, if: '!self.flies' },
      { q: 'dmgDis', if: '((atk.weapon && atk.ranged) || (atk.power && atk.ranged && !atk.area && atk.damaging)) && dist(self, tgt) > 12' },
      { q: 'dmg', v: '1d6', type: 'ice', if: "atk.hasType('ice')" },
    ],
  }),
  [`${P}volcano-bloom`]: { target: square(18, 4), do: [{ op: 'damage', to: 'area', roll: '3d8 + SPI', type: 'fire' }] },
  // R-10: as Wall of Vines.
  [`${P}primeval-barrier`]: {
    target: [{ t: 'area', shape: { wall: 8 }, range: 18, empty: true }], crit: 'damage',
    do: [{ op: 'zone', at: 'area', terrain: { type: 3 }, rim: true, until: 'roundEnd', name: 'Primeval Barrier', v: { spi: 'SPI', die: "n('critDie')" }, rule: { name: 'Primeval Barrier', on: [{ at: 'enters', who: 'enemy', once: 'adventure', do: [{ op: 'custom', fn: 'druidic3.zoneDie' }, { op: 'damage', to: 'self', roll: "(2 + n('die'))d6 + v('spi')", type: 'piercing' }] }] } }],
  },
  [`${P}greater-renewal`]: { target: around(12, 6), do: [{ op: 'heal', to: 'area', roll: '2d8 + SPI' }] },
  [`${P}avatar-of-the-wild`]: {
    do: [give('self', { name: 'Avatar of the Wild', mods: [{ q: 'av', v: 2 }, { q: 'speed', v: 2 }, { q: 'dmg', v: '1d8', if: 'atk.attack && atk.melee' }] })],
  },
  // One roll against each ally within 6" of the point. You are not your own ally (461).
  [`${P}storm-shelter`]: {
    react: {
      on: 'resolve', protects: 'none', if: 'atk.area && atk.damaging',
      target: [{ t: 'point', range: 12, if: "count('allies', $sq, 6, in(trig.aff, it)) > 0" }],
      effect: { k: 'reduce', roll: '2d8 + SPI', for: 'area', who: 'allies(point, 6)' },
    },
    do: [],
  },
  // R-205: committed at the declaration, and paid and cast only if it damaged the caster.
  [`${P}vengeance-of-thorns`]: {
    react: { on: ['declare', 'cast', 'use'], if: '(trig.attack || trig.harmful) && in(trig.aff, self) && enemy(self, by)', commit: 'damaged', after: true },
    do: [{ op: 'damage', to: 'by', roll: '3d6 + SPI', type: 'piercing' }, { op: 'push', to: 'by', d: 2 }],
  },
  [`${P}summon-bear-guardian`]: summon('mon.summon.bear-guardian'),
  [`${P}summon-treant`]: summon('mon.summon.treant'),
  // Any point will do, but each Hound has to stand within the Power's range as well (5340).
  [`${P}summon-carrion-hounds`]: { target: [{ t: 'point', range: 12 }], do: [{ op: 'summon', key: 'mon.summon.carrion-hound', n: 2, at: 't0', within: 3, range: 12 }] },
  // The end of forced movement counts too (D-610), and Monsters fail the Check without rolling (2.3).
  [`${P}weather-shift-galefront`]: weather({
    name: 'Galefront',
    mods: [{ q: 'range', v: -2, min: 6, if: 'atk.ranged && atk.weapon' }, { q: 'forcedOn', v: 2, if: "e('kind') == 'push'" }],
    on: (['moveEnd', 'forcedEnd'] as const).map((at) => ({ at, who: 'any' as const, if: "nearTerrain(self, 'any', 'adj', true)", do: [{ op: 'check' as const, who: 'self', ab: 'DEX' as const, fail: [{ op: 'cond' as const, to: 'tgt', c: 'prone' as const }] }] })),
  }),
  [`${P}weather-shift-heat-haze`]: weather({
    name: 'Heat Haze',
    mods: [
      { q: 'cover', if: 'dist(self, by) > 12' },
      { q: 'dmg', v: '1d6', type: 'fire', if: "atk.hasType('fire')" },
      { q: 'dmg', v: '-1d6', type: 'ice', if: "atk.hasType('ice')" },
    ],
  }),
  // R-12: "enemy" is each Monster's own, which can be the caster's party.
  [`${P}monster-stampede`]: {
    target: [{ t: 'unit', who: 'monster', range: 18, if: "fn('druidNeutral', tgt)", label: 'A neutral Monster Group. Each goes for the nearest enemy of its own, which may be one of yours' }],
    do: [{ op: 'custom', fn: 'druidStampede' }, { op: 'each', of: '$struck', do: [{ op: 'damage', to: 'tgt', roll: '1d6 + SPI', type: 'blunt' }] }],
  },
  // R-13: their allegiance does not change. Whoever has acted is past it, and a Group that does not activate this round is free in the next.
  [`${P}beast-commander`]: {
    target: [{ t: 'unit', who: 'monster', range: 12, if: "fn('druidNeutral', tgt) && fn('druidBeasts', tgt)", label: 'A neutral Monster Group of Beasts alone' }],
    do: [give(GROUP, { name: 'Beast Commander', mods: [{ q: 'steer', v: 'path targets attacks', if: "round == v('round')" }] }, { until: 'nextActEnd', if: '!tgt.acted', v: { round: 'round' } })],
  },
  // R-193: "the centre" is the chosen origin square itself, not the middle block of an area with even sides.
  [`${P}maelstrom`]: {
    target: square(18, 6, 'enemy'),
    do: [{ op: 'damage', to: 'area', roll: '3d6 + SPI', type: 'blunt' }, { op: 'custom', fn: 'druidic3.originSquare' }, { op: 'pull', to: 'area', d: 3, from: 'point', collide: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'blunt' }] }],
  },
  // R-211: it stays where it was cast. The origin is the caster's own square, and they choose which of the central squares that is (737).
  [`${P}wildfire-ring`]: {
    target: square(0, 6), crit: 'damage',
    do: [{ op: 'zone', at: 'area', until: 'roundEnd', name: 'Wildfire Ring', v: { spi: 'SPI', die: "n('critDie')" }, rule: { name: 'Wildfire Ring', on: [{ at: 'enters', who: 'enemy', do: burnt }, { at: 'leaves', who: 'enemy', do: burnt }] } }],
  },
  [`${P}verdant-dominion`]: { do: [give('self', dominion)] },
  [`${P}natures-silence`]: {
    target: square(18, 6, 'enemy'),
    do: [{
      op: 'check', who: 'area', ab: 'SPI', fail: [
        give('tgt', { name: "Nature's Silence", mods: [{ q: 'noPower', if: "!e('scroll')" }, { q: 'noUse', v: 'ability' }, { q: 'noReact' }] }, { if: '!tgt.boss' }),
        give('tgt', { name: "Nature's Silence: no AI Steps", mods: [{ q: 'noAiSteps' }] }, { if: 'tgt.boss', until: 'nextActEnd' }),
        give('tgt', { name: "Nature's Silence: first damage roll", mods: [{ q: 'dmgDis', once: 'next', if: 'atk.attack' }] }, { if: 'tgt.boss', until: 'nextActEnd' }),
      ],
    }],
  },
};
const powers = Object.fromEntries(Object.entries(specs).map(([id, p]) => [id, { id, ...p }]));

export default {
  batch: 'druidic-3',
  source: '7036-7153',
  // The mark of those whom Wildfire Ring has burnt this round.
  rules: { 'fx.druidic-3.burnt': { name: 'Burnt' } },
  powers,
  numbers: {
    [`${P}primeval-barrier`]: '3 is Blocking Terrain (R-10)',
    [`${P}monster-stampede`]: '1 and 6 are printed; the custom handler holds them',
    [`${P}wildfire-ring`]: 'Range 0 is Self: the area is centred on the caster',
    [`${P}beast-commander`]: '999 is the whole Group, at any distance',
  },
} satisfies EffectFile;

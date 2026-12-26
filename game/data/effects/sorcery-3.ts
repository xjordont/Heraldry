// Sorcery Powers, Tier 3 (6611-6727). A Sorcery takes effect whatever its Casting Check shows: only the Blood Price follows from
// the roll, and the engine charges it (8.4).
import type { EffectFile, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const P = 'pow.sorcery.';
type Printed = Omit<PowerSpec, 'id'>;
const one = (range: number): TargetSpec[] => [{ t: 'unit', who: 'any', range }];
const square = (range: number, side: number, hits: 'enemy' | 'any' = 'enemy'): TargetSpec[] => [{ t: 'area', shape: { rect: [side, side] }, range, hits }];
/** Everything in a square that is an enemy, for one roll. */
const blast = (range: number, side: number, roll: string, type: 'arcane' | 'fire' | 'psychic', ...then: Op[]): Printed => ({ target: square(range, side), do: [{ op: 'damage', to: 'area', roll, type }, ...then] });
/** Something on the caster until the end of the round. */
const mine = (name: string, rule: Omit<RuleSpec, 'name'>): Op => ({ op: 'grant', to: 'self', until: 'roundEnd', rule: { name, ...rule } });

/** For Warp Communion: a Power, not a scroll (R-161), and not Warp Communion itself. */
const OTHER = "e('kind') != 'pow.sorcery.warp-communion' && !atk.scroll";

const specs: Record<string, Printed> = {
  [`${P}catastrophe-sphere`]: blast(24, 6, '4d6 + SPI', 'arcane'),
  [`${P}storm-cascade`]: {
    target: [{ t: 'unit', who: 'any', range: 24 }, { t: 'unit', who: 'any', range: 24, n: 3, upTo: true, chain: 6, distinct: true }],
    do: [{ op: 'damage', to: 't0', roll: '4d6 + SPI', type: 'lightning' }, { op: 'damage', to: 't1', roll: '3d6 + SPI', type: 'lightning' }],
  },
  [`${P}infernal-rain`]: blast(24, 6, '3d6 + SPI', 'fire'),
  [`${P}absolute-shatter`]: {
    target: square(18, 6),
    do: [{ op: 'damage', to: 'area', roll: '4d8 + SPI', type: 'lightning' }, { op: 'push', to: 'area', d: 4, from: 'origin' }],
  },
  // The LOS is the caster's, and "adjacent to an enemy" means an enemy of the Monster that is moved (R-208).
  [`${P}rift-rend`]: {
    target: one(18),
    do: [
      { op: 'damage', to: 't0', roll: '5d8 + SPI', type: 'arcane' },
      { op: 'teleport', who: 't0', if: 'tgt.monster', d: 6, los: true, clear: true, may: true },
    ],
  },
  [`${P}bloodstorm`]: blast(18, 4, '3d6 + SPI', 'psychic', { op: 'thp', to: 'self', n: 8 }),
  [`${P}overload-apex`]: { do: [mine('Overload Apex', { mods: [{ q: 'dmg', v: '1d6', if: "atk.trad == 'sorcery'" }] })] },
  [`${P}time-fracture`]: {
    target: one(18),
    do: [
      { op: 'grant', to: 't0', if: 'tgt.boss', until: 'nextActEnd', rule: { name: 'Time Fracture', mods: [{ q: 'noAiSteps' }] } },
      { op: 'grant', to: 't0', if: 'tgt.boss', until: 'nextActEnd', rule: { name: 'Fractured Blow', mods: [{ q: 'dmgDis', if: 'atk.attack', once: 'next' }] } },
      // It ends the activation in progress, or else takes the one that is still to come.
      { op: 'check', who: 't0', if: '!tgt.boss', ab: 'INT', fail: [{ op: 'endAct', who: 'tgt', skip: true }] },
    ],
  },
  [`${P}dominion-of-sparks`]: {
    do: [mine('Dominion of Sparks', {
      on: [{ at: 'damaged', who: 'any', may: 'Dominion of Sparks: Push 2"', if: "same(by, self) && !same(it, self) && amount > 0 && in(e('types'), 'lightning')", do: [{ op: 'push', to: 'it', d: 2, from: 'self' }] }],
    })],
  },
  // Two parts, because the AP is given once. "Cast" is said of a failed casting too: the book writes "successfully cast" where it means that (3105).
  [`${P}warp-communion`]: {
    do: [
      mine('Warp Communion', { mods: [{ q: 'costAp', v: -1, min: 1, if: "e('kind') == 'power'" }] }),
      // Passed or failed, it has been cast (6666). A Sorcery that fails resolves all the same, so it answers `castDone` alone.
      // "This round" is the round of the casting, also when a Critical Cast carries the lower cost into the next.
      { op: 'grant', to: 'self', until: 'roundEnd', v: { r: 'round' }, rule: { name: 'Warp Communion: next Power', on: [
        { at: 'castDone', once: 'next', if: `round == v('r') && ${OTHER}`, do: [{ op: 'ap', to: 'self', n: 1, until: 'roundEnd' }] },
        { at: 'castFailed', once: 'next', if: `round == v('r') && e('trad') != 'sorcery' && ${OTHER}`, do: [{ op: 'ap', to: 'self', n: 1, until: 'roundEnd' }] },
      ] } },
    ],
  },
  // Declared before the damage dice, and paid only if they would take the caster to 0 HP.
  [`${P}final-reprisal`]: {
    react: { on: ['declare', 'cast', 'use', 'loss'], protects: 'self', if: '(trig.damaging || trig.loss) && in(trig.aff, self)', commit: { at: 'zeroBefore' } },
    do: [{ op: 'survive', to: 'self', hp: 1, then: [{ op: 'damage', to: 'enemies(self, 6)', roll: '3d6 + SPI', type: 'arcane' }] }],
  },
  [`${P}vengeful-mirror`]: {
    react: { on: 'cast', protects: 'none', if: 'atk.power && !same(self, by) && dist(self, by) <= 12 && sees(self, by)', effect: { k: 'cancel' } },
    do: [{ op: 'damage', to: 'by', roll: '3d6 + SPI', type: 'psychic' }],
  },
  // Those who collide share one roll of their own (8.2), so they are counted during the Pull.
  [`${P}gravity-collapse`]: {
    target: square(18, 6, 'any'),
    do: [
      { op: 'tally', key: 'crush', who: 'area', to: 0 },
      { op: 'pull', to: 'area', d: 3, from: 'origin', collide: [{ op: 'tally', key: 'crush', who: 'it', n: 1 }] },
      { op: 'damage', to: 'area', roll: '3d6 + SPI', type: 'arcane' },
      { op: 'damage', to: 'area', if: "tgt.tally('crush') > 0", roll: '1d6', type: 'arcane' },
    ],
  },
  [`${P}soul-sunder`]: {
    target: one(18),
    do: [{ op: 'damage', to: 't0', roll: '5d8 + SPI', type: 'psychic' }, { op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'ap', to: 'tgt', n: -2 }] }],
  },
  // The Cover of Darkness stays (R-219).
  [`${P}starfire-lance`]: { target: one(24), mods: [{ q: 'ignoreCover' }], do: [{ op: 'damage', to: 't0', roll: '6d6 + SPI', type: 'holy' }] },
  [`${P}chaos-dominion`]: {
    target: square(18, 4),
    do: [{ op: 'check', who: 'area', ab: 'SPI', fail: [{ op: 'grant', to: 'tgt', until: 'roundEnd', rule: { name: 'Chaos Dominion', mods: [{ q: 'noReact' }, { q: 'noGain', v: 'ap' }] } }] }],
  },
  [`${P}summon-void-djinn`]: { target: [{ t: 'square', range: 6 }], do: [{ op: 'summon', key: 'mon.summon.void-djinn', at: 't0', range: 6 }] },
  [`${P}ashen-vortex`]: {
    target: square(18, 6),
    do: [
      { op: 'damage', to: 'area', roll: '2d6 + SPI', type: 'fire' },
      { op: 'grant', to: 'area', until: 'roundEnd', rule: { name: 'Ashen Vortex', mods: [{ q: 'dmgDis', if: 'atk.attack' }] } },
      { op: 'zone', at: 'area', veil: 'through', until: 'roundEnd', name: 'Ashen Vortex' },
    ],
  },
  [`${P}meteor-line`]: {
    target: [{ t: 'area', shape: { line: ['range', 1] }, range: 24, hits: 'enemy' }],
    do: [{ op: 'damage', to: 'area', roll: '5d6 + SPI', type: 'fire' }],
  },
  [`${P}collapse-to-zero`]: {
    target: one(18),
    do: [{ op: 'damage', to: 't0', roll: '6d8 + SPI', type: 'arcane' }, { op: 'ap', to: 'self', n: '-self.ap' }],
  },
};

const powers = Object.fromEntries(Object.entries(specs).map(([id, p]) => [id, { id, ...p }]));

export default { batch: 'sorcery-3', source: '6611-6727', powers } satisfies EffectFile;

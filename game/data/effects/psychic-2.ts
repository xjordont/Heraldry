// Psychic Powers, Tier 2 (7306-7424).
import type { EffectFile, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const P = 'pow.psychic.';
/** Mind Control: the next voluntary movement, in the next activation of this round (7388). */
const HELD = 'fx.psychic-2.mind-control';
type Printed = Omit<PowerSpec, 'id'>;
const one = (range: number, who: 'any' | 'ally' | 'allyOrSelf' = 'any'): TargetSpec[] => [{ t: 'unit', who, range }];
const square = (side: number, range: number, hits: 'enemy' | 'any' = 'enemy'): TargetSpec[] => [{ t: 'area', shape: { rect: [side, side] }, range, hits }];
const hit = (to: string, roll: string): Op => ({ op: 'damage', to, roll, type: 'psychic' });
/** A rule on somebody until the end of the round, or until what is given. */
const give = (to: string, rule: RuleSpec, x: Partial<Extract<Op, { op: 'grant' }>> = {}): Op => ({ op: 'grant', to, until: 'roundEnd', rule, ...x });
/** What a Boss suffers instead: no AI Steps, and Disadvantage on one attack damage roll, before the end of its next activation. */
const boss = (name: string): Op[] => [
  give('t0', { name, mods: [{ q: 'noAiSteps' }] }, { until: 'nextActEnd' }),
  give('t0', { name: `${name} (attack)`, mods: [{ q: 'dmgDis', once: 'next', if: 'atk.attack' }] }, { until: 'nextActEnd' }),
];

const specs: Record<string, Printed> = {
  [`${P}psychic-lance`]: { target: one(24), do: [hit('t0', '3d8 + INT')] },
  [`${P}telekinetic-slam`]: { target: one(12), do: [{ op: 'slide', to: 't0', d: 4, collide: [{ op: 'damage', to: 'tgt', roll: '2d8 + INT', type: 'arcane' }] }] },
  [`${P}mass-push`]: { target: square(4, 12), do: [{ op: 'push', to: 'area', d: 3, from: 'origin' }] },
  [`${P}waking-dream`]: { target: one(12), do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'sleeping' }] }] },
  // It goes with the caster, and what is inside 12" is seen whatever it does later in the round.
  [`${P}clairvoyant-sweep`]: {
    do: [give('self', {
      name: 'Clairvoyant Sweep',
      mods: [
        { q: 'seeHidden', if: 'dist(self, tgt) <= 12' },
        { q: 'seeInvisible', if: 'dist(self, tgt) <= 12' },
        { q: 'noDis', v: 'hidden invisible', if: 'atk.attack && dist(self, tgt) <= 12' },
        { q: 'noHiddenAdv', if: 'dist(self, tgt) <= 12' },
      ],
    })],
  },
  [`${P}neural-drain`]: { target: one(18), do: [hit('t0', '2d10 + INT'), { op: 'ap', to: 'self', n: 1 }] },
  [`${P}ego-whip`]: { target: one(18), do: [{ op: 'check', who: 't0', ab: 'INT', fail: [{ op: 'ap', to: 'tgt', n: -2 }] }] },
  [`${P}shared-reflex`]: { target: [{ t: 'unit', who: 'ally', range: 12, n: 2, upTo: true }], do: [give('t0', { name: 'Shared Reflex', mods: [{ q: 'defAv', v: 2, if: 'atk.attack && atk.ranged' }] })] },
  [`${P}temporal-skew`]: {
    target: one(20),
    do: [{
      op: 'if', if: 'tgt.boss',
      then: boss('Temporal Skew'),
      // The activation in progress ends, or else the one still to come is lost. Never both.
      else: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'endAct', who: 'tgt', skip: true }] }],
    }],
  },
  // Those in the area when it is cast (R-210).
  [`${P}psychic-field`]: { target: square(4, 18), do: [give('area', { name: 'Psychic Field', mods: [{ q: 'checkDis' }] })] },
  [`${P}reflex-override`]: {
    react: { on: 'declare', if: 'trig.attack && in(trig.tg, self)' },
    do: [{ op: 'teleport', who: 'self', d: 6, los: true }],
  },
  // A Move, a Shift, or forced movement that has ended (D-619), within 1" on the grid (R-218).
  [`${P}counterthrust`]: {
    react: { on: 'stop', if: 'enemy(self, by) && dist(self, by) <= 1' },
    do: [{ op: 'damage', to: 'by', roll: '2d6 + INT', type: 'psychic' }, { op: 'push', to: 'by', d: 2 }],
  },
  [`${P}astral-anchor`]: { target: one(18), do: [give('t0', { name: 'Astral Anchor', mods: [{ q: 'noTeleport' }, { q: 'condImmune', v: 'invisible' }] })] },
  [`${P}mind-control`]: {
    target: one(12),
    do: [{
      op: 'if', if: 'tgt.boss',
      then: boss('Mind Control'),
      else: [{
        op: 'if', if: '!((tgt.hero || tgt.hireling || tgt.summon && ally(self, tgt)) && tgt.ap <= 0)',
        then: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'grant', to: 'tgt', rule: HELD, until: 'nextActEnd', if: '!tgt.acted && !tgt.acting' }] }],
      }],
    }],
  },
  // INT is the caster's, fixed when it is cast.
  [`${P}kinetic-barrier`]: { target: one(12, 'ally'), do: [give('t0', { name: 'Kinetic Barrier', mods: [{ q: 'reduce', v: "2d8 + v('i')", once: 'next' }] }, { v: { i: 'self.INT' } })] },
  [`${P}psychometric-surge`]: { do: [give('self', { name: 'Psychometric Surge', mods: [{ q: 'dmg', v: '1d6', type: 'psychic', if: "atk.hasType('psychic')" }] })] },
  [`${P}mind-scour`]: { target: square(3, 18), do: [hit('area', '2d10 + INT'), give('area', { name: 'Mind Scour', mods: [{ q: 'noReact' }] })] },
  [`${P}grav-shift`]: {
    target: square(4, 18),
    do: [
      { op: 'cond', to: 'area', c: 'slowed' },
      { op: 'zone', at: 'area', name: 'Grav Shift', until: 'roundEnd', rule: { on: [{ at: 'leaves', who: 'enemy', once: 'round', do: [{ op: 'damage', to: 'it', roll: '1d8 + own.INT', type: 'arcane' }] }] } },
    ],
  },
  [`${P}pain-mirror`]: {
    target: one(12, 'ally'),
    do: [give('t0', { name: 'Pain Mirror', on: [{ at: 'damaged', if: 'enemy(self, by) && amount > 0', once: 'adventure', do: [{ op: 'damage', to: 'by', roll: '1d8 + own.INT', type: 'psychic' }] }] })],
  },
  [`${P}psychic-renewal`]: { target: one(12, 'allyOrSelf'), do: [{ op: 'thp', to: 't0', n: 12 }, { op: 'uncond', to: 't0', c: 'prone' }] },
};
const powers = Object.fromEntries(Object.entries(specs).map(([id, p]) => [id, { id, ...p }]));
const rules: Record<string, RuleSpec> = {
  [HELD]: { name: 'Mind Control', mods: [{ q: 'steer', v: 'path', once: 'next' }], on: [{ at: 'roundEnd', once: 'next', do: [{ op: 'revoke', to: 'self', rule: HELD }] }] },
};

export default { batch: 'psychic-2', source: '7381-7499', rules, powers } satisfies EffectFile;

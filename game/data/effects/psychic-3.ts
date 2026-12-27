// Psychic Powers, Tier 3 (7431-7549).
import type { EffectFile, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const P = 'pow.psychic.';
/** The mark that Command the Moment leaves. */
const COMMANDED = 'fx.psychic-3.commanded';
/** Mass Domination: the next activation of this round, and none after it (7447). */
const HELD = 'fx.psychic-3.mass-domination';
type Printed = Omit<PowerSpec, 'id'>;
const one = (range: number, who: 'any' | 'ally' = 'any'): TargetSpec[] => [{ t: 'unit', who, range }];
const square = (side: number, range: number, hits: 'enemy' | 'any' = 'enemy'): TargetSpec[] => [{ t: 'area', shape: { rect: [side, side] }, range, hits }];
const hurt = (to: string, roll: string, type: 'psychic' | 'arcane' = 'psychic'): Op => ({ op: 'damage', to, roll, type });
/** A rule on somebody until the end of the round, or until what is given. */
const give = (to: string, rule: RuleSpec, x: Partial<Extract<Op, { op: 'grant' }>> = {}): Op => ({ op: 'grant', to, until: 'roundEnd', rule, ...x });
/** What a Boss suffers instead: no AI Steps, and Disadvantage on one attack damage roll, before the end of its next activation. */
const boss = (to: string, name: string): Op[] => [
  give(to, { name, mods: [{ q: 'noAiSteps' }] }, { until: 'nextActEnd' }),
  give(to, { name: `${name} (attack)`, mods: [{ q: 'dmgDis', once: 'next', if: 'atk.attack' }] }, { until: 'nextActEnd' }),
];

const specs: Record<string, Printed> = {
  [`${P}brain-burst`]: { target: one(18), do: [hurt('t0', '5d10 + INT')] },
  [`${P}telekinetic-crush`]: {
    target: one(12),
    do: [{ op: 'check', who: 't0', ab: 'STR', fail: [hurt('tgt', '4d8 + INT', 'arcane'), { op: 'cond', to: 'tgt', c: 'immobilized' }], pass: [hurt('tgt', '1d8 + INT', 'arcane')] }],
  },
  // Who has activated already is left alone, Boss or not.
  [`${P}mass-domination`]: {
    target: [{ t: 'unit', who: 'any', range: 12, n: 2, upTo: true }],
    do: [{
      op: 'check', who: 't0', if: '!tgt.acted', ab: 'SPI',
      fail: [{
        op: 'if', if: 'tgt.boss',
        then: boss('tgt', 'Mass Domination'),
        else: [{ op: 'grant', to: 'tgt', rule: HELD, until: 'nextActEnd', if: '!tgt.acting' }],
      }],
    }],
  },
  [`${P}psychic-tempest`]: { target: square(6, 18), do: [hurt('area', '4d8 + INT'), give('area', { name: 'Psychic Tempest', mods: [{ q: 'dmgDis', if: 'atk.attack' }] })] },
  [`${P}astral-displacement`]: {
    target: one(18),
    do: [{
      op: 'check', who: 't0', ab: 'SPI',
      fail: [{ op: 'if', if: 'tgt.boss', then: boss('tgt', 'Astral Displacement'), else: [{ op: 'remove', who: 'tgt', how: 'banished', until: 'roundEnd' }] }],
    }],
  },
  // An Aura that goes with the caster (R-210).
  [`${P}mind-fortress`]: { do: [give('self', { name: 'Mind Fortress', aura: [{ r: 6, who: 'ally', area: true, mods: [{ q: 'av', v: 2 }, { q: 'check', v: 2, if: "ab == 'SPI'" }] }] })] },
  // A Monster has no AP to lose and suffers the substitute of 9.1, so there is always 1 to take.
  [`${P}neural-collapse`]: { target: one(18), do: [{ op: 'check', who: 't0', ab: 'INT', fail: [{ op: 'ap', to: 'tgt', n: '0 - max(tgt.ap, 1)' }] }] },
  // Each enemy by itself: the caster picks the square, never beside an enemy of the caster (R-208).
  [`${P}reality-shear`]: {
    target: square(4, 18),
    do: [hurt('area', '2d6 + INT', 'arcane'), { op: 'each', of: 'area', do: [{ op: 'teleport', who: 'it', d: 3, los: true, clear: true }] }],
  },
  [`${P}absolute-stillness`]: {
    target: one(18),
    do: [{
      op: 'if', if: 'tgt.boss',
      then: boss('t0', 'Absolute Stillness'),
      else: [{ op: 'check', who: 't0', ab: 'SPI', fail: [give('tgt', { name: 'Absolute Stillness', mods: [{ q: 'noMove' }, { q: 'noShift' }, { q: 'noAttack' }, { q: 'noReact' }] })] }],
    }],
  },
  [`${P}fated-dodge`]: { react: { on: 'declare', if: 'trig.attack && in(trig.tg, self)' }, do: [{ op: 'spare', who: 'self' }] },
  // Only for a chosen target (R-191). What comes back is no damage roll, and a Critical Cast adds the 1d4 of 5323.
  [`${P}psychic-reversal`]: {
    crit: 'damage',
    react: {
      on: 'declare', if: 'trig.damaging && trig.at(tgt) && dist(self, tgt) <= 12 && (same(self, tgt) || los(self, tgt))',
      protects: 'choose', who: 'any',
      effect: { k: 'reduce', roll: '3d6 + INT' },
      do: [{ op: 'damage', fixed: true, to: 'by', roll: 'min(amount, 12)', type: 'psychic', if: 'amount > 0' }],
    },
    do: [],
  },
  [`${P}mind-rend-volley`]: { target: [{ t: 'unit', who: 'any', range: 24, n: 3, upTo: true }], do: [hurt('t0', '4d6 + INT')] },
  [`${P}gravity-singularity`]: {
    target: square(6, 18, 'any'),
    do: [
      { op: 'pull', to: 'area', d: 3, from: 'origin', collide: [hurt('tgt', '1d6', 'arcane')] },
      hurt('area', '3d6 + INT', 'arcane'),
    ],
  },
  [`${P}synaptic-flood`]: {
    target: square(6, 18),
    do: [{ op: 'check', who: 'area', ab: 'SPI', fail: [give('tgt', { name: 'Synaptic Flood', mods: [{ q: 'noReact' }, { q: 'noGain', v: 'ap' }] })] }],
  },
  [`${P}command-the-moment`]: {
    target: [{ t: 'unit', who: 'ally', range: 12, if: `(tgt.hero || tgt.hireling || tgt.summon) && !tgt.acting && !has(tgt, '${COMMANDED}')` }],
    do: [{ op: 'grant', to: 't0', until: 'roundEnd', rule: COMMANDED }, { op: 'extraAct', who: 't0' }],
  },
  [`${P}astral-sever`]: { target: one(18), do: [hurt('t0', '4d8 + INT'), { op: 'dispel', of: 'power scroll item marks', to: 't0' }] },
  [`${P}perfect-focus`]: {
    do: [give('self', { name: 'Perfect Focus', mods: [{ q: 'check', v: 2 }, { q: 'av', v: 2 }] }), { op: 'ap', to: 'self', n: 1, until: 'roundEnd' }],
  },
  [`${P}thoughtstorm-lance`]: { target: [{ t: 'area', shape: { line: ['range', 1] }, range: 24, hits: 'enemy' }], do: [hurt('area', '4d8 + INT')] },
  [`${P}mindbreak-mark`]: {
    target: one(18),
    do: [give('t0', {
      name: 'Mindbreak Mark',
      on: [{ at: 'damaged', if: 'amount > 0', once: 'adventure', do: [{ op: 'ap', to: 'self', n: -2 }, give('self', { name: 'Mindbreak Mark (no Reactions)', mods: [{ q: 'noReact' }] })] }],
    })],
  },
  [`${P}total-recall`]: {
    target: one(12, 'ally'),
    do: [{ op: 'heal', to: 't0', roll: '2d8 + INT' }, give('t0', { name: 'Total Recall', mods: [{ q: 'checkAdv', once: 'next' }, { q: 'castAdv', once: 'next' }] })],
  },
};
const powers = Object.fromEntries(Object.entries(specs).map(([id, p]) => [id, { id, ...p }]));
const rules: Record<string, RuleSpec> = {
  [COMMANDED]: { name: 'Command the Moment' },
  [HELD]: { name: 'Mass Domination', mods: [{ q: 'steer', v: 'path targets' }], on: [{ at: 'roundEnd', do: [{ op: 'revoke', to: 'self', rule: HELD }] }] },
};

export default { batch: 'psychic-3', source: '7431-7549', rules, powers } satisfies EffectFile;

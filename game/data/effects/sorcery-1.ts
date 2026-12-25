// Sorcery Powers, Tier 0 and Tier 1 (6339-6477). A Sorcery takes effect whatever its Casting Check shows: only the Blood Price
// follows from the roll, and the engine charges it (8.4).
import type { EffectFile, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const P = 'pow.sorcery.';
type Printed = Omit<PowerSpec, 'id'>;
const one = (range: number, who: 'any' | 'enemy' = 'any', cond?: string): TargetSpec[] => [{ t: 'unit', who, range, ...(cond ? { if: cond } : {}) }];
const bolt = (range: number, roll: string, type: string, ...then: Op[]): Printed => ({ target: one(range), do: [{ op: 'damage', to: 't0', roll, type: type as never }, ...then] });
/** Everything in a rectangle that is an enemy. */
const rect = (range: number, w: number, h: number, roll: string, type: 'slashing' | 'piercing'): Printed => ({
  target: [{ t: 'area', shape: { rect: [w, h] }, range, hits: 'enemy' }],
  do: [{ op: 'damage', to: 'area', roll, type }],
});
/** A condition of the Power's own that lasts until the end of the round. */
const hold = (to: 't0' | 'self' | 'tgt', name: string, mods: RuleSpec['mods']): Op => ({ op: 'grant', to, until: 'roundEnd', rule: { name, mods } });

const specs: Record<string, Printed> = {
  [`${P}ember-pulse`]: bolt(8, '1d4', 'fire'),
  // A teleport never draws a Reflex Attack (1353).
  [`${P}blood-flicker`]: { do: [{ op: 'teleport', who: 'self', d: 2, los: true }] },
  [`${P}hex-glare`]: { target: one(8, 'enemy'), do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'blinded' }] }] },
  [`${P}chaos-bolt`]: {
    opts: ['fire', 'ice', 'lightning', 'arcane'].map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) })),
    ...bolt(20, '1d12 + SPI', "pick('fire') ? 'fire' : pick('ice') ? 'ice' : pick('lightning') ? 'lightning' : 'arcane'"),
  },
  [`${P}hexflare`]: bolt(18, '1d8 + SPI', 'fire', { op: 'ap', to: 't0', n: -1, if: 'tgt.hp < tgt.maxHp' }),
  [`${P}crackling-jolt`]: bolt(18, '1d6 + SPI', 'lightning', { op: 'push', to: 't0', d: 1 }),
  [`${P}razorwind`]: rect(18, 4, 2, '1d6 + SPI', 'slashing'),
  [`${P}bloodspark`]: { ...bolt(18, '1d10 + SPI', 'lightning'), blood: { add: 1 } },
  // The enemies are named with the destination, so that they can react. Both distances are grid distance (R-218).
  [`${P}scorch-step`]: {
    target: [
      { t: 'square', range: 6 },
      { t: 'unit', who: 'enemy', n: 2, upTo: true, range: 'global', los: false, if: 'dist(self, tgt) <= 1 || dist(tgt, at(t0)) <= 1' },
    ],
    do: [{ op: 'teleport', who: 'self', d: 6, to: 't0' }, { op: 'damage', to: 't1', roll: '1d4 + SPI', type: 'fire' }],
  },
  [`${P}shardburst`]: rect(12, 2, 2, '1d4 + SPI', 'piercing'),
  [`${P}warp-nudge`]: { target: one(12), do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'teleport', who: 'tgt', d: 3, los: true, clear: true }] }] },
  [`${P}feral-surge`]: { do: [hold('self', 'Feral Surge', [{ q: 'dmg', v: '1d6', once: 'next', if: 'atk.weapon || atk.power' }])] },
  [`${P}dark-mantle`]: { do: [hold('self', 'Dark Mantle', [{ q: 'defDis', if: 'atk.attack && atk.ranged' }])] },
  [`${P}unstable-shield`]: {
    react: { on: 'declare', if: 'trig.attack && in(trig.tg, self)' },
    do: [
      { op: 'grant', to: 'self', until: 'source', rule: { name: 'Unstable Shield', mods: [{ q: 'av', v: 2 }] } },
      { op: 'later', if: 'trig.tm', do: [{ op: 'damage', to: 'by', roll: '1d4 + SPI', type: 'arcane' }] },
    ],
  },
  // Committed at the declaration, paid and cast only if it damaged the caster (R-205).
  [`${P}spiteful-reprisal`]: {
    react: { on: ['declare', 'cast', 'use'], if: '(trig.attack || trig.harmful) && in(trig.aff, self) && dist(self, by) <= 12 && los(self, by)', commit: 'damaged', after: true },
    do: [{ op: 'damage', to: 'by', roll: '1d8 + SPI', type: 'psychic' }],
  },
  [`${P}ember-net`]: { target: one(12), do: [{ op: 'cond', to: 't0', c: 'immobilized', until: 'roundEnd' }] },
  [`${P}frigid-grasp`]: bolt(12, '1d6 + SPI', 'ice', { op: 'check', who: 'hit', ab: 'STR', fail: [hold('tgt', 'Frigid Grasp', [{ q: 'noReact' }])] }),
  // "Ignore Cover": a Power has no modifiers of its own, so the range and the LOS stand in the condition of a target whose
  // range is Global, which the engine gives no Cover.
  [`${P}vacuum-pop`]: {
    target: [{ t: 'unit', who: 'any', range: 'global', if: 'dist(self, tgt) <= 18 && los(self, tgt)' }],
    // The roll for damage takes its Cover from the modifier, and the Casting Check and the target from the range above.
    do: [{ op: 'grant', to: 'self', until: 'source', rule: { name: 'Vacuum Pop', mods: [{ q: 'ignoreCover' }] } }, { op: 'damage', to: 't0', roll: '1d4 + SPI', type: 'arcane' }],
  },
  [`${P}arcane-hunger`]: { target: one(12, 'any', 'tgt.nrg > 0'), do: [{ op: 'nrg', to: 't0', n: -1 }, { op: 'thp', to: 'self', n: 5 }] },
  [`${P}wild-cast`]: {
    limit: 'round',
    blood: { always: true },
    do: [{
      op: 'grant', to: 'self', until: 'roundEnd',
      rule: {
        name: 'Wild Cast',
        mods: [{ q: 'costNrg', v: -1, min: 0, once: 'next', if: "e('kind') == 'power' && e('trad') == 'sorcery'" }],
        // The next Sorcery is the one, also when it had no NRG to take off.
        on: [{ at: 'castDone', if: "e('trad') == 'sorcery' && e('kind') != 'pow.sorcery.wild-cast'", do: [{ op: 'revoke', to: 'self', rule: 'Wild Cast' }] }],
      },
    }],
  },
  [`${P}sunder-will`]: { target: one(18), do: [{ op: 'check', who: 't0', ab: 'INT', fail: [hold('tgt', 'Sunder Will', [{ q: 'dmgDis', if: 'atk.attack' }])] }] },
  [`${P}inferno-flicker`]: bolt(18, '1d4 + SPI', 'fire', { op: 'each', of: 'hit', do: [{ op: 'shift', who: 'self', d: 2, clear: true }] }),
  [`${P}summon-cinder-imp`]: { target: [{ t: 'square', range: 6 }], do: [{ op: 'summon', key: 'mon.summon.cinder-imp', at: 't0', range: 6 }] },
};

const powers = Object.fromEntries(Object.entries(specs).map(([id, p]) => [id, { id, ...p }]));

export default { batch: 'sorcery-1', source: '6339-6477', powers } satisfies EffectFile;

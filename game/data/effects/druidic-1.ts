// Druidic Powers, Tier 0 and Tier 1 (6739-6904). The summoned creatures' own riders are the mon.summon.* entries.
import type { EffectFile, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const P = 'pow.druidic.';
type Printed = Omit<PowerSpec, 'id'>;
const one = (range: number, who: 'any' | 'ally' | 'allyOrSelf' = 'any'): TargetSpec[] => [{ t: 'unit', who, range }];
const hit = (roll: string, type: 'piercing', to = 't0'): Op => ({ op: 'damage', to, roll, type });
const square = (range: number, n: number): TargetSpec[] => [{ t: 'area', shape: { rect: [n, n] }, range }];
/** A rule on somebody until the end of the round, or until what is given. */
const give = (to: 't0' | 'self' | 'tgt', rule: RuleSpec, x: Partial<Extract<Op, { op: 'grant' }>> = {}): Op => ({ op: 'grant', to, until: 'roundEnd', rule, ...x });
const summon = (key: string): Printed => ({ target: [{ t: 'square', range: 6 }], do: [{ op: 'summon', key, at: 't0', range: 6 }] });
/** "Must pass a STR Check, or be Pulled 1" directly toward you." */
const tug: Op = { op: 'check', who: 't0', ab: 'STR', fail: [{ op: 'pull', to: 'tgt', d: 1 }] };
const bind: Op = { op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' };

const specs: Record<string, Printed> = {
  [`${P}thorn-shot`]: { target: one(12), do: [hit('1d8 + SPI', 'piercing'), tug] },
  [`${P}trail-sign`]: { target: [{ t: 'point', range: 8 }], do: [{ op: 'zone', at: 't0', shape: { aura: 3 }, terrain: { tags: ['difficult'] }, until: 'roundEnd', name: 'Trail Sign' }] },
  [`${P}falcon-eye`]: {
    do: [give('self', { name: 'Falcon Eye', mods: [{ q: 'ignoreCover', if: 'atk.attack && atk.ranged' }], on: [{ at: 'attackDone', if: 'atk.ranged', do: [{ op: 'revoke', to: 'self', rule: 'Falcon Eye' }] }] })],
  },
  [`${P}vine-lash`]: { target: one(4), do: [hit('1d8 + 1', 'piercing'), tug] },
  [`${P}verdant-touch`]: { target: one(1, 'allyOrSelf'), do: [{ op: 'uncond', to: 't0', c: ['bleeding', 'burning', 'poisoned'], n: 1 }, { op: 'thp', to: 't0', n: 2 }] },
  [`${P}pebble-ward`]: { target: one(6, 'allyOrSelf'), do: [give('t0', { name: 'Pebble Ward', mods: [{ q: 'av', v: 3, once: 'next' }] })] },
  [`${P}thorn-dart`]: { target: one(18), do: [hit('1d10 + SPI', 'piercing')] },
  [`${P}thorn-lash`]: { target: one(12), do: [hit('1d8 + SPI', 'piercing'), { op: 'pull', to: 't0', d: 2 }] },
  [`${P}entangling-roots`]: { target: [{ t: 'area', shape: { rect: [4, 4] }, range: 18, hits: 'enemy' }], do: [{ op: 'check', who: 'area', ab: 'STR', fail: [bind] }] },
  [`${P}ironbark`]: { target: one(12, 'allyOrSelf'), do: [give('t0', { name: 'Ironbark', mods: [{ q: 'av', v: 1 }] })] },
  [`${P}regrowth`]: { target: one(12, 'ally'), do: [{ op: 'heal', to: 't0', roll: '1d10 + SPI' }] },
  [`${P}fog-bank`]: { target: square(18, 4), do: [{ op: 'zone', at: 'area', veil: 'through', until: 'roundEnd', name: 'Fog Bank' }] },
  [`${P}mud-patch`]: { target: square(18, 5), do: [{ op: 'zone', at: 'area', terrain: { tags: ['difficult', 'slippery'] }, until: 'roundEnd', name: 'Mud Patch' }] },
  // A Weather Shift holds the persistent Weather back by itself (5315).
  [`${P}weather-shift-blue-skies`]: { do: [{ op: 'weather', until: 'roundEnd', rule: { name: 'Blue Skies', mods: [{ q: 'range', v: 2, if: 'atk.ranged && atk.weapon' }] } }] },
  [`${P}summon-sprite`]: summon('mon.summon.sprite'),
  [`${P}predators-focus`]: { target: one(12, 'ally'), do: [give('t0', { name: "Predator's Focus", mods: [{ q: 'dmg', v: '1d6', once: 'next', if: 'atk.weapon' }] }, { until: 'nextActEnd' })] },
  [`${P}rivers-veil`]: {
    target: one(12, 'allyOrSelf'),
    do: [give('t0', {
      name: "River's Veil",
      mods: [{ q: 'defDis', if: 'atk.attack && atk.ranged' }],
      // The next ranged attack is that one, whether it lands or not.
      on: [{ at: 'attackDone', who: 'any', if: 'atk.ranged && atk.at(self)', do: [{ op: 'revoke', to: 'self', rule: "River's Veil" }] }],
    })],
  },
  [`${P}gust`]: { target: one(18), do: [{ op: 'push', to: 't0', d: 4, collide: [{ op: 'damage', to: 'tgt', roll: '1d4 + SPI', type: 'blunt' }] }] },
  [`${P}earthen-spike`]: { target: one(18), do: [hit('1d8 + SPI', 'piercing'), { op: 'cond', to: 't0', c: 'prone' }] },
  [`${P}tanglefoot`]: { target: one(12), do: [{ op: 'check', who: 't0', ab: 'STR', fail: [bind] }] },
  // The Shift comes after the attack has resolved, so that the AV counts (6870, the owner's section 9).
  [`${P}primal-reflex`]: {
    // AV against the attack modifies how it resolves, so it is the one protective Reaction of its caster (1449).
    react: { on: 'declare', protects: 'self', if: 'trig.attack && in(trig.tg, self)' },
    do: [give('self', { name: 'Primal Reflex', mods: [{ q: 'av', v: 2 }] }, { until: 'source' }), { op: 'later', do: [{ op: 'shift', who: 'self', d: 2 }] }],
  },
  // A step of a Move or a Shift that ends within range, or forced movement that does; never a teleport (RC532 1505).
  [`${P}natures-grasp`]: {
    react: { on: 'step', if: 'enemy(self, by) && dist(self, by) <= 12 && los(self, by)' },
    do: [{ op: 'damage', to: 'by', roll: '1d4 + SPI', type: 'piercing' }, { op: 'halt', who: 'by', if: '!by.boss' }],
  },
  [`${P}seedbomb`]: { target: [{ t: 'area', shape: { rect: [2, 2] }, range: 18, hits: 'enemy' }], do: [{ op: 'damage', to: 'area', roll: '1d8 + SPI', type: 'poison' }] },
  [`${P}summon-burrow-badger`]: summon('mon.summon.burrow-badger'),
  [`${P}bramble-ward`]: {
    target: one(12, 'ally'),
    do: [give('t0', {
      name: 'Bramble Ward',
      on: [{ at: 'damaged', once: 'next', if: 'atk.attack && atk.melee && enemy(self, by)', do: [{ op: 'damage', to: 'by', roll: "1d6 + v('spi')", type: 'piercing' }] }],
    }, { v: { spi: 'SPI' } })],
  },
  [`${P}wild-step`]: {
    do: [give('self', { name: 'Wild Step', mods: [{ q: 'ignoreTerrain' }] }, { until: 'source' }), { op: 'move', who: 'self', d: 6, noReflex: true }],
  },
};
const powers = Object.fromEntries(Object.entries(specs).map(([id, p]) => [id, { id, ...p }]));

export default { batch: 'druidic-1', source: '6814-6979', powers } satisfies EffectFile;

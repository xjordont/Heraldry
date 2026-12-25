// Sorcery Powers, Tier 2 (6485-6603). A Sorcery takes effect whatever its Casting Check shows: only the Blood Price follows from
// the roll, and the engine charges it (8.4).
import type { EffectFile, Op, PowerSpec, TargetSpec } from '../../src/engine/types.ts';

const P = 'pow.sorcery.';
type Printed = Omit<PowerSpec, 'id'>;
const one = (range: number): TargetSpec[] => [{ t: 'unit', who: 'any', range }];
/** Everything in a square that is an enemy, for one roll. */
const blast = (range: number, roll: string, type: 'fire' | 'piercing' | 'lightning'): Printed => ({
  target: [{ t: 'area', shape: { rect: [4, 4] }, range, hits: 'enemy' }],
  do: [{ op: 'damage', to: 'area', roll, type }],
});
/** Deal the rolled type of Element Roulette. */
const spin = (type: 'fire' | 'ice' | 'lightning' | 'arcane'): Op => ({ op: 'damage', to: 't0', roll: '3d6 + SPI', type });

const specs: Record<string, Printed> = {
  [`${P}volatile-fireball`]: blast(24, '3d4 + SPI', 'fire'),
  [`${P}chain-shock`]: {
    target: [{ t: 'unit', who: 'any', range: 20 }, { t: 'unit', who: 'any', range: 20, n: 2, upTo: true, chain: 6, distinct: true }],
    do: [{ op: 'damage', to: 't0', roll: '2d6 + SPI', type: 'lightning' }, { op: 'damage', to: 't1', roll: '2d4 + SPI', type: 'lightning' }],
  },
  [`${P}soul-burn`]: { target: one(18), do: [{ op: 'damage', to: 't0', roll: '2d8 + SPI', type: 'psychic' }, { op: 'ap', to: 'self', n: -1 }] },
  [`${P}shatterwave`]: {
    target: [{ t: 'area', shape: { rect: [4, 4] }, range: 18, hits: 'enemy' }],
    do: [{ op: 'damage', to: 'area', roll: '2d8 + SPI', type: 'lightning' }, { op: 'push', to: 'area', d: 2, from: 'point' }],
  },
  // "The first time they spend AP this round, while Immobilized". It is never set off by a Monster (R-11).
  [`${P}frost-coffin`]: {
    target: one(12),
    do: [{ op: 'check', who: 't0', ab: 'STR', fail: [
      { op: 'cond', to: 'tgt', c: 'immobilized' },
      { op: 'grant', to: 'tgt', until: 'roundEnd', rule: {
        name: 'Frost Coffin',
        on: [{ at: 'apSpent', once: 'round', if: 'self.immobilized && !self.monster', do: [{ op: 'damage', to: 'self', roll: '1d6 + own.SPI', type: 'ice' }] }],
      } },
    ] }],
  },
  // Both the destination and the combatant are chosen within the Range. "Within 1"" is grid distance (R-218).
  [`${P}rift-jab`]: {
    target: [{ t: 'unit', who: 'any', range: 12 }, { t: 'square', range: 12, if: 'dist($sq, at(t0)) <= 1' }],
    do: [{ op: 'teleport', who: 'self', d: 12, to: 't1' }, { op: 'damage', to: 't0', roll: '2d6 + SPI', type: 'arcane' }],
  },
  // The 2 HP is the Blood Price itself, whatever the Casting Check shows (R-204).
  [`${P}vital-surge`]: {
    limit: 'round',
    blood: { always: true },
    emp: [{ nrg: 1, label: 'Blood Price 1 less', set: { blood: -1 } }],
    do: [{ op: 'ap', to: 'self', n: 2 }],
  },
  [`${P}overcharge`]: { do: [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'Overcharge', mods: [{ q: 'dmg', v: 1, if: "atk.trad == 'sorcery'" }] } }] },
  [`${P}stormskin`]: {
    target: [{ t: 'unit', who: 'allyOrSelf', range: 12 }],
    do: [{ op: 'grant', to: 't0', until: 'roundEnd', rule: { name: 'Stormskin', mods: [{ q: 'av', v: 2 }, { q: 'noForced', if: "e('kind') == 'push' || e('kind') == 'pull'" }] } }],
  },
  [`${P}black-flame`]: {
    target: one(18),
    do: [
      { op: 'damage', to: 't0', roll: '3d6 + SPI', type: 'fire' },
      { op: 'grant', to: 't0', if: 'tgt.monster', until: 'nextActEnd', rule: { name: 'Black Flame', mods: [{ q: 'noAiSteps' }] } },
    ],
  },
  // "Source is declared that would deal damage to you": the retaliation waits for the end of that source.
  [`${P}spite-barrier`]: {
    react: { on: ['declare', 'cast', 'use'], protects: 'self', if: 'trig.damaging && in(trig.aff, self)', effect: { k: 'reduce', roll: '2d6 + SPI' } },
    do: [{ op: 'later', if: 'by >= 0 && dist(self, by) <= 6', do: [{ op: 'damage', to: 'by', roll: '1d6 + SPI', type: 'arcane' }] }],
  },
  [`${P}null-blink`]: {
    react: { on: 'declare', protects: 'self', if: 'trig.attack && in(trig.tg, self)' },
    do: [
      { op: 'teleport', who: 'self', d: 6, los: true, may: true },
      { op: 'damage', to: 'nearest(enemies(self, 6))', roll: '1d6 + SPI', type: 'arcane' },
    ],
  },
  // A Monster fails without rolling, loses its AI Steps, and loses no AP (2.3).
  [`${P}chaos-field`]: {
    target: [{ t: 'area', shape: { rect: [4, 4] }, range: 18, hits: 'enemy' }],
    do: [{ op: 'check', who: 'area', ab: 'INT', fail: [
      { op: 'grant', to: 'tgt', if: 'tgt.monster', until: 'nextActEnd', rule: { name: 'Chaos Field', mods: [{ q: 'noAiSteps' }] } },
      { op: 'ap', to: 'tgt', n: -1, if: '!tgt.monster' },
    ] }],
  },
  [`${P}heat-mirage`]: {
    target: [{ t: 'area', shape: { rect: [4, 4] }, range: 18, hits: 'enemy' }],
    do: [{
      op: 'zone', at: 'area', veil: 'through', until: 'roundEnd', name: 'Heat Mirage',
      rule: { on: [{ at: 'actStart', who: 'enemy', once: 'round', do: [{ op: 'damage', to: 'self', roll: '1d6 + own.SPI', type: 'fire' }] }] },
    }],
  },
  // "Any combatant" adjacent to the target, the caster too.
  [`${P}gravity-lash`]: {
    target: one(18),
    do: [
      { op: 'pull', to: 't0', d: 4, from: 'self' },
      { op: 'each', of: 't0', do: [{ op: 'set', key: 'struck', v: 'it.id' }] },
      { op: 'pickUnits', from: { t: 'unit', who: 'any', range: 'global', los: false, unseen: true, if: "adj(n('struck'), tgt) && !same(n('struck'), tgt)" }, as: 'mate', title: 'Gravity Lash: who else is struck?' },
      { op: 'damage', to: 't0 + $mate', roll: '1d6 + SPI', type: 'arcane', if: "n('mate') > 0" },
    ],
  },
  [`${P}wicked-haste`]: {
    target: [{ t: 'unit', who: 'ally', range: 12 }],
    do: [
      { op: 'grant', to: 't0', until: 'roundEnd', rule: { name: 'Wicked Haste', mods: [{ q: 'speed', v: 4 }] } },
      { op: 'ap', to: 't0', n: 1, until: 'roundEnd' },
    ],
  },
  [`${P}shardstorm`]: blast(18, '2d6 + SPI', 'piercing'),
  // The Slide goes toward their nearest enemy and stops short of being adjacent. The engine has no Slide toward a place, so it is a
  // Pull toward that enemy: see the ledger.
  [`${P}mindhook`]: {
    target: one(12),
    do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [
      { op: 'set', key: 'shaken', v: 'tgt.id' },
      { op: 'pickUnits', from: { t: 'unit', who: 'any', range: 'global', los: false, if: "enemy(n('shaken'), tgt) && nearest(n('shaken'), tgt)" }, as: 'foe', title: 'Mindhook: toward whom?' },
      { op: 'pull', to: 't0', d: "min(3, fn('mindhookRoom', tgt, $foe))", from: '$foe', if: "n('foe') > 0 && !adj(tgt, $foe)" },
    ] }],
  },
  [`${P}summon-rift-hound`]: { target: [{ t: 'square', range: 6 }], do: [{ op: 'summon', key: 'mon.summon.rift-hound', at: 't0', range: 6 }] },
  [`${P}element-roulette`]: {
    target: one(20),
    do: [{ op: 'table', die: 4, rows: [[1, 1, [spin('fire')]], [2, 2, [spin('ice')]], [3, 3, [spin('lightning')]], [4, 4, [spin('arcane')]]] }],
  },
};

const powers = Object.fromEntries(Object.entries(specs).map(([id, p]) => [id, { id, ...p }]));

export default { batch: 'sorcery-2', source: '6485-6603', powers } satisfies EffectFile;

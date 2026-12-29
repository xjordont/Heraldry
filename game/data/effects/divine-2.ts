// Divine Prayers, Tier 2 (8.3). Costs, range, and Tier come from the data. An ally is never the caster (461).
import type { EffectFile, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const one = (range: number, who: 'any' | 'enemy' | 'ally' | 'allyOrSelf' = 'any', more: Partial<TargetSpec> = {}): TargetSpec => ({ t: 'unit', who, range, ...more });
/** An effect that lasts until the end of the round (5313). */
const give = (to: string, name: string, rule: Omit<RuleSpec, 'name'>, v?: Record<string, string>): Op => ({ op: 'grant', to, rule: { name, ...rule }, until: 'roundEnd', ...(v ? { v } : {}) });
const holy = (roll: string, to = 't0'): Op => ({ op: 'damage', to, roll, type: 'holy' });
const ids = (l: Record<string, Omit<PowerSpec, 'id'>>): Record<string, PowerSpec> => Object.fromEntries(Object.entries(l).map(([id, x]) => [id, { id, ...x }]));

export default {
  batch: 'divine-2',
  source: '6154-6276',
  powers: ids({
    'pow.divine.radiant-burst': { target: [{ t: 'area', shape: { rect: [4, 4] }, range: 18, hits: 'enemy' }], do: [holy('2d4 + SPI', 'area')] },
    'pow.divine.searing-lance': { target: [one(24)], do: [holy('3d6 + SPI')] },
    'pow.divine.spirit-shackles': { target: [one(12)], do: [{ op: 'check', who: 't0', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] }] },
    'pow.divine.beacon-of-resolve': { target: [one(12, 'ally', { n: 3, upTo: true })], do: [{ op: 'thp', to: 't0', n: 12 }] },
    'pow.divine.mass-healing-word': { target: [one(12, 'ally', { n: 3, upTo: true })], do: [{ op: 'heal', to: 't0', roll: '1d4 + SPI' }] },
    // As Smite: a Total Miss uses it up (R-201).
    'pow.divine.divine-smite': {
      target: [{ t: 'self' }],
      do: [give('self', 'Divine Smite', { mods: [{ q: 'dmg', v: "2d6 + v('s')", type: 'holy', once: 'next', inst: true, if: 'atk.melee' }] }, { s: 'SPI' })],
    },
    // A natural attack of a Monster or Summon is a weapon attack (1766), and that of a Hero in a form is not (3221).
    // AV reduces only blunt, piercing, and slashing damage (1615), so the bonus needs no word about types: a Power may deal them beside another primary type.
    // 'of' takes in what the zone of a Power, or its lasting effect, deals later. Scrolls are named apart from Powers wherever both are meant (4268).
    'pow.divine.circle-of-protection': {
      target: [{ t: 'area', shape: { rect: [4, 4] }, range: 12 }], harmful: false,
      do: [{
        op: 'zone', at: 'area', name: 'Circle of Protection', until: 'roundEnd',
        rule: { mods: [{ q: 'av', v: 2, if: "ally(own, self) && (atk.ranged && (atk.weapon || atk.attack && !by.hero) || atk.of('power') && !atk.scroll)" }] },
      }],
    },
    'pow.divine.blinding-radiance': {
      target: [{ t: 'area', shape: { rect: [2, 2] }, range: 18, hits: 'enemy' }],
      do: [holy('1d6 + SPI', 'area'), { op: 'check', who: 'area', ab: 'SPI', fail: [give('tgt', 'Blinding Radiance', { mods: [{ q: 'dmgDis', if: 'atk.attack' }] })] }],
    },
    'pow.divine.rebuke-the-profane': {
      react: { on: ['cast', 'use'], if: 'enemy(self, by) && dist(self, by) <= 18 && sees(self, by)', protects: 'none', after: true },
      do: [holy('2d6 + SPI', 'by')],
    },
    // Offered before the damage dice, and only for a chosen target (R-191).
    'pow.divine.aegis-intercession': {
      react: { on: ['declare', 'resolve'], protects: 'choose', who: 'ally', if: 'atk.damaging && atk.at(tgt) && dist(self, tgt) <= 6 && los(self, tgt)', effect: { k: 'reduce', roll: '2d6 + SPI' } },
      do: [],
    },
    'pow.divine.holy-stride': { target: [one(12, 'allyOrSelf')], harmful: false, do: [{ op: 'teleport', who: 't0', d: 8, los: true }] },
    'pow.divine.purging-flame': { target: [one(18)], do: [{ op: 'thp', to: 't0', n: 0, set: true }, { op: 'damage', to: 't0', roll: '2d6 + SPI', type: 'fire' }] },
    // 'later' makes it the Power's own roll, which can Critically Hit (5332). The die of a Critical Cast is kept on the rule until then.
    'pow.divine.oath-of-vengeance': {
      target: [one(18, 'enemy')], crit: 'damage',
      do: [give('t0', 'Oath of Vengeance', {
        on: [{
          at: 'damaged', once: 'adventure',
          do: [give('self', 'Oath of Vengeance Slow', { mods: [{ q: 'speed', v: -2 }] }), { op: 'later', do: [{ op: 'damage', to: 'self', roll: "(1 + v('x'))d8 + v('s')", type: 'holy' }] }],
        }],
      }, { s: 'SPI', x: "n('critDie')" })],
    },
    'pow.divine.banish-weakness': { target: [one(12, 'enemy')], do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'ap', to: 'tgt', n: -2 }] }] },
    'pow.divine.consecrate-weapon': {
      target: [one(6, 'ally', { if: 'tgt.weapons > 0' })], harmful: false,
      do: [{ op: 'grant', to: 't0', weapon: 'choose', until: 'roundEnd', rule: { name: 'Consecrate Weapon', mods: [{ q: 'bonusDice', v: '1d6', type: 'holy' }] } }],
    },
    // "Passes through": it goes off on entering, a Push too. Nobody is under a wall when it is laid (R-10).
    'pow.divine.luminous-wall': {
      target: [{ t: 'area', shape: { wall: 6 }, range: 18 }], crit: 'damage',
      do: [{
        op: 'zone', at: 'area', name: 'Luminous Wall', veil: 'sheet', until: 'roundEnd', v: { die: "n('critDie')" },
        // The die of a Critical Cast joins the first of these damage rolls, and no other (5324).
        rule: { on: [{ at: 'enters', who: 'enemy', once: 'adventure', do: [{ op: 'custom', fn: 'divine2.zoneDie' }, { op: 'damage', to: 'self', roll: "(1 + n('die'))d6 + own.SPI", type: 'holy' }] }] },
      }],
    },
    'pow.divine.guardian-angel': {
      target: [one(12, 'ally')],
      do: [give('t0', 'Guardian Angel', { on: [{ at: 'zeroBefore', once: 'adventure', do: [{ op: 'survive', to: 'self', hp: 1, then: [{ op: 'thp', to: 'self', n: 12 }] }] }] })],
    },
    'pow.divine.prayer-of-stillness': {
      target: [{ t: 'area', shape: { rect: [4, 4] }, range: 12 }],
      do: [{
        op: 'zone', at: 'area', name: 'Prayer of Stillness', until: 'roundEnd',
        rule: { mods: [{ q: 'noReact', if: 'enemy(own, self)' }, { q: 'noGain', v: 'ap', if: 'enemy(own, self)' }] },
      }],
    },
    'pow.divine.sunbrand': { target: [one(24, 'any', { unseen: true })], do: [holy('3d6 + SPI')] },
    'pow.divine.benediction': {
      target: [one(12, 'ally', { n: 2, upTo: true })],
      do: [
        give('t0', 'Benediction', { mods: [{ q: 'dmg', v: 2, once: 'next', if: 'atk.weapon || atk.power || atk.attack && !self.hero' }] }),
        { op: 'thp', to: 't0', n: 5 },
      ],
    },
  }),
} satisfies EffectFile;

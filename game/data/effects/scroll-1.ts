// Arcane Scrolls of Tier 1 and 2 (7.15). Cost, the Casting Check, its Disadvantage, and one scroll a round are the engine's. An effect without a duration ends with the round (4475).
import type { DmgType, EffectFile, Mod, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const one = (range: number, who: 'any' | 'allyOrSelf' = 'any'): TargetSpec => ({ t: 'unit', who, range });
const rule = (name: string, mods: Mod[]): RuleSpec => ({ name, mods });
const give = (to: string, name: string, mods: Mod[], until: 'roundEnd' | 'curActEnd' = 'roundEnd'): Op => ({ op: 'grant', to, rule: rule(name, mods), until });
const SELF: TargetSpec[] = [{ t: 'self' }];
const selfOnly = (name: string, mods: Mod[]): Omit<PowerSpec, 'id'> => ({ target: SELF, do: [give('self', name, mods)] });
const bolt = (range: number, roll: string, type: DmgType): Omit<PowerSpec, 'id'> => ({ target: [one(range)], do: [{ op: 'damage', to: 't0', roll, type }] });
/** A placed area without a Range has its centre within 6" and LOS of the user, and a line or cone starts at them (4474). Everybody in it is affected. */
const square = (n: number, range = 6): TargetSpec[] => [{ t: 'area', shape: { rect: [n, n] }, range, hits: 'any' }];
const LINE: TargetSpec[] = [{ t: 'area', shape: { line: [12, 1] }, hits: 'any' }];
const reaction = (x: PowerSpec['react'], does: Op[] = []): Omit<PowerSpec, 'id'> => ({ react: x, do: does });
const ATTACKED = { on: 'declare' as const, protects: 'self' as const, if: 'atk.attack && in(atk.tg, self)' };
const ids = (l: Record<string, Omit<PowerSpec, 'id'>>): Record<string, PowerSpec> => Object.fromEntries(Object.entries(l).map(([id, x]) => [id, { id, ...x }]));
const T1 = 'scr.arcane.t1.scroll-of-', T2 = 'scr.arcane.t2.scroll-of-';

export default {
  batch: 'scroll-1',
  source: '4562-4596',
  powers: ids({
    [`${T1}arcane-salvo`]: {
      target: [one(24), one(24), one(24)],
      do: [{ op: 'each', of: 't0 + t1 + t2', own: true, do: [{ op: 'damage', to: 'tgt', roll: '1d4 + 1', type: 'arcane' }] }],
    },
    [`${T1}shield`]: reaction(ATTACKED, [give('self', 'Shield', [{ q: 'av', v: 3 }])]),
    [`${T1}mage-hand`]: {
      // The Interact is the whole effect, and setting a loose object down elsewhere is one, as for the Power.
      target: [{ t: 'object', range: 6, if: "!o('locked') && fn('arcane1.handy')" }, { t: 'square', range: 6, los: true, path: 0, upTo: true, due: "fn('arcane1.bare')", if: "fn('arcane1.loose')", label: 'Where to set it down (only for a loose object)' }],
      harmful: false,
      do: [{ op: 'if', if: "at('t1') >= 0", then: [{ op: 'object', how: 'move', of: 't0', at: 't1' }], else: [{ op: 'object', how: 'use', of: 't0' }] }],
    },
    [`${T1}arcane-bolt`]: bolt(20, '1d8', 'lightning'),
    [`${T1}burning-hands`]: { target: [{ t: 'area', shape: { cone: 3 }, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'fire' }] },
    [`${T1}ice-ray`]: { target: [one(18)], do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'ice' }, give('t0', 'Ice Ray', [{ q: 'speed', v: -2 }])] },
    [`${T1}mirror-image`]: reaction(ATTACKED, [give('self', 'Mirror Image', [{ q: 'defDis', if: 'atk.attack' }])]),
    [`${T1}mage-armour`]: selfOnly('Mage Armour', [{ q: 'av', v: 2 }]),
    [`${T1}sleep`]: { target: [one(12)], do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'sleeping' }] }] },
    [`${T1}feather-fall`]: reaction({ on: 'fall', if: 'dist(self, tgt) <= 12 && allyOrSelf(self, tgt)', effect: { k: 'cancel' } }),
    [`${T1}grease`]: {
      target: square(3), harmful: false,
      do: [{
        op: 'zone', at: 'area', until: 'roundEnd', name: 'Grease', terrain: { tags: ['difficult', 'slippery'] },
        // `enters` is a step from outside to inside. The Check is for movement of their own (913), and the Slide for any entry.
        rule: { on: [{ at: 'enters', who: 'any', if: "e('kind') != 'fly'", do: [
          { op: 'slide', to: 'it', d: 2, from: 'point' },
          { op: 'if', if: "e('kind') != 'forced' && e('kind') != 'fall' && e('kind') != 'teleport'", then: [{ op: 'custom', fn: 'scroll1Slip' }] },
        ] }] },
      }],
    },
    [`${T1}fog-cloud`]: { target: square(4), harmful: false, do: [{ op: 'zone', at: 'area', cover: true, until: 'roundEnd', name: 'Fog Cloud' }] },
    [`${T1}thunderwave`]: { target: square(2), do: [{ op: 'damage', to: 'area', roll: '1d8', type: 'arcane' }, { op: 'push', to: 'area', d: 2, from: 'origin' }] },
    [`${T1}levitate`]: {
      target: [one(6, 'allyOrSelf')],
      do: [give('t0', 'Levitate', [{ q: 'custom', if: "e('k') == 'noFallLoss'" }, { q: 'custom', if: "e('k') == 'noFallProne'" }, { q: 'jumpFree', v: 6 }])],
    },
    [`${T1}expeditious-retreat`]: {
      target: SELF,
      do: [
        give('self', 'Expeditious Retreat', [{ q: 'speed', v: 3 }]),
        // Closer to the enemy who was nearest when the scroll was read, whoever is nearest later. Only where a movement ends counts.
        { op: 'each', of: 'nearest(enemies(self, 99))', do: [{ op: 'grant', to: 'self', until: 'curActEnd', v: { m: 'it.id' }, rule: { name: 'Retreating', mods: [{ q: 'shun', v: 'end', if: "same(tgt, v('m'))" }] } }] },
      ],
    },
    [`${T1}arcane-step`]: { target: SELF, do: [{ op: 'teleport', who: 'self', d: 6, los: true }] },
    [`${T1}lightning-lure`]: { target: [one(12)], do: [{ op: 'pull', to: 't0', d: 4 }, { op: 'damage', to: 't0', roll: '1d4', type: 'lightning' }] },
    [`${T1}chromatic-orb`]: bolt(18, '2d6', 'arcane'),
    [`${T1}minor-telekinesis`]: {
      target: [{ t: 'object', range: 12, if: "!o('goal') && !o('held') && (o('kind') == 'item' || o('carry'))" }, { t: 'square', range: 12, path: 0 }],
      harmful: false,
      do: [{ op: 'object', how: 'move', of: 't0', at: 't1' }],
    },
    [`${T1}enlarge`]: {
      target: [one(6, 'allyOrSelf')],
      do: [give('t0', 'Enlarge', [{ q: 'av', v: 1 }, { q: 'reach', v: 3, if: 'atk.attack' }, { q: 'dmg', v: '1d4', if: 'atk.attack && atk.melee' }])],
    },

    [`${T2}fireball`]: { target: square(2, 24), do: [{ op: 'damage', to: 'area', roll: '3d6', type: 'fire' }] },
    [`${T2}lightning-bolt`]: { target: LINE, do: [{ op: 'damage', to: 'area', roll: '2d8', type: 'lightning' }] },
    [`${T2}invisibility`]: {
      target: SELF,
      do: [
        // A potion, a tool, or another item is none of the things that end it.
        give('self', 'Invisibility', [{ q: 'stayHidden', if: "e('kind') == 'invisible' && e('how') == 'item'" }]),
        { op: 'cond', to: 'self', c: 'invisible', until: 'roundEnd' },
      ],
    },
    [`${T2}fly`]: {
      target: [one(12, 'allyOrSelf')],
      do: [give('t0', 'Fly', [{ q: 'fly', v: 12 }, { q: 'ignoreTerrain' }, { q: 'ignoreTerrain', v: 'water slippery ice wind rain shallow' }])],
    },
    // R-110: Powers only, so a scroll that is being read is none of them.
    [`${T2}spellbreak`]: reaction({ on: 'cast', protects: 'none', if: "atk.power && enemy(self, by) && dist(self, by) <= 12 && atk.tier <= 2 && (atk.trad == 'arcane' || atk.trad == 'sorcery')", effect: { k: 'cancel' } }),
    [`${T2}blink`]: reaction(ATTACKED, [{ op: 'teleport', who: 'self', d: 6, los: true }]),
    [`${T2}arcane-weapon`]: {
      target: SELF, if: 'self.weapons > 0',
      do: [{ op: 'grant', to: 'self', weapon: 'choose', until: 'roundEnd', rule: rule('Arcane Weapon', [{ q: 'dmgType', v: 'arcane' }, { q: 'dmg', v: 2, type: 'arcane' }]) }],
    },
    [`${T2}shatter`]: { target: square(2, 24), do: [{ op: 'damage', to: 'area', roll: '2d8', type: 'arcane' }] },
    [`${T2}gust-of-wind`]: { target: LINE, do: [{ op: 'custom', fn: 'scroll1Gust' }] },
    [`${T2}darkvision`]: {
      // The reader comes first, so that "up to 2 allies" may be none.
      target: [{ t: 'self' }, { t: 'unit', who: 'ally', n: 2, upTo: true, range: 6 }],
      do: [give('self + t1', 'Darkvision', [{ q: 'darkvision', v: 18 }])],
    },
  }),
  numbers: {
    [`${T1}expeditious-retreat`]: '99 is every enemy, at any distance',
    [`${T1}grease`]: '6 is the default placement of an area without a Range (4474)',
    [`${T1}fog-cloud`]: '6 is the default placement of an area without a Range (4474)',
    [`${T1}thunderwave`]: '6 is the default placement of an area without a Range (4474)',
  },
} satisfies EffectFile;

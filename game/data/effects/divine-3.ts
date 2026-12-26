// Divine Prayers, Tier 3 (8.3). Costs, range, and Tier come from the data. An ally is never the caster (461).
import type { EffectFile, Mod, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const one = (range: number, who: 'any' | 'enemy' | 'ally' | 'allyOrSelf' = 'any', more: Partial<TargetSpec> = {}): TargetSpec => ({ t: 'unit', who, range, ...more });
const square = (size: number, range: number, hits: 'any' | 'enemy' = 'enemy'): TargetSpec => ({ t: 'area', shape: { rect: [size, size] }, range, hits });
/** An effect that lasts until the end of the round (5313). */
const give = (to: string, name: string, rule: Omit<RuleSpec, 'name'>): Op => ({ op: 'grant', to, rule: { name, ...rule }, until: 'roundEnd' });
const holy = (roll: string, to = 't0'): Op => ({ op: 'damage', to, roll, type: 'holy' });
const ids = (l: Record<string, Omit<PowerSpec, 'id'>>): Record<string, PowerSpec> => Object.fromEntries(Object.entries(l).map(([id, x]) => [id, { id, ...x }]));
/** What a Boss or a Monster suffers in place of the rest: no AI Step, and Disadvantage on the first attack damage roll, before the end of their next activation. */
const overawed = (to: string, name: string, cond: string): Op => ({ op: 'grant', to, if: cond, until: 'nextActEnd', rule: { name, mods: [{ q: 'noAiSteps' }, { q: 'dmgDis', once: 'next', if: 'atk.attack' }] } });
/** The die of a Critical Cast joins the first of these damage rolls, and no other. Spirit Guardians: once for each enemy, whichever comes first. The mark is theirs, so a second Aura does not hurt them again in the round (500).
 * It is the mark that takes the die from the Aura: with an op 'custom' in this program, the engine could not see that it befalls one combatant alone, and two Auras entered at once would both hurt them. */
const MARK = 'fx.divine-3.guarded';
const guard: Op[] = [{ op: 'set', key: 'die', v: "fn('divine3.die')" }, { op: 'grant', to: 'self', rule: MARK, until: 'roundEnd', v: { z: "n('home')" } }, holy("(2 + n('die'))d6 + own.SPI", 'self')];
const fresh = `!has(self, '${MARK}')`;
const DIVINE_COST: Mod = { q: 'costAp', v: -1, min: 1, if: "e('kind') == 'power' && e('trad') == 'divine'" };

export default {
  batch: 'divine-3',
  source: '6203-6327',
  rules: { [MARK]: { name: 'Within the Spirit Guardians', on: [{ at: 'attached', once: 'adventure', do: [{ op: 'custom', fn: 'divine3.zoneDie' }] }] } },
  powers: ids({
    'pow.divine.divine-wrath': { target: [square(6, 18)], do: [holy('4d8 + SPI', 'area')] },
    'pow.divine.heavens-spear': { target: [{ t: 'area', shape: { line: ['range', 1] }, range: 24, hits: 'enemy' }], do: [holy('5d6 + SPI', 'area')] },
    // R-202: only their own movement or placement into the Aura, and the start of their activation in it.
    'pow.divine.spirit-guardians': {
      target: [{ t: 'self' }], crit: 'damage',
      do: [{
        op: 'zone', at: 'self', shape: { aura: 6 }, name: 'Spirit Guardians', until: 'roundEnd', v: { die: "n('critDie')" },
        // Of two Auras, the one whose damage is higher on average (500), the die of a Critical Cast counted.
        rule: { strength: "2 * own.SPI + 7 * v('die')", on: [{ at: 'actStart', who: 'enemy', if: fresh, do: guard }, { at: 'enters', who: 'enemy', if: fresh, do: guard }] },
      }],
    },
    'pow.divine.mass-heal': { target: [one(12, 'ally', { n: 4, upTo: true })], do: [{ op: 'heal', to: 't0', roll: '2d8 + SPI' }] },
    // R-203: it is a restoration of HP, so nothing happens for who cannot be healed. The Wound stays.
    'pow.divine.resurrection-light': {
      target: [one(6, 'ally', { if: 'tgt.hp == 0' })],
      do: [
        { op: 'heal', to: 't0', roll: '1' },
        { op: 'uncond', to: 't0', c: ['knockedOut', 'prone'], if: 'tgt.hp > 0' },
        { op: 'shift', who: 't0', d: 2, clear: true, may: true, if: 'tgt.hp > 0' },
      ],
    },
    'pow.divine.judgement-of-chains': { target: [one(18)], do: [holy('4d8 + SPI'), { op: 'check', who: 't0', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] }] },
    'pow.divine.purifying-inferno': {
      target: [square(4, 18)],
      do: [
        { op: 'damage', to: 'area', roll: '4d4 + SPI', type: 'fire' },
        { op: 'grant', to: 'area', if: 'tgt.monster', until: 'nextActEnd', rule: { name: 'Purifying Inferno', mods: [{ q: 'noAiSteps' }] } },
        { op: 'ap', to: 'area', n: -1, if: '!tgt.monster' },
      ],
    },
    'pow.divine.holy-cathedra': {
      target: [square(4, 12, 'any')], harmful: false,
      do: [{ op: 'zone', at: 'area', name: 'Holy Cathedra', until: 'roundEnd', rule: { mods: [{ q: 'av', v: 2, if: 'ally(own, self)' }, { q: 'check', v: 2, if: 'ally(own, self)' }] } }],
    },
    'pow.divine.miraculous-intercession': {
      react: { on: ['declare', 'resolve', 'loss'], protects: 'choose', who: 'ally', if: '(atk.damaging || atk.loss) && dist(self, tgt) <= 12 && los(self, tgt)', commit: 'zeroBefore' },
      do: [{ op: 'survive', to: 'tgt', hp: 1, then: [{ op: 'thp', to: 'tgt', n: 12 }] }],
    },
    // Every failed d20 Check of their own, and a natural 20 of an enemy whose Check is about them.
    'pow.divine.atonement': {
      react: { on: 'check', protects: 'none', if: "self == by && !e('r') || enemy(self, by) && e('nat') == 20 && in(atk.aff, self) && fn('divine3.chosen', by, self)", effect: { k: 'reroll' } },
      do: [],
    },
    'pow.divine.sunburst': {
      target: [square(6, 18)],
      do: [
        holy('4d4 + SPI', 'area'),
        { op: 'check', who: 'area', ab: 'SPI', fail: [
          { op: 'grant', to: 'tgt', if: '!tgt.monster', until: 'roundEnd', rule: { name: 'Sunburst', mods: [{ q: 'noUse', v: 'attack push trip' }] } },
          overawed('tgt', 'Sunburst', 'tgt.monster'),
        ] },
      ],
    },
    'pow.divine.banish-the-profane': {
      target: [one(12, 'any', { if: 'tgt.monster && (tgt.undead || tgt.fiend)' })],
      do: [
        { op: 'remove', who: 't0', how: 'banished', until: 'roundEnd', if: '!tgt.boss' },
        overawed('t0', 'Banish the Profane', 'tgt.boss'),
      ],
    },
    'pow.divine.radiant-dominion': {
      target: [{ t: 'self' }],
      do: [give('self', 'Radiant Dominion', { mods: [DIVINE_COST, { q: 'bonusDice', v: '1d6', type: 'holy', if: "atk.power && atk.trad == 'divine'" }] })],
    },
    'pow.divine.unbreakable-vow': { target: [one(12, 'ally')], do: [give('t0', 'Unbreakable Vow', { mods: [{ q: 'noForced' }, { q: 'noLose', v: 'ap' }] })] },
    'pow.divine.seraphic-strike': {
      target: [one(18), { t: 'square', range: 18, near: [0, 1] }],
      do: [{ op: 'teleport', who: 'self', d: 18, to: 't1' }, holy('5d6 + SPI')],
    },
    'pow.divine.edict-of-silence': {
      target: [square(4, 18)],
      do: [{ op: 'zone', at: 'area', name: 'Edict of Silence', until: 'roundEnd', rule: { mods: [{ q: 'noPower', if: "!e('scroll') && enemy(own, self) && e('tier') >= 1 && e('tier') <= 3" }] } }],
    },
    'pow.divine.hammer-of-dawn': {
      target: [one(24)],
      do: [
        { op: 'damage', to: 't0', roll: '6d6 + SPI', type: 'holy', if: '!tgt.monster' },
        { op: 'damage', to: 't0', roll: '6d6 + SPI', type: 'holy', also: [{ roll: '1d6', type: 'holy' }], if: 'tgt.monster' },
      ],
    },
    'pow.divine.angelic-bulwark': {
      target: [one(12, 'ally', { n: 2, upTo: true })],
      do: [give('t0', 'Angelic Bulwark', { mods: [{ q: 'av', v: 3 }] }), { op: 'thp', to: 't0', n: 8 }],
    },
    'pow.divine.chains-of-mercy': {
      target: [square(4, 18, 'any')],
      do: [
        { op: 'check', who: 'area', ab: 'SPI', if: 'enemy(self, tgt)', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }] },
        { op: 'heal', to: 'area', roll: '1d6 + SPI', if: 'ally(self, tgt)' },
      ],
    },
    'pow.divine.final-verdict': { target: [one(18)], do: [holy('4d8 + SPI'), { op: 'ap', to: 't0', n: -1, if: 'tgt.hp * 2 < tgt.maxHp' }] },
  }),
  numbers: { 'pow.divine.spirit-guardians': 'The 7 is twice the average of a d6, to compare two Auras (500). It is never dealt.' },
} satisfies EffectFile;

// Divine Prayers, Tier 0 and 1 (8.3). Costs, range, and Tier come from the data.
import type { EffectFile, Mod, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const one = (range: number, who: 'any' | 'enemy' | 'ally' | 'allyOrSelf' = 'any', more: Partial<TargetSpec> = {}): TargetSpec => ({ t: 'unit', who, range, ...more });
/** An effect that lasts until the end of the round (5313). */
const give = (to: string, name: string, rule: Omit<RuleSpec, 'name'>, v?: Record<string, string>): Op => ({ op: 'grant', to, rule: { name, ...rule }, until: 'roundEnd', ...(v ? { v } : {}) });
const holy = (roll: string): Op => ({ op: 'damage', to: 't0', roll, type: 'holy' });
const ids = (l: Record<string, Omit<PowerSpec, 'id'>>): Record<string, PowerSpec> => Object.fromEntries(Object.entries(l).map(([id, x]) => [id, { id, ...x }]));
/** Undead and Fiends whom the user can see, for "All ... in range". */
const UNHOLY = "sees(self, it) && (it.undead || it.fiend)";

export default {
  batch: 'divine-1',
  source: '5915-6077',
  powers: ids({
    'pow.divine.sacred-spark': { target: [one(10)], do: [holy('1d4')] },
    'pow.divine.sign-of-warding': { target: [one(6, 'allyOrSelf')], do: [give('t0', 'Sign of Warding', { mods: [{ q: 'av', v: 1, once: 'next' }] })] },
    'pow.divine.lantern-of-faith': {
      target: [{ t: 'point', range: 10 }], harmful: false,
      do: [
        { op: 'area', at: 't0', shape: { aura: 5 }, hits: 'enemy' },
        { op: 'uncond', to: 'area', c: 'hidden' },
        { op: 'zone', at: 't0', shape: { aura: 5 }, light: true, until: 'roundEnd', name: 'Lantern of Faith' },
      ],
    },
    'pow.divine.oathspark': { target: [one(1)], do: [holy('1d6 + SPI')] },
    'pow.divine.steadfast-word': {
      target: [one(3, 'allyOrSelf')],
      do: [
        { op: 'uncond', to: 't0', c: 'frightened' },
        { op: 'each', of: 't0', do: [{ op: 'may', who: 'tgt', label: 'Stand for 0 AP', if: "tgt.prone && fn('divine1.mayStand', tgt)", do: [{ op: 'uncond', to: 'tgt', c: 'prone' }] }] },
      ],
    },
    'pow.divine.mark-of-challenge': {
      target: [one(6, 'enemy')], crit: 'control',
      do: [give('t0', 'Mark of Challenge', { mods: [{ q: 'dmgDis', if: 'atk.attack && ally(own, tgt)' }] })],
    },
    'pow.divine.sacred-flame': { target: [one(24)], do: [holy('1d10 + SPI')] },
    'pow.divine.guiding-light': {
      target: [one(18)],
      do: [holy('1d8 + SPI'), give('t0', 'Guiding Light', { mods: [{ q: 'defAdv', once: 'next', if: 'atk.attack' }] })],
    },
    'pow.divine.healing-touch': { target: [one(1, 'allyOrSelf')], do: [{ op: 'heal', to: 't0', roll: '1d10 + SPI' }] },
    'pow.divine.blessing': { target: [one(12, 'ally', { n: 2, upTo: true })], do: [give('t0', 'Blessing', { mods: [{ q: 'check', v: 1, once: 'next' }] })] },
    'pow.divine.armour-of-faith': { target: [one(12, 'allyOrSelf')], do: [give('t0', 'Armour of Faith', { mods: [{ q: 'av', v: 2 }] })] },
    'pow.divine.smite': {
      target: [{ t: 'self' }],
      do: [give('self', 'Smite', { mods: [{ q: 'dmg', v: "1d8 + v('s')", type: 'holy', once: 'next', if: 'atk.melee' } as Mod] }, { s: 'SPI' })],
    },
    'pow.divine.sanctuary': {
      target: [one(12, 'allyOrSelf')],
      do: [give('t0', 'Sanctuary', {
        on: [{
          at: 'attackDeclared', who: 'enemy', if: 'atk.at(self)',
          // R-200: only the warded ally is taken from the targets.
          do: [{ op: 'check', who: 'it', ab: 'SPI', fail: [
            { op: 'divert', who: 'self', if: '!by.boss' },
            { op: 'grant', to: 'by', rule: { name: 'Sanctuary Doubt', mods: [{ q: 'dmgDis' }] }, until: 'source', if: 'by.boss' },
          ] }],
        }],
      })],
    },
    'pow.divine.turn-the-unholy': {
      if: `count('others', self, 6, ${UNHOLY}) > 0`,
      target: [one(6, 'any', { n: `count('others', self, 6, ${UNHOLY})`, if: 'tgt.undead || tgt.fiend' })],
      do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [
        { op: 'grant', to: 'tgt', if: '!tgt.boss', until: 'roundEnd', rule: { name: 'Turned', mods: [{ q: 'shun', if: 'enemy(self, tgt)' }, { q: 'noAttack', if: "e('how') == 'melee'" }] } },
        { op: 'grant', to: 'tgt', if: 'tgt.boss', until: 'nextActEnd', rule: { name: 'Turned', mods: [{ q: 'noAiSteps' }, { q: 'dmgDis', once: 'next', if: 'atk.attack' }] } },
      ] }],
    },
    'pow.divine.censure': {
      crit: 'none',
      react: { on: 'cast', protects: 'none', if: 'atk.power && enemy(self, by) && sees(self, by) && dist(self, by) <= 12' },
      do: [{ op: 'grant', to: 'by', rule: { mods: [{ q: 'cast', v: -3 }] }, until: 'source' }],
    },
    'pow.divine.divine-guard': {
      react: { on: 'declare', protects: 'choose', who: 'ally', if: 'atk.attack && dist(self, tgt) <= 6 && los(self, tgt)' },
      do: [{ op: 'grant', to: 'tgt', rule: { name: 'Divine Guard', mods: [{ q: 'av', v: 2 }] }, until: 'source' }],
    },
    'pow.divine.purify': { target: [one(6, 'ally')], do: [{ op: 'uncond', to: 't0', c: 'negative', n: 1 }] },
    'pow.divine.consecrated-ground': {
      target: [{ t: 'area', shape: { rect: [2, 2] }, range: 12 }], harmful: false,
      do: [{
        op: 'zone', at: 'area', name: 'Consecrated Ground', until: 'roundEnd',
        rule: { mods: [{ q: 'av', v: 1, if: 'ally(own, self)' }, { q: 'check', v: 1, if: 'ally(own, self)' }] },
      }],
    },
    'pow.divine.radiant-step': { target: [{ t: 'self' }], do: [{ op: 'teleport', who: 'self', d: 6, los: true, clear: true }] },
    'pow.divine.hymn-of-courage': {
      target: [one(12, 'ally', { n: 4, upTo: true })],
      do: [
        { op: 'uncond', to: 't0', c: 'frightened' },
        give('t0', 'Hymn of Courage', { mods: [{ q: 'condImmune', v: 'frightened' }, { q: 'check', type: 'SPI', v: 1 }] }),
      ],
    },
    // A Monster that is unhurt now is hurt by the time of the Check, so its Level counts for the Casting Check (5288).
    'pow.divine.judgement': {
      target: [one(18)], monsterCheck: true,
      do: [holy('1d4 + SPI'), { op: 'check', who: 't0', ab: 'SPI', if: 'tgt.hp < tgt.maxHp', fail: [{ op: 'ap', to: 'tgt', n: -1 }] }],
    },
    'pow.divine.lightbind': { target: [one(12)], crit: 'control', do: [give('t0', 'Lightbind', { mods: [{ q: 'speed', v: -4 }] })] },
    'pow.divine.warding-sigil': {
      target: [one(12, 'ally')],
      do: [give('t0', 'Warding Sigil', { mods: [{ q: 'reduce', v: "1d6 + v('s')", once: 'next' } as Mod] }, { s: 'SPI' })],
    },
    'pow.divine.dawnbolt': {
      // As Spell Lance: LOS is asked for here, so that the Casting Check does not meet Cover.
      target: [one(24, 'any', { los: false, if: 'los(self, tgt)' })],
      do: [give('self', 'Dawnbolt', { mods: [{ q: 'ignoreCover', if: "atk.ent == 'pow.divine.dawnbolt'" }] }), holy('1d8 + SPI')],
    },
    'pow.divine.mercy': { target: [one(12, 'ally')], do: [{ op: 'uncond', to: 't0', c: 'prone' }, { op: 'shift', who: 't0', d: 2, clear: true, may: true }] },
    'pow.divine.vow-of-focus': {
      target: [{ t: 'self' }],
      do: [give('self', 'Vow of Focus', { mods: [
        { q: 'costAp', v: -1, min: 1, once: 'next', if: "e('kind') == 'power' && e('trad') == 'divine' && e('tier') >= 1" },
        { q: 'costNrg', v: -1, min: 1, once: 'next', if: "e('kind') == 'power' && e('trad') == 'divine' && e('tier') >= 1" },
      ] })],
    },
  }),
} satisfies EffectFile;

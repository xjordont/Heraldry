// Divine Scrolls of Tier 1 to 3 (7.15). Cost, the Casting Check, its Disadvantage, and one scroll a round are the engine's. An effect
// without a duration ends with the round (4475). Scrolls that repeat a Prayer are written from their own text, which often differs.
import type { EffectFile, Mod, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

type Spec = Omit<PowerSpec, 'id'>;
type Who = 'any' | 'ally' | 'allyOrSelf' | 'enemy';
const one = (range: number, who: Who = 'any', more: Partial<TargetSpec> = {}): TargetSpec => ({ t: 'unit', who, range, ...more });
/** In a scroll entry, Hero means you or an allied Hero (D-437, D-438, D-442). */
const hero = (range: number, n?: number): TargetSpec => one(range, 'allyOrSelf', { if: 'tgt.hero', ...(n ? { n, upTo: true } : {}) });
const SELF: TargetSpec[] = [{ t: 'self' }];
/** A placed area without a Range has its centre within 6" and LOS of the user, and a line starts at them (4474). */
const square = (n: number, hits: 'any' | 'enemy' = 'any', range = 6): TargetSpec[] => [{ t: 'area', shape: { rect: [n, n] }, range, hits }];
const line = (n: number): TargetSpec[] => [{ t: 'area', shape: { line: [n, 1] }, hits: 'any' }];
const give = (to: string, name: string, rule: Omit<RuleSpec, 'name'>): Op => ({ op: 'grant', to, rule: { name, ...rule }, until: 'roundEnd' });
const dmg = (to: string, roll: string, type: 'holy' | 'necrotic' = 'holy'): Op => ({ op: 'damage', to, roll, type });
const strike = (range: number, roll: string, type: 'holy' | 'necrotic' = 'holy'): Spec => ({ target: [one(range)], do: [dmg('t0', roll, type)] });
/** Everybody of a query is chosen by nobody, and may still answer. */
const each = (query: string, ...ops: Op[]): Spec => ({ target: SELF, affects: [query], do: ops });
/** Those who would roll a Check are no declared targets here, so the Disadvantage against a Monster of a higher Level (4467) is said by hand. */
const eachChecks = (query: string, higher: string, ...ops: Op[]): Spec => ({ ...each(query, ...ops), mods: [{ q: 'castDis', if: `${higher} > 0` }] });
const summon = (id: string, n: string | number = 1): Spec => ({ target: SELF, harmful: false, do: [{ op: 'summon', key: `${id}.summon`, n, at: 'choose', range: 6 }] });
const UNHOLY = 'it.undead || it.fiend';

const DOUBT: Op = { op: 'grant', to: 'by', if: 'by.boss', until: 'source', rule: { name: 'Sanctuary Doubt', mods: [{ q: 'dmgDis' }] } };
/** The ward ends when its holder attacks, casts a Power, or uses a Special Ability. Reading a scroll casts no Power (R-101, R-110). */
const broken = (r: string): NonNullable<RuleSpec['on']> => [
  { at: 'attackDeclared', do: [{ op: 'revoke', to: 'self', rule: r }] },
  { at: 'castDeclared', if: 'atk.power', do: [{ op: 'revoke', to: 'self', rule: r }] },
  { at: 'abilityUsed', if: "e('what') == 'ability'", do: [{ op: 'revoke', to: 'self', rule: r }] },
];
const WARD = 'fx.scroll-3.sanctuary', VEIL4 = 'fx.scroll-3.veil-4', VEIL6 = 'fx.scroll-3.veil-6', HALLOWED = 'fx.scroll-3.hallowed';
const veil = (name: string, r: string, far: string): RuleSpec => ({
  name,
  mods: [{ q: 'untargetable', if: `enemy(self, by) && ${far} && (e('what') == 'attack' || e('what') == 'power' || e('what') == 'ability')` }],
  on: broken(r),
});
const sanctuaryAura = (name: string, r: string, range: number): Spec => ({
  target: SELF,
  do: [give(`alliesOrSelf(self, ${range})`, name, { mods: [{ q: 'av', v: 3 }] }), { op: 'grant', to: `alliesOrSelf(self, ${range})`, rule: r, until: 'roundEnd' }],
});
/** Only the disguises of Powers, scrolls, and special items (4594). */
const unmask = (to: string): Op => ({ op: 'dispel', of: 'disguise', to, all: true, with: "e('made') == 'power' || e('made') == 'scroll' || e('made') == 'item'" });
const resurrect = (who: string, hp: string | number, wounds: number): Spec => ({
  target: [{ t: 'unit', who: 'corpse', range: 'global', los: false, if: `tgt.hero && ally(self, tgt) && ${who}` }],
  do: [{ op: 'raise', to: 't0', hp, wounds }],
});

const T1 = 'scr.divine.t1.scroll-of-', T2 = 'scr.divine.t2.scroll-of-', T3 = 'scr.divine.t3.scroll-of-';
const ids = (l: Record<string, Spec>): Record<string, PowerSpec> => Object.fromEntries(Object.entries(l).map(([id, x]) => [id, { id, ...x }]));

export default {
  batch: 'scroll-3',
  source: '4625-4706',
  rules: {
    [WARD]: {
      name: 'Sanctuary',
      on: [
        { at: 'attackDeclared', who: 'enemy', if: 'atk.at(self) && !atk.area', do: [{ op: 'check', who: 'it', ab: 'SPI', fail: [{ op: 'divert', who: 'self', if: '!by.boss' }, DOUBT] }] },
        ...broken(WARD),
      ],
    },
    [VEIL4]: veil('Sanctuary Aura', VEIL4, 'dist(self, by) > 4'),
    [VEIL6]: veil('Mass Sanctuary', VEIL6, 'dist(self, by) > 6'),
    [HALLOWED]: { name: 'Burned by Hallowed Ground' },
  },
  powers: ids({
    [`${T1}cure-wounds`]: { target: [hero(6)], do: [{ op: 'heal', to: 't0', roll: '2d4' }] },
    [`${T1}bless`]: { target: [hero(6, 3)], do: [give('t0', 'Bless', { mods: [{ q: 'check', v: 1 }] })] },
    [`${T1}armour-of-faith`]: {
      react: { on: 'declare', protects: 'choose', who: 'ally', if: 'atk.attack && dist(self, tgt) <= 6' },
      do: [give('tgt', 'Armour of Faith', { mods: [{ q: 'av', v: 2 }] })],
    },
    [`${T1}guiding-bolt`]: { target: [one(12)], do: [dmg('t0', '2d6'), give('t0', 'Guiding Bolt', { mods: [{ q: 'defAdv', once: 'next', if: 'atk.attack' }] })] },
    [`${T1}sanctuary`]: {
      react: { on: 'declare', protects: 'choose', who: 'allyOrSelf', if: 'atk.attack && !atk.area && dist(self, tgt) <= 6' },
      // The first Check is for the declaration that is being answered, and the ward asks for the later ones.
      do: [
        { op: 'set', key: 'warded', v: 'tgt.id' },
        { op: 'check', who: 'by', ab: 'SPI', fail: [{ op: 'divert', who: '$warded', if: '!by.boss' }, DOUBT] },
        { op: 'grant', to: '$warded', rule: WARD, until: 'roundEnd' },
      ],
    },
    // A line of up to 6" from the user reaches anything within 6" (4474). The water itself has no effect.
    [`${T1}create-water`]: {
      // With the reader first, so that the object may be none.
      // A fire is a fire marker, burning terrain, or a lit flame Light Source, on the ground or in somebody's hand, and the line must cross its space (D-436, RC531 4642).
      target: [
        { t: 'self' },
        { t: 'object', range: 6, upTo: true, if: "(o('fire') || o('vessel') || fn('scroll3.flame', n('obj'))) && fn('scroll3.wets', self, at('obj'))", label: 'A fire to put out or a vessel to fill' },
        { t: 'unit', who: 'any', range: 6, upTo: true, if: "at('t1') < 0 && (lit(tgt) == 'gear.torch' || lit(tgt) == 'gear.lantern') && fn('scroll3.wets', self, at(tgt))", label: 'Or a flame in hand to put out' },
        // RC531 4642: burning terrain is a fire too. The ground of the map is never magical; a burning area that a Power laid is.
        { t: 'feature', range: 6, upTo: true, if: "at('t1') < 0 && at('t2') < 0 && fn('scroll3.burning', $sq) && fn('scroll3.wets', self, $sq)", label: 'Or burning ground to put out' },
      ],
      harmful: false,
      do: [
        { op: 'object', how: 'set', of: 't1', x: { fire: 0, lit: 0 }, if: "o('fire')" },
        { op: 'object', how: 'set', of: 't1', x: { full: 1 }, if: "o('vessel')" },
        { op: 'object', how: 'set', of: 't1', x: { out: 1 }, if: "fn('scroll3.flame', n('obj'))" },
        { op: 'grant', to: 't2', rule: 'fx.gear.torch-out', until: 'adventure', if: "lit(tgt) == 'gear.torch'" },
        { op: 'grant', to: 't2', rule: 'fx.gear.lantern-hooded', until: 'adventure', if: "lit(tgt) == 'gear.lantern'" },
        { op: 'terrain', at: 't3', whole: true, clear: ['dangerous'], name: 'Put out' },
      ],
    },
    [`${T1}detect-evil-and-good`]: {
      target: SELF, harmful: false,
      do: [{ op: 'uncond', to: 'any(self, 12, it.undead || it.fiend || it.celestial)', c: ['hidden', 'invisible'] }],
    },
    [`${T1}healing-word`]: {
      react: {
        on: ['declare', 'loss'], protects: 'watch', who: 'allyOrSelf', after: true, commit: { at: ['damaged', 'lostHp'] },
        if: 'tgt.hero && (atk.damaging || atk.loss) && dist(self, tgt) <= 10',
      },
      harmful: false,
      do: [{ op: 'heal', to: 'tgt', roll: '1d4' }],
    },
    [`${T1}protection-from-evil`]: {
      target: [one(6, 'allyOrSelf')],
      do: [give('t0', 'Protection from Evil', { mods: [
        { q: 'defDis', if: 'atk.attack && (by.undead || by.fiend)' },
        { q: 'checkAdv', if: "(by.undead || by.fiend) && (resists('power') || resists('ability') || resists('bleeding') || resists('blinded') || resists('burning') || resists('cursed') || resists('frightened') || resists('immobilized') || resists('poisoned') || resists('silenced') || resists('sleeping') || resists('slowed') || resists('stunned') || resists('weakened') || resists('prone'))" },
      ] })],
    },
    [`${T1}bane`]: { target: [one(10, 'enemy', { n: 3, upTo: true })], do: [give('t0', 'Bane', { mods: [{ q: 'check', v: -2, once: 'next' }] })] },
    [`${T1}divine-favour`]: {
      target: SELF, if: 'self.weapons > 0',
      do: [{ op: 'grant', to: 'self', weapon: 'choose', until: 'roundEnd', rule: { name: 'Divine Favour', mods: [
        { q: 'bonusDice', v: '1d4', type: 'holy' },
        // The Sacred trait (3623), unless the weapon has it already.
        { q: 'bonusDice', v: '1d4', type: 'holy', if: "tgt.fiend && !atk.trait('sacred')" } as Mod,
      ] } }],
    },
    [`${T1}lesser-restoration`]: { target: [hero(6)], do: [{ op: 'uncond', to: 't0', c: 'negative', n: 1 }] },
    [`${T1}inflict-wounds`]: strike(6, '2d4', 'necrotic'),
    [`${T1}spiritual-weapon`]: strike(6, '1d6 + SPI'),
    [`${T1}calm-emotions`]: {
      target: SELF, harmful: false,
      do: [
        { op: 'uncond', to: 'alliesOrSelf(self, 8, it.hero)', c: 'frightened' },
        give('alliesOrSelf(self, 8, it.hero)', 'Calm Emotions', { mods: [{ q: 'condImmune', v: 'frightened' }] }),
      ],
    },
    [`${T1}command`]: { target: [one(6)], do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'slide', to: 'tgt', d: 3, upTo: true }] }] },
    // R-111: an Aura without a printed centre is the user's, and goes with them.
    [`${T1}holy-light`]: { target: SELF, harmful: false, do: [{ op: 'zone', at: 'self', shape: { aura: 4 }, light: true, until: 'roundEnd', name: 'Holy Light' }] },
    [`${T1}silence`]: {
      target: square(4), harmful: false,
      do: [{ op: 'zone', at: 'area', name: 'Silence', until: 'roundEnd', rule: { mods: [{ q: 'noPower', if: "!e('scroll')" }] } }],
    },
    [`${T1}aid`]: { target: [hero(6, 3)], do: [{ op: 'thp', to: 't0', n: 5 }, give('t0', 'Aid', { mods: [{ q: 'av', v: 1 }] })] },
    [`${T1}turn-undead`]: eachChecks(
      'others(self, 6, it.undead)',
      "count('enemies', self, 6, it.undead && it.monster && it.lvl > self.lvl)",
      dmg('others(self, 6, it.undead)', '1d6'),
      { op: 'check', who: 'others(self, 6, it.undead)', ab: 'SPI', fail: [{ op: 'push', to: 'tgt', d: 6, from: 'self' }, give('tgt', 'Turned by the Scroll', { mods: [{ q: 'noReact' }] })] },
    ),

    [`${T2}revivify`]: resurrect('tgt.died == round', 1, 2),
    [`${T2}spiritual-guardians`]: {
      target: square(4),
      do: [{
        op: 'zone', at: 'area', name: 'Spiritual Guardians Scroll', until: 'roundEnd',
        rule: { on: [{ at: 'enters', who: 'enemy', once: 'adventure', do: [dmg('self', '2d6')] }] },
      }],
    },
    [`${T2}mass-healing-word`]: { target: [hero(6, 3)], do: [{ op: 'heal', to: 't0', roll: '2d4' }] },
    [`${T2}flame-strike`]: { target: square(2, 'enemy'), do: [dmg('area', '2d6')] },
    [`${T2}beacon-of-hope`]: { target: SELF, do: [give('allies(self, 6)', 'Beacon of Hope', { mods: [{ q: 'checkAdv' }] })] },
    [`${T2}holy-smite`]: {
      target: SELF,
      do: [give('self', 'Holy Smite', { mods: [
        { q: 'dmgType', v: 'holy', once: 'next', if: 'atk.attack && atk.melee' },
        { q: 'dmg', v: '2d8', type: 'holy', once: 'next', if: 'atk.attack && atk.melee' },
      ] })],
    },
    [`${T2}divine-shield`]: {
      react: { on: 'declare', protects: 'choose', who: 'allyOrSelf', if: 'atk.attack && tgt.hero && (same(self, tgt) || adj(self, tgt))' },
      do: [give('tgt', 'Divine Shield', { mods: [{ q: 'av', v: 4 }] })],
    },
    [`${T2}zone-of-truth`]: {
      target: square(10), harmful: false,
      do: [
        {
          op: 'zone', at: 'area', name: 'Zone of Truth', until: 'roundEnd',
          rule: { 
            // "Cannot become": who is Hidden already stays so (7746 says "loses" where it is meant).
            mods: [{ q: 'condImmune', v: 'invisible' }, { q: 'condImmune', v: 'hidden', if: '!self.hidden' }],
            on: [{ at: 'enters', who: 'any', do: [unmask('self')] }, { at: 'attached', who: 'any', do: [unmask('self')] }],
          },
        },
        unmask('area'),
      ],
    },
    [`${T2}dispel-evil-and-good`]: {
      target: [{ t: 'self' }, one(10, 'any', { n: 99, upTo: true, los: false, if: 'tgt.frightened', label: 'Also end Frightened on' })], harmful: false,
      do: [
        { op: 'dispel', of: 'curse control cursed', within: 10, n: 1 },
        { op: 'uncond', to: 't1', c: 'frightened', of: '(by.undead || by.fiend || by.cursed) && enemy(self, by)' },
      ],
    },
    [`${T2}life-transference`]: {
      target: [one(6, 'ally', { if: 'tgt.hero' })],
      do: [{ op: 'choose', title: 'Life Transference: how much HP do you lose?', opts: [5, 4, 3, 2, 1].map((k) => ({
        label: `Lose ${k} HP`, if: `self.hp >= ${k}`, // 1582
        do: [{ op: 'lose', to: 'self', roll: `${k}`, sure: true }, { op: 'heal', to: 't0', roll: `${k} * 2` }] as Op[],
      })) }],
    },
    [`${T2}death-ward`]: { target: SELF, do: [give('self', 'Death Ward', { on: [{ at: 'zeroBefore', once: 'adventure', do: [{ op: 'survive', to: 'self', hp: 1 }] }] })] },
    [`${T2}guardian-of-faith`]: summon(`${T2}guardian-of-faith`),
    [`${T2}sanctuary-aura`]: sanctuaryAura('Sanctuary Aura Ward', VEIL4, 4),
    [`${T2}searing-radiance`]: {
      target: line(4),
      do: [{ ...dmg('area', '2d6'), if: '!tgt.undead' } as Op, { ...dmg('area', '4d6'), if: 'tgt.undead' } as Op],
    },
    [`${T2}cleansing-light`]: { target: SELF, harmful: false, do: [{ op: 'uncond', to: 'alliesOrSelf(self, 6, it.hero)', c: 'negative' }] },
    [`${T2}planar-ally`]: summon(`${T2}planar-ally`),
    [`${T2}magic-circle`]: {
      target: square(4),
      do: [
        { op: 'damage', to: 'area', roll: '2d6', type: 'holy', if: 'tgt.undead || tgt.fiend' },
        {
          op: 'zone', at: 'area', name: 'Magic Circle', until: 'roundEnd',
          rule: {
            mods: [{ q: 'barred', if: 'self.undead || self.fiend' }],
            // Forced movement is not willing, and still cannot bring one of them in. It ends at the first square inside, and they are put
            // out again: `halt` with `back` does nothing when that square is the last of the way.
            on: [{ at: 'enters', who: 'any', if: 'self.undead || self.fiend', do: [{ op: 'halt', who: 'self' }, { op: 'place', who: 'self', where: "fn('scroll3.outside', $sq)" }] }],
          },
        },
        { op: 'each', of: 'area', if: 'tgt.undead || tgt.fiend', do: [{ op: 'custom', fn: 'scroll3.slideOut' }] },
      ],
    },
    [`${T2}sanctified-strike`]: { target: SELF, do: [give('self', 'Sanctified Strike', { mods: [{ q: 'dmgType', v: 'holy', once: 'next', if: 'atk.attack && atk.melee' }] })] },
    [`${T2}find-hazards`]: {
      target: [{ t: 'self' }, { t: 'object', range: 6, upTo: true, los: false, if: "o('kind') == 'hazard' || o('kind') == 'trap'", label: 'A marked hazard to Interact with' }],
      harmful: false,
      do: [
        { op: 'object', how: 'reveal', of: 'kind:hazard', if: "dist(self, at('obj')) <= 6" },
        { op: 'object', how: 'reveal', of: 'kind:trap', if: "dist(self, at('obj')) <= 6" },
        { op: 'object', how: 'use', of: 't1' },
      ],
    },
    [`${T2}greater-turn-undead`]: eachChecks(
      'others(self, 8, it.undead)',
      "count('enemies', self, 8, it.undead && it.monster && it.lvl > self.lvl)",
      dmg('others(self, 8, it.undead)', '2d6'),
      { op: 'check', who: 'others(self, 8, it.undead)', ab: 'SPI', fail: [{ op: 'push', to: 'tgt', d: 8, from: 'self' }, { op: 'cond', to: 'tgt', c: 'frightened' }] },
    ),

    [`${T3}heal`]: { target: [hero(6)], do: [{ op: 'uncond', to: 't0', c: 'negative' }, { op: 'heal', to: 't0', roll: 'tgt.maxHp' }, { op: 'uncond', to: 't0', c: 'prone' }] },
    [`${T3}supreme-flame-strike`]: { target: square(4, 'enemy'), do: [dmg('area', '7d6')] },
    [`${T3}resurrection`]: resurrect('tgt.died > 0', 'max(1, tgt.maxHp / 2)', 1),
    [`${T3}mass-sanctuary`]: sanctuaryAura('Mass Sanctuary Ward', VEIL6, 6),
    [`${T3}mass-cure-wounds`]: { target: SELF, harmful: false, do: [{ op: 'heal', to: 'alliesOrSelf(self, 6, it.hero)', roll: '4d6' }] },
    [`${T3}divine-retribution`]: {
      target: SELF,
      do: [give('self', 'Divine Retribution', { on: [{
        at: 'incoming', once: 'adventure', if: 'enemy(self, by) && (atk.attack || atk.power || atk.ability) && amount > 0',
        do: [{ op: 'mitigate', n: 'all' }, dmg('by', '4d6')],
      }] })],
    },
    [`${T3}sunbeam`]: { target: line(12), do: [dmg('area', '4d6'), { op: 'cond', to: 'area', c: 'blinded' }] },
    [`${T3}holy-aura`]: { target: SELF, do: [give('allies(self, 6)', 'Holy Aura', { mods: [{ q: 'av', v: 4 }, { q: 'checkAdv' }, { q: 'condImmune', v: 'frightened' }] })] },
    [`${T3}destruction`]: strike(8, '8d6', 'necrotic'),
    [`${T3}mass-revivify`]: {
      target: SELF, harmful: false,
      do: [{ op: 'raise', to: 'deadAllies(self, 99, it.died == round && it.hero)', hp: 1, wounds: 2 }],
    },
    [`${T3}greater-guardian-of-faith`]: summon(`${T3}greater-guardian-of-faith`),
    [`${T3}pillar-of-light`]: { target: square(2, 'enemy', 24), do: [dmg('area', '5d6')] },
    [`${T3}avatar`]: {
      target: SELF,
      do: [
        give('self', 'Avatar', { mods: [{ q: 'av', v: 4 }, { q: 'reach', v: 3, if: 'atk.attack' }] }),
        // AP does not outlast the round (3.3).
        { op: 'ap', to: 'self', n: 2 },
      ],
    },
    [`${T3}spirit-host`]: { ...summon(`${T3}spirit-host`, "2 - pick('one')"), opts: [{ id: 'one', label: 'Place only one' }] },
    [`${T3}divine-word`]: {
      // With the reader first, so that there may be no such Monster.
      target: [{ t: 'self' }, one(6, 'any', { n: 3, upTo: true, if: 'tgt.monster && tgt.hp <= 6' })],
      affects: ['others(self, 6, it.undead || it.fiend || it.cursed)'],
      do: [
        { op: 'lose', to: 't1', roll: 'tgt.hp + tgt.thp', sure: 'reduce' },
        dmg('others(self, 6, (it.undead || it.fiend || it.cursed) && !in(atk.tg, it))', '2d8'),
        { op: 'cond', to: 'others(self, 6, (it.undead || it.fiend || it.cursed) && !in(atk.tg, it))', c: 'frightened' },
      ],
    },
    [`${T3}circle-of-power`]: {
      target: SELF, harmful: false,
      do: [
        give('allies(self, 8)', 'Circle of Power', { mods: [{ q: 'av', v: 3 }, { q: 'resist', v: 'all', if: "atk.power || atk.scroll || atk.of('special')" }] }),
        { op: 'uncond', to: 'allies(self, 8)', c: 'negative', n: 1 },
      ],
    },
    [`${T3}hallowed-ground`]: {
      target: square(8),
      do: [
        { op: 'damage', to: 'area', roll: '4d6', type: 'holy', if: 'tgt.undead || tgt.fiend' },
        { op: 'grant', to: 'area', if: 'tgt.undead || tgt.fiend', rule: HALLOWED, until: 'roundEnd' },
        {
          op: 'zone', at: 'area', name: 'Hallowed Ground', until: 'roundEnd',
          rule: { on: [{ at: 'enters', who: 'any', once: 'adventure', if: `(self.undead || self.fiend) && !has(self, '${HALLOWED}')`, do: [dmg('self', '4d6')] }] },
        },
      ],
    },
    [`${T3}true-resurrection`]: resurrect('tgt.died > 0', 'tgt.maxHp', 0),
    [`${T3}blinding-glory`]: eachChecks(
      'enemies(self, 12)',
      "count('enemies', self, 12, it.monster && it.lvl > self.lvl)",
      dmg('enemies(self, 12)', '2d8'),
      { op: 'check', who: 'enemies(self, 12)', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'blinded', until: 'roundEnd' }, give('tgt', 'Blinding Glory', { mods: [{ q: 'sight', v: 2 }] })] },
    ),
    [`${T3}judgement`]: {
      target: [one(8, 'enemy')],
      do: [{ op: 'if', if: 'tgt.hp <= 12', then: [{ op: 'lose', to: 't0', roll: 'tgt.hp + tgt.thp', sure: 'reduce' }], else: [dmg('t0', '8d6')] }],
    },
  }),
  numbers: {
    [`${T2}dispel-evil-and-good`]: '99 is no number of the text: any of the combatants within range (D-441)',
    [`${T3}mass-revivify`]: 'No range is printed, so the whole battlefield (R-113)',
    [`${T2}life-transference`]: '"up to 5 HP" (4596) is offered as 1 to 5',
    [`${T1}silence`]: '6 is the default placement of an area without a Range (4474)',
    [`${T2}spiritual-guardians`]: '6 is the default placement of an area without a Range (4474)',
    [`${T2}flame-strike`]: '6 is the default placement of an area without a Range (4474)',
    [`${T2}zone-of-truth`]: '6 is the default placement of an area without a Range (4474)',
    [`${T2}magic-circle`]: '6 is the default placement of an area without a Range (4474)',
    [`${T3}supreme-flame-strike`]: '6 is the default placement of an area without a Range (4474)',
    [`${T3}hallowed-ground`]: '6 is the default placement of an area without a Range (4474)',
  },
} satisfies EffectFile;

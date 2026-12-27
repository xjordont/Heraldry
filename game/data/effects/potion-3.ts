// Potions of Tier 5 (7.13). Drinking or applying one is [1 AP] (4175), and their effects end with the round (4171).
import type { ActSpec, EffectFile, Mod, Op, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const AP = { ap: 1 };
const use = (op: Op[], target?: TargetSpec[], x: Partial<ActSpec> = {}): ActSpec => ({ id: 'use', cost: AP, ...(target ? { target } : {}), do: op, ...x });
const rule = (name: string, mods: Mod[]): RuleSpec => ({ name, mods });
/** An effect on somebody until the end of the round. */
const give = (to: string, name: string, mods: Mod[]): Op => ({ op: 'grant', to, rule: rule(name, mods), until: 'roundEnd' });
const self = (name: string, mods: Mod[], before: Op[] = []): ActSpec => use([...before, give('self', name, mods)]);
const thp12: Op = { op: 'thp', to: 'self', n: 12 };
const HELD: TargetSpec = { t: 'item', if: "n('held') == 1", label: 'Choose the weapon' };
const coat: ActSpec = use([{ op: 'coat', item: 't0' }], [HELD]);
/** "The target", or whoever drinks: the user or one adjacent ally (R-88). */
const PATIENT: TargetSpec = { t: 'unit', who: 'allyOrSelf', if: 'same(self, tgt) || adj(self, tgt)', label: 'Choose yourself, or an adjacent ally' };
const MELEE = 'atk.attack && atk.melee';
const strength = (name: string, str: number, dmg: number, more: Mod[] = []): ActSpec => self(name, [{ q: 'str', v: str }, { q: 'dmg', v: dmg, if: MELEE }, ...more]);
/** 4290: what a Power, a scroll, or a special item does. */
const MAGIC = "(atk.power || atk.scroll || atk.of('special'))";
const NO_CRIT: Mod = { q: 'defNoCrit', if: 'atk.attack' };
const WARD = 'fx.potion-3.sanctuary';
const SEEN = 'fx.potion-3.seen';
const SHADOW = 'fx.potion-3.shadow';
const GOING = 'fx.potion-3.going', GONE = 'fx.potion-3.gone';
const endWard: Op[] = [{ op: 'revoke', to: 'self', rule: WARD }];

export default {
  batch: 'potion-3',
  source: '4287-4306',
  uses: {
    'pot.t5.oil-of-superior-arcane-vestment': use(
      [give('self', 'Oil of Superior Arcane Vestment', [{ q: 'av', v: 6, if: 'self.chest' }, NO_CRIT])],
      undefined, { if: 'self.chest' },
    ),
    'pot.t5.potion-of-hope': use([{ op: 'each', of: 'allies(self, 6)', do: [
      { op: 'thp', to: 'it', n: 12 },
      { op: 'uncond', to: 'it', c: 'negative', n: 1 },
      give('it', 'Potion of Hope', [{ q: 'checkAdv' }]),
    ] }]),
    // "Ignore all terrain" is its costs, Checks, and hazards. Walls stay walls: an effect that passes through them says so (4263).
    'pot.t5.potion-of-levitation': self('Potion of Levitation', [
      { q: 'fly', v: 14 },
      { q: 'moveThrough' },
      { q: 'ignoreTerrain' },
      { q: 'ignoreHazard' },
      { q: 'noTerrainCheck' },
      { q: 'custom', if: "e('k') == 'hover'" },
    ]),
    'pot.t5.potion-of-spell-circle': self('Potion of Spell Circle', [
      { q: 'resist', v: 'all', if: MAGIC },
      { q: 'immune', v: 'psychic' },
      { q: 'condImmune', v: 'frightened silenced' },
      { q: 'checkAdv', if: `enemy(by, self) && ${MAGIC}` },
    ]),
    'pot.t5.potion-of-recall': use([
      { op: 'revoke', to: 'self', rule: GONE },
      { op: 'grant', to: 'self', rule: GOING, until: 'curActEnd' },
      { op: 'choose', title: 'Teleport where?', opts: [
        { label: 'A space that you occupied this round', do: [{ op: 'teleport', who: 'self', d: 99, los: false, where: 'been(self, $sq)' }] },
        { label: 'Beside an ally within 12"', if: "count('allies', self, 12, los(self, it)) > 0", do: [
          { op: 'pickUnits', from: { t: 'unit', who: 'ally', range: 12, unseen: true }, as: 'pal', title: 'Beside which ally?' },
          { op: 'teleport', who: 'self', d: 99, los: false, near: ['$pal', 'adj'] },
        ] },
      ] },
      { op: 'revoke', to: 'self', rule: GOING },
      { op: 'if', if: `has(self, '${GONE}')`, then: [{ op: 'choose', title: 'Then?', opts: [
        { label: 'Make one free attack', do: [{ op: 'attack', who: 'self', at: 'choose', free: true, may: true }] },
        { label: 'Cast one [1 AP] Power', do: [{ op: 'cast', with: "e('ap') == 1", ap: 0, may: true }] },
        { label: 'Neither', do: [] },
      ] }] },
    ]),
    'pot.t5.potion-of-remove-curse': use(
      [{ op: 'uncond', to: 't0', c: ['cursed', 'frightened'] }, { op: 'dispel', of: 'curse', to: 't0', all: true }, { op: 'wound', to: 't0', n: -1 }],
      [PATIENT], { harmful: false },
    ),
    'pot.t5.potion-of-restoration': use([{ op: 'uncond', to: 't0', c: 'negative' }, { op: 'wound', to: 't0', n: -1 }, { op: 'heal', to: 't0', roll: '3d6' }], [PATIENT], { harmful: false }),
    'pot.t5.potion-of-sanctuary': use([
      give('self', 'Potion of Sanctuary', [{ q: 'av', v: 3 }]),
      { op: 'grant', to: 'self', rule: WARD, until: 'roundEnd' },
    ]),
    'pot.t5.potion-of-shadow': use([
      { op: 'cond', to: 'self', c: 'invisible', until: 'roundEnd' },
      { op: 'grant', to: 'self', rule: SHADOW, until: 'roundEnd' },
    ]),
    'pot.t5.potion-of-hrugguk': self('Potion of Hrugguk', [{ q: 'dmg', v: 3, if: MELEE }, { q: 'resist', v: 'blunt piercing slashing' }]),
    'pot.t5.potion-of-stone-giants-strength': strength("Potion of Stone Giant's Strength", 7, 3),
    'pot.t5.potion-of-storm-giants-strength': strength("Potion of Storm Giant's Strength", 8, 4, [{ q: 'ignoreAv', v: 2, if: MELEE }]),
    'pot.t5.potion-of-supreme-healing': use([{ op: 'heal', to: 't0', roll: '4d6' }, { op: 'uncond', to: 't0', c: 'negative', n: 1 }], [PATIENT], { harmful: false }),
    'pot.t5.potion-of-adamant-constitution': self('Potion of Adamant Constitution', [{ q: 'av', v: 4 }, { q: 'resist', v: 'all' }, NO_CRIT], [thp12]),
    'pot.t5.potion-of-titanic-strength': self('Potion of Titanic Strength', [
      { q: 'dmg', v: 6, if: MELEE },
      { q: 'ignoreAv', v: 2, if: MELEE },
      { q: 'reachPlus', v: 2, if: 'atk.attack && atk.melee && self.acting' },
    ]),
    'pot.t5.potion-of-tremorsense': self('Potion of Tremorsense', [
      { q: 'perception', type: 'sense', v: 14 },
      { q: 'noHiddenAdv', if: 'dist(self, tgt) <= 14' },
    ]),
    // Ignoring their Cover takes Hidden from them at once (5.9), so those are marked first: they are affected all the same.
    'pot.t5.potion-of-truesight': self('Potion of Truesight', [
      { q: 'ignoreCover' },
      { q: 'ignoreCover', v: 'through veil dark' },
      { q: 'sightFree' },
      { q: 'superDark' },
      { q: 'noWeather', type: 'aim' },
      { q: 'seeHidden' },
      { q: 'seeInvisible' },
      { q: 'dmgAdv', if: `atk.attack && (tgt.hiddenOrInvisible || has(tgt, '${SEEN}', self) || fn('potionCover', self, tgt, 1))` },
    ], [{ op: 'grant', to: 'enemies(self, 99, it.hidden)', rule: SEEN, until: 'roundEnd' }]),
    'pot.t5.potion-of-ultimate-resilience': self('Potion of Ultimate Resilience', [
      { q: 'resist', v: 'all' },
      { q: 'condImmune', v: 'bleeding burning frightened immobilized prone silenced stunned weakened' },
    ], [{ op: 'uncond', to: 'self', c: 'negative' }]),
    // Cursed has to go before the HP return, and Prone cannot go before the target is up (1938).
    'pot.t5.potion-of-vitality': use(
      [{ op: 'uncond', to: 't0', c: 'negative' }, { op: 'wound', to: 't0', n: '0 - tgt.wounds' }, { op: 'heal', to: 't0', roll: '4d6' }, { op: 'uncond', to: 't0', c: 'prone' }],
      [PATIENT], { harmful: false },
    ),
    'pot.t5.oil-of-supreme-sharpness': coat,
  },
  rules: {
    // 4294: the ward ends with their first attack, Power, or Special Ability. The +3 AV stays for the round.
    // 4295: the 3 more goes with the Invisible of this potion, and does not come back with another one.
    [SHADOW]: {
      name: 'Potion of Shadow',
      mods: [{ q: 'dmg', v: 3, if: '(atk.attack || atk.power) && self.invisible && dark(self)' }],
      on: [{ at: 'condEnded', if: "cname == 'invisible'", do: [{ op: 'revoke', to: 'self', rule: SHADOW }] }],
    },
    [WARD]: {
      name: 'Sanctuary of the potion',
      mods: [{ q: 'untargetable', if: 'enemy(by, self) && dist(self, by) > 6 && (atk.attack || atk.power || atk.scroll || atk.ability)' }],
      on: [
        { at: 'attackDeclared', do: endWard },
        { at: 'castDeclared', do: endWard },
        { at: 'abilityUsed', if: "e('what') == 'ability'", do: endWard },
      ],
    },
    [SEEN]: { name: 'Seen by Truesight' },
    // 4291: the attack or the Power comes "after teleporting", so whoever could not teleport has neither.
    [GOING]: { name: 'Recall', on: [{ at: 'teleported', do: [{ op: 'grant', to: 'self', rule: GONE, until: 'curActEnd' }] }] },
    [GONE]: { name: 'Recalled' },
    'pot.t5.oil-of-supreme-sharpness': rule('Oil of Supreme Sharpness', [{ q: 'dmg', v: 6 }]),
  },
  numbers: {
    'pot.t5.potion-of-recall': '99 is no distance of the text: any space that they occupied, and the ally may stand 12" away',
    'pot.t5.potion-of-truesight': '99 is no distance of the text: whoever is Hidden anywhere on the battlefield',
  },
} satisfies EffectFile;

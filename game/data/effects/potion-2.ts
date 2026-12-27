// Potions of Tiers 3 and 4 (7.13). Drinking, applying, or throwing one is [1 AP] (4175), and their effects end with the round (4171).
import type { ActSpec, DmgType, EffectFile, Mod, Op, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const AP = { ap: 1 };
const use = (op: Op[], target?: TargetSpec[], x: Partial<ActSpec> = {}): ActSpec => ({ id: 'use', cost: AP, ...(target ? { target } : {}), do: op, ...x });
/** A thrown potion: an origin within 6" and LOS, and its Aura on that point (4178). */
const thrown = (aura: number, op: Op[]): ActSpec => use(op, [{ t: 'area', shape: { burst: aura }, range: 6, hits: 'any' }]);
const rule = (name: string, mods: Mod[]): RuleSpec => ({ name, mods });
/** An effect on somebody until the end of the round. */
const give = (to: string, name: string, mods: Mod[]): Op => ({ op: 'grant', to, rule: rule(name, mods), until: 'roundEnd' });
const self = (name: string, mods: Mod[], before: Op[] = []): ActSpec => use([...before, give('self', name, mods)]);
/** 4176, R-88: a potion that restores HP and names no target may be given to an adjacent ally instead. */
const heal = (roll: string): Op => ({ op: 'heal', to: 't0', roll });
const AP_NOW: Op = { op: 'ap', to: 'self', n: 1, until: 'curActEnd' };
const HELD: TargetSpec = { t: 'item', if: "n('held') == 1", label: 'Choose the weapon' };
const coat: ActSpec = use([{ op: 'coat', item: 't0' }], [HELD]);
/** "The target", or whoever drinks: the user or one adjacent ally (R-88). */
const PATIENT: TargetSpec = { t: 'unit', who: 'allyOrSelf', if: 'same(self, tgt) || adj(self, tgt)', label: 'Choose yourself, or an adjacent ally' };

const NEG = ['bleeding', 'blinded', 'burning', 'cursed', 'frightened', 'immobilized', 'poisoned', 'prone', 'silenced', 'sleeping', 'slowed', 'stunned', 'weakened'];
const TYPES: DmgType[] = ['acid', 'arcane', 'blunt', 'fire', 'holy', 'ice', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'slashing'];
const cap = (w: string): string => w[0].toUpperCase() + w.slice(1);
const invisible = (name: string, mods: Mod[]): ActSpec => use([
  { op: 'cond', to: 'self', c: 'invisible', until: 'roundEnd' },
  give('self', name, [{ q: 'dmgAdv', if: 'atk.attack && self.invisible' }, ...mods]),
]);
/** "Your next Power or weapon attack this round": `uses` of them deal arcane damage and `n` more of it. */
const strikes = (name: string, n: number, uses: number): ActSpec => {
  const it = { once: 'next' as const, ...(uses > 1 ? { uses } : {}), if: '(atk.attack && atk.weapon) || atk.power' };
  return self(name, [{ q: 'dmgType', v: 'arcane', ...it }, { q: 'dmg', v: n, type: 'arcane', ...it }]);
};
const MAGIC = "(atk.power || atk.scroll || atk.of('special'))";

export default {
  batch: 'potion-2',
  source: '4237-4281',
  uses: {
    'pot.t3.acid': thrown(1, [{ op: 'damage', to: 'area', roll: '2d6', type: 'acid' }]),
    'pot.t3.dragon-egg': use(
      [{
        op: 'zone', at: 't0', until: 'adventure', name: 'Dragon Egg',
        rule: { on: [{ at: 'roundEnd', whole: true, do: [
          { op: 'area', at: 'point', shape: { aura: 3 }, hits: 'any', tags: ['explosion'] },
          { op: 'damage', to: 'area', roll: '2d6', type: 'fire' },
          { op: 'endZone' },
        ] }] },
      }],
      [{ t: 'point', if: "adj(self, at($sq)) && !terrain($sq, 'impassable blocking')", label: 'Where to place the marker' }],
    ),
    'pot.t3.elixir-of-health': use([{ op: 'uncond', to: 't0', c: 'negative' }, heal('2d6')], [PATIENT], { harmful: false }),
    'pot.t3.oil-of-invisibility': invisible('Oil of Invisibility', []),
    'pot.t3.oil-of-keen-edge': coat,
    'pot.t3.oil-of-arcane-vestment': use([give('self', 'Oil of Arcane Vestment', [{ q: 'av', v: 2, if: 'self.chest' }])], undefined, { if: 'self.chest' }),
    'pot.t3.potion-of-ability-enhancement': use([{
      op: 'choose', title: 'Which ability score?',
      opts: (['str', 'dex', 'int', 'spi'] as const).map((a) => ({ label: a.toUpperCase(), do: [give('self', 'Potion of Ability Enhancement', [{ q: a, v: 2 }])] })),
    }]),
    'pot.t3.potion-of-barkskin': self('Potion of Barkskin', [{ q: 'av', v: 3 }]),
    'pot.t3.potion-of-clairvoyance': self('Potion of Clairvoyance', [{ q: 'ignoreCover', v: 'through', if: 'dist(self, tgt) <= 12' }]),
    'pot.t3.potion-of-courage': self('Potion of Courage', [{ q: 'condImmune', v: 'frightened' }, { q: 'spi', v: 2 }]),
    'pot.t3.potion-of-displacement': self('Potion of Displacement', [{ q: 'defDis', if: 'atk.attack' }]),
    'pot.t3.potion-of-evasion': use([{ op: 'grant', to: 'self', until: 'roundEnd', rule: {
      name: 'Potion of Evasion',
      on: [{ at: 'aimed', if: "atk.harmful && (atk.area || atk.tag('explosion'))", once: 'next', do: [{ op: 'spare' }] }],
    } }]),
    'pot.t3.potion-of-fire-giants-strength': self("Potion of Fire Giant's Strength", [{ q: 'str', v: 5 }]),
    'pot.t3.potion-of-gaseous-form': self('Potion of Gaseous Form', [
      { q: 'fly', v: 8 },
      { q: 'moveThrough', v: 'all' },
      { q: 'untargetable', if: "e('kind') == 'enemy' && (atk.attack || atk.power || atk.scroll || atk.ability)" },
      { q: 'resist', v: 'all' },
      { q: 'noUse', v: 'attack power block parry reflex' },
      { q: 'noAttack' },
      { q: 'noPower', if: "!e('scroll')" }, // R-101: 4250 names no scroll.
      { q: 'noContest' },
    ]),
    'pot.t3.potion-of-greater-arcane-strikes': strikes('Potion of Greater Arcane Strikes', 3, 1),
    'pot.t3.potion-of-heroism': self('Potion of Heroism', [{ q: 'check', v: 2 }, { q: 'condImmune', v: 'frightened' }], [{ op: 'thp', to: 'self', n: 12 }]),
    'pot.t3.potion-of-spellward': use([{ op: 'grant', to: 'self', until: 'roundEnd', rule: {
      name: 'Potion of Spellward',
      on: [{ at: 'aimed', if: `enemy(by, self) && ${MAGIC}`, once: 'next', do: [{ op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'spare' }] }] }],
    } }]),
    'pot.t3.potion-of-shadow-teleportation': use(
      [{ op: 'teleport', who: 'self', d: 18, los: false, where: "nearTerrain($sq, 'cover', 'adj')" }],
      undefined, { if: "nearTerrain(self, 'cover', 'adj')" },
    ),
    // R-98: they may end a movement on a wall (`cling`), and fall from it when the potion ends.
    'pot.t3.potion-of-spider-climb': self('Potion of Spider Climb', [{ q: 'climbFree', v: 'all' }, { q: 'custom', if: "e('k') == 'cling'" }]),
    'pot.t3.potion-of-superior-healing': use([heal('3d6')], [PATIENT], { harmful: false }),

    'pot.t4.draught-of-fine-fettle': use(
      // Cursed has to go before the HP return, and Prone cannot go before the target is up (1938).
      [{ op: 'uncond', to: 't0', c: 'negative' }, { op: 'heal', to: 't0', roll: 'tgt.maxHp' }, { op: 'uncond', to: 't0', c: 'prone' }, give('t0', 'Draught of Fine Fettle', [{ q: 'check', v: 2 }])],
      [PATIENT], { harmful: false },
    ),
    // "Place yourself in the nearest legal space instead" is more than Incorporeal says, who is back at the last legal position (1465).
    'pot.t4.oil-of-etherealness': self('Oil of Etherealness', [{ q: 'moveThrough', v: 'all' }, { q: 'custom', if: "e('k') == 'nearest'" }]),
    'pot.t4.oil-of-greater-arcane-vestment': use(
      [give('self', 'Oil of Greater Arcane Vestment', [{ q: 'av', v: 4, if: 'self.chest' }, { q: 'defNoCrit', if: 'atk.attack' }])],
      undefined, { if: 'self.chest' },
    ),
    'pot.t4.oil-of-sharpness': coat,
    'pot.t4.potion-of-broodguard-transformation': self('Potion of Broodguard Transformation', [
      { q: 'condImmune', v: 'frightened' }, { q: 'resist', v: 'psychic' }, { q: 'str', v: 4 }, { q: 'av', v: 2 },
    ]),
    'pot.t4.potion-of-cloud-giants-strength': self("Potion of Cloud Giant's Strength", [{ q: 'str', v: 6 }, { q: 'dmg', v: 2, if: 'atk.attack && atk.melee' }]),
    'pot.t4.potion-of-faith-shielding': self('Potion of Faith Shielding', [
      { q: 'resist', v: 'all', if: MAGIC },
      { q: 'checkAdv', if: `enemy(by, self) && ${MAGIC}` },
    ]),
    'pot.t4.potion-of-flying': self('Potion of Flying', [{ q: 'fly', v: 12 }, { q: 'dmg', v: 2, if: 'atk.attack && atk.moved >= 4' }]),
    'pot.t4.potion-of-immunity': use([{
      op: 'choose', title: 'Immune to what?',
      opts: [
        ...TYPES.map((t) => ({ label: `${cap(t)} damage`, do: [give('self', 'Potion of Immunity', [
          { q: 'immune', v: t }, ...(t === 'poison' ? [{ q: 'condImmune', v: 'poisoned' } as Mod] : []),
        ])] })),
        ...NEG.map((c) => ({ label: `The ${cap(c)} condition`, do: [give('self', 'Potion of Immunity', [{ q: 'condImmune', v: c }])] })),
      ],
    }]),
    'pot.t4.potion-of-invisibility': invisible('Potion of Invisibility', [{ q: 'stayHidden', if: "e('kind') == 'invisible' && (e('how') == 'push' || e('how') == 'trip')" }]),
    'pot.t4.potion-of-longevity': self('Potion of Longevity', [{ q: 'resist', v: 'all' }], [{ op: 'thp', to: 'self', n: 12 }]),
    'pot.t4.potion-of-polymorph': use([{
      op: 'form', to: 'self', of: { tag: 'beast', lvl: 4 }, ab: ['STR'], until: 'roundEnd',
      rule: { name: 'Potion of Polymorph', mods: [{ q: 'gearOff', v: 'chest shield hands weapons' }, { q: 'noUse', v: 'block parry' }] },
    }], undefined, { if: "self.form == ''" }),
    'pot.t4.potion-of-protection-from-arrows': self('Potion of Protection from Arrows', [
      // A bonus to AV like any other, so that beside Barkskin only the higher one counts (4177).
      { q: 'av', v: 4, if: 'atk.attack && atk.weapon && atk.ranged' },
      // R-99: a ranged Power is one with a Range other than Self, and so is an area placed within that Range.
      { q: 'resist', v: 'all', if: "(atk.ranged && atk.attack && atk.weapon) || (atk.power && atk.harmful && rangedPower())" },
    ]),
    'pot.t4.potion-of-protection-from-poison': use([
      { op: 'dispel', of: 'poison', to: 'self', all: true },
      give('self', 'Potion of Protection from Poison', [{ q: 'immune', v: 'poison necrotic' }, { q: 'condImmune', v: 'poisoned' }]),
    ]),
    'pot.t4.potion-of-rage': self('Potion of Rage', [{ q: 'dmg', v: 2, if: 'atk.attack && atk.melee' }, { q: 'condImmune', v: 'frightened' }], [AP_NOW]),
    // Ignoring the Cover of smoke and Darkness would take Hidden from them (5.9), and with it the Advantage. So the potion alone reveals nobody within 18".
    'pot.t4.potion-of-superior-blindsight': use([{ op: 'grant', to: 'self', until: 'roundEnd', rule: {
      name: 'Potion of Superior Blindsight',
      mods: [
        { q: 'perception', type: 'sense', v: 18 },
        { q: 'ignoreBlind', v: 'all', if: 'dist(self, tgt) <= 18' },
        { q: 'ignoreCover', v: 'through veil dark', if: 'dist(self, tgt) <= 18' },
        // The Cover of an area of smoke is ignored, and that of Cover Terrain is not.
        { q: 'ignoreCover', v: 'area', if: "tgt.id >= 0 && dist(self, tgt) <= 18 && fn('potionHaze', self, tgt)" },
        { q: 'dmgAdv', if: "atk.attack && dist(self, tgt) <= 18 && (tgt.hiddenOrInvisible || fn('potionCover', self, tgt, 0))" },
      ],
      aura: [{ r: 18, who: 'enemy', los: false, mods: [{ q: 'stayHidden', if: "e('kind') == 'cover' && same(by, own) && fn('potionShrouded', own, self)" }] }],
    } }]),
    'pot.t4.potion-of-superior-darkvision': self('Potion of Superior Darkvision', [{ q: 'darkvision', v: 24 }]),
    'pot.t4.potion-of-superior-arcane-strikes': strikes('Potion of Superior Arcane Strikes', 5, 2),
    'pot.t4.potion-of-speed': self('Potion of Speed', [{ q: 'speed', v: 3 }], [AP_NOW]),
    'pot.t4.stone-salve': use(
      [{ op: 'uncond', to: 't0', c: ['immobilized', 'stunned', 'prone'] }, { op: 'heal', to: 't0', roll: '1d6' }],
      [PATIENT], { harmful: false },
    ),
  },
  rules: {
    'pot.t3.oil-of-keen-edge': rule('Oil of Keen Edge', [{ q: 'dmg', v: 2 }]),
    'pot.t4.oil-of-sharpness': rule('Oil of Sharpness', [{ q: 'dmg', v: 4 }]),
  },
} satisfies EffectFile;

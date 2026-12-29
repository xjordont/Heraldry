// Sorcerer and Druid (6.13, 3123 to 3236): the Talents and the Wild Shape Forms. What the class entries and packages say is in the parsed data.
import type { EffectFile, Op, ReactSpec, RuleSpec, Trigger } from '../../src/engine/types.ts';

/** The Blood Price is HP loss of rule 8.5. */
/** HP lost from Blood Price, beyond what Temporary HP absorbs (1582, Q4). */
const BLOOD = "e('ent') == 'rule.8-5' && amount > e('thp')";
/** "one enemy affected by that roll": one who has dodged is affected no longer (R-84). The custom op saves the one chosen as `$foe`. */
const ROLL_HITS = "fn('foesHit', self) > 0";
const pickFoe = (title: string, of: 'hit' | 'hurt' | 'roll' = 'hit'): Op => ({ op: 'custom', fn: 'pickFoe', a: { of, title } });
/** "Once for each Power you cast": a new casting has worked, its die is due, and it has been given. */
const RECAST: Trigger[] = [{ at: 'castDone', if: "e('ok') || e('trad') == 'sorcery'", do: [{ op: 'custom', fn: 'freshDie' }] }];
const DUE = "fn('dieDue', self) > 0";
const GIVEN: Op = { op: 'custom', fn: 'markDie' };

/** R-77: a flat bonus once for each attack or Power and each combatant, also when it rolls for one after the other. */
const FLAT_DUE = "fn('flatDue', tgt) > 0";
// The zone of a Power is the same casting: whom the casting has given the bonus, its zone gives it no more, and its zone gives it once (R-77).
const flatGiven: Trigger[] = [{ at: 'attackRolled', do: [{ op: 'custom', fn: 'markFlat', a: { k: 'rolled' } }] }, { at: 'castDone', do: [{ op: 'custom', fn: 'flatZones', a: { k: 'rolled' } }] }];

/** Blood Surge: so much HP, and as much damage of a type that the Sorcery deals. Burning Soul makes fire one of them. */
const surge = (n: number): Op[] => [
  { op: 'lose', to: 'self', roll: `${n}`, sure: 'reduce' },
  { op: 'if', if: "has(self, 'tal.sorcerer.burning-soul') && atk.type != 'fire'", then: [{ op: 'choose', title: 'Blood Surge: which damage type?', opts: [
    { label: 'The type of the Sorcery', do: [{ op: 'extra', to: '$foe', roll: `${n}` }] },
    { label: 'Fire (Burning Soul)', do: [{ op: 'extra', to: '$foe', roll: `${n}`, type: 'fire' }] },
  ] }], else: [{ op: 'extra', to: '$foe', roll: `${n}` }] },
];

const WILD = 'tal.druid.wild-shape';
/** Why a Druid cannot take a form now (3196). */
const MAY_SHAPE = `self.form != '${WILD}' && !self.used('act:unform') && !has(self, 'fx.class-6.ritual-cast')`;
/** `sz`: the Size of the form, 0 for S to 3 for H. Without room for it the action cannot be declared (633). */
const shape = (id: string, label: string, sz: number, apex = false) => ({
  id, name: `Wild Shape: ${label}`, cost: { ap: 0 },
  if: apex ? `${MAY_SHAPE} && has(self, 'tal.druid.great-shape') && self.x('pick:tal.druid.great-shape') == '${id}' && self.fits(${sz})` : `${MAY_SHAPE} && self.fits(${sz})`,
  do: [{ op: 'form', to: 'self', of: `${WILD}.${id}`, until: 'nextActEnd', ab: ['STR', 'SPI'], dice: '1 + (self.lvl >= 4)', rule: 'rule.6-13.wild-shape-forms' }] as Op[],
});
/** "after using Move to move at least so far in a straight line toward the target during the same activation". */
const charged = (inches: number): string => `run(self, tgt, 'act') >= ${inches}`;
const pushed = (d: number, when: string): Trigger => ({ at: 'attackDamaged', if: when, do: [{ op: 'push', to: 'tgt', d }] });

const rules: Record<string, RuleSpec> = {
  /* ------------------------------------------------------------ Sorcerer */
  'tal.sorcerer.blood-surge': { on: [{
    at: 'attackRolled', once: 'round', may: 'Blood Surge', if: `atk.trad == 'sorcery' && atk.damaging && fn('foesRolled', self) > 0`,
    do: [pickFoe('Blood Surge: which enemy takes it?', 'roll'), { op: 'choose', title: 'Blood Surge: how much HP do you lose?', opts: [1, 2, 3, 4, 5].map((n) => ({ label: `${n} HP`, if: `self.lvl >= ${n}`, do: surge(n) })) }],
  }] },
  'tal.sorcerer.channel-vitality': { on: [{ at: 'lostHp', if: `${BLOOD} && amount - e('thp') >= 2`, do: [{ op: 'nrg', to: 'self', n: 1 }] }] },
  // Asked once the Casting Check has failed for good, and before its Blood Price is counted.
  'tal.sorcerer.infernal-grace': { on: [{
    at: 'checkFailed', once: 'round', may: 'Infernal Grace: lose 2 HP less from this Blood Price', if: "kind == 'cast' && e('trad') == 'sorcery' && !atk.scroll",
    do: [{ op: 'grant', to: 'self', until: 'source', rule: { name: 'Infernal Grace', mods: [{ q: 'costBlood', v: -2 }] } }],
  }] },
  'tal.sorcerer.burning-soul': { mods: [{ q: 'dmg', v: 1, type: 'fire', if: `(atk.weapon || atk.trad == 'sorcery') && ${FLAT_DUE}` }], on: flatGiven },
  'tal.sorcerer.infernal-familiar': { acts: [{
    id: 'call', name: 'Infernal Familiar', cost: { ap: 2, nrg: 2 },
    if: "count('allies', self, 99, it.maker == self && it.x('from') == 'tal.sorcerer.infernal-familiar') == 0",
    target: [{ t: 'square', range: 6, if: "count('any', $sq, 0) == 0" }],
    do: [{ op: 'summon', key: 'mon.summon.infernal-imp', at: 't0', range: 6, act: 'nextRound' }],
  }] },
  'tal.sorcerer.volatile-gift': { on: [...RECAST, {
    at: 'attackRolled', once: 'source', if: `atk.trad == 'sorcery' && atk.crit && fn('foesRolled', self) > 0 && ${DUE}`,
    do: [pickFoe('Volatile Gift: which enemy takes the bonus die?', 'roll'), { op: 'extra', to: '$foe', roll: 'baseDie' }, GIVEN],
  }] },
  'tal.sorcerer.blood-vortex': { on: [{ at: 'lostHp', if: BLOOD, do: [{ op: 'lose', to: 'enemies(self, 3)', roll: '1', sure: 'reduce' }] }] },
  'tal.sorcerer.warp-step': { on: [{ at: 'lostHp', once: 'round', may: 'Warp Step', if: `${BLOOD} && self.hp > 0`, do: [{ op: 'teleport', who: 'self', d: 2, los: true }] }] },
  'tal.sorcerer.cataclysmic-pulse': { on: [{
    at: 'resolved', once: 'act', may: 'Cataclysmic Pulse: 1d6 fire damage round one enemy damaged', if: "self.acting && atk.trad == 'sorcery' && fn('foesHurt', self) > 0",
    do: [
      pickFoe('Cataclysmic Pulse: around which enemy?', 'hurt'),
      { op: 'damage', to: 'enemies(sq:$foe, 3, !in($foe, it))', roll: '1d6', type: 'fire', sep: false },
    ],
  }] },
  // The NRG is taken at once, because nothing is gained by waiting, but not while there is no room for it: then the use is kept.
  'tal.sorcerer.living-conduit': {
    mods: [{ q: 'hpMax', v: 4 }, { q: 'nrgMax', v: 4 }],
    on: [{ at: 'lostHp', once: 'round', if: `((${BLOOD}) || e('ent') == 'tal.sorcerer.blood-surge') && fn('nrgRoom', self)`, do: [{ op: 'nrg', to: 'self', n: 1 }] }],
  },
  'tal.sorcerer.searing-blood': { reacts: [{
    id: 'cast', name: 'Searing Blood', on: 'blood', cost: { ap: 1 }, protects: 'none', if: "!atk.tag('searing') && (knows(self, 'sorcery', 0) || knows(self, 'sorcery', 1))",
    do: [{ op: 'cast', with: "e('trad') == 'sorcery' && e('tier') <= 1", ap: 0, tag: 'searing', mods: [{ q: 'dmg', v: 3, if: 'atk.damaging' }] }],
  } as ReactSpec] },

  /* --------------------------------------------------------------- Druid */
  'tal.druid.wild-shape': {
    on: [{ at: 'castDeclared', if: "e('trad') == 'druidic' && e('tier') >= 1", do: [{ op: 'grant', to: 'self', rule: 'fx.class-6.ritual-cast', until: 'curActEnd' }] }],
    acts: [
      shape('wolf', 'Wolf', 1), shape('boar', 'Boar', 1), shape('great-eagle', 'Great Eagle', 2), shape('lynx', 'Lynx', 0),
      shape('bear', 'Bear', 1, true), shape('stag', 'Stag', 1, true), shape('lion', 'Lion', 1, true),
      { id: 'end', name: 'End Wild Shape', cost: { ap: 0 }, if: `self.form == '${WILD}'`, do: [{ op: 'revoke', to: 'self', rule: 'form' }] },
    ],
  },
  'fx.class-6.ritual-cast': { name: 'Ritual cast' },
  // 3217 to 3225: what a form forbids. Its numbers, attack, dice, and ability come with the op `form`. `noPower` is there for the Powers and scrolls that are Reactions.
  'rule.6-13.wild-shape-forms': {
    name: 'Wild Shape Form',
    mods: [{ q: 'gearOff', v: 'chest shield hands' }, { q: 'noPower' }, { q: 'noUse', v: 'power scroll item bandage gear block parry' }],
    on: [{ at: 'zeroAfter', do: [{ op: 'revoke', to: 'self', rule: 'form' }] }],
  },
  'tal.druid.verdant-ward': { reacts: [{
    id: 'ward', name: 'Verdant Ward', on: ['declare', 'cast', 'use'], cost: { ap: 2 }, protects: 'choose', who: 'ally',
    if: 'atk.damaging && atk.at(tgt) && dist(self, tgt) <= 12', effect: { k: 'reduce', roll: '8' },
  }] },
  'tal.druid.thornwhip': { acts: [{
    id: 'lash', name: 'Thornwhip', cost: { ap: 1, nrg: 1 }, limit: 'act', harmful: true, target: [{ t: 'unit', who: 'enemy', range: 8 }],
    do: [
      { op: 'damage', to: 'tgt', roll: '1d6 + SPI', type: 'piercing' },
      { op: 'if', if: 'tgt.hp > 0', then: [{ op: 'may', label: 'Pull them 2" toward you', do: [{ op: 'pull', to: 'tgt', d: 2 }] }] },
    ],
  }] },
  // R-77: once for a casting and each who is healed, not once for each roll.
  'tal.druid.natures-recovery': {
    mods: [{ q: 'heal', v: 3, if: "atk.trad == 'druidic' && fn('healDue', tgt) > 0" }],
    on: [{ at: 'healed', who: 'any', if: "atk.trad == 'druidic' && by == self", do: [{ op: 'custom', fn: 'markFlat', a: { k: 'healed' } }] }],
  },
  'tal.druid.stormcaller': { on: [...RECAST, {
    at: 'attackRolled', once: 'source', if: `atk.trad == 'druidic' && atk.damaging && ${ROLL_HITS} && ${DUE}`,
    do: [pickFoe('Stormcaller: which enemy takes 1d8 more?'), { op: 'extra', to: '$foe', roll: '1d8' }, GIVEN],
  }] },
  // R-85: Beast Summons of the Druid, Animal Companions that belong to the Druid, and a Beast while a Power of the Druid directs its activation.
  'tal.druid.packspeaker': { aura: [{ r: 6, who: 'any', if: "(self.maker == own && (self.summon || self.companion)) || (self.beast && self.acting && fn('directs', own, self))", mods: [{ q: 'dmg', v: 2, if: 'atk.attack' }, { q: 'speed', v: 1 }] }] },
  'tal.druid.barkskin': { acts: [{
    id: 'bark', name: 'Barkskin', cost: { ap: 1 }, if: `self.form != '${WILD}'`,
    do: [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'Barkskin', mods: [{ q: 'av', v: 1 }] } }, { op: 'thp', to: 'self', n: 5 }],
  }] },
  'tal.druid.rootsnare': { acts: [{
    id: 'snare', name: 'Rootsnare', cost: { ap: 1, nrg: 1 }, harmful: true, target: [{ t: 'unit', who: 'enemy', range: 8 }],
    do: [{ op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }],
  }] },
  'tal.druid.great-shape': { mods: [{ q: 'av', v: 1, if: `self.form == '${WILD}'` }] },
  'tal.druid.wrath-of-the-wild': { mods: [
    { q: 'costNrg', v: -1, min: 1, if: "e('kind') == 'power' && e('tier') >= 1 && e('trad') == 'druidic' && e('damaging')" },
    { q: 'dmg', v: 3, if: `atk.trad == 'druidic' && atk.tier >= 1 && ${FLAT_DUE}` },
  ], on: flatGiven },
  'tal.druid.circle-renewal': { on: [{
    at: 'castDone', may: 'Circle Renewal', cost: { ap: 1, nrg: 3 }, if: "e('ok') && e('trad') == 'druidic' && self.acting",
    do: [{ op: 'thp', to: 'alliesOrSelf(self, 6)', n: 5 }],
  }] },

  /* ---------------------------------------------------- Wild Shape Forms */
  'tal.druid.wild-shape.wolf': { mods: [{ q: 'dmg', v: 2, type: 'piercing', if: "atk.attack && !atk.weapon && count('any', tgt, adj, ally(self, it) && it != self && it.hp > 0) > 0" }] },
  'tal.druid.wild-shape.boar': { on: [pushed(1, `!atk.weapon && ${charged(3)}`)] },
  // The Great Eagle has no rule of its own: to ignore ground terrain and pass over others is what any flying Move does (4.4.2).
  'tal.druid.wild-shape.lynx': { mods: [{ q: 'hideDist', v: 0, if: 'cover(self, by)' }, { q: 'ignoreTerrain' }, { q: 'ignoreTerrain', v: 'slippery' }] },
  'tal.druid.wild-shape.bear': {
    mods: [{ q: 'noForced' }],
    on: [{ at: 'attackDamaged', if: '!atk.weapon && tgt.hp > 0', do: [{ op: 'check', who: 'tgt', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'prone' }] }] }],
  },
  'tal.druid.wild-shape.stag': { mods: [{ q: 'baseDice', v: 1, if: `atk.attack && !atk.weapon && ${charged(4)}` }], on: [pushed(2, `!atk.weapon && ${charged(4)}`)] },
  'tal.druid.wild-shape.lion': {
    mods: [{ q: 'dmgAdv', once: 'act', if: 'self.acting && atk.attack && !atk.weapon' }],
    // After the attack, so that whoever has fallen is out of the way.
    on: [{ at: 'attackDone', if: "!atk.weapon && e('zero')", do: [{ op: 'shift', who: 'self', d: 2, may: true }] }],
  },
};

export default {
  batch: 'class-6',
  source: '3190-3303',
  rules,
  numbers: {
    'tal.sorcerer.blood-surge': '1 to 5: "up to your current Level, to a maximum of 5 HP", one option for each amount.',
    'tal.sorcerer.blood-vortex': '"loses 1 HP".',
    'tal.sorcerer.infernal-familiar': '99 and 0 in the queries are any distance and the same square.',
    'tal.druid.wild-shape': 'The two base dice from Level 4 are in the Wild Shape Rules (3218), which this Talent sends to. 0 to 2 in fits() are the Sizes S, M, and L of the forms (3230 to 3236).',
  },
} satisfies EffectFile;

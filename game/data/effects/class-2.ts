// Rogue and Assassin, with their packages and Class Talents (2820 to 2890). The class statistics and the packages are
// in the generated data, and need no spec.
import type { EffectFile, Mod, Op, ReactSpec, RuleSpec, Trigger } from '../../src/engine/types.ts';

/** Marks that live for one attack, and the mark of Marked for Death. */
const STAB = 'fx.class-2.backstab', MARK = 'fx.class-2.marked', STRUCK = 'fx.class-2.struck', COUP = 'fx.class-2.coup', NOTED = 'fx.class-2.noted', DEATH = 'fx.class-2.death-mark', AMBUSH = 'fx.class-2.ambush';
/** A mark on the holder for the attack at hand. */
const now = (rule: string): Op => ({ op: 'grant', to: 'self', rule, until: 'source' });
/** Counts as this activation's first such attack: `first('act', k)` is false from here on. */
const spent = (k: string): Op => ({ op: 'custom', fn: 'spendAct', a: { k } });
/** "+3 damage" against one target: a mod, and in a shared roll (a Sweep, R-16) an addition for each target for whom it is true. */
const most = (v: number | string, when: string): Mod => ({ q: 'dmg', v, if: `${when} && atk.targets < 2` });
const each = (roll: string, when: string): Trigger => ({ at: 'attackRolled', if: 'atk.weapon && atk.targets > 1', do: [{ op: 'extra', to: 'targets', roll, if: when }] });
/** Whom Backstab works against (2837). `x` is that enemy. */
const open = (x: string): string => `(${x}.prone || ${x}.weakened || allyOn(self, ${x}) || !los(${x}, self))`;
const melee = 'atk.weapon && atk.melee && self.acting';
const swing = 'atk.weapon && self.acting';
const FAR = '99 is any distance: the targets of the attack are picked out by the filter.';

const OPPORTUNIST: ReactSpec = {
  id: 'strike', name: 'Opportunist', on: 'declare', cost: { ap: 1 }, limit: 'round', protects: 'none',
  commit: { at: 'condGained', who: 'enemy', within: 'adj', if: "cname == 'blinded' || cname == 'burning' || cname == 'frightened' || cname == 'immobilized' || cname == 'poisoned' || cname == 'prone' || cname == 'slowed' || cname == 'stunned'" },
  do: [{ op: 'attack', who: 'self', at: 'tgt', how: 'melee', adv: true }],
};

/** After the Shift of Leap from Shadows, which keeps Hidden: the usual check waits for the next action or movement, by anyone. */
const UNSEEN = 'fx.class-2.unseen';
const unseen: RuleSpec = {
  name: 'Unseen',
  mods: [{ q: 'stayHidden', if: "e('kind') != 'attack' && e('kind') != 'invisible'" }],
  on: [
    { at: 'actionDone', who: 'any', if: "e('ent') != 'tal.assassin.shadow-jump' && e('ent') != 'tal.rogue.leap-from-shadows'", do: [{ op: 'revoke', to: 'self', rule: UNSEEN }] },
    { at: 'moveStart', who: 'ally', do: [{ op: 'revoke', to: 'self', rule: UNSEEN }] },
    { at: 'moveStart', who: 'enemy', do: [{ op: 'revoke', to: 'self', rule: UNSEEN }] },
  ],
};

/** After Shadow Jump: Hidden however close an enemy is, until the next action of their own has finished, or the activation ends (RC532 2946). */
const ARRIVED = 'fx.class-2.arrived';
const arrived: RuleSpec = {
  name: 'Shadow Jump',
  mods: [{ q: 'stayHidden', if: "e('kind') != 'attack' && e('kind') != 'invisible'" }],
  on: [{ at: 'actionDone', if: "e('ent') != 'tal.assassin.shadow-jump'", do: [{ op: 'revoke', to: 'self', rule: ARRIVED }, { op: 'custom', fn: 'class2.look' }] }],
};

/** The caltrop marker: the first enemy within 2" of it. */
const CALTROPS: RuleSpec = {
  on: [{ at: 'enters', who: 'enemy', inside: true, do: [{ op: 'damage', to: 'it', roll: '1d6', type: 'piercing' }, { op: 'cond', to: 'it', c: 'slowed' }, { op: 'endZone' }] }],
};

export default {
  batch: 'class-2',
  source: '2887-2957',
  numbers: {
    'tal.rogue.backstab': FAR, 'tal.assassin.marked-for-death': FAR, 'tal.assassin.death-mark': FAR,
    'tal.assassin.coup-de-grace': `${FAR} 25% of Max HP is one fourth of it: HP times 4 is compared with Max HP.`,
  },
  rules: {
    // The bonus shows before the attack is declared, and then holds for that one attack, hit or not (R-68).
    'tal.rogue.backstab': {
      mods: [most('max(0, self.DEX)', `${melee} && enemy(self, tgt) && ${open('tgt')} && (has(self, '${STAB}') || first('act', 'backstab'))`)],
      on: [{ at: 'attackDeclared', if: `${melee} && first('act', 'backstab') && count('enemies', self, 99, in(atk.tg, it) && ${open('it')}) > 0`, do: [now(STAB), spent('backstab')] }, each('max(0, self.DEX)', `has(self, '${STAB}') && enemy(self, tgt) && ${open('tgt')}`)],
    },
    [STAB]: { name: 'Backstab' },
    [UNSEEN]: unseen,
    [ARRIVED]: arrived,
    'tal.rogue.quick-step': {
      mods: [{ q: 'custom', v: 4, if: "e('k') == 'shiftAction'" }],
      on: [{ at: 'actionDone', if: "e('kind') == 'hide' && e('ok')", do: [{ op: 'shift', who: 'self', d: 4, may: true }] }],
    },
    'tal.rogue.evasion': { reacts: [{ id: 'reroll', name: 'Evasion', with: 'dodge', cost: { ap: 1 }, effect: { k: 'reroll' } }] },
    'tal.rogue.pickpocket': {
      // It does not end Hidden, though it is done to an enemy.
      mods: [{ q: 'stayHidden', if: "e('kind') == 'attack' && atk.ent == 'tal.rogue.pickpocket'" }],
      acts: [{
        id: 'steal', name: 'Pickpocket', cost: { ap: 1 }, limit: 'round', harmful: true,
        // Any visible enemy. Monsters and Summons carry nothing to steal (R-19), and the Shift comes whatever the target.
        target: [{ t: 'unit', who: 'enemy', range: 3 }],
        do: [{ op: 'check', who: 'self', ab: 'DEX', adv: 'self.hidden', pass: [{ op: 'each', of: 't0', do: [{ op: 'custom', fn: 'pickpocket' }] }, { op: 'shift', who: 'self', d: 2, may: true }] }],
      }],
    },
    'tal.rogue.throw-sand': {
      acts: [{ id: 'throw', name: 'Throw Sand', cost: { ap: 1 }, limit: 'round', harmful: true, target: [{ t: 'unit', who: 'other', range: 2 }], do: [{ op: 'check', who: 'self', ab: 'DEX', pass: [{ op: 'cond', to: 't0', c: 'blinded' }] }] }],
    },
    'tal.rogue.fade-from-sight': {
      on: [{ at: 'actionDone', if: "(e('kind') == 'move' || e('kind') == 'shift' || e('kind') == 'interact') && self.acting && !self.hidden && canHide(self)", once: 'act', may: 'Fade from Sight: Hide', do: [{ op: 'hide', who: 'self' }] }],
    },
    'tal.rogue.opportunist': { reacts: [OPPORTUNIST] },
    'tal.rogue.scatter-caltrops': {
      acts: [{
        id: 'scatter', name: 'Scatter Caltrops', cost: { ap: 1 }, harmful: false,
        target: [{ t: 'point', range: 'melee' }],
        do: [{ op: 'endZone', zone: 'mine' }, { op: 'zone', at: 't0', shape: { aura: 2 }, name: 'Caltrops', until: 'adventure', rule: CALTROPS }],
      }],
    },
    'tal.rogue.ghost': { mods: [{ q: 'hideAnywhere', v: 'cover', if: "nearTerrain(self, 'cover impassable blocking', 2)" }] },
    'tal.rogue.impossible-fortune': { mods: [{ q: 'luckMax', v: 3 }] },
    'tal.rogue.leap-from-shadows': {
      acts: [{
        id: 'leap', name: 'Leap from Shadows', cost: { ap: 1 }, limit: 'round', if: 'self.hidden',
        do: [
          { op: 'grant', to: 'self', rule: UNSEEN },
          { op: 'shift', who: 'self', d: 8 },
          { op: 'attack', who: 'self', at: 'choose', how: 'weapon', mods: [{ q: 'maxDie', v: 1 }] },
        ],
      }],
    },

    'tal.assassin.marked-for-death': {
      mods: [most(3, `${swing} && has(tgt, '${MARK}', self) && (has(self, '${STRUCK}') || first('act', 'marked'))`)],
      on: [
        { at: 'attackDeclared', if: `${swing} && first('act', 'marked') && count('enemies', self, 99, in(atk.tg, it) && has(it, '${MARK}', self)) > 0`, do: [now(STRUCK), spent('marked')] },
        each('3', `has(self, '${STRUCK}') && has(tgt, '${MARK}', self)`),
        { at: 'zeroAfter', do: [{ op: 'revoke', to: 'all()', rule: MARK, own: true }] },
      ],
      acts: [{
        id: 'mark', name: 'Marked for Death', cost: { ap: 0 }, limit: 'act', harmful: false,
        target: [{ t: 'unit', who: 'enemy', range: 12 }],
        do: [{ op: 'revoke', to: 'all()', rule: MARK, own: true }, { op: 'grant', to: 't0', rule: MARK, until: 'adventure' }],
      }],
    },
    // The mark leaves with a target that leaves play.
    [MARK]: { name: 'Marked for Death', on: [{ at: 'removed', do: [{ op: 'revoke', to: 'self', rule: MARK }] }, { at: 'died', do: [{ op: 'revoke', to: 'self', rule: MARK }] }] },
    [STRUCK]: { name: 'Marked for Death' },
    'tal.assassin.poison-hand': { mods: [{ q: 'custom', v: 3, if: "e('k') == 'venom'" }] },
    'tal.assassin.vanish': { acts: [{ id: 'vanish', name: 'Vanish', cost: { ap: 0 }, limit: 'act', harmful: false, if: '!self.hidden && canHide(self)', do: [{ op: 'hide', who: 'self' }] }] },
    'tal.assassin.heartseeker': {
      mods: [{ q: 'dmg', v: 3, if: 'atk.weapon && atk.hiddenAtStart' }, { q: 'ignoreCover', if: 'atk.weapon && atk.hiddenAtStart' }],
    },
    'tal.assassin.silent-killer': {
      on: [{
        at: 'attackDamaged', if: "e('zero') && enemy(self, tgt) && atk.hiddenAtStart", once: 'source',
        do: [{ op: 'check', who: 'self', ab: 'DEX', pass: [{ op: 'grant', to: 'self', until: 'source', rule: { name: 'Silent Killer', mods: [{ q: 'stayHidden', if: "e('kind') == 'attack'" }] } }] }],
      }],
    },
    // Who is below 25% is settled when the attack is declared. Before that, the preview reads their HP as it is.
    'tal.assassin.coup-de-grace': {
      mods: [most(6, `atk.weapon && (has(tgt, '${COUP}', self) || (!has(self, '${NOTED}') && tgt.hp * 4 < tgt.maxHp))`)],
      on: [{ at: 'attackDeclared', if: 'atk.weapon', do: [now(NOTED), { op: 'grant', to: 'enemies(self, 99, in(atk.tg, it) && it.hp * 4 < it.maxHp)', rule: COUP, until: 'source' }] }, each('6', `has(tgt, '${COUP}', self)`)],
    },
    [COUP]: { name: 'Coup de Grace', stack: true },
    [NOTED]: { name: 'Coup de Grace' },
    'tal.assassin.shadow-jump': {
      acts: [{
        id: 'jump', name: 'Shadow Jump', cost: { ap: 1 }, limit: 'act', harmful: false, if: 'self.hidden',
        target: [{ t: 'square', range: 8, if: "terrain($sq, 'cover')" }],
        do: [
          // The usual check comes after the next action, or at the end of this activation.
          { op: 'grant', to: 'self', until: 'curActEnd', rule: ARRIVED },
          { op: 'teleport', who: 'self', d: 8, to: 't0' },
        ],
      }],
    },
    // The move and the attack are one button, so that the move comes immediately before the attack and never without one.
    'tal.assassin.cloak-killer': {
      acts: [{
        id: 'stalk', name: 'Cloak Killer', cost: { ap: 1 }, limit: 'act', if: "self.hidden && self.used('act:attacks') == 0",
        do: [
          { op: 'grant', to: 'self', until: 'source', rule: { name: 'Cloak Killer', mods: [{ q: 'stayHidden', if: "e('kind') != 'attack' && e('kind') != 'invisible'" }] } },
          { op: 'move', who: 'self', d: 3 },
          { op: 'attack', who: 'self', at: 'choose', how: 'weapon' },
        ],
      }],
    },
    // The first attack against the marked target in an activation: without Hidden, nothing comes of it.
    'tal.assassin.death-mark': {
      mods: [
        { q: 'ignoreAv', if: `${swing} && has(tgt, '${MARK}', self) && (has(self, '${DEATH}') || (self.hidden && first('act', 'deathmark')))` },
        { q: 'maxDie', v: 1, if: `${swing} && has(tgt, '${MARK}', self) && (has(self, '${DEATH}') || (self.hidden && first('act', 'deathmark')))` },
      ],
      on: [
        { at: 'attackDeclared', if: `${swing} && self.hidden && first('act', 'deathmark') && count('enemies', self, 99, in(atk.tg, it) && has(it, '${MARK}', self)) > 0`, do: [now(DEATH)] },
        { at: 'attackDeclared', if: `${swing} && count('enemies', self, 99, in(atk.tg, it) && has(it, '${MARK}', self)) > 0`, do: [spent('deathmark')] },
      ],
    },
    [DEATH]: { name: 'Death Mark' },
    // The first weapon attack of the activation: without Hidden, the bonus is lost (R-68).
    'tal.assassin.perfect-ambush': {
      mods: [{ q: 'dmg', v: 5, if: `${swing} && (has(self, '${AMBUSH}') || (self.hidden && first('act', 'ambush')))` }],
      on: [
        { at: 'attackDeclared', if: `${swing} && self.hidden && first('act', 'ambush')`, do: [now(AMBUSH)] },
        { at: 'attackDeclared', if: swing, do: [spent('ambush')] },
      ],
    },
    [AMBUSH]: { name: 'Perfect Ambush' },
    'tal.assassin.black-formula': { mods: [{ q: 'custom', if: "e('k') == 'poisonExplodes'" }, { q: 'custom', if: "e('k') == 'poisonOnes'" }] },
  },
} satisfies EffectFile;

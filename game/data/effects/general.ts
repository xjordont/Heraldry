// General Talents (6.12). Who may choose which one is the work of Hero creation (src/setup/create.ts).
import type { EffectFile, Expr, Mod, RuleSpec, Trigger } from '../../src/engine/types.ts';

const bump = (when: string): RuleSpec => ({ mods: [{ q: 'bumpDie', v: 1, if: when }] });
const HEAVY = "atk.weapon && atk.twoHanded && atk.ab == 'STR'";
const PICK = "self.x('pick:gen.weapon-specialist')";
/** 2628: the one category that was chosen. */
const SPECIAL = ['slashing', 'blunt', 'piercing'].map((t) => `(${PICK} == '${t}' && atk.melee && atk.hasType('${t}'))`).concat(`(${PICK} == 'thrown' && atk.trait('thrown'))`, `(${PICK} == 'ranged' && atk.trait('ranged'))`).join(' || ');
/** "When one ally ... makes a weapon attack": one more die or 1 more damage, for that attack alone. The holder may keep it for a later one in the round (R-159). */
const boost = (name: string, may: string, if_: Expr, mod: Mod): Trigger => ({ at: 'attackDeclared', who: 'ally', within: 6, once: 'round', may: `${name}: ${may}`, if: if_, do: [{ op: 'grant', to: 'it', until: 'source', rule: { name, mods: [mod] } }] });
/** 2663: caused by the Power that was resisted. */
const RESISTED = "by.id == v('c') && fn('generalPower', e('ent')) == v('p')";
const lowDie: RuleSpec['reacts'] = [{ id: 'reroll', name: 'Conviction', on: 'declare', cost: { ap: 1 }, protects: 'none', if: 'same(by, self) && atk.attack && atk.damaging', commit: 'baseOne' }];

export default {
  batch: 'general',
  source: '2668-2736',
  rules: {
    /* ---------------------------------------------------------------- STR */
    'gen.bulwark': { mods: [{ q: 'hpMax', v: 4, if: 'self.metalChest' }] },
    'gen.crusher': bump("atk.melee && atk.weapon && atk.hasType('blunt')"),
    'gen.firm-stance': { reacts: [{ id: 'stance', name: 'Firm Stance', on: 'declare', cost: { ap: 1 }, protects: 'self', commit: { at: 'force', if: "e('ent') != 'act.push' && e('ent') != 'act.trip'" } }] },
    // R-153: any Push that the holder causes, by the action, a weapon, or a Power.
    'gen.vicious': {
      mods: [{ q: 'dmg', v: 2, if: 'atk.melee && atk.weapon && (tgt.prone || tgt.stunned)' }],
      on: [{ at: 'collided', who: 'any', if: "same(by, self) && e('how') == 'push'", do: [{ op: 'lose', to: 'it', roll: '1' }] }],
    },
    'gen.shield-master': { mods: [{ q: 'shieldAv', v: 1, if: 'self.shield' }] },
    // Its trigger is the damage, so its AP and its use are only committed until then (R-154).
    'gen.counter-attack': {
      reacts: [{
        id: 'counter', name: 'Counter Attack', on: 'declare', cost: { ap: 1 }, limit: 'round', protects: 'none', commit: 'damaged', after: true,
        if: 'atk.attack && atk.weapon && atk.melee && atk.at(self) && enemy(self, by) && inReach(self, by)',
        do: [{ op: 'attack', who: 'self', at: 'by', how: 'melee', with: 'atk.weapon', chain: false, mods: [{ q: 'barRx', v: 'block' }] }],
      }],
    },
    'gen.heavy-strike': { acts: [{ id: 'strike', name: 'Heavy Strike', cost: { ap: 2 }, target: [{ t: 'unit', who: 'enemy', attack: { how: 'melee', with: HEAVY } }], do: [{ op: 'attack', who: 'self', at: 't0', how: 'melee', with: HEAVY, mods: [{ q: 'baseDice', v: 1 }] }] }] },
    'gen.headlong-rush': { mods: [{ q: 'baseDice', v: 1, once: 'act', may: 'Headlong Rush: one more base damage die', if: "self.acting && atk.melee && atk.weapon && run(self, tgt, 'act') >= 4" }] },
    'gen.topple': {
      on: [{
        at: 'attackDone', if: `self.acting && atk.melee && ${HEAVY} && count('enemies', self, 99, it.hp > 0 && atk.dealtTo(it) > 0) > 0`, may: 'Topple [1 AP]', cost: { ap: 1 },
        do: [{ op: 'pickUnits', from: { t: 'unit', who: 'enemy', range: 'global', if: 'tgt.hp > 0 && atk.dealtTo(tgt) > 0' }, as: 'down', title: 'Topple: who becomes Prone?' }, { op: 'cond', to: '$down', c: 'prone' }],
      }],
    },
    'gen.weapon-specialist': { mods: [{ q: 'dmg', v: 2, once: 'act', if: `self.acting && atk.weapon && (${SPECIAL})` }] },

    /* ---------------------------------------------------------------- DEX */
    'gen.acrobatic': { mods: [{ q: 'condImmune', v: 'immobilized' }, { q: 'climbFree', v: 'cheap' }, { q: 'standCost', v: -1 }] },
    'gen.fleet': { mods: [{ q: 'speed', v: 2 }] },
    'gen.keen-shot': bump("atk.ranged && atk.weapon && atk.hasType('piercing')"),
    'gen.finesse-strike': bump("atk.melee && atk.weapon && atk.trait('finesse')"),
    'gen.skirmisher': { reacts: [{ id: 'skirmish', name: 'Skirmisher', on: 'declare', cost: { ap: 1 }, protects: 'none', commit: 'attackCrit', after: true, if: 'same(by, self) && atk.attack && atk.weapon', do: [{ op: 'shift', who: 'self', d: 2, may: true }] }] },
    'gen.tumble': { mods: [{ q: 'custom', v: 2, if: "e('k') == 'shiftAction'" }, { q: 'moveThrough', if: "e('how') == 'shift' && e('act')" }] },
    'gen.camouflage': {
      mods: [{ q: 'hideDist', v: 0, if: "terrain(self, 'cover difficult')" }],
      on: [{ at: 'moveEnd', once: 'act', if: "self.acting && e('act') && kind != 'shift' && (e('difficult') > 0 || e('cover') > 0)", may: 'Camouflage: Shift 1"', do: [{ op: 'shift', who: 'self', d: 1 }] }],
    },
    'gen.marksman': { mods: [{ q: 'noDis', v: 'cover', if: 'atk.ranged && atk.weapon && dist(self, tgt) <= 12' }] },
    'gen.dodge-roll': {
      on: [
        { at: 'dodged', after: true, if: 'atk.attack && atk.weapon && atk.melee', do: [{ op: 'shift', who: 'self', d: 3, may: true }] },
        { at: 'dodged', after: true, if: '!(atk.attack && atk.weapon && atk.melee)', do: [{ op: 'shift', who: 'self', d: 2, may: true }] },
      ],
    },
    // R-158: at the start of the activation, those who see the Hero are marked. Who is not marked did not have LOS.
    'gen.surprise-attack': {
      on: [{ at: 'actStart', do: [{ op: 'grant', to: 'enemies(self, 99, los(it, self))', until: 'curActEnd', rule: 'fx.general.saw' }] }],
      mods: [{ q: 'dmg', v: 2, if: "self.acting && atk.attack && enemy(self, tgt) && !has(tgt, 'fx.general.saw', self)" }],
    },
    'fx.general.saw': { name: 'Had the attacker in sight' },

    /* ---------------------------------------------------------------- INT */
    // R-26: every player knows where a Hidden combatant stands, so the second sentence is one Spot for 0 AP in each of their activations.
    'gen.observant': { mods: [{ q: 'checkAdv', if: "kind == 'spot'" }, { q: 'costAp', v: -1, min: 0, once: 'act', if: "self.acting && e('kind') == 'spot'" }] },
    'gen.field-scholar': { mods: [{ q: 'checkAdv', if: "ab == 'INT' && (about('objective') || fn('generalScores', e('oid'), 1) || about('monster') || about('hazard') || resists('hazard') || by.monster)" }] },
    'gen.tutelage': { on: [boost('Tutelage', 'one more base damage die for this Hireling', "fn('generalMine', it, self) && atk.weapon", { q: 'baseDice', v: 1 })] },
    'gen.tactician': { mods: [{ q: 'custom', v: 1, if: "e('k') == 'init'" }] },
    'gen.knowledge': { mods: [{ q: 'cast', v: 2, if: 'atk.power && atk.tier <= 1' }] },
    'gen.savvy': { on: [{ at: 'checkFailed', once: 'round', if: "kind == 'interact' && e('nat') != 1 && !about('objective') && !fn('generalScores', e('oid')) && !about('chest') && !about('wound') && !about('beast') && !about('monster')", may: 'Savvy: ignore the consequences of this failure', do: [{ op: 'pardon' }] }] },
    'gen.explorer': { aura: [{ name: 'Explorer', r: 6, who: 'ally', mods: [{ q: 'check', v: 2, if: "kind == 'interact'" }] }] },
    'gen.combat-assessment': { on: [boost('Combat Assessment', '+1 damage for this attack', 'atk.weapon && los(self, it)', { q: 'dmg', v: 1 })] },
    'gen.sharp-mind': {
      acts: [{
        id: 'focus', name: 'Sharp Mind', cost: { ap: 0, nrg: 1 }, limit: 'act', if: 'self.acting', harmful: false,
        do: [{ op: 'grant', to: 'self', until: 'curActEnd', rule: { name: 'Sharp Mind', mods: [{ q: 'costAp', v: -1, min: 1, if: "e('kind') == 'power'" }], on: [{ at: 'castDeclared', do: [{ op: 'revoke', to: 'self', rule: 'Sharp Mind' }] }] } }],
      }],
    },
    'gen.channel-energy': { acts: [{ id: 'channel', name: 'Channel Energy', cost: { ap: 2 }, limit: 'round', harmful: false, do: [{ op: 'nrg', to: 'self', n: 2 }] }] },

    /* ---------------------------------------------------------------- SPI */
    'gen.conviction': { reacts: lowDie },
    'gen.courageous': {
      mods: [{ q: 'condImmune', v: 'frightened' }],
      on: [{ at: 'actStart', who: 'ally', within: 6, once: 'round', may: 'Courageous: +1" Speed for this ally', do: [{ op: 'grant', to: 'it', until: 'curActEnd', rule: { name: 'Courageous', mods: [{ q: 'speed', v: 1 }] } }] }],
    },
    'gen.guiding-presence': { aura: [{ name: 'Guiding Presence', r: 6, who: 'ally', mods: [{ q: 'check', v: 1, if: "ab == 'SPI'" }] }] },
    'gen.inner-light': { mods: [{ q: 'light', v: 3 }, { q: 'hpMax', v: 3 }] },
    'gen.indomitable-spirit': {
      on: [{ at: 'checkRolled', once: 'round', if: "ab == 'SPI' && !e('r')", may: 'Indomitable Spirit: reroll', do: [{ op: 'grant', to: 'self', until: 'curActEnd', rule: 'fx.general.rallying' }, { op: 'reroll' }] }],
    },
    'fx.general.rallying': {
      name: 'Rallying',
      on: [
        { at: 'checkPassed', do: [{ op: 'uncond', to: 'self', c: 'frightened' }, { op: 'revoke', to: 'self', rule: 'fx.general.rallying' }] },
        { at: 'checkFailed', do: [{ op: 'revoke', to: 'self', rule: 'fx.general.rallying' }] },
      ],
    },
    // 'cast': the trigger is the declaration, so it is answered before the Casting Check (5285), with damage or without.
    // What the Power leaves behind, such as a zone, is still caused by it, until the same caster declares that Power again.
    'gen.resist-power': { reacts: [{ id: 'resist', name: 'Resist Power', on: 'cast', cost: { ap: 1, nrg: 3 }, protects: 'choose', who: 'allyOrSelf', if: "atk.power && dist(self, tgt) <= 6 && in(atk.aff, tgt) && (atk.causes('condition') || atk.causes('force'))", effect: { k: 'ward' }, do: [{ op: 'grant', to: 'tgt', until: 'adventure', v: { p: "fn('generalPower', trig.ent)", c: 'by.id' }, rule: 'fx.general.resisted' }] }] },
    'fx.general.resisted': {
      name: 'Resist Power', stack: true,
      mods: [{ q: 'condImmune', v: 'bleeding blinded burning cursed frightened immobilized poisoned prone silenced sleeping slowed stunned weakened', if: RESISTED }, { q: 'noForced', if: RESISTED }],
      on: [{ at: 'castDeclared', who: 'any', if: "it.id == v('c') && fn('generalPower', kind) == v('p')", do: [{ op: 'revoke', to: 'self', rule: 'fx.general.resisted' }] }],
    },
    'gen.stoicism': { mods: [{ q: 'checkAdv', if: "resists('frightened')" }, { q: 'reduce', v: 2, type: 'psychic', once: 'round' }] },
    'gen.intercessor': { reacts: [{ id: 'intercede', name: 'Intercessor', on: 'redirect', cost: { ap: 1 }, protects: 'choose', who: 'ally', if: 'dist(self, tgt) <= 2 && sees(self, by)', effect: { k: 'redirect', to: 'self', legal: true }, do: [{ op: 'grant', to: 'self', until: 'source', rule: { name: 'Intercessor', mods: [{ q: 'reduce', v: 2 }] } }] }] },
    'gen.inspiration': {
      acts: [{
        id: 'inspire', name: 'Inspiration', cost: { ap: 2 }, harmful: false, target: [{ t: 'unit', who: 'ally', range: 6 }],
        do: [{ op: 'shift', who: 't0', d: 2, may: true }, { op: 'attack', who: 't0', at: 'choose', how: 'melee', with: 'atk.weapon', chain: false, may: true }],
      }],
    },
    'gen.beast-keeper': { aura: [{ name: 'Beast Keeper', r: 6, who: 'ally', mods: [{ q: 'av', v: 1, if: "fn('generalMine', self, own)" }] }] },
  },
  numbers: { 'gen.topple': '99 stands for any distance.', 'gen.surprise-attack': '99 stands for any distance.' },
} satisfies EffectFile;

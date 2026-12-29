// The Class Talents of the Wizard (3026 to 3042), the Psion (3064 to 3080), and the Trickster (3103 to 3119). The classes, their other abilities, and their
// Starting Packages are true through the parsed data; Practised Vanishing (3093) is a rule.
import type { EffectFile, Mod, Op, ReactSpec, TargetSpec } from '../../src/engine/types.ts';

/** An Arcane Spell of Tier 1 or higher that is being cast, and not a scroll that is read (3035, R-81). */
const SPELL = "atk.power && atk.trad == 'arcane' && atk.tier >= 1";
const PLUS: Mod = { q: 'cast', v: 1, if: SPELL };
const SPELL_COST = "e('kind') == 'power' && e('trad') == 'arcane' && e('tier') >= 1";
const QUICK = 'tal.wizard.quick-cast', UNHASTED = `!self.used('act:${QUICK}#act.break') && !self.used('act:${QUICK}#act.reversal')`;
/** Quick Cast on a Reaction spell of 2 AP, in their own activation. */
const hasty = (id: string, spell: string, nrg: number) => ({
  id, name: 'Quick Cast', cost: { ap: 1, nrg }, limit: 'act' as const, if: `self.acting && !self.used('act:${QUICK}#act.quicken') && ${UNHASTED}`,
  power: { with: `e('ent') == 'pow.arcane.${spell}'` }, do: [],
});
/** A Check that the holder makes to resist: a Dodge is none (R-78). A scroll casts its Power. */
const RESIST = "kind != 'dodge' && (resists('power') || resists('scroll'))";
/** The same for an Arcane Spell, whoever has cast it: their own Arcane Snare asks the Wizard for a Check as well (5673), and `resists` leaves out what is one's own. No Arcane Spell asks its caster for any other Check but the Casting Check. */
const AGAINST = "kind != 'dodge' && kind != 'cast' && kind != 'interact' && (e('what') == 'power' || e('what') == 'scroll') && e('trad') == 'arcane'";

/** A Psychic Ability is any Power of the psychic tradition, Techniques included, as 3033 calls a Cantrip a Tier 0 Arcane Spell. */
const PSI = "atk.of('power') && atk.trad == 'psychic'";
/** "A damaged target" is chosen by the player: one who is dead or gone is no longer chosen. */
const HURT_FOE: TargetSpec = { t: 'unit', who: 'enemy', range: 'global', los: false, unseen: true, if: 'atk.dealtTo(tgt) > 0' };

/** The three Trickster Tier 0 Cantrips (5489), by the fact that names an entry. */
const cantrip = (ent: string): string => `(${['glamour-shard', 'false-footing', 'stage-smoke'].map((c) => `${ent} == 'pow.arcane.${c}'`).join(' || ')})`;
/** "Then, whether or not you Shifted, you become Hidden if you meet the conditions in 4.3.2." */
const VANISH: Op = { op: 'hide', who: 'self' };
const SLIP: Op[] = [{ op: 'shift', who: 'self', d: 2, may: true }, VANISH];
const SMOKED = 'fx.class-5.smoke-used';
const SMOKE: Op = { op: 'grant', to: 'self', rule: SMOKED, until: 'roundEnd' };
/** An Arcane Spell of Tier 1 or higher that the Trickster casts in their own activation (3117). */
const DECEIT = `self.acting && ${SPELL}`;
const MISDIRECT = 'atk.weapon && self.acting && !sees(tgt, self)';

/** Damage of a Power that is psychic, for Mind Spear. */
const PSYCHIC = "(atk.of('power') || atk.of('scroll')) && atk.hasType('psychic')";

export default {
  batch: 'class-5',
  source: '3075-3186',
  rules: {
    'tal.wizard.arcane-reserve': { mods: [{ q: 'nrgMax', v: '1 + self.lvl' }] },
    // The two more spells are chosen when the talent is taken, by the rules of creation and advancement.
    'tal.wizard.spell-savant': { mods: [{ q: 'cast', v: 1, if: "atk.trad == 'arcane' && !atk.scroll" }] },
    'tal.wizard.counterspell': {
      reacts: [{
        id: 'counter', name: 'Counterspell', on: 'cast', cost: { ap: 1, nrg: 1 }, protects: 'none', limit: 'source',
        // Tier 1 at first, 2 from Level 5, and 3 from Level 9.
        if: 'atk.power && enemy(self, by) && dist(self, by) <= 18 && sees(self, by) && atk.tier <= 1 + (self.lvl >= 5) + (self.lvl >= 9)',
        do: [{ op: 'check', who: 'self', ab: 'INT', tn: 12, pass: [{ op: 'cancel' }] }],
      }],
    },
    'tal.wizard.dimensional-step': {
      acts: [{ id: 'blink', name: 'Dimensional Step', cost: { nrg: 1 }, limit: 'act', target: [{ t: 'square', range: 6 }], do: [{ op: 'teleport', who: 'self', d: 6, to: 't0' }] }],
    },
    'tal.wizard.empowered-cantrip': {
      // The first one that is cast in the activation has it, whether its Casting Check succeeds or not.
      on: [{ at: 'castDeclared', once: 'act', if: "self.acting && atk.trad == 'arcane' && !atk.scroll && atk.tier == 0 && atk.damaging", do: [{ op: 'grant', to: 'self', until: 'source', rule: { name: 'Empowered Cantrip', mods: [{ q: 'dmg', v: 2, type: 'arcane' }] } }] }],
    },
    'tal.wizard.spell-echo': {
      acts: [{ id: 'echo', name: 'Spell Echo', cost: { ap: 1, nrg: 2 }, power: { with: "e('tier') == 1 && e('trad') == 'arcane' && e('done') > 0 && !e('again')" }, do: [] }],
    },
    'tal.wizard.quick-cast': {
      // Once during each of their own activations (Q1). It is called for before the spell is chosen, so that the cheaper AP cost counts. The NRG is paid with the spell, and none is lost when no spell follows (D-299).
      // The 2 AP Reaction spells have a cheaper variant each at their trigger: 1 AP, and 1 NRG more than the 3 and 5 that they cost.
      acts: [{
        id: 'quicken', name: 'Quick Cast', cost: {}, limit: 'act', if: `self.nrg >= 1 && ${UNHASTED}`,
        do: [{ op: 'grant', to: 'self', until: 'curActEnd', rule: { name: 'Quick Cast', mods: [{ q: 'costAp', v: -1, min: 1, once: 'next', if: SPELL_COST }, { q: 'costNrg', v: 1, once: 'next', if: SPELL_COST }, { ...PLUS, once: 'next' }] } }],
      }, hasty('break', 'absolute-spellbreak', 4), hasty('reversal', 'chrono-reversal', 6)],
      on: [{ at: 'abilityUsed', if: `e('kind') == '${QUICK}#act.break' || e('kind') == '${QUICK}#act.reversal'`, do: [{ op: 'grant', to: 'self', until: 'source', rule: { name: 'Quick Cast', mods: [PLUS] } }] }],
    },
    'tal.wizard.arcane-resistance': {
      mods: [{ q: 'resist', v: 'arcane' }, { q: 'check', v: 2, if: AGAINST }],
    },
    'tal.wizard.overchannel': {
      mods: [{ q: 'rerollLow', v: 2, may: 'Overchannel: reroll each 1 and 2', if: "atk.trad == 'arcane' && !atk.scroll" }],
    },
    'tal.wizard.perfect-formula': {
      reacts: [{ id: 'formula', name: 'Perfect Formula', on: 'check', cost: { nrg: 1 }, protects: 'none', if: "self == by && kind == 'cast' && e('trad') == 'arcane' && !e('r')", effect: { k: 'reroll', adv: true } }],
    },
    'tal.wizard.magic-resistance': {
      mods: [{ q: 'check', v: 2, if: `${RESIST} && enemy(self, by)` }, { q: 'reduce', v: 2, if: "(atk.of('power') || atk.of('scroll')) && enemy(self, tgt)" }],
    },

    /* ------------------------------------------------------------ Psion (3064 to 3080) */
    'tal.psion.mental-shield': {
      reacts: [{
        id: 'shield', name: 'Mental Shield', on: 'declare', cost: { ap: 1 }, protects: 'self',
        if: "trig.damaging && (trig.hasType('arcane') || trig.hasType('psychic')) && in(trig.aff, self)", effect: { k: 'reduce', roll: '6' },
      }],
    },
    'tal.psion.kinetic-push': {
      acts: [{
        id: 'push', name: 'Kinetic Push', cost: { ap: 1, nrg: 1 }, limit: 'act', target: [{ t: 'unit', who: 'enemy', range: 10 }],
        do: [{ op: 'damage', to: 't0', roll: '1d6 + INT', type: 'psychic' }, { op: 'push', to: 't0', d: 3 }],
      }],
    },
    // Once for each casting and combatant (R-77), its zones too: a shared roll has it once, for all of them.
    'tal.psion.mind-spear': { mods: [{ q: 'dmg', v: 3, type: 'psychic', if: `${PSYCHIC} && fn('flatDue', tgt, 'psychic') > 0` }], on: [
      { at: 'attackRolled', if: PSYCHIC, do: [{ op: 'custom', fn: 'markFlat', a: { k: 'psychic' } }] }, { at: 'castDone', do: [{ op: 'custom', fn: 'flatZones', a: { k: 'psychic' } }] },
    ] },
    'tal.psion.thoughtstep': {
      acts: [{ id: 'blink', name: 'Thoughtstep', cost: { ap: 1 }, limit: 'act', target: [{ t: 'square', range: 8 }], do: [{ op: 'teleport', who: 'self', d: 8, to: 't0' }] }],
    },
    'tal.psion.psychic-echo': {
      on: [{
        at: 'resolved', once: 'act', may: 'Psychic Echo: 1d6 + INT psychic damage to one enemy nearby', if: `self.acting && ${PSI} && fn('psiHurt', self) > 0 && fn('psiEchoes', self) > 0`,
        do: [
          { op: 'pickUnits', from: { t: 'unit', who: 'enemy', range: 'global', los: false, unseen: true, if: "fn('psiEcho', tgt)" }, as: 'x', title: 'Psychic Echo: which enemy?' },
          { op: 'damage', to: '$x', roll: '1d6 + INT', type: 'psychic' },
        ],
      }],
    },
    'tal.psion.ego-lash': {
      acts: [{
        id: 'lash', name: 'Ego Lash', cost: { ap: 1, nrg: 1 }, limit: 'act', target: [{ t: 'unit', who: 'enemy', range: 10 }],
        do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'prone' }, { op: 'slide', to: 'tgt', d: 2, upTo: true }] }],
      }],
    },
    'tal.psion.iron-mind': {
      mods: [
        { q: 'condImmune', v: 'frightened' },
        { q: 'checkAdv', if: "kind != 'dodge' && enemy(self, by) && (resists('move') || resists('choice'))" },
      ],
      // No Reaction (R-82). A Casting Check with INT is an INT Check.
      on: [{ at: 'checkRolled', once: 'round', may: 'Iron Mind: reroll', if: "!e('r') && (e('ab') == 'SPI' || e('ab') == 'INT')", do: [{ op: 'reroll' }] }],
    },
    'tal.psion.force-blast': {
      on: [{
        at: 'forcedEnd', who: 'enemy', if: "by == self && (atk.of('power') || atk.of('scroll')) && amount >= 1 && (e('how') == 'push' || e('how') == 'pull')",
        do: [{ op: 'damage', to: 'it', roll: '2', type: 'psychic' }, { op: 'check', who: 'it', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'stunned' }] }],
      }],
    },
    'tal.psion.psychic-overload': {
      on: [{
        // Not one who has dodged (R-84).
        at: 'attackRolled', once: 'act', may: 'Psychic Overload', cost: { nrg: 1 }, if: `self.acting && ${PSI} && atk.damaging && fn('psiAffected', self) > 0`,
        do: [
          { op: 'pickUnits', from: { t: 'unit', who: 'enemy', range: 'global', los: false, unseen: true, if: 'in(atk.aff, tgt) && !atk.dodged' }, as: 'x', title: 'Psychic Overload: which enemy takes the bonus die?' },
          { op: 'extra', to: '$x', roll: 'baseDie' },
        ],
      }],
    },
    'tal.psion.master-telekinetic': { mods: [{ q: 'forcedBy', v: 4, type: 'may', if: PSI }] },
    'tal.psion.mindquake': {
      on: [{
        at: 'resolved', once: 'act', may: 'Mindquake: shake the mind of one enemy damaged', if: `self.acting && ${PSI} && fn('psiStanding', self) > 0`,
        do: [
          { op: 'pickUnits', from: HURT_FOE, as: 'x', title: 'Mindquake: which enemy?' },
          { op: 'each', of: '$x', do: [{ op: 'if', if: 'tgt.monster', then: [{ op: 'cond', to: 'tgt', c: 'stunned' }], else: [{ op: 'check', who: 'tgt', ab: 'SPI', dis: '!tgt.monster', fail: [{ op: 'ap', to: 'tgt', n: -1 }] }] }] },
        ],
      }],
    },

    /* ------------------------------------------------------------ Trickster (3093 to 3119) */
    'cls.trickster.practised-vanishing': { mods: [{ q: 'hideDist', v: 0 }] },
    'tal.trickster.arcane-gambit': {
      acts: [{
        id: 'gambit', name: 'Arcane Gambit', cost: { ap: 1, nrg: 1 }, target: [{ t: 'unit', who: 'enemy', attack: { how: 'melee' } }],
        do: [
          { op: 'attack', who: 'self', at: 't0', how: 'melee', mods: [{ q: 'dmgAdv' }] },
          { op: 'shift', who: 'self', d: 2, may: true, if: "n('hit') > 0" },
          { op: 'hide', who: 'self', if: "n('hit') > 0" },
        ],
      }],
    },
    'tal.trickster.sleight-of-spell': { mods: [{ q: 'costAp', v: "-e('ap')", once: 'act', if: `self.acting && e('kind') == 'power' && ${cantrip("e('ent')")}` }] },
    'tal.trickster.smoke-and-mirrors': {
      // One use a round for both moments, so a marker says that it is spent; declining uses nothing. A harmful spell ends Hidden when it has resolved (5.9), so what follows waits for that.
      on: [
        { at: 'dodged', after: true, may: 'Smoke and Mirrors: Shift 2" or stay, then become Hidden if you can', if: `!has(self, '${SMOKED}') && self.hp > 0`, do: [SMOKE, ...SLIP] },
        { at: 'castDone', after: true, may: 'Smoke and Mirrors: Shift 2" or stay, then become Hidden if you can', if: `!has(self, '${SMOKED}') && e('ok') && atk.of('power') && atk.trad == 'arcane'`, do: [SMOKE, ...SLIP] },
      ],
    },
    [SMOKED]: { name: 'Smoke and Mirrors (used)' },
    'tal.trickster.spellthief': {
      on: [{
        at: 'attackDamaged', once: 'round', may: 'Spellthief: gain 1 NRG and Shift 2"', if: 'atk.weapon && atk.melee && enemy(self, tgt)',
        do: [{ op: 'nrg', to: 'self', n: 1 }, { op: 'nrg', to: 'tgt', n: -1 }, { op: 'shift', who: 'self', d: 2 }],
      }],
    },
    'tal.trickster.blink-step': {
      acts: [{ id: 'blink', name: 'Blink Step', cost: { ap: 0, nrg: 1 }, limit: 'round', target: [{ t: 'square', range: 6 }], do: [{ op: 'teleport', who: 'self', d: 6, to: 't0' }, VANISH] }],
    },
    'tal.trickster.dazzle-strike': {
      // Right after the casting, with its printed cost, and only in their own activation (R-65). The spell has resolved by then, and has ended Hidden (5.9).
      on: [{
        at: 'castDone', after: true, once: 'act', may: 'Dazzle Strike', cost: { ap: 1 }, if: "self.acting && e('ok') && atk.of('power') && atk.trad == 'arcane'",
        do: [{ op: 'shift', who: 'self', d: 2 }, { op: 'attack', who: 'self', at: 'choose', how: 'melee', mods: [{ q: 'barRx', v: 'damage' }] }],
      }],
    },
    'tal.trickster.false-double': {
      reacts: [{
        id: 'double', name: 'False Double', on: ['declare', 'resolve'], cost: { ap: 1, nrg: 2 }, protects: 'self', limit: 'round',
        // A Monster's natural attack is a weapon attack (R-131).
        if: '(atk.attack || (atk.power || atk.scroll) && atk.harmful) && atk.at(self)', effect: { k: 'reduce', roll: 'all' },
        do: [{ op: 'later', do: SLIP }],
      } as ReactSpec],
    },
    'tal.trickster.hexed-blade': {
      on: [{
        at: 'attackRolled', once: 'act', may: 'Hexed Blade', if: 'self.acting && atk.weapon && atk.melee && !atk.tm',
        do: [
          { op: 'extra', to: 'targets', roll: '3', type: 'arcane' },
          { op: 'grant', to: 'self', until: 'source', rule: { name: 'Hexed Blade', on: [{ at: 'attackDamaged', do: [{ op: 'cond', to: 'tgt', c: 'silenced' }] }] } },
        ],
      }],
    },
    'tal.trickster.ascendant-deception': {
      mods: [
        { q: 'costAp', v: -1, min: 1, once: 'act', if: "self.acting && e('kind') == 'power' && e('trad') == 'arcane' && e('tier') >= 1" },
        { q: 'castAdv', once: 'act', if: DECEIT },
        { q: 'stayHidden', once: 'act', if: `${DECEIT} && e('kind') == 'attack'` },
      ],
    },
    'tal.trickster.fatal-misdirection': { mods: [{ q: 'dmg', v: '1d6', once: 'act', if: MISDIRECT }, { q: 'ignoreAv', once: 'act', if: MISDIRECT }] },
    'tal.trickster.phantom': {
      mods: [
        { q: 'stayHidden', if: `e('kind') == 'cover' || e('kind') == 'attack' && ${cantrip('atk.ent')}` },
        { q: 'barRx', v: 'all', if: 'atk.weapon && self.hidden' },
      ],
    },
  },
  numbers: { 'tal.wizard.quick-cast': '4 and 6 are the 3 NRG of Absolute Spellbreak (5835) and the 5 NRG of Chrono Reversal (5904), with the 1 NRG of this Talent', 'tal.wizard.counterspell': '5 and 9 are the Levels at which a Wizard gains Tier 2 and Tier 3 (3016)' },
} satisfies EffectFile;

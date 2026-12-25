// The Wizard's Class Talents (3026 to 3042). The class, its abilities, and its Starting Packages are true through the parsed data.
import type { EffectFile, Mod, Op } from '../../src/engine/types.ts';

/** An Arcane Spell of Tier 1 or higher that is being cast, and not a scroll that is read (3035, R-81). */
const SPELL = "atk.power && atk.trad == 'arcane' && atk.tier >= 1";
const PLUS: Mod = { q: 'cast', v: 1, if: SPELL };
const quickened = (until: 'source'): Op => ({ op: 'grant', to: 'self', until, rule: { name: 'Quick Cast', mods: [PLUS] } });
/** A Check that the holder makes to resist: a Dodge is none (R-78). A scroll casts its Power. */
const RESIST = "kind != 'dodge' && (resists('power') || resists('scroll'))";
/** The same for an Arcane Spell, whoever has cast it: their own Arcane Snare asks the Wizard for a Check as well (5673), and `resists` leaves out what is one's own. No Arcane Spell asks its caster for any other Check but the Casting Check. */
const AGAINST = "kind != 'dodge' && kind != 'cast' && kind != 'interact' && (e('what') == 'power' || e('what') == 'scroll') && e('trad') == 'arcane'";

export default {
  batch: 'class-5',
  source: '3008-3042',
  rules: {
    'tal.wizard.arcane-reserve': { mods: [{ q: 'nrgMax', v: '1 + self.lvl' }] },
    // The two more spells are chosen when the talent is taken, by the rules of creation and advancement.
    'tal.wizard.spell-savant': { mods: [{ q: 'cast', v: 1, if: "atk.trad == 'arcane'" }] },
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
      on: [{ at: 'castDeclared', once: 'act', if: "atk.trad == 'arcane' && atk.tier == 0 && atk.damaging", do: [{ op: 'grant', to: 'self', until: 'source', rule: { name: 'Empowered Cantrip', mods: [{ q: 'dmg', v: 2, type: 'arcane' }] } }] }],
    },
    'tal.wizard.spell-echo': {
      acts: [{ id: 'echo', name: 'Spell Echo', cost: { ap: 1, nrg: 2 }, power: { with: "e('tier') == 1 && e('trad') == 'arcane' && e('done') > 0 && !e('again')" }, do: [] }],
    },
    'tal.wizard.quick-cast': {
      // In their own activation it is called for before the spell is chosen, so that the cheaper AP cost counts.
      acts: [{
        id: 'quicken', name: 'Quick Cast', cost: { nrg: 1 }, limit: 'act',
        do: [{ op: 'grant', to: 'self', until: 'curActEnd', rule: { name: 'Quick Cast', mods: [{ q: 'costAp', v: -1, min: 1, once: 'next', if: "e('kind') == 'power' && e('trad') == 'arcane' && e('tier') >= 1" }, { ...PLUS, once: 'next' }] } }],
      }],
      // A spell cast as a Reaction, in somebody else's activation: it costs 1 AP already, and gains the +1.
      on: [{ at: 'castDeclared', once: 'turn', may: 'Quick Cast', cost: { nrg: 1 }, if: `!self.acting && ${SPELL}`, do: [quickened('source')] }],
    },
    'tal.wizard.arcane-resistance': {
      mods: [{ q: 'resist', v: 'arcane' }, { q: 'check', v: 2, if: AGAINST }],
    },
    'tal.wizard.overchannel': {
      mods: [{ q: 'rerollLow', v: 2, may: 'Overchannel: reroll each 1 and 2', if: "atk.trad == 'arcane'" }],
    },
    'tal.wizard.perfect-formula': {
      reacts: [{ id: 'formula', name: 'Perfect Formula', on: 'check', cost: { nrg: 1 }, protects: 'none', if: "self == by && kind == 'cast' && e('trad') == 'arcane' && !e('r')", effect: { k: 'reroll', adv: true } }],
    },
    'tal.wizard.magic-resistance': {
      mods: [{ q: 'check', v: 2, if: `${RESIST} && enemy(self, by)` }, { q: 'reduce', v: 2, if: "(atk.of('power') || atk.of('scroll')) && enemy(self, tgt)" }],
    },
  },
  numbers: { 'tal.wizard.counterspell': '5 and 9 are the Levels at which a Wizard gains Tier 2 and Tier 3 (3016)' },
} satisfies EffectFile;

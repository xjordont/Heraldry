// Universal Special Abilities of Monsters (9.6), second half. Those that a Monster fills in, Poison, Rend, Swallow Whole, Trample, and Web, have a helper here.
// Nimble, Pack Tactics, Pounce, Small, Still Form, Terror Aura, and Undead stand in monsters-basic.ts. docs/EFFECTS.md, "Universal abilities in a Monster's entry", shows the line for each.
import type { Ability, EffectFile, Op, RuleSpec } from '../../src/engine/types.ts';

/** The profile, the tags, or the entry of the Monster carries it: nothing is left to say here. */
const plain: RuleSpec = {};
type On = NonNullable<RuleSpec['on']>;

/** 7754 and every "if this attack damages a target": what happens to `tgt`, for the attack `nat`, or for each of their attacks. */
export const onHit = (l: Op[], nat?: string): RuleSpec => ({ on: [{ at: 'attackDamaged', if: nat ? `atk.ent == '${nat}'` : 'atk.attack', do: l }] });
/** 7758: once `n` attacks of one activation have damaged the same target. */
export const rend = (l: Op[], n = 2): RuleSpec => ({ on: [{ at: 'attackDamaged', if: `self.acting && hits(self, tgt) == ${n}`, do: l }] });
/** 7757: the damage types that stop Regenerate, from the end of an activation of the Monster to the end of the next. */
export const smothers = (types: string): RuleSpec => ({ on: [{ at: 'damaged', if: types.split(' ').map((x) => `in(e('types'), '${x}')`).join(' || '), do: [{ op: 'grant', to: 'self', until: 'actEnd', rule: 'fx.universal-2.smothered' }] }] });
/** 7766: the target of the moment is swallowed, and suffers `roll` at the end of each round. No roll: no damage. */
export const swallow = (roll?: string): Op => ({ op: 'remove', who: 'tgt', how: 'swallowed', rule: roll ? { name: 'Swallow Whole', on: [{ at: 'roundEnd', do: [{ op: 'damage', to: 'self', roll, type: 'acid', noDodge: true }] }] } : { name: 'Swallow Whole' } });
/** 7770: a straight run through enemy spaces toward somebody, and what each of those (`tgt`) suffers whom they passed through. */
export const trample = (to: string, l: Op[]): Op[] => [{ op: 'move', who: 'self', d: 'self.spd', toward: to, straight: true, through: true, must: true }, { op: 'each', of: '$passed', if: 'enemy(self, tgt)', do: l }];
/** 7777: Immobilized until they escape, with the Check and the cost that the entry states. The way out goes when Immobilized does, whatever ended it, and whoever is Immune to it gets none: `nat` is the entry that holds this rule. */
export const web = (nat: string, ab: Ability[], ap: number): RuleSpec => onHit([{ op: 'cond', to: 'tgt', c: 'immobilized', until: 'adventure' }, { op: 'grant', to: 'tgt', until: 'adventure', if: 'tgt.immobilized', rule: { name: 'Web', on: [{ at: 'condEnded', if: "cname == 'immobilized'", do: [{ op: 'revoke', to: 'self', rule: nat }] }], acts: [{ id: 'escape', name: 'Escape the Web', cost: { ap }, if: 'self.immobilized', do: [{ op: 'check', who: 'self', ab, against: 'escape', pass: [{ op: 'uncond', to: 'self', c: 'immobilized' }] }] }] } }], nat);

const hit: On[number] = { at: 'attackDamaged', if: 'atk.attack && atk.melee', do: [{ op: 'check', who: 'tgt', ab: 'STR', against: 'poisoned', fail: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 4 }] }] };

export default {
  batch: 'universal-2',
  source: '7749-7777',
  rules: {
    'sa.multi-attack': plain,
    'sa.ooze': { mods: [{ q: 'condImmune', v: 'poisoned bleeding frightened' }, { q: 'ignoreTerrain' }] },
    'sa.plant': { mods: [{ q: 'condImmune', v: 'poisoned bleeding' }] },
    'sa.poison': plain,
    'sa.reach': { mods: [{ q: 'reach', v: "v('x')" }] },
    'sa.regenerate': { on: [{ at: 'monsterPhaseStart', if: "!has(self, 'fx.universal-2.smothered')", do: [{ op: 'heal', to: 'self', roll: "v('x')" }] }] },
    'fx.universal-2.smothered': { name: 'Regeneration stopped' },
    'sa.rend': plain,
    'sa.resistant': plain,
    'sa.siege-monster': { mods: [{ q: 'custom', if: "e('k') == 'siege'" }] },
    'sa.stalwart': { mods: [{ q: 'defNoRider', v: 'all', if: 'atk.melee' }] },
    'sa.standing-leap': { mods: [{ q: 'custom', if: "e('k') == 'leap'", v: "v('x')" }] },
    'sa.superior-darkvision': { mods: [{ q: 'superDark', v: "v('x')" }] },
    'sa.swallow-whole': plain,
    'sa.swim': { mods: [{ q: 'swim', v: "v('x')" }] },
    'sa.tireless': { mods: [{ q: 'condImmune', v: 'slowed stunned' }] },
    'sa.trample': plain,
    'sa.tremorsense': { mods: [{ q: 'perception', type: 'sense', v: "v('x')", if: 'grounded(self, tgt)' }] },
    // R-167: a Slide is not named. Whatever transforms somebody else asks for !has(tgt, 'sa.unyielding-form').
    'sa.unyielding-form': { mods: [{ q: 'noForced', if: "e('kind') == 'push' || e('kind') == 'pull'" }, { q: 'noProne' }] },
    'sa.venom': { on: [hit] },
    'sa.vulnerable': plain,
    // R-168: they may end a movement on a wall (`cling`), and cannot be Prone there: `clings` of space.ts.
    'sa.wallcrawler': { mods: [{ q: 'climbFree', v: 'all' }, { q: 'custom', if: "e('k') == 'cling'" }] },
    'sa.web': plain,
  },
} satisfies EffectFile;

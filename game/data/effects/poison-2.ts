// Poisons of Tiers 2 and 3 (7.14.1). As in poison-1: `venom` is the damage that joins the attack after mitigation, and `venomed` runs once it has reached HP.
import type { EffectFile, Mod, Op, RuleSpec } from '../../src/engine/types.ts';

const venom = (v: string | number, type: Mod['type'] = 'poison', cond?: string): Mod => ({ q: 'venom', v, type, ...(cond ? { if: cond } : {}) });
const after = (dmg: Mod[], ...ops: Op[]): RuleSpec => ({ mods: dmg, on: [{ at: 'venomed', do: ops }] });
/** A rule on the target until the end of the round. */
const give = (name: string, rule: Omit<RuleSpec, 'name'>, cond?: string): Op => ({ op: 'grant', to: 'tgt', rule: { name, ...rule }, until: 'roundEnd', ...(cond ? { if: cond } : {}) });
const until = (dmg: Mod, name: string, ...mods: Mod[]): RuleSpec => after([dmg], give(name, { mods }));
const P2 = 'psn.t2.', P3 = 'psn.t3.';
/** Movement, forced or not, that an ally's effect gives (4361). Teleportation is counted. */
const BY_ALLY: Mod[] = [
  { q: 'noShift' }, { q: 'custom', if: "e('k') == 'noAllyMove'" },
  { q: 'noForced', if: 'ally(self, by)' }, { q: 'noTeleport', if: 'ally(self, by)' },
];

export default {
  batch: 'poison-2',
  source: '4423-4474',
  rules: {
    [`${P2}serpents-bite`]: until(venom('2d4'), "Serpent's Bite", { q: 'noHeal' }),
    [`${P2}paralytic-oil`]: after([venom('1d6')], { op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }),
    [`${P2}blinding-toxin`]: until(venom('1d6'), 'Blinding Toxin', { q: 'sight', v: 2 }),
    [`${P2}mindfog-extract`]: until(venom(2), 'Mindfog Extract', { q: 'noReact' }, { q: 'int', v: -1 }, { q: 'spi', v: -1 }),
    // R-14: a Monster has no AP "remaining", so it takes no substitute penalty either.
    [`${P2}nightshade-distillate`]: after([venom('1d4')], { op: 'ap', to: 'tgt', n: -1, if: '!tgt.monster && tgt.ap > 0' }),
    [`${P2}crimsonroot-poison`]: until(venom('2d4'), 'Crimsonroot Poison', { q: 'av', v: -2 }),
    [`${P2}seastrider-venom`]: until(venom('2d4'), 'Seastrider Venom', ...BY_ALLY),
    [`${P2}frostcap-extract`]: after([venom('1d4', 'ice')], { op: 'cond', to: 'tgt', c: 'slowed' }),
    [`${P2}widows-mercy`]: until(venom('1d6'), "Widow's Mercy", { q: 'noReact' }, { q: 'noUse', v: 'reflex' }),
    [`${P2}bonechip-toxin`]: until(venom('1d6'), 'Bonechip Toxin', { q: 'dmgDis', if: 'atk.attack' }),
    [`${P2}manticore-draught`]: { mods: [venom('1d6'), venom('1d6', 'poison', 'tgt.wounds > 0')] },
    [`${P2}moonadder-venom`]: until(venom('1d6'), 'Moonadder Venom', { q: 'noHeal' }),
    // R-101: scrolls are not stopped.
    [`${P2}slytongue-resin`]: until(venom('1d6'), 'Slytongue Resin', { q: 'noPower', if: "!e('scroll')" }),
    [`${P2}rotsting-gel`]: until(venom('2d4'), 'Rotsting Gel', { q: 'av', v: -1 }),
    [`${P2}gloomcap-venom`]: until(venom('1d6'), 'Gloomcap Venom', { q: 'sight', v: 6 }),
    [`${P2}ironthorn-extract`]: until(venom('2d4'), 'Ironthorn Extract', { q: 'noUse', v: 'push trip' }),
    [`${P2}razorbloom-toxin`]: after([venom('2d4')], give('Razorbloom Toxin', { on: [{ at: 'roundEnd', do: [{ op: 'lose', to: 'self', roll: '1' }] }] })),
    [`${P2}pale-dream-venom`]: until(venom('1d6'), 'Pale Dream Venom', { q: 'noContest' }),
    // The Casting Check of a Power, and the Checks that their own Power or ability asks of them.
    [`${P2}sable-mucus`]: until(venom('1d6'), 'Sable Mucus', { q: 'castDis' }, { q: 'checkDis', if: "(e('what') == 'power' || e('what') == 'ability') && same(by, self) && e('kind') != 'cast'" }),
    [`${P2}thornmantle-oil`]: until(venom('2d6'), 'Thornmantle Oil', { q: 'custom', if: "e('k') == 'aloneMove'" }),

    [`${P3}assassins-essence`]: { mods: [venom('2d6')] },
    // R-102: removed from play counts as defeated.
    [`${P3}deathspore-resin`]: after([venom('2d6')], { op: 'remove', who: 'tgt', how: 'defeated', if: "e('zero') && !tgt.hero" }),
    [`${P3}vampiric-toxin`]: after([venom('2d4')], { op: 'thp', to: 'self', n: 5, if: "e('poison') > 0" }),
    [`${P3}wyvern-poison`]: { mods: [venom('2d6')] },
    [`${P3}deep-elf-sleep-poison`]: after([venom('2d6')], { op: 'check', who: 'tgt', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'sleeping' }] }),
    // R-101: scrolls are not stopped, and passive abilities go on. The Reactions of abilities, and those triggered ones that have a cost, are priced out of reach.
    [`${P3}soulrot-venom`]: until(venom('1d8'), 'Soulrot Venom', { q: 'noPower', if: "!e('scroll')" }, { q: 'noUse', v: 'ability' }, { q: 'noAiSteps' },
      { q: 'costAp', v: 99, if: "(e('kind') == 'react' || e('kind') == 'trigger') && fn('poison2.special', e('ent'))" }),
    // "Cannot end their movement inside either" is the rule of all movement.
    [`${P3}ghost-lotus`]: after([venom('2d6')],
      give('Ghost Lotus', { mods: [{ q: 'moveThrough', v: 'all' }, { q: 'noAttack' }, { q: 'noContest' }] }),
      { op: 'cond', to: 'tgt', c: 'invisible', until: 'roundEnd' }),
    [`${P3}dragonbile`]: after([venom('2d8', 'acid')], { op: 'if', if: "e('zero')", then: [{ op: 'custom', fn: 'poison2.dragonbile' }] }),
    [`${P3}sorrow-sap`]: until(venom('1d6'), 'Sorrow Sap', { q: 'noHeal' }),
    [`${P3}kings-bane`]: until(venom('2d6'), "King's Bane", { q: 'check', v: -2 }),
    [`${P3}mindlock-venom`]: after([venom('2d6')],
      { op: 'custom', fn: 'poison2.mindlock' },
      { op: 'grant', to: 'tgt', until: 'roundEnd', if: "n('has')", v: { i: "n('lock')" }, rule: { name: 'Mindlock Venom', mods: [{ q: 'noPower', if: "!e('scroll') && fn('poison2.locked', e('ent'), v('i'))" }] } }),
    [`${P3}gravetide-ichor`]: { mods: [venom('2d6', 'poison', '!(tgt.undead || tgt.fiend)'), venom('4d6', 'poison', 'tgt.undead || tgt.fiend')] },
    [`${P3}raptor-venom`]: after([venom('2d6')], { op: 'later', do: [{ op: 'shift', who: 'self', d: 3, may: true }] }),
    // The user chooses which. Conditions, items, Summons, and permanent changes are no ongoing effects of these kinds.
    [`${P3}hexblood-distillate`]: after([venom('2d6')], { op: 'dispel', of: 'power potion scroll ability', to: 'tgt', bonus: true }),
    // R-103: whoever clings to a wall (R-168) falls from it.
    [`${P3}leviathan-ink`]: after([venom('2d6')], { op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }, { op: 'custom', fn: 'poison2.unhand' }, { op: 'cond', to: 'tgt', c: 'prone' }),
    [`${P3}black-gale-toxin`]: after([venom('2d6')], { op: 'slide', to: 'tgt', d: 3, upTo: true }),
    [`${P3}cinder-asp-venom`]: after([venom('4d6', 'fire')], { op: 'cond', to: 'tgt', c: 'burning', until: 'roundEnd' }),
    [`${P3}hollowheart-oil`]: until(venom('2d6'), 'Hollowheart Oil', { q: 'noGain', v: 'ap' }, { q: 'noUse', v: 'free' }, { q: 'noMove', if: "e('granted') || e('ability')" }, { q: 'noTeleport' }),
    [`${P3}widow-queen-venom`]: until(venom('3d6'), 'Widow Queen Venom', { q: 'noBoon' }),
    // R-104: whoever has no NRG pool has none remaining.
    [`${P3}starved-god-sap`]: after([venom('2d8')], { op: 'later', do: [give('Starved God Sap', { mods: [{ q: 'noReact' }] }, 'tgt.nrg == 0')] }),
  },
  numbers: {
    [`${P3}soulrot-venom`]: '99 puts the price of an ability Reaction beyond anybody, which is how "cannot use" is said for Reactions.',
  },
} satisfies EffectFile;

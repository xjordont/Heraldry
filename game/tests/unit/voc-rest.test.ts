// The 66 words that content authors asked for, each with the way to write it now. Every spec between backquotes has to be accepted as it stands there.
// Below the list: what the tests of the vocabulary (voc-reactions, voc-objects, voc-adventure) left open.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, Table } from '../kit.ts';
import { ctx, type Ctx } from '../../src/engine/flow.ts';
import { viewFor } from '../../src/engine/view.ts';
import type { ActSpec, Obj, Op, RuleSpec } from '../../src/engine/types.ts';
import { J } from '../../src/scenarios/judge.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import type { ScenarioDef } from '../../src/scenarios/types.ts';

const ID = 'fx.voc-rest.';
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = ID + name; if (!C.rules.has(id)) C.addRule(id, id, { name, ...spec }); return id; };
type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const hero = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, ap: 9, ...x });
const foe = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, side: 1, ap: 9, ...x });
const SWORD = { rec: { items: [{ e: 'wpn.longsword', q: 1 }] } };
const put = (rows: string[], who: Record<string, One>, x: One = {}): Table => table({ rows, who, ...x } as never).set((s) => { for (const u of s.units) { delete u.x?.martial; u.luck = 0; } });
const run = (t: Table, who: string, ops: Op[], x: Partial<Ctx> = {}, ent = `${ID}p${n++}`): Table => {
  C.addProg(`${ent}#do`, ent, ops);
  const u = t.id(who);
  return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent, ...x }), ps: [{ p: `${ent}#do`, i: 0 }] }));
};
const act = (name: string, a: Omit<ActSpec, 'id'>): { r: string; go: string } => { const r = rule(name, { acts: [{ id: 'go', name, ...a }] }); return { r, go: `ability:${r}#act.go` }; };
const obj = (t: Table, key: string): Obj => t.s.objs.find((x) => x.key === key)!;
const buttons = (t: Table, who: string): string[] => legal.actions(t.s, t.id(who)).filter((x) => !x.no).map((x) => x.id);

const WORDS: Record<string, string> = {
  'heroes.6': "rule on the Hero. Closer (2180): `{ q: 'aiCloser', v: 2, if: 'tgt.awake && dist(self, tgt) <= 12' }`, tgt = the Monster. Ignored (2546): `{ q: 'priority', v: 'never', if: \"!adj(self, tgt) && !damagedBy(tgt, self, 'round') && count('others', self, 8, it != tgt && !it.monster && los(tgt, it) && dist(tgt, it) <= dist(tgt, self)) > 0\" }`",
  'scenarios.0': "no `each`: in a global rule the combatants are the targets of the op, and each is `tgt`: `{ at: 'roundEnd', do: [{ op: 'check', who: 'heroes()', if: \"!terrain(tgt, 'cover')\", ab: 'STR', fail: [{ op: 'lose', to: 'tgt', roll: '1' }] }] }`. Near an object: in the object's own rule `{ at: 'roundStart', who: 'any', within: 6, if: 'self.hero', do: [{ op: 'cond', to: 'self', c: 'cursed' }] }`",
  'scenarios.16': "op `arrive`: `{ op: 'arrive', key: 'bog', units: [{ m: 'mon.zombie', n: '1d2' }], at: 'self', within: 3, cap: 6, total: 8 }`; one key is one Group; Awake and 0 CV by default; `random: true` or `{ op: 'arrive', random: { types: 'beast goblin', maxLvl: 'max(1, apl / 2)' }, at: 'self', within: 4, else: [] }`; what else the text gives them: `{ op: 'grant', to: '$arrived', until: 'adventure', rule: { name: 'Ambush', mods: [{ q: 'dmgAdv', once: 'next' }] } }`",
  'scenarios.17': "op `wake`: `{ op: 'wake', who: 'nearest', at: 'obj', maxLvl: 'max(1, apl / 2)', else: [] }`, `{ op: 'wake', who: 'group:Revenants' }`, `{ op: 'wake', who: 'all', r: 6, at: 'obj' }`; $woken holds them. On the Monster: `{ q: 'noWake' }` (only its own rule wakes it), or `{ q: 'noWake', v: 6, if: \"e('why') != 'damaged'\" }` (awake only on a 6, 11241)",
  'scenarios.18': "op `hostile`: `{ op: 'hostile', who: 'self', to: 'none' }` (inactive, nobody's enemy), to 'all', 'parties', 'party', or 'rival'; `{ op: 'hostile', who: 'self', to: 'all', spare: 'party' }` (14228). Played by the user's party: `{ op: 'control', who: 'tgt', ap: 2 }`, ended by `{ op: 'control', who: 'tgt', off: true }`",
  'scenarios.19': "`{ op: 'grant', to: 'party', until: 'adventure', rule: { name: 'Glacial Prophecy', mods: [{ q: 'immune', type: 'ice', once: 'next' }] } }` (or to 'rival'). Later moment: `{ op: 'grant', to: 'scenario', until: 'adventure', v: { at: \"at('obj:chime')\" }, rule: { name: 'Chime', on: [{ at: 'monsterPhaseStart', once: 'next', do: [{ op: 'arrive', units: [{ m: 'mon.goblin' }], at: 'v:at', within: 1 }] }] } }`",
  'scenarios.24': "rule `<monster>.target-priority`, highest v wins: `{ q: 'priority', v: 2, if: \"tgt.hero && tgt.busy('gateway')\" }`, `{ q: 'priority', v: 1, if: \"tgt.hero && tgt.tally('trial', 'party') >= 2\" }`, `{ q: 'priority', v: 1, if: 'tgt == self.lastHit' }`; v 'never' = not a valid target. busy('key') is the act id, or the key or kind of the object; lastTo('key') is the last one who did it",
  'scenarios.33': "`{ op: 'treasure', table: 'scrolls', tier: 1 }`, `{ op: 'treasure', n: 1, mode: 'dis', carried: true }`, `{ op: 'coins', n: '3 * coin', carried: true }`, `{ op: 'coins', to: 'rival', n: '2 * coin' }`, `{ op: 'item', to: 'self', e: 'wpn.dagger', qual: ['qual.w.silvered'] }`, `{ op: 'item', to: 'self', e: 'wpn.*', plus: 1 }`",
  'scenarios.38': "`{ op: 'remove', who: 'self', how: 'escaped' }`, `{ op: 'remove', who: 'self', how: 'burrowed' }` and `{ op: 'back', who: 'self', at: 'obj:burrow' }`, `{ op: 'remove', who: 'tgt', how: 'swallowed', if: \"count('held', self) == 0\", rule: { on: [{ at: 'roundEnd', do: [{ op: 'damage', to: 'self', roll: '2d6', type: 'acid' }] }] } }`. Out but alive: first `{ op: 'lose', to: 'tgt', roll: 'tgt.hp', sure: true }`, then `{ op: 'remove', who: 'tgt', how: 'gone' }`",
  'scenarios.39': "(a) in zeroAfter `{ op: 'nowound', to: 'self', injury: true }`; (b) `{ q: 'custom', v: 1, once: 'next', if: \"e('k') == 'initAdv'\" }`; (c) `{ q: 'rerollHigh', v: 18 }` in the Aura; (d) `{ q: 'unaffected', if: \"atk.power || atk.scroll || atk.of('special')\" }`; (e) `{ q: 'castDisOn', if: 'enemy(self, tgt)' }` on the protected one",
  'scenarios.41': "nothing to write: a fallen party does not end the battle of a scenario. If the text says that it does: `judge.ends: (j) => (j.gone(1) ? '...' : null)` in the ScenarioDef",
  'heroes.2': "`{ q: 'interactReach', v: 1, if: \"o('kind') == 'lever' || o('kind') == 'hazard' || o('kind') == 'plate'\" }`",
  'heroes.5': "target `{ t: 'object', range: 'melee', if: \"o('locked') && !o('magical') && !tally('failed', 'object')\" }`, then `{ op: 'table', die: 6, rows: [[1, 5, [{ op: 'object', how: 'set', of: 't0', x: { locked: 0 } }]], [6, 6, [{ op: 'tally', key: 'failed' }]]] }`; the scenario gives the object `x: { locked: 1 }`",
  'heroes.41': "nothing to write: Hirelings, Summons, and Companions neither carry nor use objectives. Printed permission: `{ q: 'custom', if: \"e('k') == 'may:carry'\" }`, 'may:contest', or 'mayLeave'. An act of an objective that anybody may use has `open: true`",
  'gear.17': "`{ op: 'object', how: 'place', at: 't0', key: 'lamp', kind: 'light', name: 'Lantern', item: true, light: 4 }` with target `{ t: 'square', range: 'melee' }`; item: true gives the button that picks it up. Pavise: `{ op: 'object', how: 'place', at: 't0', key: 'pavise', name: 'Pavise', item: true, terrain: { type: 1 }, rule: { name: 'Pavise', acts: [{ id: 'take', name: 'Pick up', cost: { ap: 1 }, if: 'allyOrSelf(own, self)', do: [{ op: 'object', how: 'take' }] }] } }`",
  'consumables.35': "Interact from afar: target `{ t: 'object', range: 8 }` and `{ op: 'object', how: 'use', of: 't0' }`. Move: targets `{ t: 'object', range: 12, if: \"!o('goal')\" }` and `{ t: 'square', range: 12, path: 0 }`, then `{ op: 'object', how: 'move', of: 't0', at: 't1' }`. Reveal: `{ op: 'object', how: 'reveal', of: 'kind:hazard', if: \"dist(self, at('obj')) <= 6\" }`",
  'powers-1.33': "target `{ t: 'object', range: 8, if: \"!o('locked')\" }` and `{ op: 'object', how: 'use', of: 't0' }`: no AP, no adjacency, the user chooses among the acts, and objectives stay shut unless their act has `open: true`. A door is an object with terrain: { type: 3 }, opened by `{ op: 'object', how: 'set', x: { open: 1 }, pass: true, terrain: { type: 0 } }` and closed by `{ op: 'object', how: 'set', x: { open: 0 }, pass: false, terrain: { type: 3 } }`",
  'scenarios.5': "`rule` of the object (ObjDef.rule or op object), measured from it: `{ at: 'moveStep', who: 'any', within: 2, once: 'adventure', if: \"self.hero && !o('read')\", do: [{ op: 'object', how: 'set', x: { read: 1 } }] }`; for everyone near at once `{ at: 'monsterPhaseStart', within: 2, whole: true, do: [{ op: 'damage', to: 'area', roll: '1d8', type: 'fire' }] }`; lasting effects: `aura` in the same rule",
  'scenarios.6': "op `object`: `{ op: 'object', how: 'place', at: 'it', key: 'coins', kind: 'chest', name: 'Chest', rule: 'core.chest', x: { n: 1 } }`, `{ op: 'object', how: 'take', of: 'obj', to: 'self' }`, `{ op: 'object', how: 'drop', of: 'carried', to: 'tgt' }`, `{ op: 'object', how: 'remove' }`, `{ op: 'object', how: 'reveal' }`, `{ op: 'object', how: 'set', x: { sealed: 1 } }`; carried objective: `carry: true, cv: '3 * coin'` in place",
  'scenarios.7': "nothing to write: at 0 HP the carrier drops everything in the nearest legal space. If an effect makes a standing combatant drop it: `{ op: 'object', how: 'drop', of: 'carried', to: 'tgt', if: \"o('goal')\" }`",
  'scenarios.8': "`{ q: 'noContest' }`: no Interact with objectives, no carrying, and not counted by controls(); ask with it.contests",
  'scenarios.9': "`bear` of the object: `{ op: 'object', how: 'place', at: 't0', key: 'journal', kind: 'objective', name: 'Journal', carry: true, bear: { name: 'Journal', mods: [{ q: 'speed', v: -1 }], acts: [] } }`; a light that shines from its carrier: `light: 3` on the object",
  'scenarios.10': "`exits: (s, u) => Sq[] | null` in the ScenarioDef gives the button. An exit in play: `{ op: 'object', how: 'place', at: 't0', key: 'tunnel', kind: 'exit', name: 'Tunnel Exit', pass: true, x: { exit: 1 } }`, shut by `{ op: 'object', how: 'set', of: 'obj:tunnel', x: { exit: 0 } }`, `x: { side: 0 }` for one party alone. Afterwards: `{ at: 'extracted', who: 'any', do: [{ op: 'coins', n: '1 * coin' }] }`",
  'scenarios.11': "`hp` and `av` of the object: `{ op: 'object', how: 'place', at: 't0', key: 'sac', kind: 'egg', name: 'Egg Sac', hp: 1, av: 0, rule: { name: 'Egg Sac', on: [{ at: 'destroyed', do: [{ op: 'coins', n: '1 * coin' }] }] } }`; broken: true leaves a wreck, single: { n: 6, types: 'fire explosion' } does not add up. Siege Monster: `{ q: 'custom', if: \"e('k') == 'siege'\" }`. Inert Monster: `{ op: 'still', who: 'self' }`",
  'scenarios.12': "`{ op: 'tally', key: 'step', max: 6 }`, read by tally('step'), tally('step', 'party'), it.tally('step'). Limits on an act: `caps: [{ n: 1, per: 'party round', key: 'step' }, { n: 3, per: 'party', key: 'step' }]` (without key: the uses). Paid once: `{ op: 'claim', do: [{ op: 'coins', n: '2 * coin' }] }`, once for each party with `per: 'party'`",
  'scenarios.13': "act in the rule of the combatant, used by those beside it (self uses it, tgt is the holder): `for: 'other', interact: true, cost: { ap: 1 }`. An act of an object from a distance, in LOS: `reach: 2`",
  'scenarios.15': "`{ op: 'escort', who: 'tgt', with: 'self' }`, ended by `{ op: 'escort', who: 'tgt' }`; it.guide is the Hero whom it follows. The walk within 2 inches and the end when the Hero falls are in the engine",
  'scenarios.42': "`{ op: 'party', side: 'loser', do: [{ op: 'coins', n: '1 * coin' }] }` (winner, loser, each, or \"controls('altar', 2)\"); arrivals: op arrive with group and at 'edge:nearest'; tracker: op tally and hook `{ at: 'tally', who: 'any', if: \"kind == 'ritual' && amount == 6\", do: [] }`. In the ScenarioDef: a.shuffle(list) with secret in ObjDef, clock, scaled, roles, and in judge j.killer(key), j.dealt(side, key), half(n)",
  'classes.6': "react without `on`: `{ with: 'dodge', cost: { ap: 1 }, effect: { k: 'reroll' } }`; `{ with: 'parry', cost: { ap: 1 }, do: [{ op: 'attack', who: 'self', at: 'by', how: 'melee', chain: false }] }` (after any Riposte)",
  'classes.7': "`{ on: 'declare', cost: { ap: 1 }, limit: 'round', commit: { at: 'condGained', who: 'enemy', within: 'adj', if: \"cname == 'blinded' || cname == 'prone'\" }, do: [{ op: 'attack', who: 'self', at: 'tgt', how: 'melee', adv: true }] }`; about an ally: `{ on: 'declare', cost: { ap: 1, nrg: 1 }, commit: { at: 'damaged', who: 'ally', if: 'enemy(self, by) && dist(self, by) <= 6' }, do: [{ op: 'damage', to: 'by', roll: '1d8 + SPI', type: 'holy' }] }`. Without a damaging Source it is offered at the moment itself",
  'classes.8': "`{ on: 'left', cost: { ap: 1 }, do: [{ op: 'shift', who: 'self', d: 2, toward: 'by', may: true }] }`",
  'classes.9': "nothing to write: `{ on: 'shift', cost: { ap: 1 }, do: [{ op: 'attack', who: 'self', at: 'by', how: 'melee', dis: true, noAbility: true, chain: false }] }` is offered only to those whose melee distance an enemy leaves",
  'classes.16': "`{ on: 'declare', cost: { ap: 1 }, protects: 'self', effect: { k: 'reduce', roll: 'all' }, do: [{ op: 'later', do: [{ op: 'shift', who: 'self', d: 2, may: true }] }] }`",
  'classes.17': "`{ on: ['declare', 'loss'], cost: { ap: 1 }, protects: 'choose', who: 'ally', if: '(atk.damaging || atk.loss) && adj(self, tgt)', do: [] }`",
  'classes.18': "on the attacker: `{ q: 'barRx', v: 'damage', if: 'atk.weapon' }` (3111), `{ q: 'barRx', v: 'all', if: 'atk.weapon && self.hidden' }` (3119). 2965: `bars: 'tgt'` in the react",
  'classes.19': "`{ on: 'cast', cost: { ap: 1 }, limit: 'source', if: 'enemy(self, by) && dist(self, by) <= 18', do: [{ op: 'check', who: 'self', ab: 'INT', pass: [{ op: 'cancel' }] }] }`",
  'classes.22': "`{ on: ['check', 'declare'], cost: { ap: 1 }, commit: { at: 'check', if: \"!e('r') && !e('rx') && same(it, self) && (ab == 'STR' || ab == 'DEX' || ab == 'SPI')\" }, effect: { k: 'reroll' } }`",
  'classes.44': "a list in `on`, one Reaction and one limit: `{ on: ['declare', 'resolve'], cost: { ap: 1 }, protects: 'self', if: '(atk.weapon || atk.power && atk.harmful) && atk.at(self)', effect: { k: 'reduce', roll: 'all' } }`",
  'consumables.11': "`{ q: 'noUse', v: 'block', if: 'atk.ranged && atk.weapon' }`, `{ q: 'noUse', v: 'attack power block parry' }`; also dodge and reflex",
  'consumables.16': "`{ at: 'aimed', if: \"atk.harmful && (atk.area || atk.tag('explosion'))\", once: 'next', do: [{ op: 'spare' }] }`; another target or the attack is lost: `{ on: 'redirect', cost: { ap: 1 }, protects: 'choose', who: 'allyOrSelf', if: 'atk.attack && dist(self, tgt) <= 6', do: [{ op: 'check', who: 'by', ab: 'SPI', fail: [{ op: 'divert', who: 'tgt' }] }] }`",
  'consumables.36': "`{ on: ['redirect', 'declare', 'resolve'], cost: { ap: 1 }, protects: 'self', do: [{ op: 'teleport', who: 'self', d: 8 }] }`; damage or HP loss as one commitment: `{ on: 'declare', cost: { ap: 1 }, commit: { at: ['damaged', 'lostHp'] }, protects: 'watch', who: 'allyOrSelf', after: true, do: [{ op: 'heal', to: 'tgt', roll: '1d4' }] }`",
  'consumables.37': "`protects: 'watch'` with who and if, as in `{ on: 'declare', cost: { ap: 1 }, protects: 'watch', who: 'allyOrSelf', if: 'dist(self, tgt) <= 10', commit: 'damaged', after: true, do: [{ op: 'heal', to: 'tgt', roll: '1d4' }] }`",
  'consumables.38': "`{ on: 'fall', cost: { ap: 1 }, if: 'dist(self, tgt) <= 12 && allyOrSelf(self, tgt)', effect: { k: 'cancel' } }`",
  'consumables.39': "nothing to write: range, LOS, and areas are tested again after the Reactions, and whoever is no legal target any more is left out",
  'gear.27': "`{ on: 'use', cost: { ap: 0 }, limit: 'round', if: 'by.undead && enemy(self, by) && dist(self, by) <= 6', effect: { k: 'cancel' } }`; rising again answers atk.tag('undying')",
  'heroes.27': "`{ on: 'declare', cost: { ap: 1 }, commit: { at: 'force', if: \"e('ent') != 'act.push' && e('ent') != 'act.trip'\" } }`: without an effect it makes them ignore exactly that forced movement or Prone",
  'heroes.30': "`{ op: 'attack', who: 'self', at: 'by', how: 'melee', chain: false, mods: [{ q: 'barRx', v: 'block' }] }`; words: block dodge parry reflex damage all",
  'heroes.34': "`{ at: 'dodged', after: true, do: [{ op: 'shift', who: 'self', d: 2, may: true }] }`",
  'heroes.36': "`{ on: 'redirect', cost: { ap: 1 }, protects: 'choose', who: 'ally', if: 'dist(self, tgt) <= 2', effect: { k: 'redirect', to: 'self', legal: true } }`; it works for Powers and abilities too, and never for an area",
  'monsters.29': "`{ at: 'damaged', after: true, if: 'atk.melee', do: [{ op: 'damage', to: 'by', roll: '1d6', type: 'acid' }] }`",
  'powers-1.5': "`emp` of the Power as always, and each option that can be paid for is offered with the Reaction: emp: [{ nrg: 1, do: [`{ op: 'grant', to: 'self', rule: { mods: [{ q: 'av', v: 1 }] }, until: 'roundEnd' }`] }]",
  'powers-1.6': "`{ op: 'grant', to: 'tgt', rule: { mods: [{ q: 'av', v: 2 }] }, until: 'source' }` is about the triggering attack; Censure: `{ op: 'grant', to: 'by', rule: { mods: [{ q: 'cast', v: -3 }] }, until: 'source' }`",
  'powers-1.7': "`{ on: 'declare', cost: { ap: 1 }, protects: 'choose', who: 'ally', if: 'atk.damaging', commit: 'zeroBefore', do: [{ op: 'survive', to: 'tgt', hp: 1, then: [{ op: 'thp', to: 'tgt', n: 12 }] }] }`",
  'powers-1.8': "in a reduce Reaction `react.do` runs once, after the reduction: `{ on: 'declare', cost: { ap: 1 }, protects: 'self', if: 'atk.damaging', effect: { k: 'reduce', roll: '1d6 + INT' }, do: [{ op: 'grant', to: 'self', rule: { mods: [{ q: 'av', v: 1 }] }, until: 'roundEnd' }] }`",
  'powers-1.9': "nothing to write: a Critical Cast adds 1 to the reduction of `react.effect`",
  'powers-1.11': "`{ op: 'nrg', to: 'by', n: 'trig.nrg - 1', if: 'trig.tier == 3' }` in the do of the Power; trig. has every fact of atk., and ap and nrg are what was paid",
  'powers-1.16': "in `react`: `{ on: 'fall', cost: { ap: 1 }, if: 'dist(self, tgt) <= 12', effect: { k: 'cancel' } }`; e('n') is the distance of the fall",
  'powers-1.17': "`{ on: ['cast', 'use'], cost: { ap: 1 }, if: 'enemy(self, by) && dist(self, by) <= 18', do: [] }`; one Reaction for a Power, a scroll, and a Special Ability",
  'powers-1.18': "`{ at: 'attackDeclared', who: 'enemy', if: 'atk.at(self)', do: [{ op: 'check', who: 'it', ab: 'SPI', fail: [{ op: 'divert', who: 'self', if: '!by.boss' }] }] }` in the granted rule",
  'powers-2.6': "nothing to write: whoever is struck later in the same Source gets a window for Reactions of their own",
  'powers-2.13': "`{ op: 'later', if: 'dist(self, by) <= 6', do: [{ op: 'damage', to: 'by', roll: '1d6 + SPI', type: 'arcane' }] }`",
  'powers-2.14': "amount = what was stopped, e('left') = what came through, both in `react.do`: `{ op: 'damage', to: 'by', roll: 'min(amount, 12)', type: 'psychic', if: 'amount > 0' }`, `{ op: 'later', if: \"e('left') == 0\", do: [{ op: 'shift', who: 'self', d: 3, may: true }] }`",
  'powers-2.15': "`{ on: 'resolve', cost: { ap: 1 }, protects: 'none', if: 'atk.area && atk.damaging', target: [{ t: 'point', range: 12 }], effect: { k: 'reduce', roll: '2d8 + SPI', for: 'area', who: 'allies(point, 6)' } }`",
  'powers-2.24': "`{ on: 'stop', cost: { ap: 1 }, if: 'enemy(self, by) && dist(self, by) <= 1', do: [{ op: 'push', to: 'by', d: 2 }] }`",
  'powers-2.38': "`{ q: 'noUse', v: 'attack reflex' }`",
  'scenarios.32': "`{ op: 'secret', title: 'Temporal Instability', do: [{ op: 'check', who: 'tgt', ab: 'SPI', fail: [] }] }`: do runs for each party, self = its Leader, tgt = the chosen Hero",
};

/** Accepts one spec as the loader does, by its first key, or says why not. */
const accepted = (x: Record<string, unknown>): string | null => {
  const id = `${ID}w${n++}`, add = (r: unknown): void => { C.addRule(id, id, { name: 'Example', ...(r as RuleSpec) }); };
  try {
    if ('op' in x) C.addProg(`${id}#do`, id, [x as unknown as Op]);
    else if ('at' in x) add({ on: [x] });
    else if ('q' in x) add({ mods: [x] });
    else if ('t' in x) add({ acts: [{ id: 'a', name: 'A', cost: {}, target: [...(x.path !== undefined ? [{ t: 'object', range: 12 }] : []), x], do: [] }] });
    else add({ reacts: [{ id: 'r', name: 'R', ...x }] });
    return null;
  } catch (e) { return (e as Error).message; }
};

beforeAll(async () => { await ready(); });

describe('the words that content authors asked for', () => {
  it('there are 66, and every spec in the list is accepted as it is written', () => {
    expect(Object.keys(WORDS)).toHaveLength(66);
    const no: string[] = []; let k = 0;
    for (const id in WORDS) for (const m of WORDS[id].matchAll(/`(\{ (?:op|at|q|t|on|with): [^`]*\})`/g)) {
      k++; let x: Record<string, unknown>;
      try { x = new Function(`return (${m[1]});`)() as Record<string, unknown>; } catch (e) { no.push(`${id}: ${(e as Error).message}: ${m[1]}`); continue; }
      // `nowound` stands in one hook only.
      const why = x.op === 'nowound' ? accepted({ at: 'zeroAfter', do: [x] }) : accepted(x);
      if (why) no.push(`${id}: ${why}: ${m[1].slice(0, 90)}`);
    }
    expect(no).toEqual([]);
    expect(k).toBeGreaterThan(80);
  });
});

describe('what was left open', () => {
  // 1238: "Use Interact to open doors". 5481: "This can open or close an unlocked door". 879: closed doors are Blocking Terrain.
  it('pow.arcane.mage-hand (5481, powers-1.33): a door is opened and closed from afar, and a locked one is not', () => {
    const door = rule('door', { acts: [
      { id: 'open', name: 'Open', cost: { ap: 1 }, if: "!o('open') && !o('locked')", do: [{ op: 'object', how: 'set', x: { open: 1 }, pass: true, terrain: { type: 0, h: 0 } }] },
      { id: 'close', name: 'Close', cost: { ap: 1 }, if: "o('open')", do: [{ op: 'object', how: 'set', x: { open: 0 }, pass: false, terrain: { type: 3, h: 3 } }] },
    ] });
    const hand = act('Mage Hand', { cost: { ap: 1 }, target: [{ t: 'object', range: 8, if: "!o('locked')" }], do: [{ op: 'object', how: 'use', of: 't0' }] });
    const t = put(['A.......', '########'], { A: hero({ rules: [hand.r] }) });
    t.run((g) => { addObj(g, { at: t.sq(4, 0), key: 'door', kind: 'door', name: 'Door', rule: door, terrain: { type: 3, h: 3 } }); });
    /** Can A walk past it? The row is one square wide. */
    const way = (): boolean => { try { new Table(t.s, { A: t.id('A') }).move(5, 0); return true; } catch { return false; } };
    t.start('A');
    expect(way()).toBe(false);
    t.act(hand.go, { o: [obj(t, 'door').id] } as never);
    expect([Number(obj(t, 'door').x!.open), t.u('A').ap, way()]).toEqual([1, 8, true]);
    t.act(hand.go, { o: [obj(t, 'door').id] } as never);
    expect([Number(obj(t, 'door').x!.open), t.u('A').ap]).toEqual([0, 7]);
    expect(way()).toBe(false);
    t.set((s) => { s.objs[0].x!.locked = 1; });
    expect(t.no(hand.go, { o: [obj(t, 'door').id] } as never)).not.toBeNull();
  });
  it('object.set (879): `pass: false` takes back what `pass: true` allowed, also without terrain', () => {
    const t = put(['A.....', '######'], { A: hero() });
    t.run((g) => { addObj(g, { at: t.sq(2, 0), key: 'gate', kind: 'door', name: 'Gate' }); });
    const way = (): boolean => { try { new Table(t.s, { A: t.id('A') }).start('A').move(4, 0); return true; } catch { return false; } };
    const set = (pass: boolean): boolean => { run(t, 'A', [{ op: 'object', how: 'set', of: 'obj:gate', pass }]); return way(); };
    expect([way(), set(true), set(false)]).toEqual([false, true, false]);
  });
  // 2624: "make one melee weapon attack against that enemy. The target cannot use Block against this attack; other legal Reactions resolve normally."
  it('gen.counter-attack (2624, heroes.30): mods of one granted attack bar Block from that attack, and from no other', () => {
    const asked = (mods?: RuleSpec['mods']): string[] => {
      const t = put(['AB'], { A: hero(SWORD, [3, 0, 0, 0]), B: foe({ rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'shd.buckler', q: 1 }] } }, [3, 0, 0, 0]) }).start('A');
      t.stop = true;
      run(t, 'A', [{ op: 'attack', who: 'self', at: 'tgt', how: 'melee', free: true, ...(mods ? { mods } : {}) }], { tgt: t.id('B') });
      return t.ask?.point === 'react' ? t.ask.options.map((o) => o.label) : [];
    };
    const plain = asked(), barred = asked([{ q: 'barRx', v: 'block' }]);
    expect(plain).toContain('Block');
    expect(barred).toEqual(plain.filter((x) => x !== 'Block'));
  });
  // 2846: "An adjacent enemy becomes ... Prone". A diagonal neighbour is adjacent.
  it("tal.rogue.opportunist (2846, classes.7): `within: 'adj'` in a commitment takes in a diagonal neighbour, and nobody farther away", () => {
    const r = rule('Opportunist', { reacts: [{ id: 'r', name: 'Opportunist', on: 'declare', cost: { ap: 1 }, commit: { at: 'condGained', who: 'enemy', within: 'adj', if: "cname == 'prone'" }, do: [{ op: 'thp', to: 'self', n: 2 }] }] });
    const go = (rows: string[]): number => { const t = put(rows, { A: hero({ rules: [r] }), B: foe() }).start('B').say('Opportunist'); run(t, 'B', [{ op: 'cond', to: 'self', c: 'prone' }]); return t.u('A').thp; };
    expect([go(['A..', '.B.']), go(['A..', '..B'])]).toEqual([2, 0]);
  });
});

describe('the machinery of scenarios (scenarios.42, scenarios.10)', () => {
  const field = (rows: string[], who: Record<string, One>, def: Partial<ScenarioDef> = {}): Table => {
    const d: ScenarioDef = { id: 'scn.rest', rounds: 8, deploy: { zones: ['a', 'b'], word: 'edge' }, judge: { done: () => false, out: 'one', tie: () => 0 }, ...def };
    SCN.scenarios.set(d.id, d);
    return put(rows, who).set((s) => { s.opts.scenario = d.id; s.map = { ...s.map, id: 'rest' }; });
  };
  afterEach(() => { SCN.scenarios.delete('scn.rest'); });
  // 12234: "the party that dealt the killing blow to the Toll Captain wins." 12087: "total Boar damage".
  it('judge: who dealt the killing blow, and how much damage each party did (12234, 12087)', () => {
    const t = field(['A.W.F'], { A: hero(), W: { m: 'mon.dire-wolf' }, F: foe() }), key = t.u('W').key, j = (): J => new J(t.s, SCN.scenarios.get('scn.rest')!);
    t.set((s) => { s.units[t.id('W')].hp = 5; });
    run(t, 'A', [{ op: 'damage', to: 'tgt', roll: '3', type: 'fire' }], { tgt: t.id('W') });
    expect([j().killer(key), j().slain(key), j().dealt(0, key), j().dealt(1, key)]).toEqual([-1, false, 3, 0]);
    run(t, 'F', [{ op: 'damage', to: 'tgt', roll: '2', type: 'fire' }], { tgt: t.id('W') });
    expect([j().killer(key), j().slain(key), j().dealt(0, key), j().dealt(1, key)]).toEqual([1, true, 3, 2]);
  });
  // 11741: "Randomly assign one Water marker and two Blank markers face down beneath them before play." 12737: "secretly looks at all 3 face-down ... markers".
  it('a hidden face is seen by nobody, then by the party that looks at it, then by all (11741, 12737)', () => {
    const t = field(['A...F'], { A: hero(), F: foe() });
    t.run((g) => { addObj(g, { at: t.sq(2, 0), key: 'cairn', kind: 'marker', name: 'Cairn', secret: 'Water' }); });
    const seen = (): unknown[] => ([0, 1] as const).map((x) => viewFor(t.s, x).objs[0].secret);
    expect(seen()).toEqual([null, null]);
    run(t, 'A', [{ op: 'object', how: 'reveal', of: 'obj:cairn', to: 'self' }]);
    expect(seen()).toEqual(['Water', null]);
    run(t, 'A', [{ op: 'object', how: 'reveal', of: 'obj:cairn' }]);
    expect(seen()).toEqual(['Water', 'Water']);
  });
  // 3268: "A Hireling cannot carry, claim, score, or extract treasure or scenario objectives unless their profile or the scenario explicitly allows it".
  it('rule.6-15 (3268, heroes.41): a Hireling leaves only with a printed permission, a Hero always', () => {
    const may = rule('Leaver', { mods: [{ q: 'custom', if: "e('k') == 'mayLeave'" }] }), exits: ScenarioDef['exits'] = () => [0, 1, 2, 3, 4];
    const leaves = (rules: string[], kind: 'hero' | 'hireling'): boolean => { const t = field(['.A..F'], { A: hero({ rules }), F: foe() }, { exits }).set((s) => { s.units[0].kind = kind; }).start('A'); return buttons(t, 'A').includes('leave'); };
    expect([leaves([], 'hero'), leaves([], 'hireling'), leaves([may], 'hireling')]).toEqual([true, false, true]);
  });
});

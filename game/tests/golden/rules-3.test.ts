// Chapter 3 of the rulebook, lines 989 to 1160: the round, Initiative, the Party Phase, the Monster Phase, the End of Round, and timing.
// Every expected result was worked out by hand from source/Heraldry_RC529.md. Numbers in comments are its lines.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { conclude, JUDGE, mayRecover } from '../../src/engine/battle.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { defOps, OPS } from '../../src/engine/core.ts';
import { begin } from '../../src/engine/index.ts';
import { spawn } from '../../src/engine/summon.ts';
import type { CondName, EffectFile, Ev, Expiry, Mod, Side, State } from '../../src/engine/types.ts';
import { addCond, attach } from '../../src/engine/unit.ts';
import { C, invariants, legal, ready, table, Table, type TableOpts, type Who } from '../kit.ts';

/* ------------------------------------------------------------ small effects */

const say = (text: string): { op: 'note'; text: string } => ({ op: 'note', text });
const ALL = ['move', 'shift', 'attack', 'push', 'trip', 'power', 'scroll', 'item', 'ability', 'interact', 'stand', 'hide', 'wait', 'douse', 'spot', 'reload', 'free'];
const IMP = 'mon.summon.cinder-imp', IMP_POWER = 'pow.sorcery.summon-cinder-imp';
/** Marks and simple effects that this file attaches to combatants. */
const LAB: EffectFile = {
  batch: 'rules-3-lab', source: '989-1160',
  rules: {
    // One mark for each moment that a rule can wait for.
    't3.clock': { name: 'Clock', on: [
      { at: 'roundStart', do: [say('round starts')] }, { at: 'partyPhaseStart', do: [say('party starts')] }, { at: 'partyPhaseEnd', do: [say('party ends')] },
      { at: 'monsterPhaseStart', do: [say('monsters start')] }, { at: 'monsterPhaseEnd', do: [say('monsters end')] }, { at: 'roundEnd', do: [say('round ends')] },
    ] },
    't3.turn': { name: 'Turn', on: [{ at: 'actStart', do: [say('starts')] }, { at: 'actEnd', do: [say('ends')] }] },
    't3.end-mark': { name: 'End mark', on: [{ at: 'roundEnd', do: [say('end of round')] }] },
    't3.start-mark': { name: 'Start mark', on: [{ at: 'roundStart', do: [say('start of round')] }] },
    't3.drain-1': { name: 'Drain 1', on: [{ at: 'roundStart', do: [{ op: 'ap', to: 'self', n: -1 }] }] },
    't3.drain-2': { name: 'Drain 2', on: [{ at: 'roundStart', do: [{ op: 'ap', to: 'self', n: -2 }] }] },
    't3.drain-3': { name: 'Drain 3', on: [{ at: 'roundStart', do: [{ op: 'ap', to: 'self', n: -3 }] }] },
    't3.ap-up': { name: 'More AP', mods: [{ q: 'apMax', v: 1 }] },
    't3.ap-down': { name: 'Less AP', mods: [{ q: 'apMax', v: -1 }] },
    't3.wits': { name: 'Wits', mods: [{ q: 'int', v: 3 }] },
    't3.tactics': { name: 'Tactics', mods: [{ q: 'custom', if: "e('k') == 'init'", v: 1 }] },
    't3.listed': { name: 'Two hazards', on: [{ at: 'roundEnd', do: [say('first listed')] }, { at: 'roundEnd', do: [say('second listed')] }] },
    't3.idle': { name: 'Idle hands', mods: ALL.map((v): Mod => ({ q: 'noUse', v })) },
    't3.bound': { name: 'Bound', mods: [{ q: 'noAct' }] },
    't3.fireproof': { name: 'Fireproof', mods: [{ q: 'immune', v: 'fire' }] },
    't3.reacts': { name: 'Granted Reactions', mods: [{ q: 'canReact' }] },
    't3.free': { name: 'Free action', acts: [{ id: 'free', name: 'Free action', cost: { ap: 0 }, do: [say('free')] }] },
    't3.unmarked': { name: 'Not marked yet', on: [{ at: 'actEnd', if: '!self.acted', do: [say('not marked yet')] }] },
    't3.collapse': { name: 'Collapse', acts: [{ id: 'fall', name: 'Collapse', cost: { ap: 1 }, do: [{ op: 'lose', to: 'self', roll: '20' }] }] },
    't3.call': { name: 'Call', acts: [{ id: 'call', name: 'Call', cost: { ap: 1 }, target: [{ t: 'square', range: 3 }], do: [{ op: 'summon', key: IMP, at: 'point' }] }] },
    't3.call-wait': { name: 'Slow call', acts: [{ id: 'call', name: 'Slow call', cost: { ap: 1 }, target: [{ t: 'square', range: 3 }], do: [{ op: 'summon', key: IMP, at: 'point', act: false }] }] },
    't3.late-call': { name: 'Late call', on: [{ at: 'actStart', who: 'enemy', if: "has(it, 't3.bell')", once: 'adventure', do: [{ op: 'summon', key: IMP, at: 'near', range: 3 }] }] },
    't3.bell': { name: 'Bell' },
    't3.second-wind': { name: 'Second wind', on: [{ at: 'actStart', who: 'enemy', if: "has(it, 't3.bell')", do: [{ op: 'ap', to: 'self', n: 2 }] }] },
    't3.again': { name: 'Again', acts: [{ id: 'again', name: 'Again', cost: { ap: 1 }, target: [{ t: 'unit', who: 'ally', range: 12 }], do: [{ op: 'extraAct', who: 'tgt' }] }] },
    't3.call-now': { name: 'Quick call', acts: [{ id: 'call', name: 'Quick call', cost: { ap: 1 }, target: [{ t: 'square', range: 3 }], do: [{ op: 'summon', key: IMP, at: 'point', act: true }] }] },
    't3.nurse': { name: 'Nurse', on: [{ at: 'roundEnd', do: [{ op: 'heal', to: 'allies(self, 12)', roll: '3' }] }] },
    't3.radiance': { name: 'Radiance', aura: [{ r: 3, who: 'other', on: [{ at: 'roundEnd', do: [{ op: 'lose', to: 'it', roll: '1' }] }] }] },
    't3.offer': { name: 'Offer', on: [{ at: 'roundEnd', may: 'Chant', do: [say('chants')] }] },
    't3.wake-early': { name: 'Wakes early', on: [{ at: 'monsterPhaseStart', do: [{ op: 'wake', who: 'self' }] }] },
    't3.wake-1': { name: 'Wakes with Group 1', on: [{ at: 'actStart', who: 'any', if: 'it.group == 1', do: [{ op: 'wake', who: 'self' }] }] },
    't3.wake-2': { name: 'Wakes with Group 2', on: [{ at: 'actStart', who: 'any', if: 'it.group == 2', do: [{ op: 'wake', who: 'self' }] }] },
    't3.wake-3': { name: 'Wakes with Group 3', on: [{ at: 'actStart', who: 'any', if: 'it.group == 3', do: [{ op: 'wake', who: 'self' }] }] },
    't3.saver': { name: 'Saver', on: [{ at: 'roundEnd', if: 'self.ap >= 2', do: [say('still has 2 AP')] }] },
    't3.ache': { name: 'Ache', on: [{ at: 'roundEnd', do: [{ op: 'lose', to: 'self', roll: '2' }] }] },
    't3.balm': { name: 'Balm', on: [{ at: 'roundEnd', do: [{ op: 'heal', to: 'self', roll: '3' }] }] },
    't3.omen': { name: 'Omen', on: [{ at: 'roundEnd', do: [{ op: 'lose', to: 'self', roll: '1' }] }] },
  },
};

/** True while the Monster AI (9.5) is not in the engine: Monsters then activate and do nothing. */
let noAi = false;
beforeAll(async () => {
  await ready();
  const was = C.problems.length;
  C.load(LAB);
  // 6471: "Place a Cinder Imp using the Summon Power Standard", Range 6". Its own batch takes over once it exists.
  if (!C.powers.has(IMP_POWER)) C.load({ batch: 'rules-3-lab', source: '6471-6477', powers: { [IMP_POWER]: { id: IMP_POWER, target: [{ t: 'square', range: 6 }], do: [{ op: 'summon', key: IMP, at: 'point' }] } } });
  expect(C.problems.slice(was)).toEqual([]);
  if (!OPS.ai) { noAi = true; defOps({ ai(g) { g.pop(); } }); }
});
// Test files share their modules, so the stand-in must not stay behind.
afterAll(() => { if (noAi) delete OPS.ai; });
const judge = JUDGE.round;
afterEach(() => { JUDGE.round = judge; });

/* ----------------------------------------------------------------- driving */

/** Makes these Heroes the Party Leaders of their sides. */
const lead = (t: Table, ...who: string[]): Table => t.set((s) => { for (const k of who) { const u = s.units[t.id(k)]; u.leader = true; s.parties[u.side]!.leader = u.id; } });
/** Plays real rounds from the start of round `r`: Initiative, both phases, and the End of Round. */
function play(t: Table, r = 1): Table {
  const s = cloneState(t.s);
  s.stack = []; s.ask = null; s.round = r - 1;
  // 2016: every party nominates one Hero as its Party Leader. The first, unless a test says otherwise.
  for (const p of s.parties) if (p && p.leader < 0 && p.heroes.length) { p.leader = p.heroes[0]; s.units[p.leader].leader = true; }
  const x = begin(s);
  t.s = x.state; t.last = x.events; t.ev.push(...x.events);
  (t as unknown as { settle(): void }).settle();
  return t;
}
/** Plays a competitive round and lets the winner of Initiative give the first activation to this side (1037). */
function playFirst(t: Table, first: Side, r = 1): Table {
  t.stop = true;
  play(t, r);
  if (t.ask?.point !== 'initiative.order') throw new Error(`The winner should choose who is first, not ${t.ask?.title}`);
  t.answer(t.ask.options.find((o) => o.label === t.s.parties[first]!.name)!.id);
  t.stop = false;
  (t as unknown as { settle(): void }).settle();
  return t;
}
/** The names offered when a side chooses who activates, or the only one, who then activates without a question. */
const offered = (t: Table): string[] => (t.ask?.point === 'activate' ? t.ask.options.filter((o) => !o.no).map((o) => t.s.units[o.u!].name) : t.ask?.point === 'act' ? [t.s.units[t.ask.u].name] : []).sort();
/** Chooses a combatant to activate, and stops when it can act. */
function choose(t: Table, who: string): Table {
  if (t.ask?.point === 'activate') { const o = t.ask.options.find((x) => x.u === t.id(who)); if (!o) throw new Error(`${who} is not offered: ${offered(t).join(', ')}`); t.answer(o.id); }
  if (t.ask?.point !== 'act' || t.ask.u !== t.id(who)) throw new Error(`${who} should be active, not ${offered(t).join(', ')}`);
  return t;
}
/** A whole activation that spends 1 AP on Wait. */
const go = (t: Table, ...who: string[]): Table => { for (const w of who) choose(t, w).act('wait').end(); return t; };
const at = (f: (e: Ev) => boolean, t: Table): number => t.ev.findIndex(f);
/** The story so far in short words: rounds, phases, activations, passes, and marks. */
function story(t: Table, ...only: string[]): string[] {
  const n = (u: number | undefined): string => (u === undefined || u < 0 ? 'world' : t.s.units[u].name), out: string[] = [];
  for (const e of t.ev) {
    if (e.t === 'round.start') out.push(`round ${e.r}`);
    else if (e.t === 'initiative') out.push('initiative');
    else if (e.t === 'phase') out.push(`phase ${e.k}`);
    else if (e.t === 'act.start') out.push(`+${n(e.u)}`);
    else if (e.t === 'act.end') out.push(`-${n(e.u)}`);
    else if (e.t === 'pass') out.push(`pass ${e.side}`);
    else if (e.t === 'note' && e.k === 'text') out.push(`${n(e.u)}: ${e.text}`);
  }
  return only.length ? out.filter((x) => only.some((o) => x.includes(o))) : out;
}
/** Everyone who started an activation, in order. */
const acted = (t: Table): string[] => t.evs('act.start').map((e) => t.s.units[e.u!].name);
const until = (l: string[], x: string): string[] => { const i = l.indexOf(x); return i < 0 ? l : l.slice(0, i); };

const plain = (o: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], ...o });
const foe = (o: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...o });
const armed = { items: [{ e: 'wpn.longsword', q: 1 }] };
/** 28 squares of open ground: Monsters beyond them see nobody (7661: 12"). */
const GAP = '.'.repeat(28);
const bones = (o: Partial<Who> = {}): Who => ({ m: 'mon.skeleton-warrior', ...o });
/** A PvE table whose first round has this phase order: 12 or higher puts the Party Phase first (14753). */
const pve = (o: TableOpts, d20 = 12): Table => { const t = table({ mode: 'pve', ...o }); t.dice([20, d20]); return play(t).free(); };
/** A competitive table on which this side wins Initiative, 15 to 5, and acts first. */
const duel = (o: TableOpts, first: Side = 0): Table => { const t = table({ mode: 'pvpve', ...o }); t.dice([20, first ? 5 : 15], [20, first ? 15 : 5]); return playFirst(t, first).free(); };
/** The totals of an Initiative roll, side 0 first. */
const totals = (t: Table, i = 0): number[] => t.evs('initiative')[i].rolls.map((x: { total: number }) => x.total);
/** Everything that happened before Round 2. */
const roundOne = (t: Table, k: string): Ev[] => t.ev.slice(0, at((e) => e.t === 'round.start' && e.r === 2, t)).filter((e) => e.t === k);
const cond = (t: Table, who: string, c: CondName): Table => t.run((g) => { addCond(g, g.s.units[t.id(who)], c); });
const has = (t: Table, who: string, r: string): boolean => t.u(who).rules.some((x) => x.r === r);
const effect = (t: Table, who: string, r: string, exp: Expiry): Table => t.run((g) => { attach(g, g.s.units[t.id(who)], r, t.id(who), exp); });

/* ==================================================================== tests */

describe('3 and 3.1: the round', () => {
  it('rule.3 (989): a round is the Initiative Phase, Party Phase, Monster Phase, and End of Round, in that order', () => {
    const t = pve({ rows: [`A${GAP}W`], who: { A: plain(), W: bones() } });
    go(t, 'A');
    expect(until(story(t), 'round 2')).toEqual(['round 1', 'initiative', 'phase party', '+A', '-A', 'pass 0', 'phase monster', '+W', '-W', 'phase end']);
  });
  it('rule.3-1 (993): the Initiative Phase refreshes AP, then determines Initiative, then resolves start-of-round effects', () => {
    // 997 to 999. A begins without AP. The refresh is before Initiative, and the mark after it, before any activation.
    const t = pve({ rows: ['A'], who: { A: plain({ ap: 0, rules: ['t3.clock'] }) } });
    const ap = at((e) => e.t === 'round.start' && e.ap?.[t.id('A')] === 3, t), ini = at((e) => e.t === 'initiative', t), mark = at((e) => e.text === 'round starts', t), act = at((e) => e.t === 'act.start', t);
    expect([ap, ini, mark, act].every((x) => x >= 0)).toBe(true);
    expect([ap, ini, mark, act]).toEqual([ap, ini, mark, act].sort((a, b) => a - b));
    expect(t.u('A').ap).toBe(3);
  });
  it('rule.3-1 (1004): Heroes, Hirelings, and allied Summons act in the Party Phase, and Monsters do not', () => {
    const t = pve({ rows: [`AHS${GAP}W`], who: { A: plain(), H: { hire: 'hire.squire' }, S: { m: IMP, side: 0 }, W: bones() } });
    expect(offered(t)).toEqual(['A', 'H', 'S']);
    go(t, 'H', 'S', 'A');
    const s = story(t);
    expect(s.indexOf('+W')).toBeGreaterThan(s.indexOf('phase monster'));
    expect(acted(t).slice(0, 4)).toEqual(['H', 'S', 'A', 'W']);
  });
  it('rule.3-1 (1005): each allied combatant activates once per round, even with AP left', () => {
    const t = pve({ rows: ['AB'], who: { A: plain(), B: plain() } });
    go(t, 'A');
    // A has 2 AP left, but only B is still eligible.
    expect(t.u('A').ap).toBe(2);
    expect(offered(t)).toEqual(['B']);
    go(t, 'B');
    expect(acted(t).slice(0, 2)).toEqual(['A', 'B']);
    expect(story(t).indexOf('round 2')).toBeGreaterThan(story(t).indexOf('pass 0'));
  });
  it('rule.3-1 (1019): a new round begins after the previous round ends', () => {
    const t = pve({ rows: ['A'], who: { A: plain({ rules: ['t3.clock'] }) } });
    go(t, 'A');
    const s = story(t);
    expect(s.indexOf('round 2')).toBeGreaterThan(s.indexOf('A: round ends'));
    expect(t.s.round).toBe(2);
    go(t, 'A');
    expect(t.s.round).toBe(3);
  });
  it('rule.3-1 (1019): no new round begins when the scenario ends first', () => {
    JUDGE.round = (g) => conclude(g, { winner: 0, grade: 'major', why: 'test', coins: [0, 0] });
    const t = pve({ rows: ['A'], who: { A: plain() } });
    go(t, 'A');
    expect(t.s.over).not.toBe(null);
    expect(t.evs('round.start')).toHaveLength(1);
  });
  it('rule.3-1 (1021): with the Monster Phase first, both phases still resolve once before the End of Round', () => {
    // 14754: a total of 11 puts the Monster Phase first.
    const t = pve({ rows: [`A${GAP}W`], who: { A: plain(), W: bones() } }, 11);
    go(t, 'A');
    expect(until(story(t), 'round 2')).toEqual(['round 1', 'initiative', 'phase monster', '+W', '-W', 'phase party', '+A', '-A', 'pass 0', 'phase end']);
  });
});

describe('3.2: the Initiative Phase', () => {
  it('rule.3-2 (1025): AP are refreshed to the maximum, not added to what is left', () => {
    const t = pve({ rows: ['AH'], who: { A: plain({ ap: 2 }), H: { hire: 'hire.squire', ap: 1 } } });
    // 572: 3 AP for a Hero and 2 AP for a Hireling. Not 5 and 3.
    expect([t.u('A').ap, t.u('H').ap]).toEqual([3, 2]);
    go(t, 'A', 'H');
    expect(t.s.round).toBe(2);
    expect([t.u('A').ap, t.u('H').ap]).toEqual([3, 2]);
  });
  it('rule.3-2 (1025): only combatants on the battlefield with an AP maximum are refreshed', () => {
    // 572 and 574: Hero 3, Hireling 2, a Summon with no listed AP 2, a Monster none. R is not on the battlefield and keeps its 1 AP.
    const t = pve({ rows: [`AHS${GAP}W`], who: { A: plain({ ap: 0 }), H: { hire: 'hire.squire', ap: 0 }, S: { m: IMP, side: 0, ap: 0 }, R: plain({ ap: 1 }), W: bones() } });
    expect(['A', 'H', 'S', 'R', 'W'].map((k) => t.u(k).ap)).toEqual([3, 2, 2, 1, 0]);
  });
  it('rule.3-2 (1025): another rule can change how many AP are refreshed', () => {
    const t = pve({ rows: ['ABD'], who: { A: plain({ rules: ['t3.ap-up'] }), B: plain({ rules: ['t3.ap-down'] }), D: plain() } });
    expect(['A', 'B', 'D'].map((k) => t.u(k).ap)).toEqual([4, 2, 3]);
  });
  it('rule.3-2 (1027): each side rolls 1d20 and adds the INT and SPI of its Party Leader, and the higher total wins', () => {
    // Side 0: 10 + INT 2 + SPI 1 = 13. Side 1: 12 + 0 + 0 = 12, although its Leader has STR 4 and DEX 4. Side 0 wins with the lower die.
    // X, who is not the Leader, has INT 4 and SPI 4: 12 + 8 = 20 would win for side 1.
    const t = table({ mode: 'pvpve', rows: ['A..BX'], who: { A: { plain: [0, 0, 2, 1] }, B: foe({ plain: [4, 4, 0, 0] }), X: foe({ plain: [0, 0, 4, 4] }) } });
    lead(t, 'A', 'B').dice([20, 10], [20, 12]);
    play(t);
    expect(t.left).toBe(0);
    expect(t.evs('initiative')[0]).toMatchObject({ winner: 0 });
    expect(totals(t)).toEqual([13, 12]);
  });
  it('rule.3-2 (1027): solo and cooperative play uses PvE Initiative, without the Party Leader', () => {
    // 14751 to 14754: 11 stays 11, although the Leader has INT 4 and SPI 4, so the Monster Phase is first. One roll only.
    const o: TableOpts = { rows: [`A${GAP}W`], who: { A: { plain: [0, 0, 4, 4] }, W: bones() } };
    const t = lead(table(o), 'A').dice([20, 11]);
    play(t).free();
    expect(t.s.monstersFirst).toBe(true);
    expect(story(t, 'phase')).toEqual(['phase monster', 'phase party']);
    const u = lead(table(o), 'A').dice([20, 12]);
    play(u);
    expect(u.left).toBe(0);
    expect(u.s.monstersFirst).toBe(false);
    expect(story(u, 'phase')).toEqual(['phase party']);
  });
  it('rule.3-2 (1029): a side whose Party Leader is off the battlefield chooses another of its Heroes there', () => {
    // The Leader L (INT 5) is off the battlefield. C (+1) and D (+3) may be chosen, and the Hireling H and the Summon S may not. With D: 10 + 3 = 13 against 12.
    const t = table({ mode: 'pvpve', rows: ['CDHS...B'], who: { L: { plain: [0, 0, 5, 0] }, C: { plain: [0, 0, 1, 0] }, D: { plain: [0, 0, 2, 1] }, H: { hire: 'hire.squire' }, S: { m: IMP, side: 0 }, B: foe() } });
    lead(t, 'L', 'B').say('D').dice([20, 10], [20, 12]);
    play(t);
    const q = t.asked.filter((x) => x.point !== 'initiative.order' && x.side === 0)[0];
    expect(q?.options.map((o) => o.u).sort()).toEqual([t.id('C'), t.id('D')]);
    expect(totals(t)).toEqual([13, 12]);
    expect(t.s.init).toBe(0);
  });
  it('rule.3-2 (1029): a Knocked Out Party Leader who lies on the battlefield still provides the modifier', () => {
    // Only "not on the battlefield" replaces the Leader: 10 + 3 = 13 against 12.
    const t = table({ mode: 'pvpve', rows: ['AC...B'], who: { A: { plain: [0, 0, 3, 0], hp: 0, cond: { knockedOut: true, prone: true } }, C: plain(), B: foe() } });
    lead(t, 'A', 'B').dice([20, 10], [20, 12]);
    play(t);
    expect(totals(t)).toEqual([13, 12]);
  });
  it('rule.3-2 (1029): a side with no Hero on the battlefield rolls 1d20 with no modifiers', () => {
    // B, the Leader with INT 4 and SPI 4, is off the battlefield, and the Hireling H gives nothing: 12 stays 12, against 10 + 3 = 13.
    const t = table({ mode: 'pvpve', rows: ['A...H'], who: { A: { plain: [0, 0, 3, 0] }, B: foe({ plain: [0, 0, 4, 4] }), H: { hire: 'hire.squire', side: 1 } } });
    lead(t, 'A', 'B').dice([20, 10], [20, 12]);
    play(t);
    expect(totals(t)).toEqual([13, 12]);
    expect(t.s.init).toBe(0);
  });
  it('rule.3-2 (1033): a tie goes to the higher DEX of the two Heroes used for the roll', () => {
    // 10 + INT 2 = 12 and 12 + 0 = 12. A has DEX 1 and B has DEX 3. X has DEX 5, but was not used for the roll. No third die.
    const t = table({ mode: 'pvpve', rows: ['AX..B'], who: { A: { plain: [0, 1, 2, 0] }, X: { plain: [0, 5, 0, 0] }, B: foe({ plain: [0, 3, 0, 0] }) } });
    lead(t, 'A', 'B').dice([20, 10], [20, 12]);
    play(t);
    expect(t.s.init).toBe(1);
    expect(t.left).toBe(0);
  });
  it('rule.3-2 (1033): DEX does not break a tie when one side used no Hero', () => {
    // 10 and 10. B is off the battlefield, so side 1 rolls without a Hero, and the DEX 4 of A counts for nothing. Round 1: roll off again, 5 and 9.
    const t = table({ mode: 'pvpve', rows: ['A...H'], who: { A: { plain: [0, 4, 0, 0] }, B: foe(), H: { hire: 'hire.squire', side: 1 } } });
    lead(t, 'A', 'B').dice([20, 10], [20, 10], [20, 5], [20, 9]);
    play(t);
    expect(t.left).toBe(0);
    expect(t.s.init).toBe(1);
  });
  it('rule.3-2 (1035): in Round 1 an unbroken tie is rolled off again, as often as it takes', () => {
    // 10 and 10, then 7 and 7, then 4 and 9.
    const t = table({ mode: 'pvpve', rows: ['A...B'], who: { A: plain(), B: foe() } });
    lead(t, 'A', 'B').dice([20, 10], [20, 10], [20, 7], [20, 7], [20, 4], [20, 9]);
    play(t);
    expect(t.left).toBe(0);
    expect(t.s.init).toBe(1);
  });
  it('rule.3-2 (1035): the new roll of a tie adds the INT and SPI of the same Heroes again', () => {
    // 10 + 2 = 12 and 12 + 0 = 12, with equal DEX. Then 5 + 2 = 7 beats 6 + 0 = 6. Bare dice would give side 1 the round.
    const t = table({ mode: 'pvpve', rows: ['A...B'], who: { A: { plain: [0, 0, 2, 0] }, B: foe() } });
    lead(t, 'A', 'B').dice([20, 10], [20, 12], [20, 5], [20, 6]);
    play(t);
    expect(t.left).toBe(0);
    expect(t.s.init).toBe(0);
  });
  it('rule.3-2 (1027): a bonus that a Hero other than the Party Leader grants to the side counts', () => {
    // As Tactician (2648): while C is on the battlefield, the party gains +1. 10 + 1 = 11 against 10: no tie.
    const t = table({ mode: 'pvpve', rows: ['AC..B'], who: { A: plain(), C: plain({ rules: ['t3.tactics'] }), B: foe() } });
    lead(t, 'A', 'B').dice([20, 10], [20, 10]);
    play(t);
    expect(totals(t)).toEqual([11, 10]);
    expect(t.s.init).toBe(0);
  });
  it('rule.3-2 (1027): a same-named bonus to PvE Initiative counts once, whoever has it', () => {
    // 14751 and 2648: multiple instances do not stack. 10 + 1 = 11 with one Hero who has it, and also with two: the Monster Phase is first.
    const t = table({ rows: ['AC'], who: { A: plain({ rules: ['t3.tactics'] }), C: plain({ rules: ['t3.tactics'] }) } }).dice([20, 10]);
    play(t);
    expect(t.evs('initiative')[0]).toMatchObject({ total: 11 });
    expect(t.s.monstersFirst).toBe(true);
  });
  it('rule.3-2 (1027): a bonus that belongs to the whole battle is added to PvE Initiative once, not once for each combatant', () => {
    // 14751. 9 + 1 = 10, with three allied combatants on the battlefield.
    const t = table({ rows: ['ACH'], who: { A: plain(), C: plain(), H: { hire: 'hire.squire' } } }).dice([20, 9]);
    t.set((x) => { x.global.push({ r: 't3.tactics', id: x.nextId++, own: -1 }); });
    play(t);
    expect(t.evs('initiative')[0]).toMatchObject({ total: 10 });
    expect(t.s.monstersFirst).toBe(true);
  });
  it('rule.3-2 (1034): from Round 2 a tie with equal DEX goes to the side that won the previous round', () => {
    const t = table({ mode: 'pvpve', rows: ['A...B'], who: { A: plain(), B: foe() } });
    // Round 1: 5 against 15, side 1 wins. Round 2: 8 and 8, and no further die.
    lead(t, 'A', 'B').dice([20, 5], [20, 15], [20, 8], [20, 8]);
    play(t);
    expect(t.s.init).toBe(1);
    while (t.s.round < 2) go(t, offered(t)[0]);
    expect(t.left).toBe(0);
    expect(t.s.init).toBe(1);
    expect(t.evs('initiative')[1]).toMatchObject({ winner: 1 });
  });
  it('rule.3-2 (1033): higher DEX comes before the winner of the previous round', () => {
    const t = table({ mode: 'pvpve', rows: ['A...B'], who: { A: { plain: [0, 1, 0, 0] }, B: foe() } });
    lead(t, 'A', 'B').dice([20, 5], [20, 15], [20, 8], [20, 8]);
    play(t);
    expect(t.s.init).toBe(1);
    while (t.s.round < 2) go(t, offered(t)[0]);
    expect(t.s.init).toBe(0);
  });
  it('rule.3-2 (1037): the winner chooses which side activates first, and may choose the other side', () => {
    const t = table({ mode: 'pvpve', rows: ['A...B'], who: { A: plain(), B: foe() } });
    lead(t, 'A', 'B');
    for (const [first, who] of [[0, 'A'], [1, 'B']] as const) {
      const x = new Table(t.s, { A: t.id('A'), B: t.id('B') }).dice([20, 5], [20, 15]);
      x.stop = true;
      play(x);
      expect(x.s.init).toBe(1);
      expect(x.ask).toMatchObject({ point: 'initiative.order', side: 1 });
      expect(x.ask!.options.map((o) => o.label)).toEqual(['Party', 'Rivals']);
      x.stop = false;
      x.answer(x.ask!.options[first].id);
      expect(acted(x)).toEqual([who]);
    }
  });
  it('rule.3-2 (1039): an effect that ends at the start of the round still counts in the Initiative roll', () => {
    // INT +3 until the start of Round 3: 10 + 3 = 13 against 12, and then it ends.
    const t = lead(table({ mode: 'pvpve', rows: ['A...B'], who: { A: plain(), B: foe() } }), 'A', 'B');
    effect(t, 'A', 't3.wits', { t: 'roundStart', r: 3 }).dice([20, 10], [20, 12]);
    play(t, 3);
    expect(totals(t)).toEqual([13, 12]);
    expect(has(t, 'A', 't3.wits')).toBe(false);
  });
  it('rule.3-2 (1041): the example of Round 3', () => {
    // Both sides refresh AP. The Road Wardens roll 14 + INT 2 + SPI 1 = 17, the others 14. The Road Wardens win and choose to act second.
    // A Power that lasts until the start of Round 3 ends after Initiative is determined.
    const t = lead(table({ mode: 'pvpve', rows: ['A...B'], who: { A: { plain: [0, 0, 2, 1], ap: 1 }, B: foe({ ap: 0 }) } }), 'A', 'B');
    effect(t, 'A', 't3.fireproof', { t: 'roundStart', r: 3 }).dice([20, 14], [20, 14]);
    playFirst(t, 1, 3);
    expect([t.u('A').ap, t.u('B').ap]).toEqual([3, 3]);
    expect(t.evs('initiative')[0]).toMatchObject({ winner: 0 });
    expect(totals(t)).toEqual([17, 14]);
    expect(acted(t)).toEqual(['B']);
    expect(at((e) => e.t === 'rule.end', t)).toBeGreaterThan(at((e) => e.t === 'initiative', t));
    expect(has(t, 'A', 't3.fireproof')).toBe(false);
  });
});

describe('3.3: the Party Phase', () => {
  it('rule.3-3 (1045): sides alternate one combatant at a time, beginning with the side that was chosen', () => {
    for (const first of [0, 1] as const) {
      const t = duel({ rows: ['AC...BD'], who: { A: plain(), C: plain(), B: foe(), D: foe() } }, first), sides: Side[] = [];
      expect(offered(t)).toEqual(first ? ['B', 'D'] : ['A', 'C']);
      while (t.s.round < 2) { const k = offered(t)[0]; sides.push(t.u(k).side); go(t, k); }
      expect(sides).toEqual(first ? [1, 0, 1, 0] : [0, 1, 0, 1]);
    }
  });
  it('rule.3-3 (1049): only combatants on the battlefield, of that side, with at least 1 AP, are eligible', () => {
    // C has 3 - 3 = 0 AP, D has 3 - 2 = 1 AP, R is not on the battlefield, and B belongs to the other side.
    const t = duel({ rows: ['ACD...B'], who: { A: plain(), C: plain({ rules: ['t3.drain-3'] }), D: plain({ rules: ['t3.drain-2'] }), R: plain(), B: foe() } });
    expect([t.u('C').ap, t.u('D').ap]).toEqual([0, 1]);
    expect(offered(t)).toEqual(['A', 'D']);
  });
  it('rule.3-3 (1053): someone whom another rule prevents from activating is not eligible', () => {
    // 1938: a Knocked Out combatant cannot activate, although C has 3 AP.
    const t = pve({ rows: ['ABC'], who: { A: plain(), B: plain(), C: plain({ hp: 0, ap: 0, cond: { knockedOut: true, prone: true } }) } });
    expect(t.u('C').ap).toBe(3);
    expect(offered(t)).toEqual(['A', 'B']);
  });
  it.each(['stunned', 'sleeping'] as const)('rule.3-3 (1055): a combatant with 0 AP who is %s may activate to end the condition, and does nothing else', (c) => {
    const t = pve({ rows: ['ABC'], who: { A: plain({ cond: { [c]: true }, rules: ['t3.drain-3', 't3.turn'] }), B: plain({ rules: ['t3.drain-3'] }), C: plain() } });
    // A and B have 3 - 3 = 0 AP. Only A has the condition, so A is eligible and B is not.
    expect(['A', 'B', 'C'].map((k) => t.u(k).ap)).toEqual([0, 0, 3]);
    expect(offered(t)).toEqual(['A', 'C']);
    t.answer(t.ask!.options.find((o) => o.u === t.id('A'))!.id);
    if (t.ask?.point === 'act' && t.ask.u === t.id('A')) { expect(t.no('wait')).not.toBe(null); t.end(); }
    expect(t.u('A').cond.some((x) => x.c === c)).toBe(false);
    expect(t.evs('action')).toEqual([]);
    expect(story(t, 'A:')).toEqual(['A: starts', 'A: ends']);
    expect(t.u('A').acted).toBe(true);
    expect(offered(t)).toEqual(['C']);
  });
  it('rule.3-3 (1055): a Stunned combatant spends no AP during the activation', () => {
    const t = pve({ rows: ['AB'], who: { A: plain({ cond: { stunned: true } }), B: plain() } });
    if (t.ask?.point === 'activate') t.answer(t.ask.options.find((o) => o.u === t.id('A'))!.id);
    if (t.ask?.point === 'act' && t.ask.u === t.id('A')) { expect(t.no('wait')).not.toBe(null); t.end(); }
    // Still in Round 1: A has activated, kept 3 AP, and is no longer Stunned.
    expect(t.s.round).toBe(1);
    expect(t.u('A').acted).toBe(true);
    expect(t.u('A').ap).toBe(3);
    expect(t.u('A').cond).toEqual([]);
    expect(offered(t)).toEqual(['B']);
  });
  it('rule.3-3 (1055): a Stunned combatant must meet every other requirement', () => {
    // A has activated already, and is Stunned afterwards with AP left: it does not activate again.
    const t = pve({ rows: ['ABC'], who: { A: plain(), B: plain(), C: plain() } });
    go(t, 'A');
    cond(t, 'A', 'stunned');
    choose(t, 'B').act('wait').end();
    expect(offered(t)).toEqual(['C']);
    go(t, 'C');
    expect(acted(t).slice(0, 3)).toEqual(['A', 'B', 'C']);
    expect(until(story(t), 'round 2').filter((x) => x === '+A')).toHaveLength(1);
  });
  it('rule.3-3 (1057): start and end effects trigger once for an activation, however many actions it has', () => {
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['t3.turn'] }), B: plain() } });
    choose(t, 'A').act('wait').act('wait').act('wait').end();
    expect(story(t, 'A:')).toEqual(['A: starts', 'A: ends']);
  });
  it('rule.3-3 (1059): a Summon created by a Power activates right after the current activation, before the other side', () => {
    // A casts Summon Cinder Imp [1 AP, 2 NRG] (6471): 1d20 = 15 + SPI 3 = 18, a success. The other side would be next, but the Imp is an exception.
    const t = duel({ rows: ['AC..........B.D'], who: { A: { plain: [0, 0, 0, 3], nrg: 5, rec: { cls: 'cls.sorcerer', powers: [IMP_POWER], lvl: 1 } }, C: plain(), B: foe(), D: foe() } });
    choose(t, 'A').dice([20, 15]).act(`power:${IMP_POWER}`, [2, 2]).free();
    const imp = t.s.units[t.s.units.length - 1];
    expect(imp).toMatchObject({ kind: 'summon', side: 0, at: 'in', ap: 2 });
    t.act('wait').end();
    expect(t.ask).toMatchObject({ point: 'act', u: imp.id });
    t.act('wait').end();
    // That was the Summon's only activation this round (5342).
    while (t.s.round < 2) go(t, offered(t)[0]);
    expect(until(story(t), 'round 2').filter((x) => x === `+${imp.name}`)).toHaveLength(1);
    expect(acted(t)[acted(t).indexOf('A') + 1]).toBe(imp.name);
  });
  it.each([['its rule says nothing more', 't3.call'], ['its rule also says act: false', 't3.call-wait']])('rule.3-3 (1059): a Summon not created by a Power waits until its side can next activate someone (%s)', (_, rule) => {
    // An ability, not a Power, places the Imp. After A, side 1 has its turn, and only then may side 0 choose the Imp.
    const t = duel({ rows: ['AC..........B.D'], who: { A: plain({ rules: [rule] }), C: plain(), B: foe(), D: foe() } });
    choose(t, 'A').act(`ability:${rule}#act.call`, [2, 2]);
    const imp = t.s.units[t.s.units.length - 1];
    expect(imp).toMatchObject({ kind: 'summon', side: 0, at: 'in', ap: 2 });
    t.end();
    const next = offered(t);
    expect(next).not.toContain(imp.name);
    expect(t.u(next[0]).side).toBe(1);
    go(t, next[0]);
    expect(offered(t)).toEqual(['C', imp.name].sort());
  });
  it('rule.3-3 (1059): once a side has Passed, its new Summon waits until the next round', () => {
    // Side 0 has only A. After A, B, and the Pass of side 0, D starts to act, and that creates an Imp for side 0.
    const t = duel({ rows: ['A...........B.D'], who: { A: plain({ rules: ['t3.late-call'] }), B: foe(), D: foe({ rules: ['t3.bell'] }) } });
    go(t, 'A', 'B');
    choose(t, 'D');
    expect(story(t, 'pass', '+').slice(-2)).toEqual(['pass 0', '+D']);
    const imp = t.s.units[t.s.units.length - 1];
    expect(imp).toMatchObject({ kind: 'summon', side: 0, at: 'in', ap: 2 });
    t.act('wait').end();
    expect(t.s.round).toBe(2);
    expect(until(story(t), 'round 2')).not.toContain(`+${imp.name}`);
    while (t.s.round < 3) go(t, offered(t)[0]);
    expect(until(story(t), 'round 3')).toContain(`+${imp.name}`);
  });
});

describe('3.3.1: activating a combatant', () => {
  it('rule.3-3-1 (1063): start effects, then actions, then end effects, and only then the mark', () => {
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['t3.turn', 't3.unmarked'] }), B: plain() } });
    choose(t, 'A');
    expect(story(t, 'A')).toEqual(['+A', 'A: starts']);
    t.act('wait');
    expect(story(t, 'A')).toEqual(['+A', 'A: starts']);
    t.end();
    expect(t.u('A').acted).toBe(true);
    // Step 4 comes before step 5: the end effects still see someone who has not been marked. Their order is not fixed.
    expect(story(t, 'A:').sort()).toEqual(['A: ends', 'A: not marked yet', 'A: starts']);
  });
  it('rule.3-3-1 (1067): at least 1 AP must be spent before the activation can end', () => {
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['t3.free'] }), B: plain() } });
    choose(t, 'A');
    const end = (): string | null => legal.check(t.s, { n: t.ask!.n, act: { k: 'end' } });
    expect(end()).not.toBe(null);
    // An action that costs 0 AP is not enough.
    t.act('ability:t3.free#act.free');
    expect(story(t, 'free')).toEqual(['A: free']);
    expect(t.u('A').ap).toBe(3);
    expect(end()).not.toBe(null);
    t.act('wait');
    expect(end()).toBe(null);
  });
  it('rule.3-3-1 (1067): further AP may be spent, in any order, until none are left', () => {
    const t = pve({ rows: ['A.B'], who: { A: plain(), B: plain() } });
    // Move [1 AP], Wait [1 AP], and Move [1 AP]: 3 AP. Nothing else is possible, so the activation ends by itself (1073, 1074).
    choose(t, 'A').move(0, 3).act('wait').move(0, 5);
    expect(t.u('A').ap).toBe(0);
    expect(t.u('A').sq).toBe(t.sq(0, 5));
    expect(t.u('A').acted).toBe(true);
    expect(offered(t)).toEqual(['B']);
  });
  it('rule.3-3-1 (1067): a combatant that cannot perform any action spends no AP and goes on to its end effects', () => {
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['t3.idle', 't3.turn'] }), B: plain() } });
    t.answer(t.ask!.options.find((o) => o.u === t.id('A'))!.id);
    if (t.ask?.point === 'act' && t.ask.u === t.id('A')) {
      expect(legal.actions(t.s, t.id('A')).filter((x) => !x.no && x.id !== 'end').map((x) => x.id)).toEqual([]);
      expect(legal.check(t.s, { n: t.ask.n, act: { k: 'end' } }), 'nothing is possible, so the activation must be able to end').toBe(null);
      t.decide({ n: t.ask.n, act: { k: 'end' } });
    }
    expect(t.s.round).toBe(1);
    expect(story(t, 'A:')).toEqual(['A: starts', 'A: ends']);
    expect(t.u('A').ap).toBe(3);
    expect(t.u('A').acted).toBe(true);
    expect(offered(t)).toEqual(['B']);
  });
  it('rule.3-3-1 (1067): the same holds for a combatant that a rule keeps from acting', () => {
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['t3.bound', 't3.turn'] }), B: plain() } });
    if (t.ask?.point === 'activate' && offered(t).includes('A')) t.answer(t.ask.options.find((o) => o.u === t.id('A'))!.id);
    if (t.ask?.point === 'act' && t.ask.u === t.id('A')) t.end();
    expect(story(t, 'A:')).toEqual(['A: starts', 'A: ends']);
    expect(t.u('A').ap).toBe(3);
    expect(offered(t)).toEqual(['B']);
  });
  it('rule.3-3-1 (1075): the controller may end the activation after 1 AP, and the rest is kept', () => {
    const t = pve({ rows: ['AB'], who: { A: plain(), B: plain() } });
    choose(t, 'A').act('wait').end();
    expect(t.u('A').ap).toBe(2);
    expect(t.u('A').acted).toBe(true);
    expect(offered(t)).toEqual(['B']);
  });
  it('rule.3-3-1 (1076): a Hero reduced to 0 HP during their own activation stops at once, skips the end effects, and is marked', () => {
    // 1776: remaining actions and step 4 are skipped, so Bleeding (2 HP) and the end mark do not come. AP are kept: 3 - 1 = 2.
    // Injuries Roll 5, Mangled Arm (1829): remains Knocked Out.
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['t3.collapse', 't3.turn'], cond: { bleeding: true } }), B: plain() } });
    choose(t, 'A').dice([20, 5]).act('ability:t3.collapse#act.fall').free();
    expect(t.u('A').hp).toBe(0);
    expect(story(t, 'A:')).toEqual(['A: starts']);
    expect(t.u('A').acted).toBe(true);
    expect(t.u('A').ap).toBe(2);
    expect(t.u('A').wounds).toBe(1);
    expect(offered(t)).toEqual(['B']);
  });
  it('rule.3-3-1 (1076): the activation ends even when the Injuries Roll returns the Hero to 1 HP', () => {
    // Injuries Roll 17, Broken Ribs (1841): returns to 1 HP and Stands. The activation ended when the Hero was reduced to 0 HP.
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['t3.collapse', 't3.turn'] }), B: plain() } });
    choose(t, 'A').dice([20, 17]).act('ability:t3.collapse#act.fall').free();
    expect(t.u('A').hp).toBe(1);
    expect(t.u('A').acted).toBe(true);
    expect(story(t, 'A:')).toEqual(['A: starts']);
    expect(offered(t)).toEqual(['B']);
  });
  it('rule.3-3-1 (1078): nobody activates again after their activation ends, even if they gain AP', () => {
    const t = pve({ rows: ['AB'], who: { A: plain(), B: plain() } });
    go(t, 'A');
    choose(t, 'B');
    t.set((s) => { s.units[t.id('A')].ap = 3; });
    t.act('wait').end();
    expect(until(story(t), 'round 2').filter((x) => x.startsWith('+'))).toEqual(['+A', '+B']);
  });
  /** A grants B an activation, and B grants A one inside it (7519: "even if they already activated this round"). A has 4 AP. */
  const twice = (t: Table): Table => t.act('ability:t3.again#act.again', 'B').act('ability:t3.again#act.again', 'A');
  const both = { A: plain({ plain: [3, 0, 0, 0], rec: armed, rules: ['t3.again', 't3.ap-up', 't3.call-now'] }), B: plain({ rules: ['t3.again'] }) };
  it('rule.3-3-1 (1071): an activation that another one interrupts keeps its Multiple Attacks chain, and the inner one has its own', () => {
    // 1751: "The second and each later weapon attack a Hero or Hireling makes during one activation rolls its base damage dice with Disadvantage".
    const t = choose(duel({ rows: ['BAD'], who: { ...both, D: foe({ hp: 60 }) } }), 'A');
    t.dice([10, 4]).act('attack:0', 'D');
    twice(t).dice([10, 4]).act('attack:0', 'D').end();
    expect([t.left, t.ask!.u]).toEqual([0, t.id('B')]);
    t.act('wait').end();
    expect([t.ask!.u, t.u('A').acting]).toEqual([t.id('A'), true]);
    t.dice([10, 5], [10, 4]).act('attack:0', 'D');
    expect(t.left).toBe(0);
  });
  it('rule.3-3-1 (1071): what lasts until the end of an interrupted activation waits for its own end', () => {
    // 1946: "At the end of your next activation, suffer poison damage". The next activation of A is the first of the two.
    const t = choose(pve({ rows: ['ABC'], who: { A: plain({ rules: ['t3.again', 't3.ap-up'], cond: { poisoned: 4 } }), B: plain({ rules: ['t3.again'] }), C: plain() } }), 'A');
    effect(t, 'A', 't3.wits', { t: 'actEnd', u: t.id('A'), n: t.u('A').acts });
    twice(t).act('wait').end().act('wait').end();
    expect([t.ask!.u, has(t, 'A', 't3.wits'), t.u('A').hp]).toEqual([t.id('A'), true, 20]);
    t.dice([4, 3]).end();
    expect([t.left, has(t, 'A', 't3.wits'), t.u('A').hp, t.u('A').cond]).toEqual([0, false, 17, []]);
  });
  it('rule.3-3-1 (1071): a Summon that acts after an activation does not wait for the one around it', () => {
    // 5342: "each placed Summon takes one activation immediately after the caster's activation ends".
    const t = twice(choose(pve({ rows: ['AB'], who: both }), 'A')).act('ability:t3.call-now#act.call', [2, 2]).end();
    expect(t.s.units[t.ask!.u].kind).toBe('summon');
    t.act('wait').end();
    expect(t.ask!.u).toBe(t.id('B'));
  });
});

/** The longsword attack of `by` on `on`, who Dodges if that is offered. */
const strike = (t: Table, by: string, on: string): Table => choose(t, by).say('react.dodge').act('attack:0', on);
const reactedBy = (t: Table, who: string): number => t.evs('react').filter((e) => e.u === t.id(who)).length;

describe('3.3.2: unspent AP and Reactions', () => {
  it('rule.3-3-2 (1082): a Hero keeps unspent AP after an activation and may spend it on a Reaction', () => {
    const t = duel({ rows: ['AB'], who: { A: plain(), B: foe({ plain: [3, 0, 0, 0], rec: armed }) } });
    go(t, 'A');
    expect(t.u('A').ap).toBe(2);
    // Dodge [1 AP] (1653): 2 - 1 = 1.
    strike(t, 'B', 'A');
    expect(reactedBy(t, 'A')).toBe(1);
    expect(t.u('A').ap).toBe(1);
  });
  it('rule.3-3-2 (1082): a Hireling may do the same', () => {
    // 2 AP (572), 1 for Wait, and 1 for Dodge.
    const t = duel({ rows: ['A', 'HB'], who: { A: plain({ rules: ['t3.drain-3'] }), H: { hire: 'hire.squire' }, B: foe({ plain: [3, 0, 0, 0], rec: armed }) } });
    go(t, 'H');
    expect(t.u('H').ap).toBe(1);
    strike(t, 'B', 'H');
    expect(reactedBy(t, 'H')).toBe(1);
    expect(t.evs('ap').filter((e) => e.u === t.id('H')).map((e) => e.now)).toEqual([1, 0]);
  });
  it('rule.3-3-2 (1082): an allied Summon keeps unspent AP but takes no Reactions unless a rule grants them', () => {
    const who = (rules: string[]): TableOpts => ({ rows: ['A', 'SB'], who: { A: plain({ rules: ['t3.drain-3'] }), S: { m: IMP, side: 0, hp: 30, rules }, B: foe({ plain: [3, 0, 0, 0], rec: armed }) } });
    const t = duel(who([]));
    go(t, 'S');
    expect(t.u('S').ap).toBe(1);
    strike(t, 'B', 'S');
    expect(reactedBy(t, 'S')).toBe(0);
    expect(t.u('S').ap).toBe(1);
    const x = duel(who(['t3.reacts']));
    go(x, 'S');
    strike(x, 'B', 'S');
    expect(reactedBy(x, 'S')).toBe(1);
    expect(x.u('S').ap).toBe(0);
  });
  it('rule.3-3-2 (1084): unspent AP never carries into the next round', () => {
    const t = pve({ rows: ['A'], who: { A: plain() } });
    let seen = -1;
    JUDGE.round = (g) => { seen = g.s.units[t.id('A')].ap; };
    go(t, 'A');
    // 2 AP were left. None remain when the round is over, and Round 2 begins with 3.
    expect(seen).toBe(0);
    expect(t.s.round).toBe(2);
    expect(t.u('A').ap).toBe(3);
  });
  it('rule.3-3-2 (1086): a Reaction before activating does not count as activating', () => {
    const t = duel({ rows: ['AB'], who: { A: plain(), B: foe({ plain: [3, 0, 0, 0], rec: armed }) } }, 1);
    strike(t, 'B', 'A').end();
    // A paid 1 of 3 AP, and still activates.
    expect(reactedBy(t, 'A')).toBe(1);
    expect(offered(t)).toEqual(['A']);
    expect(t.u('A').ap).toBe(2);
  });
  it('rule.3-3-2 (1086): a combatant reduced below 1 AP by Reactions can no longer activate', () => {
    // A starts with 3 - 2 = 1 AP and spends it on Dodge. C keeps the party going.
    const t = duel({ rows: ['AB', '....C'], who: { A: plain({ rules: ['t3.drain-2'] }), C: plain(), B: foe({ plain: [3, 0, 0, 0], rec: armed }) } }, 1);
    strike(t, 'B', 'A').end();
    expect(t.u('A').ap).toBe(0);
    expect(offered(t)).toEqual(['C']);
    go(t, 'C');
    expect(until(story(t), 'round 2')).not.toContain('+A');
  });
});

describe('3.3.3: Passing', () => {
  it('rule.3-3-3 (1090): a side cannot Pass while it has an eligible combatant', () => {
    const t = pve({ rows: ['AB'], who: { A: plain(), B: plain() } });
    expect(t.ask!.point).toBe('activate');
    expect(t.ask!.options.every((o) => o.u !== undefined)).toBe(true);
    expect(t.ask!.min).toBe(1);
    for (const pick of [[], ['pass'], ['no']]) expect(legal.check(t.s, { n: t.ask!.n, pick })).not.toBe(null);
  });
  it('rule.3-3-3 (1090): a side with nobody eligible must Pass, and the other side goes on alone', () => {
    const t = duel({ rows: ['A...BCD'], who: { A: plain(), B: foe(), C: foe(), D: foe() } });
    go(t, 'A', 'B', 'C', 'D');
    expect(until(story(t), 'round 2').filter((x) => /^[+p]/.test(x) && !x.startsWith('phase'))).toEqual(['+A', '+B', 'pass 0', '+C', '+D', 'pass 1']);
  });
  it('rule.3-3-3 (1090): a side Passes at its own opportunity, not when its last eligible combatant finishes', () => {
    // E has 0 AP. While B acts, E gains 2 AP, so side 0 has someone eligible when its next opportunity comes.
    const t = duel({ rows: ['AE..BC'], who: { A: plain(), E: plain({ rules: ['t3.drain-3', 't3.second-wind'] }), B: foe({ rules: ['t3.bell'] }), C: foe() } });
    go(t, 'A', 'B');
    expect(t.u('E').ap).toBe(2);
    expect(offered(t)).toEqual(['E']);
  });
  it('rule.3-3-3 (1092): after a Pass nobody on that side activates, even if a later rule gives one of them AP', () => {
    // The same E, but the AP come during the activation of C, after side 0 has Passed.
    const t = duel({ rows: ['AE..B.C'], who: { A: plain(), E: plain({ rules: ['t3.drain-3', 't3.second-wind'] }), B: foe(), C: foe({ rules: ['t3.bell'] }), D: foe() } });
    go(t, 'A', 'B');
    expect(offered(t)).toEqual(['C']);
    choose(t, 'C');
    expect(t.u('E').ap).toBe(2);
    t.act('wait').end();
    expect(until(story(t), 'round 2').filter((x) => x.startsWith('+'))).toEqual(['+A', '+B', '+C']);
  });
  it('rule.3-3-3 (1094): AP left after a Pass may still be spent on Reactions', () => {
    const t = duel({ rows: ['AC', 'B'], who: { A: plain(), B: foe(), C: foe({ plain: [3, 0, 0, 0], rec: armed }) } });
    go(t, 'A', 'B');
    expect(story(t, 'pass')).toEqual(['pass 0']);
    strike(t, 'C', 'A');
    expect(reactedBy(t, 'A')).toBe(1);
    expect(t.u('A').ap).toBe(1);
  });
  it('rule.3-3-3 (1096): the Party Phase ends when all sides have Passed', () => {
    const t = duel({ rows: ['A...BC'], who: { A: plain({ rules: ['t3.clock'] }), B: foe(), C: foe() } });
    go(t, 'A', 'B', 'C');
    const s = until(story(t), 'round 2');
    expect(s.filter((x) => x.startsWith('pass') || x.includes('party ends') || x === 'phase monster' || x === '+C')).toEqual(['pass 0', '+C', 'pass 1', 'A: party ends', 'phase monster']);
  });
});

describe('3.4: the Monster Phase', () => {
  it('rule.3-4 (1100): neutral and hostile Monster Groups resolve in the Monster Phase', () => {
    const t = table({ rows: [`A${GAP}W${GAP}V`], who: { A: plain(), W: bones({ group: 1 }), V: bones({ group: 2 }) } });
    t.set((s) => { s.groups[1].hostileToAll = true; }).dice([20, 12]);
    play(t).free();
    go(t, 'A');
    expect(until(story(t), 'round 2').filter((x) => x.startsWith('+') || x.startsWith('phase'))).toEqual(['phase party', '+A', 'phase monster', '+W', '+V', 'phase end']);
  });
  it('rule.3-4-1 (1106): a Resting Group does not activate, and an Awake Group does', () => {
    const t = pve({ rows: [`A${GAP}WV`], who: { A: plain(), W: bones({ group: 1, asleep: true }), V: bones({ group: 2 }) } });
    go(t, 'A');
    expect(t.s.round).toBe(2);
    expect(acted(t).slice(0, 2)).toEqual(['A', 'V']);
    expect(t.s.groups[0].awake).toBe(false);
  });
  it('rule.3-4-1 (1104): Groups that wake at the start of the Monster Phase activate in it, in their normal place', () => {
    // Group 1 is Resting until the Monster Phase starts. It then acts before Group 2.
    const t = pve({ rows: [`A${GAP}WV`], who: { A: plain(), W: bones({ group: 1, asleep: true, rules: ['t3.wake-early'] }), V: bones({ group: 2 }) } });
    go(t, 'A');
    expect(acted(t).slice(0, 3)).toEqual(['A', 'W', 'V']);
  });
  it('rule.3-4-1 (1104): the waking rules of 9.4 decide whether a Group activates', () => {
    // 7624: a visible enemy within 12" wakes the Group. A stands 14" away and moves to 9".
    const o: TableOpts = { rows: ['A.............W'], who: { A: plain(), W: bones({ asleep: true }) } };
    const t = pve(o);
    choose(t, 'A').move(5, 0).end();
    expect(until(story(t), 'round 2')).toContain('+W');
    // Without the move, 14" is too far: the Group rests.
    const u = pve(o);
    go(u, 'A');
    expect(until(story(u), 'round 2')).not.toContain('+W');
  });
  it('rule.3-4-2 (1110): Groups activate in ascending number order, whatever the order in which they were placed', () => {
    const t = pve({ rows: [`A${GAP}XYZ`], who: { A: plain(), X: bones({ group: 3 }), Y: bones({ group: 1 }), Z: bones({ group: 2 }) } });
    go(t, 'A');
    expect(acted(t).slice(0, 4)).toEqual(['A', 'Y', 'Z', 'X']);
  });
  it('rule.3-4-2 (1112): players are asked nothing about the order of Groups or Monsters', () => {
    const t = pve({ rows: [`A${GAP}XYZ`], who: { A: plain(), X: bones({ group: 1 }), Y: bones({ group: 1 }), Z: bones({ group: 2 }) } });
    go(t, 'A');
    expect(acted(t).slice(0, 4)).toHaveLength(4);
    expect(t.asked.filter((q) => q.point !== 'initiative.order')).toEqual([]);
  });
  it('rule.3-4-2 (1114): a Group that wakes after its place has passed activates next, once the current Group has finished', () => {
    // Group 1 (V) wakes when a member of Group 2 starts to act. The other member of Group 2 comes first, then V, then Group 3.
    for (let seed = 1; seed < 6; seed++) {
      const t = pve({ seed, rows: [`A${GAP}VXYZ`], who: { A: plain(), V: bones({ group: 1, asleep: true, rules: ['t3.wake-2'] }), X: bones({ group: 2 }), Y: bones({ group: 2 }), Z: bones({ group: 3 }) } });
      go(t, 'A');
      const l = acted(t).slice(0, 5);
      expect(l.slice(1, 3).sort()).toEqual(['X', 'Y']);
      expect(l.slice(3)).toEqual(['V', 'Z']);
    }
  });
  it('rule.3-4-2 (1114): a Group that wakes before its place has passed activates in its normal place', () => {
    // Group 3 (V) wakes while Group 1 acts. Group 2 is still before it.
    const t = pve({ rows: [`A${GAP}VXYZ`], who: { A: plain(), V: bones({ group: 3, asleep: true, rules: ['t3.wake-1'] }), X: bones({ group: 1 }), Y: bones({ group: 2 }), Z: bones({ group: 4 }) } });
    go(t, 'A');
    expect(acted(t).slice(0, 5)).toEqual(['A', 'X', 'Y', 'V', 'Z']);
  });
  it('rule.3-4-2 (1114): Groups that wake together are added in ascending number order', () => {
    // Groups 1 (V) and 2 (W) wake while Group 3 acts. W is listed first, so that the order of the pieces does not help. Then Group 4.
    const t = pve({ rows: [`A${GAP}WVXZ`], who: { A: plain(), W: bones({ group: 2, asleep: true, rules: ['t3.wake-3'] }), V: bones({ group: 1, asleep: true, rules: ['t3.wake-3'] }), X: bones({ group: 3 }), Z: bones({ group: 4 }) } });
    go(t, 'A');
    expect(acted(t).slice(0, 5)).toEqual(['A', 'X', 'V', 'W', 'Z']);
  });
  it('rule.3-4-2 (1114): a Group that has activated is not added again', () => {
    // Group 1 is Awake, acts, and is then told to wake again by Group 2.
    const t = pve({ rows: [`A${GAP}VX`], who: { A: plain(), V: bones({ group: 1, rules: ['t3.wake-2'] }), X: bones({ group: 2 }) } });
    go(t, 'A');
    expect(until(story(t), 'round 2').filter((x) => x.startsWith('+'))).toEqual(['+A', '+V', '+X']);
  });
  it('rule.3-4-2 (1116): each Monster of a Group activates once, in an order found by Random Determination', () => {
    // 664: 3 Monsters remain, so a d3, then 2, so a d2, then 1, so no roll.
    const firsts = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const t = pve({ seed, rows: [`A${GAP}XYZ`], who: { A: plain(), X: bones(), Y: bones(), Z: bones() } });
      go(t, 'A');
      const l = until(story(t), 'round 2').filter((x) => x.startsWith('+')).slice(1);
      expect([...l].sort()).toEqual(['+X', '+Y', '+Z']);
      firsts.add(l[0]);
      const end = at((e) => e.t === 'round.start' && e.r === 2, t), start = at((e) => e.t === 'phase' && e.k === 'monster', t);
      const rd = t.ev.slice(start, end).filter((e) => e.t === 'rd' && Array.isArray(e.labels) && (e.labels as string[]).every((x) => ['X', 'Y', 'Z'].includes(x)));
      expect(rd.map((e) => [e.d, e.n])).toEqual([[3, 3], [2, 2]]);
      expect(rd.map((e) => `+${e.pick}`)).toEqual(l.slice(0, 2));
    }
    expect([...firsts].sort()).toEqual(['+X', '+Y', '+Z']);
  });
  it('rule.3-4-2 (1116): one Monster finishes its activation before the next is chosen', () => {
    const t = pve({ rows: [`A${GAP}XY`], who: { A: plain(), X: bones({ rules: ['t3.turn'] }), Y: bones({ rules: ['t3.turn'] }) } });
    go(t, 'A');
    const l = until(story(t), 'round 2').filter((x) => /[XY]/.test(x)), [a, b] = l[0] === '+X' ? ['X', 'Y'] : ['Y', 'X'];
    expect(l).toEqual([a, b].flatMap((k) => [`+${k}`, `${k}: starts`, `${k}: ends`, `-${k}`]));
  });
  it('rule.3-4-2 (1118): a true tie after the AI tie-breakers is settled by Random Determination', () => {
    // 7672, 7685 to 7689: W is Engaged with A and C, both on 20 HP, and nobody has attacked it. Either may be the target.
    const hit = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const t = go(pve({ seed, rows: ['AWC'], who: { A: plain(), W: bones(), C: plain() } }), 'A', 'C');
      const a = roundOne(t, 'src.start').filter((e) => e.by === t.id('W') && e.k === 'attack');
      expect(a, noAi ? 'the Monster AI is missing' : '').toHaveLength(1);
      expect(roundOne(t, 'rd').some((e) => e.n === 2 && e.d === 2)).toBe(true);
      hit.add(t.s.units[(a[0].tg as number[])[0]].name);
    }
    expect([...hit].sort()).toEqual(['A', 'C']);
  });
  it('rule.3-4-3 (1122): a Monster spends no AP and carries out only the first valid instruction', () => {
    // 7672: W is Engaged, so it makes one Burial Blade attack (1d6, 9415), and its activation ends without a move.
    const t = go(pve({ rows: ['AW'], who: { A: plain(), W: bones() } }), 'A');
    expect(roundOne(t, 'act.end').filter((e) => e.u === t.id('W'))).toHaveLength(1);
    expect(t.evs('ap').filter((e) => e.u === t.id('W'))).toEqual([]);
    expect(t.u('W').ap).toBe(0);
    expect(roundOne(t, 'src.start').filter((e) => e.by === t.id('W') && e.k === 'attack'), noAi ? 'the Monster AI is missing' : '').toHaveLength(1);
    expect(roundOne(t, 'step').filter((e) => e.u === t.id('W'))).toEqual([]);
    expect(t.u('W').sq).toBe(t.sq(1, 0));
  });
  it('rule.3-4-3 (1124): a Monster cannot save movement for a later round', () => {
    // Speed 5" (9410). In Round 1 A is 18" away, and nobody is within 12", so W stays at its Guard Point.
    // In Round 2 A comes to 12", and W closes by 5" along the row, from column 18 to column 13. With the unused 5" of Round 1 it would come to column 8.
    const t = pve({ rows: ['A.................W'], who: { A: plain(), W: bones() } });
    choose(t, 'A').act('wait').dice([20, 12]).end().free();
    expect(t.s).toMatchObject({ round: 2, phase: 'party' });
    expect(t.u('W').sq).toBe(t.sq(18, 0));
    choose(t, 'A').move(5, 0).move(6, 0).dice([20, 12]).end().free();
    expect(t.s).toMatchObject({ round: 3, phase: 'party' });
    expect(t.u('W').sq, noAi ? 'the Monster AI is missing' : '').toBe(t.sq(13, 0));
  });
  it('rule.3-4-3 (1126): after the last Group comes the next phase that has not been resolved', () => {
    const o: TableOpts = { rows: [`A${GAP}WV`], who: { A: plain(), W: bones({ group: 1 }), V: bones({ group: 2 }) } };
    // Normally the End of Round.
    const t = go(pve(o, 12), 'A');
    expect(until(story(t), 'round 2').slice(-2)).toEqual(['-V', 'phase end']);
    // With the Monster Phase first, the Party Phase.
    const u = pve(o, 11), l = story(u);
    expect(l[l.indexOf('-V') + 1]).toBe('phase party');
  });
});

describe('3.5: the End of Round', () => {
  it('rule.3-5 (1130): it begins after both phases, also when the Monster Phase came first', () => {
    const t = pve({ rows: [`A${GAP}W`], who: { A: plain({ rules: ['t3.clock'] }), W: bones() } }, 11);
    go(t, 'A');
    expect(until(story(t), 'round 2').filter((x) => x.startsWith('A:'))).toEqual(['A: round starts', 'A: monsters start', 'A: monsters end', 'A: party starts', 'A: party ends', 'A: round ends']);
  });
  it('rule.3-5 (1134): step 1 comes before step 2, so Temporary HP still absorb damage at the end of the round', () => {
    // Burning deals 1 fire damage (1872). 3 Temporary HP take it (1584), and the other 2 are lost in step 2.
    const t = pve({ rows: ['A'], who: { A: plain({ thp: 3, cond: { burning: true } }) } });
    go(t, 'A');
    expect(t.evs('damage').filter((e) => e.u === t.id('A'))).toHaveLength(1);
    expect(t.u('A').hp).toBe(20);
    expect(t.u('A').thp).toBe(0);
  });
  it('rule.3-5 (1134): what a swallowed Hero wears works at the end of the round, for them alone', () => {
    // 1130: "resolve all rules that occur at the end of the round". 7766 lists what a swallowed Hero cannot do, and what they wear is not on the list. They "cannot use Special Abilities".
    const t = table({ rows: ['AB..W'], who: { A: plain({ hp: 10 }), B: plain({ hp: 10, rules: ['t3.balm', 't3.nurse', 't3.radiance', 't3.offer'] }), W: { m: 'mon.skeleton-warrior' } } });
    const was = t.u('W').hp;
    t.set((s) => { const u = s.units[1]; u.fromSq = u.sq; u.at = 'swallowed'; u.by = 2; }).say('Chant').round();
    expect([t.u('B').hp, t.u('A').hp, t.u('W').hp]).toEqual([13, 10, was]);
    expect(story(t, 'chants')).toEqual([]);
  });
  it('rule.3-5 (1134): a party with a Knocked Out Hero inside a Monster waits only for what that Hero wears', () => {
    // R-44: a party has fallen when all its Heroes are down and nothing on its side can still heal them. Nobody outside can target the one inside (7766).
    const hope = (b: string[], c: string[] = []): boolean => mayRecover(table({ rows: ['.BC.W'], who: { B: plain({ hp: 0, cond: { knockedOut: true, prone: true }, rules: b }), C: { m: IMP, side: 0, rules: c }, W: { m: 'mon.skeleton-warrior' } } }).set((s) => { const u = s.units[0]; u.at = 'swallowed'; u.by = 2; }).s, 0);
    expect([hope(['t3.balm']), hope([]), hope([], ['t3.nurse'])]).toEqual([true, false, false]);
  });
  it('rule.3-5 (1135): an effect that lasts until the end of the round still works in step 1', () => {
    // Immune to fire until the end of the round: Burning deals nothing in Round 1, and 1 in Round 2.
    const t = table({ rows: ['A'], who: { A: plain({ cond: { burning: true } }) } });
    effect(t, 'A', 't3.fireproof', { t: 'roundEnd', r: 1 }).dice([20, 12]);
    play(t).free();
    go(t, 'A');
    expect(t.u('A').hp).toBe(20);
    expect(has(t, 'A', 't3.fireproof')).toBe(false);
    go(t, 'A');
    expect(t.u('A').hp).toBe(19);
  });
  it('rule.3-5 (1135): step 2 ends what lasts until the end of this round, and nothing that lasts longer', () => {
    const t = table({ rows: ['A'], who: { A: plain() } });
    effect(effect(t, 'A', 't3.fireproof', { t: 'roundEnd', r: 1 }), 'A', 't3.bell', { t: 'roundEnd', r: 2 }).dice([20, 12]);
    play(t).free();
    go(t, 'A');
    expect([has(t, 'A', 't3.fireproof'), has(t, 'A', 't3.bell')]).toEqual([false, true]);
    go(t, 'A');
    expect(has(t, 'A', 't3.bell')).toBe(false);
  });
  it('rule.3-5 (1135): all remaining Temporary HP are removed', () => {
    const t = pve({ rows: [`AH${GAP}W`], who: { A: plain({ thp: 5 }), H: { hire: 'hire.squire', thp: 4 }, W: bones({ thp: 6 }) } });
    go(t, 'A');
    // Not before step 2: still there during the round.
    expect(t.u('A').thp).toBe(5);
    go(t, 'H');
    expect(['A', 'H', 'W'].map((k) => t.u(k).thp)).toEqual([0, 0, 0]);
  });
  it('rule.3-5 (1136): unspent AP are removed in step 3, after the effects of step 1', () => {
    // A spends 1 of 3 AP. In step 1 the other 2 are still there.
    const t = pve({ rows: ['A'], who: { A: plain({ rules: ['t3.saver'] }) } });
    let left = -1;
    JUDGE.round = (g) => { left = g.s.units[t.id('A')].ap; };
    go(t, 'A');
    expect(story(t, 'A:')).toEqual(['A: still has 2 AP']);
    expect(left).toBe(0);
  });
  it('rule.3-5 (1137): victory and round limits are judged last', () => {
    // After step 1 (Burning took 1 HP), step 2 (the effect and the Temporary HP of B are gone), and step 3 (no AP).
    const t = table({ rows: ['AB'], who: { A: plain({ cond: { burning: true } }), B: plain({ thp: 5 }) } });
    effect(t, 'B', 't3.fireproof', { t: 'roundEnd', r: 1 }).dice([20, 12]);
    let seen: State | null = null;
    JUDGE.round = (g) => { seen ??= cloneState(g.s); };
    play(t).free();
    go(t, 'A', 'B');
    const s = seen as State | null;
    expect(s).not.toBe(null);
    expect(s!.units[t.id('A')].hp).toBe(19);
    expect(s!.units[t.id('B')]).toMatchObject({ thp: 0, ap: 0 });
    expect(s!.units[t.id('B')].rules.some((r) => r.r === 't3.fireproof')).toBe(false);
    expect(s!.round).toBe(1);
  });
});

describe('3.6: timing', () => {
  it('rule.3-6 (1143): the start of the round is after the AP refresh and Initiative, and before the first activation', () => {
    // Losing 1 AP then leaves 3 - 1 = 2 for the round. Before the refresh it would have been 3.
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['t3.drain-1'] }), B: plain() } });
    expect(t.ask!.point).toBe('activate');
    expect(t.u('A').ap).toBe(2);
    expect(acted(t)).toEqual([]);
  });
  it('rule.3-6 (1144): the start and the end of an activation come each time a combatant activates', () => {
    // B activates in the normal way, and again when A grants an activation (extraAct, as in 7519).
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['t3.again'] }), B: plain({ rules: ['t3.turn'] }) } });
    go(t, 'B');
    choose(t, 'A').act('ability:t3.again#act.again', 'B');
    expect(t.ask).toMatchObject({ point: 'act', u: t.id('B') });
    t.act('wait').end();
    expect(story(t, 'B:')).toEqual(['B: starts', 'B: ends', 'B: starts', 'B: ends']);
  });
  it('rule.3-6 (1144): start effects come after the choice and before any action, and end effects after the last action', () => {
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['t3.turn'] }), B: plain() } });
    expect(story(t, 'A:')).toEqual([]);
    choose(t, 'A');
    expect(story(t, 'A:')).toEqual(['A: starts']);
    expect(t.u('A').ap).toBe(3);
    t.act('wait').end();
    const last = t.ev.map((e) => e.t === 'action' && e.u === t.id('A')).lastIndexOf(true);
    expect(at((e) => e.text === 'ends', t)).toBeGreaterThan(last);
  });
  const world = (t: Table, r: string): Table => t.set((s) => { s.global.push({ r, id: s.nextId++, own: -1 }); });
  const ends = (t: Table): string[] => until(story(t), 'round 2').filter((x) => x.endsWith('end of round')).map((x) => x.split(':')[0]);
  const mark = { rules: ['t3.end-mark'] };
  it.each([[15, 5, ['A', 'B', 'V', 'W', 'world']], [5, 15, ['B', 'A', 'V', 'W', 'world']]] as const)('rule.3-6 (1151): Initiative %i against %i: the winner, the other side, Monster Groups in ascending order, then the scenario', (a, b, order) => {
    // V is in Group 1 and W in Group 2, and W was placed first.
    const t = world(table({ mode: 'pvpve', rows: [`A...B${GAP}WV`], who: { A: plain(mark), B: foe(mark), W: bones({ group: 2, ...mark }), V: bones({ group: 1, ...mark }) } }), 't3.end-mark');
    lead(t, 'A', 'B').dice([20, a], [20, b]);
    play(t).free();
    while (t.s.round < 2) go(t, offered(t)[0]);
    expect(ends(t)).toEqual(order);
  });
  it('rule.3-6 (1151): the winner of Initiative is first, even if it chose to act second', () => {
    const t = table({ mode: 'pvpve', rows: ['A...B'], who: { A: plain(mark), B: foe(mark) } });
    lead(t, 'A', 'B').dice([20, 5], [20, 15]);
    playFirst(t, 0).free();
    expect(t.s.init).toBe(1);
    go(t, 'A', 'B');
    expect(ends(t)).toEqual(['B', 'A']);
  });
  it('rule.3-6 (1151): the winner of this round is first at the start of the round too', () => {
    const early = { rules: ['t3.start-mark'] };
    for (const [a, b, order] of [[15, 5, ['A', 'B', 'V']], [5, 15, ['B', 'A', 'V']]] as const) {
      const t = lead(table({ mode: 'pvpve', rows: [`VA...B`], who: { A: plain(early), B: foe(early), V: bones(early) } }), 'A', 'B').dice([20, a], [20, b]);
      play(t);
      expect(story(t, 'start of round').map((x) => x.split(':')[0])).toEqual(order);
    }
  });
  it('rule.3-6 (1154): effects of one scenario or weather rule resolve in the order in which it lists them', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = world(table({ seed, rows: ['A'], who: { A: plain() } }), 't3.listed').dice([20, 12]);
      play(t).free();
      go(t, 'A');
      expect(until(story(t), 'round 2').filter((x) => x.includes('listed'))).toEqual(['world: first listed', 'world: second listed']);
      expect(t.asked).toEqual([]);
    }
  });
  it('rule.3-6 (1156): in solo and cooperative play the phase order of the round replaces the Initiative winner', () => {
    const o: TableOpts = { rows: [`A${GAP}WV`], who: { A: plain(mark), W: bones({ group: 2, ...mark }), V: bones({ group: 1, ...mark }) } };
    const run = (d20: number): string[] => { const t = world(table(o), 't3.end-mark').dice([20, d20]); play(t).free(); return ends(go(t, 'A')); };
    expect(run(12)).toEqual(['A', 'V', 'W', 'world']);
    expect(run(11)).toEqual(['V', 'W', 'A', 'world']);
  });
  it('rule.3-6 (1156): the same order holds at the start of the round', () => {
    const early = { rules: ['t3.start-mark'] };
    const o: TableOpts = { rows: [`A${GAP}WV`], who: { A: plain(early), W: bones({ group: 2, ...early }), V: bones({ group: 1, ...early }) } };
    const run = (d20: number): string[] => { const t = world(table(o), 't3.start-mark').dice([20, d20]); play(t); return story(t, 'start of round').map((x) => x.split(':')[0]); };
    expect(run(12)).toEqual(['A', 'V', 'W', 'world']);
    expect(run(11)).toEqual(['V', 'W', 'A', 'world']);
  });
  it('rule.3-6 (1158): the controller of the Party Leader orders two effects of the same side', () => {
    // A has 20 of 20 HP. Ache takes 2, and Balm restores 3. Ache first: 18, then 20 (the maximum). Balm first: 20, then 18.
    const run = (first: string): Table => { const t = lead(table({ mode: 'pvpve', rows: ['A...B'], who: { A: plain({ rules: ['t3.ache', 't3.balm'] }), B: foe() } }), 'A', 'B').dice([20, 15], [20, 5]); play(t).free(); t.say(first); while (t.s.round < 2) go(t, offered(t)[0]); return t; };
    const t = run('Ache'), u = run('Balm');
    expect(t.asked.filter((q) => q.point === 'order').map((q) => q.side)).toEqual([0]);
    expect(t.u('A').hp).toBe(20);
    expect(u.u('A').hp).toBe(18);
  });
  it('rule.3-6 (1160): effects of one Monster Group that are still tied are ordered by Random Determination', () => {
    // X and Y are in one Group, and no player orders them. Both orders occur, each with a d2.
    const seen = new Set<string>();
    for (let seed = 1; seed <= 16; seed++) {
      const o = { rules: ['t3.end-mark', 't3.omen'] };
      const t = go(pve({ seed, rows: [`A${GAP}XY`], who: { A: plain(), X: bones(o), Y: bones(o) } }), 'A');
      seen.add(ends(t).join(' '));
      expect(t.asked).toEqual([]);
    }
    expect([...seen].sort()).toEqual(['X Y', 'Y X']);
  });
  it('rule.3-6 (1149): the state stays legal through three whole rounds', () => {
    const t = duel({ rows: [`AC...BD${GAP}WV`], who: { A: plain(), C: plain(), B: foe(), D: foe(), W: bones({ group: 1 }), V: bones({ group: 2, asleep: true }) } });
    while (t.s.round < 4) { go(t, offered(t)[0]); expect(invariants(t.s)).toEqual([]); }
    expect(t.evs('round.start').map((e) => e.r)).toEqual([1, 2, 3, 4]);
  });
});

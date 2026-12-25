// The audit of chapter 3 of the rulebook, lines 989 to 1160: what an ordinary test of the round misses.
// Every expected result was worked out by hand from source/Heraldry_RC529.md. Numbers in comments are its lines.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { JUDGE, mayRecover } from '../../src/engine/battle.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { defOps, OPS } from '../../src/engine/core.ts';
import { begin } from '../../src/engine/index.ts';
import type { EffectFile, Ev, Expiry, Op, Side } from '../../src/engine/types.ts';
import { addCond, attach } from '../../src/engine/unit.ts';
import { C, invariants, ready, table, Table, type TableOpts, type Who } from '../kit.ts';

/* ------------------------------------------------------------ small effects */

const say = (text: string): Op => ({ op: 'note', text });
const IMP = 'mon.summon.cinder-imp', IMP_POWER = 'pow.sorcery.summon-cinder-imp';
const LAB: EffectFile = {
  batch: 'audit-rules-3-lab', source: '989-1160',
  rules: {
    'a3.turn': { name: 'Turn', on: [{ at: 'actStart', do: [say('starts')] }, { at: 'actEnd', do: [say('ends')] }] },
    'a3.end-mark': { name: 'End mark', on: [{ at: 'roundEnd', do: [say('end of round')] }] },
    'a3.drain-3': { name: 'Drain 3', on: [{ at: 'roundStart', do: [{ op: 'ap', to: 'self', n: -3 }] }] },
    'a3.drain-2': { name: 'Drain 2', on: [{ at: 'roundStart', do: [{ op: 'ap', to: 'self', n: -2 }] }] },
    'a3.gift': { name: 'Late gift', on: [{ at: 'roundEnd', do: [{ op: 'ap', to: 'self', n: 2 }] }] },
    'a3.shell': { name: 'Shell', on: [{ at: 'roundEnd', do: [{ op: 'thp', to: 'self', n: 5 }] }] },
    'a3.dull': { name: 'Dull', mods: [{ q: 'int', v: -2 }] },
    // Losses and gains at the end of the round and of an activation.
    'a3.ache': { name: 'Ache', on: [{ at: 'roundEnd', do: [{ op: 'lose', to: 'self', roll: '2' }] }] },
    'a3.balm': { name: 'Balm', on: [{ at: 'roundEnd', do: [{ op: 'heal', to: 'self', roll: '3' }] }] },
    'a3.omen': { name: 'Omen', on: [{ at: 'roundEnd', do: [{ op: 'lose', to: 'self', roll: '1' }] }] },
    'a3.douse': { name: 'Dousing', on: [{ at: 'roundEnd', do: [{ op: 'uncond', to: 'self', c: 'burning' }] }] },
    'a3.staunch': { name: 'Staunching', on: [{ at: 'actEnd', do: [{ op: 'heal', to: 'self', roll: '3' }] }] },
    'a3.parting': { name: 'Parting blow', on: [{ at: 'actEnd', do: [{ op: 'lose', to: 'enemies(self, 12)', roll: '1' }] }] },
    'a3.ruin': { name: 'Ruin', on: [{ at: 'actStart', do: [{ op: 'lose', to: 'self', roll: '20' }] }] },
    // One combatant works on another.
    'a3.nurse': { name: 'Nurse', on: [{ at: 'roundEnd', do: [{ op: 'heal', to: 'allies(self, 12)', roll: '3', if: "has(tgt, 'a3.ward')" }] }] },
    'a3.leech': { name: 'Leech', on: [{ at: 'roundEnd', do: [{ op: 'lose', to: 'allies(self, 12)', roll: '2', if: "has(tgt, 'a3.ward')" }] }] },
    'a3.ward': { name: 'Ward' },
    'a3.collapse': { name: 'Collapse', acts: [{ id: 'fall', name: 'Collapse', cost: { ap: 1 }, do: [{ op: 'lose', to: 'self', roll: '40' }] }] },
    'a3.again': { name: 'Again', acts: [{ id: 'again', name: 'Again', cost: { ap: 1 }, target: [{ t: 'unit', who: 'ally', range: 12 }], do: [{ op: 'extraAct', who: 'tgt' }] }] },
    'a3.mend': { name: 'Mend', acts: [{ id: 'mend', name: 'Mend', cost: { ap: 1 }, target: [{ t: 'unit', who: 'ally', range: 12 }], do: [{ op: 'heal', to: 'tgt', roll: '5' }] }] },
    'a3.shot': { name: 'Shot', acts: [{ id: 'shot', name: 'Shot', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 40 }], do: [{ op: 'damage', to: 'tgt', roll: '3', type: 'arcane', ignoreAv: true, noDodge: true }] }] },
    'a3.ignite': { name: 'Ignite', acts: [{ id: 'ignite', name: 'Ignite', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 40 }], do: [{ op: 'cond', to: 'tgt', c: 'burning' }] }] },
    'a3.betray': { name: 'Betray', acts: [{ id: 'betray', name: 'Betray', cost: { ap: 1 }, target: [{ t: 'unit', who: 'ally', range: 12 }], do: [{ op: 'lose', to: 'tgt', roll: '40' }] }] },
    'a3.dawn': { name: 'Dawn', on: [{ at: 'roundStart', do: [{ op: 'heal', to: 'self', roll: '3' }] }] },
    'a3.offer': { name: 'Offer', on: [{ at: 'actStart', may: 'Pay for it', cost: { ap: 1 }, do: [say('paid at the start')] }, { at: 'actEnd', may: 'Pay for it again', cost: { ap: 1 }, do: [say('paid at the end')] }] },
    'a3.swat': { name: 'Swarm', on: [{ at: 'actStart', do: [{ op: 'may', label: 'Swat', cost: { ap: 1 }, do: [say('swats')], else: [{ op: 'lose', to: 'self', roll: '1' }] }] }] },
    'a3.pair': { name: 'Pair', acts: [{ id: 'pair', name: 'Pair', cost: { ap: 1 }, do: [{ op: 'summon', key: IMP, n: 2, at: 'near', range: 3, act: true }] }] },
    'a3.slay-kin': { name: 'Slays kin', on: [{ at: 'actEnd', do: [{ op: 'lose', to: 'allies(self, 12)', roll: '99', if: "has(tgt, 'a3.ward')" }] }] },
    'a3.brood': { name: 'Brood', on: [{ at: 'actStart', once: 'adventure', do: [{ op: 'summon', key: 'mon.skeleton-warrior', at: 'near', range: 3, monster: true }] }] },
    'a3.watch': { name: 'Watch', on: [{ at: 'actEnd', who: 'enemy', do: [say('answers the end')] }] },
    'a3.lash': { name: 'Lash', on: [{ at: 'actStart', do: [{ op: 'attack', who: 'self', at: 'enemies(self, 1)', how: 'melee' }] }] },
    'a3.chill': { name: 'Chill', aura: [{ r: 3, who: 'other', on: [{ at: 'roundEnd', do: [{ op: 'lose', to: 'it', roll: '1' }] }] }] },
    'a3.surplus': { name: 'Surplus', mods: [{ q: 'apMax', v: 3 }] },
    'a3.sting': { name: 'Sting', acts: [{ id: 'sting', name: 'Sting', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 40 }], do: [{ op: 'lose', to: 'tgt', roll: '2' }] }] },
    'a3.wake-2': { name: 'Wakes with Group 2', on: [{ at: 'actStart', who: 'any', if: 'it.group == 2', do: [{ op: 'wake', who: 'self' }] }] },
    'a3.bell': { name: 'Bell' },
    'a3.hasty': { name: 'Hasty call', on: [{ at: 'actStart', who: 'enemy', if: "has(it, 'a3.bell')", once: 'adventure', do: [{ op: 'summon', key: IMP, at: 'near', range: 3, act: true }] }] },
    // What else a rule can say of the Initiative roll: Advantage (11418), two rolls to choose from (15420), and no roll (15838).
    'a3.init-adv': { name: 'Riddle solved', mods: [{ q: 'custom', if: "e('k') == 'initAdv'" }] },
    'a3.init-twice': { name: 'Mirage', mods: [{ q: 'custom', if: "e('k') == 'initTwice'" }] },
    'a3.init-skip': { name: 'Finale', mods: [{ q: 'custom', if: "e('k') == 'initSkip'" }] },
    // World rules, held by nobody.
    'a3.sky': { name: 'Sky', on: [{ at: 'roundEnd', do: [say('sky')] }] },
    'a3.sea': { name: 'Sea', on: [{ at: 'roundEnd', do: [say('sea')] }] },
  },
};

/** True while the Monster AI (9.5) is not in the engine: Monsters then activate and do nothing. */
let noAi = false;
beforeAll(async () => {
  await ready();
  const was = C.problems.length;
  C.load(LAB);
  // 6471: "Place a Cinder Imp using the Summon Power Standard", Range 6". Its own batch takes over once it exists.
  if (!C.powers.has(IMP_POWER)) C.load({ batch: 'audit-rules-3-lab', source: '6471-6477', powers: { [IMP_POWER]: { id: IMP_POWER, target: [{ t: 'square', range: 6 }], do: [{ op: 'summon', key: IMP, at: 'point' }] } } });
  expect(C.problems.slice(was)).toEqual([]);
  if (!OPS.ai) { noAi = true; defOps({ ai(g) { g.pop(); } }); }
});
// Test files share their modules, so the stand-in must not stay behind.
afterAll(() => { if (noAi) delete OPS.ai; });
const judge = JUDGE.round;
afterEach(() => { JUDGE.round = judge; });

/* ----------------------------------------------------------------- driving */

const settle = (t: Table): void => (t as unknown as { settle(): void }).settle();
const lead = (t: Table, ...who: string[]): Table => t.set((s) => { for (const k of who) { const u = s.units[t.id(k)]; u.leader = true; s.parties[u.side]!.leader = u.id; } });
/** Plays real rounds from the start of round `r`. The first Hero of a side leads it, unless a test says otherwise. */
function play(t: Table, r = 1): Table {
  const s = cloneState(t.s);
  s.stack = []; s.ask = null; s.round = r - 1;
  for (const p of s.parties) if (p && p.leader < 0 && p.heroes.length) { p.leader = p.heroes[0]; s.units[p.leader].leader = true; }
  const x = begin(s);
  t.s = x.state; t.last = x.events; t.ev.push(...x.events);
  settle(t);
  return t;
}
/** Answers the winner's question of who activates first with this side (1037). */
function first(t: Table, side: Side): Table {
  if (t.ask?.point !== 'initiative.order') throw new Error(`The winner should choose who is first, not ${t.ask?.title}`);
  t.answer(t.ask.options.find((o) => o.label === t.s.parties[side]!.name)!.id);
  t.stop = false;
  settle(t);
  return t;
}
const offered = (t: Table): string[] => (t.ask?.point === 'activate' ? t.ask.options.filter((o) => !o.no).map((o) => t.s.units[o.u!].name) : t.ask?.point === 'act' ? [t.s.units[t.ask.u].name] : []).sort();
function pickOne(t: Table, who: string): Table {
  if (t.ask?.point === 'activate') { const o = t.ask.options.find((x) => x.u === t.id(who)); if (!o) throw new Error(`${who} is not offered: ${offered(t).join(', ')}`); t.answer(o.id); }
  return t;
}
function choose(t: Table, who: string): Table {
  pickOne(t, who);
  if (t.ask?.point !== 'act' || t.ask.u !== t.id(who)) throw new Error(`${who} should be active, not ${offered(t).join(', ')}`);
  return t;
}
const go = (t: Table, ...who: string[]): Table => { for (const w of who) choose(t, w).act('wait').end(); return t; };
/** Everyone who is offered waits, until round `r` begins. */
const rest = (t: Table, r = 2): Table => { for (let i = 0; t.s.round < r && !t.s.over && i < 60; i++) go(t, offered(t)[0]); return t; };
const at = (f: (e: Ev) => boolean, t: Table): number => t.ev.findIndex(f);
/** The story so far in short words: rounds, phases, activations, passes, and marks. */
function story(t: Table, ...only: string[]): string[] {
  const n = (u: number | undefined): string => (u === undefined || u < 0 ? 'world' : t.s.units[u].name), out: string[] = [];
  for (const e of t.ev) {
    if (e.t === 'round.start') out.push(`round ${e.r}`);
    else if (e.t === 'phase') out.push(`phase ${e.k}`);
    else if (e.t === 'act.start') out.push(`+${n(e.u)}`);
    else if (e.t === 'act.end') out.push(`-${n(e.u)}`);
    else if (e.t === 'pass') out.push(`pass ${e.side}`);
    else if (e.t === 'note' && e.k === 'text') out.push(`${n(e.u)}: ${e.text}`);
  }
  return only.length ? out.filter((x) => only.some((o) => x.includes(o))) : out;
}
const until = (l: string[], x: string): string[] => { const i = l.indexOf(x); return i < 0 ? l : l.slice(0, i); };
/** Who activated in Round 1, in order. */
const acted = (t: Table): string[] => until(story(t), 'round 2').filter((x) => x.startsWith('+')).map((x) => x.slice(1));
const before = (t: Table, r: number): Ev[] => t.ev.slice(0, at((e) => e.t === 'round.start' && e.r === r, t));

const plain = (o: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], ...o });
const foe = (o: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...o });
const armed = { items: [{ e: 'wpn.longsword', q: 1 }] };
const down = (o: Partial<Who> = {}): Who => plain({ hp: 0, cond: { knockedOut: true, prone: true }, ...o });
/** 28 squares are 28": beyond the 12" at which a Resting Group wakes (7624). */
const GAP = '.'.repeat(28);
const bones = (o: Partial<Who> = {}): Who => ({ m: 'mon.skeleton-warrior', ...o });
/** A PvE table: 12 or higher puts the Party Phase first (14753). */
const pve = (o: TableOpts, d20 = 12): Table => { const t = table({ mode: 'pve', ...o }); t.dice([20, d20]); return play(t).free(); };
/** A competitive table on which this side wins Initiative, 15 to 5, and acts first. */
const duel = (o: TableOpts, side: Side = 0): Table => { const t = table({ mode: 'pvpve', ...o }); t.dice([20, side ? 5 : 15], [20, side ? 15 : 5]); t.stop = true; return first(play(t), side).free(); };
const totals = (t: Table, i = 0): number[] => t.evs('initiative')[i].rolls.map((x: { total: number }) => x.total);
const effect = (t: Table, who: string, r: string, exp: Expiry): Table => t.run((g) => { attach(g, g.s.units[t.id(who)], r, t.id(who), exp); });
const world = (t: Table, ...rs: string[]): Table => t.set((s) => { for (const r of rs) s.global.push({ r, id: s.nextId++, own: -1 }); });
/** Inside the Monster `by`, as 7766 has it: off the battlefield. */
const swallow = (t: Table, who: string, by: string): Table => t.set((s) => { const u = s.units[t.id(who)]; u.fromSq = u.sq; u.at = 'swallowed'; u.by = t.id(by); });
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);

/* ==================================================================== tests */

describe('3 and 3.1: the round', () => {
  it('rule.3 (989): all four phases come in every round, also when nobody can activate in one of them', () => {
    // A has 3 - 3 = 0 AP in every round, and the only Group is Resting beyond 12".
    const t = table({ rows: [`A${GAP}W`], who: { A: plain({ rules: ['a3.drain-3'] }), W: bones({ asleep: true }) } }).dice([20, 12], [20, 3], [20, 12]);
    t.set((s) => { s.scen.$stop = 0; });
    let n = 0;
    JUDGE.round = (g) => { if (++n === 3) g.s.over = { winner: -1, grade: 'draw', why: 'test', coins: [0, 0] } as never; };
    play(t);
    const l = story(t);
    expect(l.slice(0, 10)).toEqual(['round 1', 'phase party', 'pass 0', 'phase monster', 'phase end', 'round 2', 'phase monster', 'phase party', 'pass 0', 'phase end']);
    expect(l.filter((x) => x.startsWith('+'))).toEqual([]);
  });
  it.each([1, 2, 3, 4, 5, 6])('rule.3-1 (1005): in a whole fight nobody activates twice in a round, sides alternate, and Groups go in ascending order (seed %i)', (seed) => {
    // Heroes, Hirelings, Summons, and Monsters of one, four, and nine squares, all of whom strike whom they can.
    const t = table({ seed, mode: 'pvpve', rows: ['A.H.S......', '', '...W......V', '', '', 'B.K.D......', '', '', '......G'], who: {
      A: { plain: [3, 1, 0, 0], rec: armed }, H: { hire: 'hire.squire' }, S: { m: IMP, side: 0 },
      B: { plain: [3, 1, 0, 0], side: 1, rec: armed }, K: { hire: 'hire.squire', side: 1 }, D: { plain: [3, 1, 0, 0], side: 1, rec: armed },
      W: { m: 'mon.ogre', group: 2 }, V: bones({ group: 1 }), G: { m: 'mon.frost-giant', group: 3, asleep: true },
    } });
    play(t);
    for (let i = 0; t.s.round < 5 && !t.s.over && i < 400; i++) {
      if (t.ask?.point === 'activate') t.answer(t.ask.options[i % t.ask.options.length].id);
      else if (t.ask?.point === 'act') {
        const me = t.s.units[t.ask.u], hit = t.s.units.find((x) => x.side !== me.side && x.at === 'in' && x.hp > 0 && me.weapons.length > 0 && t.no('attack:0', x.id) === null);
        if (hit && i % 3) t.act('attack:0', hit.id); else if (t.no('wait') === null && !t.ask.ctx.end) t.act('wait'); else t.end();
      } else throw new Error(`Unexpected question: ${t.ask?.title}`);
      expect(invariants(t.s)).toEqual([]);
    }
    expect(t.s.over || t.s.round >= 5).toBeTruthy();
    expect(t.evs('attack').length).toBeGreaterThan(5);
    let round: string[] = [], turns: number[] = [], groups: number[] = [], passed = new Set<number>(), phases: string[] = [];
    for (const e of t.ev) {
      if (e.t === 'round.start') { if (e.r > 1) expect(phases).toEqual(['party', 'monster', 'end']); round = []; turns = []; groups = []; passed = new Set(); phases = []; }
      if (e.t === 'phase') phases.push(e.k);
      if (e.t === 'pass') { expect(passed.has(e.side)).toBe(false); passed.add(e.side); }
      if (e.t !== 'act.start') continue;
      const u = t.s.units[e.u!];
      expect(round).not.toContain(u.name);
      round.push(u.name);
      if (u.side === 2) { expect(phases.at(-1)).toBe('monster'); groups.push(u.group); expect(groups).toEqual([...groups].sort((a, b) => a - b)); continue; }
      expect(phases.at(-1)).toBe('party');
      expect(passed.has(u.side)).toBe(false);
      if (turns.length && !passed.size) expect(u.side).toBe(1 - turns[turns.length - 1]);
      turns.push(u.side);
    }
  });
  it('rule.3-1 (1005): a combatant whose activation came early, by a rule, has had their activation of the round', () => {
    // 7519, Command the Moment: "The target immediately takes an activation ... mark the target as having activated this round. They cannot activate again this round."
    const t = pve({ rows: ['ABC'], who: { A: plain({ rules: ['a3.again'] }), B: plain(), C: plain() } });
    choose(t, 'A').act('ability:a3.again#act.again', 'B');
    expect(t.ask).toMatchObject({ point: 'act', u: t.id('B') });
    t.act('wait').end();
    expect(t.ask).toMatchObject({ point: 'act', u: t.id('A') });
    t.end();
    expect(t.u('B').ap).toBe(2);
    expect(offered(t)).toEqual(['C']);
    go(t, 'C');
    expect(acted(t)).toEqual(['A', 'B', 'C']);
  });
  it('rule.3-1 (1021): with the Monster Phase first, AP spent on Reactions in it are gone in the Party Phase', () => {
    // Both phases belong to one round, so there is no refresh between them. A has 3 - 2 = 1 AP and pays it for a Dodge (1653) in the Monster Phase.
    const t = table({ rows: ['WA....B'], who: { A: plain({ hp: 90, rules: ['a3.drain-2'] }), B: plain(), W: bones({ rules: ['a3.lash'] }) } }).dice([20, 11]);
    t.stop = true;
    play(t).free().stop = false;
    t.say('react.dodge');
    settle(t);
    expect(story(t).slice(0, 3)).toEqual(['round 1', 'phase monster', '+W']);
    expect(t.evs('react').filter((e) => e.u === t.id('A'))).toHaveLength(1);
    expect(t.evs('round.start')).toHaveLength(1);
    expect(t.u('A').ap).toBe(0);
    expect(offered(t)).toEqual(['B']);
  });
});

describe('3.2: the Initiative Phase', () => {
  it('rule.3-2 (1025): a swallowed Hero refreshes AP too, and may activate', () => {
    // 7766: "A swallowed combatant that uses AP remains eligible to activate while swallowed", and AP come only from the refresh.
    const t = swallow(table({ rows: [`AB${GAP}W`], who: { A: plain(), B: plain({ ap: 0 }), W: bones() } }), 'B', 'W').dice([20, 12]);
    play(t).free();
    expect(t.u('B').ap).toBe(3);
    expect(offered(t)).toEqual(['A', 'B']);
  });
  it('rule.3-2 (1027): Advantage on the next Initiative roll adds one die and keeps the higher, for one round', () => {
    // 11418. Side 0: 5 and 13, so 13, against 12. In Round 2 one die each: 5 against 12.
    const t = table({ mode: 'pvpve', rows: ['A...B'], who: { A: plain(), B: foe() } });
    effect(t, 'A', 'a3.init-adv', { t: 'roundStart', r: 1 }).dice([20, 5], [20, 13], [20, 12]);
    play(t);
    expect(t.left).toBe(0);
    expect(totals(t)).toEqual([13, 12]);
    t.dice([20, 5], [20, 12]);
    rest(t);
    expect(t.left).toBe(0);
    expect(totals(t, 1)).toEqual([5, 12]);
    // In solo and cooperative play too: 5 and 12 make 12, and the Party Phase is first (14753).
    const u = table({ rows: ['A'], who: { A: plain({ rules: ['a3.init-adv'] }) } }).dice([20, 5], [20, 12]);
    play(u);
    expect(u.left).toBe(0);
    expect(u.s.monstersFirst).toBe(false);
  });
  it('rule.3-2 (1027): a side that rolls twice uses the result it prefers', () => {
    // 15420. In competitive play 5 and 13 against 12.
    const t = table({ mode: 'pvpve', rows: ['A...B'], who: { A: plain({ rules: ['a3.init-twice'] }), B: foe() } }).dice([20, 5], [20, 13], [20, 12]);
    play(t);
    expect(t.left).toBe(0);
    expect(t.s.init).toBe(0);
    // In PvE the lower roll can be the better one: the party may want the Monster Phase first. 15 and 13 are the same, and nobody is asked.
    const pick = (a: number, b: number, want?: string): Table => { const u = table({ rows: ['A'], who: { A: plain({ rules: ['a3.init-twice'] }) } }).dice([20, a], [20, b]); if (want) u.say(want); return play(u); };
    expect([pick(5, 13, '1d20 = 5').s.monstersFirst, pick(5, 13, '1d20 = 13').s.monstersFirst]).toEqual([true, false]);
    expect(pick(15, 13).asked).toEqual([]);
  });
  it('rule.3-2 (1027): where a rule says so, Round 1 has no PvE Initiative and the Party Phase is first', () => {
    // 15838. No die in Round 1. In Round 2 a 3 puts the Monster Phase first.
    const t = table({ rows: ['A'], who: { A: plain() } });
    t.set((s) => { s.global.push({ r: 'a3.init-skip', id: s.nextId++, own: -1, until: { t: 'roundStart', r: 1 } }); }).dice([20, 3]);
    play(t);
    expect(t.left).toBe(1);
    expect(story(t, 'phase')).toEqual(['phase party']);
    expect(t.u('A').ap).toBe(3);
    rest(t);
    expect(t.left).toBe(0);
    expect(t.s.monstersFirst).toBe(true);
  });
  it('rule.3-2 (1037): a side that was given the first activation and has nobody eligible Passes, and the other goes on', () => {
    // B has 3 - 3 = 0 AP. Side 0 wins and lets side 1 begin.
    const t = table({ mode: 'pvpve', rows: ['A...B'], who: { A: plain(), B: foe({ rules: ['a3.drain-3'] }) } }).dice([20, 15], [20, 5]);
    t.stop = true;
    first(play(t), 1);
    expect(story(t, 'pass', '+')).toEqual(['pass 1', '+A']);
  });
  it('rule.3-2 (1025): a Knocked Out Hero on the battlefield refreshes AP too, and may activate once they are healed', () => {
    // 1049 to 1053: B is on the battlefield, has 3 AP, and has not activated. Only Knocked Out prevents it (1938).
    const t = pve({ rows: ['ABC'], who: { A: plain({ rules: ['a3.mend'] }), B: down({ ap: 0 }), C: plain() } });
    expect(t.u('B').ap).toBe(3);
    expect(offered(t)).toEqual(['A', 'C']);
    choose(t, 'A').act('ability:a3.mend#act.mend', 'B').end();
    expect(t.u('B').hp).toBe(5);
    expect(offered(t)).toEqual(['B', 'C']);
  });
  it('rule.3-2 (1025): each combatant refreshes to their own maximum, and Monsters have none', () => {
    // Heroes 3 AP, a Squire 2 (572), a Cinder Imp 2 (8.2: the default is 2). A Monster has no AP maximum (1122).
    const t = pve({ rows: [`AHS${GAP}W`], who: { A: plain({ ap: 1 }), H: { hire: 'hire.squire', ap: 0 }, S: { m: IMP, side: 0, ap: 0 }, W: bones() } });
    expect(['A', 'H', 'S', 'W'].map((k) => t.u(k).ap)).toEqual([3, 2, 2, 0]);
  });
  it('rule.3-2 (1027): the current INT and SPI count, also when they were lowered', () => {
    // A: INT 3 - 2 = 1, SPI 2. 10 + 3 = 13. B: INT 2, SPI 2. 10 + 4 = 14.
    const t = lead(table({ mode: 'pvpve', rows: ['A...B'], who: { A: { plain: [0, 0, 3, 2], rules: ['a3.dull'] }, B: { plain: [0, 0, 2, 2], side: 1 } } }), 'A', 'B').dice([20, 10], [20, 10]);
    play(t);
    expect(totals(t)).toEqual([13, 14]);
    expect(t.s.init).toBe(1);
  });
  it('rule.3-2 (1027): Monsters on the table change nothing, and in competitive play the Party Phase comes first', () => {
    const t = duel({ rows: [`A...B${GAP}W`], who: { A: plain(), B: foe(), W: bones() } }, 1);
    rest(t);
    expect(story(t, 'phase').slice(0, 3)).toEqual(['phase party', 'phase monster', 'phase end']);
  });
  it('rule.3-2 (1029): when the Party Leader has died, any other Hero on the battlefield may roll, Knocked Out or not', () => {
    // "that side chooses one allied Hero on the battlefield". C is Knocked Out (INT 5) and lies there. R was never placed. With C: 8 + 5 = 13 against 12.
    const t = lead(table({ mode: 'pvpve', rows: ['L.CD...B'], who: { L: plain(), C: { plain: [0, 0, 5, 0], hp: 0, cond: { knockedOut: true, prone: true } }, D: plain(), R: plain(), B: foe() } }), 'L', 'B').dice([20, 8], [20, 12]);
    t.set((s) => { const u = s.units[t.id('L')]; u.at = 'dead'; u.hp = 0; });
    t.stop = true;
    play(t);
    expect(t.ask!.side).toBe(0);
    expect(t.ask!.options.map((o) => t.s.units[o.u!].name).sort()).toEqual(['C', 'D']);
    t.answer(String(t.id('C')));
    expect(totals(t)).toEqual([13, 12]);
  });
  it('rule.3-2 (1033): DEX is that of the Hero who made the roll, not of the Party Leader who is away', () => {
    // L (DEX 5) is off the battlefield, and C (DEX 0) rolls for side 0. 10 to 10, and B has DEX 1: side 1 wins.
    const t = lead(table({ mode: 'pvpve', rows: ['C...B'], who: { L: { plain: [0, 5, 0, 0] }, C: plain(), B: { plain: [0, 1, 0, 0], side: 1 } } }), 'L', 'B').dice([20, 10], [20, 10]);
    play(t);
    expect(totals(t)).toEqual([10, 10]);
    expect(t.s.init).toBe(1);
  });
  it('rule.3-2 (1034): the tie goes to the side that won the roll before, not to the side that acted first', () => {
    // Round 1: side 1 wins 15 to 5 and lets side 0 begin. Round 2: 8 to 8 with equal DEX, so side 1 wins again.
    const t = lead(table({ mode: 'pvpve', rows: ['A...B'], who: { A: plain(), B: foe() } }), 'A', 'B').dice([20, 5], [20, 15]);
    t.stop = true;
    first(play(t), 0);
    go(t, 'A').dice([20, 8], [20, 8]).stop = true;
    go(t, 'B');
    expect(t.s.round).toBe(2);
    expect(t.s.init).toBe(1);
    // 1037: only the winner is asked.
    expect(t.ask).toMatchObject({ point: 'initiative.order', side: 1 });
  });
  it('rule.3-2 (1037): the winner is asked again in every round, and may choose differently', () => {
    const t = lead(table({ mode: 'pvpve', rows: ['A...B'], who: { A: plain(), B: foe() } }), 'A', 'B').dice([20, 15], [20, 5]);
    t.stop = true;
    first(play(t), 0);
    expect(offered(t)).toEqual(['A']);
    go(t, 'A').dice([20, 15], [20, 5]).stop = true;
    go(t, 'B');
    first(t, 1);
    expect(offered(t)).toEqual(['B']);
    expect(t.s.init).toBe(0);
  });
  it('rule.3-2 (1039): start-of-round effects come after the winner has chosen, and an effect that ends then has ended', () => {
    // 1041: "A Power that lasts until the start of Round 3 ends after Initiative is determined."
    const t = table({ rows: ['A'], who: { A: { plain: [0, 0, 3, 0] } } });
    effect(t, 'A', 'a3.dull', { t: 'roundStart', r: 1 }).dice([20, 12]);
    expect(t.u('A').rules.some((r) => r.r === 'a3.dull')).toBe(true);
    play(t);
    expect(t.u('A').rules.some((r) => r.r === 'a3.dull')).toBe(false);
  });
  it('rule.3-2 (1039): what a Knocked Out Hero wears works at the start of the round too, and then they may activate in it', () => {
    const t = pve({ rows: ['AB'], who: { A: plain(), B: down({ rules: ['a3.dawn'] }) } });
    expect(t.u('B').hp).toBe(3);
    expect(offered(t)).toEqual(['A', 'B']);
  });
});

describe('3.3: the Party Phase', () => {
  it('rule.3-3 (1045): sides go on alternating after the immediate activation of a Summon', () => {
    // A (15 + SPI 3 = 18) casts Summon Cinder Imp. The Imp activates after A, and then it is the turn of side 1, not of C.
    const t = duel({ rows: ['AC..........B.D'], who: { A: { plain: [0, 0, 0, 3], nrg: 5, rec: { cls: 'cls.sorcerer', powers: [IMP_POWER], lvl: 1 } }, C: plain(), B: foe(), D: foe() } });
    choose(t, 'A').dice([20, 15]).act(`power:${IMP_POWER}`, [2, 2]).free();
    const imp = t.s.units[t.s.units.length - 1].name;
    t.end();
    if (t.ask?.point === 'act') t.act('wait').end();
    expect(offered(t)).toEqual(['B', 'D']);
    go(t, 'B', 'C', 'D');
    expect(acted(t)).toEqual(['A', imp, 'B', 'C', 'D']);
  });
  it('rule.3-3 (1055): a Stunned combatant with 0 AP keeps the side from Passing until they have activated', () => {
    // 1090: B is eligible (1055), so side 1 cannot Pass at its first opportunity.
    const t = duel({ rows: ['AC...B'], who: { A: plain(), C: plain(), B: foe({ rules: ['a3.drain-3'], cond: { stunned: true } }) } });
    go(t, 'A');
    // Then C is the only one of side 0, and activates without a question.
    expect(story(t, '+', 'pass')).toEqual(['+A', '+B', '+C']);
    expect(has(t, 'B', 'stunned')).toBe(false);
    expect(offered(t)).toEqual(['C']);
  });
  it.each(['stunned', 'sleeping'] as const)('rule.3-3 (1055): a %s combatant is offered nothing that costs AP, neither at the start nor at the end', (c) => {
    // "They cannot take actions or spend AP during that activation."
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['a3.offer'], cond: { [c]: true } }), B: plain() } });
    t.say('yes', 'yes');
    pickOne(t, 'A');
    if (t.ask?.point === 'act' && t.ask.u === t.id('A')) t.end();
    expect(t.u('A').acted).toBe(true);
    expect(story(t, 'A: paid')).toEqual([]);
    expect(t.u('A').ap).toBe(3);
  });
  it('rule.3-3 (1055): a Stunned Hero who must pay 1 AP or lose 1 HP at the start of an activation cannot pay', () => {
    // As the Plague of Biting Insects (12002): "either spend 1 AP to "Swat" the insects away, or lose 1 HP". 20 - 1 = 19, and 3 AP are kept.
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['a3.swat'], cond: { stunned: true } }), B: plain() } });
    t.say('Swat');
    pickOne(t, 'A');
    if (t.ask?.point === 'act' && t.ask.u === t.id('A')) t.end();
    expect(t.u('A').acted).toBe(true);
    expect([t.u('A').hp, t.u('A').ap]).toEqual([19, 3]);
  });
  it('rule.3-3 (1057): an activation inside another keeps the start and the end of both, once each', () => {
    const turn = { rules: ['a3.turn'] };
    const t = pve({ rows: ['ABC'], who: { A: plain({ rules: ['a3.turn', 'a3.again'] }), B: plain(turn), C: plain() } });
    choose(t, 'A').act('ability:a3.again#act.again', 'B').act('wait').end().act('wait').end();
    expect(story(t, 'A', 'B').filter((x) => /^[+-]|:/.test(x))).toEqual(['+A', 'A: starts', '+B', 'B: starts', 'B: ends', '-B', 'A: ends', '-A']);
  });
  it('rule.3-3 (1059): when two Summons are to activate at once, their controller chooses which is first', () => {
    // 5342: "If the Power creates multiple Summons, the caster's controller chooses their activation order".
    const t = pve({ rows: ['A.....B'], who: { A: plain({ rules: ['a3.pair'] }), B: plain() } });
    choose(t, 'A').act('ability:a3.pair#act.pair').end();
    const two = t.s.units.filter((u) => u.kind === 'summon').map((u) => u.id);
    expect(two).toHaveLength(2);
    expect([...t.asked, t.ask!].some((q) => two.every((id) => q.options.some((o) => o.u === id)))).toBe(true);
  });
  it('rule.3-3 (1059): after the Pass, a Summon that would activate at once waits until the next round as well', () => {
    // 5342: "unless the caster's side has already Passed this round (3.3.3), in which case the Summon does not activate until the next round".
    const t = duel({ rows: ['A...........B.D'], who: { A: plain({ rules: ['a3.hasty'] }), B: foe(), D: foe({ rules: ['a3.bell'] }) } });
    go(t, 'A', 'B', 'D');
    expect(story(t, 'pass').slice(0, 2)).toEqual(['pass 0', 'pass 1']);
    const imp = t.s.units[t.s.units.length - 1];
    expect(imp).toMatchObject({ kind: 'summon', side: 0, at: 'in', ap: 2, acted: false });
    expect(acted(t)).toEqual(['A', 'B', 'D']);
    expect(t.s.round).toBe(2);
    expect(offered(t)).toContain(imp.name);
  });
  it('rule.3-3 (1059): a Summon made inside a granted activation activates when the activation of its caster ends', () => {
    // 5342: "each placed Summon takes one activation immediately after the caster's activation ends." The caster is B, not A.
    const t = pve({ rows: ['ABC'], who: { A: plain({ rules: ['a3.again'] }), B: { plain: [0, 0, 0, 3], nrg: 5, rec: { cls: 'cls.sorcerer', powers: [IMP_POWER], lvl: 1 } }, C: plain() } });
    choose(t, 'A').act('ability:a3.again#act.again', 'B').dice([20, 15]).act(`power:${IMP_POWER}`, [2, 2]).free();
    const imp = t.s.units[t.s.units.length - 1].name;
    t.end();
    expect(t.s.units[t.ask!.u].name).toBe(imp);
  });
});

describe('3.3.1: one activation', () => {
  /** A grants B an activation, and B, in it, grants A one (7519: "even if they already activated this round"). A has 6 AP, 1 of them spent. */
  const twice = (o: TableOpts, start: (o: TableOpts) => Table): Table => choose(start(o), 'A').act('ability:a3.again#act.again', 'B').act('ability:a3.again#act.again', 'A');
  const both = { A: plain({ rules: ['a3.again', 'a3.surplus', 'a3.collapse'] }), B: plain({ rules: ['a3.again'] }), C: plain() };
  it.each(['inside the second', 'after the second'])('rule.3-3-1 (1076): a Hero with one activation inside another who falls %s does not act again, even at 1 HP', (when) => {
    // Injuries Roll 17, Broken Ribs (1841): returns to 1 HP. "A Hero is reduced to 0 HP during their own activation" ends it, and 1078 allows no other.
    const t = twice({ rows: ['ABC'], who: both }, pve);
    const fall = (): Table => t.dice([20, 17]).act('ability:a3.collapse#act.fall').free();
    if (when === 'inside the second') fall(); else t.act('wait').end();
    expect(t.ask).toMatchObject({ point: 'act', u: t.id('B') });
    t.act('wait').end();
    // Whether A may still act now is not decided by the text. If so, it is within an activation of A.
    if (when !== 'inside the second' && t.ask?.point === 'act' && t.ask.u === t.id('A')) fall(); else if (when !== 'inside the second') return;
    expect(t.u('A').hp).toBe(1);
    expect(offered(t)).toEqual(['C']);
  });
  it('rule.3-3-1 (1071): the rest of an activation that another one interrupted is still an activation', () => {
    // 1071 to 1076 do not say that a granted activation ends the one around it. If A goes on, a Move out of the melee distance of D
    // is made "during an enemy's activation" (1707), and D may answer it.
    const t = twice({ rows: ['...ABC', '...D'], who: { ...both, D: foe({ plain: [3, 0, 0, 0], rec: armed }) } }, duel);
    t.act('wait').end().act('wait').end();
    if (t.ask?.point !== 'act' || t.ask.u !== t.id('A')) return;
    expect(t.u('A').acting).toBe(true);
    t.say('react.reflex').move(0, 0);
    expect(t.evs('react').filter((e) => e.u === t.id('D'))).toHaveLength(1);
  });
  it('rule.3-3-1 (1069): a Hero whom one end effect reduces to 0 HP suffers no further end effect', () => {
    // 1776: the activation ends at once, and "Effects that would trigger at the end of that activation, such as Bleeding HP loss or
    // Poisoned [dX] damage, do not trigger; a Poisoned [dX] condition skipped this way remains". Bleeding (2 HP) comes first here.
    const t = pve({ rows: ['AB'], who: { A: plain({ hp: 2, cond: { bleeding: true, poisoned: 6 } }), B: plain() } });
    choose(t, 'A').say('Bleeding').act('wait').dice([20, 5]).end().free();
    expect(t.u('A').hp).toBe(0);
    expect(t.evs('roll').filter((e) => /poison/i.test(JSON.stringify(e)))).toEqual([]);
    expect(t.u('A').wounds).toBe(1);
    expect(has(t, 'A', 'poisoned')).toBe(true);
  });
  it('rule.3-3-1 (1069): an end effect that ended before its turn came does nothing', () => {
    // 1862: Bleeding ends when the combatant regains HP. Staunching first: 10 + 3 = 13, no longer Bleeding, and nothing more is lost.
    const t = pve({ rows: ['AB'], who: { A: plain({ hp: 10, rules: ['a3.staunch'], cond: { bleeding: true } }), B: plain() } });
    choose(t, 'A').say('Staunching').act('wait').end();
    expect(t.asked.filter((q) => q.point === 'order')).toHaveLength(1);
    expect(has(t, 'A', 'bleeding')).toBe(false);
    expect(t.u('A').hp).toBe(13);
  });
  it('rule.3-3-1 (1076): Poisoned remains when the activation is cut short by 0 HP', () => {
    // 1776: "a Poisoned [dX] condition skipped this way remains". Injuries Roll 5 leaves the Hero Knocked Out (1829).
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['a3.collapse'], cond: { poisoned: 6 } }), B: plain() } });
    choose(t, 'A').dice([20, 5]).act('ability:a3.collapse#act.fall').free();
    expect(t.u('A').hp).toBe(0);
    expect(t.u('A').acted).toBe(true);
    expect(has(t, 'A', 'poisoned')).toBe(true);
  });
  it('rule.3-3-1 (1076): effects that last until the end of the activation still end when it is cut short', () => {
    // 1776: "Effects that last until the end of that activation still end." 1982: so does Slowed, at the end of the next activation.
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['a3.collapse'], cond: { slowed: true } }), B: plain() } });
    choose(t, 'A').dice([20, 5]).act('ability:a3.collapse#act.fall').free();
    expect(t.u('A').hp).toBe(0);
    expect(has(t, 'A', 'slowed')).toBe(false);
  });
  it('rule.3-3-1 (1076): a Hero reduced to 0 HP by an effect at the start of their activation does not act, and is marked', () => {
    const t = pve({ rows: ['AB'], who: { A: plain({ rules: ['a3.ruin', 'a3.turn'] }), B: plain() } });
    t.dice([20, 5]);
    pickOne(t, 'A').free();
    expect(t.u('A').hp).toBe(0);
    expect(t.u('A').acted).toBe(true);
    expect(t.u('A').ap).toBe(3);
    expect(story(t, 'A: ends')).toEqual([]);
    expect(offered(t)).toEqual(['B']);
  });
  it('rule.3-3-1 (1076): a Hero reduced to 0 HP by a Reaction to their own Move stops there', () => {
    // A leaves the melee distance of B, whose Reflex Attack (at least 1 + STR 3) takes the last HP of A. A keeps 3 - 1 = 2 AP, whatever the Injuries Roll says.
    const t = duel({ rows: ['.....AB', 'C'], who: { A: plain({ hp: 1, rules: ['a3.turn'] }), C: plain(), B: foe({ plain: [3, 0, 0, 0], rec: armed }) } });
    choose(t, 'A').say('react.reflex').move(0, 0);
    expect(t.evs('ko').map((e) => e.u)).toEqual([t.id('A')]);
    expect(t.u('A')).toMatchObject({ acted: true, ap: 2, sq: t.sq(5, 0) });
    expect(story(t, 'A: ends')).toEqual([]);
    // Side 1 is next, and only B can activate.
    expect(offered(t)).toEqual(['B']);
    expect(invariants(t.s)).toEqual([]);
  });
  it('rule.3-3-1 (1076): a Hero reduced to 0 HP in an activation that they granted does not go on after it', () => {
    // A grants B an activation, and B takes all HP of A in it. It is still the activation of A (1057), so it ends at once, with no end effect.
    const t = pve({ rows: ['ABC'], who: { A: plain({ rules: ['a3.again', 'a3.turn'] }), B: plain({ rules: ['a3.betray', 'a3.turn'] }), C: plain() } });
    choose(t, 'A').act('ability:a3.again#act.again', 'B').act('ability:a3.betray#act.betray', 'A').end();
    expect(t.evs('ko').map((e) => e.u)).toEqual([t.id('A')]);
    expect(story(t, '+', '-', ': ').filter((x) => !x.startsWith('+C'))).toEqual(['+A', 'A: starts', '+B', 'B: starts', 'B: ends', '-B', '-A']);
    expect(t.u('A').acted).toBe(true);
  });
  it('rule.3-3-1 (1076): a Hireling that falls in their own activation is gone, and the round goes on', () => {
    // 1787: removed from play, with no Wound and no Injuries Roll.
    const t = pve({ rows: ['AH'], who: { A: plain(), H: { hire: 'hire.squire', rules: ['a3.collapse', 'a3.turn'] } } });
    choose(t, 'H').act('ability:a3.collapse#act.fall');
    expect(t.u('H').at).not.toBe('in');
    expect(story(t, 'H: ends')).toEqual([]);
    expect(offered(t)).toEqual(['A']);
    expect(invariants(t.s)).toEqual([]);
    rest(t);
    expect(t.s.round).toBe(2);
  });
  it('rule.3-3-1 (1078): a Hero healed after falling in their own activation does not activate again this round', () => {
    const t = pve({ rows: ['ABC'], who: { A: plain({ rules: ['a3.collapse'] }), B: plain({ rules: ['a3.mend'] }), C: plain() } });
    choose(t, 'A').dice([20, 5]).act('ability:a3.collapse#act.fall').free();
    choose(t, 'B').act('ability:a3.mend#act.mend', 'A').end();
    expect(t.u('A').hp).toBe(5);
    expect(t.u('A').ap).toBe(2);
    expect(offered(t)).toEqual(['C']);
  });
});

describe('3.3.2: unspent AP and Reactions', () => {
  it('rule.3-3-2 (1084): AP gained at the end of the round do not carry over either', () => {
    // A ends with 2 AP, gains 2 in step 1 (1134), and loses all in step 3 (1136). Round 2 begins with 3.
    const t = pve({ rows: ['A'], who: { A: plain({ rules: ['a3.gift'] }) } });
    let left = -1;
    JUDGE.round = (g) => { left = g.s.units[t.id('A')].ap; };
    go(t, 'A');
    expect(left).toBe(0);
    expect(t.u('A').ap).toBe(3);
  });
  it('rule.3-3-2 (1086): a combatant that never activated may spend every AP on Reactions, also after the side has Passed', () => {
    // C is Knocked Out while side 0 Passes, and gets HP back in the activation of B. C has 3 AP, and each Dodge costs 1 (1653).
    const t = duel({ rows: ['A.CB..D'], who: { A: plain(), C: down({ hp: 0 }), B: foe({ plain: [3, 0, 0, 0], rec: armed }), D: foe() } });
    go(t, 'A', 'D');
    expect(story(t, 'pass')).toEqual(['pass 0']);
    choose(t, 'B');
    t.set((s) => { const u = s.units[t.id('C')]; u.hpMax = 90; u.hp = 90; u.cond = []; });
    for (let i = 0; i < 3; i++) t.say('react.dodge').act('attack:0', 'C');
    expect(before(t, 2).filter((e) => e.t === 'react' && e.u === t.id('C'))).toHaveLength(3);
    expect(before(t, 2).filter((e) => e.t === 'ap' && e.u === t.id('C')).map((e) => e.now)).toEqual([2, 1, 0]);
    expect(acted(t)).toEqual(['A', 'D', 'B']);
  });
});

describe('3.3.3: Passing', () => {
  it('rule.3-3-3 (1092): after the Pass neither a Hero who has HP again nor one who is Stunned now activates this round', () => {
    // At the Pass, C is Knocked Out with 3 AP, and E has 3 - 3 = 0 AP and no condition. Later both would be eligible (1049 to 1055).
    const t = duel({ rows: ['ACE...B.D'], who: { A: plain(), C: down(), E: plain({ rules: ['a3.drain-3'] }), B: foe(), D: foe() } });
    go(t, 'A', 'B');
    choose(t, 'D');
    t.set((s) => { const u = s.units[t.id('C')]; u.hp = 5; u.cond = []; });
    t.run((g) => { addCond(g, g.s.units[t.id('E')], 'stunned'); });
    t.act('wait').end();
    expect(t.s.round).toBe(2);
    expect(acted(t)).toEqual(['A', 'B', 'D']);
    expect(story(t, 'pass').slice(0, 2)).toEqual(['pass 0', 'pass 1']);
  });
  it('rule.3-3-3 (1096): the Pass lasts for one round only', () => {
    const t = duel({ rows: ['A...BD'], who: { A: plain(), B: foe(), D: foe() } });
    go(t, 'A', 'B', 'D');
    expect(t.s.round).toBe(2);
    expect(t.s.parties.map((p) => p!.passed)).toEqual([false, false]);
    rest(t, 3);
    const two = story(t).slice(story(t).indexOf('round 2'), story(t).indexOf('round 3'));
    expect(two.filter((x) => x.startsWith('+')).sort()).toEqual(['+A', '+B', '+D']);
  });
});

describe('3.4: the Monster Phase', () => {
  it('rule.3-4 (1100): a Group of which nobody is left is passed over, and the phase goes on', () => {
    const t = table({ rows: [`A${GAP}WV`], who: { A: plain(), W: bones({ group: 1 }), V: bones({ group: 2 }) } }).dice([20, 12]);
    t.set((s) => { const u = s.units[t.id('W')]; u.at = 'dead'; u.hp = 0; });
    play(t).free();
    go(t, 'A');
    expect(acted(t)).toEqual(['A', 'V']);
    expect(t.s.round).toBe(2);
  });
  it('rule.3-4-1 (1104): a Resting Group that suffers damage wakes', () => {
    // 7625: "the group suffers damage". A stands 14" away, beyond the 12" of sight, and W and V are one Group.
    const t = pve({ rows: [`A${GAP}WV`], who: { A: plain({ rules: ['a3.shot'] }), W: bones({ asleep: true }), V: bones({ asleep: true }) } });
    expect(t.s.groups[0].awake).toBe(false);
    choose(t, 'A').act('ability:a3.shot#act.shot', 'W');
    expect(t.u('W').hp).toBe(t.u('W').hpMax - 3);
    expect(t.s.groups[0].awake).toBe(true);
    t.end();
    expect(acted(t).sort()).toEqual(['A', 'V', 'W']);
  });
  it('rule.3-4-1 (1104): a Resting Group that only loses HP does not wake', () => {
    // 7625 asks for damage, and 1570: "A rule that says a combatant loses HP does not deal damage."
    const t = pve({ rows: [`A${GAP}W`], who: { A: plain({ rules: ['a3.sting'] }), W: bones({ asleep: true }) } });
    choose(t, 'A').act('ability:a3.sting#act.sting', 'W').end();
    expect(t.u('W').hp).toBe(t.u('W').hpMax - 2);
    expect(t.s.groups[0].awake).toBe(false);
    expect(acted(t)).toEqual(['A']);
  });
  it('rule.3-4-1 (1104): fire damage at the end of the round wakes a Resting Group as well', () => {
    // 1872: Burning deals 1 fire damage at the end of each round. The Group suffered damage (7625), so it is Awake in Round 2.
    const t = pve({ rows: [`A${GAP}W`], who: { A: plain({ rules: ['a3.ignite'] }), W: bones({ asleep: true }) } });
    choose(t, 'A').act('ability:a3.ignite#act.ignite', 'W');
    t.end();
    expect(t.u('W').hp).toBe(t.u('W').hpMax - 1);
    expect(t.s.groups[0].awake).toBe(true);
  });
  it('rule.3-4-1 (1104): an enemy that only passes within 6" during a Move wakes the Group, also without LOS', () => {
    // 7623 and 7629. A wall hides A from W all the way. A starts 12 columns to the left, passes 5" below W, and stops 11 columns to the right.
    const t = pve({ rows: ['............W...........', '', '#'.repeat(24), '', '', 'A.......................'], who: { A: plain({ spd: 24 }), W: bones({ asleep: true }) } });
    expect(t.s.groups[0].awake).toBe(false);
    choose(t, 'A').move(23, 5, [12, 5]);
    expect(t.u('A').sq).toBe(t.sq(23, 5));
    expect(t.s.groups[0].awake).toBe(true);
  });
  it.each([['mon.dire-bear', 2], ['mon.frost-giant', 3]] as const)('rule.3-4-1 (1104): the 12" to %s are measured from their nearest square', (m, n) => {
    // 7616 and 7624. The Monster covers columns 0 to n - 1. A visible enemy wakes the Group at n - 1 + 12, and not one square farther away.
    const t = pve({ rows: [`W${'.'.repeat(n + 13)}A`, '', '', 'B'].map((r, y) => (y === 3 ? `${GAP}${GAP}B` : r)), who: { A: plain(), B: plain(), W: { m, asleep: true } } });
    expect(t.u('W').sz).toBe(n);
    choose(t, 'A').move(n + 12, 0);
    expect(t.s.groups[0].awake).toBe(false);
    t.move(n + 11, 0);
    expect(t.s.groups[0].awake).toBe(true);
  });
  it('rule.3-4-2 (1114): a Group with a lower number that the last Group wakes still activates in this phase', () => {
    const t = pve({ rows: [`A${GAP}VW`], who: { A: plain(), V: bones({ group: 1, asleep: true, rules: ['a3.wake-2'] }), W: bones({ group: 2 }) } });
    go(t, 'A');
    expect(acted(t)).toEqual(['A', 'W', 'V']);
  });
  it('rule.3-4-2 (1116): a Monster defeated before their turn in the Group is not chosen, and the last one needs no roll', () => {
    // K defeats V at the end of K's own activation, so V activates only when the dice put V before K.
    for (let seed = 1; seed <= 12; seed++) {
      const t = pve({ seed, rows: [`A${GAP}KV.W`], who: { A: plain(), K: bones({ rules: ['a3.slay-kin'] }), V: bones({ rules: ['a3.ward'] }), W: bones() } });
      go(t, 'A');
      const l = acted(t).slice(1);
      expect(new Set(l).size).toBe(l.length);
      expect(l.includes('K') && l.includes('W')).toBe(true);
      expect(l.includes('V')).toBe(l.indexOf('V') >= 0 && l.indexOf('V') < l.indexOf('K'));
      // K first: 3 to choose from, then only W. Otherwise 3, then 2.
      const rd = t.ev.slice(at((e) => e.t === 'phase' && e.k === 'monster', t), at((e) => e.t === 'phase' && e.k === 'end', t)).filter((e) => e.t === 'rd' && JSON.stringify(e).includes('activates next'));
      expect(rd.map((e) => e.n)).toEqual(l[0] === 'K' ? [3] : [3, 2]);
      expect(t.s.round).toBe(2);
    }
  });
  it('rule.3-4-2 (1116): a Monster created in the Monster Phase does not activate until the next one', () => {
    // 7654: "cannot activate until the next Monster Phase".
    const t = pve({ rows: [`A${GAP}W`], who: { A: plain(), W: bones({ rules: ['a3.brood'] }) } });
    go(t, 'A');
    expect(t.s.units).toHaveLength(3);
    expect(acted(t)).toEqual(['A', 'W']);
    rest(t, 3);
    const l = story(t), two = l.slice(l.indexOf('round 2'), l.indexOf('round 3')).filter((x) => x.startsWith('+'));
    expect(two).toHaveLength(3);
  });
  it('rule.3-4-2 (1116): where a rule sets the order of the Monsters in a Group, no dice choose it', () => {
    // 16374, Learn to Play: "the 4 Dire Wolves form a single Monster Group and activate in number order, from Dire Wolf 1 to Dire Wolf 4."
    for (let seed = 1; seed <= 4; seed++) {
      const wolf: Who = { m: 'mon.learn.dire-wolf' };
      const t = pve({ seed, profile: 'learn', rows: [`A${GAP}KLMN`], who: { A: plain(), K: { ...wolf, name: 'Wolf 1' }, L: { ...wolf, name: 'Wolf 2' }, M: { ...wolf, name: 'Wolf 3' }, N: { ...wolf, name: 'Wolf 4' } } });
      go(t, 'A');
      expect(acted(t)).toEqual(['A', 'Wolf 1', 'Wolf 2', 'Wolf 3', 'Wolf 4']);
    }
  });
  it('rule.3-4-2 (1118): dice settle only a true tie: lowest HP comes first, then the most recent attacker', () => {
    // 7672, 7687, and 7688. The Ogre W (four squares) is Engaged with A and C. `hp` is that of C, and `hit` says who shot W before.
    const target = (seed: number, hp: number, hit: string): string => {
      const shot = { rules: ['a3.shot'] };
      const t = pve({ seed, rows: ['AWW', '.WW', '.C'], who: { A: plain({ hp: 20, ...shot }), C: plain({ hp, ...shot }), W: { m: 'mon.ogre', hp: 90 } } });
      for (const k of ['A', 'C']) { choose(t, k); if (hit === k) t.act('ability:a3.shot#act.shot', 'W'); else t.act('wait'); t.end(); }
      const l = before(t, 2).filter((e) => e.t === 'src.start' && e.k === 'attack' && e.by === t.id('W'));
      expect(l, noAi ? 'the Monster AI is missing' : '').not.toHaveLength(0);
      return t.s.units[(l[0].tg as number[])[0]].name;
    };
    for (let seed = 1; seed <= 6; seed++) {
      expect(target(seed, 20, 'A')).toBe('A');
      expect(target(seed, 20, 'C')).toBe('C');
      expect(target(seed, 19, 'A')).toBe('C');
    }
  });
  it('rule.3-4-3 (1122): an Engaged Monster attacks and stays, although an easier enemy stands nearby', () => {
    // 7672: step 2 is valid, so step 3 is ignored. B has 1 HP and is 3" away.
    const t = pve({ rows: ['AW..B'], who: { A: plain(), B: plain({ hp: 1 }), W: bones() } });
    go(t, 'A', 'B');
    const l = before(t, 2).filter((e) => e.by === t.id('W') && e.t === 'src.start' && e.k === 'attack');
    expect(l.map((e) => e.tg), noAi ? 'the Monster AI is missing' : '').toEqual([[t.id('A')]]);
    expect(t.u('W').sq).toBe(t.sq(1, 0));
    expect(acted(t)).toEqual(['A', 'B', 'W']);
  });
  it('rule.3-4-3 (1124): a Monster that could not act in one round makes no second attack in the next', () => {
    // W is Stunned in Round 1 and does nothing (1986). In Round 2 it makes its one Burial Blade attack (9415).
    const t = pve({ rows: ['AW'], who: { A: plain({ hp: 90 }), W: bones({ cond: { stunned: true } }) } });
    const blows = (l: Ev[]): number => l.filter((e) => e.by === t.id('W') && e.t === 'src.start' && e.k === 'attack').length;
    rest(t);
    expect(blows(before(t, 2))).toBe(0);
    expect(before(t, 2).filter((e) => e.t === 'cond.end' && e.u === t.id('W') && e.c === 'stunned')).toHaveLength(1);
    rest(t, 3);
    expect(blows(before(t, 3)), noAi ? 'the Monster AI is missing' : '').toBe(1);
  });
  it('rule.3-4-3 (1126): a Group that wakes after the Monster Phase of the round waits for the next one', () => {
    // 14754: with 11 the Monster Phase comes first. A then comes into view at 11", so W is Awake, but there is no second Monster Phase in Round 1.
    const t = pve({ rows: ['A.............W'], who: { A: plain(), W: bones({ asleep: true }) } }, 11);
    choose(t, 'A').move(3, 0);
    expect(t.s.groups[0].awake).toBe(true);
    t.end();
    expect(acted(t)).toEqual(['A']);
    rest(t, 3);
    const l = story(t);
    expect(l.slice(l.indexOf('round 2'), l.indexOf('round 3')).filter((x) => x === '+W')).toHaveLength(1);
  });
  it('rule.3-4-3 (1122): a Monster has no AP and gains none, whatever a rule gives them', () => {
    const t = pve({ rows: [`A${GAP}W`], who: { A: plain(), W: bones({ rules: ['a3.gift'] }) } });
    go(t, 'A');
    expect(t.u('W').ap).toBe(0);
    expect(t.evs('act.start').find((e) => e.u === t.id('W'))!.ap).toBe(0);
  });
});

describe('3.5: the End of Round', () => {
  it('rule.3-5 (1134): what a Knocked Out Hero wears still works at the end of the round', () => {
    // As the Mantle of the Phoenix (4821): "At the end of each round, restore 1 HP." 1785: Knocked Out ends above 0 HP.
    const t = pve({ rows: ['AB'], who: { A: plain(), B: down({ rules: ['a3.balm'] }) } });
    go(t, 'A');
    expect(t.u('B').hp).toBe(3);
    expect(has(t, 'B', 'knockedOut')).toBe(false);
    expect(offered(t)).toEqual(['A', 'B']);
  });
  it('rule.3-5 (1134): Burning that was ended first deals no damage', () => {
    // 1874: Burning also ends when a rule removes it. The Party Leader's controller puts Dousing first (1158).
    const t = pve({ rows: ['A'], who: { A: plain({ rules: ['a3.douse'], cond: { burning: true } }) } });
    t.say('Dousing');
    go(t, 'A');
    expect(t.asked.filter((q) => q.point === 'order')).toHaveLength(1);
    expect(has(t, 'A', 'burning')).toBe(false);
    expect(t.u('A').hp).toBe(20);
  });
  it('rule.3-5 (1134): a Monster defeated by one effect of step 1 brings about no later one', () => {
    // V (Group 1) has 1 HP and dies of Burning or of Omen, whichever comes first. The other finds nobody.
    for (let seed = 1; seed <= 6; seed++) {
      const t = pve({ seed, rows: [`A${GAP}V`], who: { A: plain(), V: bones({ hp: 1, rules: ['a3.end-mark'], cond: { burning: true } }) } });
      go(t, 'A');
      expect(t.u('V').at).not.toBe('in');
      const l = t.ev, dead = l.findIndex((e) => e.u === t.id('V') && e.t === 'defeat');
      expect(dead).toBeGreaterThan(0);
      expect(l.slice(dead).filter((e) => e.t === 'note' && e.k === 'text' && e.u === t.id('V'))).toEqual([]);
    }
  });
  it('rule.3-5 (1134): a party waits for a swallowed Hero to recover only if they can', () => {
    // As the Mantle of the Phoenix (4821): "At the end of each round, restore 1 HP." 7766 does not say whether it works inside a Monster.
    // Whatever the ruling is, a party whose only hope never comes must not be kept waiting for it (10.5.10).
    for (const inside of [false, true]) {
      const t = table({ rows: [`AB${GAP}W`], who: { A: down(), B: down({ rules: ['a3.balm'] }), W: bones() } });
      if (inside) swallow(t, 'B', 'W');
      const hope = mayRecover(t.s, 0);
      t.round();
      expect([inside, t.u('B').hp > 0]).toEqual([inside, hope]);
    }
  });
  it('rule.3-5 (1135): a rule for the whole battle that lasts until the end of the round ends in step 2, after it has worked in step 1', () => {
    const t = table({ rows: ['A'], who: { A: plain() } });
    t.set((s) => { for (const [r, n] of [['a3.sky', 1], ['a3.sea', 2]] as const) s.global.push({ r, id: s.nextId++, own: -1, until: { t: 'roundEnd', r: n } }); }).dice([20, 12]);
    play(t).free();
    rest(t, 3);
    const l = story(t), two = l.indexOf('round 2');
    expect(l.slice(0, two).filter((x) => x.startsWith('world')).sort()).toEqual(['world: sea', 'world: sky']);
    expect(l.slice(two).filter((x) => x.startsWith('world'))).toEqual(['world: sea']);
    expect(t.s.global).toEqual([]);
  });
  it('rule.3-5 (1135): Temporary HP gained in step 1 are removed in step 2 as well', () => {
    const t = pve({ rows: ['A'], who: { A: plain({ rules: ['a3.shell'] }) } });
    go(t, 'A');
    expect(t.evs('thp').some((e) => e.now === 5)).toBe(true);
    expect(t.u('A').thp).toBe(0);
  });
  it('rule.3-5 (1134): an area effect at the end of the round reaches each combatant once, whatever their Size', () => {
    // A radiates 3". B is one square, and the Frost Giant W has nine, of which several lie within 3". D is 9" away.
    const t = pve({ rows: ['BA.W........D'], who: { A: plain({ rules: ['a3.chill'] }), B: plain(), D: plain(), W: { m: 'mon.frost-giant', asleep: true, hp: 60 } } });
    const was = t.u('W').hp;
    t.set((s) => { s.groups[0].awake = false; });
    rest(t);
    const n = (k: string): number => before(t, 2).filter((e) => e.t === 'hploss' && e.u === t.id(k) && e.by === t.id('A')).length;
    expect(['A', 'B', 'W', 'D'].map(n)).toEqual([0, 1, 1, 0]);
    expect(t.u('W').hp).toBe(was - 1);
  });
});

describe('3.6: timing', () => {
  it('rule.3-6 (1156): in competitive play a Monster Phase that comes first does not change the order of effects', () => {
    // 1021 allows such a rule. 1156 speaks of solo and cooperative play only, so the Initiative winner (side 1) still comes first, and Monsters after both sides.
    const mark = { rules: ['a3.end-mark'] };
    const t = table({ mode: 'pvpve', rows: [`A...B${GAP}W`], who: { A: plain(mark), B: foe(mark), W: bones(mark) } }).dice([20, 5], [20, 15]);
    t.set((s) => { s.scen.$monstersFirst = 1; });
    play(t).free();
    rest(t);
    const l = until(story(t), 'round 2');
    expect(l.filter((x) => x.startsWith('phase'))).toEqual(['phase monster', 'phase party', 'phase end']);
    expect(l.filter((x) => x.endsWith('end of round'))).toEqual(['B: end of round', 'A: end of round', 'W: end of round']);
  });
  it('rule.3-6 (1151): at the end of an activation too, the winner of Initiative goes first', () => {
    // Side 1 wins and lets side 0 begin. A ends an activation: Watch of B (side 1) comes before the mark of A (side 0).
    const t = table({ mode: 'pvpve', rows: ['A...B'], who: { A: plain({ rules: ['a3.turn'] }), B: foe({ rules: ['a3.watch'] }) } }).dice([20, 5], [20, 15]);
    t.stop = true;
    first(play(t), 0).free();
    go(t, 'A');
    expect(story(t, 'A: ends', 'B: answers')).toEqual(['B: answers the end', 'A: ends']);
  });
  it('rule.3-6 (1158): the Party Leader\'s controller orders the effects of two allies on a third', () => {
    // C has 2 HP. Nurse (held by A) restores 3, and Leech (held by B) takes 2. Nurse first: 5, then 3. Leech first: 0, and Knocked Out.
    const o: TableOpts = { rows: ['ABC'], who: { A: plain({ rules: ['a3.nurse'] }), B: plain({ rules: ['a3.leech'] }), C: plain({ hp: 2, rules: ['a3.ward'] }) } };
    const t = pve(o);
    t.say('Nurse');
    rest(t);
    expect(t.asked.filter((q) => q.point === 'order')).toHaveLength(1);
    expect(t.u('C').hp).toBe(3);
  });
  it('rule.3-6 (1158): with three effects of one side the controller chooses the first, and then again', () => {
    // 20 HP. Ache (-2), Omen (-1), Balm (+3): 18, 17, 20.
    const t = pve({ rows: ['A'], who: { A: plain({ rules: ['a3.ache', 'a3.balm', 'a3.omen'] }) } });
    t.say('Ache', 'Omen');
    go(t, 'A');
    expect(t.asked.filter((q) => q.point === 'order')).toHaveLength(2);
    expect(t.u('A').hp).toBe(20);
  });
  it('rule.3-6 (1158): the controller orders two harmful effects when their order changes what happens', () => {
    // 2 HP, Bleeding (2 HP) and Poisoned [d6]. Bleeding first: 0 HP, no poison damage, and Poisoned remains (1776). Poisoned first with a 1: 1 HP, Poisoned ends, then 0 HP.
    const t = pve({ rows: ['AB'], who: { A: plain({ hp: 2, cond: { bleeding: true, poisoned: 6 } }), B: plain() } });
    choose(t, 'A').say('Poisoned').act('wait').dice([6, 1], [20, 5]).end().free();
    expect(t.asked.filter((q) => q.point === 'order')).toHaveLength(1);
    expect(t.u('A').hp).toBe(0);
    expect(has(t, 'A', 'poisoned')).toBe(false);
  });
  it('rule.3-6 (1160): the effects of two Monsters of one Group on a third are ordered by Random Determination', () => {
    // V has 2 HP. Nurse first: 5, then 3. Leech first: V is defeated. Both must happen over many games.
    const seen = new Set<string>();
    for (let seed = 1; seed <= 16; seed++) {
      const t = pve({ seed, rows: [`A${GAP}XYV`], who: { A: plain(), X: bones({ rules: ['a3.nurse'] }), Y: bones({ rules: ['a3.leech'] }), V: bones({ hp: 2, rules: ['a3.ward'] }) } });
      go(t, 'A');
      seen.add(t.u('V').at === 'in' ? String(t.u('V').hp) : 'defeated');
    }
    expect([...seen].sort()).toEqual(['3', 'defeated']);
  });
  it('rule.3-6 (1160): two separate world rules at the same moment are ordered by Random Determination', () => {
    // 1154 orders only what one rule lists. Sky and Sea are two rules, such as weather and a scenario.
    const seen = new Set<string>();
    for (let seed = 1; seed <= 16; seed++) {
      const t = world(table({ seed, rows: ['A'], who: { A: plain() } }), 'a3.sky', 'a3.sea').dice([20, 12]);
      play(t).free();
      go(t, 'A');
      seen.add(until(story(t), 'round 2').filter((x) => x.startsWith('world:')).join(', '));
    }
    expect([...seen].sort()).toEqual(['world: sea, world: sky', 'world: sky, world: sea']);
  });
});

describe('Chapter 3, the closing audit', () => {
  it('rule.3-3-1 (1076): a Hero whose third Wound comes in their own activation is gone at once, with no end effect, and the party goes on', () => {
    // 1779: "that Hero dies immediately and is removed from play". No Injuries Roll: a script without dice would show one.
    const t = pve({ rows: ['ABC'], who: { A: plain({ rules: ['a3.collapse', 'a3.turn'], rec: { wounds: 2 } }), B: plain(), C: plain() } });
    choose(t, 'A').dice().act('ability:a3.collapse#act.fall');
    expect([t.u('A').at, t.u('A').wounds, t.evs('injury').length]).toEqual(['dead', 3, 0]);
    expect(story(t, 'A: ends')).toEqual([]);
    expect(offered(t)).toEqual(['B', 'C']);
    expect(invariants(t.s)).toEqual([]);
  });
  it('rule.3-5 (1134): the last of one side falling to Burning does not spare the last of the other: step 1 is finished first', () => {
    const t = table({ rows: ['H....E', '..C'], who: { H: { hire: 'hire.guard', hp: 1, cond: { burning: true } }, E: { hire: 'hire.guard', side: 1, hp: 1, cond: { burning: true } }, C: plain({ thp: 3, ap: 2, cond: { burning: true } }) } }).round();
    expect([t.u('H').hp, t.u('E').hp]).toEqual([0, 0]);
    // C's Temporary HP is still there in step 1, and takes the 1 fire damage (1135, 1584). The kit's short round ends before step 2.
    expect([t.u('C').hp, t.u('C').thp]).toEqual([20, 2]);
  });
});

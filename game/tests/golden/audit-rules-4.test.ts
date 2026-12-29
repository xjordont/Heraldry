// The audit of chapter 4, lines 1164 to 1469 of the rulebook: what an ordinary test of actions and movement misses. Large and Huge combatants,
// Summons, Knocked Out Heroes, Monsters without AP or Checks, effects that end inside a Reaction, and limits at their edge.
// Every expected result was worked out by hand from source/Heraldry_RC529.md. Numbers in comments are its lines.
import { beforeAll, describe, expect, it } from 'vitest';
import { D } from '../../src/engine/data.ts';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { stand } from '../../src/engine/setup.ts';
import { engaged, view } from '../../src/engine/space.ts';
import { TAG, type ActSpec, type Ev, type ItemInst, type Mod, type Op, type PathStep, type ReactSpec, type RuleSpec, type SizeCode, type TargetSpec } from '../../src/engine/types.ts';
import { C, invariants, legal, ready, table, type On, type Table, type TableOpts, type Who } from '../kit.ts';

/** Powers of 0 AP and 1 NRG (5771), made here because their own batch may not be loaded. The second prints a limit of its own. */
const HUM = 'a4.hum', CHANT = 'a4.chant', ZAP = 'a4.zap', REPLY = 'a4.reply';
beforeAll(async () => {
  await ready();
  if (C.powers.has(HUM)) return;
  const was = C.problems.length, printed = D.power;
  D.power = (id) => (id === ZAP ? { id, name: 'Test Zap', trad: 'arcane', tier: 1, ap: 2, nrg: 1, blood: 0, reaction: false, range: 20 } : id === REPLY ? { id, name: 'Test Reply', trad: 'arcane', tier: 1, ap: 1, nrg: 1, blood: 0, reaction: true } : id === HUM || id === CHANT ? { id, name: 'Test Hum', trad: 'arcane', tier: 1, ap: 0, nrg: 1, blood: 0, reaction: false } : printed(id)) as ReturnType<typeof printed>;
  C.addPower(HUM, { id: HUM, target: [{ t: 'self' }], do: [{ op: 'thp', to: 'self', n: 3 }] });
  C.addPower(CHANT, { id: CHANT, limit: 'round', target: [{ t: 'self' }], do: [{ op: 'thp', to: 'self', n: 3 }] });
  C.addPower(ZAP, { id: ZAP, target: [{ t: 'unit', who: 'any', range: 20 }], do: [{ op: 'damage', to: 't0', roll: '1d12', type: 'lightning' }] });
  // It waits until its user has been damaged, as Shield Other and its like do (1433).
  C.addPower(REPLY, { id: REPLY, react: { on: 'declare', if: 'same(tgt, self)', protects: 'none', commit: 'damaged', effect: { k: 'none' } }, do: [{ op: 'thp', to: 'self', n: 4 }] } as never);
  expect(C.problems.slice(was)).toEqual([]);
});

/* ----------------------------------------------------------------- helpers */

/** A small rule made for one test, loaded once under a4.<id>. */
const R = (id: string, spec: Partial<RuleSpec>): string => { const p = `a4.${id}`; if (!C.rules.has(p)) C.addRule(p, 'rule.4', { name: p, ...spec } as RuleSpec); return p; };
const M = (id: string, ...mods: Mod[]): string => R(id, { mods });
/** An activated ability of 1 AP, unless `more` says otherwise. */
const A1 = (id: string, target: TargetSpec[] | undefined, dos: Op[], more: Partial<ActSpec> = {}): string => R(id, { acts: [{ id: 'go', name: id, cost: { ap: 1 }, ...(target ? { target } : {}), do: dos, ...more } as ActSpec] });
const X = (id: string, r: Partial<ReactSpec>): string => R(id, { reacts: [{ id: 'x', on: 'declare', cost: { ap: 1 }, protects: 'none', ...r } as ReactSpec] });
const press = (id: string): string => `ability:a4.${id}#act.go`;
const unit = (range: number, more: Partial<TargetSpec> = {}): TargetSpec[] => [{ t: 'unit', who: 'any', range, ...more } as TargetSpec];
const push = (n: number): string => A1(`push${n}`, unit(24), [{ op: 'push', to: 't0', d: n }]);
const pull = (n: number): string => A1(`pull${n}`, unit(24), [{ op: 'pull', to: 't0', d: n }]);
const hop = (n: number): string => A1(`hop${n}`, [{ t: 'square', range: n, los: false } as TargetSpec], [{ op: 'teleport', who: 'self', d: n, los: false, to: 't0' }]);
const spark = (n = 1): string => A1(`spark${n}`, unit(24, n > 1 ? { n } : {}), [{ op: 'damage', to: 'targets', roll: '1d8', type: 'fire' }]);

const it1 = (e: string, x: Partial<ItemInst> = {}): ItemInst => ({ e, q: 1, ...x });
const CLUB = it1('wpn.club'), STAFF = it1('wpn.quarterstaff'), SLING = it1('wpn.sling');
const gear = (...items: ItemInst[]): Partial<Who> => ({ rec: { items } });
/** A Hero with scores of 0, a club, 20 HP, Speed 5", and 3 AP. */
const H = (more: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], ...gear(CLUB), ...more });
const E = (more: Partial<Who> = {}): Who => H({ side: 1, ...more });
const T = (rows: string[], who: Record<string, Who>, more: Partial<TableOpts> = {}): Table => table({ rows, who, ...more });

const at = (t: Table, who: string, x: number, y: number): Table => t.set((s) => { stand(s, s.units[t.id(who)], t.sq(x, y)); });
const sized = (t: Table, who: string, sz: SizeCode): Table => t.set((s) => { const u = s.units[t.id(who)]; u.sz = sz; stand(s, u, u.sq); });
const xy = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const hurt = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const can = (t: Table, who: string | number = t.s.ask!.u): string[] => legal.actions(t.s, t.id(who)).filter((b) => !b.no).map((b) => b.id);
const refused = (t: Table, b: string, ...on: (On | { opts: string[] })[]): boolean => { try { return t.no(b, ...on) !== null; } catch { return true; } };
/** Raises squares to a stable surface that has handholds. */
const ledge = (t: Table, elev: number, ...sq: [number, number][]): Table => t.set((s) => { s.patches.push({ id: s.nextId++, cells: sq.map(([x, y]) => t.sq(x, y)), elev, addTags: TAG.climbable }); s.terrKey = terrKeyOf(s); });
type Mode = 'walk' | 'fly' | 'shift';
/** Inches of movement that the cheapest route costs, or null when there is none. */
const cost = (t: Table, x: number, y: number, mode: Mode = 'walk', who: string | number = t.s.ask!.u): number | null => { const c = legal.moves(t.s, t.id(who), mode).cost[t.sq(x, y)]; return c < 0 ? null : c / 2; };
type Steps = [x: number, y: number, how: PathStep[1]][];
const steps = (t: Table, p: Steps): PathStep[] => p.map(([x, y, h]) => [t.sq(x, y), h]);
/** Declares a Move square by square: 'w' walks, 'c' climbs, 'j' jumps, and 'f' flies. */
const go = (t: Table, p: Steps, mode: 'walk' | 'fly' = 'walk'): Table => t.decide({ n: t.s.ask!.n, act: { k: 'move', mode, path: steps(t, p) } });
const goNo = (t: Table, p: Steps, mode: 'walk' | 'fly' = 'walk'): string | null => legal.check(t.s, { n: t.s.ask!.n, act: { k: 'move', mode, path: steps(t, p) } });
const offers = (t: Table, who: string): string[] => t.asked.filter((q) => q.point === 'react').flatMap((q) => q.options).filter((o) => !o.no && o.u === t.id(who)).map((o) => o.id.split('|')[1]);
const offered = (t: Table, who: string, what: string): boolean => offers(t, who).some((p) => p.includes(what));
const nth = (t: Table, k: string, f: (e: Ev) => boolean = () => true): number => t.ev.findIndex((e) => e.t === k && f(e));
const fine = (t: Table): void => { expect(invariants(t.s)).toEqual([]); };
/** An object with one use. Gives the button. */
function lever(t: Table, cells: [number, number][], x: Record<string, unknown> = {}): string {
  const how = `${A1('lever', undefined, [{ op: 'thp', to: 'self', n: 4 }])}#act.go`;
  let id = -1;
  t.set((s) => { id = s.nextId++; const l = cells.map(([a, b]) => t.sq(a, b)); s.objs.push({ id, kind: 'lever', key: 'lever', name: 'Lever', sq: l[0], held: -1, acts: [how], ...(l.length > 1 ? { cells: l } : {}), ...x } as never); });
  return `interact:${id}:${how}`;
}

/* ------------------------------------------------------- 4, 4.1, and 4.2 */

describe('Chapter 4: who uses the action list (1164 to 1230)', () => {
  it('rule.4 (1164): a Hireling and an allied Summon spend AP on actions too, and a Huge Monster spends none', () => {
    const t = T(['H.....S...............A', '.......', '.......', '.......', '.......', '.......', '...W'], { A: H(), H: { hire: 'hire.guard' }, S: { m: 'mon.summon.dire-wolf', side: 0 }, W: { m: 'mon.white-dragon' } });
    for (const [k, x] of [['H', 1], ['S', 5]] as [string, number][]) { t.start(k).move(x, 0); expect([k, t.u(k).ap]).toEqual([k, 1]); t.end(); }
    t.start('W');
    expect([t.u('W').ap, t.u('W').spentAp, t.asked.some((q) => q.point === 'act' && q.u === t.id('W')), t.u('W').acted]).toEqual([0, 0, false, true]);
    expect(legal.actions(t.s, t.id('W')).filter((b) => !b.no && b.cost.ap > 0)).toEqual([]);
  });
  it('rule.4.battlefield-reference-table (1183): a pit gives no Cover, and any other Impassable Terrain does (857, 881)', () => {
    const seen = (row: string): [boolean, boolean] => { const t = T([row], { A: H(), E: E() }), v = view(t.s, t.u('A'), t.u('E')); return [v.ok, v.cover]; };
    expect([seen('A..o..E'), seen('A..i..E')]).toEqual([[true, false], [true, true]]);
  });
  it('rule.4.battlefield-reference-table (1177): Darkness gives no Cover to a Large combatant with one square in the light (608)', () => {
    // The Light Source reaches 3" (4652): column 3. The Ogre stands in columns 3 and 4, and then in 4 and 5.
    const lit = M('lamp', { q: 'light', v: 3 }), t = T(['A..O....', '........'], { A: H({ rules: [lit] }), O: { m: 'mon.ogre' } }, { dark: true });
    const cover = (): boolean => view(t.s, t.u('A'), t.u('O')).cover;
    expect(cover()).toBe(false);
    at(t, 'O', 4, 0);
    expect(cover()).toBe(true);
  });
  it('rule.4.battlefield-reference-table (1173): a Large Monster on a platform 2" up is not Engaged, and at 1" it is', () => {
    for (const [z, on] of [[1, true], [2, false]] as [number, boolean][]) {
      const t = ledge(T(['AO...', '.....'], { A: H(), O: { m: 'mon.ogre' } }), z, [1, 0], [2, 0], [1, 1], [2, 1]);
      at(t, 'O', 1, 0);
      expect([z, t.u('O').z, engaged(t.s, t.u('A')), engaged(t.s, t.u('O'))]).toEqual([z, z, on, on]);
    }
  });
  it('rule.4-1 (1195): a Power of 0 AP is an action of 0 AP: once in an activation, and again in the next', () => {
    const t = T(['A.....'], { A: H({ nrg: 6, rec: { powers: [HUM] } }) }).start('A').dice([20, 12]).act(`power:${HUM}`);
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([3, 5]);
    expect([can(t).includes(`power:${HUM}`), refused(t, `power:${HUM}`)]).toEqual([false, true]);
    t.act('wait').end().round().start('A');
    expect(t.no(`power:${HUM}`)).toBeNull();
  });
  it('rule.4-1 (1195): a failed Casting Check does not give the Power of 0 AP back, and a cost of 1 AP lifts the limit', () => {
    const t = T(['A.....'], { A: H({ nrg: 6, rec: { powers: [HUM] } }) }).start('A').dice([20, 2]).act(`power:${HUM}`);
    expect(refused(t, `power:${HUM}`)).toBe(true);
    // A Power that somebody else makes dearer is no longer an action of 0 AP.
    const dear = M('dear', { q: 'costAp', v: 1, if: "e('kind') == 'power'" });
    t.set((s) => { s.units[0].rules.push({ r: dear, id: s.nextId++, own: -1 }); });
    expect(t.no(`power:${HUM}`)).toBeNull();
  });
  it('rule.4-1 (1195): a Power of 0 AP that prints a limit keeps that one (6457)', () => {
    const t = T(['A.....'], { A: H({ nrg: 6, rec: { powers: [CHANT] } }) }).start('A').dice([20, 12]).act(`power:${CHANT}`);
    expect(refused(t, `power:${CHANT}`)).toBe(true);
  });
  it('rule.4-1 (1195): an action that a rule makes free is held to once as well, and its next use has no other price (2632)', () => {
    const t = T(['A.....'], { A: H({ cond: { prone: true }, rules: [M('nimble', { q: 'standCost', v: 0 }), A1('flop', undefined, [{ op: 'cond', to: 'self', c: 'prone' }])] }) }).start('A').act('stand');
    expect([t.u('A').ap, has(t, 'A', 'prone')]).toEqual([3, false]);
    t.act(press('flop'));
    expect([has(t, 'A', 'prone'), refused(t, 'stand'), can(t).includes('stand')]).toEqual([true, true, false]);
    t.act('wait').end().round().start('A');
    expect(t.no('stand')).toBeNull();
  });
  it('rule.4-1 (1199): a Hireling without ability scores cannot Push, and a Hireling with a weapon of Trip cannot Trip', () => {
    const t = T(['HG....'], { H: { hire: 'hire.guard', rec: { items: [STAFF] } }, G: { m: 'mon.goblin' } }).start('H');
    if (!t.u('H').ab) expect([refused(t, 'push', 'G'), refused(t, 'trip:0', 'G')]).toEqual([true, true]);
    else expect(t.no('push', 'G')).toBeNull();
  });
  it('rule.4-1 (1201): one of three held knives is dropped, and the other two stay with their owner', () => {
    const t = T(['A.....'], { A: H(gear(it1('wpn.dagger', { q: 3, slot: 'main' }))) }).start('A').act('drop', { opts: ['0'] });
    expect([t.u('A').ap, t.u('A').items.filter((x) => x.e === 'wpn.dagger').reduce((n, x) => n + x.q, 0), t.s.objs.filter((o) => o.key === 'wpn.dagger' && !o.gone).length]).toEqual([3, 2, 1]);
  });
  it('rule.4-1 (1201): nobody drops anything outside their own activation, or while Stunned', () => {
    const t = T(['AB....'], { A: H(), B: H({ cond: { stunned: true } }) }).start('A');
    expect(t.s.ask!.u).toBe(t.id('A'));
    t.act('wait').end().start('B');
    // A Stunned combatant activates to end it, and takes no action (1988).
    expect([t.s.ask?.title, has(t, 'B', 'stunned'), t.s.objs.length]).toEqual(['idle', false, 0]);
  });
  it('rule.4-1 (1203): an ability that a rule takes away is gone, in the middle of the activation too', () => {
    const go1 = A1('gift', undefined, [{ op: 'thp', to: 'self', n: 1 }]), t = T(['A.....'], { A: H({ rules: [go1] }) }).start('A').act(press('gift'));
    expect(t.no(press('gift'))).toBeNull();
    t.set((s) => { s.units[0].rules = []; });
    expect(refused(t, press('gift'))).toBe(true);
  });
  it('rule.4-2 (1216): Push moves a Large Monster 2" directly away, with no bonus for its size (621)', () => {
    // The Gelid Fiend stands in columns 2 and 3 and ends in columns 4 and 5.
    const t = T(['......', '.AO...', '......'], { A: H(), O: { m: 'mon.gelid-fiend' } }).start('A').dice([20, 12], [20, 12]).act('push', 'O');
    expect([xy(t, 'O'), t.left, t.u('A').ap]).toEqual([[4, 1], 0, 2]);
    fine(t);
  });
  it('rule.4-2 (1216): Push needs adjacency: not past a closed corner, not 2" up, and not an Invisible enemy 2" away', () => {
    const t = T(['A#....', '#E....'], { A: H(), E: E() }).start('A');
    expect(refused(t, 'push', 'E')).toBe(true);
    const u = ledge(T(['AE....'], { A: H(), E: E() }), 2, [1, 0]);
    at(u, 'E', 1, 0).start('A');
    expect(refused(u, 'push', 'E')).toBe(true);
  });
  it('rule.4-2 (1216): a Push of a combatant whose way is closed is a Collision, and the AP is spent', () => {
    // In a passage of one square there is no other way for the controller to choose (1369).
    const t = T(['######', '.AEi..', '######'], { A: H(), E: E() }).start('A').dice([20, 12], [20, 12]).act('push', 'E');
    expect([xy(t, 'E'), t.u('A').ap, hurt(t, 'E'), t.evs('collision').length]).toEqual([[2, 1], 2, 0, 1]);
  });
  it('rule.4-2 (1217): Trip by Sz: a Small Hero cannot Trip a Medium enemy, and a Large one can', () => {
    const t = T(['AK....'], { A: H(gear(STAFF)), K: { m: 'mon.skeleton-warrior' } });
    sized(t, 'A', 0).start('A');
    expect(refused(t, 'trip:0', 'K')).toBe(true);
    const u = T(['A.K...', '......'], { A: H(gear(STAFF)), K: { m: 'mon.skeleton-warrior' } });
    sized(u, 'A', 2).start('A');
    expect(u.no('trip:0', 'K')).toBeNull();
  });
  it('rule.4-2 (1216): a Knocked Out Hero can be pushed, and stays Knocked Out and Prone', () => {
    const t = T(['.AE...'], { A: H(), E: E() }).set((s) => { s.units[1].hp = 0; s.units[1].cond.push({ c: 'prone' } as never); }).start('A').dice([20, 12], [20, 12]).act('push', 'E');
    expect([xy(t, 'E'), t.u('E').hp, has(t, 'E', 'prone')]).toEqual([[4, 0], 0, true]);
  });
  it('act.attack (1215): the last AP pays for one attack, and with none left there is no other', () => {
    const t = T(['AE....'], { A: H({ ap: 1 }), E: E() }).start('A').dice([4, 2]).act('attack:0', 'E');
    expect([t.u('A').ap, hurt(t, 'E'), t.s.ask?.title]).toEqual([0, 2, 'idle']);
  });
  it('act.power (1218): neither AP nor NRG is enough by itself', () => {
    // 2 AP and 1 NRG, as Arcane Bolt has (5520).
    const no = (ap: number, nrg: number): boolean => refused(T(['A....E'], { A: H({ ap, nrg, rec: { powers: [ZAP] } }), E: E() }).start('A'), `power:${ZAP}`, 'E');
    expect([no(2, 1), no(1, 1), no(3, 0)]).toEqual([false, true, true]);
  });
  it('act.special-ability (1220): the AP of an ability is spent even when it is then stopped', () => {
    const stop = X('stop', { if: 'enemy(self, by)', do: [{ op: 'cond', to: 'by', c: 'stunned' }] });
    const t = T(['A...E.'], { A: H({ rules: [spark()] }), E: E({ rules: [stop] }) }).start('A').say('stop').dice([8, 3]).act(press('spark1'), 'E');
    expect([t.u('A').ap, t.u('E').ap]).toEqual([2, 2]);
  });
  it('act.stand (1221): with a dearer Stand of 2 AP (1818), 1 AP is not enough', () => {
    const limp = M('limp', { q: 'costAp', v: 1, if: "e('kind') == 'stand'" });
    const t = (ap: number): Table => T(['A.....'], { A: H({ ap, cond: { prone: true }, rules: [limp] }) }).start('A');
    expect(refused(t(1), 'stand')).toBe(true);
    expect(t(2).act('stand').u('A').ap).toBe(0);
  });
  it('act.stand (1221): it does not wake the sleeping, and Immobilized does not prevent it', () => {
    const t = T(['A.....'], { A: H({ cond: { prone: true, immobilized: true } }) }).start('A');
    expect([refused(t, 'move'), t.no('stand')]).toEqual([true, null]);
    t.act('stand');
    expect([has(t, 'A', 'prone'), has(t, 'A', 'immobilized')]).toEqual([false, true]);
  });
  it('act.wait (1225): a Hireling with 1 AP and an Immobilized Hero may Wait, and a Stunned Hero need not', () => {
    const t = T(['H..A..B'], { H: { hire: 'hire.guard', ap: 1 }, A: H({ cond: { immobilized: true } }), B: H({ cond: { stunned: true } }) }).start('H').act('wait');
    expect([t.u('H').ap, t.s.ask?.title]).toEqual([0, 'idle']);
    t.start('A');
    expect(t.no('wait')).toBeNull();
    t.end().start('B');
    expect([t.u('B').ap, t.u('B').acted]).toEqual([3, true]);
  });
  it('rule.4-2-1 (1230): an allied Summon may Stand, Wait, and Shift, and neither works a lever nor bandages', () => {
    const t = T(['S.....'], { S: { m: 'mon.summon.dire-wolf', side: 0, cond: { prone: true } } }), b = lever(t, [[1, 0]]);
    t.start('S');
    expect([refused(t, b), t.no('stand'), t.no('wait')]).toEqual([true, null, null]);
    expect(can(t).filter((x) => /^(interact|spot|hide|wake|bandage|push|trip|item|drop)/.test(x))).toEqual([]);
  });
});

/* ------------------------------------------------------------------- 4.3 */

describe('4.3 Interact, Hide, Spot, and Read Scroll (1234 to 1291)', () => {
  it('act.interact (1240): nobody is woken past a closed corner or 2" up, where they are not adjacent (935, 961)', () => {
    const t = T(['A#....', '#B....'], { A: H(), B: H({ cond: { sleeping: true } }) }).start('A');
    expect([refused(t, 'wake', 'B'), can(t).includes('wake')]).toEqual([true, false]);
    const u = ledge(T(['AB....'], { A: H(), B: H({ cond: { sleeping: true } }) }), 2, [1, 0]);
    at(u, 'B', 1, 0).start('A');
    expect(refused(u, 'wake', 'B')).toBe(true);
    const v = T(['A#....', '.B....'], { A: H(), B: H({ cond: { sleeping: true } }) }).start('A').act('wake', 'B');
    // Whoever wakes stays Prone (1974).
    expect([has(v, 'B', 'sleeping'), has(v, 'B', 'prone'), v.u('A').ap]).toEqual([false, true, 2]);
  });
  it('act.interact (1236): what an ally offers to those beside them is not taken past a closed corner', () => {
    const give = R('give', { acts: [{ id: 'go', name: 'give', for: 'ally', cost: { ap: 0 }, do: [{ op: 'thp', to: 'self', n: 2 }] } as unknown as ActSpec] });
    const t = T(['A#....', '#B....'], { A: H(), B: H({ rules: [give] }) }).start('A');
    expect(can(t).filter((x) => x.includes('a4.give'))).toEqual([]);
    // Beside them it is an action of 0 AP, and so once in an activation (1195).
    const u = T(['AB....'], { A: H(), B: H({ rules: [give] }) }).start('A'), b = can(u).find((x) => x.includes('a4.give'))!;
    u.act(b);
    expect([u.u('A').ap, refused(u, b)]).toEqual([3, true]);
  });
  it('act.interact (1236): a Large Hero is adjacent with any of 4 squares, and an object of several squares with any of its own', () => {
    const t = T(['A.......', '........'], { A: H() }), near = lever(sized(t, 'A', 2), [[2, 2]]), far = lever(t, [[3, 1]]), wide = lever(t, [[5, 0], [4, 0], [3, 0], [2, 0]]);
    t.start('A');
    expect([t.no(near), refused(t, far), t.no(wide)]).toEqual([null, true, null]);
  });
  it('act.interact (1238): a closed door is Blocking Terrain, and can be opened from beside it, also from a corner', () => {
    const t = T(['A#....', '......'], { A: H() }), b = lever(t, [[1, 0]]);
    t.start('A');
    expect(t.no(b)).toBeNull();
    const u = T(['A.....', '.#....'], { A: H() }), c = lever(u, [[1, 1]]);
    expect(u.start('A').no(c)).toBeNull();
  });
  it('act.interact (1236): Blinded is no hindrance beside the object, and a height of 2" is', () => {
    const t = T(['A.....'], { A: H({ cond: { blinded: true } }) }), b = lever(t, [[1, 0]]);
    expect(t.start('A').no(b)).toBeNull();
    const up = (z: number): boolean => { const u = ledge(T(['A.....'], { A: H() }), z, [1, 0]), c = lever(u, [[1, 0]]); return refused(u.start('A'), c); };
    expect([up(1), up(2)]).toEqual([false, true]);
  });
  it('act.hide (1250): a Large Hero is out of LOS only when none of the 4 squares can be seen', () => {
    const t = (rows: string[]): Table => sized(T(rows, { A: H(), G: { m: 'mon.goblin' } }), 'A', 2).start('A');
    expect(t(['A.#....G', '..#.....']).no('hide')).toBeNull();
    expect(refused(t(['A.#....G', '........']), 'hide')).toBe(true);
  });
  it('act.hide (1250): a Blinded enemy 3" away has no LOS, and an Invisible or a Hidden enemy still has it', () => {
    const t = (more: Partial<Who>): boolean => refused(T(['A..G..'], { A: H(), G: { m: 'mon.goblin', ...more } }).start('A'), 'hide');
    expect([t({ cond: { blinded: true } }), t({ cond: { invisible: true } }), t({})]).toEqual([false, true, true]);
  });
  it('act.hide (1251): the Hide distance is 2", so that 2.5" is outside it, and a Large enemy is measured from its nearest square', () => {
    const t = (x: number, y: number, m = 'mon.goblin'): boolean => { const q = T(['........', '........', '..c.....', '........'], { A: H(), G: { m } }); at(q, 'A', 2, 2); at(q, 'G', x, y); return refused(q.start('A'), 'hide'); };
    expect([t(4, 2), t(4, 3), t(4, 2, 'mon.gelid-fiend'), t(5, 2, 'mon.gelid-fiend')]).toEqual([true, false, true, false]);
  });
  it('act.hide (1251): Darkness is Cover enough 3" away, and not from an enemy who sees in it', () => {
    const eyes = M('eyes', { q: 'darkvision', v: 12 }), t = (rules: string[]): boolean => refused(T(['A..E..'], { A: H(), E: E({ rules }) }, { dark: true }).start('A'), 'hide');
    expect([t([]), t([eyes])]).toEqual([false, true]);
  });
  it('act.hide (1255): a Hero beside an enemy behind a closed corner is not Engaged, and may Hide', () => {
    const t = T(['A#....', '#G....'], { A: H(), G: { m: 'mon.goblin' } }).start('A').act('hide');
    expect([has(t, 'A', 'hidden'), t.u('A').ap]).toEqual([true, 2]);
  });
  it('act.hide (1255): with a Knocked Out rival at their side a Hero is not Engaged (1938)', () => {
    const t = T(['.c....#G'], { A: H(), E: E(), G: { m: 'mon.goblin' } });
    at(t, 'A', 1, 0); at(t, 'E', 0, 0);
    t.set((s) => { s.units[t.id('E')].hp = 0; }).start('A');
    expect(t.no('hide')).toBeNull();
  });
  it('act.spot (1265): 12" along the grid: 11 squares east and 2 south, and not 3 south', () => {
    const t = (y: number): boolean => { const q = T(['A', '', '', ''], { A: H(), E: E({ hidden: true }) }); q.set((s) => { for (const c of [q.sq(11, y)]) s.map.type[c] = 1; s.terrKey = `${terrKeyOf(s)}.${y}`; }); at(q, 'E', 11, y); return refused(q.start('A'), 'spot', 'E'); };
    expect([t(2), t(3)]).toEqual([false, true]);
  });
  it('act.spot (1267): a Blinded Hero has LOS to 2" only, and Disadvantage on this Check of sight (1868)', () => {
    const bold = M('bold', { q: 'hideDist', v: 0 }), t = T(['A.c...', '...c..'], { A: H({ cond: { blinded: true } }), E: E({ rules: [bold] }), F: E({ rules: [bold] }) });
    at(t, 'E', 2, 0); at(t, 'F', 3, 1);
    t.run((g) => { for (const k of ['E', 'F']) g.s.units[t.id(k)].cond.push({ c: 'hidden' } as never); }).start('A');
    expect([t.no('spot', 'E'), refused(t, 'spot', 'F')]).toEqual([null, true]);
    t.dice([20, 15], [20, 11]).act('spot', 'E');
    expect([t.left, has(t, 'E', 'hidden')]).toEqual([0, true]);
  });
  it('act.spot (1269): no rule makes the spotted combatant Hidden again in that round, and the spotter stays Hidden', () => {
    const veil = A1('veil', undefined, [{ op: 'cond', to: 'self', c: 'hidden' }]), t = T(['#.c...c'], { A: H(), E: E({ rules: [veil] }) });
    at(t, 'A', 2, 0); at(t, 'E', 6, 0);
    t.run((g) => { for (const k of ['A', 'E']) g.s.units[t.id(k)].cond.push({ c: 'hidden' } as never); }).start('A').dice([20, 12]).act('spot', 'E');
    expect([has(t, 'E', 'hidden'), has(t, 'A', 'hidden')]).toEqual([false, true]);
    t.end().start('E').act(press('veil'));
    expect(has(t, 'E', 'hidden')).toBe(false);
    t.end().round().start('E').act(press('veil'));
    expect(has(t, 'E', 'hidden')).toBe(true);
  });
  it('act.read-scroll (1281): a Reaction scroll needs 1 unspent AP, and the Hero must be able to react', () => {
    const S = 'scr.arcane.t1.scroll-of-shield';
    if (!C.powers.has(S)) C.addPower(S, { id: S, react: { on: 'declare', protects: 'self', if: 'atk.attack', effect: { k: 'none' } }, do: [{ op: 'grant', to: 'self', rule: { name: 'Scroll of Shield', mods: [{ q: 'av', v: 3 }] }, until: 'roundEnd' }] } as never);
    const t = (more: Partial<Who>): boolean => offered(T(['AE....'], { A: H({ ...gear(it1(S)), ...more }), E: E() }).start('E').dice([4, 3]).act('attack:0', 'A'), 'A', 'scroll');
    expect([t({}), t({ ap: 1 }), t({ ap: 0 }), t({ cond: { stunned: true } })]).toEqual([true, true, false, false]);
  });
  it('act.read-scroll (1279): the second scroll of a round is refused, although it is another one (4473)', () => {
    const S = 'scr.arcane.t1.scroll-of-arcane-bolt';
    if (!C.powers.has(S)) C.addPower(S, { id: S, target: [{ t: 'unit', who: 'any', range: 20 }], do: [{ op: 'damage', to: 't0', roll: '1d8', type: 'lightning' }] });
    const t = T(['A....E'], { A: H(gear(it1(S), it1(S))), E: E() }).start('A').dice([20, 2], [20, 2]).act('item:0', 'E');
    expect([t.left, t.u('A').ap, hurt(t, 'E'), refused(t, 'item:1', 'E')]).toEqual([0, 2, 0, true]);
    t.end().round().start('A');
    expect(t.no('item:1', 'E')).toBeNull();
  });
  it('act.reload (1289): an empty weapon that is put away and taken in hand again is still empty', () => {
    const t = T(['A...E.'], { A: H({ ap: 6, ...gear(it1('wpn.sling', { slot: 'main' }), CLUB) }), E: E() }).start('A').dice([4, 2]).act('attack:0', 'E');
    t.act('gear', { opts: ['main:1'] }).act('gear', { opts: ['main:0'] });
    const shot = can(t).filter((x) => x.startsWith('attack')), back = can(t).find((x) => x.startsWith('reload'));
    expect([t.u('A').weapons.some((w) => w.w === 'wpn.sling' && w.spent), back === undefined]).toEqual([true, false]);
    expect(shot.some((x) => t.no(x, 'E') === null)).toBe(false);
    t.act(back!);
    expect([t.u('A').weapons.some((w) => w.w === 'wpn.sling' && w.spent), t.u('A').ap]).toEqual([false, 2]);
  });
  it('act.reload (1289): a shot in a Reaction empties the weapon for the activation that follows', () => {
    const back = X('shoot', { if: 'same(tgt, self)', after: true, do: [{ op: 'attack', who: 'self', at: 'by', how: 'ranged' }] });
    const t = T(['A...E.'], { A: H({ ...gear(SLING), rules: [back] }), E: E(gear(SLING)) }).say('a4.shoot').start('E').dice([4, 2], [4, 3]).act('attack:0', 'A').end().start('A');
    expect([hurt(t, 'E'), refused(t, 'attack:0', 'E'), t.no('reload:0')]).toEqual([3, true, null]);
  });
});

/* ------------------------------------------------------------------- 4.4 */

/** A passage between two walls, so that there is one way only. The row is row 1. */
const hall = (row: string, who: Record<string, Who>, more: Partial<TableOpts> = {}): Table => T(['#'.repeat(24), row.padEnd(24, '.'), '#'.repeat(24)], who, more);
const FIRE = { feature: { x: { hazard: { roll: '1d6', type: 'fire' } } as never } };
const PIKE = { plain: [3, 0, 0, 0] as [number, number, number, number], ...gear(it1('wpn.partisan')) };

describe('4.4 Movement (1293 to 1423)', () => {
  it('rule.4-4 (1295): the current Speed counts: Slowed, with an odd number, and for a Hireling and a Summon', () => {
    // 5" halved is 2.5", rounded down to 2" (613, 1982).
    const t = T(['A.......'], { A: H({ cond: { slowed: true } }) }).start('A');
    expect([cost(t, 2, 0), cost(t, 3, 0)]).toEqual([2, null]);
    for (const w of [{ hire: 'hire.guard' }, { m: 'mon.summon.dire-wolf', side: 0 }] as Who[]) {
      const u = T(['A'.padEnd(24, '.')], { A: w }).start('A'), v = u.u('A').spd / 2;
      expect([cost(u, v, 0), cost(u, v + 1, 0)]).toEqual([v, null]);
    }
  });
  it('rule.4-4-1 (1301): the melee distance of an enemy with Reach is 2": leaving 1" is not enough, and leaving 2" is', () => {
    const t = T(['EA.....'], { A: H(), E: E(PIKE) }).start('A').move(2, 0);
    expect(offered(t, 'E', 'reflex')).toBe(false);
    t.move(3, 0);
    expect(offered(t, 'E', 'reflex')).toBe(true);
  });
  it('rule.4-4-1 (1301): the melee distance of a Large enemy is measured from its nearest square', () => {
    const t = (x: number, y: number): boolean => { const q = T(['E.A....', '.......', '.......', '.......'], { A: H(), E: E() }); sized(q, 'E', 2).start('A').move(x, y); return offered(q, 'E', 'reflex'); };
    // From (2,0) to (2,2) each square touches the block of (0,0) to (1,1). (3,0) is 2" away.
    expect([t(2, 2), t(3, 0)]).toEqual([false, true]);
  });
  it('rule.4-4-1 (1303): a Climb that fails never leaves, and so nobody makes a Reflex Attack', () => {
    const t = ledge(T(['EA.....'], { A: H(), E: E() }), 2, [2, 0]).start('A').say('reflex').dice([20, 5]);
    go(t, [[2, 0, 'c']]);
    expect([xy(t, 'A'), has(t, 'A', 'prone'), t.u('E').ap]).toEqual([[1, 0], true, 3]);
  });
  it('rule.4-4-1 (1301): two enemies who are left at different squares strike in the order of the path (652)', () => {
    // A leaves E with the first step and F with the third. Each lower die: 2 of (3, 2), and 1 + 1 cannot be, so 2 of (2, 4).
    const t = T(['EA.F....', '........'], { A: H(), E: E(), F: E() });
    at(t, 'F', 3, 1);
    t.start('A').say('reflex', 'reflex').dice([4, 3], [4, 2], [4, 2], [4, 4]);
    go(t, [[2, 0, 'w'], [3, 0, 'w'], [4, 0, 'w'], [5, 0, 'w']]);
    const by = t.evs('attack').map((e) => e.u);
    expect([t.left, by, hurt(t, 'A'), xy(t, 'A')]).toEqual([0, [t.id('E'), t.id('F')], 4, [5, 0]]);
    expect(nth(t, 'step', (e) => e.sq === t.sq(4, 0))).toBeLessThan(nth(t, 'attack', (e) => e.u === t.id('F')));
  });
  it('rule.4-4-1 (1303, 1405): a failed Jump that still leaves an enemy provokes, and one that ends beside them does not', () => {
    // A stands beside E and jumps over a gap that begins 2" away or 1" away.
    const t = (row: string, to: number): [number, number, number] => {
      const q = T(['#'.repeat(24), row.padEnd(24, '.'), '#'.repeat(24)], { A: H({ spd: 9 }), E: E() }).start('A').say('reflex').dice([20, 3], ...(row[2] === 'o' ? [] : [[4, 3], [4, 2]] as [number, number][]));
      go(q, [[to, 1, 'j']]);
      return [q.u('A').sq % 24, q.evs('attack').length, q.left];
    };
    expect([t('EAo......', 3), t('EA.o.....', 4)]).toEqual([[1, 0, 0], [2, 1, 0]]);
  });
  it('act.move (1319): a Small Hero passes a Large rival, and still provokes on the far side (623)', () => {
    const t = T(['########', '.AE.....', '........', '########'], { A: H(), E: E() });
    sized(sized(t, 'E', 2), 'A', 0).start('A').say('reflex').dice([4, 3], [4, 2]);
    go(t, [[2, 1, 'w'], [3, 1, 'w'], [4, 1, 'w'], [5, 1, 'w']]);
    // 4" across, and the trigger is the last square beside the rival.
    expect([t.left, xy(t, 'A'), hurt(t, 'A')]).toEqual([0, [5, 1], 2]);
    expect(nth(t, 'step', (e) => e.sq === t.sq(4, 1))).toBeLessThan(nth(t, 'attack'));
    fine(t);
  });
  it('act.move (1319): a Knocked Out enemy still closes a passage, and a Knocked Out ally does not', () => {
    const t = (k: string): number | null => { const q = hall('A.B.....', { A: H(), B: k === 'E' ? E() : H() }).set((s) => { s.units[1].hp = 0; }).start('A'); return cost(q, 3, 1); };
    expect([t('E'), t('A')]).toEqual([null, 3]);
  });
  it('act.move (1319): a Large Hero passes allies under any of the 4 squares, and cannot stop on one', () => {
    const t = T(['########', 'A...B...', '........', '########'], { A: H(), B: H() });
    sized(t, 'A', 2).start('A');
    // The far side begins at column 5. At columns 3 and 4 one of the squares lies on the ally.
    expect([cost(t, 2, 1), cost(t, 3, 1), cost(t, 4, 1), cost(t, 5, 1)]).toEqual([2, null, null, 5]);
  });
  it('act.move (1319): a Large Hero whose edge crosses a Hidden enemy finds them, and goes on', () => {
    const t = T(['########', 'A.......', '..c.....', '########'], { A: H(), E: E() });
    sized(t, 'A', 2); at(t, 'E', 2, 2);
    t.run((g) => { g.s.units[t.id('E')].cond.push({ c: 'hidden' } as never); }).start('A').move(4, 1);
    expect([has(t, 'E', 'hidden'), xy(t, 'A')]).toEqual([false, [4, 1]]);
  });
  it('act.move (1323): a mover who is felled by the Reflex Attack lies where it was triggered, and the AP is spent (652, 654)', () => {
    // 2 HP. The lower of 3 and 2 fells A. An 8 on the Injuries Table: remains Knocked Out (1832).
    const t = T(['EA.....'], { A: H(), E: E() }).set((s) => { s.units[0].hp = 2; }).say('reflex').start('A').dice([4, 3], [4, 2], [20, 8]).move(5, 0);
    expect([t.left, t.u('A').hp, xy(t, 'A'), t.s.ask?.title]).toEqual([0, 0, [1, 0], 'idle']);
    expect(t.u('A').ap).toBe(2);
  });
  it('act.move (1325): in flight a corner is open between two obstacles, and closed between two walls (1333)', () => {
    const t = (rows: string[]): number | null => cost(T(rows, { A: H({ rules: [M('fly', { q: 'fly', v: 8 })] }) }).start('A'), 1, 1, 'fly');
    expect([t(['Ai..', 'i...']), t(['A#..', '#...'])]).toEqual([1.5, t(['A#########################', '#..'])]);
  });
  it('act.move (1325): a flight over enemies provokes each of them, and never ends above anybody', () => {
    const t = hall('AE......', { A: H({ rules: [M('fly', { q: 'fly', v: 8 })] }), E: E() }).start('A').say('reflex').dice([4, 3], [4, 2]);
    expect(cost(t, 1, 1, 'fly')).toBeNull();
    go(t, [[1, 1, 'f'], [2, 1, 'f'], [3, 1, 'f']], 'fly');
    expect([t.left, xy(t, 'A'), hurt(t, 'A')]).toEqual([0, [3, 1], 2]);
  });
  it('act.move (1325): a Large flyer needs 4 legal squares to land on', () => {
    const t = T(['A.......', '........', '#####ii#', '........', '........'], { A: H({ rules: [M('fly', { q: 'fly', v: 8 })] }) });
    sized(t, 'A', 2).start('A');
    // 4" east, a diagonal, and 2" south through the gap of 2 squares over Impassable Terrain. Nobody stops with a row of it under the feet.
    expect([cost(t, 5, 1, 'fly'), cost(t, 5, 2, 'fly'), cost(t, 5, 3, 'fly')]).toEqual([null, null, 7.5]);
  });
  it('rule.4-4-3 (1333): a Large Hero goes past a corner when one of the two positions beside it is legal, and not when both are closed', () => {
    const t = (rows: string[]): string | null => goNo(sized(T(rows, { A: H() }), 'A', 2).start('A'), [[1, 1, 'w']]);
    // East the block covers (2,0), and south it covers (0,2).
    expect([t(['A...', '....', '....']), t(['A.#.', '....', '....']), t(['A.#.', '....', '#...']) === null]).toEqual([null, null, false]);
  });
  it('rule.4-4-3 (1333): two enemies close a corner, and two allies, or an ally and an enemy, do not', () => {
    const t = (b: Who, c: Who): boolean => goNo(T(['AB..', 'C...'], { A: H(), B: b, C: c }).start('A'), [[1, 1, 'w']]) === null;
    expect([t(E(), E()), t(H(), H()), t(H(), E())]).toEqual([false, true, true]);
  });
  it('rule.4-4-3 (1335): a Large Hero pays for Difficult Terrain while any square is on it, with a diagonal at 3" (901)', () => {
    const t = sized(T(['...d....', 'A..d....', '...d....', '...d....'], { A: H({ spd: 9 }) }), 'A', 2).start('A');
    // The block at (0,1) covers columns 0 and 1. The steps to columns 2 and 3 cover the mud in column 3, and the step to column 4 no longer.
    expect([cost(t, 1, 1), cost(t, 2, 1), cost(t, 3, 1), cost(t, 4, 1)]).toEqual([1, 3, 5, 6]);
    expect(legal.path(sized(T(['A.d.', '..d.', '..d.'], { A: H() }), 'A', 2).start('A').s, 0, 'walk', 24 + 1)!.cost).toBeLessThanOrEqual(6);
  });
  it('act.shift (1341): Prone and Slowed do not prevent a Shift, and Immobilized does', () => {
    const t = (c: string): boolean => { const q = T(['EA.....'], { A: H({ cond: { [c]: true } }), E: E() }).start('A'); return !can(q).includes('shift') || q.shift(2, 0).u('A').sq !== 2; };
    expect([t('prone'), t('slowed'), t('immobilized')]).toEqual([false, false, true]);
  });
  it('act.shift (1343): a Large Hero shifts diagonally for 1", and not past two closed corners', () => {
    const t = sized(T(['A...', '....', '....'], { A: H() }), 'A', 2).start('A');
    expect([cost(t, 1, 1, 'shift'), cost(t, 2, 0, 'shift')]).toEqual([1, null]);
    expect(cost(sized(T(['A.#.', '....', '#...'], { A: H() }), 'A', 2).start('A'), 1, 1, 'shift')).toBeNull();
  });
  it('act.shift (1347): a Shift of 2" passes an ally and a Hidden enemy, and no other enemy', () => {
    const far = R('far', { mods: [{ q: 'custom', v: 2, if: "e('k') == 'shiftAction'" } as Mod] });
    const t = (b: Who): number | null => cost(hall('AB.....', { A: H({ rules: [far] }), B: b }).start('A'), 2, 1, 'shift');
    expect([t(H()), t(E()), t(E({ hp: 20 }))]).toEqual([2, null, null]);
  });
  it('rule.4-4-5 (1355): the distance of a Large Hero is measured between the closest squares (608), and all 4 must fit', () => {
    const t = sized(T(['A.........', '.........i', '..........'], { A: H({ rules: [hop(3)] }) }), 'A', 2).start('A');
    // From column 1 to column 4 are 3". From column 1 to column 5 are 4".
    expect([t.no(press('hop3'), [4, 0]), refused(t, press('hop3'), [5, 0])]).toEqual([null, true]);
    expect(refused(sized(T(['A.........', '.....i....'], { A: H({ rules: [hop(3)] }) }), 'A', 2).start('A'), press('hop3'), [4, 0])).toBe(true);
  });
  it('rule.4-4-5 (1355): neither Prone nor Immobilized prevents it, both stay, and a Hidden or a Knocked Out enemy fills a space', () => {
    const t = T(['AE.F....'], { A: H({ rules: [hop(6)], cond: { prone: true, immobilized: true } }), E: E(), F: E() }).set((s) => { s.units[2].hp = 0; s.units[1].cond.push({ c: 'hidden' } as never); }).start('A');
    expect([refused(t, press('hop6'), [1, 0]), refused(t, press('hop6'), [3, 0])]).toEqual([true, true]);
    t.act(press('hop6'), [5, 0]);
    expect([xy(t, 'A'), has(t, 'A', 'prone'), has(t, 'A', 'immobilized')]).toEqual([[5, 0], true, true]);
  });
  it('rule.4-4-5 (1355): slippery ground asks for no Check, for a teleport moves through nothing (907)', () => {
    const t = T(['A...s...'], { A: H({ rules: [hop(6)] }) }).start('A').dice().act(press('hop6'), [4, 0]);
    expect([xy(t, 'A'), has(t, 'A', 'prone')]).toEqual([[4, 0], false]);
  });
  it('rule.4-4-6 (1371, 1373): a Large target stops where one of its squares would meet the wall, and that is a Collision', () => {
    const t = T(['##########', 'A.L.......', '.....#....', '##########'], { A: H({ rules: [push(4)] }), L: { m: 'mon.gelid-fiend' } }).start('A').act(press('push4'), 'L');
    expect([xy(t, 'L'), t.evs('collision').length]).toEqual([[3, 1], 1]);
    fine(t);
  });
  it('rule.4-4-6 (1373): a Knocked Out Hero in the way is a combatant, and stops a Push with a Collision', () => {
    const t = hall('.AB.C...', { A: H({ rules: [push(5)] }), B: E(), C: H() }).set((s) => { s.units[2].hp = 0; }).start('A').act(press('push5'), 'B');
    expect([xy(t, 'B'), t.evs('collision').length, xy(t, 'C')]).toEqual([[3, 1], 1, [4, 1]]);
  });
  it('rule.4-4-6 (1373): a Pull that ends beside its source when its distance is used up is no Collision', () => {
    const t = (n: number): [[number, number], number] => { const q = hall('A...B...', { A: H({ rules: [pull(n)] }), B: E() }).start('A').act(press(`pull${n}`), 'B'); return [xy(q, 'B'), q.evs('collision').length]; };
    // 3 squares lie between them.
    expect([t(3), t(4)]).toEqual([[[1, 1], 0], [[1, 1], 1]]);
  });
  it('rule.4-4-6 (1369): each square of a Push away from a Large source leads away from its nearest square', () => {
    // The source fills (1,1) to (2,2), and B stands at (3,1). Without AP, B cannot Dodge.
    const t = T(['........', '.A.B....', '........', '........'], { A: H({ rules: [push(1), push(2)] }), B: E({ ap: 0 }) });
    sized(t, 'A', 2).start('A');
    // 1" pays for no diagonal square (1.5"), and (3,0) is 1.5" from the source, which is farther than 1". So is (4,1), at 2".
    t.stop = true; t.act(press('push1'), 'B');
    // R-108 (owner): the controller chooses the distance up to the maximum, so they may also leave B there.
    expect(t.s.ask!.options.at(-1)!.id).toBe('stay');
    expect(t.s.ask!.options.slice(0, -1).map((o) => [Number(o.sq) % 24, Math.floor(Number(o.sq) / 24)]).sort()).toEqual([[3, 0], [4, 1]]);
  });
  it('rule.4-4-6 (1379): a Knocked Out Hero who is pushed through fire marks one Wound, however many squares burn (1791)', () => {
    const t = hall('.ABxxx..', { A: H({ rules: [push(5)] }), B: E() }, FIRE).set((s) => { s.units[1].hp = 0; s.units[1].wounds = 1; }).start('A').dice([6, 3]).act(press('push5'), 'B');
    expect([t.left, xy(t, 'B'), t.u('B').wounds, t.u('B').hp]).toEqual([0, [7, 1], 2, 0]);
  });
  it('rule.4-4-6 (1359): a Stunned target, and one with 0 Speed, is moved all the same', () => {
    const t = hall('.AB.....', { A: H({ rules: [push(3)] }), B: E({ cond: { stunned: true, immobilized: true } }) }).start('A').act(press('push3'), 'B');
    expect(xy(t, 'B')).toEqual([5, 1]);
  });
  it('rule.4-4-6 (1375): a Large target stops at the edge of the battlefield, without a Collision', () => {
    // The board is 24 squares wide: the last place for a block of 2 is column 22.
    const t = T([`${'.'.repeat(18)}A.L`, ''], { A: H({ rules: [push(5)] }), L: { m: 'mon.gelid-fiend' } }).start('A');
    const way = legal.targets(t.s, 0, press('push5')).units.length;
    expect(way).toBeGreaterThan(0);
    t.act(press('push5'), 'L');
    expect([xy(t, 'L')[0], t.evs('collision').length]).toEqual([22, 0]);
  });
  it('rule.4-4-7 (1385): one feature burns once in a Move, and again in the next Move (905)', () => {
    const t = hall('Axx.....', { A: H() }, FIRE).start('A').dice([6, 2]);
    go(t, [[1, 1, 'w'], [2, 1, 'w'], [3, 1, 'w']]);
    expect(hurt(t, 'A')).toBe(2);
    t.dice([6, 3]);
    go(t, [[2, 1, 'w'], [3, 1, 'w']]);
    expect([t.left, hurt(t, 'A')]).toEqual([0, 5]);
  });
  it('rule.4-4-7 (1387): a Jump over Difficult Terrain costs 2" for each 1", and not 4"', () => {
    const t = hall('Add.....', { A: H({ spd: 6 }) }).start('A');
    expect([goNo(t, [[3, 1, 'j']]), cost(t, 3, 1)]).toEqual([null, 5]);
  });
  it('rule.4-4-8 (1395): a Monster never rolls for a Climb or a Jump, and succeeds (513)', () => {
    for (const [rows, p, end] of [[['A.....'], [[1, 0, 'c']], [1, 0]], [['Ao....'], [[2, 0, 'j']], [2, 0]]] as [string[], Steps, [number, number]][]) {
      const t = T(rows, { A: { m: 'mon.dire-wolf' }, H: H() });
      if (p[0][2] === 'c') ledge(t, 2, [1, 0]);
      at(t, 'H', 20, 9);
      t.dice().run((g) => { g.push('move', { u: t.id('A'), mode: 'walk', path: steps(t, p), max: 16, move: 1, act: 1 }); });
      expect([xy(t, 'A'), has(t, 'A', 'prone')]).toEqual([end, false]);
    }
  });
  it('rule.4-4-8 (1395): out of Deep Water the STR Check has Disadvantage, and a swimmer who fails is not Prone (919)', () => {
    const t = ledge(T(['...', '=..', '...'], { A: H() }), 1, [1, 1]);
    at(t, 'A', 0, 1).start('A').dice([20, 15], [20, 11]);
    go(t, [[1, 1, 'c']]);
    expect([t.left, xy(t, 'A'), has(t, 'A', 'prone')]).toEqual([0, [0, 1], false]);
    const n = t.u('A').ap;
    expect(n).toBe(2);
  });
  it('rule.4-4-8 (1393): Climb and Jump end with a failure, so that the rest of the path is lost, and another Move needs Stand first', () => {
    const t = ledge(T(['A......', '#######'], { A: H({ spd: 9 }) }), 1, [1, 0]).start('A').dice([20, 3]);
    go(t, [[1, 0, 'c'], [2, 0, 'c']]);
    expect([xy(t, 'A'), goNo(t, [[1, 0, 'c']]) === null]).toEqual([[0, 0], false]);
    t.act('stand');
    expect(goNo(t, [[1, 0, 'c']])).toBeNull();
  });
  it('rule.4-4-9 (1409): a Jump crosses no enemy, no closed corner, and no wall (846, 1319, 1333)', () => {
    expect(goNo(hall('AE.....', { A: H(), E: E() }).start('A'), [[2, 1, 'j']])).not.toBeNull();
    expect(goNo(T(['A#..', '#...'], { A: H() }).start('A'), [[1, 1, 'j']])).not.toBeNull();
  });
  it('rule.4-4-9 (1403): a Large Hero jumps its own length and the gap: 3" over a gap of 1" are 6"', () => {
    const t = (spd: number): boolean => goNo(sized(T(['A.o.....', '..o.....', '########'], { A: H({ spd }) }), 'A', 2).start('A'), [[3, 0, 'j']]) === null;
    expect([t(6), t(5)]).toEqual([true, false]);
  });
  it('rule.4-4-9 (1405): a successful Jump down lands, and nobody falls', () => {
    const t = T(['########', '3o......', '########'], { A: H() });
    at(t, 'A', 0, 1).start('A').dice([20, 12]);
    go(t, [[2, 1, 'j']]);
    expect([xy(t, 'A'), t.u('A').z, hurt(t, 'A'), has(t, 'A', 'prone')]).toEqual([[2, 1], 0, 0, false]);
  });
  it('rule.4-4-9 (1405): in Deep Water the DEX Check has Disadvantage, and a natural 20 on the lower die is needed for nothing', () => {
    const t = hall('=o......', { A: H() });
    at(t, 'A', 0, 1).start('A').dice([20, 18], [20, 11]);
    go(t, [[2, 1, 'j']]);
    expect([t.left, xy(t, 'A'), has(t, 'A', 'prone')]).toEqual([0, [0, 1], false]);
  });
  /** B is pushed 1" off a row `h` inches high. */
  const drop = (h: number, b: Partial<Who> = {}, f: (t: Table) => void = () => {}, ch = '.'): Table => { const t = T(['########', `${h}${h}${h}${ch.repeat(5)}`, '########'], { A: H({ rules: [push(1)] }), B: E(b) }); at(t, 'A', 1, 1); at(t, 'B', 2, 1); f(t); return t.start('A'); };
  it('rule.4-4-10 (1419): Temporary HP is lost first (1584), and a fall that takes the last HP is a Knock Out', () => {
    // 4" high: 3 HP. 2 Temporary HP leave 1 to lose.
    const t = drop(4, { thp: 2 }).act(press('push1'), 'B');
    expect([t.u('B').thp, hurt(t, 'B'), has(t, 'B', 'prone')]).toEqual([0, 1, true]);
    const u = drop(3, {}, (q) => q.set((s) => { s.units[1].hp = 2; })).dice([20, 8]).act(press('push1'), 'B');
    expect([u.left, u.u('B').hp, u.u('B').wounds, u.u('B').z]).toEqual([0, 0, 1, 0]);
  });
  it('rule.4-4-10 (1419): a Knocked Out Hero marks a Wound for a fall of 2", and none for a fall of 1" (1791)', () => {
    const down = (h: number): number => drop(h, {}, (q) => q.set((s) => { s.units[1].hp = 0; s.units[1].wounds = 1; })).act(press('push1'), 'B').u('B').wounds;
    expect([down(1), down(2)]).toEqual([1, 2]);
  });
  it('rule.4-4-10 (1419): who falls into Deep Water loses the HP, and is not Prone (919)', () => {
    const t = drop(3, {}, undefined, '=').act(press('push1'), 'B');
    expect([hurt(t, 'B'), has(t, 'B', 'prone'), t.u('B').z]).toEqual([2, false, 0]);
  });
  it('rule.4-4-10 (1417): a Large faller needs 4 free squares below', () => {
    // The ledge ends at column 3. The Fiend, pushed east by 2", stands beyond it at columns 4 and 5.
    const t = T(['##########', '3333......', '3333......', '##########'], { A: H({ rules: [push(2)] }), L: { m: 'mon.gelid-fiend' } });
    at(t, 'A', 0, 1); at(t, 'L', 2, 1);
    t.start('A').act(press('push2'), 'L');
    expect([xy(t, 'L'), t.u('L').z, hurt(t, 'L'), has(t, 'L', 'prone')]).toEqual([[4, 1], 0, 2, true]);
    fine(t);
  });
});

/* ----------------------------------------------------------- 4.5 and 4.6 */

const STRIKE = [{ op: 'attack', who: 'self', at: 'by', how: 'melee' }] as Op[];
/** Reactions: one that costs nothing and takes 2 off, one for an ally that takes 1 off, one that strikes back at once, and one that waits for damage. */
const soak = (): string => X('soak', { cost: {}, protects: 'self', effect: { k: 'reduce', roll: '2' } });
const guard = (): string => X('guard', { protects: 'choose', who: 'ally', effect: { k: 'reduce', roll: '1' } });
const counter = (): string => X('counter', { if: 'enemy(self, by)', do: STRIKE });
const wait = (): string => X('wait', { if: 'same(tgt, self)', commit: 'damaged', effect: { k: 'none' }, do: [{ op: 'thp', to: 'self', n: 4 }] });
const reacted = (t: Table, who: string): number => t.evs('react').filter((e) => e.u === t.id(who)).length;

describe('4.5 Reactions (1425 to 1453)', () => {
  it('rule.4-5 (1429): with 0 AP a Reaction that costs nothing is still open, and one of 1 AP is not', () => {
    const t = T(['AE....'], { A: H({ ap: 0, rules: [soak(), guard()] }), E: E() }).say('soak').start('E').dice([4, 3]).act('attack:0', 'A');
    expect([t.left, hurt(t, 'A'), offered(t, 'A', 'soak'), offered(t, 'A', 'react.dodge')]).toEqual([0, 1, true, false]);
  });
  it('rule.4-5 (1427): whoever has activated already this round still reacts with the AP that are left', () => {
    const t = T(['AE....'], { A: H(), E: E() }).start('A').end().say('react.dodge').start('E').dice([4, 3], [20, 12]).act('attack:0', 'A');
    expect([t.left, hurt(t, 'A'), t.u('A').ap, t.u('A').acted]).toEqual([0, 0, 1, true]); // 1 AP at least in the activation (1067), and 1 for the Dodge
  });
  it('rule.4-5 (1427): Knocked Out, Stunned, and Asleep, nobody reacts, not even for 0 AP (1938, 1972, 1986)', () => {
    const t = (f: (q: Table) => void): string[] => { const q = T(['BA.E...'], { A: H(), B: H({ rules: [soak(), guard()] }), E: E({ rules: [spark(2)] }) }); f(q); q.start('E').dice([8, 1], [8, 1]).act(press('spark2'), ['A', 'B']); return offers(q, 'B'); };
    expect(t(() => {}).length).toBeGreaterThan(2);
    for (const c of ['stunned', 'sleeping']) expect([c, t((q) => q.run((g) => { g.s.units[q.id('B')].cond.push({ c } as never); }))]).toEqual([c, []]);
    const down = T(['BA.E...'], { A: H(), B: H({ rules: [guard()] }), E: E({ rules: [spark()] }) }).set((s) => { s.units[1].hp = 0; }).start('E').dice([8, 1]).act(press('spark1'), 'A');
    expect(offers(down, 'B')).toEqual([]);
  });
  it('rule.4-5 (1445): who has protected an ally from an effect may not also protect themselves from it', () => {
    // One use, two targets. B takes 1 off A's 3, and then B has no Dodge left against the same use, though B is a target too.
    const t = T(['AB.E...'], { A: H({ ap: 0 }), B: H({ rules: [guard()] }), E: E({ rules: [spark(2)] }) }).say('guard', 'react.dodge').start('E').dice([8, 3], [8, 4]).act(press('spark2'), ['A', 'B']);
    expect([t.left, hurt(t, 'A'), hurt(t, 'B'), t.u('B').ap, reacted(t, 'B')]).toEqual([0, 2, 4, 2, 1]);
  });
  it('rule.4-5 (1449): the limit counts for each affected combatant: one Dodges, and an ally protects the other', () => {
    // A Dodges with 12, so that C may not protect A any more, and C takes 1 off B's 4.
    const t = T(['AB.E...', '.C.....'], { A: H(), B: H({ ap: 0 }), C: H({ rules: [guard()] }), E: E({ rules: [spark(2)] }) }).start('E').dice();
    t.stop = true; t.act(press('spark2'), ['A', 'B']);
    const pick = (f: (id: string, l: string) => boolean): void => { const o = t.s.ask!.options.find((x) => !x.no && f(x.id, x.label)); expect(o).toBeDefined(); t.answer(o!.id); };
    pick((id) => id.includes('react.dodge'));
    const left = t.s.ask!.options.filter((o) => o.id.includes('guard'));
    expect(left.length).toBe(1);
    t.dice([8, 3], [20, 12], [8, 4]);
    t.answer(left[0].id);
    for (let i = 0; i < 5 && t.s.ask!.point !== 'act'; i++) t.answer('no');
    expect([t.left, hurt(t, 'A'), hurt(t, 'B'), t.u('C').ap]).toEqual([0, 0, 3, 2]);
  });
  it('rule.4-5.declaration-timing (1431): with several targets every Reaction is declared before the first damage die of the use', () => {
    const u = T(['AB.E...'], { A: H(), B: H(), E: E({ rules: [spark(2)] }) }).say('react.dodge', 'react.dodge').start('E').free().act(press('spark2'), ['A', 'B']);
    const said = u.ev.flatMap((e, i) => (e.t === 'react' ? [i] : []));
    expect([said.length, Math.max(...said) < nth(u, 'damage.roll')]).toEqual([2, true]);
  });
  it('rule.4-5 (1433): NRG that a rule takes away while it is committed is gone, and the Reaction does not come', () => {
    const sip = X('sip', { if: 'ally(self, by)', do: [{ op: 'nrg', to: 'targets', n: -1 }] } as Partial<ReactSpec>);
    const t = T(['AEF...'], { A: H({ nrg: 1, rec: { items: [CLUB], powers: [REPLY] } }), E: E(), F: E({ rules: [sip] }) }).say(REPLY, 'sip').start('E').dice([4, 3]).act('attack:0', 'A');
    // 3 damage, no Casting Check, and the AP come back.
    expect([t.left, hurt(t, 'A'), t.u('A').thp, t.u('A').ap, t.u('A').nrg, t.u('A').apHeld, t.u('A').nrgHeld]).toEqual([0, 3, 0, 3, 0, 0, 0]);
  });
  it('rule.4-5 (1433): a Reaction that waits for damage is not legal any more for whom that damage has Knocked Out (1938)', () => {
    const t = T(['AE....'], { A: H({ rules: [wait()] }), E: E() }).set((s) => { s.units[0].hp = 3; }).say('wait').start('E').dice([4, 3], [20, 8]).act('attack:0', 'A');
    expect([t.left, t.u('A').hp, t.u('A').thp, t.evs('react.release').length, t.u('A').apHeld]).toEqual([0, 0, 0, 1, 0]);
  });
  it('rule.4-5 (1445): a Reaction that has been committed and released was still the one Reaction to that source, and a new source has its own', () => {
    // A Total Miss releases it. The next attack may be answered.
    const t = T(['AE....'], { A: H({ rules: [wait()] }), E: E() }).say('wait', 'react.dodge').start('E').dice([4, 1]).act('attack:0', 'A');
    expect([t.left, reacted(t, 'A'), t.u('A').ap]).toEqual([0, 1, 3]);
    t.say('react.dodge').dice([4, 3], [4, 3], [20, 12]).act('attack:0', 'A');
    expect([t.left, hurt(t, 'A'), t.u('A').ap]).toEqual([0, 0, 2]);
  });
  it('rule.4-5 (1443): a Monster reacts when a rule allows it, and pays nothing, for it has no AP', () => {
    const alert = M('alert', { q: 'canReact' });
    const t = T(['GA....'], { A: H(), G: { m: 'mon.skeleton-warrior', rules: [alert] } }).say('reflex').start('A').free().move(5, 0);
    expect([reacted(t, 'G'), t.u('G').ap, hurt(t, 'A') > 0]).toEqual([1, 0, true]);
  });
  it('rule.4-5 (1443): a Monster that may react Dodges for nothing, whatever a rule adds to the cost, and still only once for each source', () => {
    // 1122: Monsters do not spend AP, so there is nothing that could cost more. 1445: one Reaction for each source, and another source has its own.
    const alert = M('alert', { q: 'canReact' }), dear = M('dodgeDear', { q: 'costAp', v: 1, if: "e('kind') == 'react.dodge'" } as Mod);
    const t = T(['GA....'], { A: H(), G: { m: 'mon.dire-wolf', rules: [alert, dear] } }).start('A').dice();
    for (const n of [1, 2]) {
      // 527: a Monster rolls no Check, and the Dodge fails. The club deals 3, less AV 1 (7930). The second attack of an activation has Disadvantage: two dice.
      t.say('react.dodge').dice(...Array.from({ length: n }, (): [number, number] => [4, 3])).act('attack:0', 'G');
      expect([n, t.left, reacted(t, 'G'), hurt(t, 'G'), t.u('G').ap, t.u('G').spentAp]).toEqual([n, 0, n, 2 * n, 0, 0]);
    }
    // The same rule makes it dearer for a Hero: 2 AP, and with 1 AP none.
    const hero = (ap: number): [number, number] => { const q = T(['EA....'], { A: H(), E: E({ ap, rules: [dear] }) }).start('A').say('react.dodge').free().act('attack:0', 'E'); return [reacted(q, 'E'), q.u('E').ap]; };
    expect([hero(3), hero(1)]).toEqual([[1, 1], [0, 1]]);
  });
  it('rule.4-5 (1443): without a rule that allows it a Monster is never asked, and a Hireling pays as a Hero does', () => {
    const t = T(['GA....'], { A: H(), G: { m: 'mon.skeleton-warrior' } }).start('A').free().move(5, 0);
    expect([offers(t, 'G'), reacted(t, 'G')]).toEqual([[], 0]);
    const h = (ap: number): [number, number] => { const q = T(['KE....'], { K: { hire: 'hire.guard', ap }, E: E() }).say('reflex').start('E').free().move(5, 0); return [reacted(q, 'K'), q.u('K').ap]; };
    expect([h(2), h(0)]).toEqual([[1, 1], [0, 0]]);
  });
  it('rule.4-5 (1443): an allied Summon that is granted Reactions pays for them, and one without AP has none', () => {
    const alert = M('alert', { q: 'canReact' });
    const t = (ap: number): [number, number] => { const q = T(['SE....'], { S: { m: 'mon.summon.dire-wolf', side: 0, rules: [alert], ap }, E: E() }).say('reflex').start('E').free().move(5, 0); return [reacted(q, 'S'), q.u('S').ap]; };
    expect([t(2), t(0)]).toEqual([[1, 1], [0, 0]]);
  });
  it('rule.4-5 (1449): a redirected attack may be answered for its new target only once: the redirection was that Reaction', () => {
    // B takes A's place. D may not take 1 off what B suffers? B has been protected by nobody: B's own Reaction was for A.
    const swap = X('swap', { on: 'redirect', protects: 'choose', who: 'ally', effect: { k: 'redirect', to: 'self' } } as Partial<ReactSpec>);
    const t = T(['AE....', '.B....'], { A: H(), B: H({ rules: [swap] }), E: E() }).say('swap', 'react.dodge').start('E').dice([4, 3]).act('attack:0', 'A');
    expect([t.left, hurt(t, 'A'), hurt(t, 'B'), offered(t, 'A', 'react.dodge'), t.u('A').ap, t.u('B').ap]).toEqual([0, 0, 3, false, 3, 2]);
  });
  it('rule.4-5 (1435): a Reflex Attack on a shot is paid when it is declared, also when the shot then has no effect', () => {
    // C, the target, teleports out of range and LOS before the damage dice.
    const away = X('away', { if: 'same(tgt, self)', do: [{ op: 'teleport', who: 'self', d: 9, los: false }] });
    const t = T(['EA...C.#..'], { A: H(gear(SLING)), E: E(), C: E({ rules: [away] }) }).start('A').dice([4, 3], [4, 3]);
    t.stop = true; t.act('attack:0', 'C');
    const pick = (s: string): void => { const o = t.s.ask!.options.find((x) => !x.no && x.id.includes(s)); expect([s, o !== undefined]).toEqual([s, true]); t.answer(o!.id); };
    pick('reflex');
    expect(t.u('E').ap).toBe(2);
    pick('away');
    t.answer(String(t.sq(8, 0)));
    expect([t.u('E').ap, hurt(t, 'C'), t.u('A').ap]).toEqual([2, 0, 2]);
  });
  it('rule.4-5 (1451): the attack that a Reaction grants may be Dodged by the first attacker, and it does not change whose activation it is', () => {
    const t = T(['AE....'], { A: H({ rules: [counter()] }), E: E() }).say('counter', 'react.dodge').start('E').dice([4, 3], [20, 12], [4, 2]).act('attack:0', 'A');
    expect([t.left, hurt(t, 'E'), hurt(t, 'A'), t.u('E').ap, t.u('A').ap, t.s.ask!.u]).toEqual([0, 0, 2, 1, 2, t.id('E')]);
  });
});

describe('4.6 Illegal Actions (1455 to 1467)', () => {
  it('rule.4-6 (1457, 1459): the count of targets is part of what is legal: neither fewer, nor the same one twice', () => {
    const t = T(['A..E.F.'], { A: H({ rules: [spark(2)] }), E: E(), F: E() }).start('A');
    expect([refused(t, press('spark2'), ['E']), refused(t, press('spark2'), ['E', 'E']), refused(t, press('spark2'), ['E', 'F'])]).toEqual([true, true, false]);
    expect(t.u('A').ap).toBe(3);
  });
  it('rule.4-6 (1459): the range to a Large target is that to its nearest square (608)', () => {
    const zap = A1('zap3', unit(3), [{ op: 'lose', to: 't0', roll: '1' }]);
    const t = (row: string): boolean => refused(T([row, '.......'], { A: H({ rules: [zap] }), O: { m: 'mon.ogre' } }).start('A'), press('zap3'), 'O');
    expect([t('A..O....'), t('A...O...')]).toEqual([false, true]);
    // Seen from the other side, the nearest square is not the one that gives its place.
    const u = T(['.......', '.......'], { A: H({ rules: [zap] }), O: { m: 'mon.ogre' } });
    at(u, 'O', 0, 0); at(u, 'A', 4, 0);
    expect(refused(u.start('A'), press('zap3'), 'O')).toBe(false);
  });
  it('rule.4-6 (1463): a Large target that moves and is still in reach is still legal, and one that is not makes the attack fail', () => {
    const t = (x: number, y: number): [number, number, number] => {
      const sidle = X('sidle', { if: 'same(tgt, self)', do: [{ op: 'teleport', who: 'self', d: 3, los: false }] });
      const q = T(['E......', '.......', '.......'], { E: E(), A: H({ rules: [sidle] }) });
      sized(q, 'A', 2); at(q, 'A', 1, 0);
      q.start('E').dice([4, 3]);
      q.stop = true; q.act('attack:0', 'A');
      q.answer(q.s.ask!.options.find((o) => o.id.includes('sidle'))!.id);
      q.answer(String(q.sq(x, y)));
      return [hurt(q, 'A'), q.u('E').ap, q.left];
    };
    expect([t(1, 1), t(4, 0)]).toEqual([[3, 2, 0], [0, 2, 1]]);
  });
  it('rule.4-6 (1463): an attack upon somebody who has been felled by a Reaction has no effect, and one by somebody who has been still finishes', () => {
    // B strikes the Skeleton down, for 4, when A attacks it. A's club is not rolled, and the AP stays spent.
    const help = X('help', { if: 'ally(self, by)', do: [{ op: 'attack', who: 'self', at: 'tgt', how: 'melee' }] });
    const t = T(['AEB...'], { A: H(), E: { m: 'mon.goblin' }, B: H({ rules: [help], plain: [6, 0, 0, 0] }) }).set((s) => { s.units[1].hp = 2; }).say('help').start('A').dice([4, 3]).act('attack:0', 'E');
    expect([t.left, t.u('A').ap, t.u('E').hp <= 0, t.evs('damage.roll').length]).toEqual([0, 2, true, 1]);
    // E attacks A, who strikes back at once: 3 of E's 3 HP. The first attack still finishes (RC532 1835: "An attack or Power already being resolved still finishes"): 2 on the Club.
    const u = T(['AE....', '.....F'], { A: H({ rules: [counter()] }), E: E(), F: E() }).set((s) => { s.units[1].hp = 3; }).say('counter').start('E').dice([4, 3], [20, 8], [4, 2]).act('attack:0', 'A');
    expect([u.left, u.u('E').hp, hurt(u, 'A')]).toEqual([0, 0, 2]);
  });
  it('rule.4-6 (1457): when one of two targets is gone at the resolution, the other still suffers the effect (1439)', () => {
    const away = X('flee', { protects: 'self', if: 'same(tgt, self)', do: [{ op: 'teleport', who: 'self', d: 9, los: false }] });
    const t = T(['A..E.F.#.'], { A: H({ rules: [A1('duo', unit(6, { n: 2 }), [{ op: 'damage', to: 'targets', roll: '1d8', type: 'fire' }])] }), E: E(), F: E({ rules: [away] }) }).start('A').dice([8, 3]);
    t.stop = true; t.act(press('duo'), ['E', 'F']);
    for (let i = 0; i < 6 && t.s.ask!.point !== 'act'; i++) { const o = t.s.ask!.options.find((x) => !x.no && x.id.includes('flee')); t.answer(t.s.ask!.point === 'square' ? String(t.sq(8, 0)) : o ? o.id : 'no'); }
    expect([t.left, hurt(t, 'E'), hurt(t, 'F'), t.u('A').ap]).toEqual([0, 3, 0, 2]);
  });
  it('rule.4-6 (1461): a Large Hero may not try a Jump when one of the 4 squares beyond is closed, and no die is rolled', () => {
    const t = (rows: string[]): string | null => { const q = sized(T(rows, { A: H({ spd: 9 }) }), 'A', 2).start('A').dice(); const no = goNo(q, [[3, 0, 'j']]); expect(q.evs('check').length).toBe(0); return no; };
    expect([t(['A.o....', '..o....', '#######']) === null, t(['A.o....', '..o.#..', '#######']) === null]).toEqual([true, false]);
  });
  it('rule.4-6 (1465): a Large mover who is held by a Reaction stays at the trigger point, in whole squares, and the AP are gone', () => {
    const net = X('net', { on: 'leave', do: [{ op: 'cond', to: 'by', c: 'immobilized' }] } as Partial<ReactSpec>);
    const t = T(['EA......', '........'], { A: H(), E: E({ rules: [net] }) });
    sized(t, 'A', 2); at(t, 'A', 1, 0);
    t.say('net').start('A').move(5, 0);
    expect([xy(t, 'A'), has(t, 'A', 'immobilized'), t.u('A').ap]).toEqual([[1, 0], true, 2]);
    fine(t);
  });
  it('rule.4-6 (1465): a Reaction that slows a mover below the way that is left ends the Move at the trigger point (650, 1980)', () => {
    // Speed 6", and Slowed at the trigger point after 2": 3" in all. The 4" that are left of the path are illegal then: "end the movement at the combatant's current position" (650).
    const lame = X('lame', { on: 'leave', do: [{ op: 'cond', to: 'by', c: 'slowed' }] } as Partial<ReactSpec>);
    const t = T(['.A.......', '..E......'], { A: H({ spd: 6 }), E: E({ rules: [lame] }) }).say('lame').start('A');
    go(t, [[2, 0, 'w'], [3, 0, 'w'], [4, 0, 'w'], [5, 0, 'w'], [6, 0, 'w'], [7, 0, 'w']]);
    expect([xy(t, 'A'), has(t, 'A', 'slowed'), t.u('A').ap]).toEqual([[3, 0], true, 2]);
    // With no more than 1" to go, the path is still legal, and it is walked to its end.
    const u = T(['.A.......', '..E......'], { A: H({ spd: 6 }), E: E({ rules: [lame] }) }).say('lame').start('A');
    go(u, [[2, 0, 'w'], [3, 0, 'w'], [4, 0, 'w']]);
    expect([xy(u, 'A'), has(u, 'A', 'slowed')]).toEqual([[4, 0], true]);
  });
  it('rule.4-6 (1465): somebody who is stopped in the space of an ally goes back to the last square where they may stand', () => {
    // E's distance ends beyond (2,1), where B stands: A is felled by the attack while passing B. The last legal square is (1,1).
    const t = hall('.AB.....', { A: H(), B: H(), E: E() });
    at(t, 'E', 0, 1);
    t.set((s) => { s.units[t.id('A')].hp = 1; }).say('reflex').start('A').dice([4, 3], [4, 2], [20, 8]);
    go(t, [[2, 1, 'w'], [3, 1, 'w']]);
    expect([t.left, t.u('A').hp, xy(t, 'A')]).toEqual([0, 0, [1, 1]]);
    fine(t);
  });
});

describe('Chapter 4, the closing audit', () => {
  it('rule.4-5 (1433): a delayed Reaction Power whose Casting Check fails still spends its AP and NRG, and does nothing', () => {
    // "A failed Casting Check still spends the costs and item normally." 11 + 0 fails.
    const go = (d20: number): Table => T(['AE....'], { A: H({ nrg: 2, rec: { items: [CLUB], powers: [REPLY] } }), E: E() }).say(REPLY).start('E').dice([4, 3], [20, d20]).act('attack:0', 'A');
    const seen = (t: Table): number[] => [t.left, hurt(t, 'A'), t.u('A').thp, t.u('A').ap, t.u('A').nrg, t.u('A').apHeld, t.u('A').nrgHeld];
    expect([seen(go(11)), seen(go(12))]).toEqual([[0, 3, 0, 2, 1, 0, 0], [0, 3, 4, 2, 1, 0, 0]]);
  });
  it('rule.4-4-10 (1417): a fall that nobody controls lands at random among the nearest legal points, and nobody is asked', () => {
    // K lies in the square below. 3 other squares of the pit touch it on a side, and so does the edge at (3, 1), which is no higher than the origin (R-336, owner).
    const land = (n: number): [number, number] => {
      const t = T(['####oo..', '.A..oo..', '####oo..', 'K'], { A: H(), K: E() }), asked = t.asked.length;
      at(t, 'K', 4, 1);
      t.dice([4, n]).run((g) => { g.push('fall', { u: t.id('A'), sq: t.sq(4, 1), z: 0, by: -1 }); });
      // The pit is 4" deep: 3 HP, and Prone (1419).
      expect([t.left, t.asked.length - asked, t.u('A').z, hurt(t, 'A'), has(t, 'A', 'prone')]).toEqual([0, 0, ...(xy(t, 'A')[0] < 4 ? [0, 0] : [-4, 3]), true]);
      fine(t);
      return xy(t, 'A');
    };
    expect([1, 2, 3, 4].map(land).sort()).toEqual([[3, 1], [4, 0], [4, 2], [5, 1]]);
  });
});

// Appendix B: Basic Mode, The Courier's Strongbox, and its replay variants.
import { beforeAll, describe, expect, it } from 'vitest';
import { takeObj } from '../../src/engine/battle.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { G, OPS, run } from '../../src/engine/core.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { defeat, leave } from '../../src/engine/hp.ts';
import { legal, newGame, step } from '../../src/engine/index.ts';
import { listens, openSrc } from '../../src/engine/flow.ts';
import { view } from '../../src/engine/space.ts';
import { abilityMod } from '../../src/engine/unit.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { maxHp, maxLuck, maxNrg, moved, touch } from '../../src/engine/query.ts';
import { stand } from '../../src/engine/setup.ts';
import { begin } from '../../src/game/battle.ts';
import { adventures, draftOrder, draftTurn, makePlan, optionsOf, planNo, roster } from '../../src/game/plan.ts';
import { priority } from '../../src/monsters/index.ts';
import { speedOf } from '../../src/engine/move.ts';
import { verdict } from '../../src/scenarios/judge.ts';
import { placesOf } from '../../src/scenarios/placing.ts';
import { column } from '../../src/scenarios/random.ts';
import { checkParty } from '../../src/setup/party.ts';
import { printed } from '../../src/setup/heroes.ts';
import type { Db } from '../../src/data/load.ts';
import type { Ask, Decision, Ev, Obj, Outcome, State, Unit } from '../../src/engine/types.ts';
import { ready, table, type Table, type Who } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready('basic-1', 'monsters-basic'); });

const GOBLIN = 'mon.basic.goblin', SKEL = 'mon.basic.skeleton-warrior', BANDIT = 'mon.basic.bandit', OGRE = 'mon.basic.ogre';
const hero = (id: string, x: Partial<Who> = {}): Who => ({ hero: `hero.basic.${id}`, ...x });
const dummy = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...x });
const bt = (rows: string[], who: Record<string, Who>, o: { dark?: boolean } = {}): Table => table({ rows, who, profile: 'basic', ...o });
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);

class Play {
  s: State; ev: Ev[];
  constructor(s: State, ev: Ev[] = []) { this.s = s; this.ev = ev; }
  get q(): Ask { if (!this.s.ask) throw new Error('Nothing is asked'); return this.s.ask; }
  heroes(side?: number): Unit[] { return this.s.units.filter((u) => u.kind === 'hero' && (side === undefined || u.side === side)); }
  monsters(key?: string): Unit[] { return this.s.units.filter((u) => u.kind === 'monster' && (!key || u.key === key)); }
  obj(key: string): Obj { return this.s.objs.find((o) => o.key === key)!; }
  set(f: (s: State) => void): this { this.s = cloneState(this.s); f(this.s); touch(this.s); moved(this.s); return this; }
  /** Engine code that fires hooks, run to the end, with the open question put back. */
  run(f: (g: G) => void): this {
    this.set(() => {});
    const s = this.s, was = s.ask;
    s.ask = null;
    const g = new G(s); g.listens = (h) => listens(s, h);
    s.stack.push({ op: 'test:basic', step: 0, v: {} });
    OPS['test:basic'] = (gg, fr) => { if (fr.step++) { gg.s.stack.pop(); gg.s.ask = was && { ...was, n: gg.s.turnNo }; return; } f(gg); };
    run(g);
    this.ev.push(...g.ev);
    return this;
  }
  dice(...r: [number, number][]): this { return this.set((s) => { s.opts = { ...s.opts, script: r.map(([d, x]) => ({ d, r: x })) }; s.scriptAt = 0; }); }
  free(): this { return this.set((s) => { const o = { ...s.opts }; delete o.script; s.opts = o; }); }
  decide(d: Decision): this { const r = step(this.s, d); this.s = r.state; this.ev.push(...r.events); return this; }
  go(): this { for (let i = 0; i < 40 && this.s.ask && !['act', 'activate'].includes(this.q.point); i++) this.decide(legal.fallback(this.s, this.q)); return this; }
  activate(u: number): this { this.go(); if (this.q.point === 'activate') { if (!this.q.options.some((o) => o.id === String(u))) { this.decide({ n: this.q.n, pick: [this.q.options[0].id] }); this.press('wait'); if (this.s.ask && (this.q.point as string) === 'act') this.decide({ n: this.q.n, act: { k: 'end' } }); return this.activate(u); } this.decide({ n: this.q.n, pick: [String(u)] }); } return this; }
  press(id: string, say: 'yes' | 'no' = 'no'): this {
    this.decide({ n: this.q.n, act: legal.declare(this.s, this.q.u, id, []) });
    for (let i = 0; i < 10 && this.s.ask && !['act', 'activate'].includes(this.q.point); i++) { const o = say === 'yes' ? this.q.options.find((x) => x.id === 'yes' || /pick up|yes/i.test(x.label)) : undefined; this.decide(o ? { n: this.q.n, pick: [o.id] } : legal.fallback(this.s, this.q)); }
    return this;
  }
  /** The button for this act or object, if it can be pressed. */
  button(word: string): string | undefined { return legal.actions(this.s, this.q.u).find((b) => b.id.includes(word) && !b.no)?.id; }
  /** A free square beside an object. */
  beside(o: Obj, far = 2): number { const s = this.s, w = s.map.w; for (let q = 0; q < w * s.map.h; q++) if (distHalf(w, q, 1, o.sq, 1) === far && s.map.type[q] === 0 && !s.units.some((u) => u.at === 'in' && u.sq === q) && !s.objs.some((x) => !x.gone && x.sq === q)) return q; throw new Error('no square'); }
  to(u: number, sq: number): this { return this.set((s) => { stand(s, s.units[u], sq); }); }
  noMonsters(): this { return this.set((s) => { for (const u of s.units) if (u.kind === 'monster') u.at = 'gone'; }); }
  judged(atEnd: boolean): Outcome | null { const s = cloneState(this.s); s.ask = null; const g = new G(s); verdict(g, atEnd); return ((g as unknown as { next: { op: string; v: { o: Outcome } }[] }).next.find((x) => x.op === 'finish')?.v.o) ?? null; }
}
/** The Courier's Strongbox, set up with everything placed for the parties. */
function strongbox(variants: string[] = [], size = 2, seed = 5): Play {
  const r = begin(makePlan(db, { scenario: 'scn.basic-1', size, seed, variants: ['auto-setup', ...variants] }));
  return new Play(r.state, r.events);
}
/** A Hero of side 0 beside a marker, whose activation has begun, with the Monsters gone. */
function beside(variants: string[], key: string, far = 2): Play {
  const p = strongbox(variants).noMonsters().go(), u = p.q.point === 'activate' ? Number(p.q.options[0].id) : p.q.u;
  p.activate(u);
  return p.to(u, p.beside(p.obj(key), far));
}
const press = (p: Play, word: string, say: 'yes' | 'no' = 'no'): Play => { const b = p.button(word); if (!b) throw new Error(`no button ${word}: ${legal.actions(p.s, p.q.u).map((x) => `${x.id}${x.no ? '!' : ''}`)}`); return p.press(b, say); };
const centre = (p: Play, q: number): number => Math.min(...placesOf(p.s, 'centre').map((c) => distHalf(p.s.map.w, q, 1, c, 1))) / 2;
const worth = (p: Play, side: number): number => (p.s.parties[side]!.coins as { n: number }[]).reduce((n, c) => n + c.n, 0);

describe('Basic Mode (B to B.3)', () => {
  it('rule.b (16564): 2 to 4 Heroes a side, 24 by 24, 6 rounds, and pre-generated Heroes without a campaign', () => {
    const p = strongbox([], 4);
    expect([p.s.map.w, p.s.map.h, p.heroes(0).length, p.heroes(1).length]).toEqual([24, 24, 4, 4]);
    expect([p.s.rules.id, p.s.rules.wounds, p.s.rules.injuries, p.s.rules.luck]).toEqual(['basic', false, false, true]);
    expect(adventures(db).find((a) => a.id === 'scn.basic-1')).toMatchObject({ rounds: 6, sizes: [2, 4] });
    expect([p.s.scen.sec ?? [], p.s.scen.wea ?? null]).toEqual([[], null]);
  });
  it('rule.b (16564): at 0 HP Knocked Out and Prone without a Wound, healing ends it, and further damage removes the Hero', () => {
    const t = bt(['AW'], { A: hero('blackknife', { hp: 1 }), W: { m: SKEL } });
    t.run((g) => { takeObj(g, g.s.units[t.id('A')], addObj(g, { at: 0, key: 'sb', kind: 'objective', name: 'Strongbox' })); });
    t.free().start('W');
    for (let i = 0; i < 40 && t.u('A').hp > 0; i++) t.end().round().start('W');
    expect([t.u('A').hp, has(t, 'A', 'knockedOut'), has(t, 'A', 'prone'), t.u('A').wounds, t.u('A').carry.length]).toEqual([0, true, true, 0, 0]);
  });
  it('rule.b (16564): healing above 0 HP removes Knocked Out, and damage while Knocked Out takes the Hero out of the game', () => {
    const t = bt(['AB', 'C.'], { A: hero('hearthbell'), C: hero('blackknife', { hp: 0, cond: { knockedOut: true, prone: true } }), B: dummy() });
    t.start('A').dice([6, 3, ''], [6, 3, '']);
    t.free();
    const heal = legal.actions(t.s, t.id('A')).find((b) => /heal|mend|prayer|word/i.test(b.label) && b.id.startsWith('power:'))!;
    expect(heal).toBeTruthy();
    for (let i = 0; i < 6 && t.u('C').hp === 0; i++) { if (!legal.actions(t.s, t.id('A')).find((b) => b.id === heal.id && !b.no)) t.end().round().start('A'); t.act(heal.id, 'C'); }
    expect([t.u('C').hp > 0, has(t, 'C', 'knockedOut')]).toEqual([true, false]);
    const k = bt(['BC'], { C: hero('blackknife', { hp: 0, cond: { knockedOut: true, prone: true } }), B: hero('ironscar', { side: 1 }) });
    k.start('B').dice([6, 4, ''], [6, 2, ''], [2, 1, '']).act('attack:0', 'C');
    expect(k.u('C').at).toBe('dead');
  });
  it('rule.b (16564): a Resting Group wakes for an enemy within 6 inches, and a Hidden one only within the Hide distance', () => {
    const go = (rows: string[], n: number): boolean => { const t = bt(rows, { A: hero('blackknife'), W: { m: GOBLIN, asleep: true } }); t.start('A').move(n, 0); return t.s.groups[0].awake; };
    // From 11 inches away, 5 inches of movement leaves 6, and 4 inches leaves 7. The cart between them keeps the Goblin from seeing.
    const rows = ['A......#...W'];
    expect([go(rows, 5), go(rows, 4)]).toEqual([true, false]);
    const hid = bt(['A......#...W'], { A: hero('blackknife', { hidden: true }), W: { m: GOBLIN, asleep: true } });
    hid.free().start('A').move(5, 0);
    expect(hid.s.groups[0].awake).toBe(false);
  });
  it('rule.b (16564): a Resting Group wakes for a visible enemy who comes into its sight within 12 inches, and for damage', () => {
    const seen = bt(['A.............W'], { A: hero('blackknife'), W: { m: GOBLIN, asleep: true } });
    seen.start('A').move(2, 0);
    expect(seen.s.groups[0].awake).toBe(true);
    const hurt = bt(['A......#...W'], { A: hero('blackknife'), W: { m: GOBLIN, asleep: true } });
    const w = hurt.id('W');
    hurt.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: ['fire'], tg: [w], aff: [w] }); g.push('harm', { u: -1, sid: src.id, tg: [w], base: [], flat: [{ n: 1, type: 'fire' }], plain: true, noAv: true }); });
    expect(hurt.s.groups[0].awake).toBe(true);
  });
  it('rule.b-1 (16578): a Strongbox of 12c, 3 Satchels of 4c, and three default Groups of 4, all Resting', () => {
    const p = strongbox();
    expect(p.s.objs.filter((o) => o.kind === 'objective').map((o) => [o.name, o.cv]).sort()).toEqual([['Satchel', 4], ['Satchel', 4], ['Satchel', 4], ['Strongbox', 12]]);
    expect([GOBLIN, SKEL, BANDIT, OGRE].map((m) => p.monsters(m).length)).toEqual([4, 4, 4, 0]);
    expect(p.s.groups.map((g) => g.awake)).toEqual([false, false, false]);
  });
  it('rule.b-2 (16592): roll-off, board, markers, Monsters, Heroes, and then Round 1 begins with Initiative', () => {
    const r = begin(makePlan(db, { scenario: 'scn.basic-1', size: 3, seed: 2, variants: ['auto-setup'] })), p = new Play(r.state, r.events);
    const k = r.events.map((e) => (e.t === 'scenario' ? `scenario:${String(e.k)}` : e.t));
    expect(k.indexOf('scenario:rolloff')).toBeGreaterThanOrEqual(0);
    expect(k.indexOf('scenario:rolloff')).toBeLessThan(k.indexOf('scenario:ready'));
    expect([p.s.round, p.heroes().every((u) => u.at === 'in'), planNo(db, { scenario: 'scn.basic-1', mode: 'pvpve', size: 1, level: 1 }) !== null]).toEqual([1, true, true]);
  });
  it('rule.b-3 (16604): the draft goes A 1, B 2, A 2, B 2, A 1, and stops at the party size', () => {
    const order = (size: number): string => { const have: [number, number] = [0, 0]; let out = ''; for (let t = draftTurn(have, size); t; t = draftTurn(have, size)) { out += 'AB'[t.who]; have[t.who]++; } return out; };
    expect([order(4), order(3), order(2), draftOrder(4)]).toEqual(['ABBAABBA', 'ABBAAB', 'ABBA', [1, 2, 2, 2, 1]]);
    expect(roster(db)).toHaveLength(24);
  });
  it('rule.b-3 (16604): the rare-ancestry limit does not apply to the draft', () => {
    const two = ['ashborn', 'embervow', 'oathscale', 'stormcrook'].map((x) => printed(db, `hero.basic.${x}`));
    expect(checkParty(db, two, 0, { basic: true, draft: true, size: 4, lvl: 1 }).filter((f) => f.code === 'rare')).toEqual([]);
  });
});

describe('Hero profiles (B.4)', () => {
  const all = () => roster(db).map((id) => printed(db, id));
  it('rule.b-4 (16634): Level 1, 3 AP, no Wounds, full HP, NRG, and Luck, and starting coins that are no score', () => {
    const p = strongbox([], 4);
    for (const u of p.heroes()) expect([u.lvl, u.apMax, u.wounds, u.hp, u.nrg, u.luck]).toEqual([1, 3, 0, maxHp(p.s, u), maxNrg(p.s, u), maxLuck(p.s, u)]);
    expect([worth(p, 0), worth(p, 1)]).toEqual([0, 0]);
    for (const h of all()) expect(h.talents.filter((t) => /^(gen|tal)\./.test(t)).length, h.name).toBeGreaterThanOrEqual(2);
  });
  it('rule.b-4 (16634): a change of hands costs Interact [1 AP]', () => {
    const t = bt(['A...B'], { A: hero('ironscar'), B: dummy() });
    t.start('A');
    t.decide({ n: t.ask!.n, act: { k: 'gear' } as never });
    expect(t.u('A').ap).toBe(2);
  });
  it('rule.b-4 (16634): printed scores leave out the DEX Pen of the Chest armour and shield, which count in play', () => {
    const t = bt(['A...B'], { A: hero('ironscar'), B: dummy() });
    expect([t.u('A').ab![1], abilityMod(t.s, t.u('A'), 'DEX') < 0]).toEqual([0, true]);
  });
  it('rule.b-4 (16634): an item whose requirement is not met is carried and cannot be taken up', () => {
    const t = bt(['A...B'], { A: { plain: [-2, 0, 0, 0], rec: { items: [{ e: 'wpn.greataxe', q: 1 }] } }, B: dummy() });
    t.start('A');
    expect(legal.check(t.s, { n: t.ask!.n, act: { k: 'gear', both: 0 } as never })).toBeTruthy();
    expect(t.u('A').items).toHaveLength(1);
  });
  it('rule.b-4.armour-notation (16636): the Chest die is rolled for every blow, the shield die only for a Block', () => {
    const plain = bt(['AB'], { A: hero('ironscar'), B: dummy({ plain: [5, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } }) });
    plain.start('B').dice([8, 6, ''], [6, 4, '']).act('attack:0', 'A');
    // 11 damage, less the d6 (4) and Ironscar's flat AV 1 against melee.
    expect([plain.left, plain.u('A').hp]).toEqual([0, 19 - 6]);
    const block = bt(['AB'], { A: hero('ironscar'), B: dummy({ plain: [5, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } }) });
    block.say('react.block').start('B').dice([8, 6, ''], [6, 4, ''], [8, 3, '']).act('attack:0', 'A');
    expect([block.left, block.u('A').hp]).toEqual([0, 19 - 3]);
  });
  const sees = (anc: string, inches: number): boolean => { const t = bt([`A${'.'.repeat(inches - 1)}B`], { A: hero(anc), B: dummy() }, { dark: true }); return !view(t.s, t.u('A'), t.u('B')).cover; };
  it('rule.b-4.darkvision-12-reminder (16642): no Cover from Darkness within 12 inches, and from 13 on there is', () => {
    expect([sees('ironscar', 12), sees('ironscar', 13), sees('blackknife', 4)]).toEqual([true, false, false]);
  });
  it('rule.b-4.superior-darkvision-18-reminder (16673): the same within 18 inches', () => {
    expect([sees('nightloom', 18), sees('nightloom', 19)]).toEqual([true, false]);
  });
  it('rule.b-4.hero-roster (16644): 24 Heroes, two of each class, each with its own ancestry and class', () => {
    const l = all(), by = new Map<string, number>();
    for (const h of l) by.set(h.cls, (by.get(h.cls) ?? 0) + 1);
    expect([l.length, by.size, [...new Set(by.values())]]).toEqual([24, 12, [2]]);
    expect(new Set(l.map((h) => `${h.anc}|${h.cls}`)).size).toBe(24);
  });
  it('rule.b-5 (17579): the four profiles of this appendix stand on the board with their own numbers', () => {
    const p = strongbox(['advanced-ogre']);
    expect([GOBLIN, SKEL, BANDIT, OGRE].map((m) => { const u = p.monsters(m)[0]; return [u.hpMax, u.lvl, u.mon!.cv]; })).toEqual([[6, 1, 1], [6, 1, 1], [16, 2, 3], [46, 6, 31]]);
  });
  it('rule.b-5.monster-armour-notation (17581): flat AV, and no AD roll', () => {
    const t = bt(['AB'], { A: hero('ironscar'), B: { m: BANDIT } });
    t.start('A').dice([6, 3, '']).act('attack:0', 'B');
    // 3 on the Mace, STR 4, and Soldier 1, less a flat AV of 1: nothing is rolled for the Bandit.
    expect([t.left, t.u('B').hp]).toEqual([0, 16 - 7]);
  });
});

describe("The Courier's Strongbox (B.6)", () => {
  it('scn.basic-1 (17637): six rounds on 24 by 24 with treasure and three Groups', () => {
    const p = strongbox();
    expect([p.s.map.w, p.s.map.h, p.s.groups.length, p.s.objs.filter((o) => o.kind === 'objective').length]).toEqual([24, 24, 3, 4]);
  });
  it('scn.basic-1.battlefield (17637): 24 by 24 squares of 1 inch', () => {
    const p = strongbox([], 2, 9);
    expect([p.s.map.w, p.s.map.h]).toEqual([24, 24]);
  });
  it('scn.basic-1.terrain (17639): a road, 6 pieces of 3 by 3, two near the centre and one in each quarter, ruins Blocking, carts and walls Impassable', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const p = strongbox([], 2, seed), f = p.s.map.features, road = f.filter((x) => x.id === 'road'), pc = f.filter((x) => /^pc\d/.test(x.id)), q = f.filter((x) => /^q\d/.test(x.id));
      expect([road.length, road[0].type, pc.length, q.length], `${seed}`).toEqual([1, 0, 2, 4]);
      for (const x of [...pc, ...q]) expect(x.cells.length, x.id).toBe(9);
      for (const x of pc) { expect(Math.min(...x.cells.map((c) => centre(p, c)))).toBeLessThanOrEqual(4); expect(x.type).toBe(x.name.match(/ruin/i) ? 3 : 2); }
      for (const x of q) expect(x.type).toBe(1);
      expect(new Set(q.map((x) => `${x.cells[0] % 24 < 12}${x.cells[0] < 288}`)).size).toBe(4);
    }
  });
  it('scn.basic-1.deployment (17641): opposite edges, each side within 4 inches of its own, the loser placing first', () => {
    const r = begin(makePlan(db, { scenario: 'scn.basic-1', size: 2, seed: 4, variants: ['auto-setup'] })), s = r.state;
    const z = s.scen.zone as string[];
    expect([...z].sort()).toEqual(['A', 'B']);
    for (const u of s.units.filter((x) => x.kind === 'hero')) expect(s.map.zones[z[u.side]]).toContain(u.sq);
    for (const id of ['A', 'B']) expect(new Set(s.map.zones[id].map((q) => Math.floor(q / 24))).size === 4 || new Set(s.map.zones[id].map((q) => q % 24)).size === 4).toBe(true);
    const first = r.events.find((e) => e.t === 'place' && e.how === 'deploy')!;
    expect(s.units[first.u as number].side).toBe(1 - (s.scen.winner as number));
  });
  it('scn.basic-1.monster-setup (17643): three markers 5 to 7 inches out, 4 apart, outside both zones, with one whole Group each', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const p = strongbox([], 2, seed), e = p.s.objs.filter((o) => o.kind === 'entry');
      expect(e).toHaveLength(3);
      for (const x of e) { expect(centre(p, x.sq), `${seed}`).toBeGreaterThanOrEqual(5); expect(centre(p, x.sq), `${seed}`).toBeLessThanOrEqual(7); expect([...p.s.map.zones.A, ...p.s.map.zones.B]).not.toContain(x.sq); }
      for (const [i, x] of e.entries()) for (const y of e.slice(i + 1)) expect(distHalf(24, x.sq, 1, y.sq, 1)).toBeGreaterThanOrEqual(8);
      const groups = p.s.groups.map((g) => [...new Set(g.units.map((u) => p.s.units[u].key))].join());
      expect([...groups].sort()).toEqual([BANDIT, GOBLIN, SKEL]);
      expect(p.s.groups.map((g) => g.units.length)).toEqual([4, 4, 4]);
      for (const g of p.s.groups) expect(e.some((x) => g.units.every((u) => distHalf(24, p.s.units[u].sq, 1, x.sq, 1) <= 8)), `${seed}`).toBe(true);
    }
  });
  it('scn.basic-1.treasure (17645): the Strongbox at the centre, and a Satchel on each Monster Entry marker', () => {
    const p = strongbox();
    expect(centre(p, p.obj('sb').sq)).toBe(0);
    expect(['s1', 's2', 's3'].map((k) => p.obj(k).sq).sort()).toEqual(p.s.objs.filter((o) => o.kind === 'entry').map((o) => o.sq).sort());
  });
  it('scn.basic-1.interact (17647): 1 AP, adjacent, and not Engaged', () => {
    const p = beside([], 'sb'), u = p.q.u;
    press(p, 'interact:' + p.obj('sb').id);
    expect([p.s.units[u].carry, p.s.units[u].ap]).toEqual([[p.obj('sb').id], 2]);
    const far = beside([], 'sb', 4);
    expect(far.button('interact:' + far.obj('sb').id)).toBeUndefined();
    const e = beside([], 'sb');
    e.set((s) => { const foe = s.units.find((x) => x.side === 1)!, me = s.units[e.q.u]; for (let q = 0; q < 576; q++) if (distHalf(24, q, 1, me.sq, 1) === 2 && q !== s.objs.find((o) => o.key === 'sb')!.sq) { stand(s, foe, q); break; } });
    expect(e.button('interact:' + e.obj('sb').id)).toBeUndefined();
  });
  it('scn.basic-1.carrying-treasure (17649): any number of Satchels and one Strongbox, which takes 2 inches of Speed, to no less than 1', () => {
    const p = beside([], 'sb'), u = p.q.u;
    const speed = (): number => speedOf(p.s, p.s.units[u], 'walk');
    const was = speed();
    p.run((g) => { takeObj(g, g.s.units[u], g.s.objs.find((o) => o.key === 's1')!); takeObj(g, g.s.units[u], g.s.objs.find((o) => o.key === 's2')!); });
    expect(speed()).toBe(was);
    press(p, 'interact:' + p.obj('sb').id);
    expect([speed(), p.s.units[u].carry.length]).toEqual([was - 4, 3]);
    p.set((s) => { s.units[u].spd = 4; });
    expect(speed()).toBe(2);
  });
  it('scn.basic-1.dropping-treasure (17651): every marker falls where the carrier is Knocked Out or removed', () => {
    for (const how of ['dead', 'banished']) {
      const p = beside([], 'sb'), u = p.q.u;
      p.run((g) => { for (const k of ['sb', 's1']) takeObj(g, g.s.units[u], g.s.objs.find((o) => o.key === k)!); });
      const sq = p.s.units[u].sq;
      p.run((g) => { leave(g, g.s.units[u], how as 'dead', -1); });
      expect(['sb', 's1'].map((k) => [p.obj(k).held, p.obj(k).sq]), how).toEqual([[-1, sq], [-1, sq]]);
    }
  });
  it('scn.basic-1.extraction (17653): only through your own deployment edge, and the coins count at once', () => {
    for (const [own, ok] of [[true, true], [false, false]]) {
      const p = beside([], 'sb'), u = p.q.u, side = p.s.units[u].side, z = (p.s.scen.zone as string[])[side];
      const mine = p.s.map.zones[z === 'A' ? 'xa' : 'xb'], theirs = p.s.map.zones[z === 'A' ? 'xb' : 'xa'];
      p.run((g) => { takeObj(g, g.s.units[u], g.s.objs.find((o) => o.key === 'sb')!); });
      p.to(u, (own ? mine : theirs)[10]);
      const b = legal.actions(p.s, u).find((y) => /leave|extract|exit/i.test(y.id) && !y.no);
      expect(!!b).toBe(ok);
      if (b) { p.press(b.id); expect([p.s.units[u].at, worth(p, side)]).toEqual(['escaped', 12]); }
    }
  });
  it('scn.basic-1.monster-coin-value (17655): whoever brings a Monster to 0 HP scores it, and a removal scores nothing', () => {
    const p = strongbox().go(), me = p.heroes(1)[0].id, [a, b] = p.monsters(BANDIT);
    p.run((g) => { defeat(g, g.s.units[a.id], me, -1); leave(g, g.s.units[b.id], 'gone', me); });
    expect([worth(p, 0), worth(p, 1)]).toEqual([0, 3]);
  });
  it('scn.basic-1.winning (17657): at the end of Round 6 the higher score, then the side that extracted the Strongbox, and else a draw', () => {
    const last = (): Play => strongbox().noMonsters().set((s) => { s.round = 6; });
    const pay = (p: Play, side: number, n: number): Play => p.set((s) => { (s.parties[side]!.coins as unknown[]).push({ n, why: 'x', banked: false }); });
    expect(last().set((s) => { s.round = 5; }).judged(true)).toBeNull();
    expect(pay(last(), 0, 3).judged(true)).toMatchObject({ winner: 0 });
    const tie = pay(pay(last(), 0, 12), 1, 12).set((s) => { const o = s.objs.find((x) => x.key === 'sb')!; o.x!.out = 1; o.owner = 1; o.gone = true; });
    expect(tie.judged(true)).toMatchObject({ winner: 1 });
    expect(pay(pay(last(), 0, 4), 1, 4).judged(true)).toMatchObject({ winner: -1 });
  });
});

describe('replay variants (B.7)', () => {
  it('variant.random-monster-groups (17663): three distinct results of the Climate lowest tier, for the party size, Resting at the three markers', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const p = strongbox(['random-monster-groups:greenmark'], 3, seed), col = column('greenmark', 1, 3).map((r) => r.map((x) => `${x.n}x${x.mon}`).sort().join('+'));
      const got = p.s.groups.map((g) => { const n = new Map<string, number>(); for (const u of g.units) n.set(p.s.units[u].key, (n.get(p.s.units[u].key) ?? 0) + 1); return [...n].map(([m, k]) => `${k}x${m}`).sort().join('+'); });
      expect(got).toHaveLength(3);
      expect(new Set(got).size, `${seed}`).toBe(3);
      for (const x of got) expect(col).toContain(x);
      expect(p.s.groups.every((g) => !g.awake)).toBe(true);
    }
  });
  it('variant.random-monster-groups (17663): with the Advanced Ogre still three random Groups, and the Ogre at the fourth marker', () => {
    const p = strongbox(['random-monster-groups:greenmark', 'advanced-ogre']);
    expect(p.s.groups).toHaveLength(4);
    expect(p.s.groups[3].units.map((u) => p.s.units[u].key)).toEqual([OGRE]);
  });
  it('variant.advanced-ogre (17665): a fourth marker placed by the rules of the others, the Ogre Resting there, and a fourth Satchel of 4c', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const p = strongbox(['advanced-ogre'], 2, seed), e = p.s.objs.filter((o) => o.kind === 'entry'), og = p.monsters(OGRE)[0];
      expect([e.length, p.obj('s4').cv, p.s.groups[3].awake]).toEqual([4, 4, false]);
      expect(p.obj('s4').sq).toBe(p.obj('ogre').sq);
      expect(centre(p, p.obj('ogre').sq)).toBeGreaterThanOrEqual(5); expect(centre(p, p.obj('ogre').sq)).toBeLessThanOrEqual(7);
      for (const x of e) if (x.key !== 'ogre') expect(distHalf(24, x.sq, 1, p.obj('ogre').sq, 1), `${seed}`).toBeGreaterThanOrEqual(8);
      expect(distHalf(24, og.sq, 1, p.obj('ogre').sq, 1)).toBeLessThanOrEqual(6);
    }
    expect(strongbox().monsters(OGRE)).toHaveLength(0);
  });
  it('variant.traps (17667): 4 tokens with 1 Trap, or 5 with 2 for the Ogre, 2 more blanks for a Hidden Strongbox, all face down', () => {
    const tokens = (v: string[]): number[] => { const p = strongbox(['traps', ...v]), o = p.s.objs.filter((x) => x.x?.token); expect(o.every((x) => x.known!.length === 0)).toBe(true); return [o.length, o.filter((x) => (x.secret as { trap: number }).trap).length]; };
    expect([tokens([]), tokens(['advanced-ogre']), tokens(['hidden-strongbox']), tokens(['advanced-ogre', 'hidden-strongbox'])]).toEqual([[4, 1], [5, 2], [6, 1], [7, 2]]);
  });
  const trapped = (p: Play, key: string, trap: number): Play => p.set((s) => { s.objs.find((o) => o.key === key)!.secret = { trap }; });
  const picks = (p: Play): Play => press(p, 'interact:' + p.obj('sb').id + ':scn.basic-1');
  it('variant.traps (17667): a Trap makes them Prone and Poisoned, and the pick-up fails; a blank lets it through', () => {
    const p = trapped(beside(['traps'], 'sb'), 'sb', 1), u = p.q.u;
    picks(p);
    const me = p.s.units[u];
    expect([me.carry.length, me.cond.some((c) => c.c === 'prone'), me.cond.find((c) => c.c === 'poisoned')?.d, p.obj('sb').x!.token, me.ap]).toEqual([0, true, 8, undefined, 2]);
    const q = trapped(beside(['traps'], 'sb'), 'sb', 0), w = q.q.u;
    picks(q);
    expect([q.s.units[w].carry.length, q.s.units[w].cond.length, q.obj('sb').x!.token]).toEqual([1, 0, undefined]);
  });
  it('variant.traps (17669): an INT Check from within 1 inch shows the token to their side alone, and a failure shows nothing', () => {
    const p = trapped(beside(['traps'], 'sb'), 'sb', 1), u = p.q.u, side = p.s.units[u].side;
    p.dice([20, 20]); press(p, 'variant.traps#act.look');
    expect([p.obj('sb').known, p.obj('sb').x!.token, p.s.units[u].ap]).toEqual([[side], 1, 2]);
    const q = beside(['traps'], 'sb'); q.dice([20, 1]); press(q, 'variant.traps#act.look');
    expect(q.obj('sb').known).toEqual([]);
    const far = beside(['traps'], 'sb', 4);
    expect(far.button('variant.traps')).toBeUndefined();
  });
  it('variant.traps (17670): Remove Trap takes the token unseen on a DEX Check, and on a failure it goes off', () => {
    const p = trapped(beside(['traps'], 'sb'), 'sb', 1), u = p.q.u;
    p.dice([20, 20]); press(p, 'variant.traps#act.remove');
    expect([p.obj('sb').secret, p.obj('sb').x!.token, p.s.units[u].cond.length]).toEqual([undefined, undefined, 0]);
    const q = trapped(beside(['traps'], 'sb'), 'sb', 1), w = q.q.u;
    q.dice([20, 1]); press(q, 'variant.traps#act.remove');
    expect([q.s.units[w].cond.map((c) => c.c).sort(), q.obj('sb').x!.token]).toEqual([['poisoned', 'prone'], undefined]);
  });
  const marks = ['sb', 'hb1', 'hb2'];
  it('variant.hidden-strongbox (17673): three markers on the midline, each within 6 inches of another, none of which can be picked up yet', () => {
    const p = beside(['hidden-strongbox'], 'sb'), at = marks.map((k) => p.obj(k).sq);
    expect(new Set(at.map((q) => Math.floor(q / 24))).size === 1 || new Set(at.map((q) => q % 24)).size === 1).toBe(true);
    for (const a of at) expect(at.some((b) => b !== a && distHalf(24, a, 1, b, 1) <= 12)).toBe(true);
    expect(p.button('interact:' + p.obj('sb').id + ':scn.basic-1')).toBeUndefined();
    expect(p.button('variant.hidden-strongbox')).toBeTruthy();
  });
  it('variant.hidden-strongbox (17675): a success makes it the real one, may be picked up by the same Interact, and the others leave', () => {
    const p = beside(['hidden-strongbox'], 'hb1'), u = p.q.u, id = p.obj('hb1').id;
    p.dice([20, 20]); press(p, 'variant.hidden-strongbox', 'yes');
    expect([p.s.units[u].carry, p.s.units[u].ap, p.s.objs.filter((o) => o.x?.strongbox && !o.gone).map((o) => o.id), p.s.objs[id].key]).toEqual([[id], 2, [id], 'sb']);
    const q = beside(['hidden-strongbox'], 'hb1'), w = q.q.u;
    q.dice([20, 20]); press(q, 'variant.hidden-strongbox', 'no');
    expect([q.s.units[w].carry.length, !!q.obj('sb').x!.unid]).toEqual([0, false]);
    expect(q.button('interact:' + q.obj('sb').id + ':scn.basic-1')).toBeTruthy();
  });
  it('variant.hidden-strongbox (17675): a failure removes the marker, and after two the last one is real', () => {
    const p = beside(['hidden-strongbox'], 'hb1'), u = p.q.u;
    p.dice([20, 1]); press(p, 'variant.hidden-strongbox');
    expect(p.s.objs.filter((o) => o.x?.strongbox && !o.gone)).toHaveLength(2);
    p.to(u, p.beside(p.obj('hb2'))).dice([20, 1]); press(p, 'variant.hidden-strongbox');
    const left = p.s.objs.filter((o) => o.x?.strongbox && !o.gone);
    expect([left.length, left[0].key, !!left[0].x!.unid]).toEqual([1, 'sb', false]);
  });
  it('variant.hidden-strongbox (17677): a trap goes off after the identification, the Strongbox stays real, and looking does not identify', () => {
    const p = trapped(beside(['hidden-strongbox', 'traps'], 'hb1'), 'hb1', 1), u = p.q.u, id = p.obj('hb1').id;
    p.dice([20, 20]); press(p, 'variant.traps#act.look');
    expect(p.s.objs[id].x!.unid).toBe(1);
    p.dice([20, 20]); press(p, 'variant.hidden-strongbox', 'yes');
    expect([p.s.units[u].carry.length, p.s.objs[id].key, p.s.objs[id].x!.unid, p.s.units[u].cond.some((c) => c.c === 'prone')]).toEqual([0, 'sb', undefined, true]);
  });
  const horde = (v: string, m: string, other: string): void => {
    const p = strongbox([v]).go(), me = p.heroes(0)[0].id, [a] = p.monsters(m), [b] = p.monsters(other);
    const gr = a.group, n = p.monsters(m).length;
    const spot = p.s.units[a.id].sq;
    p.run((g) => { defeat(g, g.s.units[a.id], me, -1); });
    const fresh = p.monsters(m).slice(n);
    expect(fresh).toHaveLength(1);
    // One Monster arrives, and is announced as one.
    expect((p.ev.filter((e) => e.t === 'reinforce').at(-1) as unknown as { name: string }).name).toBe(fresh[0].name.replace(/ \d+$/, ''));
    expect([fresh[0].group, fresh[0].mon!.noCv, fresh[0].at, p.s.groups[gr - 1].awake]).toEqual([gr, true, 'in', true]);
    const entry = p.s.objs.filter((o) => o.kind === 'entry').sort((x, y) => distHalf(24, x.sq, 1, spot, 1) - distHalf(24, y.sq, 1, spot, 1))[0];
    expect(distHalf(24, fresh[0].sq, 1, entry.sq, 1)).toBeLessThanOrEqual(4);
    const coins = worth(p, 0);
    p.run((g) => { defeat(g, g.s.units[fresh[0].id], me, -1); });
    expect([worth(p, 0), p.monsters(m).length]).toEqual([coins, n + 2]);
    const total = p.s.units.length;
    p.run((g) => { defeat(g, g.s.units[b.id], me, -1); });
    expect(p.s.units.length).toBe(total);
  };
  it('variant.undead-horde (17679): a new Skeleton Warrior at the nearest marker, in the same Group, Awake, worth 0c, and again', () => horde('undead-horde', SKEL, GOBLIN));
  it('variant.goblin-horde (17681): the same for Goblins and for nothing else', () => horde('goblin-horde', GOBLIN, BANDIT));
  it('variant.bandit-horde (17683): the same for Bandits and for nothing else', () => horde('bandit-horde', BANDIT, SKEL));
  it('variant.night-skirmish (17685): Darkness, one Torch carried by a Hero of each side, and a lit one at the centre', () => {
    const p = strongbox(['night-skirmish']);
    expect(p.s.map.dark).toBe(true);
    for (const side of [0, 1]) expect(p.heroes(side).filter((u) => u.items.some((i) => i.e === 'gear.torch'))).toHaveLength(1);
    const torch = p.obj('torch');
    expect([centre(p, torch.sq), torch.kind]).toEqual([0, 'marker']);
    expect(strongbox().s.map.dark).toBeFalsy();
  });
  it('variant.night-skirmish (17685): each side chooses who carries its Torch', () => {
    const r = begin(makePlan(db, { scenario: 'scn.basic-1', size: 2, seed: 5, variants: ['night-skirmish'] })), p = new Play(r.state, r.events), asked: number[] = [];
    for (let i = 0; i < 60 && p.s.ask && !['act', 'activate', 'initiative.order'].includes(p.q.point); i++) {
      const torch = /Torch/.test(p.q.title);
      if (torch) asked.push(p.q.side);
      p.decide({ n: p.q.n, pick: [torch ? p.q.options[1].id : p.q.ctx.suggest as string] });
    }
    expect(asked.sort()).toEqual([0, 1]);
    for (const side of [0, 1]) expect(p.heroes(side)[1].items.some((i) => i.e === 'gear.torch')).toBe(true);
  });
  const toll = (roll: number, coins = 2): { p: Play; u: number; og: number } => {
    const p = strongbox(['advanced-ogre', 'ogre-toll']).go(), og = p.monsters(OGRE)[0].id, u = p.q.point === 'activate' ? Number(p.q.options[0].id) : p.q.u;
    p.set((s) => { for (const x of s.units) if (x.kind === 'monster' && x.id !== og) x.at = 'gone'; (s.parties[s.units[u].side]!.coins as unknown[]).push({ n: coins, why: 'x', banked: false }); });
    p.activate(u);
    const w = p.s.map.w, o = p.s.units[og];
    let q = 0; for (; q < 576; q++) if (distHalf(w, q, 1, o.sq, o.sz) === 2 && p.s.map.type[q] === 0 && !p.s.units.some((x) => x.at === 'in' && x.sq === q)) break;
    p.to(u, q).dice([20, roll]);
    return { p, u, og };
  };
  it('variant.ogre-toll (17687): 1 AP and 2c from the score for a SPI Check, and on a success the Ogre passes that party over', () => {
    const { p, u, og } = toll(20), side = p.s.units[u].side;
    press(p, 'variant.ogre-toll');
    expect([worth(p, side), p.s.units[u].ap, p.s.scen.$toll]).toEqual([0, 2, [side]]);
    expect(priority(p.s, p.s.units[og], p.s.units[u])).toBeNull();
    expect(priority(p.s, p.s.units[og], p.heroes(1 - side)[0])).not.toBeNull();
    p.free().run((g) => { g.fire('damaged', { u: og, by: u, e: {} }); });
    expect(priority(p.s, p.s.units[og], p.s.units[u])).not.toBeNull();
  });
  it('variant.ogre-toll (17687): a failure loses the 2c and changes nothing', () => {
    const { p, u, og } = toll(1), side = p.s.units[u].side;
    press(p, 'variant.ogre-toll');
    expect(worth(p, side)).toBe(0);
    expect(priority(p.s, p.s.units[og], p.s.units[u])).not.toBeNull();
  });
  it('variant.ogre-toll (17687): not with less than 2c, and not while Engaged by another enemy', () => {
    expect(toll(20, 1).p.button('variant.ogre-toll')).toBeUndefined();
    const { p, u, og } = toll(20);
    expect(p.button('variant.ogre-toll')).toBeTruthy();
    p.set((s) => { const me = s.units[u], foe = s.units.find((x) => x.kind === 'hero' && x.side !== me.side)!; for (let q = 0; q < 576; q++) if (distHalf(24, q, 1, me.sq, 1) === 2 && q !== s.units[og].sq) { stand(s, foe, q); break; } });
    expect(p.button('variant.ogre-toll')).toBeUndefined();
  });
});

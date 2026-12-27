// The independent audit of poison-1: what a careless reading of 4311 to 4349 gets wrong.
import { beforeAll, describe, expect, it } from 'vitest';
import { best, hasCond } from '../../src/engine/query.ts';
import { addCond, speed } from '../../src/engine/unit.ts';
import { ready, table, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('poison-1', 'potion-1', 'ancestries', 'arcane-1', 'general'); });

const P = 'psn.t1.';
const bag = (l: string[]) => l.map((e) => ({ e, q: 1 }));
/** With the first in the main hand, whatever its STR Req. */
const armed = (l: string[]) => l.map((e, i) => ({ e, q: 1, ...(i === 0 && e === 'wpn.longsword' ? { slot: 'main' as const } : {}) }));
/** B, whom A strikes: 20 HP and no armour. */
const foe = (items: string[] = [], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ap: 9, ...x, rec: { items: armed(items), ...x.rec } });
/** A holds a Longsword (1d10, +3 STR) and these poisons, and has coated it with the first. */
const open = (poisons: string[], b: Who = foe(), rows = ['.AB.......'], who: Record<string, Who> = {}): Table =>
  table({ rows, who: { A: { plain: [3, 0, 0, 0], ap: 9, rec: { items: bag(['wpn.longsword', ...poisons.map((p) => P + p)]) } }, B: b, ...who } }).start('A').act('item:1', { o: [0] });
/** The blow shows 5, so 8 damage, and then the poison shows `face`. */
const hit = (t: Table, die: number, face: number): Table => { t.dice([10, 5], [die, face]).act('attack:0', 'B'); expect(t.left).toBe(0); return t.free(); };
const lost = (t: Table, k = 'B'): number => t.u(k).hpMax - t.u(k).hp;
const dodgeMod = (t: Table): number => (t.evs('check').at(-1) as any).mod;
const offers = (t: Table, from: number, word: string): boolean => JSON.stringify(t.asked.slice(from)).toLowerCase().includes(word);

describe('audit of poison-1', () => {
  it('psn.t1.basic-venom (4330): a Critical Hit does not make the poison explode, and Dwarven Resilience takes 1 of it', () => {
    const t = open(['basic-venom'], foe([], { rules: ['anc.dwarf.dwarven-resilience'] }));
    hit(t, 4, 4); // 8 + (4 - 1): the highest face of the poison die brings no second one
    expect(lost(t)).toBe(11);
  });
  it('psn.t1.bitterroot-sap (4331): their own Healing Potion restores nothing until the round ends', () => {
    const t = hit(open(['bitterroot-sap'], foe(['pot.t1.healing-potion', 'pot.t1.healing-potion'])), 4, 1).end().start('B');
    if (t.no('item:0', 'B') === null) t.act('item:0', 'B');
    expect(lost(t)).toBe(9);
    t.end().round().start('B').dice([6, 5]).act('item:1', 'B');
    expect(lost(t)).toBe(4);
  });
  it('psn.t1.nerve-oil (4332): neither Parry nor Reflex Attack is offered, and the next round brings them back', () => {
    const t = hit(open(['nerve-oil'], foe(['wpn.longsword'])), 4, 1);
    let n = t.asked.length;
    t.act('attack:0', 'B').move(0, 0);
    expect(offers(t, n, 'react')).toBe(false);
    t.end().round().move; t.start('A'); n = t.asked.length;
    t.move(1, 0).act('attack:0', 'B');
    expect(offers(t, n, 'react')).toBe(true);
  });
  it('psn.t1.spidermilk-venom (4333), psn.t1.pale-ichor (4346): only the worst of several Speed penalties from items counts', () => {
    const t = open(['spidermilk-venom', 'spidermilk-venom', 'pale-ichor']), was = speed(t.s, t.u('B'));
    hit(t, 4, 1).set((s) => { s.units[t.id('B')].hp = 20; });
    expect(speed(t.s, t.u('B'))).toBe(was - 4); // half inches
    t.act('item:2', { o: [0] }).dice([10, 5], [10, 5], [4, 1]).act('attack:0', 'B').set((s) => { s.units[t.id('B')].hp = 20; });
    expect(speed(t.s, t.u('B'))).toBe(was - 4);
    t.act('item:3', { o: [0] }).dice([10, 5], [10, 5], [6, 1]).act('attack:0', 'B');
    // 3421: "apply only the single highest bonus and the single worst penalty" of item effects.
    expect(speed(t.s, t.u('B'))).toBe(was - 4);
    const p = hit(open(['pale-ichor']), 6, 1);
    expect(speed(p.s, p.u('B'))).toBe(was - 2);
  });
  it('psn.t1.cloudcap-extract (4334): B sees somebody 6" away and nobody 7" away', () => {
    const b = foe([], { nrg: 6, rec: { powers: ['pow.arcane.arcane-dart'] } }), more = { C: { plain: [0, 0, 0, 0] } as Who, D: { plain: [0, 0, 0, 0] } as Who };
    const t = hit(open(['cloudcap-extract'], b, ['.AB.....C.....', ...Array(6).fill('..............'), '..D...........'], more), 4, 1).end().start('B');
    expect(t.no('power:pow.arcane.arcane-dart', 'C')).toBe(null);
    expect(t.no('power:pow.arcane.arcane-dart', 'D')).toBeTruthy();
    t.end().round().start('B');
    expect(t.no('power:pow.arcane.arcane-dart', 'D')).toBe(null);
  });
  it('psn.t1.sicklethorn-resin (4335): the next blow meets 1 AV less, and AV never falls below 0', () => {
    const t = hit(open(['sicklethorn-resin'], foe([], { av: 2 })), 4, 1);
    expect(lost(t)).toBe(8 - 2 + 1);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B'); // the second attack has Disadvantage
    expect(lost(t)).toBe(7 + 8 - 1);
    const bare = hit(open(['sicklethorn-resin']), 4, 1);
    bare.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(lost(bare)).toBe(9 + 8);
  });
  it('psn.t1.carrion-kiss (4336): the Dodge Check too has -1', () => {
    const t = hit(open(['carrion-kiss']), 4, 1);
    t.say('react.dodge').act('attack:0', 'B');
    expect(dodgeMod(t)).toBe(-1);
  });
  it('psn.t1.crowshade-oil (4337): a Shift that a potion or a rule grants is barred as well, and the Move is not', () => {
    const t = hit(open(['crowshade-oil']), 4, 1).end().start('B');
    expect(t.no('shift', { path: [[3, 0]] } as never) ?? '').toBeTruthy();
    t.run((g) => { g.push('walk', { u: t.id('B'), mode: 'shift', d: 4, by: t.id('B') }); });
    expect(t.u('B').sq).toBe(t.sq(2, 0));
    t.move(3, 0);
    expect(t.u('B').sq).toBe(t.sq(3, 0));
  });
  it('psn.t1.feverleaf-essence (4338): a Prone enemy gives B no Advantage, while others still have it against B', () => {
    const t = hit(open(['feverleaf-essence'], foe(['wpn.longsword'])), 4, 1);
    t.end().run((g) => { addCond(g, g.s.units[t.id('A')], 'prone', {}); }).start('B').dice([8, 5]).act('attack:0', 'A');
    expect(t.left).toBe(0);
    t.free().end().run((g) => { addCond(g, g.s.units[t.id('B')], 'prone', {}); }).set((s) => { s.units[t.id('A')].cond = []; s.units[t.id('B')].hp = 20; });
    t.start('A').dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(t.left).toBe(0);
  });
  it('psn.t1.mire-newt-venom (4339): a wall stops the Push without a second push, and a 2" square Monster goes 1" whole', () => {
    const wall = hit(open(['mire-newt-venom'], foe(), ['.AB#......', '####......']), 4, 1);
    expect(wall.u('B').sq).toBe(wall.sq(2, 0));
    const big = open(['mire-newt-venom'], { m: 'mon.dire-bear', hp: 30, av: 0 }, ['.AB.......', '..........']), at = big.u('B').sq;
    hit(big, 4, 1);
    expect(big.u('B').sq).toBe(at + 1);
  });
  it('psn.t1.rotgut-toxin (4340): one blow only, and the second is dry', () => {
    const t = hit(open(['rotgut-toxin']), 6, 3);
    expect(lost(t)).toBe(11);
    t.dice([10, 2], [10, 3]).act('attack:0', 'B');
    expect([lost(t), t.left]).toEqual([11 + 5, 0]);
  });
  it('psn.t1.salt-widow-venom (4341): the ledge and the ditch cannot be crossed in a Move', () => {
    const rows = ['.AB1111111', '####111111'];
    const t = hit(open(['salt-widow-venom'], foe(), rows), 6, 1).end().start('B');
    expect(() => t.move(3, 0)).toThrow();
    const free = open(['salt-widow-venom'], foe(), rows).end().start('B').free();
    expect(() => free.move(3, 0)).not.toThrow();
  });
  it('psn.t1.ashmoth-dust (4342): the Hide action does nothing for them until the round ends', () => {
    // In the hedge, with A 6" away and in the open: anybody else could Hide here.
    const go = (dust: boolean): Table => { const t = open(['ashmoth-dust'], foe(), ['........', '.ABc....', '...c....', '...c....', ...Array(8).fill('........')]); if (dust) hit(t, 6, 1); return t.free().set((s) => { s.units[t.id('A')].sq = t.sq(0, 11); s.units[t.id('B')].sq = t.sq(3, 2); }).end().start('B'); };
    const clean = go(false).act('hide');
    expect(hasCond(clean.u('B'), 'hidden')).toBe(true);
    const t = go(true);
    if (t.no('hide') === null) t.act('hide');
    expect(hasCond(t.u('B'), 'hidden')).toBe(false);
    expect(best(t.s, 'light', t.id('B'), 'max')).toBe(1);
    t.end().round().start('B').act('hide');
    expect(hasCond(t.u('B'), 'hidden')).toBe(true);
  });
  it('psn.t1.blackbriar-sap (4343): a Shortbow is not weakened, and a melee blow is, but only until the round ends', () => {
    const t = hit(open(['blackbriar-sap'], foe(['wpn.shortbow'], { plain: [0, 3, 0, 0] })), 6, 1).move(0, 0).end().start('B');
    t.dice([6, 5]).act('attack:0', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([5 + 3, 0]);
    const m = hit(open(['blackbriar-sap'], foe(['wpn.longsword'])), 6, 1).end().round().start('B').dice([8, 5]).act('attack:0', 'A');
    expect(lost(m, 'A')).toBe(5);
  });
  it('psn.t1.toadspit-extract (4344): no Dodge against the second blow, though the first could be answered', () => {
    const t = open(['toadspit-extract']);
    t.free().act('attack:0', 'B');
    expect(offers(t, 0, 'dodge')).toBe(true);
    const n = t.asked.length;
    t.act('attack:0', 'B');
    expect(offers(t, n, 'dodge')).toBe(false);
  });
  it('psn.t1.hookvine-milk (4345): an enemy that pushes and their own granted Shift still move them, an ally does not', () => {
    const t = hit(open(['hookvine-milk'], foe(), ['.AB.......', '..........', '..C.......'], { C: { plain: [0, 0, 0, 0], side: 1 } }), 6, 1);
    const walk = (by: string): number => { t.say('3,0', '[3,0]').run((g) => { g.push('walk', { u: t.id('B'), mode: 'shift', d: 2, by: t.id(by), must: 1 }); }); return t.u('B').sq; };
    const at = t.u('B').sq;
    expect(walk('C')).toBe(at);
    expect(walk('B')).not.toBe(at);
    const there = t.u('B').sq;
    t.run((g) => { g.push('forced', { u: t.id('B'), k: 'slide', d: 2, dir: 5, by: t.id('C'), sid: -1 }); });
    expect(t.u('B').sq).not.toBe(there); // forced movement is not voluntary
  });
  it('psn.t1.grave-eel-slime (4347): the archer behind the hedge has no Disadvantage until the round ends', () => {
    const c: Who = { plain: [0, 3, 0, 0], ap: 9, rec: { items: bag(['wpn.shortbow']) } }, rows = ['.AB.c....C'], t0 = { b: 1, at: 4 };
    const dis = (t: Table): string => JSON.stringify((t.evs('damage.roll').at(-1) as any).dis).toLowerCase();
    const t = hit(open(['grave-eel-slime'], foe(), rows, { C: c }), 6, 1).set((s) => { s.units[t0.b].sq = t0.at; }).end().start('C').act('attack:0', 'B');
    expect(dis(t)).not.toContain('cover');
    t.end().round().start('C').act('attack:0', 'B');
    expect(dis(t)).toContain('cover');
  });
  it('psn.t1.hagthorn-resin (4348): Channel Energy restores nothing until the round ends', () => {
    const t = hit(open(['hagthorn-resin'], foe([], { nrg: 0, rec: { cls: 'cls.wizard', lvl: 3, talents: ['gen.channel-energy'] } })), 6, 1).end().start('B');
    if (t.no('ability:gen.channel-energy#act.channel') === null) t.act('ability:gen.channel-energy#act.channel');
    expect(t.u('B').nrg).toBe(0);
    t.end().round().start('B').act('ability:gen.channel-energy#act.channel');
    expect(t.u('B').nrg).toBe(2);
  });
  it('psn.t1.greenadder-venom (4349): no Wounds, no more; three Wounds, 3 more, less the 1 of Dwarven Resilience once', () => {
    expect(lost(hit(open(['greenadder-venom']), 6, 2))).toBe(10);
    const t = open(['greenadder-venom'], foe([], { rules: ['anc.dwarf.dwarven-resilience'] }));
    t.set((s) => { s.units[t.id('B')].wounds = 3; });
    hit(t, 6, 2);
    expect(lost(t)).toBe(8 + 2 + 3 - 1);
  });
});

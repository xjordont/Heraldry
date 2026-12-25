// The independent audit of camp-crew: the printed tables against the profiles, and the likeliest mistakes of a careless reading.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { C } from '../../src/engine/index.ts';
import { sum } from '../../src/engine/query.ts';
import type { EffectFile, RuleSpec } from '../../src/engine/types.ts';
import { battleOf, check, openCampaign, type Roll } from '../../src/campaign/index.ts';
import { Camp } from '../../src/campaign/bench.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { DATA, ready, table, type Table, type Who } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready('camp-crew'); expect(openCampaign(db)).toEqual([]); });
const book = readFileSync(new URL('../../../source/Heraldry_RC529.md', import.meta.url), 'utf8').split('\n');
let nr = 0;
const rule = (x: RuleSpec): string => { const id = `fx.audit-crew.r${nr++}`; C.load({ batch: 'audit-crew', source: '-', rules: { [id]: { name: id, ...x } } } as EffectFile); return id; };
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...x }), man = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], ...x });
const nat = (e: string): string => `nat:${e}.attack${DATA.attacks.get(`${e}.attack`)!.kind === 'ranged' ? '/ranged' : ''}`;
const one = (rows: string[], e: string, more: Record<string, Who> = {}, x: Partial<Who> = {}): Table => table({ rows, who: { H: { hire: e, ap: 6, ...x }, B: foe(), ...more } }).start('H');
const lost = (t: Table, who = 'B', max = 20): number => max - t.u(who).hp;

/** Every number of the printed row: id, line. */
const ROWS: [string, number][] = [...['porter', 'torchbearer', 'squire', 'sellsword', 'apothecary', 'archer', 'scout', 'crossbowman', 'guard', 'longbowman', 'alchemist', 'apprentice', 'acolyte', 'mauler', 'priest'].map((x, i): [string, number] => [`hire.${x}`, 15570 + i]),
  ...['pack-mule', 'war-hound', 'hawk', 'wild-boar', 'venomous-snake', 'dire-wolf', 'wolverine', 'lynx', 'leopard', 'bear', 'lion'].map((x, i): [string, number] => [`pet.${x}`, 15623 + i])];
describe('the printed tables (15568, 15621)', () => {
  for (const [id, n] of ROWS) it(`audit ${id} (${n}): every number of the row, and the attack does what it says`, () => {
    const c = book[n - 1].split('|').map((x) => x.replaceAll('**', '').trim()), hired = id.startsWith('hire.') ? db.hirelings.get(id) : db.companions.get(id), x = hired as unknown as { name: string; minSpi: number; cost: number };
    expect([x.name, x.minSpi, `${x.cost}c`]).toEqual([c[1], Number(c[2]), c[3]]);
    const t = one(['HB......'], id), u = t.u('H');
    expect([`${u.spd / 2}"`, 'SML'[u.sz], u.hpMax, u.av]).toEqual([c[4], c[5], Number(c[6]), Number(c[7])]);
    expect(u.apMax).toBe(2);
    if (c[8] === 'None') { expect(u.nat).toEqual([]); return; }
    const [, weapon, k, die, plus, type, , reach] = /^(.+?): (\d)d(\d+)(?: \+ (\d+))? (\w+) damage(, (\d+)")?/.exec(c[8])!, far = reach ? 3 : 0;
    const s = far ? one(['H..B....'], id) : t;
    s.dice(...Array.from({ length: Number(k) }, (_, i): Roll => [Number(die), i + 2, weapon]), ...(id === 'pet.dire-wolf' ? [[20, 20] as Roll] : [])).act(nat(id), 'B');
    // 2, or 2 + 3, and the bonus.
    expect(lost(s)).toBe((Number(k) === 2 ? 5 : 2) + Number(plus ?? 0));
    expect((s.evs('damage')[0] as unknown as { type: string }).type).toBe(type);
    if (reach) { const row = (d: number): string[] => [`H${'.'.repeat(d - 1)}B...`]; expect(one(row(Number(reach)), id).no(nat(id), 'B')).toBeNull(); expect(one(row(Number(reach) + 1), id).no(nat(id), 'B')).not.toBeNull(); }
  });
});

describe('Specialist Hirelings', () => {
  it('audit hire.porter (15570): with a relic in hand and another one beside them, everything but that second relic is as for a Hero', () => {
    const pull = rule({ acts: [{ id: 'pull', name: 'Pull', cost: { ap: 1 }, harmful: false, do: [{ op: 'note', text: 'pulled' } as never] }] });
    const t = table({ rows: ['.H......', '........'], who: { H: { hire: 'hire.porter', ap: 6 } } }).run((g) => { const w = g.s.map.w; addObj(g, { kind: 'relic', name: 'Relic', key: 'map', carry: true, at: w }); addObj(g, { kind: 'relic', name: 'Orb', key: 'orb', carry: true, at: w + 1 }); addObj(g, { at: w + 2, kind: 'lever', key: 'lever', name: 'Lever', rule: pull }); }).start('H');
    const on = (key: string): string => { const o = t.s.objs.find((x) => x.key === key)!; return `interact:${o.id}:${o.acts!.find((x) => x.endsWith('take')) ?? o.acts![0]}`; };
    t.act(on('map'));
    expect(t.no(on('orb'))).toMatch(/prevents/);
    expect(t.no(on('lever'))).toBeNull();
    t.act(on('lever'));
    expect(t.u('H').carry).toHaveLength(1);
  });
  it('audit hire.squire (15572): the +1 AV goes with the Squire, and a slain one gives none', () => {
    const av = (x: Partial<Who>): number => sum(table({ rows: ['SA......'], who: { S: { hire: 'hire.squire', ...x }, A: man() } }).s, 'av', 1);
    expect(av({})).toBe(1);
    const t = table({ rows: ['SA......'], who: { S: { hire: 'hire.squire' }, A: man() } }).run((g) => { g.push('lose', { u: 0, n: 99, sid: -1, why: 'test', ent: 'rule.5-8' }); });
    expect(sum(t.s, 'av', t.id('A'))).toBe(0);
  });
  it('audit healers (15574, 15582, 15584): never above the maximum, only within their range, and no Hireling', () => {
    for (const [e, a, r, dice] of [['hire.apothecary', 'remedy', 1, []], ['hire.acolyte', 'heal', 6, [[6, 6]]], ['hire.priest', 'heal', 8, [[6, 6], [6, 6]]]] as [string, string, number, Roll[]][]) {
      const at = (d: number, x: Partial<Who> = {}): Table => table({ rows: [`H${'.'.repeat(d - 1)}A....`, 'G.......'], who: { H: { hire: e }, A: man(x), G: { hire: 'hire.guard', hp: 1 } } }).start('H'), act = `ability:${e}#act.${a}`;
      expect(at(r + 1, { hp: 3 }).no(act, 'A')).not.toBeNull();
      const t = at(r, { hp: 19 }); expect(t.no(act, 'G')).not.toBeNull();
      expect(t.dice(...dice).act(act, 'A').u('A').hp).toBe(20);
      expect(t.u('H').ap).toBe(0);
    }
  });
  it('audit hire.alchemist (15580): the thrower is hurt as well when the point is within 2"', () => {
    const t = one(['H.B.....'], 'hire.alchemist').dice([6, 3]).act('ability:hire.alchemist#act.bomb', { at: [1, 0] });
    expect([t.u('H').hp, lost(t)]).toEqual([3, 3]);
  });
  it('audit hire.apprentice (15581): 12" and no farther, and no NRG', () => {
    const a = 'ability:hire.apprentice#act.dart', row = (d: number): string[] => [`H${'.'.repeat(d - 1)}B...`];
    expect(one(row(13), 'hire.apprentice').no(a, 'B')).not.toBeNull();
    const t = one(row(12), 'hire.apprentice').dice([4, 2], [4, 3]).act(a, 'B');
    expect([lost(t), t.left]).toEqual([5, 0]);
  });
  it('audit rule.11-2-5 (15556, 2647): "a Hireling you control" finds the commander of a Specialist Hireling, and nobody without one', () => {
    const mine = rule({ mods: [{ q: 'custom', if: 'self.maker >= 0', v: 1 }] }), t = table({ rows: ['HA......'], who: { H: { hire: 'hire.guard', rules: [mine] }, A: man() } });
    expect(sum(t.s, 'custom', t.id('H'))).toBe(0);
    t.set((s) => { (s.units[t.id('H')].x ??= {}).own = t.id('A'); });
    expect(sum(t.s, 'custom', t.id('H'))).toBe(1);
  });
});

describe('Animal Companions', () => {
  const prone = (t: Table): boolean => t.u('B').cond.some((c) => c.c === 'prone');
  it('audit Charge (15626, 15633): two straight halves with a corner between them are no straight 4", a diagonal one is, and standing still brings nothing', () => {
    for (const [e, dice, n] of [['pet.wild-boar', [[8, 2]], 3], ['pet.lion', [[6, 2], [6, 2]], 5]] as [string, Roll[], number][]) {
      const bent = one(['H.......', '........', '........', '...B....'], e).move(3, 2, [2, 0], [3, 1]).dice(...dice).act(nat(e), 'B');
      expect(lost(bent)).toBe(n);
      const slant = one(['H.......', '........', '........', '....B...'], e).move(3, 3, [1, 1], [2, 2]).dice(...dice, ...(e === 'pet.lion' ? [[20, 20] as Roll] : [])).act(nat(e), 'B');
      expect([lost(slant), slant.left]).toEqual([n + 3, 0]);
    }
  });
  it('audit pet.wild-boar (15626): a straight 4" of the last activation is over', () => {
    const t = one(['H....B..'], 'pet.wild-boar').move(4, 0).end().round().start('H').dice([8, 2]).act(nat('pet.wild-boar'), 'B');
    expect(lost(t)).toBe(3);
  });
  it('audit Pack Hunter (15624, 15628): another Hireling counts as an ally, and the hunter itself does not', () => {
    for (const [e, die] of [['pet.war-hound', 6], ['pet.dire-wolf', 8]] as [string, number][]) {
      const more: Roll[] = e === 'pet.dire-wolf' ? [[20, 20]] : [], t = one(['HBG.....'], e, { G: { hire: 'hire.guard' } }).dice([die, 2], [die, 5], ...more).act(nat(e), 'B');
      expect([lost(t), t.left]).toEqual([6, 0]);
      expect(one(['HB......'], e).dice([die, 2], ...more).act(nat(e), 'B').left).toBe(0);
    }
  });
  it('audit Pounce (15630, 15631): exactly 4" is enough, 3.5" is not, and a passed Check keeps them on their feet', () => {
    const go = (rows: string[], to: [number, number], ...d: Roll[]): Table => { const t = one(rows, 'pet.lynx').move(...to).dice([8, 2], ...d).act(nat('pet.lynx'), 'B'); expect(t.left).toBe(0); return t; };
    expect(prone(go(['H....B..'], [4, 0], [20, 11]))).toBe(true);
    expect(prone(go(['H....B..'], [4, 0], [20, 12]))).toBe(false);
    expect(prone(go(['H.......', '....B...'], [3, 1]))).toBe(false);
  });
  it('audit pet.leopard (15631): whoever was in sight as the activation began gives no Advantage after a detour', () => {
    const t = one(['H....B..'], 'pet.leopard').move(4, 0).dice([6, 2], [6, 3], [20, 20]).act(nat('pet.leopard'), 'B');
    expect([lost(t), t.left]).toEqual([6, 0]);
  });
  it('audit pet.wolverine, pet.bear (15629, 15632): Savage Grip is exactly 2, and nothing against somebody on their feet', () => {
    for (const [e, d] of [['pet.wolverine', 6], ['pet.bear', 6]] as [string, number][]) {
      const dmg = (down: boolean): number => { const t = one(['HB......'], e, { B: foe({ hp: 60, ...(down ? { cond: { prone: true } } : {}) }) }).free().act(nat(e), 'B'); return (t.evs('damage.roll').concat(t.evs('attack.roll'))[0] as unknown as { flat?: { n: number }[] }).flat!.reduce((n, x) => n + x.n, 0); };
      expect(dmg(true) - dmg(false)).toBe(2);
    }
  });
  it('audit pet.bear (15632): two companions have a use each', () => {
    const t = table({ rows: ['HG......'], who: { H: { hire: 'pet.bear' }, G: { hire: 'pet.bear' } } }).run((g) => { for (const u of [0, 1]) g.push('lose', { u, n: 99, sid: -1, why: 'test', ent: 'rule.5-8' }); });
    expect([t.u('H').hp, t.u('G').hp]).toEqual([1, 1]);
  });
  it('audit pet.pack-mule (15623): Difficult Terrain counts again once the objective is in other hands', () => {
    const t = table({ rows: ['Hdddddd..', 'dAddddddd'], who: { H: { hire: 'pet.pack-mule', ap: 6 }, A: man() } }).set((s) => { s.global.push({ r: 'core.bearer', id: s.nextId++, own: -1 }); }).run((g) => { addObj(g, { kind: 'relic', name: 'Relic', key: 'map', carry: true, at: 24 }); }).start('H').act('ability:pet.pack-mule#act.bear', { o: [0] }).act('ability:core.bearer#act.give', 'A');
    expect(t.u('H').carry).toEqual([]);
    expect(() => t.move(6, 0)).toThrow(/No legal/);
  });
  it('audit rule.11-2-6 (15607, 15609): none of the eleven opens, pulls, or takes anything with Interact, laden or not', () => {
    const pull = rule({ acts: [{ id: 'pull', name: 'Pull', cost: { ap: 1 }, harmful: false, do: [{ op: 'note', text: 'pulled' } as never] }] });
    for (const x of db.companions.all) {
      const t = table({ rows: ['.H......'], who: { H: { hire: x.id } } }).run((g) => { addObj(g, { at: 0, kind: 'lever', key: 'lever', name: 'Lever', rule: pull }); }).start('H');
      expect(t.no(`interact:0:${t.s.objs[0].acts![0]}`)).not.toBeNull();
    }
  });
});

describe('who goes along (15541 to 15560)', () => {
  const h = (id: string, entry: string) => ({ id, entry, name: id });
  it('audit rule.11-2-5.active-hirelings-and-summon-limits (15547, 15558): one Hero commands three at most, and one point of SPI too little is refused', () => {
    const t = Camp.at('solo', [1], (c) => { c.parties[0].heroes[0].hero.ab = [3, 2, 1, 4]; c.parties[0].hirelings = [h('a', 'hire.porter'), h('b', 'hire.squire'), h('c', 'pet.hawk'), h('d', 'hire.sellsword'), h('e', 'hire.scout')]; }).dice([6, 2, 'Core Scenario'], [10, 5, 'Event']).go('h1');
    let n = 0;
    const seen = JSON.stringify(t.q);
    expect(seen).not.toMatch(/"id":"e","label":"e"(?![^}]*"no")/);
    while (t.q.at !== 'battle' && n++ < 12) { const o = t.q.options.find((x) => !x.no && x.id === 'h1') ?? t.q.options.find((x) => x.id === 'greenmark') ?? t.q.options.find((x) => !x.no)!; expect(check(t.c, o.id)).toBeNull(); t.say(o.id); }
    const l = battleOf(t.c).setup.parties[0].hirelings!.map((x) => x.id);
    expect(l).toHaveLength(3);
    expect(l).not.toContain('e');
  });
  it('audit rule.11-2-5 (15537): 1 TAP and the listed price each time, and 8c do not buy a second Porter', () => {
    const t = Camp.at('solo', [1, 1]).dice([6, 2, 'Core Scenario'], [10, 5, 'Event'], [20, 10, 'Journey']).go('h1', 'h2').say('greenmark').win().say('hire', 'hire.porter');
    expect(t.p()).toMatchObject({ coins: 8, town: { tap: 3 }, hirelings: [{ entry: 'hire.porter' }] });
    expect(t.q.options.find((o) => o.id === 'hire')!.no).toMatch(/costs 12c/);
  });
  it('audit rule.11-2-5.specialist-hireling-rules (15590, 15592): whoever was slain is crossed off, and the battle is no larger for them', () => {
    const go = (l: ReturnType<typeof h>[]): Camp => { const t = Camp.at('solo', [3, 3], (c) => { c.parties[0].heroes.forEach((m) => { m.hero.ab = [3, 2, 1, 9]; }); c.parties[0].hirelings = l; }).dice([6, 2, 'Core Scenario'], [10, 5, 'Event'], [20, 10, 'Journey']).go('h1', 'h2'); while (t.q.at !== 'battle') t.say(t.q.options.find((o) => !o.no && ['h1', 'greenmark'].includes(o.id))!.id); return t; };
    const a = go([]), b = go([h('a', 'hire.guard'), h('b', 'pet.hawk')]);
    expect(battleOf(b.c).setup.parties[0].hirelings).toHaveLength(2);
    expect([battleOf(b.c).opts.size, b.c.adv!.apl]).toEqual([battleOf(a.c).opts.size, a.c.adv!.apl]);
    b.win((u) => { u('a').hp = 0; u('a').at = 'gone'; });
    expect(b.p().hirelings.map((x) => x.id)).toEqual(['b']);
  });
  it('audit rule.11-2-6.companion-control-and-replacement (15554, 15639): one Hero takes over both companions of the dead, past the limit for one Hero', () => {
    const t = table({ rows: ['ACD.....', 'HG......'], who: { A: man({ plain: [0, 0, 0, 9] }), C: man({ plain: [0, 0, 0, 5] }), D: man({ plain: [0, 0, 0, 4] }), H: { hire: 'pet.wild-boar' }, G: { hire: 'pet.dire-wolf' } } }).set((s) => { for (const u of s.units) if (u.kind === 'companion') (u.x ??= {}).own = 0; }).run((g) => { g.push('gone', { u: 0, how: 'dead' }); });
    expect(['H', 'G'].map((x) => [t.u(x).at, t.u(x).x!.own])).toEqual([['in', 1], ['in', 1]]);
  });
});

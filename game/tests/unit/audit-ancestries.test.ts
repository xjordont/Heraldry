// Independent audit of ancestries, traits, and Human Trinkets (6.7 to 6.9). Expected results are worked out from the manuscript.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Db, type Table } from '../kit.ts';
import type { ActSpec, Op, RuleSpec } from '../../src/engine/types.ts';
import { abilityMod, hideDistance } from '../../src/engine/unit.ts';
import { view } from '../../src/engine/space.ts';
import { stand } from '../../src/engine/setup.ts';
import { primaryOf } from '../../src/monsters/index.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { ware } from '../../src/scenarios/treasure.ts';
import { printed, record } from '../../src/setup/heroes.ts';
import { checkParty } from '../../src/setup/party.ts';
import { draft, roll } from '../../src/setup/create.ts';
import { readManuscript } from '../../extract/lib/source.ts';

type One = Record<string, unknown>;
type Abs = [number, number, number, number];
let db: Db;
const SPARK = 'pow.arcane.arcane-bolt';
beforeAll(async () => {
  db = await ready('ancestries');
  if (!C.powers.has(SPARK)) C.addPower(SPARK, { target: [{ t: 'unit', who: 'enemy', range: 20 }], do: [{ op: 'damage', to: 't0', roll: '1d12 + INT', type: 'lightning' }] } as never);
});
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = `fx.audit-ancestries.${name}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
const of = (anc: string, x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, ap: 3, ...x, rec: { anc: `anc.${anc}`, ...(x.rec as object | undefined) } });
const hero = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, ap: 3, ...x });
const foe = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => hero({ side: 1, ap: 0, ...x }, ab);
const gear = (...l: (string | One)[]): One => ({ rec: { items: l.map((e) => (typeof e === 'string' ? { e, q: 1 } : { q: 1, ...e })) } });
const put = (rows: string[], who: Record<string, One>, x: One = {}): Table => table({ rows, who, ...x } as never);
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const checks = (t: Table, who: string): { adv: string[]; dis: string[]; ab: string; total: number }[] => (t.evs('check') as never as { u: number; adv: string[]; dis: string[]; ab: string; total: number }[]).filter((e) => e.u === t.id(who));
const mode = (t: Table, who = 'A'): string => { const c = checks(t, who).at(-1)!; return c.adv.length && !c.dis.length ? 'adv' : c.dis.length && !c.adv.length ? 'dis' : 'plain'; };
const cause = (t: Table, who: string, doing: Op[], tgt?: string, x: Partial<ActSpec> = {}): Table => {
  const r = rule('Trial', { acts: [{ id: 'go', cost: { ap: 1 }, ...(tgt ? { target: [{ t: 'unit' as const, who: 'any' as const, range: 20 }] } : {}), do: doing, ...x }] });
  t.set((s) => { const u = s.units[t.id(who)]; u.rules.push({ r, id: s.nextId++, own: -1 }); u.ap = 3; });
  if (t.s.ask?.point !== 'act') t.start(who);
  return t.act(`ability:${r}#act.go`, ...(tgt ? [tgt] : []));
};
const button = (t: Table, id: string): { no?: string } | undefined => legal.actions(t.s, t.s.ask!.u).find((b) => b.id === id);
const offered = (t: Table, id: string): boolean => { const b = button(t, id); return !!b && !b.no; };
const cond = (c: string): Op[] => [{ op: 'cond', to: 'tgt', c: c as 'prone' }];
const resist = (ab: 'STR' | 'DEX' | 'INT' | 'SPI', fail: Op[], against?: string): Op[] => [{ op: 'check', who: 'tgt', ab, fail, ...(against ? { against } : {}) }];
const rolls = (a: One, ops: Op[], b: One = foe()): string => mode(cause(put(['A..B....'], { A: a, B: b }), 'B', ops, 'A'));
const hurt = (a: One, type: string, roll = '7'): number => lost(cause(put(['A..B....'], { A: a, B: foe() }), 'B', [{ op: 'damage', to: 'tgt', roll, type: type as 'fire' }], 'A'), 'A');
const pick = (k: string, v: string): One => ({ rec: { picks: { [k]: v } } });
const USE = (i = 0): string => `item:${i}`;
const asked = (t: Table, re: RegExp): boolean => t.asked.some((q) => re.test(q.title));
const damageRoll = (t: Table): { adv: string[]; dis: string[] } => t.evs('damage.roll').at(-1) as never;

describe('audit: ancestry statlines (6.9)', () => {
  // The printed text itself is the source of the expected row.
  const text = readManuscript().lines;
  const LINES: [string, number, number][] = [['human', 2282, 2296], ['halfling', 2297, 2312], ['dwarf', 2313, 2328], ['elf', 2329, 2343], ['gnome', 2344, 2360], ['goblin', 2361, 2376], ['orc', 2377, 2392], ['ratkin', 2393, 2409], ['deep-elf', 2410, 2425], ['demonborn', 2426, 2444], ['drakeblood', 2445, 2457]];
  for (const [a, from, to] of LINES) it(`anc.${a} (${from}): audit: a combatant has every value that is printed`, () => {
    const l = text.slice(from - 1, to).join('\n'), num = (re: RegExp): number => Number(re.exec(l)![1]);
    const abs = ['STR', 'DEX', 'INT', 'SPI'].map((k) => num(new RegExp(`Base Ability Scores:.*${k} \\+?(-?\\d+)`)));
    const base = { id: 'x', name: 'x', bg: 'bg.soldier', cls: 'cls.fighter', talents: [], powers: [], items: [] };
    const r = record(db, { ...base, anc: `anc.${a}` } as never), h = record(db, { ...base, anc: 'anc.human' } as never);
    expect(r.ab.map((x, i) => x - h.ab[i])).toEqual(abs.map((x) => x + 0));
    expect([r.hpMax - h.hpMax + 8, r.luckMax - h.luckMax + 2]).toEqual([num(/Base HP:\*\* (\d+)/), num(/Luck:\*\* (\d+)/)]);
    const u = put(['A'], { A: of(a) }).u('A');
    expect('SML'[u.sz]).toBe(/Sz:\*\* (\w)/.exec(l)![1]);
    const s = put(['A'], { A: { plain: [0, 0, 0, 0], rec: { ...r, fixed: undefined } } }).u('A');
    expect(s.spd / 2).toBe(num(/Speed:\*\* (\d+)/));
    const inches = /Superior Darkvision/.test(l) ? 18 : /Senses:\*\* Darkvision/.test(l) ? 12 : 0;
    const cover = (d: number): boolean => { const t = put([`A${'.'.repeat(d - 1)}B`], { A: of(a), B: foe() }, { dark: true }); return view(t.s, t.u('A'), t.u('B')).cover; };
    expect([cover(Math.max(2, inches)), cover(inches + 2)]).toEqual([inches === 0, true]);
  });
  it('rule.6-9 (2209): audit: normal sight has Cover from Darkness, but not against someone adjacent', () => {
    const c = (row: string): boolean => { const t = put([row], { A: of('elf'), B: foe() }, { dark: true }); return view(t.s, t.u('A'), t.u('B')).cover; };
    expect([c('AB....'), c('A.B...')]).toEqual([false, true]);
  });
  it('rule.6-9.rare-ancestries (2211): audit: two Heroes with the same rare ancestry are one too many, whichever it is', () => {
    const base = printed(db, 'hero.basic.ironscar'), rare = (...l: string[]): boolean => checkParty(db, l.map((anc, i) => ({ ...base, id: `h${i}`, anc: `anc.${anc}` })) as never, 0).some((f) => f.code === 'rare');
    for (const a of ['goblin', 'orc', 'ratkin', 'deep-elf', 'demonborn', 'drakeblood']) expect([rare(a, a, 'elf'), rare(a, 'dwarf', 'gnome')], a).toEqual([true, false]);
    expect(rare('halfling', 'dwarf', 'elf', 'gnome')).toBe(false);
  });
});

describe('audit: common traits (6.8)', () => {
  it('rule.6-8 (2191): audit: an ancestry that does not name a trait does not have it', () => {
    expect(rolls(of('dwarf'), resist('SPI', cond('frightened')))).toBe('plain');
    expect(hurt(of('drakeblood', pick('anc.drakeblood.draconic-resistance', 'acid')), 'fire')).toBe(7);
  });
  const small = (id: string, line: number, anc: string): void => it(`${id} (${line}): audit: through Large and Huge, not Medium, and no Heavy weapon in hand`, () => {
    const pass = (sz: number): boolean => { const w = sz === 3 ? 3 : sz === 2 ? 2 : 1, t = put(['AB.....', '#......', '#......', '#######'].map((r, y) => (w === 1 && y > 0 ? '#######' : w === 2 && y > 1 ? '#######' : r)), { A: of(anc), B: foe() }).set((s) => { s.units[1].sz = sz as 1; }).start('A'); return !!legal.path(t.s, 0, 'walk', t.sq(1 + w, 0)); };
    expect([pass(1), pass(2), pass(3)]).toEqual([false, true, true]);
    expect(put(['A'], { A: of(anc, gear('wpn.greataxe'), [6, 6, 0, 0]) }).u('A').weapons).toHaveLength(0);
    expect(put(['A'], { A: of('human', gear('wpn.greataxe'), [6, 6, 0, 0]) }).u('A').weapons).toHaveLength(1);
  });
  small('rule.6-8.small', 2193, 'halfling'); small('anc.halfling.small', 2240, 'halfling'); small('anc.gnome.small', 2288, 'gnome'); small('anc.goblin.small', 2304, 'goblin'); small('anc.ratkin.small', 2337, 'ratkin');

  const dark = (id: string, line: number, anc: string, r: number): void => it(`${id} (${line}): audit: a shot at the edge of the range, and Cover Terrain that stays Cover`, () => {
    const FAR = rule('Far', { mods: [{ q: 'range', v: 12 }] });
    const shot = (d: number, magic = false): string[] => {
      const t = put([`A${'.'.repeat(d - 1)}B`], { A: of(anc, { ...gear('wpn.longbow'), rules: [FAR] }, [5, 5, 0, 0]), B: foe() }, { dark: true });
      if (magic) t.set((s) => { s.zones.push({ id: s.nextId++, name: 'Murk', cells: [d], own: -1, dark: 'magical' } as never); });
      return damageRoll(t.start('A').act('attack:0', 'B')).dis.map((x) => x.toLowerCase());
    };
    expect([shot(r).includes('cover'), shot(r + 1).includes('cover'), shot(6, true).includes('cover')]).toEqual([false, true, true]);
    const t = put(['A...c...'], { A: of(anc), B: { ...foe(), at: [4, 0] } as never } as never, { dark: true } as never);
    if (t.u('B').sq < 0 || t.u('B').sq !== 4) t.set((s) => { s.units[1].at = 'in'; stand(s, s.units[1], 4); });
    expect(view(t.s, t.u('A'), t.u('B'))).toMatchObject({ ok: true, cover: true });
  });
  dark('rule.6-8.darkvision', 2195, 'dwarf', 12); dark('rule.6-8.superior-darkvision', 2197, 'deep-elf', 18);

  const fey = (id: string, line: number): void => it(`${id} (${line}): audit: an ally cannot put them to sleep, and Advantage meets Disadvantage`, () => {
    expect(has(cause(put(['A..B....'], { A: of('elf'), B: hero() }), 'B', cond('sleeping'), 'A'), 'A', 'sleeping')).toBe(false);
    expect(rolls(of('elf'), [{ op: 'check', who: 'tgt', ab: 'INT', fail: cond('frightened'), dis: '1' } as never])).toBe('plain');
    expect(rolls(of('elf', { cond: { frightened: 2 } }), [{ op: 'check', who: 'tgt', ab: 'SPI', pass: [{ op: 'uncond', to: 'tgt', c: 'frightened' }] }], hero())).toBe('adv');
  });
  fey('rule.6-8.fey-ancestry', 2199); fey('anc.elf.fey-ancestry', 2272);

  const stealth = (id: string, line: number): void => it(`${id} (${line}): audit: Cover from a sight line through a combatant never counts (R-138), nor does Cover past adjacency`, () => {
    const t = put(['ACB.....'], { A: of('halfling'), B: foe(), C: hero() });
    expect(view(t.s, t.u('B'), t.u('A')).cover).toBe(true);
    expect(hideDistance(t.s, t.u('A'), t.u('B'))).toBe(2);
    const d = (row: string): number => { const z = put([row], { A: of('halfling'), B: foe() }, { dark: true }); return hideDistance(z.s, z.u('A'), z.u('B')); };
    expect([d('A.B.....'), d('AB......')]).toEqual([0, 2]);
  });
  stealth('rule.6-8.naturally-stealthy', 2201); stealth('anc.halfling.naturally-stealthy', 2241);

  const sun = (id: string, line: number): void => it(`${id} (${line}): audit: thrown weapons are ranged attacks, a Light Source is Light, and Spot with INT relies on sight`, () => {
    const dis = (row: string, x: One, dk: boolean, b = 'attack:0'): boolean => damageRoll(put([row], { A: of('deep-elf', x, [3, 3, 0, 0]), B: foe() }, { dark: dk }).start('A').act(b, 'B')).dis.includes('Sunlight Sensitivity');
    expect(dis('A...B...', gear('wpn.handaxe'), false, 'attack:0:thrown')).toBe(true);
    const LAMP = rule('Lamp', { mods: [{ q: 'light', v: 3 }] });
    expect([dis('A...B...', { ...gear('wpn.shortbow'), rules: [LAMP] }, true), dis('A...B...', gear('wpn.shortbow'), true)]).toEqual([true, false]);
    const spot = (ab: Abs): string => mode(put(['A...B...'], { A: of('deep-elf', {}, ab), B: foe({ cond: { hidden: true } }) }).start('A').act('spot', 'B'));
    expect([spot([0, 0, 3, 0]), spot([0, 0, 0, 3])]).toEqual(['dis', 'plain']);
  });
  sun('rule.6-8.sunlight-sensitivity', 2203); sun('anc.deep-elf.sunlight-sensitivity', 2354);

  const fire = (id: string, line: number): void => it(`${id} (${line}): audit: two sources of Resistance halve once, and an odd number rounds down`, () => {
    const twice = rule('Cloak', { mods: [{ q: 'resist', v: 'fire' }] });
    expect([hurt(of('demonborn', { rules: [twice] }), 'fire', '9'), hurt(of('demonborn'), 'fire', '1')]).toEqual([4, 0]);
  });
  fire('rule.6-8.infernal-resistance', 2205); fire('anc.demonborn.infernal-resistance', 2370);
});

describe('audit: ancestry traits (6.9)', () => {
  it('anc.human.versatile (2225): audit: only a Human has it, and only for one score', () => {
    const r = (anc: string, p: string): number[] => record(db, { id: 'x', name: 'x', anc: `anc.${anc}`, bg: 'bg.soldier', cls: 'cls.fighter', talents: [], powers: [], items: [], picks: { 'anc.human.versatile': p } } as never).ab;
    const sum = (l: number[]): number => l.reduce((a, b) => a + b, 0), none = (anc: string): number[] => record(db, { id: 'x', name: 'x', anc: `anc.${anc}`, bg: 'bg.soldier', cls: 'cls.fighter', talents: [], powers: [], items: [] } as never).ab;
    expect([sum(r('human', 'SPI')) - sum(none('human')), sum(r('elf', 'SPI')) - sum(none('elf'))]).toEqual([1, 0]);
  });
  const KILL: Op[] = [{ op: 'damage', to: 'tgt', roll: '9', type: 'acid' }];
  it('anc.human.determined-resolve (2226): audit: it has no limit but Luck, and a second fall may use it again', () => {
    const t = cause(put(['A..B....'], { A: of('human', { hp: 5, luck: 2 }), B: foe() }).say('yes').dice([20, 12, 'SPI']), 'B', KILL, 'A');
    t.set((s) => { const u = s.units[0]; u.hp = 5; u.cond = []; }).say('yes').dice([20, 12, 'SPI']);
    cause(t, 'B', KILL, 'A');
    expect([t.u('A').hp, t.u('A').wounds, t.u('A').luck, t.u('A').injuries.length, t.left]).toEqual([0, 0, 0, 0, 0]);
  });
  it('anc.halfling.brave-heart (2242): audit: Immune whoever frightens them, and also as the result of a failed Check', () => {
    for (const b of [foe(), hero()]) expect(has(cause(put(['A..B....'], { A: of('halfling', {}, [0, 0, 0, -9]), B: b }), 'B', resist('SPI', [...cond('frightened'), ...cond('prone')]), 'A'), 'A', 'frightened')).toBe(false);
  });
  it('anc.dwarf.dwarven-resilience (2257): audit: the Poisoned condition is poison damage too, and half comes off before or after by the order of 5.1.1 only once', () => {
    const t = put(['A..B....'], { A: of('dwarf', { cond: { poisoned: 4 } }), B: foe() }).start('A').dice([4, 4]).end();
    expect(lost(t, 'A')).toBe(3);
    expect(rolls(of('dwarf'), resist('SPI', [], 'poison'))).toBe('adv');
  });
  it('anc.dwarf.heavy-step (2258): audit: every armour of the table, by its printed STR Req and DEX Pen', () => {
    const all = (JSON.parse(readFileSync(new URL('../../data/generated/armours.json', import.meta.url), 'utf8')) as { id: string; text: string }[]).filter((a) => a.id.startsWith('arm.')).map((a) => { const c = a.text.split('|').map((x) => x.trim()); return { id: a.id, str: Number(c[4]) || 0, pen: Number(c[5]) || 0 }; });
    expect(all.length).toBeGreaterThan(5);
    const dex = (anc: string, e: string): number => { const t = put(['A'], { A: of(anc, gear(e), [9, 5, 0, 0]) }); return abilityMod(t.s, t.u('A'), 'DEX'); };
    for (const a of all) expect([dex('human', a.id), dex('dwarf', a.id)], a.id).toEqual([5 + a.pen, 5 + (a.str >= 4 ? Math.min(0, a.pen + 1) : a.pen)]);
  });
  it('anc.elf.elven-grace (2273): audit: not after a Move that was stopped, nor after movement that a rule grants (R-140)', () => {
    const wall = rule('Snare', { on: [{ at: 'moveStep', do: [{ op: 'halt', who: 'self' }] }] });
    expect(asked(put(['A.......'], { A: of('elf', { rules: [wall] }) }).start('A').move(3, 0), /Elven Grace/)).toBe(false);
    expect(asked(put(['A.......'], { A: of('elf') }).start('A').move(3, 0), /Elven Grace/)).toBe(true);
    const t = put(['A.......'], { A: of('elf') });
    t.stop = true;
    cause(t, 'A', [{ op: 'move', who: 'self', d: 2 }]);
    t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [[1, 'w'], [2, 'w']] } as never });
    expect(t.ask!.point).toBe('act');
  });
  it('anc.gnome.gnome-cunning (2289): audit: a Pull and a Slide force movement, STR never has it, and an effect of their own is no enemy effect', () => {
    expect(rolls(of('gnome'), resist('SPI', [{ op: 'pull', to: 'tgt', d: 2 }]))).toBe('adv');
    expect(rolls(of('gnome'), resist('INT', [{ op: 'slide', to: 'tgt', d: 2 }]))).toBe('adv');
    expect(rolls(of('gnome'), resist('STR', [{ op: 'pull', to: 'tgt', d: 2 }]))).toBe('plain');
    expect(rolls(of('gnome'), resist('SPI', [{ op: 'damage', to: 'tgt', roll: '3', type: 'psychic' }]))).toBe('plain');
    expect(mode(cause(put(['A.......'], { A: of('gnome') }), 'A', [{ op: 'check', who: 'self', ab: 'SPI', fail: [{ op: 'cond', to: 'self', c: 'weakened' }] }]))).toBe('plain');
  });
  it("anc.gnome.artificers-touch (2290): audit: SPI has nothing of it, and a mechanical trap has", () => {
    const go = (ab: 'INT' | 'SPI', about: string): string => mode(cause(put(['A.......'], { A: of('gnome') }), 'A', [{ op: 'check', who: 'self', ab, about }], undefined, { interact: true }));
    expect([go('INT', 'mechanical trap'), go('SPI', 'mechanical'), go('INT', 'inscription')]).toEqual(['adv', 'plain', 'plain']);
  });
  it('anc.goblin.nimble-escape (2305): audit: Immobilized spends nothing, and each Goblin has their own use', () => {
    const t = put(['.CBA....', '........'], { A: of('goblin', { ap: 0 }), C: of('goblin', { ap: 0 }), B: foe({ ap: 3, ...gear('wpn.longsword') }, [3, 0, 0, 0]) }).start('B').act('attack:0', 'A').act('attack:0', 'C');
    expect(t.asked.filter((q) => /Nimble Escape/.test(q.title)).map((q) => q.u).sort()).toEqual([t.id('A'), t.id('C')].sort());
    const s = put(['.BA.....', '........'], { A: of('goblin', { ap: 0, cond: { immobilized: true } }), B: foe({ ap: 3, ...gear('wpn.longsword') }, [3, 0, 0, 0]) }).start('B').act('attack:0', 'A');
    expect(lost(s, 'A')).toBeGreaterThan(0);
    expect([asked(s, /Nimble Escape/), Object.keys(s.u('A').used).some((k) => k.includes('nimble-escape'))]).toEqual([false, false]);
  });
  it('anc.goblin.vicious-opportunist (2306): audit: an odd Max HP, a ranged attack, and the primary damage type', () => {
    const at = (hp: number): number => { const t = put(['A...B...'], { A: of('goblin', gear('wpn.shortbow'), [3, 3, 0, 0]), B: foe({ rec: { hpMax: 21 }, hp }) }).start('A').dice([6, 3]).act('attack:0', 'B'); return hp - t.u('B').hp; };
    // Half of 21 is 10.5: 10 is half or less, and 11 is not.
    expect([at(11), at(10)]).toEqual([6, 7]);
  });
  const AGG = (rows: string[], x: One = {}, w: Record<string, One> = { B: foe() }): Table => { const t = put(rows, { A: of('orc', x), ...w }); t.stop = true; return t.start('A'); };
  it('anc.orc.aggressive (2321): audit: each step brings the Orc closer (R-142)', () => {
    // From (0, 1), the step to (0, 0) is 1" and leads away from B: 8.5" in place of 8". The next one, to (1, 0), is 7.5" away.
    const t = AGG(['........', 'A.......B', '........'].map((r) => r.padEnd(9, '.')));
    t.answer('yes');
    expect(t.ask!.ctx).toMatchObject({ mode: 'walk', max: 4 });
    const w = t.s.map.w, before = t.u('A').sq;
    expect(before).toBe(w);
    expect(() => t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [[0, 'w'], [1, 'w']] } as never })).toThrow();
  });
  it('anc.orc.aggressive (2321): audit: an Immobilized Orc stays where it is, and goes on with its activation', () => {
    const t = AGG(['A....B..'], { cond: { immobilized: true } });
    if (/Aggressive/.test(t.ask!.title)) t.answer('yes');
    if (t.ask!.point !== 'act') t.answer('no');
    expect(t.u('A').sq).toBe(0);
    expect(t.ask!.point).toBe('act');
  });
  it('anc.orc.aggressive (2321): audit: it never becomes a free move because the nearest enemy is Hidden', () => {
    // B is Hidden, 5" to the west, and C is 8" to the east. Toward either of them the Orc must end nearer to one, and never sideways.
    const t = AGG(['..............', 'B....A.......C', '..............'], {}, { B: foe({ cond: { hidden: true } }), C: foe() });
    if (/Aggressive/.test(t.ask!.title)) t.answer('yes');
    if (t.ask!.point === 'act') return;
    if (!t.ask!.domain) t.answer(t.ask!.options.find((o) => o.u !== undefined)!.id);
    expect([t.id('B'), t.id('C')]).toContain(t.ask!.ctx.toward);
  });
  it('anc.orc.savage-attacks (2322): audit: a thrown weapon is no melee attack, and with Disadvantage it adds 2 once', () => {
    const big = foe({ rec: { hpMax: 60 } });
    expect(lost(put(['A...B...'], { A: of('orc', gear('wpn.handaxe'), [3, 1, 0, 0]), B: big }).start('A').dice([6, 6], [6, 2]).act('attack:0:thrown', 'B'), 'B')).toBe(6 + 2 + 3);
    expect(lost(put(['AB......'], { A: of('orc', gear('wpn.handaxe'), [3, 1, 0, 0]), B: big }).start('A').dice([6, 6], [6, 6], [6, 6], [6, 1]).act('attack:0', 'B'), 'B')).toBe(6 + 6 + 6 + 1 + 3 + 2);
    // A Human gets nothing.
    expect(lost(put(['AB......'], { A: of('human', gear('wpn.handaxe'), [3, 1, 0, 0]), B: big }).start('A').dice([6, 6], [6, 2]).act('attack:0', 'B'), 'B')).toBe(6 + 2 + 3);
  });
  it('anc.ratkin.teeth (2338): audit: DEX and never STR, and a Critical Hit explodes as with any melee weapon', () => {
    const bite = (ab: Abs, ...d: [number, number][]): number => lost(put(['AB......'], { A: of('ratkin', {}, ab), B: foe() }).start('A').dice(...d).act('nat:anc.ratkin.teeth', 'B'), 'B');
    expect([bite([5, 1, 0, 0], [4, 2]), bite([5, 1, 0, 0], [4, 4], [4, 3])]).toEqual([3, 8]);
    const t = put(['A.B.....'], { A: of('ratkin'), B: foe() }).start('A');
    expect(t.no('nat:anc.ratkin.teeth', 'B')).not.toBeNull();
  });
  it('anc.ratkin.pack-hunter (2339): audit: 1 for two allies too, for a ranged attack, and beside any square of a Large target', () => {
    const bow = (rows: string[], w: Record<string, One>, big = false): number => { const t = put(rows, { A: of('ratkin', gear('wpn.shortbow'), [3, 3, 0, 0]), B: foe(), ...w }); if (big) t.set((s) => { s.units[t.id('B')].sz = 2; }); return lost(t.start('A').dice([6, 3]).act('attack:0', 'B'), 'B'); };
    expect(bow(['A...BC..', '.....D..'], { C: hero(), D: hero() })).toBe(3 + 3 + 1);
    expect(bow(['A...BB..', '....BBC.'], { C: hero() }, true)).toBe(7);
    expect(bow(['A...B.C.'], { C: hero({ ...gear('wpn.glaive') }, [3, 3, 0, 0]) })).toBe(6);
  });
  const MAGIC = 'power:pow.arcane.arcane-bolt@anc.deep-elf.deep-elf-magic#act.cast';
  it('anc.deep-elf.deep-elf-magic (2355): audit: INT for a Cleric too, and a failed casting is the use of the round', () => {
    const t = put(['A...B...'], { A: of('deep-elf', { luck: 2, rec: { cls: 'cls.cleric', picks: { 'anc.deep-elf.deep-elf-magic': 'arcane-bolt' } } }, [0, 0, 1, 5]), B: foe() }).start('A').dice([20, 8, 'Casting']).act(MAGIC, 'B');
    expect(checks(t, 'A').at(-1)).toMatchObject({ ab: 'INT', total: 9 });
    expect([lost(t, 'B'), t.u('A').luck, t.u('A').ap]).toEqual([0, 1, 2]);
    expect(button(t, MAGIC)?.no).toMatch(/round/);
  });
  const legacy = (o: string): One => of('demonborn', pick('anc.demonborn.fiendish-legacy', `anc.demonborn.fiendish-legacy.${o}`));
  it('anc.demonborn.fiendish-legacy (2371): audit: fire damage alone calls for Ash Tongue, and an allied Push does not call for Cruel Insight', () => {
    expect(rolls(legacy('ash-tongue'), resist('DEX', [{ op: 'damage', to: 'tgt', roll: '2', type: 'fire' }]))).toBe('adv');
    expect(rolls(legacy('ash-tongue'), resist('DEX', [{ op: 'damage', to: 'tgt', roll: '2', type: 'ice' }]))).toBe('plain');
    expect(rolls(legacy('cruel-insight'), resist('SPI', [{ op: 'push', to: 'tgt', d: 2 }]), hero())).toBe('plain');
    expect(rolls(legacy('cruel-insight'), resist('INT', [{ op: 'push', to: 'tgt', d: 2 }]))).toBe('plain');
    expect(rolls(legacy('cruel-insight'), resist('SPI', [], 'choice'))).toBe('adv');
  });
  it('anc.drakeblood.draconic-resistance (2388): audit: the Breath of another type is not resisted, and without a fire pick fire is whole', () => {
    expect(hurt(of('drakeblood', pick('anc.drakeblood.draconic-resistance', 'poison')), 'poison', '9')).toBe(4);
    expect(hurt(of('drakeblood', pick('anc.drakeblood.draconic-resistance', 'poison')), 'fire', '9')).toBe(9);
  });
  it('anc.drakeblood.breath-weapon (2389): audit: a failed Check is the use of the round for both shapes, half of 7 is 3, and 1 AP is not enough', () => {
    const B = (k: string): string => `ability:anc.drakeblood.breath-weapon#act.${k}`;
    const go = (lvl: number, ap = 3): Table => put(['A.....BC'], { A: of('drakeblood', { ap, rec: { lvl, picks: { 'anc.drakeblood.draconic-resistance': 'acid' } } }), B: foe(), C: foe() }).start('A');
    const t = go(7).dice([20, 12, 'SPI'], [6, 2]).act(B('line'), { at: [0, 0], dir: 2 });
    // B is 6" away, and C is 7".
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([5, 0]);
    const f = go(7).dice([20, 2, 'SPI']).act(B('line'), { at: [0, 0], dir: 2 }).set((s) => { s.units[0].ap = 3; });
    expect([offered(f, B('line')), offered(f, B('cone'))]).toEqual([false, false]);
    expect(offered(go(7, 1), B('cone'))).toBe(false);
  });
});

describe('audit: Human Trinkets (6.7)', () => {
  const bag = (...l: (string | One)[]): One => gear(...l);
  it('rule.6-7 (2172): audit: carried Trinkets need no hand, and a Ring takes one of the Ring locations', () => {
    const t = put(['A'], { A: hero({ ...bag('wpn.dagger', 'wpn.dagger', 'trinket.4', 'trinket.8', 'trinket.8'), nrg: 5 }, [2, 2, 0, 0]) });
    expect(t.u('A').weapons).toHaveLength(2);
    expect(t.u('A').items.filter((i) => i.e === 'trinket.8').map((i) => i.slot).sort()).toEqual(['ring1', 'ring2']);
    expect(mode(cause(t, 'A', [{ op: 'check', who: 'self', ab: 'DEX' }], undefined, { interact: true }))).toBe('adv');
    expect(ware({ e: 'trinket.1' }, 1).price).toBe(4);
  });
  it('trinket.1 (2178): audit: 1 AP is not enough, a dead Hireling is no Hero, and what they suffered before is gone', () => {
    const DIE: Op[] = [{ op: 'damage', to: 'tgt', roll: '9', type: 'acid' }];
    const go = (b: One): Table => cause(put(['AB......', '......D.'], { A: hero(bag('trinket.1')), B: b, D: foe() }), 'D', DIE, 'B').end();
    const t = go(hero({ hp: 3, rec: { wounds: 2 }, cond: { poisoned: 6 } }));
    expect(t.u('B').at).toBe('dead');
    t.set((s) => { s.units[0].ap = 1; }).start('A');
    expect(t.no(USE(), 'B')).toMatch(/AP/);
    t.set((s) => { s.units[0].ap = 2; }).act(USE(), 'B');
    expect([t.u('B').hp, t.u('B').wounds, has(t, 'B', 'poisoned'), has(t, 'B', 'prone')]).toEqual([1, 2, false, true]);
    const h = go({ hire: 'hire.porter', hp: 1 });
    expect(h.start('A').no(USE(), 'B')).not.toBeNull();
  });
  it('trinket.2 (2179): audit: two lit Candles are one effect of one name (500), and give 1', () => {
    const t = put(['A..HB...', '...C....'], { A: hero(bag('trinket.2')), C: hero(bag('trinket.2')), H: { hire: 'hire.sellsword' }, B: foe() }).start('A').act(USE()).end().start('C').act(USE()).end().start('H').dice([6, 3]);
    t.act(legal.actions(t.s, t.s.ask!.u).find((b) => /^(nat|attack):/.test(b.id))!.id, 'B');
    expect(lost(t, 'B')).toBe(4);
  });
  it('trinket.3 (2180): audit: a second Ring in the round is still 2"', () => {
    // A is 6" away and counts as 4", B is 3" away. With 4" off, A would be nearer.
    const t = put(['A.....W..B'], { A: hero(bag('trinket.3')), B: hero(), W: { m: 'mon.dire-wolf' } }).start('A').act(USE()).act(USE());
    expect(primaryOf(t.s, t.u('W')).tied).toEqual([t.id('B')]);
  });
  const thing = (t: Table, x: number, kind: string): string => {
    const r = rule(`Thing${kind}`, { acts: [{ id: 'use', name: 'Use', cost: { ap: 1 }, do: [{ op: 'check', who: 'self', ab: 'DEX' }] }] });
    t.run((g) => { const o = addObj(g, { at: t.sq(x, 0), kind, name: kind, key: kind } as never); o.acts = [`${r}#act.use`]; });
    return `interact:${t.s.objs.at(-1)!.id}:${r}#act.use`;
  };
  it('trinket.4 (2181): audit: two Poles reach no farther than one (500), and a wall between stops them', () => {
    const go = (x: number, l: string[], row = 'A.......'): boolean => { const t = put([row], { A: hero(bag(...l)) }), b = thing(t, x, 'lever'); return offered(t.start('A'), b); };
    expect([go(2, ['trinket.4', 'trinket.4']), go(3, ['trinket.4', 'trinket.4'])]).toEqual([true, false]);
    expect(go(2, ['trinket.4'], 'A#......')).toBe(false);
  });
  it('trinket.5 (2182): audit: the Slippers do nothing against Prone from anything but a fall', () => {
    expect(has(cause(put(['A..B....'], { A: hero(bag('trinket.5')), B: foe() }), 'B', cond('prone'), 'A'), 'A', 'prone')).toBe(true);
  });
  it('trinket.6 (2183): audit: a 1 opens, an unlocked object is no target, and a diagonal neighbour is adjacent', () => {
    const t = put(['A...', '....'], { A: hero(bag('trinket.6')) });
    t.run((g) => { for (const [x, y, k, f] of [[1, 1, 'one', { locked: 1 }], [1, 0, 'open', {}]] as const) addObj(g, { at: t.sq(x, y), kind: 'chest', name: k, key: k, x: { ...f } } as never); });
    t.start('A');
    expect(t.no(USE(), { o: [1] })).not.toBeNull();
    t.dice([6, 1]).act(USE(), { o: [0] });
    expect(t.s.objs[0].x?.locked).toBe(0);
    expect(t.no(USE(), { o: [0] })).not.toBeNull();
  });
  it('trinket.7 (2184): audit: never above the maximum, and the last Wafer is the last', () => {
    const t = put(['A'], { A: hero({ rec: { items: [{ e: 'trinket.7', q: 1 }], cls: 'cls.wizard' } }) });
    t.set((s) => { s.units[0].nrg = s.units[0].nrgMax - 1; }).start('A').dice([6, 6]).act(USE());
    expect(t.u('A').nrg).toBe(t.u('A').nrgMax);
    expect(offered(t, USE())).toBe(false);
  });
  it('trinket.8 (2185): audit: it is no Power, so that Silenced and metal do not matter, and 1 NRG is not enough', () => {
    const V = 'ability:trinket.8#act.vanish', go = (x: One): Table => put(['A...B...'], { A: hero({ ...bag('trinket.8', 'wpn.longsword'), nrg: 2, ...x }, [3, 0, 0, 0]), B: foe() }).start('A');
    expect([offered(go({ cond: { silenced: true } }), V), offered(go({ nrg: 1 }), V)]).toEqual([true, false]);
    const t = go({}).act(V).end();
    expect(has(t, 'A', 'invisible')).toBe(true);
  });
  it('trinket.9 (2186): audit: only squares in LOS, and a third Summon is created before one of the three is dispelled (580)', () => {
    const t = put(['A.#.....', '..#.....', '###.....'], { A: hero(bag({ e: 'trinket.9', q: 3 })) }).start('A');
    t.stop = true;
    t.act(USE());
    expect(t.ask!.options.map((o) => o.sq).sort((a, b) => a! - b!)).toEqual([t.sq(1, 0), t.sq(0, 1), t.sq(1, 1)].sort((a, b) => a - b));
    t.answer(String(t.sq(1, 0)));
    t.act(USE()).answer(String(t.sq(0, 1)));
    t.act(USE());
    if (t.ask!.point === 'square') t.answer(String(t.sq(1, 1)));
    expect(t.ask!.title).toMatch(/dispelled/);
    expect(t.ask!.options).toHaveLength(3);
  });
  it('trinket.10 (2187): audit: the Heirloom is a Shortsword in the hand, with 1d6, STR, and the Level', () => {
    const t = put(['AB......'], { A: hero({ rec: { lvl: 3, items: [{ e: 'trinket.10', q: 1 }] } }, [2, 0, 0, 0]), B: foe() });
    expect(t.u('A').weapons).toHaveLength(1);
    expect(lost(t.start('A').dice([6, 3]).act('attack:0', 'B'), 'B')).toBe(3 + 2 + 3);
  });
});

// The second auditor's checks of what was corrected after the first audit.
describe('second audit: corrected entries (6.8, 6.9)', () => {
  const MAGIC = 'power:pow.arcane.arcane-bolt@anc.deep-elf.deep-elf-magic#act.cast';
  const wake = (rows: string[], w: Record<string, One>, x: One = {}): Table => { const t = put(rows, { A: of('orc', x), ...w }); t.stop = true; return t.start('A'); };
  const stealthy = (id: string, line: number): void => it(`${id} (${line}): second audit: Darkness is Cover from normal sight alone, and a combatant in between is none`, () => {
    const far = (b: One, row: string, dark: boolean): number => { const t = put([row], { A: of('halfling'), B: b, ...(row.includes('C') ? { C: foe() } : {}) }, { dark }); return hideDistance(t.s, t.u('A'), t.u('B')); };
    // B has Darkvision 12" (2193): no Cover from B at 12", and Cover at 13".
    expect([far(foe(), 'A...B', true), far({ ...of('orc'), side: 1 }, 'A...B', true), far({ ...of('orc'), side: 1 }, `A${'.'.repeat(12)}B`, true)]).toEqual([0, 2, 0]);
    expect(far(foe(), 'A.C.B', false)).toBe(2);
    // A Human in the same Darkness has 2".
    const h = put(['A...B'], { A: of('human'), B: foe() }, { dark: true });
    expect(hideDistance(h.s, h.u('A'), h.u('B'))).toBe(2);
  });
  stealthy('rule.6-8.naturally-stealthy', 2201);
  stealthy('anc.halfling.naturally-stealthy', 2241);
  const sunny = (id: string, line: number): void => it(`${id} (${line}): second audit: a thrown weapon, a lit square in a dark place, and Spot by the higher modifier`, () => {
    const dis = (w: string, act: string, row: string): string[] => damageRoll(put([row], { A: of('deep-elf', gear(w), [3, 3, 0, 0]), B: foe() }).start('A').act(act, 'B')).dis;
    expect([dis('wpn.handaxe', 'attack:0:thrown', 'A..B....'), dis('wpn.handaxe', 'attack:0', 'AB......')]).toEqual([['Sunlight Sensitivity'], []]);
    // It is the light on the Elf that counts, not the light on the target.
    const lamp = (row: string): string[] => {
      const t = put([row], { A: of('deep-elf', gear('wpn.shortbow'), [0, 3, 0, 0]), B: foe(), C: hero(gear('trinket.2')) }, { dark: true }).start('C').act(USE()).end();
      return damageRoll(t.start('A').act('attack:0', 'B')).dis.filter((x) => x === 'Sunlight Sensitivity');
    };
    expect([lamp('C..A....B'), lamp('A....B..C')]).toEqual([['Sunlight Sensitivity'], []]);
    // 1267: "whichever modifier is higher". The Deep Elf cannot dodge the Disadvantage on INT 3 with SPI 2.
    const spot = (i: number, s: number): string => { const t = put(['A...B...'], { A: of('deep-elf', {}, [0, 0, i, s]), B: foe({ cond: { hidden: true } }) }).start('A').act('spot', 'B'); return `${checks(t, 'A').at(-1)!.ab} ${mode(t)}`; };
    expect([spot(3, 2), spot(2, 3), spot(2, 2)]).toEqual(['INT dis', 'SPI plain', 'SPI plain']);
  });
  sunny('rule.6-8.sunlight-sensitivity', 2203);
  sunny('anc.deep-elf.sunlight-sensitivity', 2354);
  it('rule.6-9.rare-ancestries (2211): second audit: whatever the dice show, a taken place is never filled twice, and a free one may be', () => {
    for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) {
      const go = (rare: boolean): string => { let i = 0; const seq = [a, b, a, b, 0, 0]; return roll(db, draft('x'), 'anc', (k) => Math.min(k - 1, seq[i++] ?? 0), rare ? { rare } : {}).a.anc[0]; };
      expect(db.ancestries.get(go(true)).rare ?? false, `${a} ${b}`).toBe(false);
      if (a === 9) expect(db.ancestries.get(go(false)).rare).toBe(true);
    }
  });
  it('anc.orc.aggressive (2321): second audit: refused it is gone, 3" are too many, and Difficult Terrain costs its price', () => {
    const no = wake(['A.......B'], { B: foe() }).answer('no');
    expect([no.ask!.point, no.u('A').sq, no.u('A').ap]).toEqual(['act', 0, 3]);
    no.act('wait');
    expect(no.asked.filter((q) => /Aggressive/.test(q.title)).length).toBeLessThanOrEqual(1);
    const go = (row: string, n: number): (() => Table) => { const t = wake([row], { B: foe() }).answer('yes'); return () => t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: Array.from({ length: n }, (_, i) => [i + 1, 'w']) } as never }); };
    expect(go('A.......B', 3)).toThrow();
    expect(go('Add.....B', 2)).toThrow();
    expect(go('Add.....B', 1)().u('A').sq).toBe(1);
  });
  it('anc.orc.aggressive (2321): second audit: the nearest square of a Large enemy counts, and an ally is no enemy', () => {
    // W fills columns 0 and 1: 4" from the Orc in column 5. B, in column 10, is 5" away.
    const t = put(['W....A....B', '...........', '......C....'], { A: of('orc'), W: foe(), B: foe(), C: hero() });
    t.set((s) => { s.units[t.id('W')].sz = 2; }).stop = true;
    t.start('A').answer('yes');
    expect(t.ask!.ctx.toward).toBe(t.id('W'));
    expect(asked(wake(['A...C'], { C: hero() }), /Aggressive/)).toBe(false);
  });
  it('anc.deep-elf.deep-elf-magic (2355): second audit: a Wizard who also knows the spell casts it normally in the same round, and the last Luck is spent on the casting', () => {
    const t = put(['A...B...'], { A: of('deep-elf', { ap: 6, nrg: 3, luck: 1, rec: { cls: 'cls.wizard', powers: [SPARK], picks: { 'anc.deep-elf.deep-elf-magic': 'arcane-bolt' } } }, [0, 0, 2, 0]), B: foe({ hp: 60, rec: { hpMax: 60 } }) }).start('A');
    t.dice([20, 15], [12, 5]).act(MAGIC, 'B');
    expect([t.u('A').luck, t.u('A').nrg, t.u('A').ap, lost(t, 'B')]).toEqual([0, 3, 5, 7]);
    expect(button(t, MAGIC)!.no).toBeDefined();
    const nrg = db.powers.get(SPARK).nrg as number;
    t.dice([20, 15], [12, 4]).act(`power:${SPARK}`, 'B');
    expect([t.u('A').nrg, lost(t, 'B')]).toEqual([3 - nrg, 13]);
  });
  it('anc.deep-elf.deep-elf-magic (2355): second audit: the trait belongs to the Deep Elf, and the spell of the choice is the only one', () => {
    const x = (anc: string): Table => put(['A...B...'], { A: of(anc, { luck: 2, rec: { picks: { 'anc.deep-elf.deep-elf-magic': 'arcane-bolt' } } }, [0, 0, 2, 0]), B: foe() }).start('A');
    const l = (t: Table): string[] => legal.actions(t.s, t.s.ask!.u).filter((b) => b.id.includes('deep-elf-magic')).map((b) => b.id);
    expect([l(x('deep-elf')), l(x('elf'))]).toEqual([[MAGIC], []]);
    const met = put(['A...B...'], { A: of('deep-elf', { luck: 2, rec: { items: [{ e: 'arm.gambeson', q: 1 }], picks: { 'anc.deep-elf.deep-elf-magic': 'arcane-bolt' } } }, [0, 0, 2, 0]), B: foe() }).start('A');
    expect(offered(met, MAGIC)).toBe(true);
  });
});

describe('second audit: corrected Human Trinkets (6.7)', () => {
  const DIE: Op[] = [{ op: 'damage', to: 'tgt', roll: '9', type: 'acid' }];
  const tomb = (rows: string[], a: One = gear('trinket.1'), x: One = {}): Table => { const t = cause(put(rows, { A: hero(a), B: hero({ hp: 3, rec: { wounds: 2 }, ...x }), D: foe() }), 'D', DIE, 'B').end(); expect(t.u('B').at).toBe('dead'); return t.start('A'); };
  it('trinket.1 (2178): second audit: a weapon of Reach does not bring the dead closer, a corner does, and the Glyph works once', () => {
    const long = gear('trinket.1', 'wpn.glaive');
    expect(tomb(['A.B.....', '......D.'], long).no(USE(), 'B')).not.toBeNull();
    const t = tomb(['A.......', '.B....D.'], long);
    t.set((s) => { s.units[0].ap = 4; }).act(USE(), 'B');
    expect([t.u('B').hp, t.u('B').wounds, t.u('A').ap]).toEqual([1, 2, 2]);
    expect(button(t, USE())?.no ?? 'gone').toBeTruthy();
    expect(t.u('A').items.filter((i) => i.e === 'trinket.1' && i.q > 0)).toHaveLength(0);
  });
  it('trinket.1 (2178): second audit: a death that cannot be reversed costs neither AP nor the Glyph', () => {
    const lock = rule('Final', { mods: [{ q: 'noRise' }] });
    const t = tomb(['AB......', '......D.'], gear('trinket.1'), { rules: [lock] });
    expect(t.no(USE(), 'B')).not.toBeNull();
    expect([t.u('A').ap, t.u('A').items.filter((i) => i.e === 'trinket.1')[0].q]).toEqual([3, 1]);
  });
  const swing = (t: Table, r: number, tgt = 'B'): number => { const was = t.u(tgt).hp, n = t.u(t.s.ask!.u).chain ? 2 : 1; t.dice(...Array.from({ length: n }, (): [number, number] => [6, r])).act(legal.actions(t.s, t.s.ask!.u).find((b) => /^(nat|attack):/.test(b.id))!.id, tgt); return was - t.u(tgt).hp; };
  const big = (): One => foe({ hp: 60, rec: { hpMax: 60 } }), sell = { hire: 'hire.sellsword' };
  it('trinket.2 (2179): second audit: with one Candle 13" away the near one serves, and with both far the attack is spent', () => {
    const go = (row: string): Table => put([row], { A: hero(gear('trinket.2')), C: hero(gear('trinket.2')), H: sell, B: big() }).start('A').act(USE()).end().start('C').act(USE()).end().start('H');
    const near = go(`A${'.'.repeat(12)}HBC`);
    expect(swing(near, 3)).toBe(4);
    near.end().set((s) => { stand(s, s.units[near.id('A')], 8); s.units[near.id('H')].ap = 2; }).start('H');
    expect(swing(near, 3)).toBe(3);
  });
  it('trinket.2 (2179): second audit: put out it helps nobody, and the extra damage has the type of the attack', () => {
    const t = put(['A..HB...'], { A: hero(gear('trinket.2')), H: sell, B: big() }).start('A').act(USE()).act(USE()).end().start('H');
    expect(swing(t, 3)).toBe(3);
    const lit = (av: One): number => { const z = put(['A..HB...'], { A: hero(gear('trinket.2')), H: sell, B: { ...big(), ...av } }).start('A').act(USE()).end().start('H'); return swing(z, 3); };
    // 5.4.3: AV reduces slashing damage, the additional 1 as well.
    expect([lit({}), lit({ av: 1 }), lit({ av: 4 })]).toEqual([4, 3, 0]);
  });
  const heir = (lvl: number, items: (string | One)[], ab: Abs = [2, 0, 0, 0]): Table => put(['AB......'], { A: hero({ rec: { lvl, ...(gear(...items).rec as object) } }, ab), B: big() }).start('A');
  it('trinket.10 (2187): second audit: X stops at 5, a Total Miss deals nothing, and a Critical Hit does not double it', () => {
    const hit = (lvl: number, ...d: [number, number][]): number => { const t = heir(lvl, ['trinket.10']).dice(...d).act('attack:0', 'B'); expect(t.left).toBe(0); return lost(t, 'B'); };
    expect([hit(1, [6, 3]), hit(5, [6, 3]), hit(6, [6, 3]), hit(10, [6, 3])]).toEqual([3 + 2 + 1, 3 + 2 + 5, 3 + 2 + 5, 3 + 2 + 5]);
    expect([hit(5, [6, 1]), hit(5, [6, 6], [6, 2])]).toEqual([0, 6 + 2 + 2 + 5]);
  });
  it('trinket.10 (2187): second audit: the bonus is that of this sword, not of the one in the other hand', () => {
    const t = heir(4, ['trinket.10', 'wpn.dagger'], [2, 1, 0, 0]), l = legal.actions(t.s, t.s.ask!.u).filter((b) => /^attack:\d$/.test(b.id));
    expect(l).toHaveLength(2);
    const got = l.map((b) => { const z = heir(4, ['trinket.10', 'wpn.dagger'], [2, 1, 0, 0]), die = z.u('A').weapons[Number(b.id.at(-1))]; const it = z.u('A').items[die.i].e; z.dice([it === 'trinket.10' ? 6 : 4, 3]).act(b.id, 'B'); return [it, lost(z, 'B'), z.left]; });
    // 3 on the die, STR 2, and the Level 4 for the Heirloom alone. The Dagger has Finesse (3587) and adds DEX 1.
    expect(got).toEqual([['trinket.10', 3 + 2 + 4, 0], ['wpn.dagger', 3 + 1, 0]]);
    // Two Heirlooms: each adds its own X once.
    expect(lost(heir(4, ['trinket.10', 'trinket.10']).dice([6, 3]).act('attack:0', 'B'), 'B')).toBe(3 + 2 + 4);
  });
});

it('anc.human.determined-resolve (2226): a failed Check costs the Luck Point and the Wound, and a passed one spares the Wound, the Injury, and nothing else', () => {
  for (const [nat, wounds] of [[11, 1], [12, 0]] as const) {
    const t = put(['AB'], { A: hero({ rules: ['anc.human.determined-resolve'], hp: 2, luck: 2 }), B: foe({ ap: 3, ...gear('wpn.longsword') }, [3, 0, 0, 0]) });
    t.start('B').say('Determined Resolve').dice([10, 6], [20, nat], ...(wounds ? [[20, 2]] as [number, number][] : [])).act('attack:0', 'A');
    const u = t.u('A');
    expect([nat, u.hp, u.wounds, u.luck, u.cond.map((c) => c.c).filter((c) => c === 'knockedOut' || c === 'prone').sort(), t.left]).toEqual([nat, 0, wounds, 1, ['knockedOut', 'prone'], 0]);
  }
});

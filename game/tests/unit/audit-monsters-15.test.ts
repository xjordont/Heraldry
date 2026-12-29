// The audit of the Bosses from the Frost Bailiff Magistrate to Vossegar. Every number is worked out by hand from 10157 to 10539.
import { beforeAll, describe, expect, it } from 'vitest';
import { compile, type ECtx } from '../../src/engine/expr.ts';
import { openSrc } from '../../src/engine/flow.ts';
import { avPlan } from '../../src/engine/hp.ts';
import { flag, maxHp, mods } from '../../src/engine/query.ts';
import { G2, dist } from '../../src/engine/space.ts';
import { TAG, type AiNote, type CondName, type DmgType, type Unit } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { ready, table, type Roll, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-15'); });

const BAILIFF = 'mon.the-frost-bailiff-magistrate', PRINCE = 'mon.the-sun-crowned-prince', WARDEN = 'mon.the-antlered-warden-of-the-tithe',
  VOICE = 'mon.the-voice-beneath-the-bells', MAEL = 'mon.maelthorn-the-verdant', SIRRACH = 'mon.sirrach-the-black', VISATH = 'mon.visath-the-white',
  KHORRUN = 'mon.khorrun-the-dracolich', VOSSEGAR = 'mon.vossegar-of-the-flooded-cathedral', SONG = `${VOICE}.heard-the-song`;
const field = (rows: string[], m: string, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) who[ch] = ch === 'W' ? { m, ...h.W } : h[ch]?.m || h[ch]?.hire ? (h[ch] as Who) : { plain: [0, 0, 0, 0], hp: 200, ...h[ch] };
  return table({ rows, who, ...o });
};
const d = (die: number, why: string, ...faces: number[]): Roll[] => faces.map((r) => [die, r, why]);
const has = (t: Table, x: string, c: CondName): boolean => t.u(x).cond.some((k) => k.c === c);
const col = (t: Table, x: string): number => t.u(x).sq % t.s.map.w;
const lost = (t: Table, x: string): number => 200 - t.u(x).hp;
const steps = (t: Table): string[] => (t.last.filter((e) => e.t === 'ai') as unknown as AiNote[]).filter((n) => n.by === 'step').map((n) => n.name!);
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const ask = (t: Table, x: string, expr: string, y = x): number => { const a = t.id(x), b = t.id(y); return Number(compile(expr)({ s: t.s, self: a, tgt: b, by: b, own: a, it: b, src: null, e: {} } as ECtx)); };
const suffer = (t: Table, x: string, type: DmgType, n: number): number => { const was = t.u(x).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(x)], aff: [t.id(x)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(x)], base: [], flat: [{ n, type }], plain: true, noAv: true }); }); return was - t.u(x).hp; };
const hex = (t: Table, by: string, x: string, ...c: CondName[]): void => { t.run((g) => { const src = openSrc(g, { k: 'ability', by: t.id(by), ent: 'test', name: 'Hex', harmful: true, tg: [t.id(x)], aff: [t.id(x)] }); for (const k of c) addCond(g, g.s.units[t.id(x)], k, { by: t.id(by), src }); }); };
const sing = (t: Table, x: string): boolean => t.u(x).rules.some((r) => r.r === SONG);
const seek = (make: (seed: number) => Table, ok: (t: Table) => boolean): Table => { for (let seed = 1; seed <= 400; seed++) { const t = make(seed).start('W'); if (ok(t)) return t; } throw new Error('no seed gives that activation'); };
const hard = (t: Table, x: number, y: number): boolean => (G2(t.s).tags[t.sq(x, y)] & TAG.difficult) !== 0;
/** Other ground in columns `xs` of the first three rows. */
const flood = (t: Table, xs: number[], tag: number): Table => t.set((s) => { const tags = s.map.tags.slice(); for (let y = 0; y < 3; y++) for (const x of xs) tags[y * s.map.w + x] = tag; s.map = { ...s.map, tags }; });
const no2: Roll[] = [[6, 1, 'AI Step 1'], [6, 1, 'AI Step 2']], five: Roll[] = [[6, 1, 'AI Step 1'], [6, 5, 'AI Step 2']];

/** id, HP for each point of Boss Scale, AV, SPD, Size in squares, and the other ways to move: 10318 to 10539. */
const BOSS: [string, number, number, number, number, number, Record<string, number>][] = [
  [BAILIFF, 10318, 100, 7, 6, 1, { fly: 4 }], [PRINCE, 10340, 93, 6, 7, 1, {}], [WARDEN, 10362, 100, 7, 8, 2, {}], [VOICE, 10386, 96, 6, 7, 0, { fly: 6 }],
  [MAEL, 10409, 92, 6, 8, 3, { fly: 12, swim: 7 }], [SIRRACH, 10435, 87, 6, 8, 3, { fly: 12, burrow: 5 }], [VISATH, 10461, 89, 6, 7, 3, { fly: 12 }],
  [KHORRUN, 10488, 94, 6, 7, 3, { fly: 10 }], [VOSSEGAR, 10514, 96, 6, 7, 3, { fly: 10, swim: 10 }]];
const rowsFor = (sz: number, tail = '..........A'): string[] => (sz === 3 ? ['WWW', 'WWW', 'WWW'] : sz === 2 ? ['WW', 'WW'] : ['W']).map((r, y) => r + (y ? '.'.repeat(tail.length) : tail));

describe('profiles and shared abilities', () => {
  for (const [id, line, hp, av, spd, sz, go] of BOSS) {
    it(`${id} (${line}) audit: HP for three Heroes and a Hireling, AV, SPD, Size, and CV 200`, () => {
      const t = field(rowsFor(sz, '......ABC.H'), id, { H: { hire: 'hire.guard' } }, { size: 3 }), u = t.u('W');
      expect([maxHp(t.s, u), avPlan(t.s, u, null, -1, false).n, ask(t, 'W', 'self.spd'), u.sz, ask(t, 'W', 'self.cv')]).toEqual([hp * 3, av, spd, sz, 200]);
    });
    for (const [mode, n] of Object.entries(go)) it(`${id}.${mode} audit: ${n}"`, () => { expect(ask(field(rowsFor(sz), id), 'W', `speedBy(self, '${mode}')`)).toBe(n); });
    if (id !== WARDEN && id !== VOICE) it(`${id}.resistant audit: half of 9 arcane is 4, and half of 1 is 0`, () => {
      const t = field(rowsFor(sz), id); expect([suffer(t, 'W', 'arcane', 9), suffer(t, 'W', 'arcane', 1), suffer(t, 'W', 'holy', 9)]).toEqual([4, 0, 9]);
    });
    if ([BAILIFF, PRINCE, VOICE, KHORRUN].includes(id)) it(`${id}.undead audit: an enemy's Poisoned and Bleeding do nothing, and Weakened still lands`, () => {
      const t = field(rowsFor(sz), id); hex(t, 'A', 'W', 'poisoned', 'bleeding', 'frightened', 'sleeping'); hex(t, 'A', 'W', 'weakened'); hex(t, 'A', 'W', 'weakened');
      expect([ask(t, 'W', 'self.undead'), ...(['poisoned', 'bleeding', 'frightened', 'sleeping', 'weakened'] as CondName[]).map((c) => has(t, 'W', c))]).toEqual([1, false, false, false, false, true]);
    });
  }
  it(`${WARDEN}.plant and ${WARDEN}.vulnerable audit: Weakened still lands, and 7 fire is 14`, () => {
    const t = field(rowsFor(2), WARDEN); hex(t, 'A', 'W', 'poisoned', 'bleeding', 'weakened');
    expect([has(t, 'W', 'poisoned'), has(t, 'W', 'bleeding'), has(t, 'W', 'weakened'), suffer(t, 'W', 'fire', 7), suffer(t, 'W', 'holy', 7)]).toEqual([false, false, true, 14, 7]);
  });
  const IMM: [string, DmgType[]][] = [[VOICE, ['psychic']], [MAEL, ['poison']], [VISATH, ['ice']], [KHORRUN, ['lightning', 'necrotic']], [VOSSEGAR, ['acid']]];
  for (const [id, l] of IMM) it(`${id}.immune audit: ${l.join(' and ')}, and none of the other types`, () => {
    const t = field(rowsFor(id === VOICE ? 0 : 3), id);
    expect((['psychic', 'poison', 'ice', 'lightning', 'necrotic', 'acid'] as DmgType[]).filter((x) => suffer(t, 'W', x, 4) === 0)).toEqual((['psychic', 'poison', 'ice', 'lightning', 'necrotic', 'acid'] as DmgType[]).filter((x) => l.includes(x)));
  });
  it(`${VOICE}.small audit: a Large Hero side changes nothing, and it takes one square`, () => { const t = field(['WA'], VOICE); expect([t.u('W').sz, dist(t.s, t.u('W'), t.u('A'))]).toEqual([0, 2]); });
  for (const [id, r] of [[PRINCE, 10], [MAEL, 6], [SIRRACH, 6], [VISATH, 6], [KHORRUN, 6], [VOSSEGAR, 6]] as [string, number][]) {
    it(`${id}.${id === PRINCE ? 'terror-aura' : 'frightful-presence'} audit: at ${r}" and not at ${r + 1}", not on a pass, and no Monster`, () => {
      const sz = id === PRINCE ? 1 : 3, at = (n: number, h: Partial<Who> = {}): Table => field(rowsFor(sz, '.'.repeat(n - 1) + 'A'), id, { A: h });
      const run = (n: number, face: number): Table => at(n).set((s) => { s.opts.script = undefined; }).dice([20, face, ''], [20, face, '']).start('A');
      expect([has(run(r, 2), 'A', 'frightened'), has(run(r, 19), 'A', 'frightened'), has(run(r + 1, 2), 'A', 'frightened')]).toEqual([true, false, false]);
      expect(has(at(r, { m: 'mon.briarling', side: 0 }).start('A'), 'A', 'frightened')).toBe(false);
    });
  }
  for (const id of [MAEL, VOSSEGAR]) it(`${id}.amphibious audit: in Deep Water it attacks without Disadvantage`, () => {
    // One more d8 for any of the three attacks would not be in the script.
    const t = flood(field(['WWWA', 'WWW.', 'WWW.'], id), [0, 1, 2], TAG.deep | TAG.natural);
    expect(ask(t, 'W', 'self.swimming')).toBe(1);
    t.dice(...(id === MAEL ? [no2[0]] : no2), ...d(8, 'Bite', 2, 2), ...d(8, 'Claws', 2, 2)).start('W');
    expect([lost(t, 'A'), t.left]).toEqual([8 + 5 + 5, 0]);
  });
  it(`${VISATH}.ice-glide audit: only ice, and not mud`, () => { const t = field(rowsFor(3), VISATH); expect(mods(t.s, 'ignoreTerrain', t.id('W')).map((a) => String(a.m.raw))).toEqual(['ice']); });
  it(`${SIRRACH}.darkvision audit: ordinary Darkness hides nobody at 9"`, () => {
    const at = (n: number, id = SIRRACH): number => { const t = field(rowsFor(3, '.'.repeat(n - 1) + 'A'), id, {}, { dark: true }); return ask(t, 'W', 'cover(tgt, self)', 'A'); };
    expect([at(9), at(10) > 0]).toEqual([0, true]);
  });
});

describe('Created Monsters (7655)', () => {
  const RAISE: [string, string, string, number, number, number][] = [[BAILIFF, 'summon-the-court', 'mon.white-court-guard', 2, 6, 1], [PRINCE, 'raise-the-tomb-court', 'mon.skeleton-warrior', 2, 6, 1],
    [WARDEN, 'call-the-wild-court', 'mon.briarling', 2, 8, 2], [MAEL, 'the-forest-answers', 'mon.forest-troll', 1, 6, 3], [KHORRUN, 'raise-the-drowned-ledger', 'mon.skeleton-warrior', 1, 6, 3]];
  for (const [id, key, m, n, r, sz] of RAISE) it(`${id}.${key} audit: ${n} within ${r}", in the Boss's Group, awake, worth 0 CV`, () => {
    let far = 0;
    for (let seed = 1, seen = 0; seed <= 200 && seen < 12; seed++) {
      const t = field(rowsFor(sz), id, {}, { seed }).set((s) => { s.units[0].hp = s.units[0].hp; }); if (id === MAEL) t.set((s) => { s.units[t.id('W')].hp = 1; });
      const before = t.s.units.length, spot = { ...t.u('W') } as Unit; t.start('W');
      if (!t.last.some((e) => e.t === 'ai' && (e as unknown as AiNote).by === 'step') || t.s.units.length === before) continue;
      seen++;
      const l = t.s.units.slice(before); expect(l.map((x) => x.key)).toEqual(Array(n).fill(m));
      for (const x of l) { far = Math.max(far, dist(t.s, spot, x) / 2); expect([x.side, x.group, t.s.groups.find((g) => g.units.includes(x.id))!.awake, ask(t, 'W', 'tgt.cv', x.id as never)]).toEqual([t.u('W').side, t.u('W').group, true, 0]); }
    }
    expect(far).toBeGreaterThan(1); expect(far).toBeLessThanOrEqual(r);
  });
});

describe('The Frost Bailiff Magistrate', () => {
  const quiet: Roll = [6, 1, 'Stillness'];
  it(`${BAILIFF}.final-judgement (10328) audit: the lowest HP at 12", not the nearer one, and not one behind a wall`, () => {
    const t = field(['W...........A', '.............', 'B............', '.............', '..........#C.'], BAILIFF, { A: { hp: 60 }, B: { hp: 150 }, C: { hp: 10 } });
    t.dice(quiet, ...five, ...d(8, 'Sentence', 2, 2), [20, 19, ''], ...d(8, 'Sentence', 2, 2), [20, 19, '']).start('W');
    expect([attacks(t)[0], has(t, 'A', 'slowed'), has(t, 'C', 'slowed')]).toEqual(['Sentence of Ice>A', true, false]);
  });
  it(`${BAILIFF}.final-judgement (10328) audit: one Immune to ice makes no Check, and becomes Slowed`, () => {
    const t = field(['W.....A'], BAILIFF, { A: { m: 'mon.ice-wraith', side: 0 } }).dice(quiet, ...five, ...d(8, 'Sentence', 2, 2), ...d(8, 'Sentence', 2, 2)).start('W');
    expect([has(t, 'A', 'immobilized'), has(t, 'A', 'slowed'), t.left]).toEqual([false, true, 0]);
  });
  it(`${BAILIFF}.sentence-of-ice (10331) audit: AV does not stop ice, and the attack alone never Slows`, () => {
    const t = field(['W......A'], BAILIFF, { A: { av: 5 } }).dice(quiet, ...no2, ...d(8, 'Sentence', 2, 3), [20, 19, '']).start('W');
    expect([lost(t, 'A'), has(t, 'A', 'slowed'), has(t, 'A', 'immobilized')]).toEqual([9, false, false]);
  });
  it(`${BAILIFF}.sentence-of-stillness (10336) audit: nobody behind a wall and none of its own, 9 halves to 4, and it ends with the round`, () => {
    const t = field(['W...A', '#....', 'B....', 'S....'], BAILIFF, { S: { m: 'mon.skeleton-warrior', side: 2 } });
    t.dice([6, 6, 'Stillness'], [20, 19, ''], ...d(8, 'Stillness', 4, 5), ...no2, ...d(8, 'Sentence', 2, 2), [20, 19, '']).start('W');
    expect([lost(t, 'A'), lost(t, 'B'), has(t, 'A', 'stunned')]).toEqual([4 + 8, 0, false]);
    const u = field(['W...A'], BAILIFF).dice([6, 6, 'Stillness'], [20, 2, ''], ...d(8, 'Stillness', 4, 5), ...no2, ...d(8, 'Sentence', 2, 2), [20, 19, ''], [20, 19, '']);
    u.start('W'); expect([lost(u, 'A'), has(u, 'A', 'stunned')]).toEqual([17, true]);
    u.free().round(); expect(has(u, 'A', 'stunned')).toBe(false);
  });
  it(`${BAILIFF}.aura-of-frozen-law (10337) audit: 4" by straight measure, no ally, and not through a wall`, () => {
    // (2, 3) is 3.6" away, and (3, 3) is 4.2".
    const t = field(['W...ABS', '.......', '.......', '..CD...'], BAILIFF, { S: { m: 'mon.briarling', side: 2 } }), f = (x: string, y = t): boolean => flag(y.s, 'allDifficult', y.id(x));
    expect(['A', 'B', 'C', 'D', 'W'].map((x) => f(x))).toEqual([true, false, true, false, false]);
    const w = field(['W#A', 'S..'], BAILIFF, { S: { m: 'mon.briarling', side: 2 } });
    expect([f('A', w), f('S', w)]).toEqual([false, false]);
  });
});

describe('The Sun-Crowned Prince', () => {
  it(`${PRINCE}.searing-decree (10349) audit: it burns the Prince's own as well, with one roll`, () => {
    // A stands among four Guards: every circle of 3" over A has one of them in it.
    const guard = { m: 'mon.briarling', side: 2 as const, hp: 90 }, t = seek((seed) => field(['..........S..', 'W........TAU.', '..........V..'], PRINCE, { S: guard, T: guard, U: guard, V: guard }, { seed }), (x) => steps(x)[0] === 'Searing Decree');
    const hit = t.ev.filter((e) => e.t === 'damage' && e.ent === `${PRINCE}.searing-decree`).map((e) => e.u as number);
    const rolls = t.last.filter((e) => e.t === 'damage.roll') as unknown as { total: number }[];
    expect([rolls.length, lost(t, 'A')]).toEqual([1, rolls[0].total]); expect(hit).toContain(t.id('A')); expect(hit.length).toBeGreaterThan(1);
  });
  it(`${PRINCE}.sceptre-of-the-sealed-court (10353) audit: necrotic, past any AV`, () => { const t = field(['WA'], PRINCE, { A: { av: 5 } }).dice(...no2, ...d(8, 'Sceptre', 1, 2)).start('W'); expect(lost(t, 'A')).toBe(7); });
  it(`${PRINCE}.sunfire-bolt (10354) audit: d6, past any AV, from where the Prince stands`, () => { const t = field(['W...........A'], PRINCE, { A: { av: 5 } }).dice(...no2, ...d(6, 'Sunfire', 1, 2)).start('W'); expect([lost(t, 'A'), col(t, 'W')]).toEqual([7, 0]); });
  it(`${PRINCE}.royal-authority (10358) audit: two Princes give one +1, each to the other, and nothing to Undead of the enemy`, () => {
    const t = field(['WSPE'], PRINCE, { S: { m: 'mon.skeleton-warrior', side: 2 }, P: { m: PRINCE, side: 2 }, E: { m: 'mon.skeleton-warrior', side: 0 } }), av = (x: string): number => avPlan(t.s, t.u(x), null, -1, false).n;
    expect([av('S') - av('E'), av('W'), av('P')]).toEqual([1, 7, 7]);
  });
});

describe('The Antlered Warden of the Tithe', () => {
  const quiet: Roll = [6, 1, 'Stamp'];
  it(`${WARDEN}.enforce-the-tithe (10372) audit: two objectives before one, though farther, and loot is no objective`, () => {
    const t = field(['WW...B.C..A', 'WW.........'], WARDEN); t.run((g) => { const s = g.s, give = (x: string, kind: string): void => { const id = s.objs.length; s.objs.push({ id, kind, name: kind, key: kind, sq: -1, held: t.id(x), x: {} } as never); s.units[t.id(x)].carry.push(id); }; give('B', 'loot'); give('B', 'loot'); give('B', 'loot'); give('C', 'objective'); give('A', 'objective'); give('A', 'objective'); });
    t.dice(quiet, ...five, [20, 2, ''], ...d(6, '', 1, 1), [20, 19, ''], [20, 19, ''], [2, 1, ''], ...d(8, '', 1, 1)); t.start('W');
    // Pulled 4" from column 10. C, at 7, is in the way of a straight line, and the Pull may bend.
    expect([has(t, 'A', 'immobilized'), has(t, 'B', 'immobilized'), has(t, 'C', 'immobilized')]).toEqual([true, false, false]);
  });
  it(`${WARDEN}.antler-charge (10375) audit: AV counts against piercing`, () => {
    const t = seek((seed) => field(['WWA', 'WW.'], WARDEN, { A: { av: 3 } }, { seed }), (x) => !steps(x).length && attacks(x)[0] === 'Antler Charge>A' && !x.last.some((e) => e.t === 'roll' && e.why === 'Thundering Stamp' && e.r === 6));
    const r = t.last.find((e) => e.t === 'damage.roll') as unknown as { dice: { r: number }[] };
    expect(lost(t, 'A')).toBe(r.dice.reduce((n, x) => n + x.r, 0) + 4 - 3);
  });
  it(`${WARDEN}.wild-staff (10376) audit: no Check if AV stops it all`, () => { const t = field(['WW.A', 'WW..'], WARDEN, { A: { av: 30 } }).dice(quiet, ...no2, ...d(6, 'Staff', 2, 3)).start('W'); expect([lost(t, 'A'), has(t, 'A', 'slowed'), t.left]).toEqual([0, false, 0]); });
  it(`${WARDEN}.charge (10380) audit: 3" is too short`, () => { const t = field(['WW.....A', 'WW......'], WARDEN).set((s) => { s.units[t0(s)].sq = 5; }).dice(quiet, ...no2, ...d(6, 'Staff', 2, 3), [20, 19, '']).start('W'); expect([col(t, 'W'), lost(t, 'A'), t.left]).toEqual([2, 9, 0]); });
  const t0 = (s: { units: Unit[] }): number => s.units.findIndex((u) => u.kind === 'hero');
  it(`${WARDEN}.thundering-stamp (10473) audit: on every enemy but not through a wall, and on none of its own`, () => {
    // RC532 772: "Find who is affected as for an Aura of that size", which Blocking Terrain stops (751).
    const t = field(['WW#A.', 'WWS..', '..B..'], WARDEN, { S: { m: 'mon.briarling', side: 2 } }).dice([6, 6, 'Stamp'], ...d(8, 'Stamp', 2, 3), ...no2, [2, 2, ''], ...d(6, 'Staff', 2, 2), [20, 19, '']);
    const own = t.u('S').hp; t.start('W');
    const l = t.ev.filter((e) => e.t === 'damage' && e.ent === `${WARDEN}.thundering-stamp`).map((e) => [e.u, e.n]);
    expect([l.sort(), t.u('S').hp]).toEqual([[[t.id('B'), 5]], own]);
  });
  it(`${WARDEN}.forest-stride (10382) audit: a full 8" over mud, and no farther`, () => { const t = field(['WWddddddddddA', 'WWddddddddddd'], WARDEN).dice(quiet, ...no2).start('W'); expect([col(t, 'W'), attacks(t)]).toEqual([8, []]); });
  it(`${WARDEN}.verdant-regeneration (10383) audit: 15 for three Heroes, never past Max HP, and two fires before the first time stop it once`, () => {
    const t = field(['WW......ABC', 'WW.........'], WARDEN, {}, { size: 3 }), phase = (): number => { const was = t.u('W').hp; t.run((g) => { g.fire('monsterPhaseStart', { u: t.id('W') }); }); return t.u('W').hp - was; };
    suffer(t, 'W', 'fire', 10); suffer(t, 'W', 'fire', 10); suffer(t, 'W', 'acid', 4);
    expect([phase(), phase(), phase(), phase(), phase()]).toEqual([0, 15, 15, 14, 0]);
  });
});

describe('The Voice Beneath the Bells', () => {
  const quiet: Roll = [6, 1, 'Chorus'];
  it(`${VOICE}.the-song (10395) audit: no Hireling and nobody behind a wall, and a natural 1 sleeps whatever the SPI`, () => {
    const t = field(['W.........A', '#..........', 'B.........H'], VOICE, { A: { plain: [0, 0, 0, 30] }, H: { hire: 'hire.guard' } }).dice(quiet, [6, 5, 'AI Step 1'], [20, 1, ''], ...d(8, 'Reaching', 1, 1), [20, 19, ''], [20, 19, '']);
    t.start('W');
    expect(t.ev.filter((e) => e.t === 'check' && e.why === 'The Song').map((e) => e.u)).toEqual([t.id('A')]);
    expect([has(t, 'A', 'sleeping'), has(t, 'A', 'frightened'), has(t, 'B', 'frightened'), has(t, 'H', 'frightened')]).toEqual([true, false, false, false]);
  });
  it(`${VOICE}.reaching-grasp (10398) audit: necrotic past AV, and Heard the Song outlives the Voice`, () => {
    const t = field(['WA'], VOICE, { A: { av: 6 } }).dice(quiet, [6, 1, 'AI Step 1'], ...d(8, 'Reaching', 1, 2), [20, 2, '']).start('W');
    expect([lost(t, 'A'), sing(t, 'A'), ask(t, 'A', 'self.SPI')]).toEqual([7, true, -1]);
    t.free(); suffer(t, 'W', 'holy', 999); t.round();
    expect([sing(t, 'A'), ask(t, 'A', 'self.SPI')]).toEqual([true, -1]);
  });
  it(`${VOICE}.heard-the-song (10405) audit: two Voices make one -1`, () => {
    const t = field(['WAV'], VOICE, { A: { plain: [0, 0, 0, 3] }, V: { m: VOICE, side: 2 } });
    for (const x of ['W', 'V']) t.dice(quiet, [6, 1, 'AI Step 1'], ...d(8, 'Reaching', 1, 2), [20, 2, '']).start(x);
    expect(ask(t, 'A', 'self.SPI')).toBe(2);
  });
  it(`${VOICE}.chorus-of-the-lost (10404) audit: not on a 5, and not the attack's own round`, () => {
    const t = field(['W' + '.'.repeat(20) + 'A'], VOICE); t.run((g) => { g.s.units[t.id('A')].rules.push({ r: SONG, id: 950, until: { t: 'lasting' } } as never); }); t.dice([6, 5, 'Chorus']).start('W');
    expect([lost(t, 'A'), t.left]).toEqual([0, 0]);
  });
  it(`${VOICE}.bell-sense (10406) audit: only the Voice's Group wakes`, () => {
    const t = field(['W....S....A'], VOICE, { W: { asleep: true, group: 1 }, S: { m: 'mon.skeleton-warrior', side: 2, asleep: true, group: 2 } }); t.run((g) => { g.fire('rung', { u: t.id('A'), e: { kind: 'chime' } }); });
    expect(['W', 'S'].map((x) => t.s.groups.find((g) => g.units.includes(t.id(x)))!.awake)).toEqual([true, false]);
  });
});

describe('the five wyrms', () => {
  const W5: [string, string, string, DmgType][] = [[MAEL, 'Claws', 'claws', 'slashing'], [SIRRACH, 'Claws', 'claws', 'slashing'], [VISATH, 'Claws', 'claws', 'slashing'], [KHORRUN, 'Witchfire Lash', 'witchfire-lash', 'necrotic'], [VOSSEGAR, 'Claws', 'claws', 'slashing']];
  for (const [id, second, sid, type] of W5) {
    const none = id === MAEL ? [no2[0]] : no2;
    it(`${id}.multi-attack audit: whoever falls to the Bite is passed over by the ${second}, and the fallen are struck if nobody else is visible`, () => {
      const t = seek((seed) => field(['.WWWB', 'AWWW.', '.WWW.'], id, { A: { hp: 3 }, B: { hp: 90 } }, { seed }), (x) => !steps(x).length);
      expect(attacks(t)).toEqual(['Bite>A', `${second}>B`, `${second}>B`]);
      const u = seek((seed) => field(['.WWW.#.', 'AWWW.#B', '.WWW.#.'], id, { A: { hp: 0 } }, { seed }), (x) => !steps(x).length && attacks(x).length > 0);
      expect(attacks(u)[0]).toBe('Bite>A');
    });
    it(`${id}.bite and ${id}.${sid} audit: AV 4 against 2d8 + 4 piercing and twice 1d8 + 3 ${type}`, () => {
      const t = field(['WWWA', 'WWW.', 'WWW.'], id, { A: { av: 4 } }).dice(...none, ...d(8, 'Bite', 3, 4), ...d(8, second, 2, 2)).start('W');
      expect(lost(t, 'A')).toBe(7 + (type === 'necrotic' ? 10 : 2));
    });
    it(`${id}.unyielding-will audit: a condition of its own side is no enemy effect, and the Stunned that it ignores brings no penalty`, () => {
      const t = field(['WWW.S', 'WWW.A', 'WWW..'], id, { S: { m: 'mon.briarling', side: 2 } });
      hex(t, 'S', 'W', 'slowed'); expect(has(t, 'W', 'slowed')).toBe(true);
      t.set((s) => { s.units[t.id('W')].cond = []; }); hex(t, 'A', 'W', 'stunned');
      expect(t.ev.some((e) => e.t === 'cond' && e.u === t.id('W') && e.c === 'stunned')).toBe(false);
      hex(t, 'A', 'W', 'slowed'); expect(has(t, 'W', 'slowed')).toBe(true);
    });
  }
  const breath = (id: string, reach: number): void => {
    const t = seek((seed) => { const r = '.'.repeat(24).split(''); r[4] = 'A'; r[2 + reach] = 'B'; r[3 + reach] = 'C'; return field(['WWW', 'WWW' + r.slice(3).join(''), 'WWW'], id, { A: { av: 5 } }, { seed }); }, (x) => steps(x)[0] === 'Breath');
    const l = t.last.filter((e) => e.t === 'damage');
    expect([lost(t, 'A') > 0, lost(t, 'B'), lost(t, 'C')]).toEqual([true, lost(t, 'A'), 0]);
    expect(attacks(t)).toEqual([]); expect(new Set(l.map((e) => e.ent))).toEqual(new Set([`${id}.breath`]));
  };
  it(`${MAEL}.breath (10418) audit: 6" and no farther, one roll for all, past AV`, () => breath(MAEL, 6));
  it(`${SIRRACH}.breath (10444) audit: 14" and no farther, one roll for all, past AV`, () => breath(SIRRACH, 14));
  it(`${VISATH}.breath (10470) audit: 6" and no farther, one roll for all, past AV`, () => breath(VISATH, 6));
  it(`${KHORRUN}.breath (10497) audit: 16" and no farther, one roll for all, past AV`, () => breath(KHORRUN, 16));
  it(`${VOSSEGAR}.breath (10523) audit: 6" and no farther, one roll for all, past AV`, () => breath(VOSSEGAR, 6));

  it(`${SIRRACH}.burrow-ambush (10445) audit: the 8" that the step prints, whatever its Burrow Speed, and no farther (RC532 10537)`, () => {
    const make = (x: number) => (seed: number): Table => { const r = '.'.repeat(15).split(''); r[x] = 'A'; return field(['WWW', 'WWW' + r.slice(3).join(''), 'WWW'], SIRRACH, {}, { seed }); };
    const t = seek(make(11), (x) => steps(x)[0] === 'Burrow Ambush'); expect(col(t, 'W')).toBe(8);
    for (let seed = 1; seed <= 25; seed++) expect(steps(make(12)(seed).start('W'))).not.toContain('Burrow Ambush');
  });
  it(`${SIRRACH}.burrow-ambush (10445) audit: between two with the same lowest HP, the most recent attacker before the nearer one (7687)`, () => {
    const make = (last: string) => (seed: number): Table => { const t = field(['WWW.......', 'WWW...A...', 'WWW.......', '..........', '..........', '..........', '..........', '.B........'], SIRRACH, { A: { hp: 90 }, B: { hp: 90 } }, { seed }); t.set((s) => { s.units[t.id('W')].mon!.lastHit = t.id(last); }); return t; };
    const near = (last: string): boolean[] => { const t = seek(make(last), (x) => steps(x)[0] === 'Burrow Ambush'); const n = t.last.find((e) => e.t === 'ai' && (e as unknown as AiNote).by === 'step') as unknown as { tgt: number }; return ['A', 'B'].map((x) => n.tgt === t.id(x)); };
    expect([near('A'), near('B')]).toEqual([[true, false], [false, true]]);
  });
  it(`${SIRRACH}.withering-maw (10456) audit: HP never stands above the lowered Max HP, and AV lowers the loss`, () => {
    const t = field(['WWWA', 'WWW.', 'WWW.'], SIRRACH, { A: { av: 4, hp: 20 } }).dice(...no2, ...d(8, 'Bite', 1, 2), ...d(8, 'Claws', 1, 1)).start('W');
    // 20 - (3 + 4 - 4) = 17, and Claws of 1 + 3 - 4 do nothing.
    expect([t.u('A').hp, maxHp(t.s, t.u('A'))]).toEqual([17, 17]);
    const k = field(['WWWA', 'WWW.', 'WWW.'], SIRRACH, { A: { hp: 5 } }); k.free().start('W');
    expect(maxHp(k.s, k.u('A'))).toBeGreaterThanOrEqual(1); expect(k.u('A').hp).toBe(0);
  });
  it(`${VISATH}.glacial-sweep (10471) audit: every square of a Large enemy, 4" and not 5", and never beyond Open and Cover`, () => {
    const t = seek((seed) => field(['WWW...AA.', 'WWW...AA.', 'WWW....B.'], VISATH, { A: { m: 'mon.ogre', side: 0 } }, { seed }), (x) => steps(x)[0] === 'Glacial Sweep');
    expect([has(t, 'A', 'slowed'), has(t, 'B', 'slowed')]).toEqual([true, false]);
    expect([hard(t, 6, 0), hard(t, 7, 0), hard(t, 6, 1), hard(t, 7, 1), hard(t, 7, 2), hard(t, 5, 0)]).toEqual([true, true, true, true, false, false]);
  });
  it(`${VISATH}.glacial-presence (10482) audit: 6" by straight measure from any of its squares, no ally, and not through a wall`, () => {
    const t = field(['WWW.....AB', 'WWW#S.....', 'WWW.......', '..........', '..........', '..........', '......C.D.'], VISATH, { S: { m: 'mon.briarling', side: 2 } });
    // C stands 4 across and 4 down (5.7"), and D 6 across and 4 down.
    expect(['A', 'B', 'C', 'D', 'S'].map((x) => flag(t.s, 'allDifficult', t.id(x)))).toEqual([true, false, true, false, false]);
  });
  it(`${VISATH}.killing-frost (10483) audit: a Hireling too, and nobody whom the Breath did not reach`, () => {
    const t = field(['WWW.........', 'WWW...AH..B.', 'WWW.........'], VISATH, { H: { hire: 'hire.guard' } }).dice([6, 6, 'AI Step 1'], ...d(8, 'Breath', 1, 1, 1, 1), [6, 5, '']).start('W');
    expect(['A', 'H', 'B'].map((x) => has(t, x, 'immobilized'))).toEqual([true, true, false]);
  });
  it(`${KHORRUN}.paralyzing-presence (10509) audit: an enemy Monster too, none of its own, and not on a pass`, () => {
    const make = (h: Partial<Who>): Table => field(['WWW..A', 'WWW...', 'WWW...'], KHORRUN, { A: h });
    // Slowed ends with the round, so it is there while the Monster acts.
    expect(make({ m: 'mon.briarling', side: 0 }).start('A').ev.some((e) => e.t === 'cond' && e.c === 'slowed')).toBe(true);
    expect(make({ m: 'mon.briarling', side: 2 }).start('A').ev.some((e) => e.t === 'cond' && e.c === 'slowed')).toBe(false);
    expect(has(make({}).dice([20, 19, ''], [20, 19, '']).start('A'), 'A', 'slowed')).toBe(false);
  });
  it(`${VOSSEGAR}.rising-flood (10524) audit: 8" and not 9", and Cover stays Cover and water stays water`, () => {
    const t = seek((seed) => field(['WWW.c~.....', 'WWWA.......', 'WWW........'], VOSSEGAR, {}, { seed }), (x) => steps(x)[0] === 'Rising Flood');
    expect([hard(t, 10, 0), hard(t, 11, 0), hard(t, 4, 0), t.s.map.type[t.sq(4, 0)], (G2(t.s).tags[t.sq(5, 0)] & TAG.shallow) !== 0]).toEqual([true, false, true, 1, true]);
  });
  // Struck from 2 squares away: by their own script they would first be Engaged (Q10), and a Pull would move nobody.
  const bitten = (rows: string[], h: Partial<Who>, wet: number[], z = 0): Table => flood(field(rows, VOSSEGAR, { A: h }), wet, TAG.deep | TAG.natural).set((s) => { s.units.find((u) => u.kind === 'hero')!.z = z; }).dice(...d(8, 'Bite', 2, 2), ...d(8, 'Claws', 2, 2)).run((g) => { const w = g.s.units.find((u) => u.key === VOSSEGAR)!, a = g.s.units.find((u) => u.kind === 'hero')!; g.push('strike', { u: w.id, at: [a.id] }); });
  it(`${VOSSEGAR}.drowning-coils (10535) audit: Deep Water too, past the end of their next activation, and the way out goes with the condition`, () => {
    const t = bitten(['WWW.A', 'WWW..', 'WWW..'], {}, [3]).free(), out = `ability:${VOSSEGAR}.drowning-coils#on.0.do.1.then.1.rule#act.escape`;
    expect([col(t, 'A'), has(t, 'A', 'immobilized')]).toEqual([3, true]);
    t.start('A').end().round(); expect(has(t, 'A', 'immobilized')).toBe(true);
    t.start('A').set((s) => { s.units[t.id('A')].ap = 0; }); expect(t.no(out)).toMatch(/AP/);
    t.set((s) => { s.units[t.id('A')].ap = 2; }); expect(t.no(out)).toBeNull();
    // Cured in another way, they have nothing left to break free from.
    t.act(out); expect([has(t, 'A', 'immobilized'), t.u('A').ap, t.u('A').rules.some((r) => String(r.r).includes('drowning-coils'))]).toEqual([false, 1, false]);
  });
  it(`${VOSSEGAR}.drowning-coils (10535) audit: whoever is in the air above the water is not in it`, () => {
    const h = { rules: ['pot.t5.potion-of-levitation'] }, up = bitten(['WWW.A', 'WWW..', 'WWW..'], h, [3, 4], 1);
    expect([lost(up, 'A') > 0, up.u('A').z, has(up, 'A', 'immobilized')]).toEqual([true, 1, false]);
    expect(has(bitten(['WWW.A', 'WWW..', 'WWW..'], h, [3, 4]), 'A', 'immobilized')).toBe(true);
  });
});

/* The second audit, by the closer: the corrections of the first, and the ambush upon the fallen. */
describe('monsters-15 closer', () => {
  const amb: Roll[] = [[6, 1, 'AI Step 1'], [6, 5, 'AI Step 2']];
  it(`${SIRRACH}.burrow-ambush (10445) closer: a visible enemy at 0 HP has the lowest current HP (7643, 7673), and the blows still go to whoever stands (10448)`, () => {
    // A, at 0 HP, lies 5" of tunnel away; B stands beside the place where the Monster surfaces.
    const t = field(['WWW.....A.', 'WWW.....B.', 'WWW.......'], SIRRACH, { A: { hp: 0 }, B: { hp: 150 } }).dice(...amb).free();
    const k = seek((seed) => field(['WWW.....A.', 'WWW.......', 'WWW.......', '..........', '..........', '.B........'], SIRRACH, { A: { hp: 0 }, B: { hp: 150 } }, { seed }), (x) => steps(x)[0] === 'Burrow Ambush');
    expect(col(k, 'W')).toBe(5); // Beside A in column 8, and B is far behind.
    t.start('W');
    expect(steps(t)).toEqual(['Burrow Ambush']);
    expect(col(t, 'W')).toBe(5);
    expect(attacks(t)).toEqual(['Bite>B', 'Claws>B', 'Claws>B']);
    expect(t.u('A').hp).toBe(0);
  });
  it(`${SIRRACH}.burrow-ambush (10445) closer: out of reach of the one at 0 HP the step is not valid, and nobody else is ambushed instead`, () => {
    for (let seed = 1; seed <= 20; seed++) expect(steps(field(['WWW.........A', 'WWW...B......', 'WWW..........'], SIRRACH, { A: { hp: 0 } }, { seed }).start('W'))).not.toContain('Burrow Ambush');
  });
  it(`${SIRRACH}.burrow-ambush (10445) closer: a Hidden enemy with less HP is not visible, and does not count`, () => {
    const t = field(['WWW...A...', 'WWW.......', 'WWW.......', '..........', '..........', '.B........'], SIRRACH, { A: { hp: 150 }, B: { hp: 10, cond: { hidden: true } } }).dice(...amb).free().start('W');
    expect([steps(t), col(t, 'W'), t.u('B').hp]).toEqual([['Burrow Ambush'], 3, 10]);
  });
  it(`${SIRRACH}.burrow-ambush (10445) closer: between two at 0 HP, the most recent attacker, and without one Random Determination (7687, 7689)`, () => {
    const rows = ['WWW.......', 'WWW.....A.', 'WWW.......', '..........', '..........', '..........', '.B........'], went = (last: string | null, seed: number): string => {
      const t = field(rows, SIRRACH, { A: { hp: 0 }, B: { hp: 0 } }, { seed }); if (last) t.set((s) => { s.units[t.id('W')].mon!.lastHit = t.id(last); });
      t.start('W'); return steps(t)[0] !== 'Burrow Ambush' ? '' : ['A', 'B'].filter((x) => dist(t.s, t.u('W'), t.u(x)) <= 2).join('');
    };
    const all = (last: string | null): string[] => [...new Set(Array.from({ length: 60 }, (_, i) => went(last, i + 1)).filter(Boolean))].sort();
    expect([all('A'), all('B'), all(null)]).toEqual([['A'], ['B'], ['A', 'B']]);
  });
  it(`${SIRRACH}.burrow-ambush (10445) closer: only the first attack of this activation has Advantage, also when the first one hits nothing but AV`, () => {
    const t = field(['WWW....A', 'WWW.....', 'WWW.....'], SIRRACH, { A: { av: 30 } }).dice(...amb, ...d(8, 'Bite', 1, 1, 1), ...d(8, 'Claws', 2, 2)).start('W');
    expect([steps(t), lost(t, 'A'), t.left]).toEqual([['Burrow Ambush'], 0, 0]);
  });

  const bite = (rows: string[], h: Partial<Who>, wet: number[], dice: Roll[]): Table => flood(field(rows, VOSSEGAR, { A: h }), wet, TAG.shallow | TAG.natural).dice(...dice).run((g) => { const w = g.s.units.find((u) => u.key === VOSSEGAR)!, a = g.s.units.find((u) => u.kind === 'hero')!; g.push('strike', { u: w.id, at: [a.id] }); });
  const soft = [...d(8, 'Bite', 2, 2), ...d(8, 'Claws', 2, 2)];
  it(`${VOSSEGAR}.drowning-coils (10535) closer: out of the water onto dry ground is not Immobilized, and where the movement ends decides`, () => {
    const out = bite(['WWW.A', 'WWW..', 'WWW..'], {}, [4], soft), into = bite(['WWW.A', 'WWW..', 'WWW..'], {}, [3], soft);
    expect([col(out, 'A'), has(out, 'A', 'immobilized')]).toEqual([3, false]);
    expect([col(into, 'A'), has(into, 'A', 'immobilized')]).toEqual([3, true]);
  });
  it(`${VOSSEGAR}.drowning-coils (10535) closer: a Bite that AV stops altogether neither Pulls nor holds`, () => {
    const t = bite(['WWW.A', 'WWW..', 'WWW..'], { av: 30 }, [3, 4], d(8, 'Bite', 2, 2));
    expect([lost(t, 'A'), col(t, 'A'), has(t, 'A', 'immobilized')]).toEqual([0, 4, false]);
  });
  it(`${VOSSEGAR}.drowning-coils (10535) closer: held twice, 1 AP frees them altogether`, () => {
    const t = bite(['WWW.A', 'WWW..', 'WWW..'], {}, [3, 4], soft), out = `ability:${VOSSEGAR}.drowning-coils#on.0.do.1.then.1.rule#act.escape`;
    const again = (): Table => t.set((s) => { const u = s.units[t.id('W')]; u.acted = false; u.acts = 0; if (u.mon) u.mon.bossActs = 0; }).dice(...no2, ...soft).start('W');
    t.free().round(); again(); expect(has(t, 'A', 'immobilized')).toBe(true);
    t.free().round().start('A'); const ap = t.u('A').ap; t.act(out);
    expect([has(t, 'A', 'immobilized'), ap - t.u('A').ap]).toEqual([false, 1]); expect(t.no(out)).not.toBeNull();
  });
});

describe('sweep 2: Burrow Ambush', () => {
  it(`${SIRRACH}.burrow-ambush (10445) sweep: it leaves the enemy whom it is Engaged with for a weaker one`, () => {
    const t = field(['WWWB....', 'WWW.....', 'WWW....A'], SIRRACH, { A: { hp: 90 } }).dice(...five).free().start('W');
    expect([steps(t), dist(t.s, t.u('W'), t.u('A')) <= 3, col(t, 'W') > 0]).toEqual([['Burrow Ambush'], true, true]);
  });
});

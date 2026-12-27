// The Bosses from the Frost Bailiff Magistrate to Vossegar. Expected numbers are worked out by hand from 10157 to 10539.
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { TAG, type AiNote, type CondName, type DmgType } from '../../src/engine/types.ts';
import { G2 } from '../../src/engine/space.ts';
import { maxHp } from '../../src/engine/query.ts';
import { addCond } from '../../src/engine/unit.ts';
import { avPlan } from '../../src/engine/hp.ts';
import { ready, table, type Roll, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-15'); });

const BAILIFF = 'mon.the-frost-bailiff-magistrate', PRINCE = 'mon.the-sun-crowned-prince', WARDEN = 'mon.the-antlered-warden-of-the-tithe',
  VOICE = 'mon.the-voice-beneath-the-bells', MAEL = 'mon.maelthorn-the-verdant', SIRRACH = 'mon.sirrach-the-black', VISATH = 'mon.visath-the-white',
  KHORRUN = 'mon.khorrun-the-dracolich', VOSSEGAR = 'mon.vossegar-of-the-flooded-cathedral';
const SONG = `${VOICE}.heard-the-song`;

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 200, ...x });
/** W is the Boss; every other capital is a Hero with no scores and 200 HP. */
const field = (rows: string[], m: string, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) who[ch] = ch === 'W' ? (h.W ? (h.W as Who) : { m }) : h[ch]?.m ? (h[ch] as Who) : hero(h[ch]);
  return table({ rows, who, ...o });
};
/** A 3 x 3 (Huge), 2 x 2 (Large), or single-square Boss at the left, with A next to it or farther off. */
const huge = (a = 'WWWA........'): string[] => ['WWW.........', a, 'WWW.........'];
const large = (a = 'WWA.........'): string[] => [a, 'WW..........', '............'];
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
const steps = (t: Table): string[] => notes(t).filter((n) => n.by === 'step').map((n) => n.name!);
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const d = (die: number, n: number, face: number, why: string): Roll[] => Array.from({ length: n }, () => [die, face, why] as Roll);
const immune = (t: Table, who: string, l: CondName[]): void => { for (const c of l) { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); expect(has(t, who, c), c).toBe(false); } };
/** 8 damage of a type, without AV. */
const burn = (t: Table, who: string, type: DmgType): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n: 8, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };
/** An enemy effect of A that lays these conditions. */
const hex = (t: Table, who: string, ...c: CondName[]): void => { t.run((g) => { const src = openSrc(g, { k: 'ability', by: t.id('A'), ent: 'test', name: 'Hex', harmful: true, tg: [t.id(who)], aff: [t.id(who)] }); for (const x of c) addCond(g, g.s.units[t.id(who)], x, { by: t.id('A'), src }); }); };
/** A monster is placed with a roll among the legal squares, which a script cannot name: the first seed whose activation is the one asked for. */
const seek = (make: (seed: number) => Table, ok: (t: Table) => boolean): Table => { for (let seed = 1; seed <= 300; seed++) { const t = make(seed).start('W'); if (ok(t)) return t; } throw new Error('no seed gives that activation'); };
/** An activation of a later round, with seeded dice: only what counts for an adventure stays used. */
const again = (t: Table): Table => { t.set((s) => { s.opts.script = undefined; s.round++; for (const u of s.units) { u.hp = u.hpMax; u.acts = 0; u.acted = false; if (u.mon) u.mon.bossActs = 0; for (const k of Object.keys(u.used)) if (k.startsWith('round')) delete u.used[k]; } }); t.start('W'); expect(notes(t)[0].none).not.toBe('later'); return t; };
const count = (t: Table, key: string): number => t.s.units.filter((u) => u.key === key).length;
const scale = (t: Table, per: number): number => { const n = maxHp(t.s, t.u('W')) / per; expect(Number.isInteger(n) && n >= 1).toBe(true); return n; };

describe('every Boss of the batch: HP by Boss Scale, immunities, the substitute penalty, and later activations (10157-10179)', () => {
  const rules = (id: string, per: number, lvl: number, rows: string[]) => (): void => {
    const t = field(rows, id);
    scale(t, per);
    expect([t.u('W').lvl, t.u('W').mon!.boss, !!t.u('W').mon!.spent]).toEqual([lvl, true, true]);
    immune(t, 'W', ['stunned', 'sleeping', 'immobilized', 'silenced', 'frightened']);
    // Twice, so that Unyielding Will does not take it (R-179).
    for (let seed = 1; seed <= 12; seed++) {
      const s = field(rows, id, {}, { seed });
      hex(s, 'W', 'stunned'); hex(s, 'W', 'stunned');
      expect(has(s, 'W', 'stunned')).toBe(false);
      expect(steps(s.start('W'))).toEqual([]);
      const u = field(rows, id, {}, { seed });
      u.start('W'); u.start('W');
      expect(steps(u)).toEqual([]);
      expect(u.last.some((e) => e.t === 'roll' && /Stillness|Stamp|Chorus/.test(String((e as { why?: string }).why)))).toBe(false);
    }
  };
  it('mon.the-frost-bailiff-magistrate boss rules: scale, immunities, no AI Step after a Stun, and none in a second activation of the round', rules(BAILIFF, 100, 10, ['WA']));
  it('mon.the-sun-crowned-prince boss rules: scale, immunities, no AI Step after a Stun, and none in a second activation of the round', rules(PRINCE, 93, 10, ['WA']));
  it('mon.the-antlered-warden-of-the-tithe boss rules: scale, immunities, no AI Step after a Stun, and none in a second activation of the round', rules(WARDEN, 100, 10, large()));
  it('mon.the-voice-beneath-the-bells boss rules: scale, immunities, no AI Step after a Stun, and none in a second activation of the round', rules(VOICE, 96, 10, ['WA']));
  it('mon.maelthorn-the-verdant boss rules: scale, immunities, no AI Step after a Stun, and none in a second activation of the round', rules(MAEL, 92, 10, huge()));
  it('mon.sirrach-the-black boss rules: scale, immunities, no AI Step after a Stun, and none in a second activation of the round', rules(SIRRACH, 87, 10, huge()));
  it('mon.visath-the-white boss rules: scale, immunities, no AI Step after a Stun, and none in a second activation of the round', rules(VISATH, 89, 10, huge()));
  it('mon.khorrun-the-dracolich boss rules: scale, immunities, no AI Step after a Stun, and none in a second activation of the round', rules(KHORRUN, 94, 10, huge()));
  it('mon.vossegar-of-the-flooded-cathedral boss rules: scale, immunities, no AI Step after a Stun, and none in a second activation of the round', rules(VOSSEGAR, 96, 10, huge()));
});

describe('Relentless Assault against these Bosses (10171-10179)', () => {
  it('mon.the-frost-bailiff-magistrate (10318): after a Hero hostile to it finishes their activation, the Boss takes one of its own', () => {
    const t = field(['W.....A'], BAILIFF).start('A');
    t.free().act('wait').end();
    expect(t.ev.filter((e) => e.t === 'act.start' && e.u === t.id('W'))).toHaveLength(1);
  });
});

describe('The Frost Bailiff Magistrate (10318)', () => {
  const quiet: Roll[] = [[6, 1, 'Stillness']];
  it('mon.the-frost-bailiff-magistrate (10318): a whole activation: Final Judgement, then its own attack', () => {
    // Neither Hero stands in the other's Cover.
    const t = field(['W....A......', '............', '.....B......'], BAILIFF, { A: { hp: 100 }, B: { hp: 90 } });
    t.dice(...quiet, [6, 1, 'AI Step 1'], [6, 5, 'AI Step 2'], ...d(8, 2, 3, 'Sentence'), [20, 2, ''], ...d(8, 2, 3, 'Sentence'), [20, 2, '']).start('W');
    expect(steps(t)).toEqual(['Final Judgement']);
    // 3 + 3 + 4 each time, and the lowest HP is B.
    expect(attacks(t)[0]).toBe('Sentence of Ice>B');
    expect([attacks(t).length, 190 - t.u('A').hp - t.u('B').hp]).toEqual([2, 20]);
  });
  it('mon.the-frost-bailiff-magistrate.summon-the-court (10327): on a 6, once, two White Court Guards within 6", Awake, and the activation ends', () => {
    const t = seek((seed) => field(['W..........A'], BAILIFF, {}, { seed }), (x) => steps(x)[0] === 'Summon the Court');
    const guards = t.s.units.filter((u) => u.key === 'mon.white-court-guard');
    expect([steps(t), attacks(t), guards.length, t.last.find((e) => e.t === 'roll' && String((e as { why?: string }).why).includes('Summon the Court'))!.r]).toEqual([['Summon the Court'], [], 2, 6]);
    for (const g of guards) { expect(t.s.groups.find((x) => x.units.includes(g.id))!.awake).toBe(true); expect([g.side, g.group]).toEqual([t.u('W').side, t.u('W').group]); expect(g.sq % t.s.map.w).toBeLessThanOrEqual(6); }
    for (let seed = 1; seed <= 12; seed++) expect(steps(again(t))).not.toContain('Summon the Court');
    expect(count(t, 'mon.white-court-guard')).toBe(2);
  });
  it('mon.the-frost-bailiff-magistrate.final-judgement (10328): Slowed only if not Immobilized, not beyond 12", and not on a 4', () => {
    const run = (check: number): Table => field(['W.....A'], BAILIFF).dice(...quiet, [6, 1, 'AI Step 1'], [6, 5, 'AI Step 2'], ...d(8, 2, 3, 'Sentence'), [20, check, ''], ...d(8, 2, 3, 'Sentence'), [20, check, '']).start('W');
    const fail = run(2), pass = run(20);
    expect([has(fail, 'A', 'immobilized'), has(fail, 'A', 'slowed')]).toEqual([true, false]);
    expect([has(pass, 'A', 'immobilized'), has(pass, 'A', 'slowed')]).toEqual([false, true]);
    pass.free().round();
    expect(has(pass, 'A', 'slowed')).toBe(false);
    // A Dodged attack is not suffered, and brings neither.
    const dodge = seek((seed) => field(['W.....A'], BAILIFF, { A: { plain: [0, 30, 0, 0] } }, { seed }).say('react.dodge', 'react.dodge'), (x) => steps(x)[0] === 'Final Judgement' && x.last.every((e) => !(e.t === 'damage' && e.u === x.id('A'))));
    expect([has(dodge, 'A', 'immobilized'), has(dodge, 'A', 'slowed')]).toEqual([false, false]);
    for (let seed = 1; seed < 15; seed++) expect(steps(field(['W................A'], BAILIFF, {}, { seed }).start('W'))).not.toContain('Final Judgement');
    const low = field(['W.....A'], BAILIFF).dice(...quiet, [6, 1, 'AI Step 1'], [6, 4, 'AI Step 2'], ...d(8, 2, 3, 'Sentence'), [20, 20, '']).start('W');
    expect([steps(low), has(low, 'A', 'slowed')]).toEqual([[], false]);
  });
  it('mon.the-frost-bailiff-magistrate.sentence-of-ice (10331): 2d8 + 4 ice at 12", and a SPI Check or Immobilized until the end of the round', () => {
    const t = field(['W...........A'], BAILIFF).dice(...quiet, [6, 1, 'AI Step 1'], [6, 1, 'AI Step 2'], [8, 5, 'Sentence'], [8, 6, 'Sentence'], [20, 2, '']).start('W');
    expect([200 - t.u('A').hp, has(t, 'A', 'immobilized')]).toEqual([15, true]);
    t.free().round();
    expect(has(t, 'A', 'immobilized')).toBe(false);
  });
  it('mon.the-frost-bailiff-magistrate.sentence-of-stillness (10336): on a 6, each enemy within 8" in LOS: 2d8 ice and Stunned, or half and not', () => {
    const t = field(['W.......A', 'B........', '.........', '........C'], BAILIFF, { B: { plain: [0, 0, 0, 30] } });
    // A at 8" and B beside it are inside; C, at more than 8", is not.
    t.say().dice([6, 6, 'Stillness'], [20, 2, ''], [20, 15, ''], ...d(8, 2, 4, 'Stillness'), [6, 1, 'AI Step 1'], [6, 1, 'AI Step 2'], ...d(8, 3, 1, 'Sentence'), [20, 20, '']).start('W');
    const got = t.last.filter((e) => e.t === 'damage' && e.ent === `${BAILIFF}.sentence-of-stillness`).map((e) => [t.u(e.u as number).name, e.n]);
    expect(Object.fromEntries(got)).toEqual({ A: 8, B: 4 });
    expect([has(t, 'A', 'stunned'), has(t, 'B', 'stunned')]).toEqual([true, false]);
    const u = seek((seed) => field(['W..A'], BAILIFF, {}, { seed }), (x) => x.last.some((e) => e.t === 'roll' && e.why === 'Sentence of Stillness' && e.r === 5));
    expect(u.last.filter((e) => e.t === 'damage' && e.ent === `${BAILIFF}.sentence-of-stillness`)).toHaveLength(0);
  });
  it('mon.the-frost-bailiff-magistrate.aura-of-frozen-law (10337): within 4" all ground costs double for an enemy, and beyond it does not', () => {
    const rows = (x: number): string[] => ['W' + '.'.repeat(12), '.'.repeat(13), '.'.repeat(13), '.'.repeat(13), '.'.repeat(13)].map((r, y) => (y === 0 ? r.slice(0, x) + 'A' + r.slice(x + 1) : r));
    // The same 4 squares: inside the Aura they cost 8" of movement, and outside it 4".
    expect(field(rows(1), BAILIFF).start('A').no('move', [1, 4])).not.toBeNull();
    expect(field(rows(10), BAILIFF).start('A').no('move', [10, 4])).toBeNull();
  });
  it('mon.the-frost-bailiff-magistrate.aura-of-frozen-law (10337): a path that is offered is walked to its end, also where it enters or leaves the Aura', () => {
    // Found by the arena: a way into the Aura was offered at the price of the ground outside, and ended in the middle.
    const rows = (x: number): string[] => ['W' + '.'.repeat(15), ...Array.from({ length: 4 }, () => '.'.repeat(16))].map((r, y) => (y === 0 ? r.slice(0, x) + 'A' + r.slice(x + 1) : r));
    let near = 0;
    for (const from of [2, 4, 5, 6, 7, 8]) for (let to = 1; to <= 13; to++) {
      const t = field(rows(from), BAILIFF).start('A');
      if (to === from || t.no('move', [to, 0]) !== null) continue;
      t.say('no').move(to, 0);
      expect(t.u('A').sq, `${from} to ${to}`).toBe(t.sq(to, 0));
      if (to < from) near++;
    }
    expect(near).toBeGreaterThan(5);
  });
  it('mon.the-frost-bailiff-magistrate.fly (10334), mon.the-frost-bailiff-magistrate.undead (10335), and mon.the-frost-bailiff-magistrate.resistant (10338)', () => {
    const t = field(['W..A'], BAILIFF);
    expect(t.u('W').rules.map((r) => r.r)).toContain('sa.fly');
    immune(t, 'W', ['poisoned', 'bleeding', 'frightened', 'sleeping']);
    expect([burn(t, 'W', 'arcane'), burn(t, 'W', 'fire')]).toEqual([4, 8]);
  });
});

describe('The Sun-Crowned Prince (10340)', () => {
  it('mon.the-sun-crowned-prince (10340): a whole activation: the Tomb-Court rises, and the Sunfire Bolt follows', () => {
    const t = seek((seed) => field(['W......A'], PRINCE, {}, { seed }), (x) => steps(x)[0] === 'Raise the Tomb-Court');
    expect([steps(t), attacks(t), count(t, 'mon.skeleton-warrior')]).toEqual([['Raise the Tomb-Court'], ['Sunfire Bolt>A'], 2]);
  });
  it('mon.the-sun-crowned-prince.raise-the-tomb-court (10350): only once an adventure', () => {
    const t = seek((seed) => field(['W......A'], PRINCE, {}, { seed }), (x) => steps(x)[0] === 'Raise the Tomb-Court');
    for (let seed = 1; seed <= 12; seed++) expect(steps(again(t))).not.toContain('Raise the Tomb-Court');
    expect(count(t, 'mon.skeleton-warrior')).toBe(2);
  });
  it('mon.the-sun-crowned-prince.searing-decree (10349): on a 6, an area within 12" over the most enemies, 4d8 fire, and the activation ends', () => {
    const t = field(['W.........AB', '..........C.'], PRINCE).dice([6, 6, 'AI Step 1'], [8, 2, ''], [8, 3, ''], [8, 4, ''], [8, 5, '']).start('W');
    expect([steps(t), attacks(t), t.left]).toEqual([['Searing Decree'], [], 0]);
    expect(['A', 'B', 'C'].map((x) => 200 - t.u(x).hp)).toEqual([14, 14, 14]);
    for (let seed = 1; seed <= 20; seed++) expect(steps(field(['W.....................A'], PRINCE, {}, { seed }).start('W'))).not.toContain('Searing Decree');
  });
  it('mon.the-sun-crowned-prince.sceptre-of-the-sealed-court (10353): Reach 2, 2d8 + 4 necrotic, and mon.the-sun-crowned-prince.sunfire-bolt (10354) at 14", 2d6 + 4 fire', () => {
    const near = field(['WA'], PRINCE).dice([6, 1, 'AI Step 1'], [6, 1, 'AI Step 2'], [8, 3, 'Sceptre'], [8, 4, 'Sceptre']).start('W');
    expect([attacks(near), 200 - near.u('A').hp]).toEqual([['Sceptre of the Sealed Court>A'], 11]);
  });
  it('mon.the-sun-crowned-prince.sunfire-bolt (10354): 2d6 + 4 fire at range', () => {
    const t = field(['W...........A'], PRINCE).dice([6, 1, 'AI Step 1'], [6, 1, 'AI Step 2'], [6, 3, 'Sunfire'], [6, 4, 'Sunfire']).start('W');
    expect([attacks(t), 200 - t.u('A').hp]).toEqual([['Sunfire Bolt>A'], 11]);
  });
  it('mon.the-sun-crowned-prince.royal-authority (10358): allied Undead within 10" gain +1 AV, not the Prince, not beyond, and not the living', () => {
    const t = field(['WS........T.R..', '.L.............'], PRINCE, { S: { m: 'mon.skeleton-warrior', side: 2 }, L: { m: 'mon.briarling', side: 2 }, T: { m: 'mon.skeleton-warrior', side: 2 } });
    const av = (x: string): number => avPlan(t.s, t.u(x), null, -1, false).n;
    const base = (key: string): number => { const b = field(['WA'], key); return avPlan(b.s, b.u('W'), null, -1, false).n; };
    expect(av('S')).toBe(base('mon.skeleton-warrior') + 1);
    expect(av('W')).toBe(6);
    expect(av('L')).toBe(base('mon.briarling'));
    t.set((s) => { s.units[t.id('T')].sq = t.sq(14, 0); });
    expect(av('T')).toBe(base('mon.skeleton-warrior'));
  });
  it('mon.the-sun-crowned-prince.undead (10357), mon.the-sun-crowned-prince.resistant (10359), and mon.the-sun-crowned-prince.terror-aura (10360)', () => {
    const t = field(['W.........A'], PRINCE);
    immune(t, 'W', ['poisoned', 'bleeding', 'frightened', 'sleeping']);
    expect([burn(t, 'W', 'arcane'), burn(t, 'W', 'fire')]).toEqual([4, 8]);
    expect(has(t.dice([20, 2, '']).start('A'), 'A', 'frightened')).toBe(true);
    const far = field(['W...........A'], PRINCE).start('A');
    expect(has(far, 'A', 'frightened')).toBe(false);
  });
});

describe('The Antlered Warden of the Tithe (10362)', () => {
  const quiet: Roll[] = [[6, 1, 'Stamp']];
  it('mon.the-antlered-warden-of-the-tithe (10362): a whole activation: the Tithe drags them in, and the Wild Staff strikes', () => {
    const t = field(large('WW........A.'), WARDEN).dice(...quiet, [6, 1, 'AI Step 1'], [6, 5, 'AI Step 2'], [20, 2, ''], [2, 2, 'which attack'], [6, 3, 'Wild Staff'], [6, 3, 'Wild Staff'], [6, 1, 'bonus'], [20, 2, '']).start('W');
    expect([steps(t), attacks(t)]).toEqual([['Enforce the Tithe'], ['Wild Staff>A']]);
    expect([at(t, 'A')[0], has(t, 'A', 'immobilized'), has(t, 'A', 'slowed')]).toEqual([6, true, true]);
  });
  it('mon.the-antlered-warden-of-the-tithe.enforce-the-tithe (10372): the carrier before the nearer one, Pulled 4" and Immobilized on a failure only', () => {
    const make = (carry: boolean): Table => {
      const t = field(['WW...B....A.', 'WW..........'], WARDEN);
      if (carry) t.run((g) => { const s = g.s, id = s.objs.length; s.objs.push({ id, kind: 'objective', name: 'Relic', key: 'relic', sq: -1, held: t.id('A'), x: {} } as never); s.units[t.id('A')].carry.push(id); });
      return t;
    };
    const tithe = (carry: boolean, failed: boolean): Table => seek((seed) => { const t = make(carry); t.s.rng = field(['WA'], WARDEN, {}, { seed }).s.rng; return t; },
      (x) => steps(x)[0] === 'Enforce the Tithe' && x.last.some((e) => e.t === 'check' && e.why === 'Enforce the Tithe' && e.ok !== failed));
    const c = tithe(true, true);
    expect([at(c, 'A'), has(c, 'A', 'immobilized'), has(c, 'B', 'immobilized')]).toEqual([[6, 0], true, false]);
    const n = tithe(false, true);
    expect([has(n, 'B', 'immobilized'), has(n, 'A', 'immobilized')]).toEqual([true, false]);
    const p = tithe(true, false);
    expect([has(p, 'A', 'immobilized'), has(p, 'B', 'immobilized')]).toEqual([false, false]);
  });
  it('mon.the-antlered-warden-of-the-tithe.call-the-wild-court (10371): on a 6, once, two Briarlings within 8", and the activation ends', () => {
    const t = seek((seed) => field(large('WW.........A'), WARDEN, {}, { seed }), (x) => steps(x)[0] === 'Call the Wild Court');
    expect([steps(t), attacks(t), count(t, 'mon.briarling')]).toEqual([['Call the Wild Court'], [], 2]);
    for (let seed = 1; seed <= 12; seed++) expect(steps(again(t))).not.toContain('Call the Wild Court');
    expect(count(t, 'mon.briarling')).toBe(2);
  });
  it('mon.the-antlered-warden-of-the-tithe.antler-charge (10375): 2d8 + 4 piercing', () => {
    const t = seek((seed) => field(large(), WARDEN, {}, { seed }), (x) => !steps(x).length && attacks(x)[0] === 'Antler Charge>A' && x.last.every((e) => !(e.t === 'roll' && e.why === 'Thundering Stamp' && e.r === 6)));
    const r = t.last.find((e) => e.t === 'damage.roll')!;
    expect([(r.dice as { d: number; type: string }[]).map((x) => `${x.d} ${x.type}`), (r.flat as { n: number }[]).map((x) => x.n)]).toEqual([['8 piercing', '8 piercing'], [4]]);
  });
  it('mon.the-antlered-warden-of-the-tithe.wild-staff (10376): Reach 2, 2d6 + 4 blunt, and a STR Check or Slowed until the end of the round', () => {
    const run = (n: number): Table => field(large('WW.A........'), WARDEN).dice(...quiet, [6, 1, 'AI Step 1'], [6, 1, 'AI Step 2'], [2, 2, 'which attack'], [6, 2, 'Wild Staff'], [6, 3, 'Wild Staff'], [20, n, '']).start('W');
    const t = run(2);
    expect([attacks(t), 200 - t.u('A').hp, has(t, 'A', 'slowed')]).toEqual([['Wild Staff>A'], 9, true]);
    expect(has(run(20), 'A', 'slowed')).toBe(false);
    t.free().round();
    expect(has(t, 'A', 'slowed')).toBe(false);
  });
  it('mon.the-antlered-warden-of-the-tithe.thundering-stamp (10381): on a 6, each enemy within 4" suffers 2d8 blunt, and farther ones do not', () => {
    const t = seek((seed) => field(['WW...A..B..', 'WW.........'], WARDEN, {}, { seed }), (x) => x.last.some((e) => e.t === 'roll' && e.why === 'Thundering Stamp' && e.r === 6));
    const stamp = t.last.filter((e) => e.t === 'damage' && e.ent === `${WARDEN}.thundering-stamp`);
    expect(stamp.map((e) => e.u)).toEqual([t.id('A')]);
    expect((stamp[0].parts as { type: string }[])[0].type).toBe('blunt');
    const not = seek((seed) => field(['WW...A.....', 'WW.........'], WARDEN, {}, { seed }), (x) => x.last.some((e) => e.t === 'roll' && e.why === 'Thundering Stamp' && e.r === 5));
    expect(not.last.filter((e) => e.t === 'damage' && e.ent === `${WARDEN}.thundering-stamp`)).toHaveLength(0);
  });
  it('mon.the-antlered-warden-of-the-tithe.forest-stride (10382): Difficult Terrain costs it nothing', () => {
    // It walks the same way over mud as over bare ground.
    const walk = (ground: string): number => at(field([`WW${ground}.A`, `WW${ground}..`], WARDEN).dice(...quiet, [6, 1, 'AI Step 1'], [6, 1, 'AI Step 2'], [2, 2, 'which attack'], [6, 2, 'Wild Staff'], [6, 2, 'Wild Staff'], [20, 20, '']).start('W'), 'W')[0];
    expect(walk('ddddddddd')).toBe(walk('.........'));
    expect(walk('ddddddddd')).toBeGreaterThanOrEqual(8);
  });
  it('mon.the-antlered-warden-of-the-tithe.verdant-regeneration (10383): 5 x Boss Scale HP at the Monster Phase, unless fire or acid since it last resolved', () => {
    const t = field(large('WW.........A'), WARDEN), k = scale(t, 100);
    const phase = (): number => { const was = t.u('W').hp; t.run((g) => { g.fire('monsterPhaseStart', { u: t.id('W') }); }); return t.u('W').hp - was; };
    t.set((s) => { s.units[t.id('W')].hp -= 80 * k; });
    expect(phase()).toBe(5 * k);
    burn(t, 'W', 'slashing');
    expect(phase()).toBe(5 * k);
    burn(t, 'W', 'fire');
    expect(phase()).toBe(0);
    expect(phase()).toBe(5 * k);
    burn(t, 'W', 'acid');
    expect([phase(), phase()]).toEqual([0, 5 * k]);
  });
  it('mon.the-antlered-warden-of-the-tithe.plant (10379), mon.the-antlered-warden-of-the-tithe.vulnerable (10384), and mon.the-antlered-warden-of-the-tithe.charge (10380)', () => {
    const t = field(large('WW.........A'), WARDEN);
    immune(t, 'W', ['poisoned', 'bleeding']);
    expect([burn(t, 'W', 'fire'), burn(t, 'W', 'blunt')]).toEqual([16, 8]);
    expect(t.u('W').rules.map((r) => r.r)).toContain('sa.charge');
    const c = field(large('WW......A...'), WARDEN).dice(...quiet, [6, 1, 'AI Step 1'], [6, 1, 'AI Step 2'], [2, 2, 'which attack'], [6, 3, 'Wild Staff'], [6, 3, 'Wild Staff'], [6, 4, ''], [20, 20, '']).start('W');
    expect(200 - c.u('A').hp).toBe(14);
  });
});

describe('The Voice Beneath the Bells (10386)', () => {
  const quiet: Roll[] = [[6, 1, 'Chorus']];
  const sing = (t: Table): boolean => t.u('A').rules.some((r) => r.r === SONG);
  it('mon.the-voice-beneath-the-bells (10386): a whole activation: the Song pulls them, and the Grasp leaves it in them', () => {
    const t = field(['W.....A'], VOICE).dice(...quiet, [6, 5, 'AI Step 1'], [20, 2, ''], [8, 3, 'Reaching'], [8, 4, 'Reaching'], [20, 2, 'Reaching'], [20, 9, 'Reaching']).start('W');
    // Frightened by the Song, they roll the Grasp's Check with Disadvantage.
    expect([steps(t), attacks(t)]).toEqual([['The Song'], ['Reaching Grasp>A']]);
    expect([has(t, 'A', 'frightened'), 200 - t.u('A').hp, sing(t)]).toEqual([true, 11, true]);
  });
  it('mon.the-voice-beneath-the-bells.the-song (10395): each Hero within 12" in LOS, Pulled 3" and Frightened; a natural 1 sleeps instead; a pass does neither', () => {
    // A stands 11" off: unless the Song drags them in, the Voice (SPD 7", Reach 2) cannot attack them, and so only the Song's own dice are rolled.
    const run = (n: number, ...more: Roll[]): Table => field(['W..........A'], VOICE).dice(...quiet, [6, 5, 'AI Step 1'], [20, n, ''], ...more).start('W');
    // A failure: 3 squares nearer, and then in reach. Frightened, so one more die, and the highest goes.
    const f = run(2, [8, 1, 'Reaching'], [8, 1, 'Reaching'], [20, 20, ''], [20, 20, '']);
    expect([at(f, 'A'), has(f, 'A', 'frightened'), has(f, 'A', 'sleeping'), attacks(f)]).toEqual([[8, 0], true, false, ['Reaching Grasp>A']]);
    const one = run(1);
    expect([at(one, 'A'), has(one, 'A', 'frightened'), has(one, 'A', 'sleeping'), one.left]).toEqual([[11, 0], false, true, 0]);
    const ok = run(20);
    expect([steps(ok), at(ok, 'A'), has(ok, 'A', 'frightened'), has(ok, 'A', 'sleeping')]).toEqual([['The Song'], [11, 0], false, false]);
    // Each Hero in range, and nobody beyond 12".
    const two = field(['W..........A.', '.............', '.............', '.............', '........B....'], VOICE).dice(...quiet, [6, 5, 'AI Step 1'], [20, 1, ''], [20, 1, ''], ...d(8, 4, 1, 'Reaching'), [20, 20, ''], [20, 20, '']).start('W');
    expect([has(two, 'A', 'sleeping'), has(two, 'B', 'sleeping')]).toEqual([true, true]);
    for (let seed = 1; seed <= 15; seed++) expect(steps(field(['W.................A'], VOICE, {}, { seed }).start('W'))).toEqual([]);
    const low = field(['W..........A'], VOICE).dice(...quiet, [6, 4, 'AI Step 1']).start('W');
    expect([steps(low), has(low, 'A', 'frightened')]).toEqual([[], false]);
  });
  it('mon.the-voice-beneath-the-bells.reaching-grasp (10398): Reach 2, 2d8 + 4 necrotic, and a SPI Check or Heard the Song', () => {
    const run = (n: number): Table => field(['W.A'], VOICE).dice(...quiet, [6, 1, 'AI Step 1'], [8, 2, 'Reaching'], [8, 3, 'Reaching'], [20, n, '']).start('W');
    expect([200 - run(2).u('A').hp, sing(run(2)), sing(run(20))]).toEqual([9, true, false]);
  });
  it('mon.the-voice-beneath-the-bells.the-song (10395) and mon.the-voice-beneath-the-bells.reaching-grasp (10398): only a Hero hears the Song', () => {
    const t = field(['W.A'], VOICE, { A: { m: 'mon.briarling', side: 0 } }).dice(...quiet, [8, 1, 'Reaching'], [8, 1, 'Reaching']).start('W');
    expect([steps(t), sing(t), has(t, 'A', 'frightened'), t.left]).toEqual([[], false, false, 0]);
  });
  it('mon.the-voice-beneath-the-bells.heard-the-song (10405): -1 SPI, not twice over, and it stays with the Hero after the round', () => {
    const t = field(['W.A'], VOICE, { A: { plain: [0, 0, 0, 3] } });
    const grasp = (n: number): void => { t.dice(...quiet, [6, 1, 'AI Step 1'], [8, 2, 'Reaching'], [8, 3, 'Reaching'], [20, n, '']).start('W'); };
    grasp(2); t.round(); grasp(2); t.round();
    expect(sing(t)).toBe(true);
    expect(t.u('A').rules.find((r) => r.r === SONG)!.until).toEqual({ t: 'lasting' });
    // SPI 3 - 1: a 15 makes 17.
    t.dice([6, 6, 'Chorus'], [20, 15, ''], ...d(8, 3, 2, 'Chorus'), [6, 1, 'AI Step 1'], [8, 2, 'Reaching'], [8, 3, 'Reaching'], [20, 20, '']).start('W');
    const check = t.last.find((e) => e.t === 'check') as unknown as { total: number };
    expect(check.total).toBe(17);
  });
  it('mon.the-voice-beneath-the-bells.chorus-of-the-lost (10404): on a 6, 3d8 psychic on each Hero with the Song, at any distance; a SPI Check halves', () => {
    const t = field(['W.....................A...B', '......................C....'], VOICE);
    t.run((g) => { for (const x of ['A', 'C']) g.s.units[t.id(x)].rules.push({ r: SONG, id: 900 + t.id(x), until: { t: 'lasting' } } as never); });
    t.dice([6, 6, 'Chorus'], [20, 2, ''], [20, 20, ''], ...d(8, 6, 5, 'Chorus'), [6, 1, 'AI Step 1']).start('W');
    const lost = ['A', 'B', 'C'].map((x) => 200 - t.u(x).hp);
    expect(lost[1]).toBe(0);
    expect([lost[0], lost[2]].sort((a, b) => a - b)).toEqual([7, 15]);
    const u = field(['W.....................A'], VOICE).dice([6, 6, 'Chorus'], [6, 1, 'AI Step 1']).start('W');
    expect(u.u('A').hp).toBe(200);
  });
  it('mon.the-voice-beneath-the-bells.bell-sense (10406): a bell or a chime anywhere wakes it', () => {
    for (const kind of ['bell', 'chime']) {
      const t = field(['W' + '.'.repeat(30) + 'A'], VOICE, { W: { m: VOICE, asleep: true } }, {});
      const awake = (): boolean => t.s.groups.find((g) => g.units.includes(t.id('W')))!.awake;
      expect(awake()).toBe(false);
      t.run((g) => { g.fire('rung', { u: t.id('A'), e: { kind } }); });
      expect(t.s.groups.find((g) => g.units.includes(t.id('W')))!.awake, kind).toBe(true);
    }
  });
  it('mon.the-voice-beneath-the-bells.small (10401), mon.the-voice-beneath-the-bells.fly (10402), mon.the-voice-beneath-the-bells.undead (10403), and mon.the-voice-beneath-the-bells.immune (10407)', () => {
    const t = field(['W..A'], VOICE);
    expect(t.u('W').sz).toBe(0);
    expect(t.u('W').rules.map((r) => r.r)).toContain('sa.fly');
    immune(t, 'W', ['poisoned', 'bleeding', 'frightened', 'sleeping']);
    expect([burn(t, 'W', 'psychic'), burn(t, 'W', 'fire')]).toEqual([0, 8]);
  });
});

/** The five wyrms share the Multi-Attack sentence and Unyielding Will. */
const wyrm = (id: string, second: string, type: string) => ({
  multi: () => {
    const t = field(['.....', 'AWWWB', '.WWW.', '.WWW.'], id, { A: { hp: 0 } });
    t.free();
    for (let seed = 1; seed <= 8; seed++) {
      const u = field(['.....', 'AWWWB', '.WWW.', '.WWW.'], id, { A: { hp: 0 } }, { seed }).start('W');
      if (steps(u).length) continue;
      expect(attacks(u)).toEqual(['Bite>B', `${second}>B`, `${second}>B`]);
      return;
    }
    expect.fail('no plain activation');
  },
  bite: () => {
    // An activation without any AI Step: the dice and the flat of each damage roll are the printed ones.
    const t = seek((seed) => field(['.....', 'AWWW.', '.WWW.', '.WWW.'], id, {}, { seed }), (x) => !steps(x).length && x.last.filter((e) => e.t === 'damage.roll').length === 3);
    const got = t.last.filter((e) => e.t === 'damage.roll').map((e) => [(e.dice as { d: number; type: string }[])[0], (e.flat as { n: number }[])[0].n] as const).map(([x, f]) => `${x.d} ${f} ${x.type}`);
    expect(got).toEqual(['8 4 piercing', `8 3 ${type}`, `8 3 ${type}`]);
    expect(t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as { k: string }[]).filter((x) => x.k === 'base').length)).toEqual([2, 1, 1]);
    // Reach 2: with one empty square between them, they can still bite.
    const far = seek((seed) => field(['A.WWW', '..WWW', '..WWW'], id, {}, { seed }), (x) => !steps(x).length);
    expect(attacks(far)[0]).toBe('Bite>A');
  },
  ward: () => {
    const t = field(huge('WWW.A.......'), id);
    hex(t, 'W', 'weakened', 'slowed');
    expect([has(t, 'W', 'weakened'), has(t, 'W', 'slowed')]).toEqual([false, false]);
    hex(t, 'W', 'weakened', 'slowed');
    expect([has(t, 'W', 'weakened'), has(t, 'W', 'slowed')]).toEqual([true, true]);
    t.round(); t.set((s) => { s.units[t.id('W')].cond = []; });
    hex(t, 'W', 'slowed');
    expect(has(t, 'W', 'slowed')).toBe(false);
  },
});
/** 4d8 of one type over those in the area, and the activation ends. */
const breathes = (id: string, type: string, rows: string[], who: string[], out: string[] = []) => (): void => {
    const t = field(rows, id).dice([6, 6, 'AI Step 1'], [8, 2, ''], [8, 3, ''], [8, 4, ''], [8, 5, ''], [6, 1, 'Killing Frost']).start('W');
    expect([steps(t), attacks(t)]).toEqual([['Breath'], []]);
    for (const x of who) expect([x, 200 - t.u(x).hp]).toEqual([x, 14]);
    for (const x of out) expect([x, t.u(x).hp]).toEqual([x, 200]);
    expect(t.last.find((e) => e.t === 'damage')!.parts).toEqual(expect.arrayContaining([expect.objectContaining({ type })]));
    const low = seek((seed) => field(rows, id, {}, { seed }), (x) => x.last.some((e) => e.t === 'roll' && String(e.why).startsWith('AI Step 1') && e.r === 5));
    expect(steps(low)).not.toContain('Breath');
};

describe('Maelthorn the Verdant (10409)', () => {
  const w = wyrm(MAEL, 'Claws', 'slashing');
  it('mon.maelthorn-the-verdant.multi-attack: mon.maelthorn-the-verdant.bite and two mon.maelthorn-the-verdant.claws at the nearest above 0 HP', w.multi);
  it('mon.maelthorn-the-verdant.bite: Reach 2, 2d8 + 4 piercing, and mon.maelthorn-the-verdant.claws: 1d8 + 3 slashing', w.bite);
  it('mon.maelthorn-the-verdant.unyielding-will: the first enemy effect of a round lays none of its conditions, and the second lays them', w.ward);
  it('mon.maelthorn-the-verdant.breath (10418): on a 6, 4d8 poison on those in the area, and the activation ends', breathes(MAEL, 'poison', huge('WWW...AB....'), ['A', 'B']));
  const quiet: Roll[] = [[6, 1, 'AI Step 1']];
  const hurt = (hp: (max: number) => number) => (seed: number): Table => { const t = field(huge('WWW....A....'), MAEL, {}, { seed }); return t.set((s) => { const u = s.units[t.id('W')]; u.hp = hp(u.hpMax); }); };
  const six = (x: Table): boolean => x.last.some((e) => e.t === 'roll' && e.why === 'AI Step 2: The Forest Answers' && e.r >= 5);
  it('mon.maelthorn-the-verdant (10409): a whole activation: at half HP the forest answers, and the wyrm bites on', () => {
    const t = seek(hurt((m) => m / 2), (x) => steps(x)[0] === 'The Forest Answers');
    expect([steps(t), attacks(t)[0], count(t, 'mon.forest-troll')]).toEqual([['The Forest Answers'], 'Bite>A', 1]);
  });
  it('mon.maelthorn-the-verdant.the-forest-answers (10419): not above half their Max HP, and once an adventure', () => {
    for (let seed = 1; seed <= 30; seed++) expect(steps(hurt((m) => m / 2 + 1)(seed).start('W'))).not.toContain('The Forest Answers');
    const t = seek(hurt(() => 1), six);
    expect(steps(t)).toEqual(['The Forest Answers']);
    for (let seed = 1; seed <= 12; seed++) expect(steps(again(t))).not.toContain('The Forest Answers');
    expect(count(t, 'mon.forest-troll')).toBe(1);
  });
  it('mon.maelthorn-the-verdant.immune (10430) poison, mon.maelthorn-the-verdant.resistant (10431) arcane', () => {
    const t = field(huge(), MAEL);
    expect([burn(t, 'W', 'poison'), burn(t, 'W', 'arcane'), burn(t, 'W', 'fire')]).toEqual([0, 4, 8]);
  });
  it('mon.maelthorn-the-verdant.fly (10427), mon.maelthorn-the-verdant.swim (10428), mon.maelthorn-the-verdant.amphibious (10429), and mon.maelthorn-the-verdant.frightful-presence (10432)', () => {
    const t = field(['WWW.....A', 'WWW......', 'WWW......'], MAEL);
    expect(t.u('W').rules.map((r) => r.r)).toEqual(expect.arrayContaining(['sa.fly', 'sa.swim', 'sa.amphibious', 'sa.frightful-presence']));
    expect(has(t.dice([20, 2, '']).start('A'), 'A', 'frightened')).toBe(true);
    expect(has(field(['WWW......A', 'WWW.......', 'WWW.......'], MAEL).start('A'), 'A', 'frightened')).toBe(false);
  });
});

describe('Sirrach the Black (10435)', () => {
  const w = wyrm(SIRRACH, 'Claws', 'slashing');
  it('mon.sirrach-the-black.multi-attack: mon.sirrach-the-black.bite and two mon.sirrach-the-black.claws at the nearest above 0 HP', w.multi);
  it('mon.sirrach-the-black.bite: Reach 2, 2d8 + 4 piercing, and mon.sirrach-the-black.claws: 1d8 + 3 slashing', w.bite);
  it('mon.sirrach-the-black.unyielding-will: the first enemy effect of a round lays none of its conditions, and the second lays them', w.ward);
  it('mon.sirrach-the-black.breath (10444): on a 6, 4d8 necrotic on those in the area, and the activation ends', breathes(SIRRACH, 'necrotic', huge('WWW...A.....B.'), ['A', 'B']));
  const amb: Roll[] = [[6, 1, 'AI Step 1'], [6, 5, 'AI Step 2']];
  const rows = ['WWW.......', 'WWW....A..', 'WWW.......'];
  it('mon.sirrach-the-black (10435): a whole activation: it surfaces beside the weakest and bites with Advantage', () => {
    const t = field(rows, SIRRACH).dice(...amb, [8, 2, 'Bite'], [8, 3, 'Bite'], [8, 6, 'Bite'], [8, 4, 'Claws'], [8, 4, 'Claws']).start('W');
    // 3 + 6 + 4 from the Bite (the 2 is dropped), and 4 + 3 from each Claws.
    expect(200 - t.u('A').hp).toBe(13 + 7 + 7);
    expect([steps(t), attacks(t)[0]]).toEqual([['Burrow Ambush'], 'Bite>A']);
    expect(at(t, 'W')[0]).toBe(4);
  });
  it('mon.sirrach-the-black.burrow-ambush (10445): the lowest HP, beside them, the first damage with Advantage and no later one, and not out of the Burrow\'s reach', () => {
    const t = field(['WWW.......', 'WWW....A..', 'WWW......B'], SIRRACH, { A: { hp: 150 }, B: { hp: 190 } }, { seed: 1 }).set((s) => { s.opts.script = undefined; }).dice(...amb, ...d(8, 3, 5, 'Bite'), [8, 4, 'Claws'], [8, 4, 'Claws']).start('W');
    expect([steps(t), attacks(t)[0]]).toEqual([['Burrow Ambush'], 'Bite>A']);
    const rolls = t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as { k: string }[]).length);
    expect(rolls[0]).toBeGreaterThan(2);
    expect(rolls.slice(1).every((n) => n === 1)).toBe(true);
    for (let seed = 1; seed < 12; seed++) expect(steps(field(['WWW...............A', 'WWW................', 'WWW................'], SIRRACH, {}, { seed }).start('W'))).not.toContain('Burrow Ambush');
  });
  it('mon.sirrach-the-black.burrow-ambush (10445): not when there is no square beside the weakest to surface in, although they are near', () => {
    // A, who has the lowest HP, stands in a ring of other Heroes.
    const t = field(['WWW....BCD', 'WWW....EAF', 'WWW....GHI'], SIRRACH, { A: { hp: 100 } });
    for (let seed = 1; seed <= 12; seed++) expect(steps(field(['WWW....BCD', 'WWW....EAF', 'WWW....GHI'], SIRRACH, { A: { hp: 100 } }, { seed }).start('W'))).not.toContain('Burrow Ambush');
    expect(t.u('A').hp).toBe(100);
  });
  it('mon.sirrach-the-black.withering-maw (10456): Max HP falls by what a Bite deals, twice over adds up, and it lasts beyond the round; Claws do not', () => {
    const t = field(huge(), SIRRACH), base = maxHp(t.s, t.u('A'));
    const go = (): void => { t.set((s) => { s.opts.script = undefined; for (const u of s.units) for (const k of Object.keys(u.used)) if (k.startsWith('round')) delete u.used[k]; }).dice([6, 1, 'AI Step 1'], [6, 1, 'AI Step 2'], [8, 3, 'Bite'], [8, 4, 'Bite'], [8, 2, 'Claws'], [8, 2, 'Claws'], [20, 20, ''], [20, 20, '']).start('W'); };
    go();
    expect(maxHp(t.s, t.u('A'))).toBe(base - 11);
    t.round(); go(); t.round();
    expect(maxHp(t.s, t.u('A'))).toBe(base - 22);
  });
  it('mon.sirrach-the-black.fly (10453), mon.sirrach-the-black.burrow (10454), mon.sirrach-the-black.darkvision (10455), mon.sirrach-the-black.resistant (10457), and mon.sirrach-the-black.frightful-presence (10458)', () => {
    const t = field(['WWW.....A', 'WWW......', 'WWW......'], SIRRACH);
    expect(t.u('W').rules.map((r) => r.r)).toEqual(expect.arrayContaining(['sa.fly', 'sa.burrow', 'sa.darkvision', 'sa.frightful-presence']));
    expect([burn(t, 'W', 'arcane'), burn(t, 'W', 'fire')]).toEqual([4, 8]);
    expect(has(t.dice([20, 2, '']).start('A'), 'A', 'frightened')).toBe(true);
  });
});

describe('Visath the White (10461)', () => {
  const w = wyrm(VISATH, 'Claws', 'slashing');
  it('mon.visath-the-white.multi-attack: mon.visath-the-white.bite and two mon.visath-the-white.claws at the nearest above 0 HP', w.multi);
  it('mon.visath-the-white.bite: Reach 2, 2d8 + 4 piercing, and mon.visath-the-white.claws: 1d8 + 3 slashing', w.bite);
  it('mon.visath-the-white.unyielding-will: the first enemy effect of a round lays none of its conditions, and the second lays them', w.ward);
  it('mon.visath-the-white.breath (10470): on a 6, 4d8 ice on those in the area, and the activation ends', breathes(VISATH, 'ice', huge('WWW...AB....'), ['A', 'B']));
  it('mon.visath-the-white (10461): a whole activation: the Breath, and the frost that holds', () => {
    const t = field(huge('WWW...A.....'), VISATH).dice([6, 6, 'AI Step 1'], [8, 2, ''], [8, 3, ''], [8, 4, ''], [8, 5, ''], [6, 5, '']).start('W');
    expect([steps(t), has(t, 'A', 'immobilized'), t.left]).toEqual([['Breath'], true, 0]);
  });
  it('mon.visath-the-white.killing-frost (10483): 5 or 6 Immobilizes those whom the Breath damaged until the end of the round, 4 does not, and no Monster', () => {
    const run = (n: number): Table => field(huge('WWW...AS....'), VISATH, { S: { m: 'mon.skeleton-warrior', side: 0 } }).dice([6, 6, 'AI Step 1'], ...d(8, 4, 2, ''), [6, n, '']).start('W');
    const t = run(6);
    expect([has(t, 'A', 'immobilized'), has(t, 'S', 'immobilized')]).toEqual([true, false]);
    expect(has(run(4), 'A', 'immobilized')).toBe(false);
    t.free().round();
    expect(has(t, 'A', 'immobilized')).toBe(false);
  });
  it('mon.visath-the-white.glacial-sweep (10471): on 5+, STR or Slowed within 4", their spaces turn Difficult for the round, and it goes on', () => {
    const run = (failed: boolean): Table => seek((seed) => field(['WWW............', 'WWW...A.....B..', 'WWW............'], VISATH, {}, { seed }), (x) => steps(x)[0] === 'Glacial Sweep' && x.last.some((e) => e.t === 'check' && e.why === 'Glacial Sweep' && e.ok !== failed));
    const t = run(true);
    expect([steps(t), has(t, 'A', 'slowed'), has(t, 'B', 'slowed')]).toEqual([['Glacial Sweep'], true, false]);
    expect(attacks(t).length).toBeGreaterThan(0);
    const hard = (x: Table, q: [number, number]): boolean => (G2(x.s).tags[x.sq(...q)] & TAG.difficult) !== 0;
    expect([hard(t, [6, 1]), hard(t, [12, 1])]).toEqual([true, false]);
    const p = run(false);
    expect([has(p, 'A', 'slowed'), hard(p, [6, 1])]).toEqual([false, true]);
    t.free().round();
    expect(hard(t, [6, 1])).toBe(false);
  });
  it('mon.visath-the-white.glacial-presence (10482): within 6" all ground costs an enemy double', () => {
    const rows = (x: number): string[] => Array.from({ length: 5 }, (_, y) => { const r = (y < 3 ? 'WWW' : '...') + '.'.repeat(12); return y === 0 ? r.slice(0, x) + 'A' + r.slice(x + 1) : r; });
    expect(field(rows(6), VISATH, { A: { plain: [0, 0, 0, 30] } }).start('A').no('move', [6, 4])).not.toBeNull();
    expect(field(rows(12), VISATH).start('A').no('move', [12, 4])).toBeNull();
  });
  it('mon.visath-the-white.immune (10480) ice, mon.visath-the-white.resistant (10484), mon.visath-the-white.fly (10479), mon.visath-the-white.ice-glide (10481), and mon.visath-the-white.frightful-presence (10485)', () => {
    const t = field(['WWW.....A', 'WWW......', 'WWW......'], VISATH);
    expect(t.u('W').rules.map((r) => r.r)).toEqual(expect.arrayContaining(['sa.fly', 'sa.ice-glide', 'sa.frightful-presence']));
    expect([burn(t, 'W', 'ice'), burn(t, 'W', 'arcane'), burn(t, 'W', 'fire')]).toEqual([0, 4, 8]);
    expect(has(t.dice([20, 2, '']).start('A'), 'A', 'frightened')).toBe(true);
  });
});

describe('Khorrun the Dracolich (10488)', () => {
  const w = wyrm(KHORRUN, 'Witchfire Lash', 'necrotic');
  it('mon.khorrun-the-dracolich.multi-attack: mon.khorrun-the-dracolich.bite and two mon.khorrun-the-dracolich.witchfire-lash at the nearest above 0 HP', w.multi);
  it('mon.khorrun-the-dracolich.bite: Reach 2, 2d8 + 4 piercing, and mon.khorrun-the-dracolich.witchfire-lash: 1d8 + 3 necrotic', w.bite);
  it('mon.khorrun-the-dracolich.unyielding-will: the first enemy effect of a round lays none of its conditions, and the second lays them', w.ward);
  it('mon.khorrun-the-dracolich.breath (10497): on a 6, 4d8 lightning on those in the area, and the activation ends', breathes(KHORRUN, 'lightning', huge('WWW...A.......B.'), ['A', 'B']));
  const raise = (): Table => seek((seed) => field(huge(), KHORRUN, {}, { seed }), (x) => steps(x)[0] === 'Raise the Drowned Ledger');
  it('mon.khorrun-the-dracolich (10488): a whole activation: a Skeleton Warrior rises, and the Multi-Attack follows', () => {
    const t = raise();
    expect([steps(t), attacks(t), count(t, 'mon.skeleton-warrior')]).toEqual([['Raise the Drowned Ledger'], ['Bite>A', 'Witchfire Lash>A', 'Witchfire Lash>A'], 1]);
  });
  it('mon.khorrun-the-dracolich.raise-the-drowned-ledger (10498): once an adventure', () => {
    const t = raise();
    for (let seed = 1; seed <= 12; seed++) expect(steps(again(t))).not.toContain('Raise the Drowned Ledger');
    expect(count(t, 'mon.skeleton-warrior')).toBe(1);
  });
  it('mon.khorrun-the-dracolich.paralyzing-presence (10509): an enemy that starts within 6" makes a SPI Check or is Slowed until the end of the round', () => {
    const t = field(['WWW.....A', 'WWW......', 'WWW......'], KHORRUN).dice([20, 2, ''], [20, 2, '']).start('A');
    expect([has(t, 'A', 'slowed'), t.left]).toEqual([true, 0]);
    t.free().round();
    expect(has(t, 'A', 'slowed')).toBe(false);
    expect(has(field(['WWW......A', 'WWW.......', 'WWW.......'], KHORRUN).start('A'), 'A', 'slowed')).toBe(false);
  });
  it('mon.khorrun-the-dracolich.immune (10508), mon.khorrun-the-dracolich.undead (10507), mon.khorrun-the-dracolich.resistant (10510), mon.khorrun-the-dracolich.fly (10506), and mon.khorrun-the-dracolich.frightful-presence (10511)', () => {
    const t = field(huge(), KHORRUN);
    immune(t, 'W', ['poisoned', 'bleeding', 'frightened', 'sleeping']);
    expect([burn(t, 'W', 'lightning'), burn(t, 'W', 'necrotic'), burn(t, 'W', 'arcane'), burn(t, 'W', 'fire')]).toEqual([0, 0, 4, 8]);
    expect(t.u('W').rules.map((r) => r.r)).toEqual(expect.arrayContaining(['sa.fly', 'sa.frightful-presence']));
  });
});

describe('Vossegar of the Flooded Cathedral (10514)', () => {
  const w = wyrm(VOSSEGAR, 'Claws', 'slashing');
  it('mon.vossegar-of-the-flooded-cathedral.multi-attack: mon.vossegar-of-the-flooded-cathedral.bite and two mon.vossegar-of-the-flooded-cathedral.claws at the nearest above 0 HP', w.multi);
  it('mon.vossegar-of-the-flooded-cathedral.bite: Reach 2, 2d8 + 4 piercing, and mon.vossegar-of-the-flooded-cathedral.claws: 1d8 + 3 slashing', w.bite);
  it('mon.vossegar-of-the-flooded-cathedral.unyielding-will: the first enemy effect of a round lays none of its conditions, and the second lays them', w.ward);
  it('mon.vossegar-of-the-flooded-cathedral.breath (10523): on a 6, 4d8 acid on those in the area, and the activation ends', breathes(VOSSEGAR, 'acid', huge('WWW...AB....'), ['A', 'B']));
  const floods = (rows: string[], hp = 200): Table => seek((seed) => field(rows, VOSSEGAR, { A: { hp } }, { seed }), (x) => steps(x)[0] === 'Rising Flood');
  it('mon.vossegar-of-the-flooded-cathedral (10514): a whole activation: the flood rises, they close in (Q10), and the Claws follow the Bite', () => {
    const t = floods(['WWW........', 'WWW.A......', 'WWW........']);
    expect([steps(t), attacks(t), at(t, 'A')]).toEqual([['Rising Flood'], ['Bite>A', 'Claws>A', 'Claws>A'], [4, 1]]);
  });
  it('mon.vossegar-of-the-flooded-cathedral.rising-flood (10524): Open and Cover within 8" turn Difficult for good; nothing farther, and no wall', () => {
    const t = floods(['WWW.c#....................', 'WWW.A.....................', 'WWW.......................']);
    const hard = (q: [number, number]): boolean => (G2(t.s).tags[t.sq(...q)] & TAG.difficult) !== 0;
    expect([hard([4, 0]), hard([7, 2]), hard([5, 0]), hard([20, 2])]).toEqual([true, true, false, false]);
    t.free().round().round();
    expect(hard([7, 2])).toBe(true);
  });
  it('mon.vossegar-of-the-flooded-cathedral.drowning-coils (10535): Pulled 2"; in water Immobilized until 1 AP breaks free, past the end of the round; on dry ground not', () => {
    // Struck from 2 squares away: by their own script they would first be Engaged (Q10), and the Pull would move nobody.
    const bite = (rows: string[]): Table => { for (let seed = 1; seed <= 300; seed++) { const x = field(rows, VOSSEGAR, {}, { seed }).run((g) => { const w = g.s.units.find((u) => u.key === VOSSEGAR)!, a = g.s.units.find((u) => u.kind === 'hero')!; g.push('strike', { u: w.id, at: [a.id] }); }); if (attacks(x)[0] === 'Bite>A' && x.u('A').hp < 200) return x; } throw new Error('no seed bites'); };
    const wet = bite(['WWW~~~~.....', 'WWW~A~~.....', 'WWW~~~~.....']);
    expect(at(wet, 'A')[0]).toBe(3);
    expect(has(wet, 'A', 'immobilized')).toBe(true);
    wet.free().round();
    expect(has(wet, 'A', 'immobilized')).toBe(true);
    wet.start('A', {});
    const ap = wet.u('A').ap;
    wet.act(`ability:${VOSSEGAR}.drowning-coils#on.0.do.1.then.1.rule#act.escape`);
    expect([has(wet, 'A', 'immobilized'), ap - wet.u('A').ap]).toEqual([false, 1]);
    const dry = bite(['WWW.........', 'WWW.A.......', 'WWW.........']);
    expect([at(dry, 'A')[0] < 4, has(dry, 'A', 'immobilized')]).toEqual([true, false]);
  });
  it('mon.vossegar-of-the-flooded-cathedral.immune (10536) acid, mon.vossegar-of-the-flooded-cathedral.resistant (10537), mon.vossegar-of-the-flooded-cathedral.fly (10532), mon.vossegar-of-the-flooded-cathedral.swim (10533), mon.vossegar-of-the-flooded-cathedral.amphibious (10534), and mon.vossegar-of-the-flooded-cathedral.frightful-presence (10538)', () => {
    const t = field(['WWW.....A', 'WWW......', 'WWW......'], VOSSEGAR);
    expect(t.u('W').rules.map((r) => r.r)).toEqual(expect.arrayContaining(['sa.fly', 'sa.swim', 'sa.amphibious', 'sa.frightful-presence']));
    expect([burn(t, 'W', 'acid'), burn(t, 'W', 'arcane'), burn(t, 'W', 'fire')]).toEqual([0, 4, 8]);
    expect(has(t.dice([20, 2, '']).start('A'), 'A', 'frightened')).toBe(true);
  });
});

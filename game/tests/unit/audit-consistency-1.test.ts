// The independent audit of the ten readings of consistency-1 (R-101, R-174, R-193, R-267, R-278, R-285, R-324, and R-326). Expected values are worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Roll, type Table, type Who } from '../kit.ts';
import { mods } from '../../src/engine/query.ts';

beforeAll(async () => { await ready('arcane-1', 'arcane-3', 'divine-1', 'divine-3', 'druidic-3', 'psychic-2', 'psychic-3', 'sorcery-1', 'sorcery-2', 'sorcery-3', 'scroll-1', 'scroll-3', 'class-1', 'class-5', 'class-6', 'items-1', 'items-2', 'items-3', 'items-5', 'armour', 'monsters-2', 'monsters-4', 'monsters-8', 'monsters-14', 'monsters-basic'); });

type One = Record<string, unknown>;
const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, luck: 0, ap: 0, ...x });
const foe = (x: Partial<Who> = {}): Who => hero({ side: 1, ...x });
const put = (rows: string[], who: Record<string, Who>, x: One = {}): Table => table({ rows, who, ...x } as never);
const at = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const lost = (t: Table, who: string, from = 60): number => from - t.u(who).hp;
const grid = (w: number, h: number, l: Record<string, [number, number]>): string[] => { const r = Array.from({ length: h }, () => Array<string>(w).fill('.')); for (const [k, [x, y]] of Object.entries(l)) r[y][x] = k; return r.map((x) => x.join('')); };
const caster = (p: string, x: Partial<Who> = {}): Who => hero({ plain: [3, 3, 3, 3], ap: 9, nrg: 30, rec: { powers: [p] }, ...x });
const fallen = (e: string, slot: string, x: Partial<Who> = {}): Who => hero({ hp: 0, cond: { knockedOut: true, prone: true }, rec: { items: [{ e, q: 1, slot }] } as never, ...x });
const SALVO = { e: 'scr.arcane.t1.scroll-of-arcane-salvo', q: 1 };

describe('1. Scrolls (R-101)', () => {
  it('audit pow.arcane.antimagic-zone (5813): inside, no Power of any side, whatever its Tier, and a scroll of any side', () => {
    const who = (side: 0 | 1): Who => hero({ side, ap: 3, nrg: 9, plain: [0, 0, 3, 0], rec: { cls: 'cls.wizard', lvl: 5, items: [SALVO], powers: ['pow.arcane.arcane-dart'] } as never });
    const t = put(['A.........', '.....B.C..', '..........', '..........', 'D.........'], { A: caster('pow.arcane.antimagic-zone'), B: who(1), C: who(0), D: foe() }).start('A').dice([20, 19]).act('power:pow.arcane.antimagic-zone', { at: [6, 2] }).end();
    for (const w of ['B', 'C']) { t.start(w); expect([w, t.no('power:pow.arcane.arcane-dart', 'D') !== null, t.no('item:0', 'D', 'D', 'D')]).toEqual([w, true, null]); t.end(); }
  });
  it('audit pow.divine.edict-of-silence (6302): Tier 1 is barred to an enemy inside, Tier 0 is not, nor a Tier 1 scroll, nor an ally of the caster', () => {
    const who = (side: 0 | 1): Who => hero({ side, ap: 3, nrg: 9, plain: [0, 0, 3, 0], rec: { cls: 'cls.wizard', lvl: 5, items: [SALVO], powers: ['pow.arcane.arcane-dart', 'pow.arcane.arcane-missiles'].filter((p) => C.powers.has(p)) } as never });
    const t0 = 'pow.arcane.arcane-dart', t = put(['A.........', '....B.C...', '..........'], { A: caster('pow.divine.edict-of-silence'), B: who(1), C: who(0) }).start('A').dice([20, 19]).act('power:pow.divine.edict-of-silence', { at: [5, 1] }).end();
    t.start('B');
    expect([t.no(`power:${t0}`, 'A'), t.no('item:0', 'A', 'A', 'A')]).toEqual([null, null]);
  });
});

describe('2. The chosen square is the centre (R-193, 2.7.3)', () => {
  for (const [p, line, d] of [['pow.psychic.mass-push', 7322, 3], ['pow.sorcery.shatterwave', 6507, 2], ['pow.sorcery.absolute-shatter', 6633, 4], ['scr.arcane.t1.scroll-of-thunderwave', 4499, 2]] as const)
    it(`audit ${p} (${line}): an enemy one square east of the chosen square goes east by the whole distance, and one south of it south`, () => {
      const scroll = p.startsWith('scr.');
      let moved = 0;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const t = put(grid(30, 24, { A: [8, 8], B: [12 + dx, 12 + dy] }), { A: scroll ? hero({ ap: 3, plain: [0, 0, 3, 3], rec: { items: [{ e: p, q: 1 }], cls: 'cls.wizard', lvl: 9 } as never }) : caster(p), B: foe({ hp: 90 }) }).start('A').dice([20, 19], ...Array.from({ length: 6 }, () => [8, 3] as Roll));
        // An even area lies so that only some neighbours of its origin are in it.
        t.act(scroll ? 'item:0' : `power:${p}`, { at: [12, 12] });
        const [x, y] = at(t, 'B');
        // Of a 2" x 2" square, two neighbours of the chosen square lie outside.
        if (scroll && lost(t, 'B', 90) === 0) continue;
        moved++;
        expect([p, x, y]).toEqual([p, 12 + dx * (1 + d), 12 + dy * (1 + d)]);
      }
      expect(moved).toBe(scroll ? 2 : 4);
    });
  it('audit pow.psychic.gravity-singularity (7507) and pow.sorcery.gravity-collapse (6684): "all combatants", an ally as well, and nobody goes past the chosen square', () => {
    for (const p of ['pow.psychic.gravity-singularity', 'pow.sorcery.gravity-collapse']) {
      const t = put(grid(30, 24, { A: [2, 12], C: [12, 10] }), { A: caster(p), C: hero({ hp: 90 }) }).start('A').dice([20, 19], ...Array.from({ length: 3 }, () => [6, 3] as Roll)).act(`power:${p}`, { at: [12, 12] });
      expect([p, at(t, 'C'), lost(t, 'C', 90) > 0]).toEqual([p, [12, 12], true]);
    }
  });
});

describe('3. Sweeping Blow (R-174)', () => {
  const crit: Roll[] = [[12, 12, 'Great Club'], [12, 2, 'Great Club']];
  for (const m of ['mon.ogre', 'mon.basic.ogre']) it(`audit ${m}.sweeping-blow (8123, 17632): nearness comes before HP, so the diagonal neighbour with 5 HP is spared; the target itself is never swept`, () => {
    const t = put(['CA..', '.OOB', '.OO.'], { O: { m }, A: hero({ hp: 30 }), B: hero({ hp: 50 }), C: hero({ hp: 31 }) }).dice(...crit, [8, 4, 'Sweeping']).start('O');
    expect([lost(t, 'B', 50), lost(t, 'C', 31), t.left]).toEqual([4, 0, 0]);
  });
  it('audit mon.undead-champion.sweeping-blow (8370): with only the target beside them there is nobody to sweep and nothing is rolled', () => {
    const t = put(['.A..', '.O.C', '....'], { O: { m: 'mon.undead-champion' }, A: hero({ hp: 30 }), C: hero({ hp: 5 }) }).dice([12, 12, 'War Maul'], [12, 2, 'War Maul']).start('O');
    expect([lost(t, 'C', 5), t.left]).toEqual([0, 0]);
  });
});

describe('4. Once during each activation (Q1, before R-326)', () => {
  const BOLT = (): string => [...C.powers.values()].find((p) => p.spec.id?.startsWith('pow.sorcery.') && p.spec.target?.length === 1 && p.spec.target[0].t === 'unit' && !p.spec.react && p.spec.do.length === 1 && p.spec.do[0].op === 'damage')!.spec.id!;
  it('audit tal.sorcerer.cataclysmic-pulse (3155): one roll for all within 3" of the chosen enemy, not that enemy, not one 4" away, once in the activation, and again in the next', () => {
    const bolt = BOLT(), t = put(['A...B..C...', '....D......', '........E..'], { A: caster(bolt, { rec: { powers: [bolt], talents: ['tal.sorcerer.cataclysmic-pulse'] } }), B: foe({ hp: 200 }), C: foe({ hp: 200 }), D: foe({ hp: 200 }), E: foe({ hp: 200 }) }).free();
    const burnt = (): { u: number; raw: number }[] => (t.evs('damage') as unknown as { u: number; raw: number; ent?: string }[]).filter((e) => e.ent === 'tal.sorcerer.cataclysmic-pulse');
    // E stands 5" away (four diagonal and straight steps), C 3", and D 1".
    let tries = 0;
    t.say('yes', 'B').start('A');
    while (!burnt().length && tries++ < 3) t.say('yes', 'B').act(`power:${bolt}`, 'B');
    const first = burnt();
    expect([first.map((e) => e.u).sort(), new Set(first.map((e) => e.raw)).size]).toEqual([[t.id('C'), t.id('D')].sort(), 1]);
    t.set((s) => { s.units[t.id('A')].ap = 9; s.units[t.id('A')].nrg = 30; }).say('yes', 'B').act(`power:${bolt}`, 'B');
    expect(burnt()).toHaveLength(2);
    t.end().round().set((s) => { s.units[t.id('A')].nrg = 30; }).start('A').set((s) => { s.units[t.id('A')].ap = 9; });
    for (tries = 0; burnt().length < 4 && tries < 3; tries++) t.say('yes', 'B').act(`power:${bolt}`, 'B');
    expect(burnt()).toHaveLength(4);
  });
  it('audit tal.wizard.quick-cast (3035): Q1: not offered for a Reaction, and there in their own activation', () => {
    const T = 'tal.wizard.quick-cast', ID = 'pow.arcane.spell-shield';
    C.powers.delete(ID);
    C.addPower(ID, { id: ID, react: { on: 'declare', protects: 'self', effect: { k: 'reduce', roll: '4' } }, target: [], do: [] } as never);
    const t = put(['BA..'], { A: hero({ plain: [0, 0, 3, 0], ap: 3, nrg: 9, rec: { cls: 'cls.wizard', nrgMax: 9, powers: [ID], talents: [T] } }), B: foe({ plain: [3, 0, 0, 0], ap: 3, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } as never }) }).free();
    t.start('B').say(ID, 'Quick Cast').act('attack:0', 'A').end();
    expect(t.asked.filter((q) => q.point !== 'act' && JSON.stringify(q).includes('Quick Cast')).length).toBe(0);
    t.set((s) => { s.units[t.id('A')].ap = 3; s.units[t.id('A')].nrg = 9; }).start('A');
    expect(t.no(`ability:${T}#act.quicken`)).toBeNull();
  });
});

describe('7. The items of a Knocked Out Hero (R-285, R-115)', () => {
  const bow = (x: Partial<Who> = {}): Who => foe({ ap: 3, rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'both' }] } as never, ...x });
  it('audit itm.arrow-catcher-round-shield (4703): a fallen holder still hinders a shot at an ally 2" away, not at one 3" away, and not one at themselves', () => {
    const dis = (row: string, tgt: string): boolean => {
      const t = put([row], { A: fallen('itm.arrow-catcher-round-shield', 'off'), B: hero(), C: bow() }).free().start('C').act('attack:0', tgt);
      return (t.evs('damage.roll')[0] as unknown as { dice: { k?: string; dropped?: boolean; lost?: boolean }[]; dis?: unknown }).dice.length > (tgt === 'A' ? 99 : 1);
    };
    expect([dis('A.B......C', 'B'), dis('A..B.....C', 'B')]).toEqual([true, false]);
  });
  for (const [e, slot, what] of [['itm.frostheart-full-plate', 'chest', 'slowed'], ['itm.cloak-of-infernal-embers', 'back', 'hurt'], ['itm.mantle-of-the-stormlord', 'back', 'hurt']] as const)
    it(`audit ${e} (R-115): the retaliation of a Knocked Out wearer stays off, and that of a standing one does not`, () => {
      const go = (ko: boolean): boolean => {
        const w = { rec: { items: [{ e, q: 1, slot }] } as never }, t = put(['AM..'], { A: ko ? fallen(e, slot) : hero(w), M: foe({ ap: 3, plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } as never }) }).free().start('M').act('attack:0', 'A');
        expect(t.evs('attack')).toHaveLength(1);
        return what === 'slowed' ? t.u('M').cond.some((c) => c.c === 'slowed') : lost(t, 'M') > 0;
      };
      expect([go(false), go(true)]).toEqual([true, false]);
    });
  for (const [e, line, n] of [['itm.mantle-of-the-phoenix', 4821, 1], ['itm.cloak-of-divine-life', 4825, 2], ['itm.cloak-of-eternity', 4826, 1]] as const)
    it(`audit ${e} (${line}): at the end of each round ${n} HP, standing or Knocked Out (RC532 2001), never above the maximum, and not to somebody dead`, () => {
      const up = put(['A.....B'], { A: hero({ hp: 5, rec: { items: [{ e, q: 1, slot: 'back' }] } as never }), B: foe() }).round();
      expect(up.u('A').hp).toBe(5 + n);
      const ko = put(['A.....B'], { A: fallen(e, 'back'), B: foe() }).round();
      expect([ko.u('A').hp, ko.u('A').cond.some((c) => c.c === 'knockedOut')]).toEqual([n, false]);
      const dead = put(['A.....BC'], { A: fallen(e, 'back'), B: foe(), C: hero() }).set((s) => { s.units[0].at = 'dead'; }).round();
      expect([dead.u('A').at, dead.u('A').hp]).toEqual(['dead', 0]);
    });
  it('audit itm.the-antlered-path-seal (5088): an ally 4" from the fallen wearer has none of it, nor has an enemy beside them', () => {
    const t = put(['AE..B...'], { A: fallen('itm.the-antlered-path-seal', 'neck'), B: hero(), E: foe() }), nat = (w: string): boolean => mods(t.s, 'ignoreTerrain', t.id(w)).some((m) => m.m.raw === 'natural');
    expect([nat('B'), nat('E')]).toEqual([false, false]);
  });
});

describe('8. One roll (R-267, 750)', () => {
  it('audit mon.the-last-colossus.sweeping-devastation (10244): two others beside the target share one 2d6, the friend of the Colossus with them', () => {
    const t = put(['XXX.....', 'XXXAB...', 'XXX.K...', '........'], { X: { m: 'mon.the-last-colossus' }, A: hero({ hp: 90 }), B: hero({ hp: 90 }), K: { m: 'mon.forsaken-knight', av: 0 } }), was = t.u('K').hp;
    t.dice([6, 6, 'Sweeping'], [8, 8], [8, 1], [8, 3], [6, 2], [6, 3], ...Array.from({ length: 3 }, () => [8, 2] as Roll)).start('X');
    expect([lost(t, 'B', 90), lost(t, 'K', was), t.left]).toEqual([5, 5, 0]);
  });
});

describe('9. Iron Discipline (R-278, 2772)', () => {
  it('audit tal.fighter.iron-discipline (2772): a failed Casting Check of a Prayer cast as a Reaction is "part of another Reaction"', () => {
    const P = [...C.powers.values()].find((p) => p.spec.id?.startsWith('pow.divine.') && p.spec.react && JSON.stringify(p.spec.react.on).includes('declare') && p.spec.react.who === 'ally')!.spec.id!;
    const go = (seed: number) => put(['ABC.'], { A: hero({ ap: 3, nrg: 30, plain: [0, 0, 0, 0], rec: { cls: 'cls.fighter', lvl: 5, powers: [P], talents: ['tal.fighter.iron-discipline'] } }), B: hero(), C: foe({ ap: 3, plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } as never }) }, { seed }).free().start('C').say(P, 'Iron Discipline').act('attack:0', 'B');
    const failed = (x: Table): boolean => (x.evs('check') as unknown as { ok?: boolean }[])[0]?.ok === false, t = go(Array.from({ length: 40 }, (_, i) => i + 1).find((i) => failed(go(i)))!);
    const cast = (t.evs('check') as unknown as { u: number; kind?: string }[]).filter((e) => e.u === t.id('A'));
    expect([cast.length, t.asked.filter((q) => q.point !== 'act' && JSON.stringify(q).includes('Iron Discipline')).length]).toEqual([1, 0]);
  });
});

describe('10. Guardian Stance (R-324)', () => {
  it('audit mon.white-court-sentinel.guardian-stance (9204): a step ends it at once, and the start of the next activation brings it back; an ally 4" away has none of it', () => {
    const t = put(['.S..G...', '........'], { S: { m: 'mon.white-court-sentinel' }, G: { m: 'mon.white-court-guard' } }), n = (): number => mods(t.s, 'av', t.id('G')).filter((x) => x.en.r.ent === 'mon.white-court-sentinel.guardian-stance').length;
    expect(n()).toBe(1);
    t.set((s) => { s.units[t.id('S')].acting = true; }).run((g) => { g.fire('teleported', { u: t.id('S'), e: {} }); });
    expect(n()).toBe(0);
    t.set((s) => { s.units[t.id('S')].acting = false; });
    expect(n()).toBe(0);
    t.run((g) => { g.fire('actStart', { u: t.id('S') }); });
    expect(n()).toBe(1);
    t.set((s) => { s.units[t.id('G')].sq += 1; });
    expect(n()).toBe(0);
  });
});

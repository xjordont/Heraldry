// Ten readings that two parts of the game once took in two ways (R-101, R-174, R-193, R-267, R-278, R-285, R-324, and R-326), each asked of every holder of the wording.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Roll, type Table, type Who } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import { flag, mods } from '../../src/engine/query.ts';
import type { RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await ready('arcane-3', 'divine-3', 'druidic-3', 'monsters-2', 'monsters-4', 'monsters-basic', 'monsters-8', 'class-1', 'class-5', 'class-6', 'items-1', 'items-3', 'items-4', 'items-5', 'scroll-1', 'scroll-3', 'sorcery-1', 'arcane-1', 'potion-2'); });

type One = Record<string, unknown>;
const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, luck: 0, ap: 0, ...x });
const foe = (x: Partial<Who> = {}): Who => hero({ side: 1, ...x });
const put = (rows: string[], who: Record<string, Who>, x: One = {}): Table => table({ rows, who, ...x } as never);
const lost = (t: Table, who: string, from = 60): number => from - t.u(who).hp;
const at = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const rule = (name: string, spec: RuleSpec): string => { const id = `fx.consistency-1.${name}`; C.addRule(id, id, { name, ...spec }); return id; };
const wear = (e: string, x: Partial<Who> = {}, slot?: string): Who => hero({ hp: 0, cond: { knockedOut: true, prone: true }, rec: { items: [{ e, q: 1, ...(slot ? { slot } : {}) }] } as never, ...x });
const caster = (p: string, x: Partial<Who> = {}): Who => hero({ plain: [3, 3, 3, 3], ap: 9, nrg: 30, rec: { powers: [p] }, ...x });
const open = (w: number, h: number): string[] => Array.from({ length: h }, () => '.'.repeat(w));
const grid = (w: number, h: number, l: Record<string, [number, number]>): string[] => { const r = open(w, h).map((x) => [...x]); for (const [k, [x, y]] of Object.entries(l)) r[y][x] = k; return r.map((x) => x.join('')); };

describe('1. A ban on casting names no scroll (R-101)', () => {
  const SCROLL = { e: 'scr.arcane.t1.scroll-of-arcane-salvo', q: 1 }, reader = (x: Partial<Who> = {}): Who => foe({ ap: 3, nrg: 9, rec: { items: [SCROLL], cls: 'cls.wizard', lvl: 5, powers: ['pow.arcane.arcane-dart'] } as never, ...x });
  it("R-101, pow.druidic.natures-silence (7152): who failed the Check casts no Power, and may read a scroll", () => {
    const t = put(['A...B...'], { A: caster('pow.druidic.natures-silence'), B: reader() }).start('A').dice([20, 19], [20, 2]).act('power:pow.druidic.natures-silence', { at: [4, 1] }).end().start('B');
    expect(t.no('power:pow.arcane.arcane-dart', 'A')).not.toBeNull();
    expect(t.no('item:0', 'A', 'A', 'A')).toBeNull();
  });
  it('R-101, pot.t3.potion-of-gaseous-form (4250): who drank it casts no Power, and may read a scroll', () => {
    const t = put(['A...B...'], { A: foe(), B: hero({ side: 0, ap: 3, nrg: 9, rec: { items: [{ e: 'pot.t3.potion-of-gaseous-form', q: 1 }, SCROLL], cls: 'cls.wizard', lvl: 5, powers: ['pow.arcane.arcane-dart'] } as never }) }).start('B');
    expect(t.no('power:pow.arcane.arcane-dart', 'A')).toBeNull();
    t.act('item:0');
    const i = t.u('B').items.findIndex((x) => x.e === SCROLL.e && x.q > 0);
    expect(t.no('power:pow.arcane.arcane-dart', 'A')).not.toBeNull();
    expect(t.no(`item:${i}`, 'A', 'A', 'A')).toBeNull();
  });
  it('R-101, itm.the-hollow-crown (4909): under Imperial Command an Undead Hero casts no harmful Power, and may read a scroll', () => {
    const t = put(['A...B.......'], { A: hero({ ap: 3, rec: { items: [{ e: 'itm.the-hollow-crown', q: 1, slot: 'head' }] } as never }), B: reader() }).set((x) => { (x.units[1] as unknown as { tags: string[] }).tags = ['undead']; }).start('A');
    t.act('ability:itm.the-hollow-crown#act.command').end().start('B');
    expect(t.no('power:pow.arcane.arcane-dart', 'A')).not.toBeNull();
    expect(t.no('item:0', 'A', 'A', 'A')).toBeNull();
  });
});

describe('2. The centre of an area is the chosen square (R-193)', () => {
  for (const [p, line] of [['pow.psychic.gravity-singularity', 7507], ['pow.sorcery.gravity-collapse', 6684]] as const)
    it(`R-193, ${p} (${line}): a Pull of 3" ends on the chosen square, not at the edge of the middle four`, () => {
      const t = put(grid(24, 14, { A: [0, 0], B: [8, 6] }), { A: caster(p), B: foe() }).start('A').dice([20, 19], ...Array.from({ length: 3 }, () => [6, 3] as Roll));
      // The square is columns 4 to 9 or 3 to 8, and its centre column 5.
      t.act(`power:${p}`, { at: [5, 6] });
      expect(at(t, 'B')).toEqual([5, 6]);
    });
  it('R-193: every Push and Pull of an area names the origin square', () => {
    for (const p of ['pow.psychic.mass-push', 'pow.sorcery.shatterwave', 'pow.sorcery.absolute-shatter', 'pow.psychic.gravity-singularity', 'pow.sorcery.gravity-collapse', 'scr.arcane.t1.scroll-of-thunderwave']) {
      const l = (C.powers.get(p)!.spec.do as unknown as { op: string; from?: string }[]).filter((o) => o.op === 'push' || o.op === 'pull');
      expect([p, l.map((o) => o.from)]).toEqual([p, ['origin']]);
    }
  });
});

describe('3. Sweeping Blow (R-174, 7685 to 7690)', () => {
  for (const [m, w, why, die] of [['mon.ogre', 2, 'Great Club', 8], ['mon.basic.ogre', 2, 'Great Club', 8], ['mon.undead-champion', 1, 'War Maul', 6]] as const) {
    const rows = w === 2 ? ['.A..', 'BOOC', '.OO.'] : ['.A.', 'BOC', '...'], crit: Roll[] = [[12, 12, why], [12, 2, why]];
    const go = (b: Partial<Who>, c: Partial<Who>, dice: Roll[], set?: (t: Table) => void): number[] => {
      const t = put(rows, { O: { m }, A: hero({ hp: 30 }), B: hero(b), C: hero(c) }), was = ['B', 'C'].map((x) => t.u(x).hp);
      set?.(t); t.dice(...crit, ...dice).start('O');
      return [was[0] - t.u('B').hp, was[1] - t.u('C').hp, t.left];
    };
    it(`R-174, ${m}.sweeping-blow: between two equally near the lower HP, then the most recent attacker, and then a die`, () => {
      expect(go({ hp: 50 }, { hp: 40 }, [[die, 4, 'Sweeping']])).toEqual([0, 4, 0]);
      expect(go({ hp: 40 }, { hp: 50 }, [[die, 4, 'Sweeping']])).toEqual([4, 0, 0]);
      expect(go({}, {}, [[die, 4, 'Sweeping']], (t) => { t.set((s) => { s.units[t.id('C')].hp = s.units[t.id('B')].hp; s.units[t.id('O')].mon!.lastHit = t.id('C'); }); })).toEqual([0, 4, 0]);
      expect(go({}, {}, [[2, 2, 'Sweeping'], [die, 4, 'Sweeping']])).toEqual([0, 4, 0]);
    });
    it(`R-174, ${m}.sweeping-blow: a friend of the Monster with fewer HP comes before an enemy`, () => {
      const t = put(rows, { O: { m }, A: hero({ hp: 30 }), B: { m: 'mon.bandit', hp: 9, av: 0 }, C: hero() }).dice(...crit, [die, 4, 'Sweeping']).start('O');
      expect([t.u('B').hp, lost(t, 'C'), t.left]).toEqual([5, 0, 0]);
    });
  }
});

describe('4. Once during each activation (Q1, before R-326, 1753)', () => {
  const BOLT = 'pow.sorcery.sorcerous-bolt';
  it('R-326, tal.sorcerer.cataclysmic-pulse (3155): not again in the activation of somebody else, until the next of their own', () => {
    const bolt = [...C.powers.values()].find((p) => p.spec.id?.startsWith('pow.sorcery.') && p.spec.target?.length === 1 && p.spec.target[0].t === 'unit' && !p.spec.react && p.spec.do.length === 1 && p.spec.do[0].op === 'damage')?.spec.id ?? BOLT;
    const spark = rule('spark', { on: [{ at: 'actStart', who: 'enemy', do: [{ op: 'cast', p: `'${bolt}'`, ap: 0, nrg: 0 }] }] });
    const t = put(['A...BC..', '........'], { A: caster(bolt, { rec: { powers: [bolt], talents: ['tal.sorcerer.cataclysmic-pulse'] }, rules: [spark] }), B: foe(), C: foe() }).free();
    const burnt = (): number => (t.evs('damage') as unknown as { u: number; ent?: string }[]).filter((e) => e.u === t.id('C') && e.ent === 'tal.sorcerer.cataclysmic-pulse').length;
    t.say('yes', 'B').start('A').act(`power:${bolt}`, 'B');
    expect(burnt()).toBe(1);
    t.end().say('yes', 'B').start('B');
    const cast = (t.evs('damage') as unknown as { u: number; ent?: string }[]).filter((e) => e.u === t.id('B')).length;
    expect([cast, burnt()]).toEqual([2, 1]);
  });
  it('R-326, tal.wizard.quick-cast (3035): Q1: only in their own activation, so never offered for a Reaction', () => {
    const ID = 'pow.arcane.spell-shield', T = 'tal.wizard.quick-cast';
    C.powers.delete(ID);
    C.addPower(ID, { id: ID, react: { on: 'declare', protects: 'self', effect: { k: 'reduce', roll: '4' } }, target: [], do: [] } as never);
    const club = { plain: [3, 0, 0, 0] as [number, number, number, number], ap: 3, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } as never };
    const go = (first: boolean): number => {
      const t = put(['BAC'], { A: hero({ plain: [0, 0, 3, 0], ap: 3, nrg: 9, rec: { cls: 'cls.wizard', nrgMax: 9, powers: [ID], talents: [T] } }), B: foe(club), C: foe(club) }).free();
      if (first) t.start('A').act(`ability:${T}#act.quicken`).end();
      const asked = (): number => t.asked.filter((q) => JSON.stringify(q).includes('Quick Cast') && q.point !== 'act').length;
      for (const w of ['B', 'C']) t.start(w).say(ID, 'Quick Cast').act('attack:0', 'A').end();
      return asked();
    };
    expect([go(true), go(false)]).toEqual([0, 0]);
  });
});

describe('7. What a Knocked Out Hero wears goes on (R-285, 1938)', () => {
  const NAT = (t: Table): boolean => mods(t.s, 'ignoreTerrain', t.id('B')).some((m) => m.m.raw === 'natural');
  it('R-285, itm.the-antlered-path-seal (5088): allies within 3" still ignore natural Difficult Terrain', () => {
    expect(NAT(put(['AB......'], { A: wear('itm.the-antlered-path-seal', {}, 'neck'), B: hero() }))).toBe(true);
  });
  it('R-285, itm.the-hollow-crown (4908): an Undead that begins within 6" of the fallen wearer keeps its AI Steps (owner)', () => {
    const go = (row: string): boolean => { const t = put([row, '........'], { A: wear('itm.the-hollow-crown', {}, 'head'), M: { m: 'mon.zombie' } }).free().start('M'); return (t.evs('rule') as unknown as { name: string }[]).some((e) => e.name === 'No AI Step'); };
    expect([go('A....M..'), go('A.......M')]).toEqual([false, false]);
  });
  it("R-285, itm.the-bells-tongue (5198): the start of the Monster Phase does not count for a Knocked Out holder", () => {
    const t = put(['A...M.........N'], { A: wear('itm.the-bells-tongue', {}, 'off'), M: { m: 'mon.zombie' }, N: { m: 'mon.zombie' } });
    t.run((g) => g.fire('monsterPhaseStart', { u: -1 }));
    const shut = (w: string): boolean => flag(t.s, 'untargetable', t.id('A'), { by: t.id(w), tgt: t.id(w), e: { what: 'attack', kind: 'enemy' } } as never);
    expect([shut('M'), shut('N')]).toEqual([false, false]);
  });
  it('R-285, itm.cloak-of-divine-life (4825): the end of the round heals a Knocked Out wearer too (RC532)', () => {
    const t = put(['A.....B'], { A: wear('itm.cloak-of-divine-life', {}, 'cloak'), B: foe() }).round();
    expect([t.u('A').hp, t.u('A').cond.some((c) => c.c === 'knockedOut')]).toEqual([2, false]);
  });
  it('R-285, itm.last-tithe-cord (4841): the cord of a Knocked Out wearer does not trigger for an ally, and that of a standing one does', () => {
    for (const [hp, wounds] of [[0, 1], [10, 0]]) {
    const t = put(['AB.C'], { A: wear('itm.last-tithe-cord', hp ? { hp, cond: {} } : {}, 'waist'), B: hero({ hp: 1 }), C: foe({ plain: [3, 0, 0, 0], ap: 3, rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'both' }] } as never }) }).free();
    t.say('yes'); // RC532 4913: "you may have them remain at 1 HP instead".
    t.start('C').dice([8, 7], ...(hp ? [] : [[20, 12] as [number, number]])).act('attack:0', 'B');
    expect(t.u('B').wounds).toBe(wounds);
    }
  });
  it('R-285: retaliation and what they would have to choose stop all the same (R-115, 5160)', () => {
    const t = put(['A...M...'], { A: wear('itm.bell-shard-charm', {}, 'neck'), M: { m: 'mon.zombie', asleep: true } });
    t.run((g) => g.fire('woke', { u: t.id('M'), e: {} }));
    expect(t.asked.length).toBe(0);
  });
});

describe('8. "Each within X" shares one roll (R-267, 750)', () => {
  /** The programs themselves, run by the Monster: however many they reach, there is one damage roll. */
  const L: [string, string, string, number][] = [
    ['mon.briarling', 'mon.briarling.thorn-burst', '#on.0.do', 7928], ['mon.giant-skeleton', 'mon.giant-skeleton.bone-avalanche', '#on.0.do', 9599],
    ['mon.the-hollow-crown-of-the-ashlands', 'mon.the-hollow-crown-of-the-ashlands.crown-of-dust', '#on.0.do', 10223], ['mon.avatar-of-the-old-growth', 'mon.avatar-of-the-old-growth.strangling-spores', '#on.0.do', 10268],
    ['mon.the-frost-bailiff-magistrate', 'mon.the-frost-bailiff-magistrate.sentence-of-stillness', '#on.0.do', 10336], ['mon.the-antlered-warden-of-the-tithe', 'mon.the-antlered-warden-of-the-tithe.thundering-stamp', '#on.0.do', 10381],
    ['mon.ice-wyrm', 'mon.ice-wyrm.tail-sweep', '#on.0.do', 13706], ['mon.ice-mephit', 'mon.ice-mephit.death-burst', '#on.0.do', 13797], ['mon.flame-mephit', 'mon.flame-mephit.death-burst', '#on.0.do', 14209],
  ];
  for (const [m, ent, path, line] of L)
    it(`R-267, ${ent} (${line}): one roll, and everybody within reach suffers it`, () => {
      let seen = 0;
      for (let seed = 1; seed < 60 && seen < 3; seed++) {
        const t = put(['.BWWC..', '..WW...', '..DE...'].map((r) => r.replace(/[DE]/g, '.')), { W: { m }, B: hero(), C: hero() }, { seed }).free(), u = t.u('W');
        // Beside them, whatever their Size.
        t.set((s) => { const w = s.map.w, q = 2 * w + 4; s.units[u.id].sq = q; s.units[t.id('B')].sq = q - 1; s.units[t.id('C')].sq = q - w; });
        t.run((g) => { g.push('prog', { c: ctx({ self: u.id, tgt: u.id, by: u.id, own: u.id, it: u.id, ent, rec: 1 } as never), ps: [{ p: ent + path, i: 0 }] }); });
        const hit = (t.evs('damage') as unknown as { u: number }[]).filter((e) => e.u === t.id('B') || e.u === t.id('C')).length;
        if (hit < 2) continue;
        seen++;
        expect(t.evs('damage.roll')).toHaveLength(1);
      }
      expect(seen).toBeGreaterThan(0);
    });
});

describe('9. A Casting Check is a Check of its ability (R-278, 2530, 2578)', () => {
  it('R-278, tal.fighter.iron-discipline (2772): the failed SPI Check of a Divine scroll may be rerolled for 1 AP, and the INT Check of an Arcane one may not', () => {
    const go = (e: string, ...d: Roll[]): [number, number, number] => {
      const t = put(['A...B...'], { A: hero({ ap: 3, nrg: 9, rec: { cls: 'cls.fighter', lvl: 5, talents: ['tal.fighter.iron-discipline'], items: [{ e, q: 1 }] } as never }), B: foe() }).start('A').say('Iron Discipline').dice(...d), was = t.u('A').ap;
      
      const s = e.includes('arcane') ? ['B', 'B', 'B'] : ['B'];
      t.free().act('item:0', ...s);
      return [was - t.u('A').ap, t.asked.filter((q) => JSON.stringify(q).includes('Iron Discipline')).length, (t.evs('check') as unknown as { kind?: string }[]).length];
    };
    // No Access to Divine Prayers: 1 AP for the reroll besides the 1 of the scroll.
    expect(go('scr.divine.t1.scroll-of-guiding-bolt', [20, 2], [20, 19])[1]).toBe(1);
    expect(go('scr.arcane.t1.scroll-of-arcane-salvo', [20, 2])[1]).toBe(0);
  });
});

describe('10. Guardian Stance (R-324, 1359)', () => {
  for (const [m, ally, line] of [['mon.undead-sentinel', 'mon.skeleton-warrior', 8353], ['mon.white-court-sentinel', 'mon.white-court-guard', 9204]] as const)
    it(`R-324, ${m}.guardian-stance (${line}): a Push in their own activation ends it, and one in the activation of somebody else does not`, () => {
      const stance = (mine: boolean): number => {
        const t = put(['..S.G...', '........', 'A.......'], { S: { m }, G: { m: ally }, A: foe({ side: 0 }) }), n = (): number => mods(t.s, 'av', t.id('G')).filter((x) => x.en.r.ent === `${m}.guardian-stance` || JSON.stringify(x.en.r.key ?? '').includes('guardian-stance')).length;
        t.set((s) => { s.units[t.id('S')].acting = mine; });
        t.run((g) => { g.push('forced', { u: t.id('S'), k: 'push', d: 1, from: t.id('A'), by: t.id('A'), sid: -1 }); });
        t.set((s) => { s.units[t.id('S')].acting = false; });
        expect(at(t, 'S')).not.toEqual([2, 0]);
        return n();
      };
      expect([stance(false), stance(true)]).toEqual([1, 0]);
    });
});

// RC531 audit, job 13: the Mire 1 and 2, Greenmark Secondary Objectives, five Journey results, the Tomb Guardian, the Manticore, three Fighter and Berserker Talents, the Vaultfang, armour qualities, and Vital Surge.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from '../scenario/kit.ts';
import { C, table, type Db, type Table } from '../kit.ts';
import { ready } from '../kit.ts';
import { speed } from '../../src/engine/unit.ts';
import { G2, unseen, view } from '../../src/engine/space.ts';
import { TAG } from '../../src/engine/types.ts';
import { groupSpots } from '../../src/scenarios/placing.ts';
import { check } from '../../src/setup/create.ts';
import { printed } from '../../src/setup/heroes.ts';
import type { ItemInst } from '../../src/engine/types.ts';

const FULL = 'fx.j13.full';
let db: Db;
beforeAll(async () => {
  await load('scn-mire-1', 'scn-greenmark-1', 'sec-greenmark', 'monsters-5', 'class-1', 'class-6', 'armour', 'sorcery-2', 'weapons');
  db = await ready('scn-mire-1', 'scn-greenmark-1', 'sec-greenmark', 'monsters-5', 'class-1', 'class-6', 'armour', 'sorcery-2', 'weapons');
  C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 20 }] });
});

const M1 = 'scn.mire-1';
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;

describe('scn-mire-1', () => {
  it('mon.salttides-shade (14379, D-913): SPD 6" (Fly 6") is 6" on foot and 6" of flight', () => {
    const t = table({ rows: ['S.....'], who: { S: { m: 'mon.salttides-shade' } } });
    // Speeds are in half inches.
    expect([speed(t.s, t.u('S'), 'walk'), speed(t.s, t.u('S'), 'fly')]).toEqual([12, 12]);
  });
  it('scn.mire-1 (14395): the Shade of the Monster Deployment field is placed Awake beside the Reliquary at the first attempt, and is no Boss', () => {
    const t = scene(M1, { size: 2 }).clear(true);
    t.put('A1', 'reliquary').start('A1').dice([20, 1], [6, 1]).act(t.way('reliquary'));
    const sh = t.s.units.find((u) => u.key === 'mon.salttides-shade')!;
    expect([t.s.groups[sh.group - 1].awake, t.gap(sh.sq, 'reliquary') <= 1.5, !!sh.mon?.boss]).toEqual([true, true, false]);
  });
  it('mon.giant-leech-swarm (14399): the swarm is a Beast, and still living', () => {
    const t = table({ rows: ['L.A'], who: { L: { m: 'mon.giant-leech-swarm' }, A: { plain: [0, 0, 0, 0] } } });
    expect(t.u('L').tags).toEqual(expect.arrayContaining(['beast', 'living']));
  });
  it('scn.mire-1 (14404): Group 2 stands Resting in Shallow Water outside the mound, and wakes when a Hero enters that area', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = scene(M1, { size: 2, seed }), g = G2(t.s), grp = t.s.groups.find((x) => x.x?.patrol)!;
      expect(grp.awake).toBe(false);
      const pool = t.s.scen.pool as number[], us = grp.units.map((i) => t.s.units[i]).filter((u) => u.at === 'in');
      expect(us.length, `${seed}`).toBeGreaterThan(0);
      for (const q of pool) expect(!!(g.tags[q] & TAG.indoors)).toBe(false);
      // Each Monster stands in that water where it has room there; a Large one in a small pool keeps the distance to the mark only (9.3).
      for (const u of us) if (groupSpots(t.s, { on: 'shallow', test: (_, q) => pool.includes(q) }, pool[0], u.sz)?.size) expect([u.name, !!(g.tags[u.sq] & TAG.shallow), pool.includes(u.sq)], `${seed}`).toEqual([u.name, true, true]);
      t.put('A1', pool[pool.length - 1]).run((gg) => gg.fire('moveStep', { u: t.id('A1') }));
      expect(t.s.groups[grp.n - 1].awake, `${seed}`).toBe(true);
    }
  });
  it('scn.mire-1.murky-water (14410): a Giant Leech Swarm in the Barrow\'s water is seen from outside the mound from 1" away, and not from 2"', () => {
    // "A Giant Leech Swarm in the Barrow's water can be seen only from within 1"." (RC532 14409)
    for (let seed = 1; seed <= 4; seed++) {
      const t = scene(M1, { size: 2, seed }).clear(true), g = G2(t.s), w = t.s.map.w;
      const inside = (q: number): boolean => !!(g.tags[q] & TAG.shallow) && !!(g.tags[q] & TAG.indoors);
      const near = (q: number): number[] => [q - 1, q + 1, q - w, q + w].filter((x) => x >= 0 && x < w * t.s.map.h);
      // A square outside the mound, on open ground, beside the water of the Barrow.
      const out = Array.from({ length: w * t.s.map.h }, (_, q) => q).find((q) => !(g.tags[q] & TAG.indoors) && g.type[q] === 0 && near(q).some(inside))!;
      expect(out, `${seed}`).toBeDefined();
      t.put('A1', out);
      const by = Array.from({ length: w * t.s.map.h }, (_, q) => q).filter(inside);
      const leech = t.s.units.find((u) => u.key === 'mon.giant-leech-swarm')!.id;
      const seen = (q: number): boolean => { t.set((s) => { const u = s.units[leech]; u.at = 'in'; u.sq = q; u.z = g.elev[q]; }); return view(t.s, t.u('A1'), t.s.units[leech]).ok && unseen(t.s, t.u('A1'), t.s.units[leech]) === null; };
      expect(by.filter((q) => t.gap(out, q) === 1).some(seen), `${seed}`).toBe(true);
      expect(by.filter((q) => t.gap(out, q) >= 2).some(seen), `${seed}`).toBe(false);
    }
  });
});

describe('sec-greenmark', () => {
  const S = 'scn.greenmark-1', ID = (k: string): string => `sec.greenmark.${k}`;
  const POSTS = ID('goblin-ambush-signposts'), RITUAL = ID('ritual-of-the-antlered-lord'), GUARD = ID('sleeping-forest-guardian');
  const go = (sec: string, o: SceneOpts = {}): Scene => scene(S, { size: 2, sec, ...o }).clear(true);
  const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
  const beastmen = (t: Scene) => t.s.units.filter((u) => u.key === 'mon.beastman' && u.at === 'in');

  it('sec.greenmark.goblin-ambush-signposts (11320): a failed Check to read an active Signpost triggers it at once, and it cannot be read again', () => {
    const t = go(POSTS);
    t.put('A1', 'signpost1').start('A1').dice([20, 2], [3, 2]).act(t.way('signpost1', 'read'));
    const o = t.obj('signpost1');
    expect([beastmen(t).length, o.x?.sprung, paid(t, POSTS)]).toEqual([2, 1, 0]);
    for (const b of beastmen(t)) expect(t.gap(b.sq, o.sq)).toBeLessThanOrEqual(3);
    expect(t.no(t.way('signpost1', 'read'))).not.toBeNull();
  });
  it('sec.greenmark.ritual-of-the-antlered-lord (11411): short of 3 net successes when the adventure ends before Round 6, the Disruptors are paid all the same', () => {
    const t = go(RITUAL, { mode: 'pvpve' }), rit = (t.s.scen.secOf as Record<string, 0 | 1>)[RITUAL] ?? 0, other = (1 - rit) as 0 | 1;
    t.set((s) => { s.round = 3; }).run((g) => g.fire('battleEnd', { u: -1 }));
    expect([paid(t, RITUAL, other), paid(t, RITUAL, rit)]).toEqual([4 * (2 + 4 * t.s.apl), 0]);
  });
  it('sec.greenmark.sleeping-forest-guardian (11342): an enemy who newly becomes visible within 12" brings one die, and a 6 wakes it', () => {
    for (const [n, woke] of [[5, false], [6, true]] as const) {
      const t = go(GUARD), g = t.s.units.find((u) => t.s.groups[u.group - 1]?.x?.sec === GUARD)!, w = t.s.map.w, c = (t.s.map.h >> 1) * w + (w >> 1);
      // Open ground around the Guardian, and a wall that hides the Hero until they step out 9" away.
      t.set((s) => {
        s.patches.push({ id: 9997, cells: Array.from({ length: 31 * 9 }, (_, i) => c + (i % 31) - 15 + (((i / 31) | 0) - 4) * w), name: 'Lawn', type: 0, clearTags: 0xffff, elev: 0 } as never);
        s.patches.push({ id: 9998, cells: [c + 8 - w, c + 8, c + 8 + w, c + 8 - 2 * w, c + 8 + 2 * w], name: 'Wall', type: 3, clearTags: 0xffff, elev: 0 } as never);
        s.terrKey = `${s.terrKey}p` as never;
        const u = s.units[g.id]; u.at = 'in'; u.sq = c;
        for (const x of s.units) if (x.side === 0 && x.kind === 'hero') x.sq = x.id;
        s.units[t.id('A1')].sq = c + 9;
      });
      expect(view(t.s, t.u('A1'), t.s.units[g.id]).ok).toBe(false);
      t.start('A1').dice([6, n]).act('move', [(c + 9) % w, ((c + 9) / w | 0) + 3]).end();
      expect([t.s.groups[g.group - 1].awake, t.left]).toEqual([woke, 0]);
    }
  });
  it('sec.greenmark.sleeping-forest-guardian (11342): one move that brings an enemy within 6" and makes them newly visible within 12" rolls two dice, and the second can wake it', () => {
    // "Roll once each time an enemy moves within 6" of the Guardian and once for each enemy that newly becomes visible within 12"."
    for (const [n, woke] of [[5, false], [6, true]] as const) {
      const t = go(GUARD), g = t.s.units.find((u) => t.s.groups[u.group - 1]?.x?.sec === GUARD)!, w = t.s.map.w, c = (t.s.map.h >> 1) * w + (w >> 1);
      t.set((s) => {
        s.patches.push({ id: 9997, cells: Array.from({ length: 31 * 9 }, (_, i) => c + (i % 31) - 15 + (((i / 31) | 0) - 4) * w), name: 'Lawn', type: 0, clearTags: 0xffff, elev: 0 } as never);
        s.patches.push({ id: 9998, cells: [c + 5 - w, c + 5, c + 5 + w], name: 'Wall', type: 3, clearTags: 0xffff, elev: 0 } as never);
        s.terrKey = `${s.terrKey}p` as never;
        const u = s.units[g.id]; u.at = 'in'; u.sq = c;
        for (const x of s.units) if (x.side === 0 && x.kind === 'hero') x.sq = x.id;
        s.units[t.id('A1')].sq = c + 6 + w;
      });
      expect([t.gap(t.u('A1').sq, t.s.units[g.id].sq), view(t.s, t.u('A1'), t.s.units[g.id]).ok]).toEqual([6.5, false]);
      // From 6.5" away behind the wall, a step past its end to 6" away and in sight: two dice, a 5 first.
      t.start('A1').dice([6, 5], [6, n]).move((c + 5) % w, ((c + 5) / w | 0) + 2).end();
      expect([t.gap(t.u('A1').sq, t.s.units[g.id].sq), view(t.s, t.u('A1'), t.s.units[g.id]).ok, t.s.groups[g.group - 1].awake, t.left]).toEqual([6, true, woke, 0]);
    }
  });
});

describe('class-1', () => {
  const B = 'tal.berserker.';
  it('tal.berserker.reckless-charge (2869, D-265): in a Sweep, the 2 are added for the target that the Move led toward, and not for one it did not', () => {
    const t = table({ rows: ['........', '.A...B..', '...C....'], who: {
      A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.great-falchion', q: 1 }], talents: [`${B}reckless-charge`] } },
      B: { plain: [0, 0, 0, 0], side: 1, hp: 80 }, C: { plain: [0, 0, 0, 0], side: 1, hp: 80 },
    } } as never);
    // 3" east: every square nearer to B, and only the first 2" nearer to C.
    t.start('A').move(4, 1).dice([10, 7], [10, 4]).act('attack:0', 'B', { opts: ['sweep'] });
    // The base die with Disadvantage keeps the 4, and STR adds 3.
    expect([t.left, lost(t, 'B'), lost(t, 'C')]).toEqual([0, 4 + 3 + 2, 4 + 3]);
  });
});

describe('monsters-5', () => {
  it('mon.vaultfang.plummet (8755, D-678): removed from play after the Drop, which is not a defeat and yields no CV', () => {
    const t = table({ rows: ['AV.....', '.......'], who: { A: { plain: [0, 0, 0, 0], hp: 40 }, V: { m: 'mon.vaultfang' } } });
    t.set((s) => { s.units[t.id('V')].sq = s.units[t.id('A')].sq; }).dice([6, 4, 'Drop'], [6, 5, 'Drop']).start('V');
    expect([t.u('V').at, t.evs('defeat').length, t.evs('death').length]).toEqual(['gone', 0, 0]);
  });
});

describe('armour', () => {
  const one = (e: string, qual?: string, plus?: number): ItemInst => ({ e, q: 1, ...(qual ? { qual: [qual] } : {}), ...(plus ? { plus } : {}) });
  const faults = (items: ItemInst[]): string[] => check(db, { ...printed(db, db.heroes.all.find((h) => h.profile !== 'learn')!.id), items } as never).map((f) => f.code).filter((c) => /^item\.qual/.test(c));
  it('rule.7-11.armour-and-shield-qualities (3838): Enchanted armour must have an AD die, so the Fur Coat of flat AV cannot take it, and a Mail Shirt can', () => {
    for (let n = 1; n <= 5; n++) {
      expect(faults([one('arm.fur-coat', `qual.a.enchanted-${n}`, n)]), `${n}`).toEqual(['item.quality']);
      expect(faults([one('arm.mail-shirt', `qual.a.enchanted-${n}`, n)]), `${n}`).toEqual([]);
    }
  });
});

describe('sorcery-2', () => {
  it('pow.sorcery.vital-surge (6599): the 2 HP are its Blood Price even on a passed Casting Check, so Channel Vitality answers them', () => {
    const t = table({ rows: ['A...'], who: { A: { plain: [0, 0, 0, 2], ap: 3, nrg: 5, lvl: 5, rules: [FULL], rec: { powers: ['pow.sorcery.vital-surge'], talents: ['tal.sorcerer.channel-vitality'] } } } } as never);
    t.set((s) => { delete s.units[t.id('A')].x?.martial; s.units[t.id('A')].nrg = 5; }).start('A').dice([20, 15]).act('power:pow.sorcery.vital-surge');
    expect([t.u('A').ap, lost(t, 'A'), t.u('A').nrg]).toEqual([3 - 1 + 2, 2, 6]);
  });
});

// Forced movement is movement (1359, R-325): whoever is carried past within the distance has come as near as one who walks the same way.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { table, type Table } from '../kit.ts';
import { grid } from '../../src/engine/geom.ts';

beforeAll(async () => { await load(); });

/** A straight way over open floor that begins and ends farther than `r` inches from every one of `of`, and comes to `near` inches or nearer between. */
function* ways(t: Scene, of: number[], r: number, near: (d: number) => boolean): Generator<{ sqs: number[]; dir: number }> {
  const g = grid(t.s), { w, h } = t.s.map, far = new Map<number, number>(), d = (q: number): number => { let v = far.get(q); if (v === undefined) far.set(q, (v = Math.min(...of.map((c) => t.gap(q, c))))); return v; };
  const free = (q: number): boolean => !g.type[q] && !g.elev[q] && !g.tags[q] && !t.s.units.some((u) => u.at === 'in' && u.id !== t.id('A1') && t.gap(q, u.sq) < 2) && !t.s.objs.some((o) => !o.gone && o.held < 0 && (o.cells ?? [o.sq]).includes(q));
  for (let n = 3; n <= 12; n++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (const [dx, dy, dir] of [[1, 0, 3], [0, 1, 5], [1, 1, 4], [-1, 1, 6]]) {
    const ex = x + dx * (n - 1), ey = y + dy * (n - 1);
    if (ex < 0 || ex >= w || ey >= h) continue;
    const sqs = Array.from({ length: n }, (_, i) => (y + dy * i) * w + x + dx * i);
    if (sqs.every(free) && d(sqs[0]) > r && d(sqs[n - 1]) > r && near(Math.min(...sqs.map(d)))) yield { sqs, dir };
  }
}
const len = (l: { sqs: number[]; dir: number }): number => Math.floor((l.sqs.length - 1) * (l.dir % 2 ? 1 : 1.5));
/** Pushes A1 along the way, and says whether they went all of it. */
function push(t: Scene, l: { sqs: number[]; dir: number }): boolean {
  const id = t.id('A1');
  t.set((s) => { const u = s.units[id]; u.sq = l.sqs[0]; u.hp = u.hpMax = 200; }).free().ops('', [{ op: 'push', to: '$x', d: len(l), dir: l.dir } as never], { x: id });
  return t.s.units[id].sq === l.sqs.at(-1);
}
const bare = { A1: { items: [] }, A2: { items: [] } };
/** What a Push past does: at exactly `near`, and at half an inch more. */
function past(id: string, of: (t: Scene) => number[], came: (t: Scene) => boolean, near: (d: number) => boolean, hold: (t: Scene) => void = () => {}): boolean {
  for (let seed = 1; seed < 40; seed++) {
    const make = (): Scene => { const t = scene(id, { size: 2, seed, lvl: 1, rec: bare }).clear(id !== 'scn.undermarches-4'); hold(t); return t; };
    const probe = make();
    for (const l of ways(probe, of(probe), 6, near)) {
      const t = make();
      if (!push(t, l)) continue;
      return came(t);
    }
  }
  throw new Error('no way');
}

describe('Forced movement past a trigger (1359, R-325)', () => {
  it('c3 scn.mire-3 and scn.mire-4 (14447, 14517): a Push past a marker at 6" brings the Group, and one past at 6.5" does not', () => {
    for (const [id, mark, x] of [['scn.mire-3', 'g1', 'reeds'], ['scn.mire-4', 'th2', 'vines']]) {
      const go = (n: number): boolean => past(id, (t) => [t.cells(mark)[0]], (t) => !!(t.s.scen as unknown as Record<string, unknown>)[x], (d) => d === n);
      expect([id, go(6), go(6.5)]).toEqual([id, true, false]);
    }
  });
  it('c3 mon.great-swamp-serpent.lurker-in-the-deep (14670): a Push past the pool within 6" calls the Serpent, and one past at 6.5" does not', () => {
    const go = (near: (d: number) => boolean): boolean => past('scn.mire-6', (t) => t.cells('sinkhole'), (t) => t.s.units.some((u) => u.key === 'mon.great-swamp-serpent' && u.at === 'in'), near);
    expect([go((d) => d <= 6), go((d) => d === 6.5)]).toEqual([true, false]);
  });
  it('c3 scn.undermarches-4 (13209): a Push past the Group in the passage within 6" wakes it, and one past at 6.5" does not', () => {
    // Nobody but that Group, and no alarm. Blinded, so that sight does not wake them. Both the core rule (7623) and the rule of the scenario say 6".
    const passage = (t: Scene) => t.s.groups.find((x) => x.x?.passage)!;
    const go = (near: (d: number) => boolean): boolean => {
      for (let seed = 1; seed < 40; seed++) {
        const make = (): Scene => { const t = scene('scn.undermarches-4', { size: 2, seed, lvl: 1, rec: bare }); return t.set((s) => { s.scen.alarm = 2; for (const g of s.groups) for (const i of g.units) if (g.x?.passage) s.units[i].cond.push({ c: 'blinded', src: -1, by: -1 } as never); else s.units[i].at = 'gone'; }); };
        const probe = make(), of = passage(probe).units.flatMap((i) => { const u = probe.s.units[i], n = Math.max(1, u.sz); return Array.from({ length: n * n }, (_, k) => u.sq + (k % n) + Math.floor(k / n) * probe.s.map.w); });
        for (const l of ways(probe, of, 6, near)) { const t = make(); if (push(t, l)) return passage(t).awake; }
      }
      throw new Error('no way');
    };
    expect([go((d) => d <= 6), go((d) => d === 6.5)]).toEqual([true, false]);
  });
  it('c3 scn.undermarches-4.alarm-system (13216): a Hero pushed through the sight of a Guard Tower at 12" raises the alarm, as one who walks does', () => {
    let seen = 0;
    for (let seed = 1; seed < 12 && !seen; seed++) {
      const make = (): Scene => scene('scn.undermarches-4', { size: 2, seed, lvl: 1, rec: bare }).clear(true).set((s) => { s.units.forEach((u) => { if (u.kind === 'hero' && u.id !== 0) u.at = 'gone'; }); s.scen.alarm = 0; });
      const probe = make(), towers = probe.s.map.features.filter((f) => f.sem?.includes('tower')).flatMap((f) => f.cells);
      let n = 0;
      for (const l of ways(probe, towers, 12, (d) => d <= 12)) {
        if (++n > 25) break;
        // Set down on each square of the way, one after another, as a walk stands on them.
        const w = make();
        for (const q of l.sqs) w.set((s) => { s.units[w.id('A1')].sq = q; }).run((g) => g.fire('moveStep', { u: w.id('A1'), e: {} }));
        const t = make();
        if (!push(t, l)) continue;
        expect(!!t.s.scen.alarm).toBe(!!w.s.scen.alarm);
        if (w.s.scen.alarm) { seen++; break; }
      }
    }
    expect(seen).toBe(1);
  });
  it('c3 sec.greenmark.alpha-predators-territory (11283): a Push that ends outside the quadrant has not entered it, and a Monster never does', () => {
    const t = scene('scn.greenmark-1', { size: 2, seed: 1, lvl: 1, sec: 'sec.greenmark.alpha-predators-territory', rec: bare }).clear(), f = t.s.scen as unknown as Record<string, number>, { w, h } = t.s.map, g = grid(t.s);
    const quad = (q: number): number => 1 + (2 * (q % w) + 1 > w ? 1 : 0) + (2 * Math.floor(q / w) + 1 > h ? 2 : 0), ok = (q: number): boolean => !g.type[q] && !g.elev[q] && !g.tags[q] && !t.s.units.some((u) => u.at === 'in' && t.gap(q, u.sq) < 3);
    let q = -1;
    for (let y = 1; y < h - 1 && q < 0; y++) for (let x = 0; x + 2 < w && q < 0; x++) if ([0, 1, 2].every((i) => ok(y * w + x + i) && quad(y * w + x + i) !== f.alphaQ)) q = y * w + x;
    t.set((s) => { (s.scen as unknown as Record<string, unknown>).alpha0 = 0; });
    expect(push(t, { sqs: [q, q + 1, q + 2], dir: 3 })).toBe(true);
    expect((t.s.scen as unknown as Record<string, number>).alpha0).toBe(0);
  });
});

describe('A Monster and the nearest enemy (7685 to 7690)', () => {
  // The lower HP is on either side in turn, and no die is asked about whom: `nearest` of those who still stand is settled as any other.
  const both = (go: (b: number, c: number) => string): string[] => [go(50, 40), go(40, 50)];
  const put = (rows: string[], m: string, b: number, c: number): Table => { const h = { plain: [0, 0, 0, 0], luck: 0, ap: 0 }; return table({ rows, who: { W: { m }, B: { ...h, hp: b }, C: { ...h, hp: c } } } as never).free(); };
  const asked = (t: Table): number => t.evs('roll').filter((e) => JSON.stringify(e).includes('nearest(')).length;
  it('c3 mon.broken-saint-revenant.condemning-gaze (12797): of two equally near, the one with the lower HP makes the Check', () => {
    expect(both((b, c) => { const t = put(['B...W...C'], 'mon.broken-saint-revenant', b, c).start('W'), e = t.evs('check')[0] as unknown as { u: number }; return `${e.u === t.id('B') ? 'B' : 'C'}${asked(t)}`; })).toEqual(['C0', 'B0']);
  });
  it('c3 mon.flame-guardian.cinder-burst (13920): of two equally near, the one with the lower HP is burst', () => {
    expect(both((b, c) => {
      // Size Large: two squares wide.
      const t = put(['B...W....C'], 'mon.flame-guardian', b, c).start('W'), e = t.evs('damage')[0] as unknown as { u: number }; return `${e.u === t.id('B') ? 'B' : 'C'}${asked(t)}`; })).toEqual(['C0', 'B0']);
  });
  it('c3 mon.gnoll.rampage (9452): of two equally near, they Shift toward the one with the lower HP', () => {
    expect(both((b, c) => { const t = put(['B.....W.....C'], 'mon.gnoll', b, c), w = t.u('W').sq; t.run((g) => { g.fire('defeats', { u: t.id('W'), tgt: t.id('B'), by: t.id('W') }); }); return `${t.u('W').sq < w ? 'B' : t.u('W').sq > w ? 'C' : '-'}${asked(t)}`; })).toEqual(['C0', 'B0']);
  });
});

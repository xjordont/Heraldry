// RC531 second audit (auditor 3): LOG-01, the Swinging Log runs on the far side from where the crosser came (11592);
// and the corrected wake triggers of four scenarios: "Combat occurs when a combatant attacks, deals damage to, or resolves a harmful Power against an enemy" (11114).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { G2, zoneCells } from '../../src/engine/space.ts';

const S = 'scn.undermarches-3', LOG = 'sec.undermarches.ancient-cave-hazard-swinging-log';
beforeAll(async () => { await load('sec-undermarches', 'scn-ashlands-1', 'scn-ashlands-3', 'scn-greenmark-3'); });

const calm = (t: Scene): Scene => t.set((s) => { s.global = s.global.filter((x) => !x.r.startsWith('fx.scn')); });
const go = (o: SceneOpts = {}): Scene => calm(scene(S, { size: 3, sec: LOG, lvl: 1, rec: { A1: { items: [] }, A2: { items: [] }, A3: { items: [] } }, ...o })).clear(true);
const W = (t: Scene): number => t.s.map.w;
const xy = (t: Scene, q: number): [number, number] => [q % W(t), (q / W(t)) | 0];
const at = (t: Scene, x: number, y: number): number => y * W(t) + x;
const wire = (t: Scene) => t.s.objs.find((o) => o.key === 'wire' && !o.gone);
const set = (t: Scene, who: string, q: number): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.sq = q; u.z = G2(s).elev[q]; });
const open = (t: Scene, q: number): boolean => q >= 0 && q < W(t) * t.s.map.h && G2(t.s).type[q] === 0 && G2(t.s).elev[q] === 0 && !t.s.units.some((u) => u.at === 'in' && u.kind !== 'thing' && u.sq === q) && !t.s.objs.some((o) => !o.gone && o.held < 0 && (o.cells ?? [o.sq]).includes(q));

describe('LOG-01 (11592)', () => {
  it('audit sec.undermarches.ancient-cave-hazard-swinging-log (11592): from either side, the line runs on the far side from where the crosser came: 2" beyond is struck, 2" back is not', () => {
    let seen = 0;
    const dirs = new Set<number>();
    for (let seed = 1; seed < 40 && seen < 4; seed++) for (const dir of [1, -1]) {
      const t = go({ seed }), l = (wire(t)!.cells ?? [wire(t)!.sq]), [x, y] = xy(t, l[0]);
      // The wire runs along a row or a column; the log runs square to it.
      const along = l.length > 1 ? (l[1] - l[0] === 1 ? 'row' : 'col') : null;
      if (!along) continue;
      const [px, py] = along === 'row' ? [0, dir] : [dir, 0];
      const came = at(t, x - px, y - py), back = at(t, x - 2 * px, y - 2 * py), far = at(t, x + 2 * px, y + 2 * py);
      if (![came, back, far].every((q) => open(t, q)) || Math.abs(xy(t, came)[0] - x) > 1 || Math.abs(xy(t, far)[0] - x) > 2) continue;
      seen++; dirs.add(dir);
      set(t, 'A1', came); set(t, 'A2', back); set(t, 'A3', far);
      t.run((g) => { const u = g.s.units[t.id('A1')], was = u.sq; u.sq = l[0]; g.fire('moveStep', { u: u.id, e: { trail: [was, l[0]], kind: 'walk' } }); });
      const who = t.evs('check').map((e) => (e as unknown as { u: number }).u).sort();
      expect([wire(t) ?? null, who], `seed ${seed} dir ${dir}`).toEqual([null, [t.id('A1'), t.id('A3')].sort()]);
    }
    expect([seen >= 2, dirs.size]).toEqual([true, 2]);
  });
});

describe('rule.10 (11114) in scn.ashlands-2, scn.ashlands-6, scn.greenmark-5, and scn.greenmark-6', () => {
  const SNARE = 'pow.arcane.arcane-snare', WEB = 'pow.arcane.web-field';
  const mage = { powers: [SNARE, WEB], int: 5 };
  const juice = (t: Scene, who: string): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.nrg = 9; u.ap = 3; u.acted = false; });
  const spot = (t: Scene, who: string, x: number, y: number): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.sq = y * s.map.w + x; u.at = 'in'; u.z = 0; });
  /** The Courtyard is every square within 7" (diagonals counting 1) of its middle mark: A2 and B1 stand in it, A1 3" outside, with LOS to both. */
  const court = () => {
    const t = scene('scn.ashlands-2', { mode: 'pvpve', rec: { A1: mage } } as never), g = t.s.groups.find((x) => x.x?.court)!, w = t.s.map.w, l = t.s.map.marks.mid ?? t.s.map.zones.mid, q = l[l.length >> 1], x = q % w, y = (q / w) | 0;
    t.put('A2', (y - 7) * w + x); t.put('B1', (y - 6) * w + x); t.put('A1', (y - 10) * w + x);
    const inside = (k: string): boolean => { const u = t.u(k); return Math.max(Math.abs((u.sq % w) - x), Math.abs(((u.sq / w) | 0) - y)) <= 7; };
    return { t: juice(t, 'A1'), awake: () => !!t.s.groups[g.n - 1].awake, x, y, inside };
  };
  /** In each of the four places, A1 and B1 stand side by side inside it. */
  const places: [string, () => { t: Scene; awake: () => boolean }][] = [
    ['scn.ashlands-2 Courtyard (12590)', () => { const c = court(); expect([c.inside('A1'), c.inside('A2'), c.inside('B1')]).toEqual([false, true, true]); return c; }],
    ['scn.ashlands-6 entrance hall (12889)', () => {
      const t = scene('scn.ashlands-6', { lvl: 2, mode: 'pvpve', size: 2, variants: ['role:Sealers,Openers'], rec: { A1: mage } } as never), h = t.s.map.features.find((f) => f.id === 'hall')!.cells;
      t.put('A1', h[0]).put('B1', h[0]);
      return { t: juice(t, 'A1'), awake: () => !!t.s.groups.find((x) => x.x?.hall)!.awake };
    }],
    ['scn.greenmark-5 Camp (12359)', () => {
      const t = scene('scn.greenmark-5', { mode: 'pvpve', size: 2, rec: { A1: mage } } as never), n = t.s.groups.filter((x) => x.x?.rnd)[2].n, c = t.cells('camp')[0], w = t.s.map.w;
      spot(t, 'A1', c % w, Math.floor(c / w) - 3); spot(t, 'B1', c % w + 1, Math.floor(c / w) - 3);
      return { t: juice(t, 'A1'), awake: () => !!t.s.groups[n - 1].awake };
    }],
    ['scn.greenmark-6 Sacred Grove (12441)', () => {
      const t = scene('scn.greenmark-6', { mode: 'pvpve', size: 2, rec: { A1: mage } } as never), n = t.s.groups.filter((x) => x.x?.rnd)[0].n, d = t.cells('mother-tree')[0], w = t.s.map.w;
      spot(t, 'A1', d % w - 3, Math.floor(d / w) + 1); spot(t, 'B1', d % w - 4, Math.floor(d / w) + 1);
      return { t: juice(t, 'A1'), awake: () => !!t.s.groups[n - 1].awake };
    }],
  ];
  it('rule.10 (11114): a harmful Power that resolves against an enemy there is combat, even with no damage; one that fails its Casting Check is not', () => {
    for (const [name, make] of places) {
      const no = make();
      expect(no.awake(), name).toBe(false);
      no.t.start('A1').dice([20, 2], [20, 2]).act(`power:${SNARE}`, 'B1');
      const yes = make();
      yes.t.start('A1').dice([20, 15], [20, 15]).act(`power:${SNARE}`, 'B1');
      expect([no.awake(), yes.t.u('B1').cond.some((c) => c.c === 'immobilized'), yes.awake()], name).toEqual([false, true, true]);
    }
  });
  it('rule.10 (11114): in the Courtyard, a harmful area cast from outside that catches an enemy inside is combat; one cast inside that catches only an ally is not', () => {
    const a = court();
    a.t.start('A1').dice([20, 15], [20, 15]).act(`power:${WEB}`, { at: [a.x - 1, a.y - 7] } as never);
    const b = court();
    // A1 and A2 step inside, and A1 lays the Web over A2 alone, 3" from B1.
    const w = b.t.s.map.w;
    b.t.put('A1', (b.y + 3) * w + b.x - 4).put('A2', (b.y - 1) * w + b.x - 3);
    expect([b.inside('A1'), b.inside('A2')]).toEqual([true, true]);
    b.t.start('A1').dice([20, 15], [20, 15]).act(`power:${WEB}`, { at: [b.x - 4, b.y - 2] } as never);
    const caught = (z: typeof a, k: string): boolean => zoneCells(z.t.s, z.t.s.zones[0]).includes(z.t.u(k).sq);
    expect([caught(a, 'B1'), caught(b, 'A2'), caught(b, 'B1'), b.t.s.zones.length]).toEqual([true, true, false, 1]);
    expect([a.awake(), b.awake()]).toEqual([true, false]);
  });
});

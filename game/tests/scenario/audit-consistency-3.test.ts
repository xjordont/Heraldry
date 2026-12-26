// The audit of consistency-3 in the scenarios: forced movement past a trigger counts as a walk along the same squares does (1359, R-325).
// "As a walk does" is asked of the game itself: a Hero is set down on a square, and has made a step.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { grid } from '../../src/engine/geom.ts';
import { surface } from '../../src/engine/space.ts';

beforeAll(async () => { await load(); });
const bare = { A1: { items: [] }, A2: { items: [] } };
const F = (t: Scene): Record<string, unknown> => t.s.scen as unknown as Record<string, unknown>;

interface Case { who: string; make: (seed: number) => Scene; came: (t: Scene) => boolean; step?: 'moveStep'; seeds?: number; lift?: number; /** Looks at so many ways of a map, and wants the first that a Push does not set off. */ many?: number }
/** Every straight way that begins and ends where a step would set nothing off, and passes where one would. The result: what a Push along the first of them does. */
function past(c: Case): { pushed: boolean; seed: number } | null {
  for (let seed = 1; seed <= (c.seeds ?? 10); seed++) {
    const base = c.make(seed);
    if (c.came(base)) continue;
    const id = base.id(c.who), { w, h } = base.s.map, g = grid(base.s), z = (t: Scene): number => surface(t.s, t.s.units[id]) + (c.lift ?? 0);
    const copy = (): Scene => { const t = Object.assign(Object.create(Object.getPrototypeOf(base)), base) as Scene; t.s = cloneState(base.s); (t as unknown as { ev: unknown[] }).ev = []; return t; };
    const free = (q: number): boolean => !g.type[q] && !g.elev[q] && !base.s.units.some((u) => u.at === 'in' && u.id !== id && base.gap(q, base.cells(u.sq)[0]) < 2) && !base.s.objs.some((o) => !o.gone && o.held < 0 && (o.cells ?? [o.sq]).includes(q));
    const memo = new Map<number, boolean>();
    const at = (t: Scene, q: number): Scene => t.set((s) => { const u = s.units[id]; u.sq = q; if (u.kind !== 'npc') u.hp = u.hpMax = 200; }).set((s) => { s.units[id].z = z(t); });
    const hit = (q: number): boolean => { let v = memo.get(q); if (v === undefined) { const t = at(copy(), q); t.run((e) => e.fire('moveStep', { u: id, e: {} })); memo.set(q, (v = c.came(t))); } return v; };
    let tries = 0, seen = 0;
    for (let n = 3; n <= 9; n++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (const [dx, dy, dir] of [[1, 0, 3], [0, 1, 5], [1, 1, 4], [-1, 1, 6]]) {
      const ex = x + dx * (n - 1), ey = y + dy * (n - 1);
      if (ex < 0 || ex >= w || ey >= h) continue;
      const l = Array.from({ length: n }, (_, i) => (y + dy * i) * w + x + dx * i);
      if (!l.every(free) || hit(l[0]) || hit(l[n - 1]) || !l.some(hit)) continue;
      const t = at(copy(), l[0]);
      if (c.came(t)) continue;
      t.free().ops('', [{ op: 'push', to: '$x', d: Math.floor((n - 1) * (dir % 2 ? 1 : 1.5)), dir } as never], { x: id });
      if (t.s.units[id].sq !== l[n - 1]) { if (++tries > 60) break; continue; }
      if (c.came(t) && ++seen < (c.many ?? 1)) continue;
      return { pushed: c.came(t), seed };
    }
  }
  return null;
}
const scn = (id: string, all: boolean | null, f: (t: Scene) => void = () => {}, x: Record<string, unknown> = {}) => (seed: number): Scene => { const t = scene(id, { size: 2, seed, lvl: 1, rec: bare, ...x }); if (all !== null) t.clear(all); t.set((s) => { s.units[t.id('A2')].at = 'gone'; }); f(t); return t; };

describe('Entries that consistency-3 changed', () => {
  it('audit3 scn.mire-3 (14447): the Group that a Push calls stands at the marker, and Rests; a Monster pushed the same way calls nobody', () => {
    const r = past({ who: 'A1', make: scn('scn.mire-3', null), came: (t) => {
      if (!F(t).reeds) return false;
      const l = t.s.units.filter((u) => u.group && t.s.groups[u.group - 1].x?.reeds && u.at === 'in');
      expect(l.length).toBeGreaterThan(0);
      expect(l.some((u) => t.gap(u.sq, t.s.map.marks.g1[0]) <= 1.5)).toBe(true);
      expect(l.every((u) => !t.s.groups[u.group - 1].awake || t.gap('A1', u.sq) <= 12)).toBe(true);
      return true;
    } });
    expect(r?.pushed).toBe(true);
    const t = scn('scn.mire-3', true)(1), m = t.id('titan'), q = t.s.map.marks.g1[0];
    t.set((s) => { for (const u of s.units) if (u.kind === 'hero') u.at = 'gone'; });
    t.run((g) => g.fire('forcedEnd', { u: m, e: { n: 2, how: 'push', kind: 'push', trail: [t.u('titan').sq, q, t.u('titan').sq] } }));
    expect(!!F(t).reeds).toBe(false);
  });
  it('audit3 scn.mire-4 (14517): the Sprouts that a Push calls stand at the vine marker, Awake (11037), 1 or 2 of them', () => {
    const r = past({ who: 'A1', make: scn('scn.mire-4', false), came: (t) => {
      if (!F(t).vines) return false;
      const l = t.s.units.filter((u) => u.key === 'mon.thornling-sprout-mire-4' && u.at === 'in' && t.gap(u.sq, t.s.map.marks.th2[0]) <= 3);
      expect([1, 2]).toContain(l.length);
      expect(l.every((u) => t.s.groups[u.group - 1].awake)).toBe(true);
      return true;
    } });
    expect(r?.pushed).toBe(true);
  });
  it('audit3 mon.great-swamp-serpent.lurker-in-the-deep (14670): the Serpent that a Push calls lies in Deep Water, Awake, and comes once', () => {
    const r = past({ who: 'A1', make: scn('scn.mire-6', false), came: (t) => {
      const l = t.s.units.filter((u) => u.key === 'mon.great-swamp-serpent' && u.at === 'in');
      if (!l.length) return false;
      expect(l).toHaveLength(1);
      expect(t.s.groups[l[0].group - 1].awake).toBe(true);
      return true;
    } });
    expect(r?.pushed).toBe(true);
  });
  it('audit3 sec.greenmark.alpha-predators-territory (11283): a Push from outside, across a corner of the quadrant, to outside has entered it', () => {
    const r = past({ who: 'A1', make: scn('scn.greenmark-1', true, (t) => t.set((s) => { (s.scen as unknown as Record<string, unknown>).alpha0 = 0; }), { sec: 'sec.greenmark.alpha-predators-territory' }), came: (t) => !!F(t).alpha0 });
    expect(r?.pushed).toBe(true);
  });
  const raid = (t: Scene): void => { t.set((s) => { for (const u of s.units) if (u.kind === 'monster') u.at = 'gone'; s.scen.alarm = 0; }); };
  it('audit3 scn.undermarches-4.alarm-system (13216): a Push through the sight of a tower raises it, and so does one of a Hero in the air', () => {
    const go = (lift: number) => past({ who: 'A1', lift, many: 60, seeds: 2, make: scn('scn.undermarches-4', true, raid), came: (t) => !!t.s.scen.alarm })?.pushed;
    expect([go(0), go(6)]).toEqual([true, true]);
  });
  it('audit3 scn.undermarches-4.alarm-system (13216): the alarm of a Push wakes nobody before the next Monster Phase begins, and then all', () => {
    const t = scene('scn.undermarches-4', { size: 2, seed: 1, lvl: 1, rec: bare });
    t.set((s) => { for (const u of s.units) if (u.kind === 'hero') u.at = 'gone'; s.scen.alarm = 1; });
    const rest = (): number => t.s.groups.filter((x) => !x.awake).length;
    expect(rest()).toBeGreaterThan(0);
    t.fire('monsterPhaseStart');
    expect(rest()).toBe(0);
  });
});

describe('One forced movement, one trigger', () => {
  it('audit3 rule.9-4 (7623, 11241): a Shift over several squares within 6" of the Sleeping Forest Guardian is one movement, and has one d6, and a Push has none (R-207)', () => {
    const t = scene('scn.greenmark-1', { size: 2, seed: 1, lvl: 1, sec: 'sec.greenmark.sleeping-forest-guardian', rec: bare }).clear(true), w = t.s.map.w;
    const n = t.s.groups.findIndex((g) => g.x?.sec === 'sec.greenmark.sleeping-forest-guardian'), m = t.s.groups[n].units[0], id = t.id('A1');
    t.set((s) => { s.map = { ...s.map, type: new Uint8Array(s.map.type.length), tags: new Uint16Array(s.map.tags.length), elev: new Int8Array(s.map.elev.length) }; s.patches = []; s.terrKey = 'flat9'; for (const u of s.units) if (u.id !== id && u.id !== m) u.at = 'gone';
      Object.assign(s.units[m], { sq: 10 * w + 18, z: 0, at: 'in' }); s.units[m].cond.push({ c: 'blinded', src: -1, by: -1 } as never); Object.assign(s.units[id], { sq: 16 * w + 13, z: 0, hp: 200, hpMax: 200 }); });
    const asked = (): number => (t.evs('roll') as unknown as { d: number; why: string }[]).filter((e) => e.d === 6 && /wakes them/.test(e.why)).length, was = asked();
    // R-207 (owner): the d6 is for an own Move or Shift alone.
    t.ops('', [{ op: 'push', to: '$x', d: 9, dir: 3 } as never], { x: id });
    expect([t.u('A1').sq, asked() - was]).toEqual([16 * w + 22, 0]);
    t.set((s) => { s.units[id].sq = 16 * w + 13; }).dice([6, 2]).glide(id, 9, 3);
    expect([t.u('A1').sq, asked() - was, t.s.groups[n].awake]).toEqual([16 * w + 22, 1, false]);
  });
});

// Not changed by consistency-3. Where a walk sets the rule off, a Push along the same squares has to.
describe('Others of the wording', () => {
  // A Push into Deep Water ends there, so that the last square is always one of the water: nothing is passed over.
  it('audit3 scn.mire-1 (14300): a Push across the edge of the water of Group 2 ends in it, and wakes them; one beside it does not', () => {
    const go = (x: number): [boolean, boolean] => {
      const t = scene('scn.mire-1', { size: 2, seed: 1, lvl: 1, rec: bare }), w = t.s.map.w, id = t.id('A1'), n = t.s.groups.findIndex((g) => g.x?.patrol);
      // Group 2 itself is out of reach, in the far corner, so that only its water counts.
      t.set((s) => { for (const u of s.units) if (u.id !== id && !s.groups[n].units.includes(u.id)) u.at = 'gone'; s.groups[n].units.forEach((i, k) => { s.units[i].sq = k; s.units[i].z = 0; }); Object.assign(s.units[id], { sq: 14 * w + x, hp: 200, hpMax: 200 }); }).set((s) => { s.units[id].z = surface(s, s.units[id]); });
      t.free().ops('', [{ op: 'push', to: '$x', d: 2, dir: 5 } as never], { x: id });
      return [(t.s.scen.pool as number[]).includes(t.u('A1').sq), t.s.groups[n].awake];
    };
    expect([go(27), go(29)]).toEqual([[true, true], [false, false]]);
  });
  it('audit3 scn.pale-city-3 (13579): a Hero whom a Push carries through the Grand Crypt has entered it', () => {
    const r = past({ who: 'A1', seeds: 25, make: scn('scn.pale-city-3', true), came: (t) => t.s.units.some((u) => u.name.includes('Magistrate') && u.at === 'in') });
    expect(r).not.toBeNull();
    expect(r!.pushed).toBe(true);
  });
  it('audit3 scn.undermarches-2 (13038): a Hero whom a Push carries through LOS of a wall marker brings the Stalker', () => {
    let k = 0;
    // Whoever is still behind a marker once the Heroes stand.
    const n = (t: Scene): number => t.s.units.filter((u) => u.x?.lurk && u.at === 'reserve').length;
    const r = past({ who: 'A1', seeds: 25, make: scn('scn.undermarches-2', false, (t) => { k = n(t); }), came: (t) => n(t) < k });
    expect(r).not.toBeNull();
    expect(r!.pushed).toBe(true);
  });
  it('audit3 scn.greenmark-5.emissary-guarded-state (12367): a Reeve pushed past within 3" ends the escort, as one who walks past does', () => {
    const go = (how: 'walk' | 'push'): boolean => {
      const t = scene('scn.greenmark-5', { size: 2, lvl: 1, rec: bare }), clues = t.j.objs('clue');
      for (let i = 0; i <= Math.floor(clues.length / 2); i++) { t.set((s) => { const u = s.units[t.id('A1')]; u.ap = u.apMax; u.acted = false; }).put('A1', clues[i].key).start('A1'); t.dice([20, 20]).act(t.way(clues[i].key)).end().free(); }
      const e = t.s.units.find((u) => u.x?.key === 'emissary')!, r = t.s.units.find((u) => /reeve/.test(u.key ?? ''))!, w = t.s.map.w, y = 15;
      // Open ground, the Emissary at 18, 18, with A1 as their escort, and the Reeve's way 3" to the north of them.
      t.clear(true).set((s) => {
        s.map = { ...s.map, type: new Uint8Array(s.map.type.length), tags: new Uint16Array(s.map.tags.length), elev: new Int8Array(s.map.elev.length) }; s.patches = []; s.terrKey = `flat${how}`;
        const at = (id: number, x: number, v: number): void => { Object.assign(s.units[id], { sq: v * w + x, z: 0, at: 'in' }); };
        at(e.id, 18, 18); at(t.id('A1'), 18, 19); at(t.id('A2'), 4, 34); at(r.id, 15, y);
        s.units[e.id].x = { ...s.units[e.id].x, freed: 1, with: t.id('A1') }; s.units[r.id].hp = s.units[r.id].hpMax = 200;
      });
      expect([t.gap(r.sq, 18 * w + 18) > 3, t.s.units[e.id].x!.with]).toEqual([true, t.id('A1')]);
      if (how === 'push') t.ops('', [{ op: 'push', to: '$x', d: 6, dir: 3 } as never], { x: r.id });
      else for (let x = 16; x <= 21; x++) t.set((s) => { s.units[r.id].sq = y * w + x; }).run((g) => g.fire('moveStep', { u: r.id, e: {} }));
      expect(t.s.units[r.id].sq).toBe(y * w + 21);
      return t.s.units[e.id].x!.with === undefined && !t.s.units[e.id].x!.freed;
    };
    expect([go('walk'), go('push')]).toEqual([true, true]);
  });
});

describe('Ties and Casting Checks elsewhere', () => {
  const STATUE = 'sec.pale-city.awakening-frozen-statue';
  it('audit3 sec.pale-city.awakening-frozen-statue (11575, 7685 to 7690): of two Heroes equally near, the Guardians go for the one with the lower HP', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 40 && seen.size < 2; seed++) {
      const t = scene('scn.pale-city-1', { size: 2, seed, lvl: 1, sec: STATUE, rec: bare }).clear(), g = grid(t.s);
      const l = t.s.units.filter((u) => u.at === 'in' && u.group && t.s.groups[u.group - 1].x?.sec === STATUE), u = l[0], touch = t.s.objs.find((o) => o.key === 'statue')!;
      const free = (q: number): boolean => !g.type[q] && !t.s.units.some((z) => z.at === 'in' && z.kind === 'monster' && z.sq === q) && !t.s.objs.some((o) => !o.gone && (o.cells ?? [o.sq]).includes(q));
      // A1 beside the statue, and A2 as far from the first Guardian as A1 is.
      const spots = Array.from({ length: g.type.length }, (_, q) => q).filter(free), a = spots.find((q) => t.gap(q, touch.sq) <= 1.5 && spots.some((p) => p !== q && t.gap(p, u.sq) === t.gap(q, u.sq)));
      if (a === undefined) continue;
      const b = spots.find((p) => p !== a && t.gap(p, u.sq) === t.gap(a, u.sq))!;
      t.set((s) => { for (const z of l.slice(1)) s.units[z.id].at = 'gone'; Object.assign(s.units[t.id('A1')], { sq: a, z: g.elev[a], hpMax: 60, hp: 60 }); Object.assign(s.units[t.id('A2')], { sq: b, z: g.elev[b], hpMax: 60, hp: 10 }); });
      t.start('A1').free().act(t.way('statue', 'touch'));
      const to = t.s.units[u.id].rules.find((r) => r.r === 'fx.sec-pale-city.hunt')?.v?.t;
      seen.add(to === t.id('A2') ? 'A2' : to === t.id('A1') ? 'A1' : '-');
    }
    expect([...seen]).toEqual(['A2']);
  });
  it('audit3 sec.ashlands.the-bell-beneath (11384, R-278): a Casting Check of SPI is the next SPI Check, and has the Luck Point', () => {
    const t = scene('scn.ashlands-1', { size: 2, sec: 'sec.ashlands.the-bell-beneath', rec: { A1: { cls: 'cls.cleric', lvl: 3, powers: ['pow.divine.sign-of-warding'], items: [] } as never } }).clear(true);
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-ashlands.bell-luck' }]);
    t.set((s) => { const u = s.units[t.id('A1')]; u.x = { ...u.x, bellLuck: 1 }; u.luck = 0; u.nrg = 20; u.hp = 1; }).free();
    t.start('A1').act('power:pow.divine.sign-of-warding', 'A1');
    expect(t.ev.filter((e) => e.t === 'check').map((e) => [(e as unknown as { kind: string }).kind, (e as unknown as { ab: string }).ab])).toEqual([['cast', 'SPI']]);
    expect(t.u('A1').x!.bellSpent).toBe(1);
  });
  it('audit3 mon.guardian-shade.shadow-meld (13275, 1359): a Push that ends in LOS of a Hero in the light ends their Hidden, as a step there does', () => {
    const go = (how: 'forcedEnd' | 'moveStep'): boolean => {
      const t = scene('scn.undermarches-5', { size: 2, rec: bare }).clear().put('A1', 'A').put('A2', 'A');
      t.start('shade').end();
      expect(t.u('shade').cond.map((c) => c.c)).toContain('hidden');
      t.ops('', [{ op: 'zone', at: 'map', light: true, until: 'adventure' } as never]).put('A1', 'shade');
      t.run((g) => g.fire(how, { u: t.id('shade'), e: how === 'forcedEnd' ? { n: 1, how: 'push', kind: 'push', trail: [t.u('shade').sq, t.u('shade').sq] } : {} }));
      return t.u('shade').cond.some((c) => c.c === 'hidden');
    };
    expect([go('moveStep'), go('forcedEnd')]).toEqual([false, false]);
  });
});

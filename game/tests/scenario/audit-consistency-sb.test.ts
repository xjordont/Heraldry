// The audit of the rows of the Pale City, the Sun-Drowned, and the Mire that came back when the Interact of an object was held to its own place (4.3.1, line 1222:
// "Interact with an adjacent and visible battlefield element"). Every act of every such object is tried from beside it, from one empty square away, and from afar.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { actions } from '../../src/engine/legal.ts';
import { C } from '../../src/engine/index.ts';
import { grid } from '../../src/engine/geom.ts';
import { objCells } from '../../src/engine/space.ts';
import type { Obj, Op, Sq } from '../../src/engine/types.ts';

beforeAll(async () => { await load(); });

const P = (k: string): string => `sec.pale-city.${k}`, D = (k: string): string => `sec.sun-drowned.${k}`, M = (k: string): string => `sec.mire.${k}`;
const GLYPH = P('glyph-of-absolute-zero'), AURORA = P('aurora-shard-cascade'), PROPHECY = P('decipher-glacial-prophecy'), CURSE = M('curse-of-the-drowned-spirit'), CHEST = P('ice-bound-treasure-chest-double-locked');
const go = (sec: string, o: SceneOpts = {}): Scene => {
  const t = scene(`scn.${sec.split('.')[1]}-3`, { size: 2, sec, ...o }).clear(true).free();
  return t.set((s) => { for (const u of s.units) if (u.kind === 'hero') u.rules = []; });
};
const to = (t: Scene, round: number): Scene => { while (t.s.round < round) t.round(); return t; };
const smash = (key: string) => (t: Scene): Scene => t.ops('', [{ op: 'damage', to: '$x', roll: '99', type: 'fire', ignoreAv: true } as Op], { x: t.obj(key).body![0] });
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);

/** The objective, the line of its Interact, how many acts its objects have, and what has to happen before they stand there. */
const ROWS: [string, string, number, ((t: Scene) => Scene)?][] = [
  [P('frozen-sages-locked-chest'), '11569', 2, smash('sage-ice')],
  [P('icy-rune-hazard'), '11579, 11580', 2],
  [PROPHECY, '11586', 1],
  [P('ice-bound-supply-cache'), '11594', 1, smash('crate')],
  [P('frozen-skeleton-lair-entrance'), '11607', 1],
  [P('shifting-mirror-maze-illusory-ice-walls'), '11613', 1],
  [P('oracles-frozen-scrying-shard'), '11617', 1],
  [P('haunted-ice-cave'), '11623', 1],
  [P('thin-ice-and-the-sunken-relic'), '11629', 1],
  [CHEST, '11643, 11644', 2, smash('chest-ice')],
  [P('lost-explorers-insulated-tent'), '11649', 1],
  [P('glyph-of-absolute-zero'), '11662, 11663', 2],
  [AURORA, '11670', 1, (t) => to(t, 4)],
  [P('frozen-sages-hidden-study'), '11674, 11675', 3],
  [P('the-aurora-lens'), '11680', 1],
  [D('tomb-dead-awakening'), '11757', 1],
  [D('desert-bloom-oasis-fleeting'), '11769', 1, (t) => to(t, 3)],
  [M('bubbling-tar-pit'), '11824', 1],
  [M('grasping-mangrove-thicket-maze'), '11830', 1],
  [CURSE, '11846', 1],
  [M('sinking-ruins-fragment'), '11856', 1],
  [M('bloated-corpse-discovery'), '11866', 1],
  [M('sudden-marsh-fever-outbreak'), '11872', 2, (t) => to(t, 3)],
  [M('territorial-lizardfolk-warrior'), '11893', 1, (t) => t.fell(t.s.units.find((u) => u.key === 'mon.lizardfolk-warrior')!.name, 'A1')],
  [M('whispering-willows-of-despair'), '11897', 1],
  [M('ancient-crocodiles-hoard'), '11916', 1],
];
const NEAR = /^It must be (adjacent|visible)\.$/;

describe('audit: an Interact is done beside its object', () => {
  for (const [id, line, count, first] of ROWS) it(`${id} (${line}, 1222): its Interact is offered beside the object alone, and never as an act of the whole battlefield`, () => {
    const t = go(id); first?.(t);
    // Whoever is not the subject stands still and out of the count.
    const objs = t.s.objs.filter((o) => !o.gone && o.held < 0 && o.acts?.some((a) => a.startsWith(`${id}#`)));
    expect(new Set(objs.flatMap((o) => o.acts!.filter((a) => a.startsWith(`${id}#`)))).size).toBe(count);
    // No act of the rule is out of reach for good: each that is an Interact hangs on an object, or on a combatant.
    const g = grid(t.s), w = t.s.map.w, ways = (o: Obj): string[] => o.acts!.map((a) => `interact:${o.id}:${a}`);
    const gap = (o: Obj, q: Sq): number => Math.min(...objCells(o).map((c) => Math.max(Math.abs(c % w - q % w), Math.abs(((c / w) | 0) - ((q / w) | 0)))));
    const stand = (ok: (q: Sq) => boolean): Sq | undefined => Array.from({ length: g.type.length }, (_, q) => q).find((q) => g.type[q] === 0 && !g.elev[q] && !t.s.units.some((u) => u.at === 'in' && u.sq === q) && ok(q));
    for (const o of objs) for (const [where, ok] of [['beside', (q: Sq) => gap(o, q) <= 1], ['one empty square away', (q: Sq) => gap(o, q) === 2], ['afar', (q: Sq) => gap(o, q) >= 8]] as const) {
      const q = stand(ok); if (q === undefined) continue;
      const u = t.set((s) => { const x = s.units[s.parties[0]!.heroes[0]]; x.sq = q; x.z = 0; x.at = 'in'; x.ap = x.apMax; x.acted = false; });
      u.start('A1');
      const l = actions(t.s, t.id('A1')).map((b) => b.id);
      for (const b of ways(o)) {
        const why = `${where}: ${b}`;
        if (where === 'beside') { if (l.includes(b)) expect(t.no(b) ?? '', why).not.toMatch(NEAR); }
        else { expect(l, why).not.toContain(b); expect(t.no(b), why).not.toBeNull(); }
        const forged = `ability:${b.split(':').slice(2).join(':')}`;
        expect(l, why).not.toContain(forged); expect(t.no(forged), why).not.toBeNull();
      }
      if (where === 'beside') expect(ways(o).some((b) => l.includes(b) || id === M('bubbling-tar-pit') || o.kind === 'study' || o.kind === 'door'), `${o.key} from ${q}`).toBe(true);
      t.end();
    }
  });
  it('no Interact of these objectives has lost every way to be used: each hangs on an object, or is offered by a combatant', () => {
    const seen = new Set<string>(), all = new Set<string>();
    for (const [id, , , first] of ROWS) { const t = go(id); const add = (): void => { for (const o of t.s.objs) for (const a of o.acts ?? []) seen.add(a); }; add(); first?.(t); add(); for (const [p, a] of C.acts) if (p.startsWith(`${id}#`) && a.spec.interact && !a.spec.for) all.add(p); }
    expect(all.size).toBeGreaterThan(30);
    expect([...all].filter((p) => !seen.has(p))).toEqual([]);
  });
  it(`${CHEST} (11645): the Frost Brand Shard is no object, and is still attached from anywhere for 1 AP`, () => {
    const t = go(CHEST).ops('A1', [{ op: 'grant', to: 'party', until: 'adventure', rule: 'fx.sec-pale-city.frost-shard' }]);
    t.start('A1');
    expect(t.no('ability:fx.sec-pale-city.frost-shard#act.attach')).toBeNull();
  });
});

describe('audit: the rest of the entries', () => {
  const claimed = (who: string, o: SceneOpts = {}): Scene => { const t = to(go(AURORA, o), 4), k = t.s.objs.find((x) => x.kind === 'shard' && !x.gone)!.key; return t.put(who, k).start(who).act(t.way(k, 'claim')).end(); };
  const dies = (t: Scene, who: string): Scene => { for (let i = 0; i < 3; i++) t.ops('', [{ op: 'wound', to: '$x' }], { x: t.id(who) }); return t; };
  it(`${AURORA} (11671, 15169): an unused shard is lost with the Hero who dies, and its Coins with it, and a companion's stays`, () => {
    const t = claimed('B1', { mode: 'pvpve' }), was = t.j.worth(1);
    expect(paid(t, AURORA, 1)).toBe(12);
    dies(t, 'B1');
    expect([t.u('B1').at, paid(t, AURORA, 1), was - t.j.worth(1)]).toEqual(['dead', 0, 12]);
    const p = claimed('A1'); dies(p, 'A2');
    expect([p.u('A2').at, paid(p, AURORA)]).toEqual(['dead', 12]);
  });
  it(`${AURORA} (11671): a Knocked Out Hero has not lost theirs`, () => {
    const t = claimed('A1').ops('', [{ op: 'lose', to: '$x', roll: '999', sure: true }], { x: claimed('A1').id('A1') });
    expect([t.u('A1').at, t.u('A1').hp, paid(t, AURORA)]).toEqual(['in', 0, 12]);
  });
  it(`${GLYPH} (11665, 716): the burst is measured from the glyph, not from where a push has carried who set it off`, () => {
    const t = go(GLYPH), q = t.obj('glyph').sq, w = t.s.map.w, g = grid(t.s);
    const dir = ([[1, 3], [-1, 7], [w, 5], [-w, 1]] as const).find(([d]) => [-3, -2, -1, 0, 1, 2].every((n) => { const c = q + d * n; return c >= 0 && c < g.type.length && !g.type[c] && (Math.abs(d) > 1 || ((c / w) | 0) === ((q / w) | 0)); }))!;
    // A2 stands 3" from the glyph and 5" from where A1 is pushed to.
    t.set((s) => { for (const x of ['A1', 'A2']) { const u = s.units[t.id(x)]; u.items = []; u.weapons = []; u.av = 0; } const b = s.units[t.id('A1')], c = s.units[t.id('A2')]; b.sq = q - dir[0]; b.z = 0; b.at = 'in'; c.sq = q - dir[0] * 3; c.z = 0; c.at = 'in'; });
    t.ops('A1', [{ op: 'slide', to: 'self', d: 3, dir: dir[1] } as never]);
    expect(t.gap('A1', q)).toBe(2);
    expect(t.evs('check').length).toBe(2);
  });
  it(`${PROPHECY} (11586): two successes of two Heroes of one party in different rounds are enough, and one alone pays nothing`, () => {
    const t = go(PROPHECY); t.put('A1', 'etchings').start('A1').dice([20, 20]).act(t.way('etchings')); t.free().end();
    expect(paid(t, PROPHECY)).toBe(0);
    t.round().put('A2', 'etchings').start('A2').dice([20, 20]).act(t.way('etchings'));
    expect(paid(t, PROPHECY)).toBe(6);
  });
});

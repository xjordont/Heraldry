// Demands of sections 4, 13, 14, 15, and 19 of the brief that no other test holds: docs/G8.md lists them.
import { describe, expect, it } from 'vitest';
import { picker } from '../../src/ai/random.ts';
import { choreograph } from '../../src/board/play.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { step } from '../../src/engine/index.ts';
import * as legal from '../../src/engine/legal.ts';
import type { Ask, Decision, Ev, State } from '../../src/engine/types.ts';
import { viewFor } from '../../src/engine/view.ts';
import { begin, layable, newBattle, reopen, replayNo, type Battle, type Saved } from '../../src/game/battle.ts';
import { alter, adventures, makePlan, profileOf, type Plan } from '../../src/game/plan.ts';
import { HAND } from '../../src/game/variants.ts';
import { KINDS } from '../../src/setup/terrain.ts';
import { chance, MERCY, rivalFor, type Rival } from '../../src/game/rival.ts';
import { randomAnswer } from '../../src/ai/random.ts';
import { scripted } from '../../src/rival/scripted.ts';
import { cruel, think } from '../../src/rival/think.ts';
import { decode, encode } from '../../src/save/codec.ts';
import { suggested } from '../../src/scenarios/index.ts';
import { ownRules } from '../../src/ui/card.tsx';
import { artFor } from '../../src/ui/assets.ts';
import { setDb } from '../../src/ui/book.ts';
import { Table } from '../../src/ui/table.ts';
import { finds } from '../../src/ui/versus.tsx';
import { cleanSettings, DEFAULTS } from '../../src/ui/settings.ts';
import { loadAll } from '../../tools/load.ts';
import { count, median } from '../../tools/prompts.ts';
import { ready, table, type Who } from '../kit.ts';

const { db } = await loadAll();
await ready();
const sleep = (): Promise<void> => new Promise((ok) => setTimeout(ok));
async function play(b: Battle, stop: (b: Battle) => boolean = () => false): Promise<void> {
  for (let i = 0; i < 6000 && !b.view.peek().over && !stop(b); i++) {
    const a = b.ask.peek();
    if (!a) { await sleep(); continue; }
    const own = suggested(a);
    expect(b.submit(own ? { n: a.n, pick: own } : randomAnswer(b.view.peek(), a, chance(7, a.n)))).toBeNull();
    while (b.take());
  }
}

describe('pace (section 13)', () => {
  it('a real Monster Phase of 20 Awake Monsters is told within 20 seconds at normal speed, whatever they are', { timeout: 120_000 }, () => {
    const wide = Array.from({ length: 22 }, () => '.'.repeat(30));
    for (const [m, ids] of [['mon.goblin', 1], ['mon.dire-wolf', 2], ['mon.undead-warrior', 3], ['mon.bandit', 4], ['mon.ghoul', 5], ['mon.vrymk', 6], ['mon.troglodyte', 7], ['mon.ratkin-warrior', 8]] as const) {
      const n = 20;
      if (!db.monsters.find(m)) throw new Error(`No ${m}`);
      const rows = wide.map((r) => r.split('')), who: Record<string, Who> = {}, put = (x: number, y: number, c: string, w: Who): void => { rows[y][x] = c; who[c] = w; };
      ['A', 'B', 'C'].forEach((c, i) => put(12 + i * 3, 10, c, { plain: [2, 2, 1, 1], side: 0, hp: 900, luck: 0 }));
      const L = 'DEFGHIJKLMNOPQRSTUVWXYZ';
      for (let i = 0; i < n; i++) put(3 + (i % 10) * 2, i < 10 ? 4 : 16, L[i], { m, group: 1 + Math.floor(i / 5) });
      const t = table({ rows: rows.map((r) => r.join('')), who, seed: ids, mode: 'pve' }), was = cloneState(t.s), from = t.ev.length;
      t.run((g) => { g.push('phase.monster', {}); });
      const evs = t.ev.slice(from) as Ev[], acts = evs.filter((e) => e.t === 'act.start').length, score = choreograph(evs, was, { speed: 'normal', after: t.s });
      expect(acts, m).toBe(n); expect(evs.filter((e) => e.t === 'attack').length, m).toBeGreaterThan(5);
      if (process.env.HS_SAY) console.log(m, Math.round(score.length), evs.filter((e) => e.t === 'attack').length); expect(score.length, m).toBeLessThanOrEqual(20_000);
      expect(choreograph(evs, was, { speed: 'fast', after: t.s }).length).toBeLessThan(score.length * 0.5);
      expect(choreograph(evs, was, { speed: 'instant', after: t.s }).length).toBe(0);
    }
  });
});

describe('prompts (section 13, as the owner changed it on 2026-12-30)', () => {
  it('ask about every Reaction that could do something, and never about Luck (node tools/prompts.ts plays more)', { timeout: 240_000 }, () => {
    const l = [['scn.greenmark-1', 'pve', 1], ['scn.mire-2', 'pve', 27], ['scn.undermarches-1', 'pvpve', 12], ['scn.basic-1', 'pvpve', 5]] as const, all = l.map(([scenario, mode, seed]) => count(db, { scenario, mode, seed }));
    const rounds = all.flatMap((x) => x.rounds); expect(rounds.length).toBeGreaterThan(15);
    expect(all.reduce((n, x) => n + x.react, 0)).toBeGreaterThan(0);
    expect(all.reduce((n, x) => n + x.luck, 0)).toBe(0);
    if (process.env.HS_SAY) console.log(`median ${median(rounds)} prompts a round`);
  });
});

describe('the rivals (sections 13 and 19)', () => {
  it('are not merciful by default, and the setting survives an old or a damaged copy', () => {
    expect(DEFAULTS.mercy).toBe(false); expect(cleanSettings({ mercy: true }).mercy).toBe(true); expect(cleanSettings({ mercy: 'yes' }).mercy).toBe(false); expect(MERCY.on()).toBe(false);
  });
  it('spare whoever is Knocked Out when they are merciful, with a single blow and with a wide one', { timeout: 240_000 }, () => {
    let asked = 0, could = 0;
    for (let seed = 1; seed <= 5; seed++) {
      let s = begin(makePlan(db, { scenario: 'scn.greenmark-1', mode: 'pvpve', seed, size: 3, level: 5, variants: ['auto-setup'] })).state;
      for (let i = 0; i < 700 && s.ask && !s.over; i++) {
        const q: Ask = s.ask;
        if (q.side === 1 && q.point === 'act' && s.round > 1 && i % 3 === 0) {
          // The nearest of ours goes down where they stand.
          const x = cloneState(s), me = x.units[q.u], w = x.map.w, far = (sq: number): number => Math.max(Math.abs((sq % w) - (me.sq % w)), Math.abs(Math.floor(sq / w) - Math.floor(me.sq / w))), t = x.units.filter((u) => u.side === 0 && u.kind === 'hero' && u.at === 'in' && u.hp > 0).sort((a, b) => far(a.sq) - far(b.sq))[0];
          if (t && asked < 24) {
            t.hp = 0; t.cond.push({ c: 'knockedOut', src: -1, id: 900001 } as never);
            const v = viewFor(x, 1), d = think(v, x.ask!, { level: 'recruit', seed, mercy: true }).decision;
            expect(legal.check(x, d)).toBeNull(); expect(d.act && cruel(v, x.ask!, d.act), `seed ${seed}, answer ${i}`).toBeFalsy(); asked++;
            for (const b of legal.actions(x, q.u)) if (!b.no && b.id.startsWith('attack')) { try { if (cruel(v, x.ask!, legal.declare(x, q.u, b.id, [{ u: [t.id] }]))) could++; } catch { /* Out of reach. */ } }
          }
        }
        s = step(s, scripted(s, q, picker(seed * 100 + i))).state;
      }
    }
    expect(asked).toBeGreaterThan(8); expect(could).toBeGreaterThan(0);
  });
  it('tell in the report why they did what they did, round by round, and the reasons are kept with the battle', { timeout: 240_000 }, async () => {
    let last: Saved | null = null;
    const plan = makePlan(db, { scenario: 'scn.basic-1', seed: 12, size: 3, variants: ['auto-setup'] }), b = newBattle(plan, { db, id: 'why', keep: (_, d) => { last = d; } });
    await play(b, (x) => x.view.peek().round >= 2 && !!x.ask.peek());
    const mid = decode<Saved>(encode(last)); expect(mid.whys!.length).toBeGreaterThan(2); expect(b.brief.peek().report).toBeUndefined();
    const c = reopen(mid, { db, id: 'why', keep: (_, d) => { last = d; } }); await play(c);
    const l = c.brief.peek().report!.whys!; expect(l.slice(0, mid.whys!.length)).toEqual(mid.whys); expect(l.length).toBeGreaterThan(mid.whys!.length); expect(replayNo(last!)).toBeNull();
    for (const x of l) { expect(x.say).toMatch(/^[A-Z].*\.$/); expect(x.say).not.toMatch(/undefined|NaN|[\u2013\u2014\u2018\u2019\u201c\u201d\u2026]/); expect(x.r).toBeGreaterThan(0); }
    expect(l.map((x) => x.r)).toEqual(l.map((x) => x.r).sort((x, y) => x - y));
    // A battle that an older version kept has no reasons, and opens all the same.
    const { whys: _, ...old } = mid; expect(reopen(old, { db, id: 'why' }).ask.peek()).toEqual(reopen(mid, { db, id: 'why' }).ask.peek());
    // Nobody else at the table gives reasons.
    const mute: Rival = { decide: async (v, a): Promise<Decision> => scripted(v, a, chance(1, a.n)) }, m = newBattle(plan, { db, id: 'mute', rival: mute }); await play(m, (x) => x.view.peek().round >= 1); expect(m.saved().whys).toEqual([]);
    expect(rivalFor(plan).why).toBeNull();
  });
});

describe('the Hero sheet in battle (section 13)', () => {
  it('has every trait, the background, the class abilities, and the Talents of a dealt Hero', () => {
    setDb(db);
    const p = makePlan(db, { scenario: 'scn.greenmark-1', mode: 'pve', level: 5, seed: 4, variants: ['auto-setup'] }), s: State = begin(p).state;
    for (const h of p.parties[0].heroes) {
      const u = s.units.find((x) => x.key === `hero:${h.id}`)!, l = ownRules(u);
      expect(l).toEqual(expect.arrayContaining([h.bg, ...h.talents])); expect(new Set(l).size).toBe(l.length);
      for (const t of db.ancestries.get(h.anc).traits) expect(l.some((x) => x === t || x === db.ancestryTraits.find(t)?.rule), `${h.name}: ${t}`).toBe(true);
      expect(l.filter((x) => x.startsWith('cls.')).length).toBeGreaterThan(0);
      // A trait with a choice stands there once, and not again for what was chosen.
      for (const x of l) for (const o of db.ancestryTraits.find(x)?.options ?? []) expect(l).not.toContain(o.id);
    }
  });
});

describe('terrain by hand against rivals (11107, step 7 of 10.1)', () => {
  /** The map of the same battle when nobody lays terrain, once the zones are chosen. */
  const plainMap = (p: Plan): State['map'] => { let x = begin({ ...p, variants: [] }).state; while (x.ask && !x.scen.zones) x = step(x, { n: x.ask.n, pick: suggested(x.ask)! }).state; return x.map; };
  const KIND = ['', 'Cover', 'Impassable', 'Blocking'];
  it('the scenario keeps what it names, the parties lay the rest in turn from the loser on, and the limits of the book hold for each piece', { timeout: 300_000 }, () => {
    let laid = 0, solid = 0, maps = 0; const none: string[] = [];
    for (const a of adventures(db).filter((x) => profileOf(x.id) === 'core' && x.modes.includes('pvpve'))) {
      const plan = makePlan(db, { scenario: a.id, mode: 'pvpve', seed: 7, size: 2, variants: [HAND] }), want = layable(plan);
      if (!want.length) { none.push(a.id); continue; }
      maps++;
      let s = begin(plan).state; const from = plainMap(plan), by: number[] = [], w = from.w;
      for (let i = 0; i < 400 && s.ask && s.round < 1 && s.phase === 'setup'; i++) {
        const q: Ask = s.ask;
        if (q.ctx.k !== 'terrain') { if (by.length === want.length) break; s = step(s, { n: q.n, pick: suggested(q) ?? legal.fallback(s, q).pick! }).state; continue; }
        expect(q.title).toBe(`Place ${want[by.length]}.`);
        const shape = q.ctx.shape as [number, number][], K = KINDS[String(q.ctx.kind)], before = s.map, zones = s.scen.zones as string[], open = q.options.filter((o) => !o.no);
        expect(open.length, `${a.id}: ${q.title}`).toBeGreaterThan(0);
        // The rivals think, and ours is any square that is offered.
        const d: Decision = q.side === 1 ? scripted(viewFor(s, 1), q, picker(i)) : { n: q.n, pick: [open[(i * 7919 + 13) % open.length].id] }, at = q.options.find((o) => o.id === d.pick![0])!.sq!, cells = shape.map(([x, y]) => at + y * w + x);
        expect(cells.every((c) => before.type[c] === 0), `${a.id}: ${q.title} over ${KIND[before.type[cells[0]]]}`).toBe(true);
        if (K.type >= 2) { solid++; expect(cells.some((c) => zones.some((z) => before.zones[z].includes(c))), `${a.id}: ${q.title} in a deployment zone`).toBe(false); }
        if (K.type === 3) for (let c = 0; c < before.type.length; c++) if (before.type[c] === 3) expect(Math.min(...cells.map((x) => Math.max(Math.abs((x % w) - (c % w)), Math.abs(Math.floor(x / w) - Math.floor(c / w))))), a.id).toBeGreaterThan(2);
        by.push(q.side); laid++;
        s = step(s, d).state;
        if (by.length < want.length) expect(cells.every((c) => s.map.type[c] === K.type)).toBe(true);
      }
      const lose = 1 - (s.scen.winner as number); expect(by, a.id).toEqual(want.map((_, i) => (i % 2 ? 1 - lose : lose)));
      // All that the map had stands again, with its markers where they were.
      expect(s.map.marks).toEqual(from.marks); expect(s.map.features.map((f) => `${f.id} ${f.cells.length}`).sort()).toEqual(from.features.map((f) => `${f.id} ${f.cells.length}`).sort()); expect(s.map.climate).toBe(from.climate);
      // The battle begins.
      for (let i = 0; i < 300 && s.ask && s.round < 1; i++) s = step(s, { n: s.ask.n, pick: suggested(s.ask) ?? legal.fallback(s, s.ask).pick! } as Decision).state;
      expect(s.round, a.id).toBe(1);
    }
    expect(maps).toBeGreaterThan(20); expect(laid).toBeGreaterThan(80); expect(solid).toBeGreaterThan(30);
    if (process.env.HS_SAY) console.log(maps, laid, solid, none.join(' '));
  });
  it('is offered only against rivals, and the rivals do not lay their pieces by chance', () => {
    const plan = makePlan(db, { scenario: 'scn.greenmark-1', mode: 'pve', seed: 7, size: 2, variants: [HAND] }); let s = begin(plan).state;
    for (let i = 0; i < 60 && s.ask && s.round < 1; i++) { expect(s.ask.ctx.k).not.toBe('terrain'); s = step(s, { n: s.ask.n, pick: suggested(s.ask) ?? legal.fallback(s, s.ask).pick! }).state; }
    let near = 0, all = 0;
    for (let seed = 1; seed <= 6; seed++) {
      let x = begin(makePlan(db, { scenario: 'scn.sun-drowned-1', mode: 'pvpve', seed, size: 2, variants: [HAND] })).state;
      for (let i = 0; i < 80 && x.ask && x.round < 1; i++) {
        const q: Ask = x.ask, d: Decision = q.ctx.k === 'terrain' && q.side === 1 ? scripted(viewFor(x, 1), q, picker(i)) : { n: q.n, pick: suggested(q) ?? legal.fallback(x, q).pick! };
        if (q.ctx.k === 'terrain' && q.side === 1) { const w = x.map.w, z = x.scen.zone as string[], far = (id: string, c: number): number => Math.min(...x.map.zones[id].map((y) => Math.max(Math.abs((y % w) - (c % w)), Math.abs(Math.floor(y / w) - Math.floor(c / w))))), at = q.options.find((o) => o.id === d.pick![0])!.sq!; all++; if (far(z[1], at) < far(z[0], at)) near++; }
        x = step(x, d).state;
      }
    }
    expect(all).toBeGreaterThan(10); expect(near).toBe(all);
  });
});

describe('long lists (section 13)', () => {
  it('finds a thing by any words of its name or its text, in any order', () => {
    expect(finds('heal potion', 'Healing Potion', 'Restore **1d6 HP**.')).toBe(true); expect(finds('1D6 hp', 'Healing Potion', 'Restore **1d6 HP**.')).toBe(true);
    expect(finds('  ', 'Rope')).toBe(true); expect(finds('rope fire', 'Rope', undefined)).toBe(false);
  });
});

describe('the Game Master speaks (section 13)', () => {
  it('about a Boss who arrives, and the weather, once each, in the words of the book', () => {
    setDb(db);
    const b = newBattle(makePlan(db, { scenario: 'scn.greenmark-1', mode: 'pve', seed: 4, size: 3, variants: ['auto-setup'] }), { db, id: 'voice' }), t = new Table(b as never), v = b.view.peek(), g = v.groups.find((x) => v.units[x.units[0]]?.mon)!, id = v.units[g.units[0]].mon!.m, wea = db.weather.all[0];
    const heard = (): string[] => t.lines.peek().filter((l) => l.k === 'voice').map((l) => l.ents[0]), before = heard().length;
    t.hear({ t: 'reinforce', n: g.n, ok: false } as never, v); expect(heard().length).toBe(before);
    for (let i = 0; i < 2; i++) { t.hear({ t: 'reinforce', n: g.n, ok: true } as never, v); t.hear({ t: 'weather', id: wea.id } as never, v); }
    expect(heard().filter((x) => x === id)).toHaveLength(1); expect(heard().filter((x) => x === wea.id)).toHaveLength(1);
    expect(t.lines.peek().find((l) => l.ents[0] === wea.id && l.k === 'voice')!.text).toBe(wea.effect!.replace(/\*\*/g, ''));
    t.destroy();
  });
  it('and every Climate has a picture for its weather and its Journeys', () => {
    for (const x of [...db.weather.all, ...db.journeys.all]) expect(artFor(x.id), x.id).toMatch(/^ART-CLI-/);
  });
});

describe('a rival who is left to chance (section 4)', () => {
  it('has one of the four difficulties, hides it until it is chosen, and stays the same rival', () => {
    const p = makePlan(db, { scenario: 'scn.sun-drowned-1', mode: 'pvpve', seed: 9, size: 2 }), q = alter(db, p, { rival: { masked: true } });
    expect(p.rival!.masked).toBeUndefined(); expect(q.rival!.masked).toBe(true); expect(q.parties).toEqual(p.parties); expect(q.rival!.style).toBe(p.rival!.style);
    expect(alter(db, q, { variants: ['matched'] }).rival).toMatchObject({ masked: true, level: q.rival!.level });
    const back = alter(db, q, { rival: { level: 'captain' } }); expect(back.rival!.masked).toBeUndefined(); expect(back.rival!.level).toBe('captain');
    const all = new Set(Array.from({ length: 60 }, (_, seed) => makePlan(db, { scenario: 'scn.basic-1', seed, size: 2, rival: { masked: true } }).rival!.level)); expect(all.size).toBe(4);
  });
});

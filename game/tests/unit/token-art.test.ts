// The owner, 2026-12-29: every token on the map shows art, no shield is ever blank, and each Hero, Hireling, Monster, and boss can be told apart.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import INDEX from '../../data/art/index.json' with { type: 'json' };
import { PortraitStore } from '../../src/board/pieces.ts';
import type { ArtSource } from '../../src/board/types.ts';
import type { Db } from '../../src/data/load.ts';
import type { State, Unit } from '../../src/engine/types.ts';
import { begin } from '../../src/game/battle.ts';
import { campFaces, startCampaign } from '../../src/game/campaign.ts';
import { everyFace, faceFor, facesOf, KINS, seats, type Someone } from '../../src/game/faces.ts';
import { adventures, alter, makePlan } from '../../src/game/plan.ts';
import * as R from '../../src/game/roster.ts';
import { picker } from '../../src/ai/random.ts';
import { artFor, artMeta, crop } from '../../src/ui/assets.ts';
import { faceOf, looksOf, MIRROR } from '../../src/ui/looks.ts';
import { NEAR, TOKENS } from '../../tools/art/tokens.ts';
import { ready } from '../kit.ts';

const root = join(import.meta.dirname, '../..');
const data = (f: string): string[] => (JSON.parse(readFileSync(join(root, `data/generated/${f}.json`), 'utf8')) as { id: string }[]).map((e) => e.id);
/** What a token looks like: the picture, and the part of it. Two tokens with the same are two of a kind. */
const looks = (entry: string): string => { if (entry.endsWith(MIRROR)) return `${looks(entry.slice(0, -MIRROR.length))} turned`; const c = crop(artFor(entry)!); return [c.art, c.x, c.y, c.s].map((x) => (typeof x === 'number' ? Math.round(x) : x)).join(); };
let db: Db;
beforeAll(async () => { db = await ready(); });

describe('nothing on the map is blank', () => {
  it('at the start of every scenario, in every mode, for every combatant and object', () => {
    for (const a of adventures(db)) for (const mode of a.modes) {
      const s = begin(makePlan(db, { scenario: a.id, mode, seed: 11, size: a.sizes[1], variants: ['auto-setup'] })).state;
      for (const u of s.units) { const id = artFor(faceOf(u, s.units)); expect(id, `${a.id}: ${u.key}`).toBeDefined(); expect(id, `${a.id}: ${u.key} has a picture of its own kind`).not.toBe('TOK-UNKNOWN'); expect(crop(id!).s).toBeGreaterThan(100); }
    }
  });
  it('and every object that the rules can give Hit Points has a picture of its own', () => {
    const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : /\.ts$/.test(f) ? [p] : []; });
    const kinds = new Set([join(root, 'src'), join(root, 'data/effects')].flatMap(files).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/kind: '([a-z-]+)', name: [^{}\n]*?\bhp\b/g)].map((m) => m[1])));
    for (const k of ['wall', 'statue', 'chest-ice', 'sage-ice', 'bridge']) kinds.add(k);
    expect(kinds.size).toBeGreaterThan(15);
    const seen = [...kinds].map((k) => { expect(artFor(`thing.${k}`), k).not.toBe(artFor('thing')); return k === 'sage-ice' ? '' : looks(`thing.${k}`); }).filter(Boolean);
    expect(new Set(seen).size).toBe(seen.length);
  });
  it('whatever a combatant is called, and even one that no page of the book knows', () => {
    const u = (x: Partial<Unit>): Unit => ({ id: 3, key: '', name: 'X', kind: 'monster', ...x }) as Unit;
    expect(faceOf(u({ key: 'mon.not-in-the-book' }))).toBe('npc.unknown');
    expect(faceOf(u({ key: 'thing.not-in-the-book', kind: 'thing' }))).toMatch(/^thing/);
    expect(artFor(faceOf(u({ key: 'npc.somebody', kind: 'npc' })))).toBe(artFor('npc'));
    expect(artFor(faceOf(u({ key: 'hero:own.1', kind: 'hero' })))).toBeDefined();
    expect(artFor(faceOf(u({ key: 'hero:own.1', kind: 'hero', x: { portrait: 'art.from.another.version' } })))).toBeDefined();
    const walls = ['Wall of Ice', 'Unstable Wall'].map((name) => looks(faceOf(u({ key: 'thing.wall', name, kind: 'thing' }))));
    expect(new Set(walls).size).toBe(2);
  });
});

describe('everybody can be told apart', () => {
  it('every Monster, boss, summoned creature, companion, and Hireling, but for the pairs that the index lends on purpose', () => {
    const lent = new Set(INDEX.loans.map((l) => l.entry)), by = new Map<string, string>();
    for (const id of ['monsters', 'scenario-monsters', 'summons', 'companions', 'hirelings'].flatMap(data)) {
      if (lent.has(id)) continue;
      const l = looks(id);
      expect(by.get(l), `${id} looks like another`).toBeUndefined();
      by.set(l, id);
    }
    expect(by.size).toBeGreaterThan(190);
    // A loan is the very same creature in another list. Nobody else borrows a picture.
    for (const l of INDEX.loans) { expect(l.entry).toMatch(/^(mon\.(basic|learn)\.|mon\.(frost-bailiff-magistrate|mire-titan-mire-3)$)/); expect(l.same).toBe(true); }
  });
  it('each face of a Hero is in the art, and no two are the same picture', () => {
    const all = everyFace(); expect(all.length).toBeGreaterThan(100);
    for (const f of all) expect(artMeta(artFor(f) ?? ''), f).toBeDefined();
    expect(new Set(all.map(looks)).size).toBe(all.length);
    for (const f of all.filter((x) => x.startsWith('face.'))) expect(INDEX.pictures.some((p) => p.entries.includes(f)), f).toBe(true);
    expect(INDEX.pictures.flatMap((p) => p.entries).filter((e) => e.startsWith('face.')).sort()).toEqual(all.filter((x) => x.startsWith('face.')).sort());
    expect(KINS.map((x) => `anc.${x}`).sort()).toEqual(data('ancestries').sort());
    for (const k of KINS) expect(facesOf(`anc.${k}`).length, k).toBeGreaterThanOrEqual(14);
  });
  it('a Hero of every ancestry and class has a face of that ancestry, the same each time', () => {
    for (const anc of data('ancestries')) for (const cls of data('classes')) {
      const h: Someone = { id: 'own.mb2k7x1', cls, anc }, f = faceFor(h)!;
      expect(facesOf(anc)).toContain(f); expect(faceFor(h)).toBe(f);
      expect([`face.${anc.slice(4)}.${cls.slice(4)}`, ...(anc === 'anc.human' ? [cls] : [])], 'drawn for this very people and class').toContain(f);
    }
    // Version 1.3.0 dealt other faces, and saves from then still name them.
    expect(faceFor({ id: 'own.1', cls: 'cls.wizard', anc: 'anc.elf', portrait: 'face.elf.tall' })).toBe('face.elf.wizard');
    expect(faceFor({ id: 'own.1', cls: 'cls.wizard', anc: 'anc.elf', portrait: 'anc.orc' })).toBe('anc.orc');
    expect(faceFor({ id: 'hero.basic.ironscar', cls: 'cls.fighter', anc: 'anc.dwarf' })).toBe('hero.basic.ironscar');
    expect(faceFor({ id: 'own.1' })).toBeUndefined();
  });
  it('two parties of four never show one face twice, not even eight Heroes of one ancestry and class', () => {
    const anc = data('ancestries'), cls = data('classes'), pick = picker(7);
    for (let n = 0; n < 600; n++) {
      const l = Array.from({ length: 8 }, (_, i): Someone => ({ id: `${i < 4 ? 'own' : 'rival'}.${(i % 4) + 1}`, name: `N${n}-${i}`, cls: cls[pick(cls.length)], anc: anc[pick(anc.length)] })), s = seats(l);
      expect(new Set(s.values()).size, JSON.stringify(l)).toBe(8);
    }
    for (const a of anc) expect(new Set(seats(Array.from({ length: 8 }, (_, i) => ({ id: `x${i}`, anc: a, cls: 'cls.fighter' }))).values()).size, a).toBe(8);
  });
});

// The owner, 2026-12-30: "Ensure every combatant has a unique, well drawn, well centred, well cropped/framed piece of art to identify them".
describe('no two combatants in a battle look the same', () => {
  const folk = (s: State): Unit[] => s.units.filter((u) => u.kind !== 'thing');
  it('in every scenario, in every mode, and from the first Level to the last', () => {
    for (const a of adventures(db)) for (const mode of a.modes) for (const [size, level] of [[a.sizes[0], 1], ...[1, 3, 5, 7, 9, 10].map((l) => [a.sizes[1], l])]) {
      const s = begin(makePlan(db, { scenario: a.id, mode, seed: 11 * size + level, size, level, variants: ['auto-setup'] })).state, by = new Map<string, string>();
      for (const u of folk(s)) {
        const f = faceOf(u, s.units), l = looks(f);
        expect(by.get(l), `${a.id}, ${mode}, ${size} Heroes, Level ${level}: ${u.name} looks like ${by.get(l)}`).toBeUndefined();
        by.set(l, u.name); expect(f.endsWith(MIRROR), `${u.name} has a drawing of its own`).toBe(false);
      }
    }
  }, 240_000);
  const u = (id: number, name: string, key: string, kind = 'monster', x: Partial<Unit> = {}): Unit => ({ id, key, name, kind, ...x }) as Unit;
  const of = (l: Unit[]): string[] => l.map((x) => faceOf(x, l));
  it('whoever joins a battle has another picture, and everybody else keeps theirs', () => {
    const l = [u(0, 'Porter 2', 'hire.porter', 'hireling'), u(1, 'Porter', 'hire.porter', 'hireling'), u(2, 'Porter', 'hire.porter', 'hireling'), u(3, 'Ghoul 1', 'mon.ghoul'), u(4, 'Ghoul 2', 'mon.ghoul')], was = of(l);
    expect(was).toEqual(['hire.porter.2', 'hire.porter', expect.stringMatching(/^hire\.porter(\.3|#mirror)?$/), 'mon.ghoul', 'mon.ghoul.2']);
    l.push(u(5, 'Ghoul', 'mon.ghoul', 'summon'), u(6, 'Sprite', 'mon.summon.sprite', 'summon'), u(7, 'Sprite', 'mon.summon.sprite', 'summon')); const now = of(l);
    expect(now.slice(0, 5)).toEqual(was); expect(now.slice(5)).toEqual(['mon.ghoul.3', 'mon.summon.sprite', 'mon.summon.sprite.2']);
    expect(faceOf(u(9, 'Ghoul', 'mon.ghoul')), 'alone, it is the first of its kind').toBe('mon.ghoul');
  });
  it('the Goblins of Basic Mode are Goblins, and a pack beyond every count comes again the other way round', () => {
    const n = looksOf('mon.goblin'), l = Array.from({ length: 2 * n }, (_, i) => u(i, `Goblin ${i + 1}`, 'mon.basic.goblin')), f = of(l);
    expect(n).toBeGreaterThanOrEqual(7); expect(f[1]).toBe('mon.goblin.2'); expect(f[n]).toBe(`mon.goblin${MIRROR}`); expect(new Set(f.map(looks)).size).toBe(2 * n);
  });
});

describe('a Hero looks the same wherever they are shown', () => {
  it('every dealt battle has eight faces, and a change of the plan keeps those who stay', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const p = makePlan(db, { scenario: 'scn.greenmark-1', mode: 'pvpve', seed, size: 4, level: 1 + (seed % 3) }), l = p.parties.flatMap((x) => x.heroes);
      expect(new Set(l.map((h) => h.portrait)).size, `seed ${seed}`).toBe(8);
      const s = begin(p).state; for (const u of s.units.filter((x) => x.kind === 'hero')) expect(faceOf(u)).toBe(l.find((h) => u.key === `hero:${h.id}`)!.portrait);
    }
    const p = makePlan(db, { scenario: 'scn.greenmark-1', mode: 'pvpve', seed: 5, size: 3 }), q = alter(db, p, { rivals: null, seed: 6 });
    expect(q.parties[0]).toEqual(p.parties[0]);
    expect(new Set(q.parties.flatMap((x) => x.heroes).map((h) => h.portrait)).size).toBe(6);
  });
  it('in the roster, the party, and the battle', () => {
    let r = R.emptyRoster(); const pick = picker(3), ids: string[] = [];
    for (let i = 0; i < 9; i++) { const id = `own.mb2k7x${i}`; ids.push(id); r = R.putHero(r, R.dealHero(db, pick, id, i)); }
    const was = R.rosterFaces(r), more = R.putHero(r, R.dealHero(db, pick, 'own.mb2k7xz', 99));
    for (const id of ids) expect(R.rosterFaces(more).get(id), 'who was there first keeps their face').toBe(was.get(id));
    for (const m of r.heroes) expect(R.faceIn(r, m)).toBe(was.get(m.id));
    const next = R.dealHero(db, pick, 'own.mb2k7xy', 100); expect(R.faceIn(r, next), 'the workbench shows what the roster will').toBe(R.rosterFaces(R.putHero(r, next)).get(next.id));
    const party: R.OwnParty = { id: 'p', name: 'P', heroes: ids.reduce<string[]>((l, id) => (R.joinNo(db, r, l, id) ? l : [...l, id]), []), leader: null, cart: [], wear: {}, at: 0 }, took = R.takeParty(db, r, party);
    expect(took.heroes.length).toBeGreaterThan(2);
    expect(took.heroes.map((h) => h.portrait)).toEqual(party.heroes.map((id) => was.get(id)));
    const goblins = Array.from({ length: 7 }, (_, i) => { const m = R.dealHero(db, picker(i), `own.gob${i}aaa`, i); return { ...m, draft: { ...m.draft, a: { ...m.draft.a, anc: ['anc.goblin'] } } }; }), full = goblins.reduce(R.putHero, R.emptyRoster());
    expect(new Set(R.partyFaces(full, goblins.slice(3)).values()).size, 'four Goblins out of seven').toBe(4);
  });
  it('on every page of a campaign and in its battles, and the picture that a player chose goes along', () => {
    const s = startCampaign({ mode: 'solo', seed: 11, name: 'Quiet Bell', size: 3 }, { db, id: 'c', name: 'Quiet Bell', breath: async () => {} }), a = s.ask.peek()!;
    const m = { ...R.dealHero(db, picker(1), 'own.mb2k7x1', 0), portrait: 'cls.wizard' };
    for (const x of R.campaignMoves(db, m, a.draft!, a.format ?? {})) expect(s.say({ draft: x })).toBeNull();
    const first = s.c.peek().parties[0].heroes[0].hero; expect(s.faces.peek().get(first.id)).toBe('cls.wizard');
    s.deal();
    const l = s.c.peek().parties[0].heroes.map((x) => x.hero), f = s.faces.peek();
    expect(l).toHaveLength(3); expect(new Set(l.map((h) => f.get(h.id))).size).toBe(3);
    expect([...campFaces(s.c.peek())]).toEqual([...f]);
    for (let i = 0; i < 300 && s.place.peek() !== 'brief'; i++) expect(s.choose()).not.toBeNull();
    const u = s.fight(true).state.units.filter((x) => x.kind === 'hero');
    expect(u).toHaveLength(3); for (const x of u) expect(faceOf(x)).toBe(f.get(x.key.slice(5)));
  });
});

describe('a picture that could not be read', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  it('is asked for again, so that no piece stays blank for the rest of the battle', async () => {
    vi.useFakeTimers();
    const g = new Proxy({}, { get: () => () => undefined, set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => g }) });
    let tries = 0, drawn = 0;
    const art = { entry: (id: string) => (id === 'none' ? undefined : id), crop: () => ({ art: 'x', x: 0, y: 0, s: 400 }), load: async () => { if (++tries < 4) throw new Error('out of memory'); return {} as ImageBitmap; } } as unknown as ArtSource;
    const s = new PortraitStore(art, () => { drawn++; s.get('mon.a', 96); });
    expect(s.get('mon.a', 96)).toBeNull();
    await vi.advanceTimersByTimeAsync(200); expect(tries).toBe(1); s.get('mon.a', 96); expect(tries, 'not in every frame').toBe(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(tries).toBe(4); expect(drawn).toBeGreaterThanOrEqual(4); expect(s.get('mon.a', 96)).not.toBeNull();
    s.clear();
  });
});

describe('the drawings', () => {
  it('each file in art/tokens is used, and each one that is named is there', () => {
    const have = readdirSync(join(root, 'art/tokens')).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).sort();
    expect([...TOKENS.flatMap((t) => t.file ?? []), ...Object.values(NEAR).map((t) => t.file)].sort()).toEqual(have);
    expect(existsSync(join(root, 'art/tokens/giant-leech-swarm.png'))).toBe(true);
    // How each was made, so that it can be drawn again.
    expect((JSON.parse(readFileSync(join(root, 'art/tokens/drawings.json'), 'utf8')) as { file: string }[]).map((d) => d.file).sort()).toEqual(have);
  });
  // The owner: "Some are improperly cropped and uncentred; zoom out and centre as needed to avoid awkward cropping."
  it('stand whole and in the middle of their frame', async () => {
    const rows = [...TOKENS.filter((t) => t.file).map((t) => ({ file: t.file!, c: t.c, round: /^(hire|face|hero)\./.test(t.entries[0]) })), ...Object.values(NEAR).map((t) => ({ ...t, round: false }))];
    expect(rows.length).toBeGreaterThan(290);
    const bad: string[] = [];
    for (const { file, c, round } of rows) {
      const { data: a, info } = await sharp(join(root, 'art/tokens', `${file}.png`)).ensureAlpha().extractChannel('alpha').raw().toBuffer({ resolveWithObject: true }), N = info.width;
      const at = (u: number, v: number): number => { const x = Math.round((c.cx + u * c.r) * N), y = Math.round((c.cy + v * c.r) * N); return x >= 0 && y >= 0 && x < N && y < N && a[y * N + x] > 127 ? 1 : 0; };
      // How far the frame is from the middle in each direction: a ring, or a hexagon that is a little smaller than the square of the picture.
      const rim = (t: number): number => { const p = Math.PI / 3, q = ((t % p) + p) % p; return round ? 1 : 1 / (1.16 * Math.cos(q - p / 2)); };
      let n = 0, cut = 0, all = 0, ink = 0, side = 0;
      for (let d = 200; d <= 340; d++) for (const e of [0.95, 0.97, 0.99]) { const t = (d * Math.PI) / 180, r = rim(t) * e; n++; cut += at(r * Math.cos(t), r * Math.sin(t)); }
      for (let v = -1; v <= 1; v += 0.02) for (let u = -1; u <= 1; u += 0.02) if (Math.hypot(u, v) <= rim(Math.atan2(v, u))) { all++; if (at(u, v)) { ink++; side += u; } }
      const say = (t: string, x: number): void => { bad.push(`${file}: ${t} (${x.toFixed(2)})`); };
      if (cut / n > 0.16) say('cut off above', cut / n);
      if (Math.abs(side / ink) > 0.25) say('not in the middle', side / ink);
      if (ink / all < 0.12 || ink / all > 0.7) say('too little or too much ink', ink / all);
    }
    expect(bad).toEqual([]);
  });
  // The owner, 2026-12-30: "Ensure every combatant has a unique, well drawn, well centred, well cropped/framed piece of art to identify them".
  it('two of a kind can be told apart at the size of the map, and not only under a glass', async () => {
    const SIDE = 24, kinds = new Map<string, { entry: string; gists: Float64Array[] }[]>();
    /** The ink inside the frame, so coarse that only what the eye gets from a small piece is left: once in place, and once from each side. */
    const gist = (a: Buffer, N: number, c: { cx: number; cy: number; r: number }, dx: number, dy: number): Float64Array => {
      const out = new Float64Array(SIDE * SIDE), step = (1.2 * c.r * N) / SIDE;
      for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) for (let k = 0; k < 64; k++) {
        const X = Math.round((c.cx + dx * c.r) * N + (x - SIDE / 2 + ((k % 8) / 8) * 2 - 0.5) * step), Y = Math.round((c.cy + dy * c.r) * N + (y - SIDE / 2 + ((k >> 3) / 8) * 2 - 0.5) * step);
        if (X >= 0 && Y >= 0 && X < N && Y < N) out[y * SIDE + x] += a[Y * N + X];
      }
      const mean = out.reduce((s, v) => s + v, 0) / out.length, size = Math.sqrt(out.reduce((s, v) => s + (v - mean) ** 2, 0));
      return out.map((v) => (v - mean) / size);
    };
    const rows = [...TOKENS.filter((t) => t.file && !/^(face|thing)\./.test(t.entries[0])).map((t) => ({ file: t.file!, c: t.c, entry: t.entries[0] })), ...Object.values(NEAR).map((t) => ({ ...t, entry: t.file.replace('-', '.') }))];
    for (const { file, c, entry } of rows) {
      const { data: a, info } = await sharp(join(root, 'art/tokens', `${file}.png`)).ensureAlpha().extractChannel('alpha').raw().toBuffer({ resolveWithObject: true }), kind = entry.replace(/\.\d+$/, '');
      kinds.set(kind, [...(kinds.get(kind) ?? []), { entry, gists: [[0, 0], [0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1]].map(([dx, dy]) => gist(a, info.width, c, dx, dy)) }]);
    }
    const twins: [number, string][] = [];
    for (const l of kinds.values()) for (const [i, a] of l.entries()) for (const b of l.slice(0, i)) {
      const like = Math.max(...b.gists.map((g) => g.reduce((s, v, k) => s + v * a.gists[0][k], 0)));
      twins.push([like, `${b.entry} and ${a.entry} (${like.toFixed(2)})`]);
    }
    expect(twins.length).toBeGreaterThan(1500);
    expect(twins.filter(([like]) => like > 0.9).map(([, pair]) => pair)).toEqual([]);
  });
});

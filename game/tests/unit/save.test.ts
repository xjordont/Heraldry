import { describe, expect, it } from 'vitest';
import { checksum, choose, decode, encode, fileName, fromFile, MIGRATE, SCHEMA, seal, sound, toFile, unseal, type Meta, type Rec } from '../../src/save/codec.ts';
import { bringOver, localBackend, makeStore, memoryBackend, within, type Backend } from '../../src/save/store.ts';

const meta = (id = 'g1', at = 1000): Meta => ({ id, kind: 'battle', name: 'The Dust Company', note: 'Round 3 of 5', at });
const game = { round: 3, map: { type: new Uint8Array([0, 0, 0, 0, 3, 3, 1]), feat: new Int16Array([-1, -1, -1, 300]), elev: new Int8Array([-2, 0]), f: new Float32Array([0.5, -0]) }, name: 'Edric "the Tall"', none: null };

describe('codec', () => {
  it('gives back typed arrays, numbers, and text exactly', () => {
    const x = decode<typeof game>(encode(game));
    expect(x).toEqual(game);
    expect(x.map.type).toBeInstanceOf(Uint8Array);
    expect(x.map.feat).toBeInstanceOf(Int16Array);
  });
  it('packs a map in runs', () => { expect(encode(new Uint8Array(1296)).length).toBeLessThan(60); });
  it('finds a changed byte in the body, the meta, and the sequence', () => {
    const r = seal(meta(), game, 7);
    expect(sound(r)).toBe(true);
    expect(sound({ ...r, body: r.body.replace('3', '4') })).toBe(false);
    expect(sound({ ...r, seq: 8 })).toBe(false);
    expect(sound({ ...r, meta: { ...r.meta, name: 'x' } })).toBe(false);
    expect(checksum('a')).not.toBe(checksum('b'));
  });
  it('refuses a newer save and runs migrations in order', () => {
    const r = seal(meta(), { a: 1 }, 1);
    const later = { ...r, v: SCHEMA + 1 } as Rec;
    expect(unseal(later)).toEqual({ bad: 'damaged' });
    expect(Object.keys(MIGRATE).map(Number).every((v) => v < SCHEMA)).toBe(true);
    for (let v = 1; v < SCHEMA; v++) expect(MIGRATE[v]).toBeTypeOf('function');
  });
  it('never writes over the only good slot', () => {
    const a = seal(meta(), 1, 4), b = seal(meta(), 2, 5), bad = { ...b, body: '9' };
    expect(choose(a, b)).toMatchObject({ best: b, next: 0, seq: 6 });
    expect(choose(a, bad)).toMatchObject({ best: a, next: 1, seq: 5 });
    expect(choose(bad, a)).toMatchObject({ best: a, next: 0 });
    expect(choose(null, null)).toMatchObject({ best: null, next: 0, seq: 1 });
  });
  it('goes through a file, whatever a mail program did to its lines', async () => {
    const r = seal(meta(), game, 1), t = await toFile([r]);
    expect(await fromFile(`\n ${t.replace(/\n/g, '\r\n')} `)).toEqual([r]);
    await expect(fromFile(t.slice(0, -20))).rejects.toThrow('damaged');
    await expect(fromFile('hello')).rejects.toThrow('not a Heraldry');
    expect(fileName({ ...meta(), name: 'Élan & Oak!', at: Date.UTC(2026, 11, 25) })).toBe('heraldry-elan-oak-2026-12-25.txt');
  });
});

describe('the wait for storage at the start', () => {
  it('a page that is busy uses none of it up, so a slow phone finds its saved games', async () => {
    let answer!: (x: string) => void;
    const p = within(new Promise<string>((ok) => { answer = ok; }), 5);
    // Two seconds of work in one piece: four times the whole wait.
    await new Promise((ok) => setTimeout(ok, 20));
    for (const end = performance.now() + 2000; performance.now() < end;);
    setTimeout(() => answer('here'), 20);
    expect(await p).toBe('here');
  });
  it('storage that never answers is given up, and one that fails says so at once', async () => {
    await expect(within(new Promise(() => {}), 3)).rejects.toThrow('does not answer');
    await expect(within(Promise.reject(new Error('no')), 300)).rejects.toThrow('no');
  });
});
describe('store', () => {
  it('alternates two slots and falls back when the newest is damaged', async () => {
    const m = new Map<string, unknown>(), s = makeStore(memoryBackend(m), { now: () => 5 });
    for (let i = 1; i <= 3; i++) expect(await s.save(meta(), { i })).toBe(true);
    const newest = ['s/g1/0', 's/g1/1'].sort((a, b) => (m.get(b) as Rec).seq - (m.get(a) as Rec).seq)[0];
    expect(await s.load('g1')).toMatchObject({ data: { i: 3 } });
    m.set(newest, { ...(m.get(newest) as Rec), body: '{}' });
    expect(await makeStore(memoryBackend(m)).load('g1')).toMatchObject({ data: { i: 2 }, older: true });
  });
  it('writes only the newest of many saves made at once', async () => {
    let puts = 0;
    const b = memoryBackend(), slow: Backend = { ...b, put: async (p) => { puts++; await new Promise((ok) => setTimeout(ok, 5)); await b.put(p); } }, s = makeStore(slow);
    await Promise.all(Array.from({ length: 20 }, (_, i) => s.save(meta(), { i })));
    expect(puts).toBeLessThanOrEqual(2);
    expect(await s.load('g1')).toMatchObject({ data: { i: 19 } });
  });
  it('says so when it cannot write, and recovers', async () => {
    const said: (string | null)[] = [], b = memoryBackend();
    let full = true;
    const s = makeStore({ ...b, put: async (p) => { if (full) throw new Error('quota'); await b.put(p); } }, { trouble: (x) => said.push(x) });
    expect(await s.save(meta(), 1)).toBe(false);
    full = false;
    expect(await s.save(meta(), 2)).toBe(true);
    expect(said).toEqual([expect.stringContaining('Export'), null]);
  });
  it('lists, renames, removes, exports, and imports', async () => {
    let t = 1;
    const s = makeStore(memoryBackend(), { now: () => t++ });
    await s.save(meta('a'), { a: 1 });
    await s.save(meta('b'), { b: 1 });
    expect((await s.list()).map((m) => m.id)).toEqual(['b', 'a']);
    await s.rename('a', 'Oathbound');
    const text = await s.exportText(['a']);
    await s.remove('a');
    expect(await s.load('a')).toEqual({ bad: 'empty' });
    expect(await s.importText(text)).toMatchObject([{ id: 'a', name: 'Oathbound' }]);
    expect(await s.load('a')).toMatchObject({ data: { a: 1 }, meta: { name: 'Oathbound' } });
    // An older file does not replace a newer game.
    await s.save(meta('a'), { a: 2 });
    const [m] = await s.importText(text);
    expect(m.id).not.toBe('a');
    expect(await s.load('a')).toMatchObject({ data: { a: 2 } });
    expect(await s.list()).toHaveLength(3);
  });
  it('works over localStorage, and refuses one that throws', async () => {
    const m = new Map<string, string>();
    const ls = { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() } as Storage;
    const s = makeStore(localBackend(ls));
    await s.save(meta(), game);
    expect(await s.load('g1')).toMatchObject({ data: game });
    expect(() => localBackend({ ...ls, setItem: () => { throw new Error('denied'); } } as Storage)).toThrow();
  });
  it('brings over what a slow start left in the other place, and writes over nothing', async () => {
    const from = memoryBackend(), to = memoryBackend(), a = makeStore(from, { now: () => 9 }), b = makeStore(to, { now: () => 5 }), meta = (id: string) => ({ id, kind: 'battle' as const, name: id, note: '' });
    await a.save(meta('g1'), { i: 1 }); await a.save(meta('g2'), { i: 'new' }); await a.setItem('settings', 7);
    await b.save(meta('g2'), { i: 'old' });
    await from.put([['s/broken/0', { v: 1 }], ['m/broken', { id: 'broken' }]]);
    expect(await bringOver(from, to)).toBe(2);
    const c = makeStore(to), l = (await c.list()).map((m) => m.id).sort();
    expect(l).toHaveLength(3);
    expect(await c.load('g1')).toMatchObject({ data: { i: 1 } });
    expect(await c.load('g2')).toMatchObject({ data: { i: 'old' } });
    expect(await c.load(l.find((x) => x.startsWith('g2-'))!)).toMatchObject({ data: { i: 'new' } });
    expect(await c.getItem('settings')).toBe(7);
    // What cannot be read stays where it is, and a second time brings nothing twice.
    expect(await from.keys('')).toEqual(['s/broken/0', 'm/broken']);
    expect(await bringOver(from, to)).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { findCloud, makeCloud, pageDownload, PART, withCloud, type Cloud, type Db } from '../../src/save/cloud.ts';
import { makeStore, memoryBackend } from '../../src/save/store.ts';

/** The page's store as its contract describes it: paths of even length are documents, and a document holds 256 KiB. */
function fakeDb(m = new Map<string, string>(), fromCache = false): Db & { m: Map<string, string> } {
  const even = (p: string, n: number): void => { if (p.split('/').length % 2 !== n || !/^[\w\-.~:@+/]+$/.test(p)) throw new TypeError(p); };
  const snap = (p: string) => ({ id: p.split('/').at(-1)!, exists: m.has(p), data: () => (m.has(p) ? JSON.parse(m.get(p)!) : undefined) });
  return {
    m,
    doc: (p) => { even(p, 0); return { get: async () => snap(p), set: async (d) => { const t = JSON.stringify(d); if (t.length > 256 * 1024) throw new Error('too large'); m.set(p, t); }, delete: async () => { m.delete(p); } }; },
    collection: (p) => { even(p, 1); return { limit: () => ({ get: async () => ({ docs: [...m.keys()].filter((k) => k.startsWith(`${p}/`) && k.split('/').length === p.split('/').length + 1).map(snap), metadata: { fromCache } }) }) }; },
  };
}
let clock = 1000;
const device = async (cloud: Cloud | null, b = memoryBackend()) => { const s = withCloud(makeStore(b, { now: () => ++clock }), Promise.resolve(cloud), { now: () => ++clock, rest: 1e6 }); await s.ready; return Object.assign(s, { b }); };
const g = (id: string, name = id) => ({ id, kind: 'campaign' as const, name, note: 'Adventure 2' });
const data = async (s: { load<T>(id: string): Promise<unknown> }, id: string): Promise<unknown> => ((await s.load(id)) as { data?: unknown }).data;

describe('games that follow the player', () => {
  it('without such a page nothing changes, and nothing is waited for', async () => {
    expect(await findCloud(async () => null)).toBeNull();
    expect(await findCloud()).toBeNull();
    const never = withCloud(makeStore(memoryBackend()), new Promise(() => {}));
    expect(await never.save(g('a'), { n: 1 })).toBe(true);
    expect(await data(never, 'a')).toEqual({ n: 1 });
    expect(await pageDownload('x.txt', 'x', async () => null)).toBe(false);
  });
  it('a game goes over to another device, whole, however large, and its next state replaces it without leaving parts behind', async () => {
    const db = fakeDb(), c = makeCloud(db, 'me'), a = await device(c), big = { t: '"x'.repeat(PART) };
    await a.save(g('camp:1 é'), big); await a.flush();
    const b = await device(c);
    expect(await data(b, 'camp:1 é')).toEqual(big);
    await b.save(g('camp:1 é'), { n: 2 }); await b.flush();
    expect([...db.m.keys()].filter((k) => k.includes('/parts/')).length).toBe(1);
    const a2 = await device(c, a.b);
    expect([await data(a2, 'camp:1 é'), (await a2.list()).length]).toEqual([{ n: 2 }, 1]);
  });
  it('a deleted game is deleted on the other device too, and does not come back from there', async () => {
    const c = makeCloud(fakeDb(), 'me'), a = await device(c);
    await a.save(g('x'), 1); await a.flush();
    const b = await device(c);
    await b.remove('x'); await b.flush();
    const a2 = await device(c, a.b);
    expect(await a2.list()).toEqual([]);
    expect(await (await device(c)).list()).toEqual([]);
  });
  it('what has changed on two devices since they last agreed is kept twice, whichever is newer', async () => {
    for (const order of [0, 1]) {
      const c = makeCloud(fakeDb(), 'me'), a = await device(null), b = await device(null);
      for (const s of order ? [a, b] : [b, a]) await s.save(g('roster'), s === a ? 'of a' : 'of b');
      await device(c, a.b);
      const b2 = await device(c, b.b), all = await Promise.all((await b2.list()).map((m) => data(b2, m.id)));
      expect(all.sort()).toEqual(['of a', 'of b']);
    }
  });
  it('a copy that is damaged, or a store that fails, harms nothing here', async () => {
    const db = fakeDb(), c = makeCloud(db, 'me'), a = await device(c);
    await a.save(g('x'), 1); await a.flush();
    for (const k of db.m.keys()) if (k.includes('/parts/')) db.m.set(k, '{"t":"nonsense"}');
    expect(await (await device(c)).list()).toEqual([]);
    const broken = await device({ ...c, list: async () => { throw new Error('no'); }, write: async () => { throw new Error('no'); } });
    expect(await broken.save(g('y'), 2)).toBe(true);
    await broken.flush();
    expect(await data(broken, 'y')).toBe(2);
  });
  it('a file is offered through the page where the page has a way', async () => {
    const got: unknown[] = [];
    expect(await pageDownload('a.txt', 'text', async () => ({ save: async (r: unknown) => { got.push(r); } }))).toBe(true);
    expect(got).toEqual([{ filename: 'a.txt', data: 'text' }]);
  });
});

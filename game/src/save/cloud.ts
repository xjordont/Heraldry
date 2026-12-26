// A second place for the saved games, when the page is open as a private Claude artifact: that page's own store, which follows
// its reader from device to device. The browser's copy always comes first. Nothing here is waited for, and a page without such
// a store, which is every other page, behaves as if this file did not exist.
import { checksum, type Meta } from './codec.ts';
import type { Store } from './store.ts';

/** The few calls of the page's store that are used here. */
interface Snap { id: string; exists: boolean; data(): Record<string, unknown> | undefined; metadata?: { fromCache: boolean } }
interface Doc { get(): Promise<Snap>; set(d: Record<string, unknown>): Promise<void>; delete(): Promise<void> }
export interface Db { doc(path: string): Doc; collection(path: string): { limit(n: number): { get(): Promise<{ docs: Snap[]; metadata?: { fromCache: boolean } }> } } }
interface Downloads { save(r: { filename: string; data: string }): Promise<unknown> }
type Use = (name: string) => Promise<unknown>;
export const use: Use = async (name) => { try { return (await (globalThis as { claude?: { use?: Use } }).claude?.use?.(name)) ?? null; } catch { return null; } };

/** What is known of one game: its line and where its parts are, or when it was deleted. */
interface Entry { id: string; at: number; gone?: boolean; meta?: Meta; set?: number; parts?: number; sum?: string }
/** A document holds 256 KiB, and a quotation mark takes two bytes in it. */
export const PART = 100_000;
const safe = (id: string): string => id.replace(/[^A-Za-z0-9_-]/g, (c) => `~${c.charCodeAt(0).toString(16)}`);

export function makeCloud(db: Db, uid: string) {
  const root = `data/users/${uid}/saves`, entry = (id: string): Doc => db.doc(`${root}/list/${safe(id)}`), part = (id: string, set: number, i: number): Doc => db.doc(`${root}/parts/${safe(id)}.${set}.${i}`);
  return {
    async list(): Promise<{ entries: Entry[]; sure: boolean }> {
      const r = await db.collection(`${root}/list`).limit(1000).get();
      return { entries: r.docs.map((d) => d.data() as unknown as Entry).filter((e) => typeof e?.id === 'string' && typeof e.at === 'number'), sure: !r.metadata?.fromCache };
    },
    /** The parts go beside the ones in use, and the entry turns to them last, so a write that stops halfway harms nothing. */
    async write(meta: Meta, text: string): Promise<void> {
      const old = (await entry(meta.id).get()).data() as unknown as Entry | undefined;
      if (old && old.at > meta.at) return;
      const set = old?.set === 0 ? 1 : 0, n = Math.max(1, Math.ceil(text.length / PART));
      for (let i = 0; i < n; i++) await part(meta.id, set, i).set({ t: text.slice(i * PART, (i + 1) * PART) });
      await entry(meta.id).set({ id: meta.id, at: meta.at, meta: { ...meta }, set, parts: n, sum: checksum(text) });
      for (let i = 0; i < (old?.parts ?? 0); i++) await part(meta.id, old!.set!, i).delete();
    },
    async read(e: Entry): Promise<string | null> {
      let t = '';
      for (let i = 0; i < (e.parts ?? 0); i++) t += ((await part(e.id, e.set ?? 0, i).get()).data()?.t as string | undefined) ?? '';
      return t && checksum(t) === e.sum ? t : null;
    },
    async drop(id: string, at: number): Promise<void> {
      const old = (await entry(id).get()).data() as unknown as Entry | undefined;
      await entry(id).set({ id, at, gone: true });
      for (let i = 0; i < (old?.parts ?? 0); i++) await part(id, old!.set!, i).delete();
    },
  };
}
export type Cloud = ReturnType<typeof makeCloud>;
/** The page's store for this reader, or null. */
export async function findCloud(ask: Use = use): Promise<Cloud | null> {
  const [db, user] = (await Promise.all([ask('db'), ask('user')])) as [Db | null, { id(): Promise<string | null> } | null];
  const uid = db && user ? await user.id().catch(() => null) : null;
  return db && uid ? makeCloud(db, uid) : null;
}

export interface CloudHooks { now?: () => number; /** How long a game rests before it is copied, in ms. */ rest?: number; /** Something came over from another device. */ changed?: () => void; /** Whether the copies are being kept. */ state?: (on: boolean) => void }
/** The same store, whose games are also copied to the other place as soon as that is found. */
export function withCloud(local: Store, finding: Promise<Cloud | null>, h: CloudHooks = {}): Store & { flush(): Promise<void>; ready: Promise<void> } {
  const now = h.now ?? ((): number => Date.now()), rest = h.rest ?? 15_000, due = new Set<string>();
  /** For each game, the moment of the copy that both places had last. */
  let shared: Record<string, number> = {};
  const share = (id: string, at: number): Promise<void> => { shared[id] = at; return local.setItem('cloud', shared); };
  let cloud: Cloud | null = null, timer: ReturnType<typeof setTimeout> | undefined, chain: Promise<void> = Promise.resolve();
  const inTurn = (f: () => Promise<void>): Promise<void> => (chain = chain.then(f).then(() => {}, () => { h.state?.(false); }));
  const push = async (id: string): Promise<void> => {
    const m = (await local.list()).find((x) => x.id === id);
    if (m) { await cloud!.write(m, await local.exportText([id])); await share(id, m.at); }
  };
  const flush = (): Promise<void> => {
    clearTimeout(timer); timer = undefined;
    return inTurn(async () => { if (!cloud) return; for (const id of [...due]) { await push(id); due.delete(id); } h.state?.(true); });
  };
  const mark = (id: string): void => { due.add(id); if (cloud) timer ??= setTimeout(() => void flush(), rest); };
  const drop = (id: string): void => { due.delete(id); const at = now(); void ready.then(() => inTurn(async () => { if (cloud) await cloud.drop(id, at); })); };
  /** What is newer there comes here, and what is newer here goes there. A game that has gone on in both places since they last agreed is kept twice; Heroes kept twice become one roster (ui/kept.ts). */
  const meet = async (c: Cloud): Promise<void> => {
    const { entries, sure } = await c.list(), here = new Map((await local.list()).map((m) => [m.id, m]));
    let n = 0;
    shared = (await local.getItem<Record<string, number>>('cloud')) ?? {};
    for (const e of entries) {
      const m = here.get(e.id), last = shared[e.id], both = !!m && m.at !== e.at && m.at !== last && e.at !== last;
      if (m && (m.at === e.at || (m.at > e.at && !(both && !e.gone)))) continue;
      if (e.gone && both) continue;
      if (e.gone) { if (m) { await local.remove(e.id); here.delete(e.id); n++; } continue; }
      const t = await c.read(e);
      if (t) try {
        if (both && m.at < e.at) { const x = await local.load<unknown>(m.id); if (!('bad' in x)) await local.save({ ...x.meta, id: `${m.id}-${m.at.toString(36)}` }, x.data); }
        await local.importText(t); n++;
        if (!m || m.at < e.at) await share(e.id, e.at);
      } catch { /* from a newer game, or damaged: it stays there */ }
    }
    cloud = c;
    const there = new Map(entries.map((e) => [e.id, e]));
    if (sure) for (const m of await local.list()) if ((there.get(m.id)?.at ?? -1) < m.at) due.add(m.id);
    if (n) h.changed?.();
  };
  const ready: Promise<void> = finding.then(async (c) => { if (c) { await inTurn(() => meet(c)); if (cloud) { h.state?.(true); if (due.size) await flush(); } } }).catch(() => {});
  return {
    ...local, ready, flush,
    save: async (meta, data) => { const ok = await local.save(meta, data); if (ok) mark(meta.id); return ok; },
    remove: async (id) => { await local.remove(id); drop(id); },
    rename: async (id, name) => { await local.rename(id, name); mark(id); },
    importText: async (t) => { const l = await local.importText(t); for (const m of l) mark(m.id); return l; },
  };
}
/** Offers a file through the page's own way of saving one. False where there is none. */
export async function pageDownload(filename: string, data: string, ask: Use = use): Promise<boolean> {
  const d = (await ask('downloads')) as Downloads | null;
  if (!d) return false;
  await d.save({ filename, data });
  return true;
}

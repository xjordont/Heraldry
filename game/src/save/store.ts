// Where saves live: IndexedDB, or localStorage, or, when a page may use neither, only this page's memory. The game never
// waits for storage and never stops for it: a write that fails says so in `trouble`, and play goes on.
import { choose, fromFile, seal, toFile, unseal, type Bad, type Meta, type Rec } from './codec.ts';

/** The least that a place to keep things has to do. */
export interface Backend {
  readonly name: 'indexeddb' | 'localstorage' | 'memory';
  get(key: string): Promise<unknown>;
  /** All or nothing. A value of undefined deletes the key. */
  put(pairs: [key: string, value: unknown][]): Promise<void>;
  keys(prefix: string): Promise<string[]>;
}
const DB = 'heraldry-skirmish', STORE = 'kv', PREFIX = 'heraldry.save.';

export function memoryBackend(m = new Map<string, unknown>()): Backend {
  return {
    name: 'memory',
    get: async (k) => m.get(k),
    put: async (ps) => { for (const [k, v] of ps) if (v === undefined) m.delete(k); else m.set(k, v); },
    keys: async (p) => [...m.keys()].filter((k) => k.startsWith(p)),
  };
}
/** Throws at once if this page may not use localStorage, or if there is no room for one more save. */
export function localBackend(ls: Storage = localStorage): Backend {
  ls.setItem(`${PREFIX}?`, 'x'.repeat(1000));
  ls.removeItem(`${PREFIX}?`);
  return {
    name: 'localstorage',
    get: async (k) => { const t = ls.getItem(PREFIX + k); return t === null ? undefined : JSON.parse(t); },
    put: async (ps) => { for (const [k, v] of ps) if (v === undefined) ls.removeItem(PREFIX + k); else ls.setItem(PREFIX + k, JSON.stringify(v)); },
    keys: async (p) => { const out: string[] = []; for (let i = 0; i < ls.length; i++) { const k = ls.key(i)!; if (k.startsWith(PREFIX + p)) out.push(k.slice(PREFIX.length)); } return out; },
  };
}
const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export async function idbBackend(idb: IDBFactory = indexedDB): Promise<Backend> {
  let db: IDBDatabase | null = null;
  const open = async (): Promise<IDBDatabase> => {
    if (db) return db;
    const r = idb.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    db = await done(r);
    // Another tab with a newer game may need the database, and Safari drops connections of a page in the background.
    db.onversionchange = () => { db?.close(); db = null; };
    db.onclose = () => { db = null; };
    return db;
  };
  const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => Promise<T> | void): Promise<T> => {
    for (let again = 0; ; again++) {
      try {
        const t = (await open()).transaction(STORE, mode), end = new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error ?? new Error('stopped')); });
        const [v] = await Promise.all([f(t.objectStore(STORE)) as Promise<T>, end]);
        return v;
      } catch (e) { db = null; if (again) throw e; }
    }
  };
  await run('readwrite', (s) => done(s.put(1, '?')) as unknown as Promise<number>);
  return {
    name: 'indexeddb',
    get: (k) => run('readonly', (s) => done(s.get(k))),
    put: (ps) => run<void>('readwrite', (s) => { for (const [k, v] of ps) if (v === undefined) s.delete(k); else s.put(v, k); }),
    keys: async (p) => (await run('readonly', (s) => done(s.getAllKeys(IDBKeyRange.bound(p, `${p}\uffff`))))).map(String),
  };
}
/** Waits for so many tenths of a second in which this page was free to hear an answer. A slow phone that is still busy with the page uses none of them up, so its saved games are never taken for missing. */
export const within = <T>(p: Promise<T>, tenths: number): Promise<T> => new Promise((ok, no) => {
  let left = tenths, t = setTimeout(function tick() { if (--left > 0) t = setTimeout(tick, 100); else no(new Error('storage does not answer')); }, 100);
  p.then(ok, no).finally(() => clearTimeout(t));
});
/** The best place that works here. Some browsers hang instead of failing, so each gets a moment and no more. */
export async function findBackend(): Promise<Backend> {
  try { return await within(idbBackend(), 50); } catch { /* next */ }
  try { return localBackend(); } catch { /* next */ }
  return memoryBackend();
}

export interface Store {
  readonly where: Backend['name'];
  list(): Promise<Meta[]>;
  /** Keeps a game. Calls that come while one is being written wait, and only the newest of each game is written. */
  save(meta: Omit<Meta, 'at'>, data: unknown): Promise<boolean>;
  load<T>(id: string): Promise<{ data: T; meta: Meta; /** The newest copy was damaged, and this is the one before it. */ older?: boolean } | { bad: Bad }>;
  remove(id: string): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  exportText(ids: string[]): Promise<string>;
  /** Adds the saves in a file. One that is here already, and newer, stays, and the file's comes in beside it. */
  importText(text: string): Promise<Meta[]>;
  /** Small things that need no slots: settings, a roster. */
  getItem<T>(key: string): Promise<T | undefined>;
  setItem(key: string, value: unknown): Promise<void>;
}
export interface StoreHooks { now?: () => number; /** Called with a sentence for the player, or null when all is well again. */ trouble?: (why: string | null) => void }

export function makeStore(b: Backend, h: StoreHooks = {}): Store {
  const now = h.now ?? ((): number => Date.now()), trouble = h.trouble ?? ((): void => {});
  const slot = async (id: string, n: 0 | 1): Promise<Rec | undefined> => { try { return (await b.get(`s/${id}/${n}`)) as Rec | undefined; } catch { return undefined; } };
  const both = async (id: string): Promise<[Rec | undefined, Rec | undefined]> => [await slot(id, 0), await slot(id, 1)];
  const waiting = new Map<string, { meta: Meta; data: unknown; ok: ((x: boolean) => void)[] }>();
  /** Which slot is next. Read once for each game, so that an autosave writes and does not read. */
  const at = new Map<string, { next: 0 | 1; seq: number }>();
  let chain: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(f: () => Promise<T>): Promise<T> => { const p = chain.then(f, f); chain = p.catch(() => {}); return p; };
  const write = async (id: string, make: (seq: number) => Rec): Promise<void> => {
    const k = at.get(id) ?? choose(...(await both(id)));
    const r = make(k.seq);
    await b.put([[`s/${id}/${k.next}`, r], [`m/${id}`, r.meta]]);
    at.set(id, { next: k.next ? 0 : 1, seq: k.seq + 1 });
  };
  const flush = async (id: string): Promise<void> => {
    const w = waiting.get(id);
    if (!w) return;
    waiting.delete(id);
    try {
      await write(id, (seq) => seal(w.meta, w.data, seq));
      trouble(null);
      for (const f of w.ok) f(true);
    } catch {
      at.delete(id);
      trouble(b.name === 'localstorage' ? 'There is no room to save here. Export this game to keep it.' : 'This game could not be saved. Export it to keep it.');
      for (const f of w.ok) f(false);
    }
  };
  const store: Store = {
    where: b.name,
    async list() {
      const out: Meta[] = [];
      for (const k of await b.keys('m/').catch(() => [] as string[])) { const m = (await b.get(k).catch(() => undefined)) as Meta | undefined; if (m?.id) out.push(m); }
      return out.sort((x, y) => y.at - x.at);
    },
    save(meta, data) {
      return new Promise((ok) => {
        const old = waiting.get(meta.id);
        waiting.set(meta.id, { meta: { ...meta, at: now() }, data, ok: [...(old?.ok ?? []), ok] });
        if (!old) void inTurn(() => flush(meta.id));
      });
    },
    load: <T>(id: string) => inTurn(async () => {
      const [x, y] = await both(id), { best } = choose(x, y), r = unseal<T>(best);
      if ('bad' in r) return { bad: x || y ? (best ? r.bad : 'damaged') : r.bad };
      const newest = Math.max(x?.seq ?? 0, y?.seq ?? 0);
      return { ...r, ...(best!.seq < newest ? { older: true } : {}) };
    }),
    remove: (id) => inTurn(async () => { waiting.delete(id); at.delete(id); await b.put([[`s/${id}/0`, undefined], [`s/${id}/1`, undefined], [`m/${id}`, undefined]]); }),
    rename: (id, name) => inTurn(async () => {
      const { best } = choose(...(await both(id)));
      if (best) await write(id, (seq) => { const { data } = unseal<unknown>(best) as { data: unknown }; return seal({ ...best.meta, name }, data, seq); });
    }),
    exportText: (ids) => inTurn(async () => {
      const rs: Rec[] = [];
      for (const id of ids) { const { best } = choose(...(await both(id))); if (best) rs.push(best); }
      if (!rs.length) throw new Error('There is nothing to export.');
      return toFile(rs);
    }),
    importText: (text) => inTurn(async () => {
      const rs = await fromFile(text), out: Meta[] = [];
      for (const r of rs) {
        const { best } = choose(...(await both(r.meta.id))), same = best && best.body === r.body;
        // A different game under the same id: keep both.
        const id = best && !same && best.meta.at > r.meta.at ? `${r.meta.id}-${r.sum.slice(0, 6)}` : r.meta.id;
        const x = unseal<unknown>(r);
        if ('bad' in x) throw new Error('This save is damaged or not complete.');
        at.delete(id);
        await write(id, (seq) => seal({ ...r.meta, id }, x.data, seq));
        out.push({ ...r.meta, id });
      }
      return out;
    }),
    getItem: async <T>(k: string) => (await b.get(`i/${k}`).catch(() => undefined)) as T | undefined,
    setItem: async (k, v) => { try { await b.put([[`i/${k}`, v]]); } catch { /* the page keeps its own copy */ } },
  };
  return store;
}
/** After a slow start the saves of a day may lie in localStorage, while IndexedDB answers in time today. They come over, and leave the old place only then. Nothing is written over: another game under the same id comes in beside it. */
export async function bringOver(from: Backend, to: Backend): Promise<number> {
  const best = async (b: Backend, id: string): Promise<Rec | null> => choose((await b.get(`s/${id}/0`)) as Rec | undefined, (await b.get(`s/${id}/1`)) as Rec | undefined).best;
  let n = 0;
  for (const k of await from.keys('m/')) {
    const id = k.slice(2), old = await best(from, id), here = await best(to, id), x = old && unseal<unknown>(old);
    // What cannot be read stays where it is.
    if (!old || !x || 'bad' in x) continue;
    if (here?.body !== old.body) {
      const name = here ? `${id}-${old.sum.slice(0, 6)}` : id, r = seal({ ...old.meta, id: name }, x.data, old.seq);
      await to.put([[`s/${name}/0`, r], [`s/${name}/1`, undefined], [`m/${name}`, r.meta]]);
      n++;
    }
    await from.put([[`s/${id}/0`, undefined], [`s/${id}/1`, undefined], [k, undefined]]);
  }
  for (const k of await from.keys('i/')) { await to.put([[k, await from.get(k)]]); await from.put([[k, undefined]]); }
  return n;
}
/** Opens the store for this browser, and asks it not to throw saves away. The answer to that is never waited for. */
export async function openStore(h: StoreHooks = {}): Promise<Store> {
  const b = await findBackend();
  if (b.name === 'indexeddb') try { await bringOver(localBackend(), b); } catch { /* it stays where it is */ }
  try { void navigator.storage?.persist?.().catch(() => {}); } catch { /* not offered here */ }
  return makeStore(b, h);
}

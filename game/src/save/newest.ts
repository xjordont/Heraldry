// Writes the newest state of each game. What came between two writings is not needed, and what comes while something is written, or while the list is read
// again after it, is written next: the last decision always reaches the store.
export interface Newest<M extends { id: string }, D> { keep: (meta: M, data: D) => void; forget: (id: string) => void; /** Resolves when everything is written. */ done: () => Promise<void> }
export interface Desk<M, D> { /** False: there is no store yet, and what waits is written with the next one that is kept. */ ready: () => boolean; save: (meta: M, data: D) => Promise<unknown>; after: () => Promise<unknown>; trouble: (why: string) => void }

export function newest<M extends { id: string }, D>(o: Desk<M, D>): Newest<M, D> {
  const late = new Map<string, [M, D]>();
  let writing: Promise<void> | null = null;
  const write = async (): Promise<void> => {
    await null;
    while (late.size && o.ready()) {
      try {
        while (late.size && o.ready()) { const [id, [m, d]] = late.entries().next().value!; late.delete(id); await o.save(m, d); }
        await o.after();
      } catch (e) { o.trouble((e as Error).message); }
    }
    writing = null;
  };
  return {
    keep: (meta, data) => { late.set(meta.id, [meta, data]); writing ??= write(); },
    forget: (id) => { late.delete(id); },
    done: async () => { while (writing) await writing; },
  };
}

import { describe, expect, it } from 'vitest';
import { newest } from '../../src/save/newest.ts';

const tick = (): Promise<void> => new Promise((ok) => setTimeout(ok));
function desk(o: { fail?: number; ready?: () => boolean } = {}) {
  const kept: string[] = [], bad: string[] = []; let on: (() => void) | null = null, n = 0;
  const d = newest<{ id: string }, number>({ ready: o.ready ?? (() => true), save: async (m, x) => { await tick(); if (++n === o.fail) throw new Error('No room'); kept.push(`${m.id}${x}`); }, after: async () => { const f = on; on = null; f?.(); await tick(); }, trouble: (w) => bad.push(w) });
  return { d, kept, bad, during: (f: () => void) => { on = f; } };
}
describe('the newest state of a game', () => {
  it('is written, and what came between is left out', async () => {
    const { d, kept } = desk(); d.keep({ id: 'a' }, 1); await tick(); d.keep({ id: 'a' }, 2); d.keep({ id: 'a' }, 3); d.keep({ id: 'b' }, 1); await d.done(); expect(kept).toEqual(['a1', 'a3', 'b1']);
  });
  it('is written too when it comes while the list of saves is read again', async () => {
    const { d, kept, during } = desk(); during(() => d.keep({ id: 'a' }, 2)); d.keep({ id: 'a' }, 1); await d.done(); expect(kept).toEqual(['a1', 'a2']);
  });
  it('is written after another could not be', async () => {
    const { d, kept, bad } = desk({ fail: 1 }); d.keep({ id: 'a' }, 1); d.keep({ id: 'b' }, 1); await d.done(); expect(kept).toEqual(['b1']); expect(bad).toEqual(['No room']);
  });
  it('waits for the store', async () => {
    let there = false; const { d, kept } = desk({ ready: () => there }); d.keep({ id: 'a' }, 1); await d.done(); expect(kept).toEqual([]);
    there = true; d.keep({ id: 'b' }, 1); await d.done(); expect(kept).toEqual(['a1', 'b1']);
  });
});

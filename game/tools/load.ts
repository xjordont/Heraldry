// Loads the data, every effect batch, and every scenario file, for tools that run games in Node.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadDb, type Db } from '../src/data/load.ts';
import * as E from '../src/engine/index.ts';
import { printed } from '../src/setup/heroes.ts';
import type { HeroRecord } from '../src/engine/api.ts';
import type { GameOptions, Side, StepResult } from '../src/engine/types.ts';

const root = join(import.meta.dirname, '..');
let made: Promise<{ db: Db; problems: string[] }> | null = null;
export function loadAll(): Promise<{ db: Db; problems: string[] }> {
  return (made ??= (async () => {
    const db = await loadDb(), b = { effects: [] as [string, unknown][], customs: [] as [string, unknown][], scenarios: [] as [string, unknown][] };
    const take = async (dir: string, ok: (f: string) => boolean, to: (f: string) => [string, unknown][]): Promise<void> => {
      for (const f of readdirSync(join(root, dir)).filter(ok).sort()) to(f).push([f, ((await import(join(root, dir, f))) as { default: unknown }).default]);
    };
    await take('data/effects', (f) => f.endsWith('.ts'), (f) => (f.endsWith('.custom.ts') ? b.customs : b.effects));
    await take('src/scenarios', (f) => f.endsWith('.scn.ts'), () => b.scenarios);
    return { db, problems: E.init(db.raw as never, b) };
  })());
}
export const profileOf = (scenario: string): GameOptions['profile'] => (scenario === 'scn.learn-1' ? 'learn' : scenario === 'scn.basic-1' ? 'basic' : 'core');
/** Ready-made Heroes for a scenario, dealt with `pick`. */
export function ready(db: Db, scenario: string, n: number, sides: number, pick: (n: number) => number): { side: Side; name: string; heroes: HeroRecord[]; leader: number }[] {
  const all = (db.raw as unknown as { heroes: { id: string }[] }).heroes.map((h) => h.id), learn = profileOf(scenario) === 'learn', ids = all.filter((h) => h.startsWith('hero.learn') === learn);
  return Array.from({ length: sides }, (_, side) => ({ side: side as Side, name: side ? 'Rivals' : 'Party', leader: 0, heroes: Array.from({ length: n }, () => printed(db, ids.splice(learn ? 0 : pick(ids.length), 1)[0])) }));
}
export function newGame(db: Db, o: { seed: number; scenario: string; mode?: GameOptions['mode']; size?: number; variants?: string[] }, pick: (n: number) => number): StepResult {
  const mode = o.mode ?? 'pvpve', size = o.size ?? 2;
  return E.newGame({ seed: o.seed, mode, profile: profileOf(o.scenario), scenario: o.scenario, size, variants: o.variants ?? [] } as GameOptions, { parties: ready(db, o.scenario, size, mode === 'pvpve' ? 2 : 1, pick) } as never);
}

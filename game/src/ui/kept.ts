// The roster in this browser: read once, written after every change. src/game/roster.ts says what it holds.
import { signal } from '@preact/signals';
import { picker } from '../ai/random.ts';
import * as R from '../game/roster.ts';
import { fromFile, seal, toFile, unseal, type Meta } from '../save/codec.ts';
import { refreshSaves, store } from './app.tsx';
import { db } from './book.ts';
import { newSeed, ready } from './games.ts';

/** Null until it has been read. */
export const kept = signal<R.Roster | null>(null);
/** Names of the parties that the player keeps. */
export const ownNames = (): string[] => kept.peek()?.parties.map((p) => p.name) ?? [];
/** The Hero on the workbench. */
export const bench = signal<R.Making | null>(null);
/** One sentence about the last thing that happened. */
export const word = signal<string | null>(null);
const ID = 'roster', BENCH = 'heroes.bench';
let n = 0, writing = 0;
export const newId = (): string => `own.${Date.now().toString(36)}${(n++).toString(36)}`;
/** Chance for the screens of this folder: every use is a new throw. */
export const throwing = () => { const p = picker(newSeed()); for (let i = 0; i < 4; i++) p(2); return p; };

/** Reads what is kept. Heroes that came in by a file under Settings lie beside the roster, and join it here. */
export async function openKept(): Promise<void> {
  await ready();
  const st = store.peek();
  // It opens in a moment, and whoever waits for it asks again.
  if (!st || writing) return;
  let r = R.emptyRoster();
  const bad: string[] = [], l = (await st.list()).filter((m) => m.kind === 'roster').sort((a, b) => Number(b.id === ID) - Number(a.id === ID)), extra = l.filter((m) => m.id !== ID);
  for (const m of l) {
    const x = await st.load<unknown>(m.id);
    if ('bad' in x) { bad.push(`${m.name}: the save is damaged.`); continue; }
    const y = R.readRoster(db.peek()!, x.data);
    bad.push(...y.bad);
    r = m.id === ID ? y.roster : R.merge(r, y.roster, newId).roster;
  }
  if (writing) return;
  kept.value = r;
  if (extra.length) { save(r); for (const m of extra) await st.remove(m.id); }
  if (bad.length) word.value = `Not everything could be read. ${bad.slice(0, 3).join(' ')}`;
  if (!bench.peek()) { const m = await st.getItem<R.Making>(BENCH); if (m && !bench.peek()) try { R.view(db.peek()!, m); if (m.v === 1 && Array.isArray(m.rolled)) bench.value = m; } catch { /* from another version */ } }
}
export function save(r: R.Roster): void {
  kept.value = r;
  const st = store.peek();
  if (!st) return;
  writing++;
  void (r.heroes.length || r.parties.length ? st.save({ id: ID, kind: 'roster', name: 'Your Heroes', note: R.noteOf(r), done: true }, r) : st.remove(ID)).then(refreshSaves).finally(() => { writing--; });
}
export function lay(m: R.Making | null): void { bench.value = m; void store.peek()?.setItem(BENCH, m); }
/** The Hero on the workbench, while something about them is not in the roster. */
export function unkept(): R.Making | null {
  const b = bench.value, was = b && kept.value?.heroes.find((x) => x.id === b.id);
  if (!b) return null;
  return (was ? JSON.stringify(was) !== JSON.stringify(b) : Object.keys(b.draft.a).length || b.draft.name.trim() || b.portrait || b.rolled.length) ? b : null;
}
/** What waits for the player to let go of the Hero on the workbench. src/ui/heroes.tsx asks. */
export const replacing = signal<{ id: string; go: () => void } | null>(null);
/** Puts another Hero on the workbench. One who is not kept yet is never lost without a question. */
export function anew(id: string, f: () => void): void { if (unkept()) replacing.value = { id, go: f }; else f(); }
/** Heroes as a file or a code. */
export async function asText(part: R.Roster, name: string): Promise<{ text: string; meta: Meta }> {
  const meta: Meta = { id: `${ID}-file`, kind: 'roster', name, note: R.noteOf(part), at: Date.now(), done: true };
  return { text: await toFile([seal(meta, part, 1)]), meta };
}
/** Adds the Heroes of a file or a code, and says what came of it. Throws in plain words. */
export async function takeText(text: string): Promise<string> {
  const rs = (await fromFile(text)).filter((r) => r.meta.kind === 'roster');
  if (!rs.length) throw new Error('This holds a game and no Heroes. Import it under Settings.');
  let r = kept.peek() ?? R.emptyRoster(), heroes = 0, parties = 0;
  const bad: string[] = [];
  for (const x of rs) {
    const u = unseal<unknown>(x);
    if ('bad' in u) throw new Error('This save is damaged or not complete.');
    const y = R.readRoster(db.peek()!, u.data), m = R.merge(r, y.roster, newId);
    bad.push(...y.bad); r = m.roster; heroes += m.heroes; parties += m.parties;
  }
  if (r.heroes.length > R.HEROES_MAX) throw new Error(`The roster holds ${R.HEROES_MAX} Heroes, and this would make ${r.heroes.length}.`);
  if (heroes || parties) save(r);
  return [heroes || parties ? `Added ${heroes} ${heroes === 1 ? 'Hero' : 'Heroes'}${parties ? ` and ${parties} ${parties === 1 ? 'party' : 'parties'}` : ''}.` : bad.length ? '' : 'Everything in it is here already.', ...bad.slice(0, 3)].filter(Boolean).join(' ');
}

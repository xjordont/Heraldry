// Starts battles, keeps them, and opens them again: the thread between the pages, src/game, and the store.
import { ownNames } from './kept.ts';
import { effect } from '@preact/signals';
import { newBattleSteps, reopenSteps, type Battle, type Saved } from '../game/battle.ts';
import { openingEngine } from '../game/engine.ts';
import { makePlanSteps, type Plan, type Wish } from '../game/plan.ts';
import type { Meta } from '../save/codec.ts';
import { openBattle, refreshSaves, resume, saves, session, store, trouble } from './app.tsx';
import { db, loadBook } from './book.ts';
import { MERCY } from '../game/rival.ts';
import { breath, slowly } from './pace.ts';
import { route } from './route.ts';
import { set, settings } from './settings.ts';

MERCY.on = () => settings.peek().mercy;
/** The battle on the table, if it is one of ours and not the demo. */
export const battle = (): Battle | null => { const s = session.peek(); return s && 'plan' in s ? (s as Battle) : null; };
/** A seed for the dice. This is the one place where the game asks the device for chance. */
export function newSeed(): number { try { return crypto.getRandomValues(new Uint32Array(1))[0]; } catch { return Date.now() >>> 0; } }
const OLD = 8;
function keep(meta: Meta, data: Saved): void {
  const st = store.peek();
  if (meta.done && !settings.peek().taught) set({ taught: true });
  if (!st) return;
  void st.save(meta, data).then(async () => {
    if (!meta.done) return;
    // Finished battles are kept for a while, so that a report can be read again.
    await refreshSaves();
    for (const m of saves.peek().filter((x) => x.kind === 'battle' && x.done).slice(OLD)) await st.remove(m.id);
    await refreshSaves();
  });
}
const BAD = { empty: 'there is nothing in this save.', damaged: 'both copies of this save are damaged.', newer: 'this save was made by a newer version of the game.' };
/** Loads the book and the rules. Everything that plays waits for this. */
export async function ready(): Promise<void> {
  const d = await loadBook(), bad = await slowly(openingEngine(d));
  if (bad.length) console.warn(`${bad.length} rules could not be read. ${bad.slice(0, 5).join(' ')}`);
}
/** Starts a battle from a whole plan, or from as much of one as is known. */
/** Why a battle did not begin: the game's own sentence, or, for a fault that nobody foresaw, one that a player can use. */
export const noStart = (e: unknown): string => { const m = (e as Error).message; return /^[A-Z].*[.!?]$/.test(m) && !(e instanceof TypeError) ? m : `This battle could not begin. Change something in its setup, and try again. (${m})`; };
export async function startGame(w: Wish | Plan): Promise<Battle> {
  await ready();
  const plan = 'v' in w ? w : await slowly(makePlanSteps(db.peek()!, { seed: newSeed(), taken: ownNames(), ...w }));
  await breath();
  battle()?.close();
  const b = await slowly(newBattleSteps(plan, { db: db.peek()!, id: `battle-${Date.now().toString(36)}`, keep }));
  await breath();
  openBattle(b);
  return b;
}
/** Who opens a save that is no single battle: the screens of the campaign put themselves here. `inside`: the address names its battle. */
export const openers: Partial<Record<Meta['kind'], (m: Meta, inside: boolean) => Promise<void>>> = {};
/** The save that is being opened, so that nothing is opened twice, and the last one asked for stays. */
let opening: string | null = null;
export async function openSave(m: Meta, inside = false): Promise<void> {
  const other = openers[m.kind];
  if (other) return other(m, inside);
  const now = battle();
  if (now?.id === m.id) { openBattle(now); return; }
  if (opening === m.id) return;
  opening = m.id;
  try {
    await ready();
    const got = await store.peek()!.load(m.id);
    if ('bad' in got) { trouble.value = `${m.name}: ${BAD[got.bad]}`; return; }
    now?.close();
    const b = await slowly(reopenSteps(got.data, { db: db.peek()!, id: m.id, keep }));
    await breath();
    if (opening === m.id) openBattle(b); else b.close();
  } catch (e) { trouble.value = `${m.name}: ${(e as Error).message}`; } finally { if (opening === m.id) opening = null; }
}
export function watchSaves(): void {
  effect(() => { if (store.value) resume.value = (m) => openSave(m); });
  effect(() => { if (route.value.name === 'title' && store.value) void refreshSaves(); });
  // A battle in the address, after a reload.
  effect(() => {
    const r = route.value, m = saves.value.find((x) => x.id === r.arg);
    if (r.name === 'battle' && m && !session.value) void openSave(m, true);
  });
}

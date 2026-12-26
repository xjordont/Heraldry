// Opens campaigns, keeps them, and carries a battle to the battle screen and back.
import { signal } from '@preact/signals';
import type { Meta } from '../../save/codec.ts';
import { openKept, openRules, startCampaign, type Kept, type Start } from '../../game/campaign.ts';
import { onward, openBattle, refreshSaves, saves, session, store, trouble } from '../app.tsx';
import { db } from '../book.ts';
import { battle, newSeed, ready } from '../games.ts';
import { go } from '../route.ts';
import { camp, to, word } from './parts.tsx';

const late = new Map<string, [Meta, Kept]>();
let writing: Promise<void> | null = null;
/** The newest state of each campaign is written. What came between is not needed: a decision is always kept with all before it. */
function keep(meta: Meta, data: Kept): void {
  late.set(meta.id, [meta, data]);
  writing ??= (async () => { while (late.size) { const st = store.peek(); if (!st) return; const [id, [m, d]] = late.entries().next().value!; late.delete(id); await st.save(m, d); } await refreshSaves(); })().catch((e) => { trouble.value = (e as Error).message; }).finally(() => { writing = null; });
}
/** Resolves when everything is written. */
export const kept = async (): Promise<void> => { while (writing) await writing; await refreshSaves(); };
const breath = (): Promise<void> => new Promise((ok) => setTimeout(ok, 12));
const rules = async (): Promise<void> => { await ready(); const bad = openRules(db.peek()!); if (bad.length) console.warn(bad.slice(0, 5).join(' ')); };

export async function begin(w: Omit<Start, 'seed'> & { seed?: number }, deal: boolean): Promise<void> {
  await rules();
  camp.peek()?.close();
  const s = startCampaign({ ...w, seed: w.seed ?? newSeed() }, { db: db.peek()!, id: `campaign-${Date.now().toString(36)}`, name: w.name, keep, breath });
  if (deal) s.deal();
  camp.value = s;
  await kept();
}
const BAD = { empty: 'there is nothing in this save.', damaged: 'both copies of this save are damaged.', newer: 'this save was made by a newer version of the game.' };
let opening: string | null = null;
/** Puts a kept campaign on the table. False: it cannot be opened, and `trouble` says why. */
export async function load(m: Meta): Promise<boolean> {
  if (camp.peek()?.id === m.id) { camp.peek()!.name = m.name; return true; }
  if (opening === m.id) return false;
  opening = m.id;
  try {
    await rules(); await kept();
    const got = await store.peek()!.load<Kept>(m.id);
    if ('bad' in got) { trouble.value = `${m.name}: ${BAD[got.bad]}`; return false; }
    const s = openKept(got.data, { db: db.peek()!, id: m.id, name: m.name, keep, breath });
    camp.peek()?.close(); word.value = null; camp.value = s;
    return true;
  } catch (e) { trouble.value = `${m.name}: ${(e as Error).message}`; return false; } finally { opening = null; }
}
/** For the list of saves, and for an address with a battle in it after a reload. */
export async function openCampaign(m: Meta, inside: boolean): Promise<void> {
  if (!(await load(m))) return;
  const at = camp.peek()!.place.peek();
  if (at === 'battle' || at === 'fought') fight(); else if (inside) to('go'); else go('campaign', m.id);
}
/** The battle of this adventure, on the battle screen. */
export function fight(auto = false): void {
  const c = camp.peek()!;
  if (c.live && session.peek() !== c.live) c.leave();
  if (battle() && battle() !== c.live) battle()!.close();
  const b = c.fight(auto);
  onward.value = { id: c.id, label: 'To the Aftermath', go: takeBack };
  openBattle(b);
}
export function takeBack(): void {
  const no = camp.peek()?.finish();
  if (no) { word.value = { text: no, bad: true }; return; }
  to('go');
  session.value = null; onward.value = null;
}
export function forget(m: Meta): void {
  late.delete(m.id);
  if (camp.peek()?.id !== m.id) return;
  if (session.peek()?.id === m.id) { session.value = null; onward.value = null; }
  camp.peek()!.close(); camp.value = null;
}
export const wrong = signal<string | null>(null);
export { saves };

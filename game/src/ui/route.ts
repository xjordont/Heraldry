// Where the player is. The address after '#' names a screen, and the browser's own Back leaves it. A sheet that is open counts
// as a step too, so Back on a phone closes it before it leaves the screen. If the page may not touch the history (some embedded
// frames), the same steps are kept here and the interface behaves the same.
import { computed, signal } from '@preact/signals';

export interface Route { name: string; arg: string }
/** The line that a reader was at: so many blocks behind the anchor `id` (or from the top of the page), and so far down in that block, which was `h` high. */
export interface Place { id: string; k: number; y: number; h: number }
interface Step { r: Route; /** An open sheet, and what closes it. */ close?: () => void; id?: number; /** Where the reader stood when something else was opened. */ at?: Place }

export const parse = (hash: string): Route => {
  const t = decodeURIComponent(hash.replace(/^#\/?/, '')), i = t.indexOf('/');
  return i < 0 ? { name: t || 'title', arg: '' } : { name: t.slice(0, i) || 'title', arg: t.slice(i + 1) };
};
export const href = (name: string, arg = ''): string => (name === 'title' ? '#/' : `#/${name}${arg ? `/${encodeURIComponent(arg)}` : ''}`);

const web = typeof window !== 'undefined';
const first = web ? parse(location.hash) : { name: 'title', arg: '' };
const steps = signal<Step[]>(first.name === 'title' ? [{ r: first }] : [{ r: { name: 'title', arg: '' } }, { r: first }]);
/** The screen to show. Open sheets do not change it. */
export const route = computed<Route>(() => steps.value[steps.value.length - 1].r);

/** History entries above the step the player is on. They are dropped, or used again, as soon as the current event is over. */
let owed = 0;
let skip = 0, ids = 0, mirrored = false;
const depth = (): number => steps.peek().length - 1;
const note = (how: 'pushState' | 'replaceState'): void => {
  const r = route.peek();
  try { history[how]({ d: depth() }, '', href(r.name, r.arg)); } catch { mirrored = false; }
};
/** Mirrors a step just added. */
function add(): void {
  if (!mirrored) return;
  if (owed > 0) { owed--; note('replaceState'); } else note('pushState');
}
/** Mirrors steps just removed. A step that is added in the same breath takes their place, so the two never race. */
function drop(n: number): void {
  if (!mirrored || n < 1) return;
  owed += n;
  setTimeout(() => { if (owed > 0) { const k = owed; owed = 0; skip++; history.go(-k); } });
}
if (web) {
  mirrored = true;
  const now = steps.peek();
  steps.value = now.slice(0, 1);
  note('replaceState');
  if (now[1]) { steps.value = now; note('pushState'); }
  addEventListener('popstate', (e) => {
    if (skip > 0) { skip--; note('replaceState'); return; }
    const d = (e.state as { d?: number } | null)?.d;
    // An address typed by hand arrives without a depth: it is a new screen on top.
    if (typeof d !== 'number') { steps.value = [...marked(steps.peek().filter((s) => !s.close)), { r: parse(location.hash) }]; note('replaceState'); return; }
    if (d < depth()) trim(d + 1);
    else if (d > depth()) { skip++; history.go(depth() - d); }
  });
}
/** Leaves the newest steps until `n` remain, closing the sheets among them. */
function trim(n: number): void {
  const gone = steps.peek().slice(Math.max(1, n));
  steps.value = steps.peek().slice(0, Math.max(1, n));
  for (const s of gone.reverse()) s.close?.();
}

/** The screen that holds a long text says here where its reader stands. */
export const reading: { place: (() => Place | undefined) | null } = { place: null };
/** The steps, with the reader's place noted in the newest. */
const marked = (l: Step[]): Step[] => { const s = l[l.length - 1], at = reading.place?.(); return at && !s.close ? [...l.slice(0, -1), { ...s, at }] : l; };
/** Where the reader stood when this screen was left. */
export const place = (): Place | undefined => { const l = steps.peek(); let i = l.length - 1; while (i > 0 && l[i].close) i--; return l[i].at; };

/** Opens a screen. Going to the screen just left goes back to it, so that steps do not pile up. A link in the book always adds a step, since Back has to return to the line where it stood. */
export function go(name: string, arg = ''): void {
  closeAll();
  const now = steps.peek(), top = route.peek();
  const link = name === 'codex' && arg !== '';
  if (top.name === name && top.arg === arg && !link) return;
  if (name === 'title') return home();
  const under = now[now.length - 2]?.r;
  if (!link && under && under.name === name && under.arg === arg) return back();
  steps.value = [...marked(now), { r: { name, arg } }];
  add();
}
/** Changes the address of this screen without a new step: a turned page, a changed filter. */
export function turn(arg: string): void {
  const now = steps.peek(), i = now.length - 1;
  steps.value = [...now.slice(0, i), { ...now[i], r: { name: now[i].r.name, arg }, at: undefined }];
  if (mirrored) note('replaceState');
}
export function back(): void {
  if (depth() < 1) return;
  trim(depth());
  drop(1);
}
export function home(): void {
  const n = depth();
  if (n < 1) return;
  trim(1);
  drop(n);
}
/** Registers an open sheet. Back calls `close`. Returns what to call when the sheet closes in any other way. */
export function overlay(close: () => void): () => void {
  const id = ++ids;
  steps.value = [...steps.peek(), { r: route.peek(), close, id }];
  add();
  return () => {
    if (!steps.peek().some((s) => s.id === id)) return;
    steps.value = steps.peek().filter((s) => s.id !== id);
    drop(1);
  };
}
export function closeAll(): void {
  let n = depth() + 1;
  while (n > 1 && steps.peek()[n - 1].close) n--;
  const k = depth() + 1 - n;
  trim(n);
  drop(k);
}

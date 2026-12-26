// The lessons of Learn to Play on the battle screen. One idea stands where the choices stand, until the player goes on. Then the choices come.
import { computed, signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { LESSONS, quote, type Lesson } from '../game/lessons.ts';
import { db } from './book.ts';
import { show } from './card.tsx';
import { battle } from './games.ts';
import { Btn } from './kit.tsx';
import { Rich } from './rich.tsx';
import type { Table } from './table.ts';

interface Told { id: string; done: string[]; off: boolean }
const KEY = 'heraldry.lessons';
const told = signal<Told>((() => { try { const x = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Told | null; if (x && Array.isArray(x.done)) return x; } catch { /* none yet */ } return { id: '', done: [], off: false }; })());
const note = (x: Partial<Told>): void => { told.value = { ...told.peek(), ...x }; try { localStorage.setItem(KEY, JSON.stringify(told.peek())); } catch { /* only for this visit */ } };
/** Starts the lessons from the first, or keeps them quiet, for a battle that begins now. */
export const teach = (id: string, on: boolean): void => note({ id, done: [], off: !on });
/** A lesson that waits in front of events, and what lets them go on. */
const held = signal<{ l: Lesson; go: () => void } | null>(null);
/** The question that a lesson has already spoken to: one idea for each. */
const spoken = signal(-1);

/** The lesson for this moment, or null. */
export function lessonFor(t: Table): Lesson | null {
  const x = told.value, b = battle();
  if (!b || b.plan.from !== 'learn' || x.id !== b.id || x.off || !db.value) return null;
  if (held.value) return held.value.l;
  const ask = t.play.ask.value;
  if (!ask || t.stage.playing.value || spoken.value === ask.n) return null;
  const p = t.play;
  if (p.button.value || p.far.value || p.to.value >= 0 || p.chosen.value.length) return null;
  const m = { ask, s: t.s.view.value, buttons: p.buttons.value };
  return LESSONS.find((l) => !x.done.includes(l.id) && l.when?.(m)) ?? null;
}
export const teaching = computed(() => { const b = battle(); return !!b && told.value.id === b.id && !told.value.off; });
export const hush = (): void => { note({ off: true }); held.value?.go(); };
export function useCoach(t: Table): void {
  useEffect(() => {
    t.before = (evs) => {
      const x = told.peek(), b = battle();
      if (!b || b.plan.from !== 'learn' || x.id !== b.id || x.off) return undefined;
      const done = LESSONS.filter((y) => !x.done.includes(y.id) && y.past?.(evs, t.s.view.peek())).map((y) => y.id);
      if (done.length) note({ done: [...x.done, ...done] });
      const l = LESSONS.find((y) => !x.done.includes(y.id) && y.before?.(evs));
      return l && new Promise<void>((ok) => { held.value = { l, go: () => { held.value = null; ok(); } }; });
    };
    return () => { t.before = null; held.peek()?.go(); };
  }, [t]);
}
export function Coach({ t, l }: { t: Table; l: Lesson }) {
  const go = (): void => { note({ done: [...told.peek().done, l.id] }); if (held.peek()) held.peek()!.go(); else spoken.value = t.play.ask.peek()?.n ?? -1; };
  // The first two come together with the first question, so the second waits for the next one.
  const rule = l.from.find(([s]) => !s.startsWith('#'))?.[0] ?? 'rule.a-4';
  return (
    <div class="dock coach" role="group" aria-label={`Lesson: ${l.title}`}>
      <header><h2>{l.title}</h2><button type="button" class="card-link" onClick={() => show(rule)}>Rule</button></header>
      <div class="coach-text"><p><Rich text={quote(db.value!, l)} /></p>{l.tap && <p class="ask">{l.tap}</p>}</div>
      <footer><Btn kind="plain" onClick={hush}>Stop the lessons</Btn><Btn kind="main" onClick={go}>Go on</Btn></footer>
    </div>
  );
}

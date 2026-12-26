// The lessons of Learn to Play on the battle screen. One idea stands where the choices stand, until the player goes on, or does what it says. Then the choices come.
import { computed, effect, signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { lessonBefore, LESSONS, placeOf, quote, type Lesson } from '../game/lessons.ts';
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
/** A lesson that waits among events, and what lets them go on. */
const held = signal<{ l: Lesson; go: () => void } | null>(null);
/** The question that a lesson has already spoken to: one idea for each, but for a lesson that is about the answer itself (`also`). */
const spoken = signal(-1);

/** The lesson for this moment, or null. */
export function lessonFor(t: Table): Lesson | null {
  const x = told.value, b = battle();
  if (!b || b.plan.from !== 'learn' || x.id !== b.id || x.off || !db.value) return null;
  if (held.value) return held.value.l;
  const ask = t.play.ask.value;
  if (!ask || t.stage.playing.value) return null;
  const p = t.play;
  if (p.button.value || p.far.value || p.to.value >= 0 || p.chosen.value.length) return null;
  const m = { ask, s: t.s.view.value, buttons: p.buttons.value };
  return LESSONS.find((l) => !x.done.includes(l.id) && (spoken.value !== ask.n || l.also) && l.when?.(m)) ?? null;
}
export const teaching = computed(() => { const b = battle(); return !!b && told.value.id === b.id && !told.value.off; });
/** The battle has lessons, and they are off. */
export const quiet = computed(() => battle()?.plan.from === 'learn' && !teaching.value);
/** The lessons go on where they stopped. */
export const resume = (): void => { const b = battle(); if (b) note({ id: b.id, done: told.peek().id === b.id ? told.peek().done : [], off: false }); };
export const hush = (): void => { note({ off: true }); held.value?.go(); };
const learned = (...ids: string[]): void => { const d = told.peek().done, more = ids.filter((x) => !d.includes(x)); if (more.length) note({ done: [...d, ...more] }); };
/** The player goes on from the lesson that stands there, by its button, or by turning to the actions that it speaks of. */
export function goOn(t: Table): void { const l = lessonFor(t); if (!l) return; learned(l.id); if (held.peek()) held.peek()!.go(); else spoken.value = t.play.ask.peek()?.n ?? -1; }
export function useCoach(t: Table): void {
  useEffect(() => {
    t.before = (evs) => {
      const x = told.peek(), b = battle();
      if (!b || b.plan.from !== 'learn' || x.id !== b.id || x.off) return undefined;
      const past = LESSONS.filter((y) => !x.done.includes(y.id) && y.past?.(evs, t.s.view.peek())).map((y) => y.id);
      if (past.length) learned(...past);
      const l = lessonBefore(evs, told.peek().done, !!t.s.view.peek().over);
      return l && { at: placeOf(evs, l), wait: () => new Promise<void>((ok) => { held.value = { l, go: () => { held.value = null; ok(); } }; }) };
    };
    // Whoever answers the question that a lesson stands on has done what it teaches, and is not told again. An undo is no answer.
    let on: { id: string; n: number; at: number } | null = null;
    const stop = effect(() => {
      const l = held.value ? null : lessonFor(t), a = t.play.ask.value, at = t.s.view.value.turnNo;
      if (on && a?.n !== on.n && at !== on.at) { if (at > on.at) learned(on.id); on = null; }
      if (l && a && (on?.id !== l.id || on.n !== a.n)) on = { id: l.id, n: a.n, at };
    });
    return () => { stop(); t.before = null; held.peek()?.go(); };
  }, [t]);
}
export function Coach({ t, l }: { t: Table; l: Lesson }) {
  const rule = l.from.find(([s]) => !s.startsWith('#'))?.[0] ?? 'rule.a-4';
  return (
    <div class="dock coach" role="group" aria-label={`Lesson: ${l.title}`}>
      <header><h2>{l.title}</h2><button type="button" class="card-link" onClick={() => show(rule)}>Rule</button></header>
      <div class="coach-text"><p><Rich text={quote(db.value!, l)} /></p>{l.tap && <p class="ask">{l.tap}</p>}{t.play.said.value && <p class="said" role="alert">{t.play.said.value}</p>}</div>
      <footer><Btn kind="plain" onClick={hush}>Stop the lessons</Btn><Btn kind="main" onClick={() => goOn(t)}>Go on</Btn></footer>
    </div>
  );
}

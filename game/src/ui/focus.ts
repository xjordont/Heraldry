// Keeps the keyboard's focus somewhere. What is pressed often goes away with its own press: the next screen comes, or the next question. The browser
// then drops the focus on the page as a whole, a keyboard starts again from the top, and a screen reader is told nothing. So the heading of a new screen
// takes the focus, which also says it aloud. Within a screen, what stands nearest to the lost control takes it. A battle has a place of its own for it.
import { effect } from '@preact/signals';
import { route } from './route.ts';

const CAN = 'button:not([disabled]):not([tabindex="-1"]), a[href], input:not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]';
/** What holds a part of the page together: nobody is sent out of it to a neighbour that has nothing to do with it. */
const EDGE = 'main, .scroll, .page, .page-foot, .muster, .codex-side, dialog, .battle, #app, body';
let place: (() => HTMLElement | null) | null = null;
/** The last control that had the focus, and where it stood in each part of the page around it. */
let last: HTMLElement | null = null, chain: { el: Element; at: number }[] = [];
/** Nobody has touched the page yet: the browser's own beginning is right then. */
let used = false;
/** A new screen has come, and its heading has not had the focus yet. */
let due = false, screen = '', set: HTMLElement | null = null;

const gone = (e: Element | null): boolean => !e || e === document.body || e === document.documentElement || !e.isConnected || !!e.closest('[inert]') || e.matches(':disabled');
const seen = (e: Element): boolean => e.getClientRects().length > 0 && !e.closest('[inert]') && getComputedStyle(e).visibility !== 'hidden';
/** Gives an element the focus without moving the page. A place that is no control can be reached this way, and not with Tab. */
function give(e: HTMLElement | null | undefined): boolean {
  if (!e) return false;
  if (!e.matches(CAN) && !e.hasAttribute('tabindex')) e.tabIndex = -1;
  e.focus({ preventScroll: true });
  if (document.activeElement !== e) return false;
  set = e;
  return true;
}
/** The heading that says what this screen is. In the Codex it is the one that was asked for. */
function head(): HTMLElement | null {
  const r = route.peek(), text = r.name === 'codex' && r.arg ? document.querySelector('.codex-text') : null;
  if (text) { const at = document.getElementById(r.arg), h = at && (/^H\d$/.test(at.tagName) ? at : at.querySelector<HTMLElement>('h1, h2, h3, h4')); return h ?? (at && text.contains(at) ? at : null) ?? text.querySelector<HTMLElement>('h1, h2, h3') ?? (text as HTMLElement); }
  return document.querySelector<HTMLElement>('.maker-head h2') ?? document.querySelector<HTMLElement>('h1');
}
const name = (): string => { const r = route.peek(); return [r.name, r.name === 'codex' ? r.arg : '', document.querySelector('h1')?.textContent, document.querySelector('.maker-head h2')?.textContent].join('|'); };
/** What stands where the lost control stood, in the smallest part of the page that is still there. */
function near(): HTMLElement | null {
  for (const { el, at } of chain) {
    if (!el.isConnected || el.closest('[inert]')) continue;
    if (el.matches(EDGE)) return null;
    const l = [...el.querySelectorAll<HTMLElement>(CAN)].filter(seen);
    if (l.length) return l[Math.min(at, l.length - 1)];
  }
  return null;
}
function look(): void {
  if (!used) return;
  const dialog = [...document.querySelectorAll<HTMLElement>('dialog[open]')].at(-1), here = document.activeElement, lost = gone(here);
  if (dialog) { if (lost && last) { const n = near(); give((n && dialog.contains(n) ? n : null) ?? dialog.querySelector<HTMLElement>('.sheet-body') ?? dialog); } return; }
  if (place) { screen = ''; due = false; if (lost && last) give(place()); return; }
  const now = name();
  if (now !== screen) { due = true; screen = now; }
  if (due) { if (give(head())) due = false; return; }
  if (lost && last) give(near() ?? head());
}
/** The battle says where the focus belongs. Returns what ends that. */
export function keepIn(f: () => HTMLElement | null): () => void { place = f; return () => { if (place === f) place = null; }; }
/** Something new is asked. The focus goes to it when it is lost, or still where this file has put it. `must`: from anywhere else as well, but never out of a dialog or a field. */
export function arrive(must: boolean): void {
  const here = document.activeElement;
  if (!used || !place || document.querySelector('dialog[open]') || here?.matches('input, textarea')) return;
  if (gone(here) || here === set || must) { const to = place(); if (to && !(must && here !== to && to.contains(here))) give(to); }
}
export function watchFocus(root: HTMLElement): void {
  const touched = (): void => { if (!used) { used = true; screen = name(); } };
  for (const e of ['keydown', 'pointerdown', 'click'] as const) addEventListener(e, touched, { capture: true });
  // A press on nothing takes the focus away on purpose.
  addEventListener('pointerdown', (e) => { if (!(e.target as Element).closest?.(`${CAN}, [tabindex]`)) last = null; }, { capture: true });
  document.addEventListener('focusin', (e) => {
    const t = e.target as HTMLElement;
    if (t !== set) set = null;
    last = t; chain = [];
    for (let x = t.parentElement; x && x !== document.body; x = x.parentElement) { chain.push({ el: x, at: x.matches(EDGE) ? 0 : Math.max(0, [...x.querySelectorAll(CAN)].filter(seen).indexOf(t)) }); if (x.matches(EDGE)) break; }
  });
  // A part that is made inert or hidden loses the focus only at the next paint, and says so with this.
  document.addEventListener('focusout', (e) => { if (!e.relatedTarget) queueMicrotask(() => { if (last && gone(document.activeElement) && (gone(last) || !seen(last))) look(); }); });
  new MutationObserver(look).observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['inert', 'disabled', 'style'] });
  // The page that a step leads to may be drawn already, or come later.
  effect(() => { void route.value; queueMicrotask(look); });
}

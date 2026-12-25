// Sound for the screens: one box for the whole game, awake from the first tap, and as loud as the settings say.
import { effect } from '@preact/signals';
import { createSound, type Cue, type SoundBox } from '../audio/index.ts';
import type { Ev } from '../engine/types.ts';
import { route } from './route.ts';
import { settings } from './settings.ts';

let box: SoundBox | null = null;
export const sound = (c: Cue): void => box?.play(c);
/** What the page adds to the sounds of the board. */
export function soundOf(e: Ev): void {
  if (e.t === 'coins' && e.side === 0 && e.n > 0) sound('coin');
  else if (e.t === 'game.over') sound(e.winner === 0 ? 'win' : e.winner === 1 ? 'lose' : 'bells');
}
export function startSound(): void {
  const { volume, mute } = settings.peek();
  box = createSound({ volume, mute });
  effect(() => { const s = settings.value; box!.set({ volume: s.volume, mute: s.mute }); });
  const wake = (): void => { void box!.wake(); };
  // Browsers let sound begin only in answer to the player, and phones may take it away again.
  addEventListener('pointerdown', wake, { passive: true, capture: true });
  addEventListener('keydown', wake, { capture: true });
  let was = route.peek().name + route.peek().arg;
  effect(() => { const r = route.value, now = r.name + r.arg; if (now !== was) { was = now; sound('page'); } });
}

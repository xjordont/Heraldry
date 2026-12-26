// The player's own settings. They apply to the page at once and are kept by src/save, with a copy in localStorage so that the
// first paint already has the right text size.
import { computed, effect, signal } from '@preact/signals';
import type { Orders } from './orders.ts';

export interface Settings {
  /** How fast events are shown. */
  speed: 'normal' | 'fast' | 'instant';
  /** Text size, in percent. */
  text: 100 | 112 | 125 | 150;
  contrast: 'auto' | 'on' | 'off';
  /** Reduced motion. */
  still: 'auto' | 'on' | 'off';
  /** Phones: which thumb reaches the main buttons. */
  hand: 'right' | 'left';
  volume: number;
  mute: boolean;
  /** Confirm each action, or let a second tap on the same thing be enough. */
  confirm: 'button' | 'once';
  /** Show the book's words when a Monster wakes, a Boss arrives, or the weather turns. */
  voice: boolean;
  /** Keep the list of legal targets in view beside the map. */
  list: boolean;
  /** A merciful rival spares a Hero who is Knocked Out (section 19 of the brief). */
  mercy: boolean;
  /** Standing orders that new Heroes start with. */
  orders?: Orders;
  /** One game has been finished: Learn to Play is no longer first. */
  taught: boolean;
}
export const DEFAULTS: Settings = { speed: 'normal', text: 100, contrast: 'auto', still: 'auto', hand: 'right', volume: 0.6, mute: false, confirm: 'once', voice: true, list: false, mercy: false, taught: false };

/** Reads settings from any older or damaged copy: what it does not know, it takes from the defaults. */
export function cleanSettings(x: unknown): Settings {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, pick = <T,>(k: string, ok: readonly T[], d: T): T => (ok.includes(o[k] as T) ? (o[k] as T) : d);
  const d = DEFAULTS, bool = (k: 'mute' | 'voice' | 'list' | 'mercy' | 'taught'): boolean => (typeof o[k] === 'boolean' ? (o[k] as boolean) : d[k]);
  return {
    speed: pick('speed', ['normal', 'fast', 'instant'] as const, d.speed), text: pick('text', [100, 112, 125, 150] as const, d.text),
    contrast: pick('contrast', ['auto', 'on', 'off'] as const, d.contrast), still: pick('still', ['auto', 'on', 'off'] as const, d.still), hand: pick('hand', ['right', 'left'] as const, d.hand),
    volume: typeof o.volume === 'number' && o.volume >= 0 && o.volume <= 1 ? o.volume : d.volume, confirm: pick('confirm', ['button', 'once'] as const, d.confirm),
    mute: bool('mute'), voice: bool('voice'), list: bool('list'), mercy: bool('mercy'), taught: bool('taught'),
    ...(o.orders && typeof o.orders === 'object' ? { orders: o.orders as Orders } : {}),
  };
}
const KEY = 'heraldry.settings';
function early(): Settings { try { return cleanSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return { ...DEFAULTS }; } }
export const settings = signal<Settings>(early());
export const set = (x: Partial<Settings>): void => { settings.value = { ...settings.peek(), ...x }; };

const media = (q: string): { value: boolean } => {
  const m = typeof matchMedia === 'function' ? matchMedia(q) : null, s = signal(!!m?.matches);
  m?.addEventListener('change', (e) => { s.value = e.matches; });
  return s;
};
const wantsStill = media('(prefers-reduced-motion: reduce)'), wantsMore = media('(prefers-contrast: more)');
export const still = computed(() => (settings.value.still === 'auto' ? wantsStill.value : settings.value.still === 'on'));
export const contrast = computed(() => (settings.value.contrast === 'auto' ? wantsMore.value : settings.value.contrast === 'on'));
/** Phones held upright: the action bar is a sheet, and the party runs along the bottom. */
export const narrow = media('(max-width: 899px)');
/** Milliseconds are multiplied by this. 0: at once. */

/** Writes the settings onto the page, and keeps them. `keep` also hands them to the save store. */
export function applySettings(keep?: (s: Settings) => void): void {
  effect(() => {
    const s = settings.value, d = document.documentElement;
    d.style.setProperty('--zoom', String(s.text / 100));
    d.dataset.contrast = contrast.value ? 'more' : 'normal';
    d.dataset.still = still.value ? 'yes' : 'no';
    d.dataset.hand = s.hand;
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* the store keeps them */ }
    keep?.(s);
  });
}

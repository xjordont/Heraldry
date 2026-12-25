// Fingers, mouse, wheel, and keys. It only says what was done where; index.ts decides what that means.
import type { Tap } from './types.ts';

export interface Hands {
  /** The map moves under the finger, in CSS pixels. */
  pan(dx: number, dy: number): void;
  /** Two fingers or the wheel: `f` times as large, about (x, y). */
  zoom(f: number, x: number, y: number): void;
  /** Fingers or wheel at rest again. `vx`, `vy`: speed at release, CSS pixels a millisecond. */
  settle(vx: number, vy: number): void;
  /** True when somebody used it. */
  tap(x: number, y: number, by: Tap['by']): boolean;
  double(x: number, y: number, by: Tap['by']): void;
  hover(x: number, y: number): void;
  leave(): void;
  key(e: KeyboardEvent): boolean;
  /** Down on the small map, if it is there: the drag then belongs to it. */
  grab(x: number, y: number): boolean;
  drag(x: number, y: number): void;
}
const DOUBLE = 320, NEAR = 32;

export function listen(el: HTMLCanvasElement, h: Hands): () => void {
  const on = new Map<number, { x: number; y: number }>(), stop = new AbortController(), opt = { signal: stop.signal } as const;
  let moved = false, pinched = false, mini = false, sx = 0, sy = 0, vx = 0, vy = 0, at = 0, last = { t: -1e9, x: 0, y: 0 }, wheel: ReturnType<typeof setTimeout> | undefined;
  const spot = (e: MouseEvent): [number, number] => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const by = (e: PointerEvent): Tap['by'] => (e.pointerType === 'touch' ? 'touch' : e.pointerType === 'pen' ? 'pen' : 'mouse');
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0 && e.button !== 1) return; const [x, y] = spot(e); el.setPointerCapture?.(e.pointerId); on.set(e.pointerId, { x, y });
    if (on.size === 1) { moved = pinched = false; sx = x; sy = y; vx = vy = 0; at = e.timeStamp; mini = h.grab(x, y); } else pinched = moved = true;
  }, opt);
  el.addEventListener('pointermove', (e) => {
    const p = on.get(e.pointerId), [x, y] = spot(e); if (!p) { if (e.pointerType === 'mouse' && !on.size) h.hover(x, y); return; }
    if (mini) { h.drag(x, y); p.x = x; p.y = y; return; }
    if (on.size === 1) {
      if (!moved && Math.hypot(x - sx, y - sy) < (e.pointerType === 'touch' ? 9 : 5)) return;
      const dx = x - p.x, dy = y - p.y, dt = Math.max(1, e.timeStamp - at); moved = true; at = e.timeStamp; vx = vx * 0.6 + (dx / dt) * 0.4; vy = vy * 0.6 + (dy / dt) * 0.4; p.x = x; p.y = y; h.pan(dx, dy); return;
    }
    const [a, b] = [...on.values()]; if (p !== a && p !== b) { p.x = x; p.y = y; return; }
    const d0 = Math.hypot(a.x - b.x, a.y - b.y), mx0 = (a.x + b.x) / 2, my0 = (a.y + b.y) / 2; p.x = x; p.y = y; const d1 = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    h.pan(mx - mx0, my - my0); if (d0 > 8 && d1 > 8) h.zoom(d1 / d0, mx, my);
  }, opt);
  const up = (e: PointerEvent, cancelled: boolean): void => {
    const p = on.get(e.pointerId); if (!p) return; on.delete(e.pointerId);
    if (on.size) { vx = vy = 0; return; } if (mini) { mini = false; h.settle(0, 0); return; }
    if (moved) { const still = e.timeStamp - at > 80 || pinched || cancelled; h.settle(still ? 0 : vx, still ? 0 : vy); return; } if (cancelled) return;
    const [x, y] = spot(e), near = Math.hypot(x - last.x, y - last.y) < NEAR && e.timeStamp - last.t < DOUBLE; if (near) { last.t = -1e9; h.double(x, y, by(e)); return; }
    last = { t: h.tap(x, y, by(e)) ? -1e9 : e.timeStamp, x, y };
  };
  el.addEventListener('pointerup', (e) => up(e, false), opt); el.addEventListener('pointercancel', (e) => up(e, true), opt);
  el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !on.size) h.leave(); }, opt);
  el.addEventListener('wheel', (e) => {
    e.preventDefault(); const [x, y] = spot(e), unit = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? 400 : 1, d = Math.max(-240, Math.min(240, e.deltaY * unit)); h.zoom(Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0022)), x, y);
    clearTimeout(wheel); wheel = setTimeout(() => h.settle(0, 0), 140);
  }, { passive: false, signal: stop.signal });
  // iOS would otherwise zoom the page with two fingers.
  for (const t of ['gesturestart', 'gesturechange']) el.addEventListener(t, (e) => e.preventDefault(), opt);
  el.addEventListener('keydown', (e) => { if (!e.altKey && !e.metaKey && !e.ctrlKey && h.key(e)) e.preventDefault(); }, opt);
  return () => { stop.abort(); clearTimeout(wheel); };
}

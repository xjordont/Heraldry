// The board alone, with invented battles: tools/board-demo.ts builds it to dist/board-demo.html. Buttons cover every overlay
// and the playback, and window.demo drives it from a test.
import type { MapData, Sq, State } from '../../engine/types.ts';
import { art, artFor, crop } from '../../ui/assets.ts';
import { createBoard } from '../index.ts';
import type { ArtSource, Overlays, Speed, Tap } from '../index.ts';
import { battle, events, feats } from './scenes.ts';

const raw = JSON.parse(document.getElementById('maps')!.textContent!) as MapData[], maps = raw.map((m) => ({ ...m, type: Uint8Array.from(m.type), tags: Uint16Array.from(m.tags), elev: Int8Array.from(m.elev), feat: Int16Array.from(m.feat) }));
const pictures: ArtSource = { entry: artFor, crop, load: art }, log = document.getElementById('log')!, host = document.getElementById('host')!;
let state: State = battle(maps[0]), pick = 1;
const board = createBoard(host, { art: pictures, onTap: tap, onCursor: (t) => say(t, 'Cursor'), onEvent: (e, i) => { log.textContent = `${i + 1}. ${e.t}${e.u !== undefined ? ` ${state.units[e.u]?.name ?? ''}` : ''}`; } });

function say(t: Tap, how: string): void { const u = state.units.find((x) => x.id === t.unit), x = t.sq % state.map.w, y = (t.sq / state.map.w) | 0; log.textContent = `${how}: ${u ? u.name : `square ${x + 1}, ${y + 1}`}`; }
function tap(t: Tap): boolean { say(t, 'Tap'); if (t.unit < 0) return false; pick = t.unit; board.setOverlay('select', pick); return true; }
/** Squares in reach by a plain flood: 1" for each square, 2" over Difficult Terrain. The demo knows no more of the rules. */
function flood(from: Sq, max: number): Int16Array {
  const { w, h, type, tags } = state.map, cost = new Int16Array(w * h).fill(-1), q = [from]; cost[from] = 0; const busy = new Set(state.units.filter((u) => u.at === 'in' && u.sz < 2).map((u) => u.sq));
  for (let i = 0; i < q.length; i++) { const s = q[i], x = s % w, y = (s / w) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const X = x + a, Y = y + b, n = Y * w + X; if (X < 0 || Y < 0 || X >= w || Y >= h || type[n] > 1 || busy.has(n)) continue; const c = cost[s] + (tags[n] & 2 ? 4 : 2); if (c <= max && (cost[n] < 0 || c < cost[n])) { cost[n] = c; q.push(n); } } }
  return cost;
}
const disc = (c: Sq, r: number): Sq[] => { const { w, h } = state.map, out: Sq[] = [], x = c % w, y = (c / w) | 0; for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) if (Math.hypot(i - x, j - y) <= r + 0.3) out.push(j * w + i); return out; };
const me = (): State['units'][number] => state.units.find((u) => u.id === pick) ?? state.units[1];
const foes = (): State['units'] => { const { w } = state.map, a = me(), d = (u: State['units'][number]): number => Math.hypot((u.sq % w) - (a.sq % w), ((u.sq / w) | 0) - ((a.sq / w) | 0)); return state.units.filter((u) => u.side !== a.side && u.at === 'in').sort((x, y) => d(x) - d(y)); };
const SHOW: { [K in keyof Overlays]?: () => Overlays[K] } = {
  reach: () => ({ cost: flood(me().sq, 12), max: 12, steps: [6, 12] }),
  path: () => { const { w } = state.map, cost = flood(me().sq, 12); let best = me().sq; cost.forEach((c, s) => { if (c === 12 && (best === me().sq || (s % 7) > (best % 7))) best = s; }); const cells = [best]; for (let s = best; cost[s] > 0;) { let n = s; for (const d of [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1]) if (cost[s + d] >= 0 && cost[s + d] < cost[n]) n = s + d; if (n === s) break; cells.unshift(n); s = n; } return { cells, cost: '6", 2 AP', bad: [Math.min(3, cells.length - 2)] }; },
  range: () => ({ cells: disc(me().sq, 6), label: '6"' }),
  los: () => { const f = foes(), n = f.length; return [{ from: pick, to: f[n >> 1].id }, { from: pick, to: f[Math.floor(n * 0.7)].id, cover: true }, { from: pick, to: f[n - 1].id, blocked: true }]; },
  cover: () => ({ units: foes().slice(1, 4).map((u) => u.id) }),
  area: () => { const cells = disc(foes()[1].sq, 3), units = state.units.filter((u) => u.at === 'in' && cells.includes(u.sq)).map((u) => u.id); return { cells, from: foes()[1].sq, units, label: `Fireball: ${units.length}` }; },
  threat: () => { const f = foes(), n = f.length; return [0, n >> 2, n >> 1, (n * 3) >> 2, n - 1].map((i) => ({ from: f[i].id, to: pick })); },
  targets: () => { const f = foes().filter((_, i) => i % 4 === 0); return { units: f.slice(0, 6).map((u) => u.id), picked: [f[0].id], cells: disc(me().sq, 1).filter((s) => state.map.type[s] < 2) }; },
  forbid: () => ({ units: foes().slice(6, 8).map((u) => u.id), cells: disc(foes()[4].sq, 2) }),
  deploy: () => ({ yours: state.map.zones.A ?? [], rival: state.map.zones.B ?? [] }),
  exits: () => Object.entries(state.map.zones).filter(([k]) => /^x|exit/.test(k)).map(([, cells]) => ({ cells: cells.filter((s) => { const w = state.map.w, x = s % w, y = (s / w) | 0; return y === 0 || y === state.map.h - 1 || ((x === 0 || x === w - 1) && y > 12 && y < 24); }) })),
  areas: () => [{ cells: disc(Math.floor(state.map.h / 2) * state.map.w + Math.floor(state.map.w / 2), 3), label: 'Objective area' }],
  marks: () => Object.entries(state.map.marks).slice(0, 8).map(([text, [sq]]) => ({ sq, text })),
};
const on = new Set<string>();
const demo = {
  board, maps: maps.map((m) => m.id), show: SHOW,
  load(id: string, o: { heroes?: number; monsters?: number; rival?: boolean; close?: boolean; seed?: number } = {}): void { const m = maps.find((x) => x.id === id) ?? maps[0]; board.skip(); board.clearOverlays(); on.clear(); state = battle(m, o.seed ?? 1, o.heroes ?? 4, o.monsters ?? 24, o); pick = 1; board.follow(true); board.setState(state); sel.value = m.id; },
  overlay(name: keyof Overlays, yes = true): void { if (yes && SHOW[name]) board.setOverlay(name, SHOW[name]!() as never); else board.setOverlay(name, null); },
  play(speed: Speed = 'normal', scene = events): Promise<void> { const p = scene(state); board.follow(true); return board.play(p.events, { speed, after: p.after }).then(() => { state = p.after; }); },
  feats(speed: Speed = 'normal'): Promise<void> { return demo.play(speed, feats); },
  /** Drags the map back and forth for `n` frames, as a finger would. Times in milliseconds. */
  async pan(n = 240): Promise<{ every: number; p95: number; draw: number; drawP95: number; late: number }> {
    const el = document.querySelector('canvas')!, r = el.getBoundingClientRect(), send = (t: string, x: number, y: number): void => { el.dispatchEvent(new PointerEvent(t, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: true })); };
    el.setPointerCapture = () => {}; const cx = r.left + r.width / 2, cy = r.top + r.height / 2, gaps: number[] = []; send('pointerdown', cx, cy); let last = await new Promise<number>(requestAnimationFrame);
    for (let i = 1; i <= n; i++) { send('pointermove', cx + Math.sin(i / 18) * r.width * 0.4, cy + Math.sin(i / 27) * r.height * 0.4); const t = await new Promise<number>(requestAnimationFrame); gaps.push(t - last); last = t; }
    send('pointerup', cx, cy); const sort = (a: number[]): number[] => [...a].sort((x, y) => x - y), g = sort(gaps), d = sort(board.stats().draw.slice(-n)), at = (a: number[], q: number): number => +(a[Math.min(a.length - 1, Math.floor(a.length * q))] ?? 0).toFixed(1);
    return { every: +(gaps.reduce((x, y) => x + y, 0) / n).toFixed(1), p95: at(g, 0.95), draw: at(d, 0.5), drawP95: at(d, 0.95), late: gaps.filter((x) => x > 25).length };
  },
  get state(): State { return state; },
  select(id: number): void { pick = id; board.setOverlay('select', id); },
};
(window as unknown as { demo: typeof demo }).demo = demo;

const bar = document.getElementById('bar')!, add = (text: string, f: (b: HTMLButtonElement) => void): void => { const b = document.createElement('button'); b.textContent = text; b.onclick = () => f(b); bar.append(b); }, sel = document.createElement('select');
sel.setAttribute('aria-label', 'Map'); for (const m of maps) sel.append(new Option(m.id, m.id)); sel.onchange = () => demo.load(sel.value); bar.append(sel);
add('Whole map', () => board.fit()); add('Selected', () => board.center(pick, 36)); add('Play', () => void demo.play()); add('Feats', () => void demo.feats()); add('Fast', () => void demo.play('fast')); add('Skip', () => board.skip());
for (const n of Object.keys(SHOW) as (keyof Overlays)[]) add(n, (b) => { const yes = !on.has(n); if (yes) on.add(n); else on.delete(n); b.setAttribute('aria-pressed', String(yes)); demo.overlay(n, yes); });
demo.load(maps[0].id);

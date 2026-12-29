// The board: a Canvas 2D map with pieces, overlays, and the strokes of a fight. See README.md. It has no interface of its own
// and knows no rules: the game tells it what to show.
import { T_BLOCKING } from '../engine/types.ts';
import type { Ev, Obj, Sq, State, Uid, Unit } from '../engine/types.ts';
import { exitRuns, exitSign } from './signs.ts';
import { Camera, chase, density, signAt, MARGIN, survey, ZOOM_CHOOSE, ZOOM_TAP } from './camera.ts';
import type { Spot } from './camera.ts';
import { ground } from './cells.ts';
import type { Ground } from './cells.ts';
import { banner, over, pose, speak, splash, still as frozen, under } from './effects.ts';
import type { Box as Patch, Placed, Pose } from './effects.ts';
import { listen } from './input.ts';
import { cellPath, darkness, drawObject, drawToken, heaps, Patterns } from './objects.ts';
import { BETWEEN, compile, OVER, UNDER, zoneLayer } from './overlays.ts';
import type { Compiled, Name, Pad } from './overlays.ts';
import { checkSize, dropCanvas, haloText, INK, LABEL, makeCanvas, NAME, PAPER } from './pen.ts';
import type { G2, Pt } from './pen.ts';
import { drawBadges, drawPiece, hexagon, labelsOf, lookKey, lookOf, PortraitStore, shortsOf, roomOf, SIDE_OF, slabOf, Sprites, tagsOf, drawGrave, graves, tag, nameAt } from './pieces.ts';
import { choreograph, PACE } from './play.ts';
import type { Score } from './play.ts';
import { drawSheet, lodOf, sheet } from './terrain.ts';
import type { Sheet } from './terrain.ts';
import { Tiles } from './tiles.ts';
import type { Board, BoardOptions, BoardStats, CameraView, OverlayName, Overlays, PlayOptions, Speed, Tap } from './types.ts';

export type { ArtSource, Board, BoardOptions, BoardStats, CameraView, LosLine, OverlayName, Overlays, PlayOptions, Sound, Speed, Tap } from './types.ts';
export { choreograph } from './play.ts';

/** Squares round the board that a picture of the whole scene includes: the frame, and what sticks out over it. */
const RIM = 2;
/** CSS pixels a square from which on a piece shows its picture (`small` in pieces.ts). */
const FACES = 28;
interface Act { events: readonly Ev[]; o: PlayOptions; done: () => void }
interface Run { act: Act; score: Score; t: number; next: number; mark: number; sound: number; look: number }
type Box = [number, number, number, number];

export function createBoard(host: HTMLElement, options: BoardOptions = {}): Board {
  let o: BoardOptions = { ...options }, dead = false;
  const win = host.ownerDocument.defaultView!, still = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const calm = (): boolean => o.reducedMotion ?? still?.matches ?? false;
  const own = host instanceof win.HTMLCanvasElement, el = (own ? host : host.ownerDocument.createElement('canvas')) as HTMLCanvasElement;
  if (!own) { if (win.getComputedStyle(host).position === 'static') host.style.position = 'relative'; Object.assign(el.style, { position: 'absolute', left: '0', top: '0', display: 'block' }); host.append(el); }
  el.style.touchAction = 'none'; el.style.userSelect = 'none'; el.style.setProperty('-webkit-user-select', 'none'); el.style.setProperty('-webkit-tap-highlight-color', 'transparent'); el.tabIndex = 0;
  el.setAttribute('role', 'application'); el.setAttribute('aria-label', o.name ?? 'Battle map');
  const g = el.getContext('2d', { alpha: false })!;

  const cam = new Camera(), pats = new Patterns(), sprites = new Sprites(); let store = new PortraitStore(o.art, () => { sprites.clear(); touch(); });
  let state: State | null = null, waiting: State | null = null, land: Ground | null = null, tiles: Tiles | null = null, plates: Tiles | null = null, sheets: (Sheet | null)[] = [null, null, null, null];
  const units = new Map<Uid, Unit>(); let groups: State['groups'] = [], objs: Obj[] = [];
  let labels = new Map<Uid, string>(), shorts = new Map<Uid, string>(), tags = new Map<Uid, string[]>(), zones: ReturnType<typeof zoneLayer> | null = null, dark: { a: Path2D | null; b: Path2D | null } = { a: null, b: null };
  const lays = new Map<OverlayName, Compiled>(), data: Partial<Overlays> = {};
  let k = 20, prev = 0, dirty = false, raf = 0, cursor = -1, hover = -2, lastSeen = '', taken = false, firm = false, moving = false, idle: ReturnType<typeof setTimeout> | undefined;
  let tween: { from: Spot; to: Spot; t0: number; ms: number } | null = null, glide: { vx: number; vy: number; t: number } | null = null;
  const queue: Act[] = []; let run: Run | null = null, clock = 0, speed: Speed = 'normal';
  const poses = new Map<Uid, Pose>(), left = new Map<Uid, { x: number; y: number; r: number }>(), times: number[] = []; let frames = 0;
  const now = (): number => win.performance.now();

  /* ------------------------------------------------------------ state */

  const boxOf = (u: Unit): Box => { const w = state!.map.w, n = SIDE_OF[u.sz], x = u.sq % w, y = (u.sq / w) | 0; return [x, y, x + n, y + n]; };
  const cellBox = (cells: readonly Sq[]): Box => { const w = state!.map.w, b: Box = [1e9, 1e9, -1, -1]; for (const s of cells) { const x = s % w, y = (s / w) | 0; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x + 1); b[3] = Math.max(b[3], y + 1); } return b; };
  const boxAt = (at: Uid | { sq: Sq }): Box | null => { if (!state) return null; if (typeof at === 'number') { const u = units.get(at); return u && u.sq >= 0 ? boxOf(u) : null; } return at.sq >= 0 ? cellBox([at.sq]) : null; };
  const paint = (c: G2, K: number, x0: number, y0: number, x1: number, y1: number): void => { if (!land) return; const i = lodOf(K), s = (sheets[i] ??= sheet(land, i)); drawSheet(c, s, K, x0, y0, x1, y1); };

  /** Ground, Zones, objects, and Darkness from a state. Only squares that changed are drawn again. */
  function world(s: State): void {
    const old = land, same = !!old && !!state && state.map.id === s.map.id && old.w === s.map.w && old.h === s.map.h;
    if (!same || state!.terrKey !== s.terrKey || state!.patches !== s.patches) {
      const next = ground(s.map, s.patches), cells: Sq[] = []; if (same) for (let i = 0; i < next.type.length; i++) if (next.type[i] !== old!.type[i] || next.tags[i] !== old!.tags[i] || next.elev[i] !== old!.elev[i] || next.kind[i] !== old!.kind[i]) cells.push(i);
      if (!same || cells.length) {
        land = next; sheets = [null, null, null, null]; const w = s.map.w, h = s.map.h;
        if (!same) { tiles?.clear(); const room = Math.max(24, Math.min(64, Math.ceil((el.width * el.height) / (512 * 512)) * 3 + 8)); tiles = new Tiles(w, h, room, paint); plates?.clear(); plates = new Tiles(w + 2 * RIM, h + 2 * RIM, room, scene); cam.w = w; cam.h = h; }
        else { state = s; const b = cellBox(cells); tiles!.dirty([b[0] - 2, b[1] - 2, b[2] + 2, b[3] + 2]); }
      }
    }
    const fresh = !same; state = s; labels = labelsOf(s.units); shorts = shortsOf(s.units.filter((u) => u.at === 'in')); tags = tagsOf(s.units); zones = s.zones.some((z) => z.cells.length) ? zoneLayer(s, rock) : null; objs = s.objs.map((x) => ({ ...x })); dim();
    for (const n of Object.keys(data) as OverlayName[]) if (fresh) relay(n);
  }
  /** Where the words of the present events were put, so that they stay there. */
  let spoken: Placed = new WeakMap();
  const rock = (sq: Sq): boolean => land?.type[sq] === T_BLOCKING;
  /** Darkness lies on open ground. Rock looks the same lit or not, so that the lit floor is the bright shape. */
  function dim(): void { if (!state) return; const d = data.dark ? { cells: data.dark.cells, magical: data.dark.magical ?? [] } : darkness(state), w = state.map.w, a = d.cells.filter((c) => !rock(c)), b = d.magical.filter((c) => !rock(c)); dark = { a: a.length ? cellPath(a, w) : null, b: b.length ? cellPath(b, w) : null }; }
  function show(s: State): void {
    const first = !state || state.map.id !== s.map.id; world(s); units.clear(); for (const u of s.units) units.set(u.id, { ...u }); groups = s.groups.map((x) => ({ ...x })); left.clear();
    if (first) { cam.set({ x: s.map.w / 2, y: s.map.h / 2, px: cam.fitPx }); rest(); } touch();
  }
  function relay<K extends OverlayName>(n: K): void { const d = data[n]; if (d === undefined || !state) lays.delete(n); else lays.set(n, compile(n, d as Overlays[K], state.map.w, state.map.h)); }

  /* ------------------------------------------------------------ camera */

  /** The camera stands still: squares become whole pixels again. */
  function rest(): void { moving = false; const px = cam.snap(cam.px); if (px !== cam.px) cam.set({ x: cam.x, y: cam.y, px }); cam.px = px; retile(Math.max(1, Math.round(px * cam.d))); wake(); tell(); }
  function retile(K: number): void { if (K !== k) { if (tiles?.has(k)) prev = k; k = K; } }
  function tell(): void { const v = view(), key = `${v.x.toFixed(2)},${v.y.toFixed(2)},${v.px.toFixed(2)},${v.taken}`; if (key !== lastSeen) { lastSeen = key; o.onCamera?.(v); } }
  const view = (): CameraView => ({ x: cam.x, y: cam.y, px: cam.px, taken, still: !tween && !glide });
  function go(to: Spot, animate = true, ms = 280): void {
    if (!Camera.real(to)) return; home = 0;
    const s = cam.clamp({ ...to, px: cam.snap(cam.clampPx(to.px)) }); glide = null;
    if (Math.abs(s.x - cam.x) < 0.02 && Math.abs(s.y - cam.y) < 0.02 && Math.abs(s.px - cam.px) < 0.01) { const half = !!tween; tween = null; if (half) rest(); return; }
    if (!animate || calm()) { tween = null; cam.set(s); rest(); return; }
    tween = { from: { x: cam.x, y: cam.y, px: cam.px }, to: s, t0: now(), ms }; wake();
  }
  function hold(): void { home = 0; if (!taken) { taken = true; } tween = null; glide = null; }

  /** The view gets another size, or something covers another part of it, and the picture stays where it is on the screen: nothing slips away under a finger. `f` makes the change. */
  function steady(f: () => void): void {
    const [mx, my] = cam.mid; f(); const [nx, ny] = cam.mid, move = (s: Spot): Spot => ({ x: s.x + (nx - mx) / s.px, y: s.y + (ny - my) / s.px, px: s.px });
    if (tween) tween = { ...tween, from: move(tween.from), to: move(tween.to) };
    // Under a square that is chosen it stays to the pixel, even where that shows more of the empty table than a view should: at the edge of the map the panel would push it away otherwise.
    const to = move(cam); if (firm) { cam.x = to.x; cam.y = to.y; } else cam.set(to);
  }
  function measure(): void {
    if (dead) return; const box = own ? el : host, w = Math.max(1, Math.round(box.clientWidth)), h = Math.max(1, Math.round(box.clientHeight)); if (w < 2 || h < 2) return;
    const d = density(w, h, win.devicePixelRatio), cw = Math.max(1, Math.floor(w * d)), ch = Math.max(1, Math.floor(h * d)); checkSize(cw, ch);
    const whole = !state || (!firm && Math.abs(cam.px - cam.snap(cam.fitPx)) < 0.02); if (el.width !== cw || el.height !== ch) { el.width = cw; el.height = ch; } if (!own) { el.style.width = `${w}px`; el.style.height = `${h}px`; }
    if (cam.d !== d) { sprites.clear(); pats.clear(); plates?.clear(); tiles?.clear(); } const size = (): void => { cam.vw = w; cam.vh = h; cam.d = d; }; if (state && !whole && w === cam.vw) steady(size); else { size(); if (state) cam.set(whole ? { x: cam.w / 2, y: cam.h / 2, px: cam.fitPx } : cam); } if (state) rest(); if (drawn) draw(); else wake();
  }

  /* ------------------------------------------------------------ playing */

  function apply(c: Score['changes'][number], act: Act): void {
    if (c.c === 'round') { for (const u of units.values()) { u.acted = false; u.acting = false; } return; }
    if (c.c === 'world') { if (act.o.after) { const s = act.o.after; world({ ...state!, terrKey: s.terrKey, patches: s.patches, zones: s.zones, objs: s.objs }); } return; }
    if (c.c === 'add') { units.set(c.unit.id, { ...c.unit, at: 'in' }); return; }
    if (c.c === 'awake') { const x = groups.find((y) => y.n === c.g); if (x) x.awake = true; return; }
    const u = units.get(c.u); if (!u) return;
    if (c.c === 'cond') { u.cond = u.cond.filter((x) => x.c !== (c.on?.c ?? c.off)); if (c.on) u.cond.push(c.on); return; }
    if (c.set.acting) for (const x of units.values()) x.acting = false; if (c.set.at && c.set.at !== 'in') { const s = seat(c.u); if (s) left.set(c.u, s); } Object.assign(u, c.set);
  }
  /** How long the present Monster Phase has played, at the normal speed, or null outside of one. */
  let spent: number | null = null;
  /** The zoom before the view drew back for a crowd, or 0. It lasts until the next look, the end of the phase, or until anybody else chooses the view. */
  let home = 0;
  /** What the view last went to while something plays. */
  let seen: Box | null = null;
  function begin(): void {
    while (!run && queue.length) {
      const act = queue.shift()!; if (!state) { act.done(); continue; }
      if (act.events.some((e) => e.t === 'phase' && e.k === 'monster')) spent = 0; else if (state.phase !== 'monster') spent = null; else spent ??= 0;
      const now0: State = { ...state, units: [...units.values()] }, score = choreograph(act.events, now0, { speed: act.o.speed ?? speed, reduced: calm(), ...(act.o.after ? { after: act.o.after } : {}), ...(spent !== null ? { spent } : {}) });
      run = { act, score, t: 0, next: 0, mark: 0, sound: 0, look: 0 }; clock = now(); left.clear(); advance(0); if (run && run.t >= run.score.length) end();
    }
    wake();
  }
  /** What the camera goes to, with whomever a blow has just struck: what is said of them has to be read first. Only where both have room at nearly this zoom. */
  function together(b: Box, r: Run, s: Score): Box {
    let all = b;
    for (const c of s.cues) if ((c.k === 'hit' || (c.k === 'word' && c.loud)) && c.t0 <= r.t && c.t1 > r.t + 150) { const x = boxAt(c.u); if (x) all = [Math.min(all[0], x[0]), Math.min(all[1], x[1]), Math.max(all[2], x[2]), Math.max(all[3], x[3])]; }
    return all !== b && cam.nudge(all, 2).px >= cam.px * 0.8 ? all : b;
  }
  function advance(dt: number): void {
    const r = run; if (!r) return; r.t += dt; const s = r.score;
    while (r.next < s.changes.length && s.changes[r.next].t <= r.t) apply(s.changes[r.next++], r.act);
    while (r.sound < s.sounds.length && s.sounds[r.sound].t <= r.t) { const x = s.sounds[r.sound++]; if (r.t - x.t < 200) o.onCue?.(x.s); }
    while (r.look < s.cues.length && s.cues[r.look].t0 <= r.t) { const c = s.cues[r.look++]; if (c.k !== 'look' || taken) continue; const b = cellBox(c.cells), to = tween?.to ?? null; seen = c.crowd ? null : b; const spot = c.crowd ? survey(cam, to, b) : chase(cam, to, together(b, r, s), home), back = c.crowd ? home || (to ?? cam).px : 0; if (spot) go(spot, true, Math.max(90, 240 * Math.min(1, s.pace))); home = back; }
    while (r.mark < s.marks.length && s.marks[r.mark] <= r.t) { const i = r.mark++, e = r.act.events[i]; if (home && !taken && e.t === 'phase' && e.k !== 'monster') { const c = tween?.to ?? cam; go({ x: c.x, y: c.y, px: home }, true, 240); } o.onEvent?.(r.act.events[i], i); if (run !== r) return; }
  }
  function end(): void { const r = run; if (!r) return; if (spent !== null && r.score.phase) spent += Math.max(0, Math.min(r.t, r.score.phase[1]) - r.score.phase[0]) / (PACE[r.act.o.speed ?? speed] || 1); r.t = r.score.length; advance(1e9); if (run !== r) return; run = null; poses.clear(); if (r.act.o.after) { if (!queue.length && !waiting) show(r.act.o.after); else if (state) world({ ...r.act.o.after }), units.clear(), r.act.o.after.units.forEach((u) => units.set(u.id, { ...u })), (groups = r.act.o.after.groups.map((x) => ({ ...x }))); } if (!queue.length && waiting) { const s = waiting; waiting = null; show(s); } touch(); r.act.done(); }

  /* ------------------------------------------------------------ drawing */

  function seat(u: Uid): { x: number; y: number; r: number } | null { const x = units.get(u); if (!x || x.at !== 'in' || x.sq < 0 || !state) return null; const n = SIDE_OF[x.sz], w = state.map.w, p = poses.get(u); return { x: p ? p.x : (x.sq % w) + n / 2, y: p ? p.y : ((x.sq / w) | 0) + n / 2, r: n / 2 }; }
  /** Something on the board changed, not only the view. */
  function touch(): void { plates?.dirty(); wake(); }
  // A browser that is short of time may give a page that shows no frames for a while. The battle goes on all the same.
  let beat = 0; const guard = setInterval(() => { if (run && !dead && win.document?.visibilityState !== 'hidden' && now() - beat > 900) { win.cancelAnimationFrame(raf); tick(now()); } }, 500); (guard as unknown as { unref?(): void }).unref?.();
  function wake(): void { dirty = true; if (!raf && !dead) raf = win.requestAnimationFrame(tick); }
  function tick(time: number): void {
    raf = 0; if (dead) return; beat = now(); const t = Math.max(time, 0); let again = false;
    if (run) { const dt = Math.min(64, Math.max(0, t - clock)); clock = t; advance(dt); if (run && run.t >= run.score.length) { end(); begin(); } again = !!run; }
    if (tween) { const f = Math.min(1, Math.max(0, (now() - tween.t0) / tween.ms)), e = f * f * (3 - 2 * f), a = tween.from, b = tween.to, px = a.px * (b.px / a.px) ** e, q = b.px === a.px ? e : (1 / px - 1 / a.px) / (1 / b.px - 1 / a.px); cam.px = px; cam.x = a.x + (b.x - a.x) * q; cam.y = a.y + (b.y - a.y) * q; moving = b.px !== a.px; if (f >= 1) { tween = null; cam.set(b); rest(); } again = true; } else if (glide) { const dt = Math.min(48, t - glide.t); glide.t = t; cam.set({ x: cam.x - (glide.vx * dt) / cam.px, y: cam.y - (glide.vy * dt) / cam.px, px: cam.px }); const f = 0.994 ** dt; glide.vx *= f; glide.vy *= f; if (Math.hypot(glide.vx, glide.vy) < 0.03) { glide = null; tell(); } again = true; }
    if (dirty || again) again = draw() || again;
    if (again) wake(); else ahead(90);
  }
  /** While nothing happens, the ground next to the view gets drawn for the next pan, and then pictures of the whole scene. */
  function ahead(wait = 30): void {
    clearTimeout(idle); idle = setTimeout(() => { if (dead || raf || moving || run || !tiles || !plates) return; const [ox, oy] = origin(cam.px * cam.d), W = el.width, H = el.height; if (tiles.ahead(k, ox, oy, W, H) || plates.ahead(k, ox + RIM * k, oy + RIM * k, W, H)) ahead(); else store.trim(); }, wait);
  }
  /** Device pixel of the board's top left corner, negated. */
  function origin(S: number): Pt { const [mx, my] = cam.mid; return [Math.round(cam.x * S - mx * cam.d), Math.round(cam.y * S - my * cam.d)]; }

  /** A canvas that shows something is drawn again at once when its size changes, or it would blink. The first picture waits for its frame. */
  let drawn = false;
  function draw(): boolean {
    drawn = true;
    dirty = false; const t0 = now(), d = cam.d, W = el.width, H = el.height, done = (more: boolean): boolean => { times.push(now() - t0); if (times.length > 240) times.shift(); frames++; return more; };
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; if (!state || !tiles || !plates) { g.fillStyle = PAPER; g.fillRect(0, 0, W, H); return done(false); }
    const S = cam.px * d; if (!run && !moving && !held && !glide && !tween) sideways(Math.max(1, Math.round(S)), d, W); if (moving && (S / k > 1.7 || S / k < 0.6)) retile(Math.max(1, Math.round(S)));
    const scale = moving ? S / k : 1, Q = k * scale, [ox, oy] = origin(Q), until = t0 + (moving ? 5 : 9); let more = false;
    // While only the view moves, the scene comes from pictures of it, which cost the same whatever lies on the board.
    if (!run && !moving) { const m = RIM * k, lack = plates.need(k, ox + m, oy + m, W, H); if (lack <= 2) { if (ox < -m || oy < -m || ox + W > cam.w * k + m || oy + H > cam.h * k + m) { g.fillStyle = PAPER; g.fillRect(0, 0, W, H); } g.imageSmoothingEnabled = false; plates.draw(g, k, ox + m, oy + m, W, H, 1, Infinity); g.imageSmoothingEnabled = true; names(d); ways(d); mini(d); g.setTransform(1, 0, 0, 1, 0, 0); return done(false); } }
    g.fillStyle = PAPER; g.fillRect(0, 0, W, H); g.imageSmoothingEnabled = scale !== 1; g.imageSmoothingQuality = 'low';
    const missing = tiles.draw(g, k, ox, oy, W, H, scale, until, prev && prev !== k ? prev : 0); if (missing) more = true; else if (!moving) prev = 0;
    g.imageSmoothingEnabled = true; compose(g, Q, scale, ox, oy, W, H, d); names(d); ways(d); mini(d); g.setTransform(1, 0, 0, 1, 0, 0); return done(more);
  }
  /** Is there room in the view for so many squares beside a piece? `Q`: device pixels a square. `ox`: the board's pixel at the left edge of the view, which is `W` wide. */
  const inView = (u: Unit, squares: number, right: boolean, Q: number, ox: number, W: number, d: number): boolean => { const n = SIDE_OF[u.sz], X = (u.sq % state!.map.w) * Q - ox; return right ? X + (n + squares) * Q <= W - cam.inset.right * d : X - squares * Q >= cam.inset.left * d; };
  /** How far a name may reach out on each side before the edge of the view, for everyone: found once whenever the view comes to rest. Each picture of the scene would find its own edges otherwise, and half of a name would stand beside half of another. */
  let sides: Map<Uid, number> | null = null, sidesKey = '';
  function sideways(Q: number, d: number, W: number): void {
    const [ox] = origin(Q), all = [...units.values()].filter((u) => u.at === 'in' && u.sq >= 0).map((u) => [u.id, +inView(u, 0.46, false, Q, ox, W, d) + 2 * +inView(u, 0.92, false, Q, ox, W, d) + 4 * +inView(u, 0.46, true, Q, ox, W, d) + 8 * +inView(u, 0.92, true, Q, ox, W, d)] as const), key = all.join(' ');
    if (key !== sidesKey) { sidesKey = key; sides = new Map(all); plates!.dirty(); }
  }
  /** One picture of the scene at rest, for panning. Its squares count from the rim. */
  function scene(c: G2, K: number, x0: number, y0: number, x1: number, y1: number): void {
    const m = RIM * K, ox = Math.round(x0 * K) - m, oy = Math.round(y0 * K) - m, W = Math.round((x1 - x0) * K), H = Math.round((y1 - y0) * K); c.setTransform(1, 0, 0, 1, 0, 0); tiles!.draw(c, K, ox, oy, W, H, 1, Infinity); compose(c, K, 1, ox, oy, W, H, cam.d);
  }
  /** After the setup, a Monster Entry marker matters only where new Monsters come out of it (17679). */
  const horde = (s: State): boolean => !!s.opts.variants?.some((x) => /-horde$/.test(x));
  /** Everything over the ground. (ox, oy) is the board's pixel at the top left of the picture, and `Q` pixels a square. */
  function compose(g: G2, Q: number, scale: number, ox: number, oy: number, W: number, H: number, d: number): void {
    const { w, h } = state!.map; edge(g, ox, oy, Q, d);
    let everyone: { x: number; y: number; r: number }[] | null = null;
    const called: Name[] = [];
    const pad: Pad = { g, S: Q, d, w, h, k, pats, spot: seat, obj(id) { const x = objs.find((q) => q.id === id); return x && !x.gone && x.sq >= 0 ? { x: (x.sq % w) + 0.5, y: ((x.sq / w) | 0) + 0.5, r: 0.42 } : null; }, all: () => (everyone ??= [...units.keys()].flatMap((u) => seat(u) ?? [])), names: () => called, lie: () => objs.filter((q) => !q.gone && q.held < 0 && q.sq >= 0 && q.kind !== 'entry').map((q) => ({ x: (q.sq % w) + 0.5, y: ((q.sq / w) | 0) + 0.5, r: 0.42 })), hex: (u) => units.get(u)?.side === 2, own: (u) => units.get(u)?.side === (o.side ?? 0), px(f) { g.setTransform(1, 0, 0, 1, -ox, -oy); f((n) => n * Q); g.setTransform(Q, 0, 0, Q, -ox, -oy); } };
    const board = (): void => g.setTransform(Q, 0, 0, Q, -ox, -oy); board();
    if (dark.a) { g.fillStyle = pats.get(g, 'dark', k, d); g.fill(dark.a); } if (dark.b) { g.fillStyle = pats.get(g, 'magic', k, d); g.fill(dark.b); }
    zones?.under(pad); for (const n of UNDER) lays.get(n)?.under?.(pad);
    const t = run?.t ?? 0, live = run ? run.score.cues.filter((c) => c.t0 <= t && c.t1 >= t) : []; if (run) { poses.clear(); const flat = (u: Uid): Pt | null => { const x = units.get(u); if (!x || x.sq < 0) return null; const n = SIDE_OF[x.sz]; return [(x.sq % w) + n / 2, ((x.sq / w) | 0) + n / 2]; }; for (const c of live) if ('u' in c && c.k !== 'word' && c.k !== 'dice' && !poses.has(c.u)) { const p = flat(c.u); if (p) poses.set(c.u, pose(c.u, p[0], p[1], live, t, flat, calm())); } }
    lays.get('targets')?.under?.(pad); for (const c of live) under(pad, c, calm() ? frozen(c, t) : t); g.globalAlpha = 1;
    // Things that lie there, then the pieces from top to bottom of the page, large ones first and the one that acts last.
    g.setTransform(1, 0, 0, 1, 0, 0);
    // What lies in one square stands side by side, and a gravestone behind it: a Strongbox never hides under anything.
    const dug = graves(units.values(), w), lain = heaps(state!.phase === 'setup' || horde(state!) ? objs : objs.filter((x) => x.kind !== 'entry'), w, dug);
    for (const [x, y] of dug) { const by = lain.some((l) => l.x === Math.floor(x) && l.y === Math.floor(y)); drawGrave(g, (x - (by ? 0.2 : 0)) * Q - ox, (y - (by ? 0.17 : 0)) * Q - oy, Q * (by ? 0.86 : 1)); }
    for (const l of lain) { const X = (l.x + 0.5 + l.dx) * Q - ox, Y = (l.y + 0.5 + l.dy) * Q - oy; if (X < -Q || Y < -Q || X > W + Q || Y > H + Q) continue; const f = l.shape, s = sprites.get(`o|${f}${l.token ? '?' : ''}`, k, (c) => { drawObject(c, f, k, d); if (l.token) drawToken(c, k, d); }), D = s.el.width * scale * l.size; g.drawImage(s.el, Math.round(X - D / 2), Math.round(Y - D / 2), D, D); }
    board(); for (const n of BETWEEN) lays.get(n)?.under?.(pad); g.setTransform(1, 0, 0, 1, 0, 0);
    const aimed = new Set<Uid>([...(data.select != null && data.select >= 0 ? [data.select] : []), ...(data.targets?.units ?? [])]);
    const list = [...units.values()].filter((u) => u.at === 'in' && u.sq >= 0).sort((a, b) => +a.acting - +b.acting || +slabOf(b, objs) - +slabOf(a, objs) || b.sz - a.sz || a.sq - b.sq), badges: { u: Uid; f: () => void }[] = [], stood = new Set<Sq>(); for (const u of list) for (let j = 0; j < SIDE_OF[u.sz]; j++) stood.add(u.sq + j);
    // Height counts against whoever acts, or is looked at: everyone on another level says how high they stand.
    const from = [...units.values()].find((u) => u.acting && u.at === 'in') ?? (data.select != null ? units.get(data.select) : undefined), level = from ? from.z : null;
    const graved = new Set(dug.map(([x, y]) => Math.floor(y) * w + Math.floor(x))), below = (u: Unit): boolean => { const n = SIDE_OF[u.sz]; for (let i = 0; i <= n; i++) if ((i < n && graved.has(u.sq + n * w + i)) || ((i < n || (u.sq % w) + n < w) && stood.has(u.sq + n * w + i))) return true; return false; };
    // Who shows something at the lower edge: a wound, a condition, or a load. A name may touch the foot of anybody else.
    const bodies = new Set<number>(), feet = new Set<number>(), things = new Set<number>(lain.map((l) => l.y * w + l.x)), holder = new Map<number, Unit>();
    for (const u of list) { const n = SIDE_OF[u.sz], low = u.cond.length || u.carry.length || u.thp > 0 || u.hp < (o.maxHp?.(u) ?? u.hpMax); for (let i = 0; i < n * n; i++) { const q = u.sq + (i % n) + Math.floor(i / n) * w; bodies.add(q); holder.set(q, u); if (low && i >= n * (n - 1)) feet.add(q); } }
    // A name reaches out over free squares alone, and not over the edge of the view, which would cut it.
    const room = (u: Unit): ReturnType<typeof roomOf> => { const seen = sides && !run && !moving ? sides.get(u.id) : undefined; return roomOf(u.sq, SIDE_OF[u.sz], w, { bodies, things, feet }, seen === undefined ? (squares, right) => inView(u, squares, right, Q, ox, W, d) : (squares, right) => (seen & (squares < 0.5 ? 1 : 2) * (right ? 4 : 1)) > 0); };
    called.length = 0;
    for (const u of list) {
      const s0 = seat(u.id)!, p = poses.get(u.id), X = s0.x * Q - ox, Y = s0.y * Q - oy, R = s0.r * Q * 1.7 + 30 * d;
      const l = lookOf(p?.z != null ? { ...u, z: p.z } : u, { groups, objs }, o, { label: labels.get(u.id), short: shorts.get(u.id), tags: tags.get(u.id), ground: land?.elev[u.sq], chosen: aimed.has(u.id) || (level !== null && u.z !== level), slab: data.select !== u.id && slabOf(u, objs) }), key = lookKey(Object.assign(l, { tight: below(u), ...room(u) })), side = l.size * k, a = p?.a ?? 1, name = nameAt(l, Q * l.size, d); if (name) called.push({ x: s0.x + name.x / Q, y: s0.y + name.y / Q, w: name.w / Q, h: name.h / Q });
      // Every picture of the scene knows all the names, so that what gives way to one goes to the same place in the next picture.
      if (X < -R || Y < -R || X > W + R || Y > H + R) continue;
      const lay = (s: { el: HTMLCanvasElement }): void => { const D = s.el.width * scale * (p?.s ?? 1); if (a < 1) g.globalAlpha = a; if (D === s.el.width) g.drawImage(s.el, Math.round(X - D / 2), Math.round(Y - D / 2)); else g.drawImage(s.el, X - D / 2, Y - D / 2, D, D); g.globalAlpha = 1; };
      lay(sprites.get(key, side, (c) => drawPiece(c, l, side, d, store))); badges.push({ u: u.id, f: () => lay(sprites.get(`b|${key}`, side, (c) => drawBadges(c, l, side, d, !!l.pic && !!store.get(l.pic, side)), k * (l.far ? 0.92 : l.left || l.right ? 0.46 : 0))) });
    }
    // What lies under a body still shows, small, in the right half of its square, clear of the name above it and of the band below it, and smaller in the corner of whoever acts or is looked at: nothing may cover them.
    const front = new Set<Sq>(); for (const u of list) if (u.acting || aimed.has(u.id)) for (let i = 0; i < SIDE_OF[u.sz]; i++) for (let j = 0; j < SIDE_OF[u.sz]; j++) front.add(u.sq + i * w + j);
    // Under a large body it lies at the lower right corner of the whole of it, one beside the other, and never in the middle of the face.
    const under1 = new Map<Uid, number>();
    for (const l of lain) { const who = holder.get(l.y * w + l.x); if (!who) continue; const n = SIDE_OF[who.sz], nth = under1.get(who.id) ?? 0; under1.set(who.id, nth + 1);
      const close = n > 1 || front.has(l.y * w + l.x), X = (n > 1 ? (who.sq % w) + n - 0.12 - 0.42 * nth : l.x + (close ? 0.95 : 0.93) - (close ? 0.3 : 0.42) * (l.of - 1 - l.nth)) * Q - ox, Y = (n > 1 ? Math.floor(who.sq / w) + n - 0.1 : l.y + (close ? 0.95 : 0.44)) * Q - oy; if (X < -Q || Y < -Q || X > W + Q || Y > H + Q) continue; const f = l.shape, s = sprites.get(`o|${f}`, k, (c) => drawObject(c, f, k, d)), D = s.el.width * scale * (close ? 0.42 : 0.54); badges.push({ u: -1, f: () => { g.beginPath(); g.arc(X, Y, Q * (close ? 0.18 : 0.235), 0, 7); g.fillStyle = PAPER; g.fill(); g.drawImage(s.el, Math.round(X - D / 2), Math.round(Y - D / 2), D, D); } }); }
    // The names of places and the brackets of the chosen piece lie over bodies, and under everyone's tags. What can be hit lies over all.
    board(); zones?.over(pad); for (const n of [...UNDER, 'select'] as const) if (n !== 'area') lays.get(n)?.over?.(pad); g.setTransform(1, 0, 0, 1, 0, 0); for (const b of badges) b.f();
    board(); for (const c of live) over(pad, c, calm() ? frozen(c, t) : t); for (const n of ['area', ...BETWEEN, ...OVER] as const) if (n !== 'select') { lays.get(n)?.over?.(pad); if (n === 'targets' || n === 'area') { const named = new Set(n === 'area' ? data.area?.units : [...(data.targets?.units ?? []), ...(data.targets?.picked ?? [])]); if (named.size) { g.setTransform(1, 0, 0, 1, 0, 0); for (const b of badges) b.f(); board(); } } } g.setTransform(1, 0, 0, 1, 0, 0);
    if (!live.length) return; const at = (u: Uid): { x: number; y: number; r: number } | null => { const s = seat(u) ?? left.get(u); return s ? { x: s.x * Q - ox, y: s.y * Q - oy, r: s.r * Q } : null; }, i = cam.inset;
    const seats: Patch[] = [...units.keys()].flatMap((u) => { const s = at(u); return s ? [[s.x - s.r, s.y - s.r, s.x + s.r, s.y + s.r] as Patch] : []; }), // The letters and numbers of the grid stand along the upper and the left edge.
      rule = cam.whole ? 0 : 17 * d, view: Patch = [i.left * d + rule, i.top * d + rule, W - i.right * d, H - i.bottom * d];
    for (const c of live) if (c.k === 'hit') splash(g, c, t, d, Q, at, calm()); speak(g, live, t, d, Q, at, calm(), seats, view, spoken); if (o.banners !== false) for (const c of live) banner(g, c, t, d, { x: i.left * d, y: i.top * d, w: W - (i.left + i.right) * d, h: H - (i.top + i.bottom) * d }, calm());
  }
  /** The frame of the map: the book's thick and thin rule, with a mark every 6 inches. */
  function edge(g: G2, ox: number, oy: number, Q: number, d: number): void {
    const w = cam.w * Q, h = cam.h * Q, a = Math.max(2, Math.round(2.4 * d)), gap = Math.round(3.2 * d), b = Math.max(1, Math.round(d)); g.fillStyle = INK;
    const box = (o1: number, t: number): void => { g.fillRect(-ox - o1 - t, -oy - o1 - t, w + 2 * (o1 + t), t); g.fillRect(-ox - o1 - t, -oy + h + o1, w + 2 * (o1 + t), t); g.fillRect(-ox - o1 - t, -oy - o1, t, h + 2 * o1); g.fillRect(-ox + w + o1, -oy - o1, t, h + 2 * o1); };
    box(0, b); box(b + gap, a); for (let i = 6; i < cam.w; i += 6) { const x = Math.round(i * Q) - ox; g.fillRect(x, -oy - b - gap, b, gap); g.fillRect(x, -oy + h + b, b, gap); } for (let i = 6; i < cam.h; i += 6) { const y = Math.round(i * Q) - oy; g.fillRect(-ox - b - gap, y, gap, b); g.fillRect(-ox + w + b, y, gap, b); }
  }

  /** The letters and numbers of the squares, as the log and the questions name them. They stand beside the frame, or at the edge of the view when the frame is out of it, so that any square can be found at any zoom. */
  function names(d: number): void {
    if (o.names === false || !state) return;
    const i = cam.inset, px = cam.px, size = Math.max(9, Math.min(12, px * 0.36)), step = [1, 2, 3, 6].find((n) => n * px >= size * 1.75) ?? 6, w = cam.w, h = cam.h;
    const [x0, y0] = cam.toScreen(0, 0), top = Math.max(i.top + size * 0.62 + 1, y0 - 7.5 - size * 0.55), left = Math.max(i.left + size * 0.72 + 1, x0 - 7.5 - size * 0.7), low = cam.vh - i.bottom, right = cam.vw - i.right;
    g.setTransform(1, 0, 0, 1, 0, 0); g.font = `700 ${(size * d).toFixed(1)}px ${LABEL}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    // A name never hides who stands at the edge of the view.
    const seats = [...units.keys()].flatMap((u) => { const s = seat(u); if (!s) return []; const [a, b] = cam.toScreen(s.x, s.y), r = s.r * px * 0.92; return [[a - r, b - r, a + r, b + r], [a - r * 1.7, b - r - 8, a + r * 1.7, b - r]]; }), free = (x: number, y: number): boolean => !seats.some(([a, b, c, e]) => x > a - size * 0.4 && x < c + size * 0.4 && y > b - size * 0.4 && y < e + size * 0.4);
    for (const x of objs) if (!x.gone && x.held < 0 && x.sq >= 0) { const [e, f] = cam.toScreen((x.sq % w) + 0.5, ((x.sq / w) | 0) + 0.5), r = px * 0.32; seats.push([e - r, f - r, e + r, f + r]); }
    const box = miniBox(); if (box) seats.push([box.x - 5, box.y - 5, box.x + box.w + 5, box.y + box.h + 5]);
    // Where somebody hides one, or the small map does, it stands at the other end of its row or column.
    const [xe, ye] = cam.toScreen(w, h), foot = Math.min(low - size * 0.62 - 1, ye + 7.5 + size * 0.55), end = Math.min(right - size * 0.72 - 1, xe + 7.5 + size * 0.7);
    const put = (t: string, x: number, y: number, x2: number, y2: number): void => { const at = free(x, y) ? [x, y] : free(x2, y2) ? [x2, y2] : null; if (at) haloText(g, t, Math.round(at[0] * d), Math.round(at[1] * d), 2 * d); };
    for (let c = 0; c < w; c += step) { const x = x0 + (c + 0.5) * px; if (x > left + size * 1.1 && x < right - size * 0.5) put(`${c < 26 ? '' : 'A'}${String.fromCharCode(65 + (c % 26))}`, x, top, x, foot); }
    for (let r = 0; r < h; r += step) { const y = y0 + (r + 0.5) * px; if (y > top + size * 1.1 && y < low - size * 0.5) put(String(r + 1), left, y, end, y); }
  }
  /** The name of each way out, or an arrow to it where none of it is in view. */
  function ways(d: number): void {
    if (!state || !data.exits?.length) return;
    const i = cam.inset, x0 = i.left, y0 = i.top, x1 = cam.vw - i.right, y1 = cam.vh - i.bottom, { px, w, h } = cam;
    if (yonder(d, x0, y0, x1, y1) || px < 9) return;
    const from = [...units.values()].find((u) => u.id === data.select || u.acting), s = from && seat(from.id), size = 11.5 * d, box = miniBox(), { kept, wish } = busy();
    if (box) kept.push([box.x - 8, box.y - 8, box.x + box.w + 8, box.y + box.h + 8]);
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (const e of data.exits) {
      const label = e.label ?? 'Exit'; if (!label) continue;
      const a = Math.max(0.42 * px, 9) * 1.3, arrows = exitRuns(e.cells, w, h).map((r): Patch => { const [x, y] = cam.toScreen(r.x, r.y); return [x - a, y - a, x + a, y + a]; });
      g.font = `700 ${size.toFixed(1)}px ${LABEL}`; const wide = g.measureText(label).width / d + 10, at = exitSign(e.cells, cam, [wide, 18], [x0 + 20, y0 + 20, x1 - 3, y1 - 3], s ? cam.toScreen(s.x, s.y) : null, [...kept, ...wish, ...arrows]);
      if (!at) continue;
      kept.push([at[0] - wide / 2, at[1] - 9, at[0] + wide / 2, at[1] + 9]);
      tag(g, label, Math.round(at[0] * d), Math.round(at[1] * d), size, d, false);
    }
  }
  /** The way out lies beyond the view: an arrow at its edge says where. False when some of it is in view. */
  function yonder(d: number, x0: number, y0: number, x1: number, y1: number): boolean {
    const from = [...units.values()].find((u) => u.id === data.select || u.acting), s = from && seat(from.id);
    if (!s || !data.exits?.length) return false;
    let best: Pt | null = null, far = Infinity;
    for (const e of data.exits) for (const c of e.cells) { const [a, b] = cam.toScreen((c % cam.w) + 0.5, ((c / cam.w) | 0) + 0.5); if (a > x0 && b > y0 && a < x1 && b < y1) return false; const q = Math.hypot((c % cam.w) + 0.5 - s.x, ((c / cam.w) | 0) + 0.5 - s.y); if (q < far) { far = q; best = [a, b]; } }
    if (!best) return false;
    const [mx, my] = cam.toScreen(s.x, s.y), dx = best[0] - mx, dy = best[1] - my, t = 'The way out'; g.font = `700 ${11.5 * d}px ${LABEL}`;
    const long = g.measureText(t).width / d + 34, high = 24, pad = 20, f = Math.min(...[dx > 0 ? (x1 - 6 - long / 2 - mx) / dx : dx < 0 ? (x0 + pad + long / 2 - mx) / dx : Infinity, dy > 0 ? (y1 - 6 - high / 2 - my) / dy : dy < 0 ? (y0 + pad + high / 2 - my) / dy : Infinity].map((v) => Math.max(0, v)));
    // It hides nobody, and no square that is chosen or may be. Where its words have no room, the arrow stands alone.
    const { kept, wish } = busy(), box = miniBox(), at = signAt(mx + dx * f, my + dy * f, [[long, high], [26, high]], [x0 + pad, y0 + pad, x1 - 6, y1 - 6], box ? [...kept, [box.x - 8, box.y - 8, box.x + box.w + 8, box.y + box.h + 8]] : kept, wish);
    if (!at) return true;
    const wide = at.i ? 26 : long, { x, y } = at, a = Math.atan2(best[1] - y, best[0] - x), X = (n: number): number => Math.round(n * d);
    g.fillStyle = PAPER; g.fillRect(X(x - wide / 2 - 2), X(y - high / 2 - 2), X(wide + 4), X(high + 4)); g.fillStyle = INK; g.fillRect(X(x - wide / 2), X(y - high / 2), X(wide), X(high));
    g.fillStyle = PAPER; g.textAlign = 'left'; if (!at.i) g.fillText(t, X(x - wide / 2 + 26), X(y + 0.5)); g.save(); g.translate(X(x - wide / 2 + 13), X(y)); g.rotate(a); g.scale(d, d); g.beginPath(); g.moveTo(7, 0); g.lineTo(-1, -6); g.lineTo(-1, -2); g.lineTo(-7, -2); g.lineTo(-7, 2); g.lineTo(-1, 2); g.lineTo(-1, 6); g.closePath(); g.fill(); g.restore();
    return true;
  }

  /* ------------------------------------------------------------ the small map */

  /** What nothing may lie on, in CSS pixels: whoever and whatever stands there, and what is chosen. And what better stays free: the squares that may be chosen. */
  function busy(): { kept: Patch[]; wish: Patch[] } {
    const kept: Patch[] = [], wish: Patch[] = [], put = (l: Patch[], x: number, y: number, r: number): void => { const [a, b] = cam.toScreen(x, y), k = r * cam.px + 7; if (a + k > 0 && b + k > 0 && a - k < cam.vw && b - k < cam.vh) l.push([a - k, b - k, a + k, b + k]); }, cells = (l: Patch[], q: readonly number[] = []): void => { for (const s of q) put(l, (s % cam.w) + 0.5, ((s / cam.w) | 0) + 0.5, 0.5); };
    for (const u of units.values()) { const s = seat(u.id); if (s) put(kept, s.x, s.y, s.r); }
    cells(kept, data.path?.cells); cells(kept, data.area?.cells); cells(kept, objs.filter((o) => !o.gone && o.held < 0 && o.sq >= 0).map((o) => o.sq));
    cells(wish, data.targets?.cells); cells(wish, data.deploy?.yours); cells(wish, data.deploy?.both);
    if (data.reach) { const { cost, max } = data.reach, l: number[] = []; for (let s = 0; s < cost.length; s++) if (cost[s] > 0 && cost[s] <= max) l.push(s); cells(wish, l); }
    return { kept, wish };
  }
  let held = false, corner = -1;
  function miniBox(): { x: number; y: number; w: number; h: number; q: number } | null {
    if (o.overview === false || !state || cam.px < cam.fitPx * 1.3) return null; const size = Math.min(132, Math.max(64, Math.min(cam.vw, cam.vh - cam.inset.top - cam.inset.bottom) * 0.21)), q = size / Math.max(cam.w, cam.h), i = cam.inset, w = cam.w * q, h = cam.h * q, L = i.left + 10, T = i.top + 10, X = cam.vw - i.right - w - 10, Y = cam.vh - i.bottom - h - 10;
    const all = ([[X, T], [L, T], [X, Y], [L, Y]] as const).map(([x, y], n) => ({ x, y, w, h, q, n }));
    // The finger that moves it keeps it where it is.
    if (held && corner >= 0) return all[corner];
    // It covers nobody, and nothing that is chosen or may be: it takes the first free corner, or goes.
    const { kept, wish } = busy(), boxes = [...kept, ...wish];
    const free = (m: { x: number; y: number }): boolean => !boxes.some(([a, b, c, d]) => c > m.x - 5 && d > m.y - 5 && a < m.x + w + 5 && b < m.y + h + 5), now = corner >= 0 && free(all[corner]) ? all[corner] : all.find(free);
    corner = now ? now.n : -1;
    return now ?? null;
  }
  let small: { el: HTMLCanvasElement | null; want: string } = { el: null, want: '' };
  function mini(d: number): void {
    const m = miniBox(); if (!m || !tiles) return; const x = Math.round(m.x * d), y = Math.round(m.y * d), w = Math.round(m.w * d), h = Math.round(m.h * d), q = m.q * d, b = tiles.base();
    g.fillStyle = PAPER; g.fillRect(x - 5 * d, y - 5 * d, w + 10 * d, h + 10 * d); g.fillStyle = INK; g.fillRect(x - 3 * d, y - 3 * d, w + 6 * d, h + 6 * d); g.fillStyle = PAPER; g.fillRect(x - 1.4 * d, y - 1.4 * d, w + 2.8 * d, h + 2.8 * d); 
    // The ground of the small map is scaled down once, because a large picture made small in every frame is slow.
    const want = `${w},${h},${b.stamp}`; if (want !== small.want) { if (small.el) dropCanvas(small.el); const c = makeCanvas(w, h, false); c.g.fillStyle = PAPER; c.g.fillRect(0, 0, w, h); c.g.imageSmoothingQuality = 'high'; c.g.globalAlpha = 0.6; c.g.drawImage(b.el, 0, 0, w, h); small = { el: c.el, want }; }
    g.drawImage(small.el!, x, y);
   
    for (const u of units.values()) { if (u.at !== 'in' || u.sq < 0) continue; const n = SIDE_OF[u.sz], s = seat(u.id)!, X = x + s.x * q, Y = y + s.y * q, r = Math.max(2.6 * d, n * q * 0.6); g.beginPath(); if (u.side === 2) hexagon(r * 1.05, X, Y).forEach(([a, c], i) => (i ? g.lineTo(a, c) : g.moveTo(a, c))); else g.arc(X, Y, r, 0, 7); g.closePath(); g.lineWidth = 2.4 * d; g.strokeStyle = PAPER; g.stroke(); g.fillStyle = u.side === (o.side ?? 0) ? INK : PAPER; g.fill(); g.lineWidth = 1.1 * d; g.strokeStyle = INK; g.stroke(); }
    const [a, c] = cam.toBoard(cam.inset.left, cam.inset.top), [e, f] = cam.toBoard(cam.vw - cam.inset.right, cam.vh - cam.inset.bottom), X0 = x + Math.max(0, a) * q, Y0 = y + Math.max(0, c) * q, X1 = x + Math.min(cam.w, e) * q, Y1 = y + Math.min(cam.h, f) * q; g.lineWidth = 4 * d; g.strokeStyle = PAPER; g.strokeRect(X0, Y0, X1 - X0, Y1 - Y0); g.lineWidth = 2 * d; g.strokeStyle = INK; g.strokeRect(X0, Y0, X1 - X0, Y1 - Y0);
    // What the battle is about, where it lies: a black diamond.
    for (const p of objs) { if (p.gone || p.held >= 0 || p.sq < 0 || !(p.x?.strongbox || p.x?.primary)) continue; const X = x + ((p.sq % cam.w) + 0.5) * q, Y = y + (((p.sq / cam.w) | 0) + 0.5) * q, r = Math.max(4 * d, q * 0.95); for (const [e, ink] of [[r + 2 * d, PAPER], [r, INK]] as const) { g.beginPath(); g.moveTo(X, Y - e); g.lineTo(X + e, Y); g.lineTo(X, Y + e); g.lineTo(X - e, Y); g.closePath(); g.fillStyle = ink; g.fill(); } }
  }

  /* ------------------------------------------------------------ input */

  function hit(x: number, y: number, by: Tap['by']): Tap {
    const sq = state ? cam.square(x, y) : -1, [bx, by1] = cam.toBoard(x, y); let unit = -1, obj = -1, best = 1e9;
    // A finger may miss a small piece by a little. A piece under it always comes first.
    const reach = by === 'touch' && cam.px < 28 ? 21 / cam.px : 0;
    for (const u of units.values()) { if (u.at !== 'in' || u.sq < 0) continue; const s = seat(u.id)!, dx = Math.max(0, Math.abs(bx - s.x) - s.r), dy = Math.max(0, Math.abs(by1 - s.y) - s.r), inside = dx === 0 && dy === 0, far = Math.hypot(bx - s.x, by1 - s.y); if (!inside && Math.max(far - s.r, 0) > reach - 0.5) continue; const v = (inside ? 0 : 100) + far - (u.acting ? 0.01 : 0); if (v < best) { best = v; unit = u.id; } }
    if (state && sq >= 0) for (const q of objs) if (!q.gone && q.held < 0 && (q.sq === sq || q.cells?.includes(sq))) { obj = q.id; break; }
    const u = unit >= 0 && best >= 100 ? units.get(unit) : undefined; return { sq: u ? u.sq : sq, unit, obj, x, y, by };
  }
  const point = (s: Sq): Tap => { const b = cellBox([s]), [x, y] = cam.toScreen(b[0] + 0.5, b[1] + 0.5); return { ...hit(x, y, 'key'), sq: s }; };
  const stop = listen(el, {
    pan(dx, dy) { if (!state) return; hold(); cam.set({ x: cam.x - dx / cam.px, y: cam.y - dy / cam.px, px: cam.px }); wake(); },
    zoom(f, x, y) { if (!state) return; hold(); cam.set(cam.zoomAt(cam.px * f, x, y)); moving = true; wake(); },
    settle(vx, vy) { if (!state) return; held = false; if (moving) rest(); if (cam.whole) { api.fit(); return tell(); } if (Math.hypot(vx, vy) > 0.15 && !calm()) { glide = { vx, vy, t: now() }; wake(); } else tell(); },
    tap(x, y, by) {
      if (!state) return false; glide = null; const m = miniBox(); if (m && x > m.x - 5 && y > m.y - 5 && x < m.x + m.w + 5 && y < m.y + m.h + 5) return true;
      const t = hit(x, y, by); if (cursor >= 0) { cursor = -1; delete data.cursor; lays.delete('cursor'); touch(); }
      // Squares too small for a finger: a tap on the ground comes closer instead of choosing, and the square stays under the finger.
      if (by !== 'mouse' && cam.px < ZOOM_TAP && t.unit < 0 && t.sq >= 0) { hold(); go(cam.zoomAt(ZOOM_CHOOSE, x, y)); return true; }
      return !!o.onTap?.(t);
    },
    double(x, y) { if (!state) return; hold(); const [a, b] = cam.toBoard(x, y); go({ x: a, y: b, px: Math.max(cam.px, ZOOM_CHOOSE) }); },
    hover(x, y) { if (!o.onHover || !state) return; const t = hit(x, y, 'mouse'), key = t.sq * 1000 + t.unit; if (key !== hover) { hover = key; o.onHover(t); } },
    leave() { if (hover !== -2) { hover = -2; o.onHover?.({ sq: -1, unit: -1, obj: -1, x: -1, y: -1, by: 'mouse' }); } },
    grab(x, y) { const m = miniBox(); if (!m || x < m.x - 5 || y < m.y - 5 || x > m.x + m.w + 5 || y > m.y + m.h + 5) return false; hold(); go({ x: (x - m.x) / m.q, y: (y - m.y) / m.q, px: cam.px }, true, 160); return (held = true); },
    drag(x, y) { const m = miniBox(); if (m) { tween = null; cam.set({ x: (x - m.x) / m.q, y: (y - m.y) / m.q, px: cam.px }); wake(); } },
    key(e) {
      if (!state) return false; const { w, h } = state.map, step = e.shiftKey ? 5 : 1, move: Record<string, Pt> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }, m = move[e.key];
      if (m) {
        if (cursor < 0) { const u = [...units.values()].find((x) => x.acting) ?? units.get(data.select ?? -1); cursor = u && u.sq >= 0 ? u.sq : Math.min(h - 1, Math.max(0, Math.floor(cam.y))) * w + Math.min(w - 1, Math.max(0, Math.floor(cam.x))); } else cursor = Math.min(h - 1, Math.max(0, ((cursor / w) | 0) + m[1])) * w + Math.min(w - 1, Math.max(0, (cursor % w) + m[0]));
        data.cursor = cursor; relay('cursor'); const b = cellBox([cursor]); if (cam.px < ZOOM_TAP) go({ x: b[0] + 0.5, y: b[1] + 0.5, px: ZOOM_CHOOSE }); else if (!cam.sees(b, 1)) go(cam.nudge(b, 3), true, 140); touch(); o.onCursor?.(point(cursor)); return true;
      }
      if ((e.key === 'Enter' || e.key === ' ') && cursor >= 0) { o.onTap?.(point(cursor)); return true; }
      if (e.key === '+' || e.key === '=') { api.zoom(1.3); return true; } if (e.key === '-' || e.key === '_') { api.zoom(1 / 1.3); return true; } if (e.key === 'Home' || e.key === '0') { taken = true; api.fit(); return true; }
      return false;
    },
  });

  const api: Board = {
    setState(s) { if (run || queue.length) waiting = s; else show(s); },
    play(events, how) { const po: PlayOptions = typeof how === 'string' ? { speed: how } : { ...how }; return new Promise((done) => { if (dead) { done(); return; } queue.push({ events, o: po, done }); if (!run) begin(); }); },
    skip() { while (run || queue.length) { if (!run) begin(); if (run) { run.score.sounds = []; end(); } } wake(); },
    get playing() { return !!run || queue.length > 0; },
    setSpeed(s) { speed = s; if (s === 'instant') api.skip(); },
    setOverlay(n, d) { if (n === 'cursor') cursor = typeof d === 'number' ? d : -1; if (d === null || d === undefined) delete data[n]; else data[n] = d; relay(n); if (n === 'dark') dim(); touch(); },
    clearOverlays(...n) { for (const x of n.length ? n : (Object.keys(data) as OverlayName[])) { delete data[x]; lays.delete(x); if (x === 'dark') dim(); if (x === 'cursor') cursor = -1; } touch(); },
    get camera() { return view(); },
    fit(animate = true) { go({ x: cam.w / 2, y: cam.h / 2, px: cam.fitPx }, animate); },
    center(at, px, animate = true) { const b = boxAt(at); if (b) go({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, px: Math.max(cam.px, px ?? 0) }, animate); },
    frame(cells, f = {}) {
      if (!cells.length || !state) return; const at = (c: readonly Sq[], pad?: number): [Spot, Box] => { const b = cellBox(c); return [cam.hold(b, f.min ?? 0, f.max ?? 56, pad), b]; }; let v = at(cells);
      // Faces matter more than air round them, and those whom it is about more than the others.
      if (f.core?.length && v[0].px < FACES) v = [at(cells, 0.3), at(f.core, 0.6), at(f.core, 0.2)].find((x) => x[0].px >= FACES) ?? v;
      go(cam.ruled(...v), f.animate ?? true);
    },
    zoom(f, x, y) { const [mx, my] = cam.mid; go(cam.zoomAt(cam.px * f, x ?? mx, y ?? my), true, 160); },
    follow(on) { taken = !on; tell(); },
    setInsets(i) { const n = { top: 0, right: 0, bottom: 0, left: 0, ...i }, c = cam.inset; if (n.top === c.top && n.right === c.right && n.bottom === c.bottom && n.left === c.left) return; const whole = !firm && Math.abs(cam.px - cam.snap(cam.fitPx)) < 0.02; if (!state || whole) { cam.inset = n; if (state) cam.set({ x: cam.w / 2, y: cam.h / 2, px: cam.fitPx }); } else steady(() => { cam.inset = n; }); if (state) rest();
      // Something has just covered a part of the map, such as the story of the Monster that strikes: whoever is shown comes out from under it.
      if (run && seen && !taken) { const s = chase(cam, tween?.to ?? null, seen), h = home; if (s) go(s, true, 160); home = h; } },
    firm(on) { firm = on; },
    hitTest: (x, y, touch = false) => hit(x, y, touch ? 'touch' : 'mouse'),
    toScreen(at) { const b = boxAt(at); if (!b) return { x: 0, y: 0, w: 0, h: 0 }; const [x, y] = cam.toScreen(b[0], b[1]); return { x, y, w: (b[2] - b[0]) * cam.px, h: (b[3] - b[1]) * cam.px }; },
    setOptions(n) { const art = n.art !== undefined && n.art !== o.art; o = { ...o, ...n }; if (art) { store.clear(); store = new PortraitStore(o.art, () => { sprites.clear(); touch(); }); } if (n.name) el.setAttribute('aria-label', n.name); sprites.clear(); touch(); },
    resize: measure,
    stats(): BoardStats { return { frames, draw: [...times], tiles: (tiles?.count ?? 0) + (plates?.count ?? 0), sprites: sprites.count, canvas: [el.width, el.height], density: cam.d, k }; },
    destroy() { dead = true; clearInterval(guard); win.cancelAnimationFrame(raf); clearTimeout(idle); stop(); watch.disconnect(); win.removeEventListener('resize', measure); const all = run ? [run.act, ...queue] : queue; run = null; for (const a of all) a.done(); queue.length = 0; tiles?.clear(); plates?.clear(); if (small.el) dropCanvas(small.el); sprites.clear(); pats.clear(); store.clear(); if (!own) { dropCanvas(el); el.remove(); } },
  };
  const watch = new win.ResizeObserver(() => measure()); watch.observe(own ? el : host); win.addEventListener('resize', measure); measure();
  // The canvas does not wait for typefaces: draw again when they are there.
  const fonts = host.ownerDocument.fonts; if (fonts) void Promise.all([`700 16px ${LABEL}`, `600 16px ${LABEL}`, `600 32px ${NAME}`].map((f) => fonts.load(f, 'A1').catch(() => []))).then(() => { if (dead) return; sprites.clear(); tiles?.dirty(); touch(); });
  return api;
}

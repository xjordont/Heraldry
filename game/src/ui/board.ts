// Puts src/board on the battle screen: the choices of the interface become its overlays, and its taps become choices.
import { effect } from '@preact/signals';
import { createBoard, type Overlays } from '../board/index.ts';
import { RULE } from '../board/camera.ts';
import { slabOf } from '../board/pieces.ts';
import type { Sq, State, Uid, Unit } from '../engine/types.ts';
import { art, artFor, crop } from './assets.ts';
import { faceOf, MIRROR, mirrored } from './looks.ts';
import type { Board, BoardPort, MountBoard } from './session.ts';
import { sound } from './sound.ts';
import { hpOf } from './stage.ts';

const side = (u: Unit): number => (u.sz < 2 ? 1 : u.sz);
/** The part of a picture that one square of a large thing shows: `thing.statue@2.0.6` is the third square from the left, and the first from above, of six. */
const cut = (id: string): [id: string, x: number, y: number, n: number] => { const [of, at = '0.0.1'] = id.split('@'), [x, y, n] = at.split('.').map(Number); return [of, x, y, n]; };
const PARTS = {
  entry(id: string): string | undefined { const [of] = cut(id), a = artFor(of) ?? artFor('npc.unknown'); return a && id.replace(of, mirrored(of) ? a + MIRROR : a); },
  crop(id: string): { art: string; x: number; y: number; s: number; flip?: boolean } { const [of, x, y, n] = cut(id), flip = mirrored(of), c = crop(flip ? of.slice(0, -MIRROR.length) : of), s = c.s / n; return { art: c.art, x: c.x + x * s, y: c.y + y * s, s, flip }; },
};
/** A thing that fills many squares lies on the map as one drawing. `after`: what the events lead to that are being shown, for whoever joins the battle in them. */
function picture(u: Unit, s: State, after?: State): string {
  const o = s.objs.find((x) => x.id === u.x?.obj), id = faceOf(u, after && !s.units.some((x) => x.id === u.id) ? after.units : s.units);
  if (!slabOf(u, s.objs) || !o?.cells?.length) return id;
  const w = s.map.w, xs = o.cells.map((q) => q % w), ys = o.cells.map((q) => Math.floor(q / w)), x = Math.min(...xs), y = Math.min(...ys);
  return `${id}@${(u.sq % w) - x}.${Math.floor(u.sq / w) - y}.${Math.max(Math.max(...xs) - x, Math.max(...ys) - y) + 1}`;
}
const inches = (half: number): string => `${half % 2 ? (half / 2).toFixed(1) : half / 2}"`;
export const mountBoard: MountBoard = (el, port: BoardPort): Board => {
  let told: (i: number) => void = () => {};
  // The player had moved the map before the question came, or before events took the camera back.
  let given = false, size = [0, 0], after: State | undefined;
  let last = { shown: -1, sq: -1, move: false };
  const b = createBoard(el, {
    art: { ...PARTS, load: art }, picture: (u) => picture(u, port.view.peek(), after), maxHp: (u) => hpOf(port.view.peek(), u), side: 0, reducedMotion: port.still.peek(), onEvent: (_, i) => told(i),
    onTap(t) { if (t.unit >= 0) { port.onUnit(t.unit); return true; } if (t.obj >= 0 && port.marks.peek().objects?.some((o) => o.o === t.obj)) { port.onObject(t.obj); return true; } return t.sq >= 0 && port.onSquare(t.sq); },
    onCue: sound,
    onCursor: (t) => port.onCursor?.(t.sq),
    onHover: (t) => port.onHover?.(t.unit >= 0 ? -1 : t.sq),
  });
  const w = (): number => port.view.peek().map.w;
  const cells = (u: Uid, r = 0): Sq[] => { const s = port.view.peek(), x = s.units[u], q: Sq[] = [], n = side(x), a = x.sq % w(), c = Math.floor(x.sq / w()); if (x.sq < 0) return q; for (const [i, j] of [[a - r, c - r], [a + n - 1 + r, c + n - 1 + r]]) q.push(Math.min(s.map.h - 1, Math.max(0, j)) * w() + Math.min(w() - 1, Math.max(0, i))); return q; };
  const put = <K extends keyof Overlays>(k: K, d: Overlays[K] | null | undefined | false): void => b.setOverlay(k, d || null);
  const stops = [
    effect(() => { const v = port.view.value; if (!port.playing.value) b.setState(v); }),
    effect(() => { b.firm(!!port.held?.value); }),
    effect(() => { b.setInsets(port.inset.value); }),
    effect(() => { b.setOptions({ reducedMotion: port.still.value }); }),
    effect(() => { b.setOptions({ banners: !port.quiet?.value }); }),
    effect(() => {
      const m = port.marks.value, of = (as: string): Uid[] => (m.units ?? []).filter((x) => x.as === as).map((x) => x.u), s = port.view.peek();
      put('reach', m.reach && { cost: m.reach.cost, max: m.reach.max, steps: m.active !== undefined && m.active >= 0 && m.reach.max > s.units[m.active].spd ? [s.units[m.active].spd] : undefined });
      put('path', m.path && { cells: [m.path.from, ...m.path.path.map((p) => p[0])], cost: inches(m.path.cost), size: m.active === undefined || m.active < 0 ? 1 : side(s.units[m.active]), bad: m.path.bad });
      put('exits', !!m.exits?.length && m.exits);
      // Where almost everything is open, a line round it says so. Corners on every square would only hide the map.
      const wide = !m.deploy && (m.squares?.length ?? 0) > 60;
      put('range', m.range ?? (wide && { cells: m.squares! }));
      put('deploy', m.deploy);
      put('marks', !!m.words?.length && m.words);
      put('area', !!m.area?.length && { cells: m.area, sure: !m.loose, units: of('hit'), ...(of('hit').length ? { label: `${of('hit').length} inside` } : {}) });
      put('los', m.line && [{ from: m.line.from, to: m.line.to, cover: m.line.cover }]);
      put('threat', !!m.path?.provokes.length && m.active !== undefined && m.path.provokes.map((u) => ({ from: u, to: m.active! })));
      put('cover', !!of('cover').length && { units: of('cover') });
      put('forbid', !!(of('no').length || m.shut?.length) && { units: of('no'), cells: m.shut });
      const units = [...of('legal'), ...of('cover'), ...(m.area?.length ? [] : of('hit'))], objects = m.objects?.map((o) => o.o), picked = [...of('chosen')];
      // Where a whole zone is open, its own ground says so. Brackets on every square would only hide the map.
      const zone = m.deploy && new Set([...(m.deploy.yours ?? []), ...(m.deploy.rival ?? []), ...(m.deploy.both ?? [])]), cells = zone && (m.squares?.length ?? 0) > 24 && m.squares!.every((q) => zone.has(q)) || wide ? undefined : m.squares;
      put('targets', !!(units.length || objects?.length || cells?.length || picked.length) && { units: [...units, ...picked], cells, objects, picked });
      const shown = m.shown !== undefined && m.shown >= 0 ? m.shown : m.active !== undefined && m.active >= 0 && !s.units[m.active].acting ? m.active : null;
      put('select', shown as never);
    }),
  ];
  return {
    // Whoever acts is worth seeing: a view that the player chose holds while they think, or from their next touch on.
    play: (evs, o) => { after = o.after; if (b.camera.taken) { given = true; b.follow(true); } return b.play(evs, { after: o.after, speed: o.speed }); },
    skip: () => b.skip(),
    look(q) {
      if (q.gentle && b.camera.taken) return;
      if (q.whole) { b.follow(true); b.fit(); return; }
      const all = [...(q.units ?? []).flatMap((u) => { const x = port.view.peek().units[u]; return x?.at === 'in' ? cells(u, q.move ? Math.min(5, Math.round(x.spd / 2)) : q.core ? 0 : 1) : []; }), ...(q.squares ?? [])];
      if (!all.length) return;
      // The room for the map may have changed a moment ago, and the board hears of it only later: it would frame them for the room that it had.
      if (size[0] !== el.clientWidth || size[1] !== el.clientHeight) { size = [el.clientWidth, el.clientHeight]; b.resize(); }
      b.setInsets(port.inset.peek());
      if (q.lost) {
        // What has just been chosen, and not the one who acts: the map does not move as long as that can be seen.
        const i = port.inset.peek(), mine = [...(q.units ?? []).slice(1).flatMap((u) => cells(u)), ...(q.squares ?? [])], both = (q.units?.length ?? 0) > 1 ? [...mine, ...cells(q.units![0])] : mine;
        // A target, and whoever strikes at it, stand clear of the letters at the upper edge, with the names over their heads.
        // The others who are offered, and the reach of the weapon with its name, as long as there is room for them without a smaller map.
        const want = [...both], px = b.camera.px, fits = (l: Sq[]): boolean => { const x = l.map((c) => c % port.view.peek().map.w), y = l.map((c) => Math.floor(c / port.view.peek().map.w)); return (Math.max(...x) - Math.min(...x) + 1) * px <= el.clientWidth - i.left - i.right - RULE - 8 && (Math.max(...y) - Math.min(...y) + 1) * px <= el.clientHeight - i.top - i.bottom - RULE - 16; };
        if (both !== mine && q.also?.length) for (const l of [q.also.flatMap((u) => cells(u)), port.marks.peek().range?.cells ?? []]) if (l.length && fits([...want, ...l])) want.push(...l);
        // Only what was chosen moves the map under the finger. The rest is brought along when it has to move.
        if (mine.length && !mine.every((c) => { const r = b.toScreen({ sq: c }), x = r.x + r.w / 2, y = r.y + r.h / 2; return x > 0 && y > (both === mine ? 0 : i.top + 4) && x < el.clientWidth - i.right && y < el.clientHeight - i.bottom; })) { b.follow(true); b.frame([...new Set([...all, ...want])], { min: 14, max: b.camera.px }); }
        return;
      }
      if (b.camera.taken) { given = true; b.follow(true); }
      const i = port.inset.peek(), W = el.clientWidth, H = el.clientHeight, who = (q.units ?? []).filter((u) => port.view.peek().units[u]?.at === 'in'), near = who.length ? who.flatMap((u) => cells(u)) : all;
      // The player has moved the map: leave it alone while what matters can be seen.
      const seen = near.every((c) => { const r = b.toScreen({ sq: c }); return r.x >= i.left + RULE && r.y >= i.top + RULE && r.x + r.w <= W - i.right && r.y + r.h <= H - i.bottom; });
      const key = { shown: q.units?.[0] ?? -1, sq: q.squares?.[0] ?? -1, move: !!q.move }, same = key.shown === last.shown && key.sq === last.sq && key.move && last.move;
      last = key;
      // A view on its way to somebody else shows this one only for a moment.
      if (seen && b.camera.px >= 28 && b.camera.still && (given || same)) return;
      given = false;
      // Two who are far apart are both worth more than a large square.
      b.frame(all, { min: q.move || all.length <= 2 ? 28 : all.length > 24 ? 14 : 16, max: q.move ? 46 : 52, ...(q.core ? { core: q.core.flatMap((u) => (port.view.peek().units[u]?.at === 'in' ? cells(u) : [])) } : {}) });
    },
    where(sq) { const r = b.toScreen({ sq }), h = el.getBoundingClientRect(), i = port.inset.peek(), x = r.x + r.w / 2, y = r.y + r.h / 2; return { x: h.left + x, y: h.top + y, seen: x > i.left + 4 && y > i.top + 4 && x < h.width - i.right - 4 && y < h.height - i.bottom - 4 }; },
    destroy() { for (const f of stops) f(); b.destroy(); },
    onEvent(f) { told = f; },
  };
};

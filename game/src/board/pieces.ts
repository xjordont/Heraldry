// Combatants. The outline tells the side, never the picture: yours a thick black ring, the rival's a thin double ring,
// Monsters a hexagon with a hatched border. Everything else on a piece is a word, a number, or a posture.
import type { CondName, Obj, SizeCode, State, Uid, Unit } from '../engine/types.ts';
import { rnd } from './noise.ts';
import { haloText, INK, LABEL, makeCanvas, NAME, PAPER, SOFT } from './pen.ts';
import type { G2, Pt } from './pen.ts';
import { drawObject, shapeOf, type Shape } from './objects.ts';
import type { ArtSource, BoardOptions } from './types.ts';

const TAU = Math.PI * 2;
/** Side of a footprint in squares. */
export const SIDE_OF: Record<SizeCode, number> = { 0: 1, 1: 1, 2: 2, 3: 3 };

export type Form = 'yours' | 'rival' | 'monster';
export interface Look {
  id: Uid; form: Form; size: number;
  /** Small pieces and the tag of large ones. */
  label: string; name: string;
  /** Entry of the picture. */
  pic: string;
  /** 0 to 1, and Temporary HP as a share of Max HP. */
  hp: number; thp: number;
  acted: boolean; resting: boolean; acting: boolean;
  /** The worst condition, the next, and how many there are besides the worst. */
  worst: string; second: string; more: number;
  prone: boolean; ko: boolean; hidden: boolean;
  /** Elevation in inches. */
  z: number;
  /** The drawing of what is carried, or nothing. */
  carry: Shape | '';
  /** The beginning of a name, where the whole of it has no room. */
  short?: string;
  /** Someone stands right below on the page, so that nothing may reach out over the lower edge. */
  tight?: boolean;
  /** Someone stands right above on the page: the name then stays inside its own square, clear of the HP bar and the conditions of that piece. */
  over?: boolean;
  /** Nothing stands or lies at the left, or at the right, so that a name may reach out there. */
  left?: boolean; right?: boolean;
  /** Two squares are free there (1 at the left, 2 at the right, 3 on both sides), so that it may reach out twice as far. */
  far?: number;
  /** The squares on both sides of the lower edge are free, so that a band with two conditions has room. */
  broad?: boolean;
  /** Somebody stands right at the left, or the map ends there: what is carried then keeps inside its own square, so that it cannot be taken for the load of another. */
  next?: boolean;
  /** What kind of Monster it is, for a large piece without a picture. */
  kind?: string;
  /** One square of a thing that fills many: it shows its part of one large picture, without a frame or a name. */
  slab?: boolean;
  /** Fuller names for a small piece, from the longest: the first one that has room stands in place of the label. */
  tags?: readonly string[];
}

/** What surrounds a piece whose upper left square is `sq` and whose side is `n`. `bodies`: squares with somebody in them. `things`: with something that lies there. `feet`: where somebody shows a wound, a condition, or a load at the lower edge. `sees`: the view goes on that many squares to the right, or to the left. */
export function roomOf(sq: number, n: number, w: number, at: { bodies: ReadonlySet<number>; things: ReadonlySet<number>; feet: ReadonlySet<number> }, sees: (squares: number, right: boolean) => boolean): Required<Pick<Look, 'over' | 'left' | 'right' | 'far' | 'broad' | 'next'>> {
  const { bodies, things, feet } = at, x = sq % w, any = (q: number): boolean => bodies.has(q) || things.has(q), over = Array.from({ length: n }, (_, i) => sq - w + i).some(any);
  // A name stands over the upper edge of its row, and what lies there is lower: it hides next to nothing of it. Only a name that has to stay inside its own square is too low for that.
  const clear = (q: number): boolean => !bodies.has(q) && !feet.has(q - w) && !(over && things.has(q)), l = x > 0 && clear(sq - 1), r = x + n < w && clear(sq + n);
  return {
    over, left: l && sees(0.46, false), right: r && sees(0.46, true) && !things.has(sq), far: +(l && x > 1 && sees(0.92, false) && clear(sq - 2)) + 2 * +(r && x + n + 1 < w && sees(0.92, true) && clear(sq + n + 1)),
    broad: x > 0 && x + n < w && [sq + (n - 1) * w - 1, sq + (n - 1) * w + n].every((q) => !any(q) && !any(q + w)), next: x < 1 || Array.from({ length: n }, (_, i) => sq - 1 + i * w).some((q) => bodies.has(q)),
  };
}
/** From worst to mildest. Prone and Knocked Out change the posture of the piece as well. */
/** The middle of the space where each dead Hero fell, in squares: a death marker lies there until they return (1815). Nobody else leaves one. */
export const graves = (units: Iterable<Pick<Unit, 'kind' | 'at' | 'sq' | 'sz'>>, w: number): [x: number, y: number][] => [...units].filter((u) => u.kind === 'hero' && u.at === 'dead' && u.sq >= 0).map((u) => [(u.sq % w) + SIDE_OF[u.sz] / 2, Math.floor(u.sq / w) + SIDE_OF[u.sz] / 2]);
/** The death marker: a gravestone with a cross, `q` pixels to the square. */
export function drawGrave(g: G2, x: number, y: number, q: number): void {
  const r = q * 0.24;
  g.beginPath(); g.moveTo(x - r, y + r * 1.3); g.lineTo(x - r, y - r * 0.3); g.arc(x, y - r * 0.3, r, Math.PI, 0); g.lineTo(x + r, y + r * 1.3); g.closePath();
  g.fillStyle = PAPER; g.fill(); g.strokeStyle = INK; g.lineWidth = Math.max(1.5, q * 0.035); g.stroke();
  g.beginPath(); g.moveTo(x, y - r * 0.8); g.lineTo(x, y + r * 0.8); g.moveTo(x - r * 0.5, y - r * 0.2); g.lineTo(x + r * 0.5, y - r * 0.2); g.stroke();
}
export const WORST: readonly CondName[] = ['knockedOut', 'sleeping', 'stunned', 'immobilized', 'frightened', 'blinded', 'burning', 'bleeding', 'poisoned', 'slowed', 'weakened', 'silenced', 'cursed', 'prone', 'invisible', 'hidden'];
/** The rules' own words. "Knocked Out" is too long for a piece, and "KO" is common speech. */
export const WORD: Record<CondName, string> = { knockedOut: 'KO', sleeping: 'Sleeping', stunned: 'Stunned', immobilized: 'Immobilized', frightened: 'Frightened', blinded: 'Blinded', burning: 'Burning', bleeding: 'Bleeding', poisoned: 'Poisoned', slowed: 'Slowed', weakened: 'Weakened', silenced: 'Silenced', cursed: 'Cursed', prone: 'Prone', invisible: 'Invisible', hidden: 'Hidden' };
/** The same words cut short, for a piece on which they would not fit. */
const BRIEF: Record<string, string> = { Sleeping: 'Sleep', Stunned: 'Stun', Immobilized: 'Immob', Frightened: 'Fright', Blinded: 'Blind', Burning: 'Burn', Bleeding: 'Bleed', Poisoned: 'Poison', Slowed: 'Slow', Weakened: 'Weak', Silenced: 'Silent', Cursed: 'Curse', Invisible: 'Invis' };
export const worstOf = (conds: readonly { c: CondName }[]): CondName | null => WORST.find((c) => conds.some((i) => i.c === c)) ?? null;

export function defaultLabel(u: Unit): string {
  const n = /(\d+)\s*$/.exec(u.name)?.[1], first = (/[A-Za-zÀ-ÿ]/.exec(u.name)?.[0] ?? '?').toUpperCase();
  return n ? (u.kind === 'monster' ? first + n : n) : first;
}
/** Labels for one battle, no two alike: one letter if it is free, otherwise two. Never a bare G before a number, which is a Group in the book's maps. Those that come first keep the short ones, so that a newcomer changes nobody's label. */
export function labelsOf(units: readonly Unit[]): Map<Uid, string> {
  const by = new Map<string, string>(), out = new Map<Uid, string>(), taken = new Set<string>();
  for (const u of units) {
    const n = /^(.*?)(?:\s+(\d+))?\s*$/.exec(u.name), foe = u.side === 2 && !!n, kind = foe ? n![1] : u.name, id = `${foe}|${kind}`; let l = by.get(id);
    if (!l) {
      const letters = kind.replace(/[^A-Za-zÀ-ÿ ]/g, ''), words = letters.split(/\s+/).filter(Boolean), a = (words[0]?.[0] ?? '?').toUpperCase(), rest = letters.replace(/\s/g, '').slice(1).toLowerCase();
      l = [...(foe && a === 'G' ? [] : [a]), ...(words[1] ? [a + words[1][0].toLowerCase()] : []), ...[...rest].map((c) => a + c), `${a}${by.size}`].find((x) => !taken.has(x)) ?? a;
      taken.add(l); by.set(id, l);
    }
    out.set(u.id, foe ? l + (n![2] ?? '') : l);
  }
  return out;
}
/** The beginning of each name, long enough that no two are alike: for a piece that has no room for the whole of it. */
export function shortsOf(units: readonly Unit[]): Map<Uid, string> {
  const l = units.filter((u) => u.side !== 2).map((u) => [u.id, u.name.split(/[ ,]/)[0]] as const), out = new Map<Uid, string>();
  for (const [id, n] of l) { let k = 4; while (k < 6 && l.some(([o, m]) => o !== id && m.slice(0, k) === n.slice(0, k))) k++; if (!l.some(([o, m]) => o !== id && m.slice(0, k) === n.slice(0, k))) out.set(id, n.length < 6 ? n : n.slice(0, k)); }
  return out;
}
/** What a Monster may be called on the map where there is room: its name, then its last word after the first letter, whole or cut short, when no other kind is cut to the same. Never the last word alone: a Dire Wolf is no Wolf, and a Bandit Captain is not just any Captain. */
export function tagsOf(units: readonly Unit[]): Map<Uid, string[]> {
  const l = units.filter((u) => u.side === 2).map((u) => ({ u, kind: u.name.replace(/\s+\d+$/, ''), n: /\s(\d+)$/.exec(u.name)?.[1] ?? '' })), kinds = [...new Set(l.map((x) => x.kind))];
  const cuts = [(k: string): string => (k.includes(' ') ? `${k[0]}. ${k.split(' ').at(-1)!}` : k), (k: string): string => { const e = k.split(' ').at(-1)!; return k.includes(' ') && e.length > 5 ? `${k[0]}. ${e.slice(0, 4)}.` : k; }];
  return new Map(l.map(({ u, kind, n }) => [u.id, [...new Set([kind, ...cuts.filter((f) => !kinds.some((k) => k !== kind && f(k) === f(kind))).map((f) => f(kind))])].map((x) => (n ? `${x} ${n}` : x))]));
}
export function defaultPicture(u: Unit): string | undefined {
  if (u.kind === 'monster' || u.kind === 'summon' || u.kind === 'companion' || u.kind === 'hireling' || u.kind === 'npc') return u.key.replace(/^hero:/, '');
  return u.cls ? (u.cls.startsWith('cls.') ? u.cls : `cls.${u.cls}`) : u.key;
}
/** Is this one square of a thing as large as a fallen statue? Such a thing has one store of HP and a body on each of its squares. */
export const slabOf = (u: Unit, objs: readonly Obj[] | undefined): boolean => u.kind === 'thing' && u.x?.obj !== undefined && (objs?.find((x) => x.id === u.x!.obj)?.body?.length ?? 0) >= 9;
/** `more`: a label from `labelsOf`, the height of the ground under the piece, and whether its own height matters now. */
export function lookOf(u: Unit, s: Pick<State, 'groups'> & { objs?: readonly Obj[] }, o: BoardOptions, more: { label?: string; short?: string; tags?: readonly string[]; ground?: number; chosen?: boolean; slab?: boolean } = {}): Look {
  const mine = o.side ?? 0, w = worstOf(u.cond), has = (c: CondName): boolean => u.cond.some((i) => i.c === c), g = u.group ? s.groups.find((x) => x.n === u.group) : undefined;
  const all = o.maxHp?.(u) ?? u.hpMax, next = w && w !== 'knockedOut' ? WORST.filter((c) => c !== w && c !== 'prone' && WORD[c] && has(c)) : [], things = s.objs?.filter((x) => u.carry.includes(x.id)) ?? [], held = things.find((x) => shapeOf(x) === 'chest') ?? things.find((x) => x.id === u.carry[0]);
  return {
    id: u.id, form: u.side === 2 ? 'monster' : u.side === mine ? 'yours' : 'rival', size: SIDE_OF[u.sz], label: o.label?.(u) ?? more.label ?? defaultLabel(u), name: u.name.split(/[ ,]/)[0], pic: (o.picture ?? defaultPicture)(u) ?? '',
    hp: all > 0 ? Math.max(0, Math.min(1, u.hp / all)) : 1, thp: all > 0 ? Math.min(1, u.thp / all) : 0, ...(u.side === 2 ? { kind: u.name.replace(/\s+\d+$/, '') } : {}),
    acted: u.acted && !u.acting, acting: u.acting, resting: !!g && !g.awake, worst: w && w !== 'prone' ? WORD[w] : '', second: next.length ? WORD[next[0]] : '', more: next.length, prone: has('prone') || has('knockedOut'), ko: has('knockedOut') || u.hp <= 0, hidden: has('hidden') || has('invisible'), z: more.chosen || u.z !== (more.ground ?? 0) ? u.z : 0, carry: u.carry.length ? (held ? shapeOf(held) : 'objective') : '', ...(more.short ? { short: more.short } : {}), ...(more.tags ? { tags: more.tags } : {}), ...(more.slab ? { slab: true } : {}),
  };
}
/** What a sprite depends on. HP counts in thirty-seconds, so that a wound does not make a new picture for each point. */
export const lookKey = (l: Look): string => [l.form, l.size, l.label, l.name, l.pic, l.size > 1 ? l.kind ?? '' : '', Math.ceil(l.hp * 32), Math.ceil(l.thp * 8), +l.acted, +l.resting, +l.acting, l.worst, l.second, l.more, l.short ?? '', +l.prone, +l.ko, +l.hidden, l.z, l.carry, +!!l.tight, +!!l.over, +!!l.left, +!!l.right, l.far ?? 0, +!!l.broad, +!!l.next, l.tags?.[0] ?? '', +!!l.slab].join('|');

/* --------------------------------------------------------------- shapes */

export function hexagon(r: number, x = 0, y = 0): Pt[] { return Array.from({ length: 6 }, (_, i): Pt => { const a = (i / 6) * TAU; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; }); }
const trace = (g: G2, p: readonly Pt[]): void => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
/** On a very small piece nothing is left inside its frame, and the canvas refuses a radius under 0. */
const ring = (g: G2, r: number): void => { g.beginPath(); g.arc(0, 0, Math.max(0, r), 0, TAU); };

/** The outline of a side, with a paper ground inside. Returns the radius left for the picture. */
export function frame(g: G2, form: Form, r: number, d: number, quiet = false): number {
  const px = (n: number): number => Math.max(1, Math.round(n));
  g.setLineDash([]); g.lineJoin = 'miter';
  if (form === 'yours') {
    const w = Math.max(2.4 * d, r * 0.17); ring(g, r); g.fillStyle = PAPER; g.fill(); ring(g, r - w / 2); g.lineWidth = w; g.strokeStyle = INK; g.stroke(); return r - w;
  }
  if (form === 'rival') {
    const w = Math.max(1.05 * d, r * 0.05), gap = Math.max(2 * d, r * 0.1); ring(g, r); g.fillStyle = PAPER; g.fill(); g.lineWidth = w; g.strokeStyle = INK; ring(g, r - w / 2); g.stroke(); ring(g, r - w * 1.5 - gap); g.stroke(); return r - w * 2 - gap;
  }
  // A hexagon with a point on each side, a little larger than the circle so that both cover the same ground.
  const R = r * 1.07, tiny = r < 10, band = tiny ? R : Math.max(Math.min(2.7 * d, r * 0.26), r * 0.18), w = Math.max(tiny ? 1.4 : 1.1 * d, r * 0.05), inner = R - band / 0.866;
  trace(g, hexagon(R)); g.fillStyle = PAPER; g.fill();
  if (tiny) {
    // Too small for a letter: the hexagon is hatched all over while the Monster is Awake, and empty while it rests.
    if (!quiet) { g.save(); trace(g, hexagon(R)); g.clip(); g.beginPath(); const step = Math.max(2.6, r * 0.42); for (let v = -3 * R; v < 2 * R; v += step) { g.moveTo(v, -R); g.lineTo(v + 2 * R, R); } g.lineWidth = step * 0.55; g.strokeStyle = INK; g.stroke(); g.restore(); }
    trace(g, hexagon(R - w)); g.lineWidth = w * 1.5; g.strokeStyle = INK; g.stroke(); return 0;
  }
  if (!quiet) {
    g.save(); trace(g, hexagon(R)); const h = hexagon(inner); g.moveTo(h[0][0], h[0][1]); for (let i = 5; i > 0; i--) g.lineTo(h[i][0], h[i][1]); g.closePath(); g.clip('evenodd');
    const step = Math.max(2.5 * d, r * 0.105); g.beginPath(); for (let v = -2 * R; v < 2 * R; v += step) { g.moveTo(v - R, -R); g.lineTo(v + R, R); } g.lineWidth = step * 0.5; g.strokeStyle = INK; g.stroke(); g.restore();
  }
  trace(g, hexagon(R - w / 2)); g.lineWidth = w * (quiet ? 1.2 : 1.5); g.strokeStyle = INK; g.stroke(); trace(g, hexagon(inner)); g.lineWidth = w; g.stroke();
  return inner * 0.866;
}

export interface Portraits { get(pic: string, px: number): HTMLCanvasElement | null }

/** Below this many device pixels a piece is a shape and a letter: 28 CSS pixels a square, or 26 for a large one. Above it, its picture. */
/** From this many CSS pixels a square on, a small piece with a face has room for signs beside it. Below, they would hide the face: a paler one has acted or rests, and the lists have the rest. */
const SIGNS = 26;
export const small = (p: number, d: number, size = 1): boolean => p < (size > 1 ? 26 : 28) * d;
/** Text on a piece in device pixels: the book's 9 points from 46 CSS pixels a square, and never under 10 CSS pixels. */
const words = (p: number, d: number): number => (p >= 46 * d ? Math.max(12 * d, Math.min(p * 0.17, 14 * d)) : 10 * d);

/** The rim of a small piece with a face: one thick line for yours, two for a rival, and a hexagon for a Monster, drawn as thin as can still be told apart. Returns how far the face reaches. */
function slim(g: G2, l: Look, r: number, d: number): number {
  g.setLineDash([]); g.lineJoin = 'miter'; g.strokeStyle = INK; g.fillStyle = PAPER;
  if (l.form === 'monster') { const R = r * 1.1, w = Math.max(1.1 * d, r * 0.1) * (l.resting ? 0.7 : 1.4); trace(g, hexagon(R)); g.fill(); trace(g, hexagon(R - w / 2)); g.lineWidth = w; g.stroke(); return (R - w / 0.866) * 0.866; }
  ring(g, r * 1.06); g.fill();
  if (l.form === 'yours') { const w = Math.max(1.8 * d, r * 0.17); ring(g, r * 1.06 - w / 2); g.lineWidth = w; g.stroke(); return r * 1.06 - w; }
  const w = Math.max(0.8 * d, r * 0.05), gap = Math.max(1 * d, r * 0.09); g.lineWidth = w; ring(g, r * 1.06 - w / 2); g.stroke(); ring(g, r * 1.06 - w * 1.5 - gap); g.stroke(); return r * 1.06 - 2 * w - gap;
}

/** How much wider than its height a hexagon is, and a hair over: the picture reaches into the corners on both sides. */
const CORNERS = 1.16;

/** Draws a piece with its middle at the origin. `p` is the side of its footprint in device pixels, `d` device pixels for each CSS pixel. */
export function drawPiece(g: G2, l: Look, p: number, d: number, art: Portraits): void {
  if (l.slab) {
    const img = art.get(l.pic, p);
    if (img) { g.fillStyle = PAPER; g.fillRect(-p / 2, -p / 2, p, p); g.imageSmoothingQuality = 'high'; g.drawImage(img, -p / 2, -p / 2, p, p); g.strokeStyle = SOFT; g.lineWidth = d; g.globalAlpha = 0.5; g.strokeRect(-p / 2, -p / 2, p, p); g.globalAlpha = 1; return; }
  }
  const tiny = small(p, d, l.size), r = p * 0.465, down = l.prone;
  g.lineCap = 'butt'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  if (l.acting) rays(g, r, d, l.form);
  g.save();
  // Only the rim is broken up: the face, or the letter, stays.
  if (l.hidden) g.globalAlpha = 0.92;
  // Someone who is down lies flat: the piece is squashed onto its square, and the picture lies on its side.
  // With somebody right below, the word and the bar cover its lower half: it then lies a little higher, and less flat, and the face moves into what stays free.
  const cramped = !tiny && !!l.tight && p < 52 * d && (down || !!l.worst), flat = down ? (cramped ? 0.8 : 0.7) : 1;
  if (down) { g.translate(0, tiny ? (p >= 24 * d || (p >= 18 * d && !l.tight) ? -r * 0.12 : r * 0.2) : cramped ? -r * 0.32 : -r * 0.04); g.scale(1.05, flat); }
  const solid = tiny && l.form === 'yours'; let room = r, drawn = false;
  // A face stands on every piece at every zoom (owner). Letters only stand in until it is loaded, or where the book has none.
  const face = l.pic && p >= 7 * d ? art.get(l.pic, tiny ? 48 : r * 1.8) : null;
  if (tiny && face) room = slim(g, l, r, d); else if (solid) { ring(g, r); g.fillStyle = INK; g.fill(); } else room = frame(g, l.form, r, d, l.form === 'monster' && l.resting);
  if (l.pic) {
    const side = room * 2, img = tiny ? face : art.get(l.pic, side);
    if (img) {
      drawn = true; g.save(); if (l.form === 'monster') trace(g, hexagon(room / 0.866 - 0.5)); else ring(g, room - 0.5); g.clip();
      // The ring lies flat, and the face in it stays upright, so that it can still be known.
      if (down) g.scale(1, 1 / flat);
      const lift = cramped ? r * (!l.ko && (l.hp < 1 || l.thp > 0) ? 0.22 : 0.1) : 0, s = (l.form === 'monster' ? side * CORNERS : side) * (lift ? 0.88 : 1); g.globalAlpha *= l.ko ? 0.7 : l.resting ? 0.8 : l.acted ? 0.62 : 1; g.imageSmoothingQuality = 'high'; g.drawImage(img, -s / 2, -s / 2 - lift, s, s); g.restore();
    }
  }
  if (!drawn && room > 0 && !tiny && l.form === 'monster') {
    // The book has no picture of it: its letters are its arms then, white on a black shield, so that nobody waits for a face.
    const t = l.label, a = room * 0.78, top = -room * 0.8; g.save(); if (down) g.scale(1, 1.25);
    g.beginPath(); g.moveTo(-a, top); g.lineTo(a, top); g.lineTo(a, top + a * 0.9); g.bezierCurveTo(a, top + a * 1.6, a * 0.4, top + a * 1.95, 0, top + a * 2.2); g.bezierCurveTo(-a * 0.4, top + a * 1.95, -a, top + a * 1.6, -a, top + a * 0.9); g.closePath();
    if (l.acted || l.resting) g.globalAlpha *= 0.6; g.fillStyle = INK; g.fill(); const size = a * (t.length > 2 ? 0.9 : t.length > 1 ? 1.2 : 1.6); g.font = `600 ${size.toFixed(1)}px ${/\d/.test(t) ? LABEL : NAME}`; g.fillStyle = PAPER; g.textBaseline = 'middle'; g.fillText(t, 0, top + a * 0.95); g.restore();
  } else if (!drawn && room > 0) {
    // A shape with its letter or number, as in the book's diagrams.
    // Without room for the number, the letters still say what kind of Monster it is, as in the list of packs.
    const t = tiny && p < 11 * d ? '' : tiny && p < 18 * d && l.label.length > 2 ? l.label.replace(/\d+$/, '') : l.label, long = t.length > 1, size = tiny ? room * (t.length > 2 ? 0.9 : long ? 1.08 : 1.42) * (r < 14 && l.form === 'monster' ? 1.16 : 1) : room * (long ? 0.92 : 1.25);
    g.save(); if (down) g.scale(1, tiny ? 1 / flat : 1.25); g.font = tiny ? `700 ${size.toFixed(1)}px ${LABEL}` : `600 ${size.toFixed(1)}px ${/\d/.test(t) ? LABEL : NAME}`;
    if (solid && l.acted && !l.ko && p < 24) { g.beginPath(); g.moveTo(-r * 0.45, 0); g.lineTo(-r * 0.1, r * 0.36); g.lineTo(r * 0.5, -r * 0.36); g.lineWidth = Math.max(1.3 * d, r * 0.24); g.strokeStyle = PAPER; g.stroke(); g.restore(); g.restore(); return; }
    if (solid && l.acted && !l.ko) g.globalAlpha *= 0.6;
    g.fillStyle = solid ? PAPER : l.acted || (l.resting && !tiny) ? SOFT : INK; g.textBaseline = 'middle'; g.fillText(t, 0, size * 0.045); g.restore();
  }
  g.restore();
  if (l.hidden) veil(g, r, d);
  // Where the word KO has room, the letter stays free of the cross.
  if (l.ko && !(tiny && p >= 24 * d)) { const q = r * (tiny ? 0.6 : 0.5), up = tiny ? 0 : -r * 0.06; g.lineCap = 'round'; for (const [w, ink] of [[r * 0.16 + 1.8 * d, PAPER], [Math.max(1.4 * d, r * 0.1), INK]] as const) { g.lineWidth = w; g.strokeStyle = ink; g.beginPath(); g.moveTo(-q, up - q * 0.8); g.lineTo(q, up + q * 0.8); g.moveTo(q, up - q * 0.8); g.lineTo(-q, up + q * 0.8); g.stroke(); } g.lineCap = 'butt'; }
}
/** About where the name of a piece hangs, from its middle, in the units of `p`: what else is written on the map keeps clear of it. Null where it has none. */
export function nameAt(l: Look, p: number, d: number): { x: number; y: number; w: number; h: number } | null {
  if (l.slab || small(p, d, l.size)) return null;
  const aside = (p / l.size) * 0.46, far = l.far ?? 0, outL = l.left ? aside * (far & 1 ? 2 : 1) : 0, outR = l.right ? aside * (far & 2 ? 2 : 1) : 0, room = p + outL + outR, wide = (t: string): number => (l.form === 'monster' ? t.length * 3.6 + 21 : t.length * 5 + 6) * d;
  const t = [...(l.tags ?? []), l.name].filter((x) => wide(x) <= room).sort((a, b) => b.length - a.length)[0] ?? l.short ?? l.label, half = wide(t) / 2, low = -p / 2 - outL + half, high = p / 2 + outR - half;
  return { x: low > high ? 0 : half * 2 <= p ? low + outL : Math.max(low, Math.min(high, 0)), y: -p / 2 + 1.6 * d, w: half, h: 7 * d };
}
/** Words, numbers, and the HP bar of a piece. They lie over all pieces, so that a neighbour never hides them. No word is wider than the piece it belongs to, and none lies over the HP bar. */
export function drawBadges(g: G2, l: Look, p: number, d: number, pictured: boolean): void {
  if (l.slab) return;
  const tiny = small(p, d, l.size), r = p * 0.465, text = words(p, d), hurt = !l.ko && (l.hp < 1 || l.thp > 0), aside = (p / l.size) * 0.46;
  /** Bands with a word each at the foot of the piece, and the bar over them. Where nobody stands below, they reach out a little. */
  const foot = (rows: string[], size: number, low: number, out: number, w: number, h: number): void => {
    const pitch = size * 1.16 + 2.4 * d, end = p / 2 + (l.tight ? 0 : Math.min(out, rows.length * pitch)), top = end - rows.length * pitch;
    if (hurt) bar(g, 0, Math.min(rows.length ? top - h / 2 - 1.4 * d : low, low, l.tight ? p / 2 - h / 2 - 2.4 * d : Infinity), w, h, l, d);
    rows.forEach((t, i) => ribbon(g, t, 0, top + (i + 0.5) * pitch, size, d, l.broad ? p + aside * 2 : p));
  };
  if (tiny) {
    if (p < 24) return;
    // A piece from 18 pixels on still has room for the word, as long as nobody stands below it.
    const roomy = p >= 24 * d || (p >= 18 * d && !l.tight), ail = l.ko ? 'KO' : l.worst ? BRIEF[l.worst] ?? l.worst : l.prone ? 'Prone' : '', two = !l.ko && !!l.second && !!l.broad;
    foot(ail && roomy ? [two ? `${ail}, ${l.more > 1 ? `+${l.more}` : BRIEF[l.second] ?? l.second}` : ail] : [], 8.5 * d, r, 12 * d, p * 0.8, Math.max(2.6 * d, p * 0.12));
    // With somebody right below, the word and the bar stand on the piece itself, and cover its letter: it goes to the upper edge then, or nobody would know who it is.
    const named = !!l.tight && !!l.label && (l.form === 'monster' ? !!ail && roomy : !!ail || (hurt && !roomy)), side = named ? 1.2 : 0.8;
    // Each of a kind has a face of its own, and the number says which one the log means.
    const nth = pictured && !named ? /\d+$/.exec(l.label)?.[0] : undefined; if (nth && p >= SIGNS * d) plate(g, nth, -r * 0.78, l.worst && !l.ko && !roomy ? r * 0.3 : -r * 0.62, Math.max(7.5 * d, Math.min(p * 0.34, 9 * d)), d);
    if (named) { if (l.form === 'monster') plate(g, l.label, 0, -p / 2 + 3.2 * d, 8.5 * d, d); else tag(g, l.label, 0, -p / 2 + (roomy ? 3.2 : 1.6) * d, (roomy ? 8.5 : 7.5) * d, d, l.form === 'yours'); }
    if (l.acted && !l.ko && l.form !== 'monster' && (!pictured || p >= SIGNS * d)) tick(g, r * (named ? 1.2 : 0.82), -r * 0.74, Math.max(4 * d, p * 0.15), d);
    if (l.resting && (!pictured || p >= SIGNS * d)) sign(g, 'z', r * 0.8, named ? r * 0.62 : -r * 0.66, Math.max(6.5 * d, p * 0.36), d);
    // The word itself, as far as there is room for it. A piece that is smaller still has only the sign, and so has a second condition with somebody right below.
    if (l.worst && !l.ko && (!roomy || (l.second && !two)) && (!pictured || p >= SIGNS * d)) tag(g, roomy ? `+${l.more}` : '!', -r * side, -r * 0.74, Math.max(7.5 * d, p * 0.32), d, true);
    if (l.carry) { const s = Math.max(10 * d, p * 0.4); goods(g, l.carry, l.next ? inside(p, s, d) : -r * 1.12, l.worst && !l.ko && (!roomy || (l.second && !two)) ? r * 0.3 : -r * 0.72, s, d); }
    if (l.z && p >= 24 * d) height(g, l.z, p / 2, r * 0.24, 8.5 * d, d);
    return;
  }
  // Tag at the top left, state at the top right, HP and the conditions below, height on the right.
  const big = p >= 46 * d, say = (w: string): string => (big && p >= 52 * d ? w : BRIEF[w] ?? w), roomy = p >= 72 * d;
  // A small piece has room for one band. Both conditions stand in it where the squares beside it are free, or in two bands where nobody stands below, and otherwise their number.
  const more = l.second ? `${say(l.second)}${l.more > 1 ? ` +${l.more - 1}` : ''}` : '', slim = !more ? [say(l.worst)] : l.more === 1 && l.broad ? [`${say(l.worst)}, ${more}`] : !l.tight ? [say(l.worst), more] : [`${say(l.worst)} +${l.more}`];
  const rows = l.worst && !l.ko && p < 52 * d ? slim : l.ko ? [p > 90 * d ? 'Knocked Out' : 'KO'] : l.worst ? [say(l.worst), ...(l.more === 1 && l.second ? [say(l.second)] : l.more > 1 ? (roomy ? [say(l.second), ...(l.more > 2 ? [`+${l.more - 1} more`] : [])] : [more]) : [])] : l.prone ? ['Prone'] : [];
  // The face is what the piece is known by: the name stands a little over the edge, and what is carried and the height keep to the lower corners.
  const cramped = !!l.tight && p < 52 * d && rows.length > 0, free = !rows.length && !hurt, top = -p / 2 + (l.size > 1 ? 0.6 : cramped && !l.over ? -4 : 1.6) * d, full = l.form !== 'monster' && p >= 56 * d * l.size, far = l.far ?? 0, outL = l.left ? aside * (far & 1 ? 2 : 1) : 0, outR = l.right ? aside * (far & 2 ? 2 : 1) : 0, room = p + outL + outR;
  // The whole name wherever it has room, also over a free square beside the piece, and in slightly smaller letters before it is cut. Next to others it is cut short.
  let called = 9.4 * d;
  const fits = (t: string): boolean => [9.4 * d, 8.6 * d].some((n) => { g.font = `700 ${n.toFixed(1)}px ${LABEL}`; const ok = g.measureText(t).width + n * (l.form === 'monster' ? 1.7 : 0.5) + 2 * d <= room; if (ok) called = n; return ok; });
  const mark = l.form === 'monster' ? (l.tags ?? []).find(fits) ?? l.label : full || fits(l.name) ? l.name : l.short || l.label, wide = mark.length > 3;
  let edge = NaN;
  if (pictured) {
    const foe = l.form === 'monster', put = (t: string, x: number, y: number, size: number): void => (foe ? plate(g, t, x, y, size, d) : tag(g, t, x, y, size, d, l.form === 'yours'));
    if (wide && !full) { const size = called; g.font = `700 ${size.toFixed(1)}px ${LABEL}`; const half = (g.measureText(mark).width + size * (foe ? 1.5 : 0.5)) / 2, low = -p / 2 - outL + half - (outL ? d : -d * 0.8), high = p / 2 + outR - half + (outR ? d : -d * 0.8); put(mark, low > high ? 0 : half * 2 <= p + 2 * d ? low + outL : Math.max(low, Math.min(high, 0)), l.over ? -p / 2 + size * 0.6 + 1.6 * d : top, size); }
    else { const size = wide ? 12 * d : big ? text : 10 * d; g.font = `700 ${size.toFixed(1)}px ${LABEL}`;
      // It reaches no further left than the piece itself, so that the edge of the view cuts neither.
      const half = foe ? Math.max(size * 0.8, g.measureText(mark).width + size * 0.2) / 2 + size * 0.372 + 1.5 * d : Math.max(size * 1.05, g.measureText(mark).width + size * 0.5) / 2 + 1.6 * d, x = wide ? 0 : Math.max(-r * 0.8, -p / 2 + half); put(mark, x, wide ? -p / 2 + (l.over ? size * 0.6 : 0) + d : l.over && !big ? -p / 2 + size * 0.6 + 1.6 * d : big ? -r * 0.8 : top, size); if (!wide) edge = x + Math.max(size * 1.05, g.measureText(mark).width + size * (foe ? 0.9 : 0.5)) / 2; }
  }
  if (l.resting) { const room = !wide && (p >= 88 * d || (l.size > 1 && big)); const size = big ? text : 9 * d;
    // The z joins on to the label: what the two would leave of the border between them looks like a sign of its own.
    tag(g, room ? 'Resting' : 'z', room ? r * 0.6 : Number.isNaN(edge) ? r * 0.8 : edge + size * 0.55, Number.isNaN(edge) && !room ? r * (l.over ? 0.14 : -0.16) : big ? -r * 0.8 : l.over ? -p / 2 + size * 0.6 + 1.6 * d : top, size, d, false); }
  else if (l.acted && !l.ko) { const q = Math.max(4.8 * d, r * 0.21); tick(g, Number.isNaN(edge) ? r * (cramped ? 0.98 : 0.76) : Math.min(Math.max(r * 0.76, edge + q + 1.6 * d), p / 2 + q), wide && !full ? r * (l.over ? 0.14 : -0.16) : -r * 0.74, q, d); }
  if (l.z) height(g, l.z, p / 2 + (l.size > 1 || big ? 0 : 1.5 * d), r * (free ? 0.74 : hurt && !rows.length ? 0.44 : l.acted && wide && !full ? (l.over ? 0.72 : 0.42) : 0.2), big ? text : 9 * d, d);
  if (!pictured && l.size > 1 && l.kind) { const w = l.kind.split(' '), cut = Math.ceil(w.length / 2); g.font = `700 ${(10 * d).toFixed(1)}px ${LABEL}`; const wide1 = (t: string): number => g.measureText(t).width + 18 * d, room1 = p + 2 * Math.min(outL, outR); const lines = p < 52 * d && wide1(l.kind) > room1 ? [(l.tags ?? []).find((t) => wide1(t) <= room1)].filter((t) => t !== undefined) : w.length > 1 && wide1(l.kind) > room1 ? [w.slice(0, cut).join(' '), w.slice(cut).join(' ')] : [l.kind]; lines.forEach((t, i) => (l.form === 'monster' ? plate(g, t, 0, -p / 2 + (p < 52 * d ? 1.6 : 5) * d + i * 13 * d, 10 * d, d) : tag(g, t, 0, -p / 2 + 5 * d + i * 11.5 * d, 10 * d, d, l.form === 'yours'))); }
  foot(rows, text, r * 0.92, rows.length > 1 && l.size === 1 ? p * 0.5 : (p < 52 * d ? 11 : 7) * d, p * 0.84, Math.max((cramped ? 3.8 : 4.6) * d, p * 0.095));
  if (l.carry) { const s = Math.max((l.next && !big ? 11 : 13) * d, Math.min(p * 0.36, 26 * d)), x = -r * (l.size > 1 || big ? 0.84 : 1.12); 
    // A name that keeps inside its own square stands lower, so the load goes under it, and outside the ring where that square is free: it covers neither the name nor the face.
    const low = l.over && !big && wide, y = low ? Math.max(r * 0.12, -p / 2 + called * 1.2 + 3 * d + s * 0.56) : r * (free ? 0.62 : 0.12);
    goods(g, l.carry, l.next ? Math.max(x, inside(p, s, d)) : low ? -p / 2 - s * 0.3 : x, y, s, d); }
}
/** Where the ring round a load just keeps inside the left edge of its own square. */
const inside = (p: number, s: number, d: number): number => -p / 2 + s * 0.56 + 1.6 * d;
/** What a piece carries: the thing itself, as it lies on the ground, small and in a ring. */
function goods(g: G2, what: Shape, x: number, y: number, p: number, d: number): void {
  g.save(); g.translate(x, y); ring(g, p * 0.56 + 1.4 * d); g.fillStyle = PAPER; g.fill(); ring(g, p * 0.56); g.lineWidth = Math.max(1.2 * d, p * 0.06); g.strokeStyle = INK; g.stroke(); g.scale(0.94, 0.94); drawObject(g, what, p, d * 0.8); g.restore();
}

/** Marks the combatant that acts: strokes of an engraver's glory. */
function rays(g: G2, r: number, d: number, form: Form): void {
  const n = 20, a0 = form === 'monster' ? 1.13 : 1.09, w = Math.max(2.2 * d, r * 0.1);
  const draw = (k: number, ink: string): void => { g.strokeStyle = ink; g.lineWidth = w + k; g.beginPath(); for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * TAU, e = a0 + (i % 2 ? 0.16 : 0.27) + 0.02 * rnd(3, i); g.moveTo(Math.cos(a) * r * a0, Math.sin(a) * r * a0); g.lineTo(Math.cos(a) * r * e, Math.sin(a) * r * e); } g.stroke(); };
  ring(g, r * (a0 + 0.29)); g.fillStyle = PAPER; g.fill(); draw(0, INK);
}
/** Paper stripes over the rim of a piece that few can see. */
function veil(g: G2, r: number, d: number): void {
  g.save(); ring(g, r * 1.08); g.moveTo(r * 0.74, 0); g.arc(0, 0, r * 0.74, 0, Math.PI * 2, true); g.clip('evenodd'); g.beginPath(); const s = Math.max(4 * d, r * 0.26); for (let y = -r * 1.1; y < r * 1.1; y += s) { g.moveTo(-r * 1.1, y); g.lineTo(r * 1.1, y); } g.lineWidth = s * 0.5; g.strokeStyle = PAPER; g.stroke(); g.restore();
}
function bar(g: G2, x: number, y: number, w: number, h: number, l: Look, d: number): void {
  const e = Math.max(1, Math.round(d)), X = Math.round(x - w / 2), Y = Math.round(y - h / 2), W = Math.round(w), H = Math.max(2, Math.round(h));
  g.fillStyle = PAPER; g.fillRect(X - 2 * e, Y - 2 * e, W + 4 * e, H + 4 * e); g.fillStyle = INK; g.fillRect(X - e, Y - e, W + 2 * e, H + 2 * e); g.fillStyle = PAPER; g.fillRect(X, Y, W, H);
  const v = l.hp > 0 ? Math.max(e, Math.round(W * Math.min(1, Math.ceil(l.hp * 32) / 32))) : 0; g.fillStyle = INK; g.fillRect(X, Y, v, H);
  // A notch at the half: the empty part of a short bar is else read as the full one.
  if (W >= 14 * d) { const m = X + Math.round(W / 2); g.fillStyle = v > W / 2 ? PAPER : INK; g.fillRect(m, Y, e, H); g.fillStyle = INK; g.fillRect(m, Y - 2 * e, e, e); g.fillRect(m, Y + H + e, e, e); }
  // Shorter ones at the quarters, on a bar long enough to tell them apart: on a small one they hide where the black ends.
  if (W >= 60 * d) for (const f of [0.25, 0.75]) { const m = X + Math.round(W * f); g.fillStyle = v > W * f ? PAPER : INK; g.fillRect(m, Y + (H >> 1), e, H - (H >> 1)); }
  // Temporary HP: a hollow piece after the end of the bar.
  if (l.thp > 0) { const t = Math.max(4 * e, Math.round(W * Math.min(0.5, l.thp))), T = Math.max(H, 2 * e); g.fillStyle = PAPER; g.fillRect(X + W + e, Y - 2 * e, t + 3 * e, T + 4 * e); g.fillStyle = INK; g.fillRect(X + W + e, Y - e, t + e, T + 2 * e); g.fillStyle = PAPER; g.fillRect(X + W + e, Y, t, T); }
}
/** How high somebody stands, with an arrow up or down, so that it is not read as a distance. It ends at the right edge of the piece. */
function height(g: G2, z: number, right: number, y: number, size: number, d: number): void {
  g.font = `700 ${size.toFixed(1)}px ${LABEL}`; const t = `${Math.abs(z)}"`, a = size * 0.62, w = g.measureText(t).width + a + size * 0.55, h = size * 1.14, e = Math.max(1, d), x = right - w, k = z < 0 ? -1 : 1;
  g.fillStyle = PAPER; g.fillRect(x - 1.6 * e, y - h / 2 - 1.6 * e, w + 3.2 * e, h + 3.2 * e); g.fillStyle = INK; g.fillRect(x, y - h / 2, w, h); g.fillStyle = PAPER; g.fillRect(x + e, y - h / 2 + e, w - 2 * e, h - 2 * e);
  const m = x + size * 0.2 + a / 2; g.fillStyle = INK; g.beginPath(); g.moveTo(m, y - k * size * 0.4); g.lineTo(m + a / 2, y + k * size * 0.02); g.lineTo(m + a * 0.16, y + k * size * 0.02); g.lineTo(m + a * 0.16, y + k * size * 0.4); g.lineTo(m - a * 0.16, y + k * size * 0.4); g.lineTo(m - a * 0.16, y + k * size * 0.02); g.lineTo(m - a / 2, y + k * size * 0.02); g.closePath(); g.fill();
  g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(t, x + size * 0.28 + a, y + size * 0.06); g.textAlign = 'center';
}
/** The label of a Monster: as its hexagon, with a point on each side, and never black, which is for your own. */
export function plate(g: G2, t: string, x: number, y: number, size: number, d: number): void {
  g.font = `700 ${size.toFixed(1)}px ${LABEL}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = Math.max(size * 0.8, g.measureText(t).width + size * 0.2) / 2, h = size * 0.6, e = Math.max(1.2, 1.3 * d);
  const shape = (o: number): Pt[] => [[x - w - h * 0.62 - o, y], [x - w - o * 0.5, y - h - o], [x + w + o * 0.5, y - h - o], [x + w + h * 0.62 + o, y], [x + w + o * 0.5, y + h + o], [x - w - o * 0.5, y + h + o]];
  trace(g, shape(1.6 * e)); g.fillStyle = PAPER; g.fill(); trace(g, shape(0)); g.lineWidth = e; g.lineJoin = 'miter'; g.strokeStyle = INK; g.stroke(); g.fillStyle = INK; g.fillText(t, x, y + size * 0.06);
}
export function tag(g: G2, t: string, x: number, y: number, size: number, d: number, black: boolean): void {
  g.font = `700 ${size.toFixed(1)}px ${LABEL}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = Math.max(size * 1.05, g.measureText(t).width + size * 0.5), h = size * 1.14, e = Math.max(1, d);
  g.fillStyle = PAPER; g.fillRect(x - w / 2 - 1.6 * e, y - h / 2 - 1.6 * e, w + 3.2 * e, h + 3.2 * e); g.fillStyle = INK; g.fillRect(x - w / 2, y - h / 2, w, h);
  if (!black) { g.fillStyle = PAPER; g.fillRect(x - w / 2 + e, y - h / 2 + e, w - 2 * e, h - 2 * e); }
  g.fillStyle = black ? PAPER : INK; g.fillText(t, x, y + size * 0.06);
}
/** A black band with a word in it, always with the two notched tails that say 'a condition'. It is hardly wider than `max`: the letters give way first, down to 7.5 pixels. */
function ribbon(g: G2, t: string, x: number, y: number, size: number, d: number, max: number): void {
  const set = (n: number): number => { size = n; g.font = `700 ${n.toFixed(1)}px ${LABEL}`; return g.measureText(t).width; };
  let w = set(size); const full = size * 1.16, least = Math.max(2.6 * d, full * 0.22), room = max - 2 * (least + 1.2 * d); if (w > room) w = set(Math.max(size * (room / w), 7.5 * d));
  const h = full, pad = Math.max(1.2 * d, Math.min(size * 0.3, (max - w) / 2 - least)), q = Math.max(least, Math.min(h * 0.32, (max - w) / 2 - pad)), a = x - w / 2 - pad, b = x + w / 2 + pad, e = 1.2 * d;
  trace(g, [[a - q - e, y - h / 2 - e], [b + q + e, y - h / 2 - e], [b + e, y], [b + q + e, y + h / 2 + e], [a - q - e, y + h / 2 + e], [a - e, y]]); g.fillStyle = PAPER; g.fill();
  trace(g, [[a - q, y - h / 2], [b + q, y - h / 2], [b, y], [b + q, y + h / 2], [a - q, y + h / 2], [a, y]]); g.fillStyle = INK; g.fill(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = PAPER; g.fillText(t, x, y + size * 0.06);
}
function sign(g: G2, t: string, x: number, y: number, size: number, d: number): void { g.font = `700 ${size.toFixed(1)}px ${LABEL}`; g.textAlign = 'center'; g.textBaseline = 'middle'; haloText(g, t, x, y, 1.7 * d); }
function tick(g: G2, x: number, y: number, r: number, d: number): void {
  g.beginPath(); g.arc(x, y, r + 1.6 * d, 0, TAU); g.fillStyle = PAPER; g.fill(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = INK; g.fill();
  g.beginPath(); g.moveTo(x - r * 0.46, y + r * 0.04); g.lineTo(x - r * 0.12, y + r * 0.42); g.lineTo(x + r * 0.5, y - r * 0.4); g.lineWidth = Math.max(1.4 * d, r * 0.26); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = PAPER; g.stroke(); g.lineCap = 'butt';
}
/** The book's objective sign: a diamond with a cross. */
export function gem(g: G2, x: number, y: number, r: number, d: number, ink = true): void {
  const p = (q: number): Pt[] => [[x, y - q], [x + q, y], [x, y + q], [x - q, y]]; trace(g, p(r + 2 * d)); g.fillStyle = PAPER; g.fill(); trace(g, p(r)); g.fillStyle = ink ? INK : PAPER; g.fill(); g.lineWidth = Math.max(1.2 * d, r * 0.13); g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.moveTo(x - r * 0.42, y); g.lineTo(x + r * 0.42, y); g.moveTo(x, y - r * 0.42); g.lineTo(x, y + r * 0.42); g.strokeStyle = ink ? PAPER : INK; g.lineWidth = Math.max(1.2 * d, r * 0.16); g.stroke();
}

/* --------------------------------------------------------------- caches */

/** Small copies of the book's pictures, one for each step of size. Loads them one after the other. A picture that could not be read is asked for again, a little later each time: no piece stays blank for the rest of a battle because a phone was short of memory once. */
export class PortraitStore implements Portraits {
  #art: ArtSource | undefined; #done: () => void; #have = new Map<string, HTMLCanvasElement>(); #none = new Set<string>(); #fails = new Map<string, number>(); #wait = new Set<string>(); #queue: { pic: string; px: number }[] = []; #busy = false; #dead = false;
  constructor(art: ArtSource | undefined, done: () => void) { this.#art = art; this.#done = done; }
  get(pic: string, px: number): HTMLCanvasElement | null {
    if (!this.#art || this.#none.has(pic)) return null;
    const step = px <= 48 ? 48 : px <= 96 ? 96 : px <= 192 ? 192 : 384, key = `${pic}@${step}`, hit = this.#have.get(key); if (hit) return hit;
    if (!this.#wait.has(pic) && !this.#queue.some((q) => q.pic === pic && q.px === step)) { this.#queue.push({ pic, px: step }); void this.#next(); }
    for (const other of [384, 192, 96, 48]) { const h = this.#have.get(`${pic}@${other}`); if (h) return h; }
    return null;
  }
  async #next(): Promise<void> {
    if (this.#busy) return; this.#busy = true; let fresh = false;
    while (this.#queue.length && !this.#dead) {
      const q = this.#queue[0], art = this.#art!, id = art.entry(q.pic);
      if (!id) this.#none.add(q.pic); else try { const c = art.crop(id), img = await art.load(c.art); if (!this.#dead) { this.#have.set(`${q.pic}@${q.px}`, shrink(img, c, q.px)); fresh = true; this.#fails.delete(q.pic); } } catch { this.#later(q.pic); }
      this.#queue.shift(); if (fresh && (this.#queue.length === 0 || this.#queue.length % 4 === 0)) { fresh = false; this.#done(); }
    }
    this.#busy = false;
  }
  #later(pic: string): void {
    const n = this.#fails.get(pic) ?? 0; this.#fails.set(pic, n + 1); this.#wait.add(pic);
    setTimeout(() => { this.#wait.delete(pic); if (!this.#dead) this.#done(); }, Math.min(10_000, 250 * 2 ** n));
  }
  /** Room for 90 pictures of the usual size. */
  trim(): void { if (this.#have.size > 90) for (const [k, el] of [...this.#have].slice(0, 30)) { el.width = el.height = 0; this.#have.delete(k); } }
  clear(): void { this.#dead = true; for (const el of this.#have.values()) el.width = el.height = 0; this.#have.clear(); }
}
/** Halves a picture step by step, which keeps engraved lines from breaking up, then lays it down twice so that it stays black. */
export function shrink(img: CanvasImageSource, c: { x: number; y: number; s: number; flip?: boolean }, px: number): HTMLCanvasElement {
  let s = Math.max(px, Math.min(1024, px * 2 ** Math.max(0, Math.floor(Math.log2(c.s / px))))), a = makeCanvas(s, s);
  a.g.imageSmoothingQuality = 'high'; if (c.flip) a.g.transform(-1, 0, 0, 1, s, 0); a.g.drawImage(img, c.x, c.y, c.s, c.s, 0, 0, s, s);
  while (s > px) { const n = Math.max(px, Math.round(s / 2)), b = makeCanvas(n, n); b.g.imageSmoothingQuality = 'high'; b.g.drawImage(a.el, 0, 0, s, s, 0, 0, n, n); a.el.width = a.el.height = 0; a = b; s = n; }
  if (px <= 96) { const b = makeCanvas(px, px); b.g.drawImage(a.el, 0, 0); b.g.globalAlpha = px <= 48 ? 0.2 : 0.3; b.g.drawImage(a.el, 0, 0); a.el.width = a.el.height = 0; return b.el; }
  return a.el;
}

interface Sprite { el: HTMLCanvasElement; pad: number; used: number }
/** Finished pieces, one picture for each look and zoom. */
export class Sprites {
  #have = new Map<string, Sprite>(); #tick = 0;
  /** `draw` gets a context whose origin is the middle of the piece. */
  get(key: string, p: number, draw: (g: G2) => void, /** How far a name reaches out beyond the piece, in pixels. */ out = 0): Sprite {
    const id = `${key}@${p}`; let s = this.#have.get(id); this.#tick++;
    if (!s) { const pad = Math.ceil(Math.max(p * 0.32 + 26, out + 8)), { el, g } = makeCanvas(Math.min(4096, p + 2 * pad), Math.min(4096, p + 2 * pad)); g.translate(el.width / 2, el.height / 2); draw(g); s = { el, pad, used: this.#tick }; this.#have.set(id, s); this.#trim(); }
    s.used = this.#tick; return s;
  }
  #trim(): void { if (this.#have.size < 220) return; const old = [...this.#have].sort((a, b) => a[1].used - b[1].used).slice(0, 80); for (const [k, s] of old) { s.el.width = s.el.height = 0; this.#have.delete(k); } }
  /** Forgets every picture, for example when a portrait has arrived or a typeface has loaded. */
  clear(): void { for (const s of this.#have.values()) s.el.width = s.el.height = 0; this.#have.clear(); }
  get count(): number { return this.#have.size; }
}

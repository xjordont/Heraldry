// Combatants. The outline tells the side, never the picture: yours a thick black ring, the rival's a thin double ring,
// Monsters a hexagon with a hatched border. Everything else on a piece is a word, a number, or a posture.
import type { CondName, SizeCode, State, Uid, Unit } from '../engine/types.ts';
import { rnd } from './noise.ts';
import { haloText, INK, LABEL, makeCanvas, NAME, PAPER, SOFT } from './pen.ts';
import type { G2, Pt } from './pen.ts';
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
  /** The one condition to show in words, and how many more there are. */
  worst: string; more: number;
  prone: boolean; ko: boolean; hidden: boolean;
  /** Elevation in inches. */
  z: number;
  carry: number;
  /** Someone stands right below on the page, so the word for a condition goes over the piece and not under it. */
  tight?: boolean;
  /** What kind of Monster it is, for a large piece without a picture. */
  kind?: string;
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
export function defaultPicture(u: Unit): string | undefined {
  if (u.kind === 'monster' || u.kind === 'summon' || u.kind === 'companion' || u.kind === 'hireling' || u.kind === 'npc') return u.key.replace(/^hero:/, '');
  return u.cls ? (u.cls.startsWith('cls.') ? u.cls : `cls.${u.cls}`) : u.key;
}
/** `more`: a label from `labelsOf`, the height of the ground under the piece, and whether its own height matters now. */
export function lookOf(u: Unit, s: Pick<State, 'groups'>, o: BoardOptions, more: { label?: string; ground?: number; chosen?: boolean } = {}): Look {
  const mine = o.side ?? 0, w = worstOf(u.cond), has = (c: CondName): boolean => u.cond.some((i) => i.c === c), g = u.group ? s.groups.find((x) => x.n === u.group) : undefined;
  const all = o.maxHp?.(u) ?? u.hpMax;
  return {
    id: u.id, form: u.side === 2 ? 'monster' : u.side === mine ? 'yours' : 'rival', size: SIDE_OF[u.sz], label: o.label?.(u) ?? more.label ?? defaultLabel(u), name: u.name.split(/[ ,]/)[0], pic: (o.picture ?? defaultPicture)(u) ?? '',
    hp: all > 0 ? Math.max(0, Math.min(1, u.hp / all)) : 1, thp: all > 0 ? Math.min(1, u.thp / all) : 0, ...(u.side === 2 ? { kind: u.name.replace(/\s+\d+$/, '') } : {}),
    acted: u.acted && !u.acting, acting: u.acting, resting: !!g && !g.awake, worst: w && w !== 'prone' ? WORD[w] : '', more: w && w !== 'knockedOut' ? new Set(u.cond.map((i) => i.c).filter((c) => c !== w && c !== 'prone' && WORD[c])).size : 0, prone: has('prone') || has('knockedOut'), ko: has('knockedOut') || u.hp <= 0, hidden: has('hidden') || has('invisible'), z: more.chosen || u.z !== (more.ground ?? 0) ? u.z : 0, carry: u.carry.length,
  };
}
/** What a sprite depends on. HP counts in sixteenths, so that a wound does not make a new picture for each point. */
export const lookKey = (l: Look): string => [l.form, l.size, l.label, l.name, l.pic, l.size > 1 ? l.kind ?? '' : '', Math.ceil(l.hp * 16), Math.ceil(l.thp * 8), +l.acted, +l.resting, +l.acting, l.worst, l.more, +l.prone, +l.ko, +l.hidden, l.z, l.carry, +!!l.tight].join('|');

/* --------------------------------------------------------------- shapes */

export function hexagon(r: number, x = 0, y = 0): Pt[] { return Array.from({ length: 6 }, (_, i): Pt => { const a = (i / 6) * TAU; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; }); }
const trace = (g: G2, p: readonly Pt[]): void => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
const ring = (g: G2, r: number): void => { g.beginPath(); g.arc(0, 0, r, 0, TAU); };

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
  const R = r * 1.07, tiny = r < 12, band = tiny ? R : Math.max(Math.min(2.7 * d, r * 0.26), r * 0.18), w = Math.max(tiny ? 1.4 : 1.1 * d, r * 0.05), inner = R - band / 0.866;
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

/** Below this many device pixels a piece is a shape and a letter. A picture on a single square needs 38 CSS pixels under its tags; on a Large or Huge piece it reads at any size. */
export const small = (p: number, d: number, size = 1): boolean => p < (size > 1 ? Math.max(40, 26 * d) : 38 * d);
/** Text on a piece in device pixels: the book's 9 points from 46 CSS pixels a square, and never under 10 CSS pixels. */
const words = (p: number, d: number): number => (p >= 46 * d ? Math.max(12 * d, Math.min(p * 0.17, 14 * d)) : 10 * d);
/** The number of a name alone, where there is no room for its letter. */
const short = (t: string): string => /\d+$/.exec(t)?.[0] ?? t.slice(0, 1);

/** Draws a piece with its middle at the origin. `p` is the side of its footprint in device pixels, `d` device pixels for each CSS pixel. */
export function drawPiece(g: G2, l: Look, p: number, d: number, art: Portraits): void {
  const tiny = small(p, d, l.size), r = p * 0.465, down = l.prone;
  g.lineCap = 'butt'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  if (l.acting) rays(g, r, d, l.form);
  g.save();
  if (l.hidden) g.globalAlpha = 0.55;
  // Someone who is down lies flat: the piece is squashed onto its square, and the picture lies on its side.
  if (down) { g.translate(0, tiny ? r * 0.2 : -r * 0.04); g.scale(1.05, 0.7); }
  const solid = tiny && l.form === 'yours'; let room = r, drawn = false;
  if (solid) { ring(g, r); g.fillStyle = INK; g.fill(); } else room = frame(g, l.form, r, d, l.form === 'monster' && l.resting);
  if (!tiny && l.pic) {
    const side = room * 2, img = art.get(l.pic, side);
    if (img) {
      drawn = true; g.save(); if (l.form === 'monster') trace(g, hexagon(room / 0.866 - 0.5)); else ring(g, room - 0.5); g.clip();
      // The ring lies flat, and the face in it stays upright, so that it can still be known.
      if (down) g.scale(1, 1 / 0.7);
      const s = l.form === 'monster' ? side * 1.1 : side; g.globalAlpha *= l.ko ? 0.5 : l.acted || l.resting ? 0.42 : 1; g.imageSmoothingQuality = 'high'; g.drawImage(img, -s / 2, -s / 2, s, s); g.restore();
    }
  }
  if (!drawn && room > 0) {
    // A shape with its letter or number, as in the book's diagrams.
    const t = tiny && p < 15 * d ? '' : tiny && p < 20 * d ? short(l.label) : l.label, long = t.length > 1, size = tiny ? room * (t.length > 2 ? 0.9 : long ? 1.08 : 1.42) : room * (long ? 0.92 : 1.25);
    g.save(); if (down) g.scale(1, 1.25); g.font = tiny ? `700 ${size.toFixed(1)}px ${LABEL}` : `600 ${size.toFixed(1)}px ${/\d/.test(t) ? LABEL : NAME}`;
    if (solid && l.acted && !l.ko && p < 24) { g.beginPath(); g.moveTo(-r * 0.45, 0); g.lineTo(-r * 0.1, r * 0.36); g.lineTo(r * 0.5, -r * 0.36); g.lineWidth = Math.max(1.3 * d, r * 0.24); g.strokeStyle = PAPER; g.stroke(); g.restore(); g.restore(); return; }
    if (solid && l.acted && !l.ko) g.globalAlpha *= 0.6;
    g.fillStyle = solid ? PAPER : l.acted || l.resting ? SOFT : INK; g.textBaseline = 'middle'; g.fillText(t, 0, size * 0.045); g.restore();
  }
  g.restore();
  if (l.hidden) veil(g, r, d);
  // Where the word KO has room, the letter stays free of the cross.
  if (l.ko && !(tiny && p >= 24 * d)) { const q = r * (tiny ? 0.6 : 0.5), up = tiny ? 0 : -r * 0.06; g.lineCap = 'round'; for (const [w, ink] of [[r * 0.3 + 2 * d, PAPER], [Math.max(1.8 * d, r * 0.18), INK]] as const) { g.lineWidth = w; g.strokeStyle = ink; g.beginPath(); g.moveTo(-q, up - q * 0.8); g.lineTo(q, up + q * 0.8); g.moveTo(q, up - q * 0.8); g.lineTo(-q, up + q * 0.8); g.stroke(); } g.lineCap = 'butt'; }
}
/** Words, numbers, and the HP bar of a piece. They lie over all pieces, so that a neighbour never hides them. */
export function drawBadges(g: G2, l: Look, p: number, d: number, pictured: boolean): void {
  const tiny = small(p, d, l.size), r = p * 0.465, text = words(p, d);
  if (tiny) {
    if (p < 24) return;
    if (l.hp < 1 && !l.ko) bar(g, 0, r, p * 0.7, Math.max(1.6 * d, p * 0.1), l, d);
    if (l.acted && !l.ko && l.form !== 'monster') tick(g, r * 0.82, -r * 0.74, Math.max(4 * d, p * 0.15), d);
    if (l.resting) sign(g, 'z', r * 0.8, -r * 0.66, Math.max(6.5 * d, p * 0.36), d);
    // The word itself, as far as there is room for it. A piece that is smaller still has only the sign.
    const ail = l.ko ? 'KO' : l.worst ? BRIEF[l.worst] ?? l.worst : l.prone ? 'Prone' : '', roomy = p >= 24 * d;
    if (ail && roomy) ribbon(g, ail, 0, l.tight ? r * 0.5 : r + (l.hp < 1 && !l.ko ? 6.5 : 2) * d, 8.5 * d, d, p * 1.25); else if (l.worst && !l.ko) tag(g, '!', -r * 0.8, -r * 0.74, Math.max(7.5 * d, p * 0.32), d, true);
    if (l.carry) gem(g, -r * 0.86, r * 0.36, Math.max(5 * d, p * 0.2), d);
    if (l.z && roomy) tag(g, `${l.z}"`, r * 0.96, r * 0.24, 8.5 * d, d, false);
    return;
  }
  // Tag at the top left, state at the top right, HP and the worst condition below, height on the right.
  const big = p >= 46 * d, word = l.ko ? (p > 90 * d ? 'Knocked Out' : 'KO') : (big ? l.worst : BRIEF[l.worst] ?? l.worst) || (l.prone ? 'Prone' : ''), h = Math.max(2.6 * d, p * 0.08), low = r * 0.92, more = l.more && word && !l.ko ? ` +${l.more}` : '', top = -p / 2 + 5.4 * d;
  const mark = l.form === 'monster' ? l.label : p >= 56 * d * l.size ? l.name : l.label;
  if (pictured) { const long = mark.length > 3; tag(g, mark, long ? 0 : -r * 0.8, long ? -p / 2 + d : big ? -r * 0.8 : top, long ? 12 * d : big ? text : 10 * d, d, true); }
  if (l.resting) { const room = p >= 88 * d || (l.size > 1 && big); tag(g, room ? 'Resting' : 'z', room ? r * 0.6 : r * 0.8, big ? -r * 0.8 : top, big ? text : 9 * d, d, false); }
  else if (l.acted && !l.ko) tick(g, r * 0.76, -r * 0.74, Math.max(4.8 * d, r * 0.21), d);
  if (l.z) tag(g, `${l.z}"`, r * 0.88, r * 0.2, text, d, false);
  if (l.carry) gem(g, -r * 0.88, r * 0.3, Math.max(7 * d, r * 0.32), d);
  if (!pictured && l.size > 1 && l.kind) { const w = l.kind.split(' '), cut = Math.ceil(w.length / 2), rows = w.length > 1 && l.kind.length > 10 ? [w.slice(0, cut).join(' '), w.slice(cut).join(' ')] : [l.kind]; rows.forEach((t, i) => tag(g, t, 0, -p / 2 + 4 * d + i * 10.5 * d, 9 * d, d, false)); }
  if (!l.ko && (l.hp < 1 || l.thp > 0)) bar(g, 0, low, p * 0.66, h, l, d);
  if (word) { const bare = l.ko || (l.hp >= 1 && !l.thp), by = h * 0.5 + text * 0.7; ribbon(g, word + more, 0, l.tight ? (bare ? p * 0.42 - text * 0.5 : low - by) : low + (bare ? 0 : by), text, d, p * (l.tight ? 1.1 : 1.5)); }
}

/** Marks the combatant that acts: strokes of an engraver's glory. */
function rays(g: G2, r: number, d: number, form: Form): void {
  const n = 20, a0 = form === 'monster' ? 1.13 : 1.09, w = Math.max(2.2 * d, r * 0.1);
  const draw = (k: number, ink: string): void => { g.strokeStyle = ink; g.lineWidth = w + k; g.beginPath(); for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * TAU, e = a0 + (i % 2 ? 0.16 : 0.27) + 0.02 * rnd(3, i); g.moveTo(Math.cos(a) * r * a0, Math.sin(a) * r * a0); g.lineTo(Math.cos(a) * r * e, Math.sin(a) * r * e); } g.stroke(); };
  ring(g, r * (a0 + 0.29)); g.fillStyle = PAPER; g.fill(); draw(0, INK);
}
/** Paper stripes over a piece that few can see. */
function veil(g: G2, r: number, d: number): void {
  g.save(); ring(g, r * 1.08); g.clip(); g.beginPath(); const s = Math.max(4 * d, r * 0.26); for (let y = -r * 1.1; y < r * 1.1; y += s) { g.moveTo(-r * 1.1, y); g.lineTo(r * 1.1, y); } g.lineWidth = s * 0.36; g.strokeStyle = PAPER; g.stroke(); g.restore();
}
function bar(g: G2, x: number, y: number, w: number, h: number, l: Look, d: number): void {
  const e = Math.max(1, Math.round(d)), X = Math.round(x - w / 2), Y = Math.round(y - h / 2), W = Math.round(w), H = Math.max(2, Math.round(h));
  g.fillStyle = PAPER; g.fillRect(X - 2 * e, Y - 2 * e, W + 4 * e, H + 4 * e); g.fillStyle = INK; g.fillRect(X - e, Y - e, W + 2 * e, H + 2 * e); g.fillStyle = PAPER; g.fillRect(X, Y, W, H);
  const v = l.hp > 0 ? Math.max(e, Math.round(W * Math.min(1, Math.ceil(l.hp * 16) / 16))) : 0; g.fillStyle = INK; g.fillRect(X, Y, v, H);
  // Temporary HP: a hollow piece after the end of the bar.
  if (l.thp > 0) { const t = Math.max(4 * e, Math.round(W * Math.min(0.5, l.thp))), T = Math.max(H, 2 * e); g.fillStyle = PAPER; g.fillRect(X + W + e, Y - 2 * e, t + 3 * e, T + 4 * e); g.fillStyle = INK; g.fillRect(X + W + e, Y - e, t + e, T + 2 * e); g.fillStyle = PAPER; g.fillRect(X + W + e, Y, t, T); }
}
export function tag(g: G2, t: string, x: number, y: number, size: number, d: number, black: boolean): void {
  g.font = `700 ${size.toFixed(1)}px ${LABEL}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = Math.max(size * 1.05, g.measureText(t).width + size * 0.5), h = size * 1.14, e = Math.max(1, d);
  g.fillStyle = PAPER; g.fillRect(x - w / 2 - 1.6 * e, y - h / 2 - 1.6 * e, w + 3.2 * e, h + 3.2 * e); g.fillStyle = INK; g.fillRect(x - w / 2, y - h / 2, w, h);
  if (!black) { g.fillStyle = PAPER; g.fillRect(x - w / 2 + e, y - h / 2 + e, w - 2 * e, h - 2 * e); }
  g.fillStyle = black ? PAPER : INK; g.fillText(t, x, y + size * 0.06);
}
/** A black band with a word in it: the worst thing that ails the piece. */
function ribbon(g: G2, t: string, x: number, y: number, size: number, d: number, max: number): void {
  g.font = `700 ${size.toFixed(1)}px ${LABEL}`; let w = g.measureText(t).width; if (w > max) { size = Math.max(size * (max / w), 7.5 * d); g.font = `700 ${size.toFixed(1)}px ${LABEL}`; w = g.measureText(t).width; }
  const h = size * 1.16, q = h * 0.32, a = x - w / 2 - size * 0.3, b = x + w / 2 + size * 0.3, e = 1.5 * d;
  trace(g, [[a - q - e * 1.6, y - h / 2 - e], [b + q + e * 1.6, y - h / 2 - e], [b + e, y], [b + q + e * 1.6, y + h / 2 + e], [a - q - e * 1.6, y + h / 2 + e], [a - e, y]]); g.fillStyle = PAPER; g.fill();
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

/** Small copies of the book's pictures, one for each step of size. Loads them one after the other. */
export class PortraitStore implements Portraits {
  #art: ArtSource | undefined; #done: () => void; #have = new Map<string, HTMLCanvasElement>(); #bad = new Set<string>(); #queue: { pic: string; px: number }[] = []; #busy = false; #dead = false;
  constructor(art: ArtSource | undefined, done: () => void) { this.#art = art; this.#done = done; }
  get(pic: string, px: number): HTMLCanvasElement | null {
    if (!this.#art || this.#bad.has(pic)) return null;
    const step = px <= 48 ? 48 : px <= 96 ? 96 : px <= 192 ? 192 : 384, key = `${pic}@${step}`, hit = this.#have.get(key); if (hit) return hit;
    if (!this.#queue.some((q) => q.pic === pic && q.px === step)) { this.#queue.push({ pic, px: step }); void this.#next(); }
    for (const other of [384, 192, 96, 48]) { const h = this.#have.get(`${pic}@${other}`); if (h) return h; }
    return null;
  }
  async #next(): Promise<void> {
    if (this.#busy) return; this.#busy = true; let fresh = false;
    while (this.#queue.length && !this.#dead) {
      const q = this.#queue[0], art = this.#art!, id = art.entry(q.pic);
      if (!id) this.#bad.add(q.pic); else try { const c = art.crop(id), img = await art.load(c.art); if (!this.#dead) { this.#have.set(`${q.pic}@${q.px}`, shrink(img, c, q.px)); fresh = true; } } catch { this.#bad.add(q.pic); }
      this.#queue.shift(); if (fresh && (this.#queue.length === 0 || this.#queue.length % 4 === 0)) { fresh = false; this.#done(); }
    }
    this.#busy = false;
  }
  /** Room for 90 pictures of the usual size. */
  trim(): void { if (this.#have.size > 90) for (const [k, el] of [...this.#have].slice(0, 30)) { el.width = el.height = 0; this.#have.delete(k); } }
  clear(): void { this.#dead = true; for (const el of this.#have.values()) el.width = el.height = 0; this.#have.clear(); }
}
/** Halves a picture step by step, which keeps engraved lines from breaking up, then lays it down twice so that it stays black. */
function shrink(img: CanvasImageSource, c: { x: number; y: number; s: number }, px: number): HTMLCanvasElement {
  let s = Math.max(px, Math.min(1024, px * 2 ** Math.max(0, Math.floor(Math.log2(c.s / px))))), a = makeCanvas(s, s);
  a.g.imageSmoothingQuality = 'high'; a.g.drawImage(img, c.x, c.y, c.s, c.s, 0, 0, s, s);
  while (s > px) { const n = Math.max(px, Math.round(s / 2)), b = makeCanvas(n, n); b.g.imageSmoothingQuality = 'high'; b.g.drawImage(a.el, 0, 0, s, s, 0, 0, n, n); a.el.width = a.el.height = 0; a = b; s = n; }
  if (px <= 96) { const b = makeCanvas(px, px); b.g.drawImage(a.el, 0, 0); b.g.globalAlpha = px <= 48 ? 0.2 : 0.3; b.g.drawImage(a.el, 0, 0); a.el.width = a.el.height = 0; return b.el; }
  return a.el;
}

interface Sprite { el: HTMLCanvasElement; pad: number; used: number }
/** Finished pieces, one picture for each look and zoom. */
export class Sprites {
  #have = new Map<string, Sprite>(); #tick = 0;
  /** `draw` gets a context whose origin is the middle of the piece. */
  get(key: string, p: number, draw: (g: G2) => void): Sprite {
    const id = `${key}@${p}`; let s = this.#have.get(id); this.#tick++;
    if (!s) { const pad = Math.ceil(p * 0.32 + 14), { el, g } = makeCanvas(Math.min(4096, p + 2 * pad), Math.min(4096, p + 2 * pad)); g.translate(el.width / 2, el.height / 2); draw(g); s = { el, pad, used: this.#tick }; this.#have.set(id, s); this.#trim(); }
    s.used = this.#tick; return s;
  }
  #trim(): void { if (this.#have.size < 220) return; const old = [...this.#have].sort((a, b) => a[1].used - b[1].used).slice(0, 80); for (const [k, s] of old) { s.el.width = s.el.height = 0; this.#have.delete(k); } }
  /** Forgets every picture, for example when a portrait has arrived or a typeface has loaded. */
  clear(): void { for (const s of this.#have.values()) s.el.width = s.el.height = 0; this.#have.clear(); }
  get count(): number { return this.#have.size; }
}

// Squares into shapes: what the ground is after every change, which squares belong together, and the line round them.
import { T_BLOCKING, T_COVER, T_IMPASSABLE, TAG } from '../engine/types.ts';
import type { MapData, Sq, TerrainPatch } from '../engine/types.ts';
import type { Pt } from './pen.ts';

/** The board as it is now: the map with its patches. `kind` is the drawing hint of each square, '' for bare ground. */
export interface Ground {
  w: number; h: number; climate: MapData['climate']; dark: boolean; id: string;
  type: Uint8Array; tags: Uint16Array; elev: Int8Array;
  kind: string[];
  /** Name that seeds the drawing of a square: its feature's id. */
  seed: string[];
  /** Name of the feature on the square, for labels. */
  name: string[];
}

/** Drawing hint for a square that has none: from its rules alone. */
export function kindFor(type: number, tags: number, name = ''): string {
  const n = name.toLowerCase();
  if (tags & TAG.door) return type === T_BLOCKING ? 'door' : 'doorway';
  if (tags & TAG.bridge) return 'walkway';
  if (tags & TAG.pit) return 'chasm';
  if (type === T_BLOCKING) return /ice/.test(n) ? 'icewall' : /thorn|briar|tree|wood/.test(n) ? 'greattree' : 'wall';
  if (type === T_IMPASSABLE) return 'plain-impassable';
  if (type === T_COVER) return /smoke|fog|mist/.test(n) ? 'smoke' : tags & TAG.difficult ? 'rubble' : 'plain-cover';
  if (tags & TAG.stair) return 'stair';
  if (tags & TAG.deep) return 'deep';
  if (tags & TAG.shallow) return 'water';
  if (tags & TAG.slippery) return 'ice';
  if (tags & (TAG.difficult | TAG.dangerous)) return 'plain-difficult';
  return '';
}

export function ground(map: MapData, patches: readonly TerrainPatch[] = []): Ground {
  const n = map.w * map.h, g: Ground = { w: map.w, h: map.h, climate: map.climate, dark: map.dark, id: map.id, type: map.type, tags: map.tags, elev: map.elev, kind: new Array(n), seed: new Array(n), name: new Array(n) };
  for (let s = 0; s < n; s++) {
    const f = map.feat[s] < 0 ? undefined : map.features[map.feat[s]];
    g.kind[s] = f?.art ?? kindFor(map.type[s], map.tags[s], f?.name); g.seed[s] = f?.id ?? map.id; g.name[s] = f?.name ?? '';
  }
  if (!patches.length) return g;
  g.type = map.type.slice(); g.tags = map.tags.slice(); g.elev = map.elev.slice();
  for (const p of patches) for (const s of p.cells) {
    if (p.type !== undefined) g.type[s] = p.type;
    if (p.addTags) g.tags[s] |= p.addTags;
    if (p.clearTags) g.tags[s] &= ~p.clearTags;
    if (p.elev !== undefined) g.elev[s] = p.elev;
    g.kind[s] = kindFor(g.type[s], g.tags[s] | (map.tags[s] & TAG.door), p.name ?? g.name[s]); g.seed[s] = `patch${p.id}`; g.name[s] = p.name ?? g.name[s];
  }
  return g;
}

export interface Region { cells: Sq[]; kind: string; elev: number; seed: string; box: [x0: number, y0: number, x1: number, y1: number] }

export function boxOf(w: number, cells: readonly Sq[]): Region['box'] {
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (const s of cells) { const x = s % w, y = (s / w) | 0; if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; if (y < y0) y0 = y; if (y >= y1) y1 = y + 1; }
  return [x0, y0, x1, y1];
}

/** Squares joined by their sides that look alike. Pieces that a player counts one by one stay apart. */
export function regions(g: Ground, apart: ReadonlySet<string>): Region[] {
  const n = g.w * g.h, seen = new Uint8Array(n), out: Region[] = [];
  for (let s = 0; s < n; s++) {
    if (seen[s] || !g.kind[s]) continue;
    const kind = g.kind[s], elev = g.elev[s], own = apart.has(kind) ? g.seed[s] : null, cells = [s];
    seen[s] = 1;
    for (let i = 0; i < cells.length; i++) {
      const p = cells[i], x = p % g.w;
      for (const q of [x ? p - 1 : -1, x < g.w - 1 ? p + 1 : -1, p - g.w, p + g.w])
        if (q >= 0 && q < n && !seen[q] && g.kind[q] === kind && g.elev[q] === elev && (own === null || g.seed[q] === own)) { seen[q] = 1; cells.push(q); }
    }
    out.push({ cells, kind, elev, seed: g.seed[s], box: boxOf(g.w, cells) });
  }
  return out;
}

/**
 * The lines round a set of squares, as closed loops of corners one square apart, with the set on the right hand.
 * Squares that touch only at a corner get separate loops.
 */
export function loops(w: number, h: number, cells: Iterable<Sq>): Pt[][] {
  const inside = new Uint8Array(w * h);
  for (const s of cells) inside[s] = 1;
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : inside[y * w + x]);
  // Edge d starts at corner (x, y): 0 goes right along a top side, 1 down a right side, 2 left along a bottom, 3 up a left side.
  const W = w + 1, used = new Uint8Array(W * (h + 1) * 4), DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const edge = (x: number, y: number, d: number): boolean =>
    d === 0 ? !!at(x, y) && !at(x, y - 1) : d === 1 ? !!at(x - 1, y) && !at(x, y) : d === 2 ? !!at(x - 1, y - 1) && !at(x - 1, y) : !!at(x, y - 1) && !at(x - 1, y - 1);
  const out: Pt[][] = [];
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
    if (!edge(x, y, 0) || used[(y * W + x) * 4]) continue;
    const loop: Pt[] = []; let px = x, py = y, d = 0;
    while (!used[(py * W + px) * 4 + d]) {
      used[(py * W + px) * 4 + d] = 1; loop.push([px, py]); px += DX[d]; py += DY[d];
      const next = [(d + 1) & 3, d, (d + 3) & 3].find((e) => edge(px, py, e));
      if (next === undefined) break;
      d = next;
    }
    out.push(loop);
  }
  return out;
}

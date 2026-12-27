// What must be true of every state, whatever has happened. Tests, simulations, and the acceptance run all ask here.
import { footprint, grid, markerBlocks } from '../src/engine/geom.ts';
import { flag, maxHp } from '../src/engine/query.ts';
import type { Sq, State, Uid, Unit } from '../src/engine/types.ts';

/** Does it stand in nobody's way (`buildOcc`)? An inert Monster (14126), and the body of an object that may be stood on, such as an Egg Sac. The body of any other marker may not be shared (1321), except where its bearer dropped it: whoever falls with it and gets up again (1776) stands where it lies. */
const yields = (s: State, u: Unit): boolean => (u.kind === 'thing' && u.x?.obj !== undefined ? !s.objs[Number(u.x.obj)] || !!s.objs[Number(u.x.obj)].x?.dropped || !markerBlocks(s.objs[Number(u.x.obj)]) : !!(u.still || u.x?.nospace || u.x?.inert || u.x?.on));
/** Is this square of a body the Blocking Terrain that its own object is, such as a Wall of Ice with HP (13781) or a door that can be broken, or one that the text puts into a wall (`inWall`: a Binding Point in its door, D-912)? In any other wall it is misplaced like anybody else. */
const ownWall = (s: State, u: Unit, q: Sq): boolean => u.kind === 'thing' && (!!s.objs[Number(u.x?.obj)]?.x?.inWall || s.patches.some((p) => p.obj !== undefined && p.obj === u.x?.obj && p.type === 3 && p.cells.includes(q)));
/** Plain facts of numbers and places. An empty list means that all is well. */
export function invariants(s: State): string[] {
  const out: string[] = [], seen = new Map<Sq, Uid>(), moving = s.stack.some((f) => f.op === 'move' || f.op === 'forced' || f.op === 'fall');
  // Whoever is being put down has no place yet: the question which of the nearest spaces it is may still be open, and others may wait their turn (`sd3Wakes`).
  const between = new Set<Uid>(s.stack.flatMap((f): Uid[] => (f.op === 'settle' ? [f.v.u as Uid] : Array.isArray(f.v?.riders) ? (f.v.riders as { id: Uid }[]).map((r) => r.id) : [])));
  for (const u of s.units) {
    if (u.hp < 0 || u.hp > Math.max(u.hpMax, 999)) out.push(`${u.name}: ${u.hp} HP`);
    if (u.ap < 0 || u.nrg < 0 || u.luck < 0 || u.thp < 0) out.push(`${u.name}: AP ${u.ap}, NRG ${u.nrg}, Luck ${u.luck}, THP ${u.thp}`);
    for (const k of ['hp', 'ap', 'nrg', 'luck', 'thp'] as const) if (!Number.isInteger(u[k])) out.push(`${u.name}: ${k} is ${u[k]}`);
    if (u.at === 'in') {
      if (u.sq < 0) { out.push(`${u.name} is on the board without a square`); continue; }
      const n = u.sz < 2 ? 1 : u.sz, w = s.map.w;
      for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) {
        const q = u.sq + dy * w + dx, v = seen.get(q);
        if ((u.sq % w) + dx >= w || q >= w * s.map.h) out.push(`${u.name} is over the edge`);
        if (v !== undefined && !moving && !between.has(u.id) && !between.has(v) && u.hp > 0 && !yields(s, u) && s.units[v].hp > 0 && !flag(s, 'noSpace', u.id) && !flag(s, 'noSpace', v)) out.push(`${u.name} and ${s.units[v].name} share a square`);
        if (u.hp > 0 && !yields(s, u)) seen.set(q, u.id);
      }
    }
  }
  return out;
}

/** Everything else that a sound state keeps: links between records, legal ground, and an open question. Slower than `invariants`. */
export function soundness(s: State): string[] {
  const out = invariants(s), moving = s.stack.some((f) => f.op === 'move' || f.op === 'forced' || f.op === 'fall' || f.op === 'spawn'), g = grid(s);
  if (!s.over === !s.ask) out.push(s.over ? 'A question is open although the battle is over' : 'No question is open, and the battle is not over');
  if (s.ask && s.ask.domain !== 'act' && s.ask.domain !== 'path' && s.ask.domain !== 'sel' && !s.ask.options.some((o) => !o.no)) out.push(`"${s.ask.title}" has no legal answer`);
  if (s.stack.length > 60) out.push(`${s.stack.length} frames`);
  if (s.srcs.length > 40) out.push(`${s.srcs.length} open sources`);
  for (const u of s.units) {
    if (u.id !== s.units.indexOf(u)) out.push(`${u.name} is out of place in the list`);
    if (u.kind !== 'monster' && u.at === 'in' && !s.ask?.ctx && u.hp > maxHp(s, u)) out.push(`${u.name}: ${u.hp} of ${maxHp(s, u)} HP`);
    const names = u.cond.map((c) => c.c);
    for (const c of new Set(names)) if (names.filter((x) => x === c).length > 1) out.push(`${u.name} is ${c} twice`);
    for (const i of u.carry) if (s.objs[i]?.held !== u.id) out.push(`${u.name} carries ${s.objs[i]?.name ?? i}, which does not know it`);
    if (u.at === 'in' && !moving && u.hp > 0) for (const d of footprint(s.map.w, u.sz)) if (g.type[u.sq + d] === 3 && !ownWall(s, u, u.sq + d)) out.push(`${u.name} stands inside a wall`);
    for (const it of u.items) if (!Number.isInteger(it.q) || it.q < 0) out.push(`${u.name} has ${it.q} of ${it.e}`);
  }
  for (const o of s.objs) if (o.held >= 0 && !o.gone && !s.units[o.held]?.carry.includes(o.id)) out.push(`${o.name} is held by ${s.units[o.held]?.name}, who does not know it`);
  for (const gr of s.groups) for (const u of gr.units) if (s.units[u]?.group !== gr.n) out.push(`Group ${gr.n} lists ${s.units[u]?.name}, who is in Group ${s.units[u]?.group}`);
  return out;
}

/** Freezes a state to its depths, so that whatever writes into it later throws. The arrays of numbers in the map cannot be frozen: compare `fingerprint` before and after. */
export function freeze<T>(x: T): T {
  if (x === null || typeof x !== 'object' || ArrayBuffer.isView(x) || Object.isFrozen(x)) return x;
  Object.freeze(x);
  for (const k in x) freeze(x[k]);
  return x;
}

/** The same for equal states, whatever the order of their making: for replays and saves. */
export function fingerprint(s: State): string {
  const { map, ...rest } = s;
  const text = JSON.stringify(rest, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v) ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, v[k]])) : v));
  let a = 0x811c9dc5, b = 0x9747b28c;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 13); }
  for (let i = 0; i < map.type.length; i++) a = Math.imul(a ^ (map.type[i] * 31 + map.tags[i] * 7 + map.elev[i]), 0x01000193);
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

// Which picture stands for a combatant. Nobody on the table looks like another: each Hero has a face of their own (src/game/faces.ts), and so has each
// member of a pack, and the second Porter as well as the first.
import type { Uid, Unit } from '../engine/types.ts';
import { faceFor } from '../game/faces.ts';
import { artFor, artMeta } from './assets.ts';

/** A picture with this after its name is shown the other way round. */
export const MIRROR = '#mirror';
export const mirrored = (id: string | undefined): boolean => !!id?.endsWith(MIRROR);

const idOf = (u: Unit): string => (u.key.startsWith('hero:') ? u.key.slice(5) : u.mon?.m ?? u.key);
/** The kind of a creature: the entry that its picture was drawn for. The Goblins of Basic Mode are Goblins. */
const kindOf = (id: string): string | undefined => { const a = artFor(id); return a && artMeta(a)?.entries[0]; };
const POOL = new Map<string, number>();
/** How many pictures there are of a kind: 'mon.goblin' is the first Goblin, 'mon.goblin.2' another, and so on. */
export function looksOf(kind: string): number {
  let n = POOL.get(kind);
  if (n === undefined) { const first = artFor(kind); for (n = 1; first && artFor(`${kind}.${n + 1}`) !== first;) n++; POOL.set(kind, n); }
  return n;
}
/** The n-th picture of a kind, from 0. Past the last one they come again, and then again the other way round. */
const nth = (kind: string, n: number): string => { const all = looksOf(kind), i = n % all, turned = Math.floor(n / all) % 2 === 1; return `${kind}${i ? `.${i + 1}` : ''}${turned ? MIRROR : ''}`; };

const KNOWN = new WeakMap<readonly Unit[], { n: number; of: Map<Uid, string> }>();
/** Who has which picture of their kind. Goblin 3 has the third, if nobody came before them who has it, and whoever has no number has the first that is free. A newcomer changes nobody's. */
function crowd(units: readonly Unit[]): Map<Uid, string> {
  const had = KNOWN.get(units);
  if (had && had.n === units.length) return had.of;
  const of = new Map<Uid, string>(), taken = new Map<string, Set<number>>();
  for (const u of units) {
    const kind = u.kind === 'hero' || u.kind === 'thing' ? undefined : kindOf(idOf(u));
    if (!kind) continue;
    let gone = taken.get(kind);
    if (!gone) taken.set(kind, gone = new Set());
    let n = Number(/ (\d+)$/.exec(u.name)?.[1] ?? 0) - 1;
    if (n < 0 || n >= looksOf(kind) || gone.has(n)) for (n = 0; gone.has(n);) n++;
    gone.add(n);
    of.set(u.id, nth(kind, n));
  }
  KNOWN.set(units, { n: units.length, of });
  return of;
}

/**
 * The picture of whatever stands on the map: its own, that of its entry, a face for a Hero whom nobody chose one for, or at the very least the claws of
 * something unknown. Nothing is ever without one. `units`: everybody in the battle, among whom no two look the same.
 */
export function faceOf(u: Unit, units?: readonly Unit[]): string {
  const own = typeof u.x?.portrait === 'string' ? u.x.portrait : undefined, id = idOf(u);
  if (own && (artMeta(own) || artFor(own))) return own;
  if (u.kind === 'hero') { const face = faceFor({ id, name: u.name, cls: u.cls, anc: u.anc }); if (face && artFor(face)) return face; }
  // One wall is of ice, and the other of rock.
  if (id === 'thing.wall' && !/ice/i.test(u.name)) return 'thing.wall-rock';
  const mine = units && crowd(units).get(u.id);
  if (mine) return mine;
  return artFor(id) ? id : u.cls && artFor(u.cls) ? u.cls : u.anc && artFor(u.anc) ? u.anc : u.kind === 'thing' ? 'thing' : 'npc.unknown';
}

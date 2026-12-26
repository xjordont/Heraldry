// Copies a state. Everything but the map is copied; content is only ever named by path, so there is little to copy.
import type { Frame, Obj, RuleInst, Src, State, Unit, Zone } from './types.ts';

/** Deep copy of plain JSON-like data. */
export function copyData<T>(x: T): T {
  if (x === null || typeof x !== 'object') return x;
  if (Array.isArray(x)) {
    const n = x.length;
    const a = new Array(n);
    for (let i = 0; i < n; i++) {
      const e = x[i];
      a[i] = e === null || typeof e !== 'object' ? e : copyData(e);
    }
    return a as T;
  }
  const o: Record<string, unknown> = {};
  for (const k in x) {
    const e = (x as Record<string, unknown>)[k];
    o[k] = e === null || typeof e !== 'object' ? e : copyData(e);
  }
  return o as T;
}

const flat = <T extends object>(xs: T[]): T[] => {
  const n = xs.length;
  if (n === 0) return [];
  const a = new Array<T>(n);
  for (let i = 0; i < n; i++) a[i] = { ...xs[i] };
  return a;
};

/** Expiries and coats are replaced, never edited in place, so rule and condition records are copied one level deep. */
const cloneRules = (rs: RuleInst[]): RuleInst[] => flat(rs);

export function cloneUnit(u: Unit): Unit {
  const c = { ...u };
  c.injuries = u.injuries.length ? u.injuries.slice() : [];
  c.cond = flat(u.cond);
  c.lock = flat(u.lock);
  c.rules = cloneRules(u.rules);
  c.weapons = flat(u.weapons);
  c.items = flat(u.items);
  c.used = { ...u.used };
  c.carry = u.carry.length ? u.carry.slice() : [];
  // nat, powers, and tags are replaced when they change, never edited in place.
  if (u.mon) c.mon = { ...u.mon, spent: { ...u.mon.spent } };
  if (u.x) c.x = copyData(u.x);
  return c;
}

function cloneSrc(s: Src): Src {
  const c = { ...s };
  c.types = s.types.slice();
  c.tg = s.tg.slice();
  c.aff = s.aff.slice();
  c.reacted = s.reacted.slice();
  c.protectedUnits = s.protectedUnits.slice();
  c.rx = s.rx.map((r) => (r.v ? { ...r, v: copyData(r.v) } : { ...r }));
  c.pool = { ...s.pool };
  c.dodged = { ...s.dodged };
  c.ward = s.ward.slice();
  c.opened = s.opened.slice();
  c.dealt = { ...s.dealt };
  if (s.v) c.v = copyData(s.v);
  return c;
}

const cloneFrame = (f: Frame): Frame => ({ op: f.op, step: f.step, v: copyData(f.v) });
const cloneObj = (o: Obj): Obj => (o.x || o.secret || o.known ? { ...o, x: copyData(o.x), secret: copyData(o.secret), known: o.known?.slice() } : { ...o });
/** Zone cells are replaced, never edited in place. What a zone remembers in `v` may change, such as the die of a Critical Cast that it has given (8.2). */
const cloneZone = (z: Zone): Zone => (z.v ? { ...z, v: copyData(z.v) } : { ...z });

export function cloneState(s: State): State {
  const c = { ...s };
  c.rng = { ...s.rng };
  c.patches = flat(s.patches);
  c.units = s.units.map(cloneUnit);
  c.objs = s.objs.map(cloneObj);
  c.zones = s.zones.map(cloneZone);
  c.groups = s.groups.map((g) => ({ ...g, units: g.units.slice(), x: copyData(g.x) }));
  c.parties = s.parties.map((p) => (p ? { ...p, heroes: p.heroes.slice(), coins: flat(p.coins), ...(p.rules ? { rules: cloneRules(p.rules) } : {}), secret: copyData(p.secret), x: copyData(p.x) } : null));
  c.srcs = s.srcs.map(cloneSrc);
  c.stack = s.stack.map(cloneFrame);
  c.global = cloneRules(s.global);
  c.damage = { ...s.damage };
  c.scen = copyData(s.scen);
  c.ask = s.ask ? copyData(s.ask) : null;
  c.over = s.over ? copyData(s.over) : null;
  return c;
}

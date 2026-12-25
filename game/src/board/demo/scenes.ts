// Invented battles for the demo page and the tests of the board. Nothing here is a rule: names and pictures come from the
// book's entries, places and wounds from a seed.
import type { CondName, Ev, MapData, Obj, Side, SizeCode, Sq, State, Unit, UnitKind, Zone } from '../../engine/types.ts';
import { rnd } from '../noise.ts';

type Mon = [key: string, name: string, sz: SizeCode, hp: number, n: number];
const FOES: Record<string, Mon[]> = {
  greenmark: [['mon.goblin', 'Goblin', 0, 7, 8], ['mon.dire-wolf', 'Dire Wolf', 1, 14, 5], ['mon.bandit', 'Bandit', 1, 11, 6], ['mon.ogre', 'Ogre', 2, 30, 2], ['mon.forest-troll', 'Forest Troll', 2, 34, 2], ['mon.green-dragon', 'Green Dragon', 3, 80, 1]],
  ashlands: [['mon.undead-warrior', 'Undead Warrior', 1, 12, 8], ['mon.ghoul', 'Ghoul', 1, 14, 6], ['mon.ember-skull', 'Ember Skull', 0, 6, 6], ['mon.minotaur', 'Minotaur', 2, 36, 1], ['mon.iron-golem', 'Iron Golem', 2, 40, 2], ['mon.lich', 'Lich', 1, 40, 1]],
  undermarches: [['mon.kobold', 'Kobold', 0, 6, 8], ['mon.cave-goblin', 'Cave Goblin', 0, 7, 7], ['mon.troglodyte', 'Troglodyte', 1, 14, 4], ['mon.giant-bat', 'Giant Bat', 2, 16, 2], ['mon.gloom-hulk', 'Gloom Hulk', 2, 38, 2], ['mon.evil-eye', 'Evil Eye', 2, 50, 1]],
  'pale-city': [['mon.frozen-skeleton', 'Frozen Skeleton', 1, 10, 7], ['mon.snow-goblin', 'Snow Goblin', 0, 7, 6], ['mon.tundra-wolf', 'Tundra Wolf', 1, 13, 5], ['mon.white-court-guard', 'White Court Guard', 1, 18, 3], ['mon.werebear', 'Werebear', 2, 34, 2], ['mon.frost-giant', 'Frost Giant', 3, 60, 1]],
  'sun-drowned': [['mon.fire-beetle', 'Fire Beetle', 0, 6, 7], ['mon.gnoll', 'Gnoll', 1, 13, 6], ['mon.imp', 'Imp', 0, 8, 5], ['mon.giant-scorpion', 'Giant Scorpion', 1, 16, 3], ['mon.manticore', 'Manticore', 2, 36, 2], ['mon.blue-dragon', 'Blue Dragon', 3, 80, 1]],
  mire: [['mon.bogling', 'Bogling', 0, 7, 8], ['mon.zombie', 'Zombie', 1, 12, 6], ['mon.stirge', 'Stirge', 0, 5, 5], ['mon.crocodile', 'Crocodile', 2, 24, 2], ['mon.swamp-troll', 'Swamp Troll', 2, 34, 2], ['mon.hydra', 'Hydra', 3, 70, 1]],
};
const HEROES: [string, string][] = [['ironscar', 'Edda'], ['gildmirror', 'Bram'], ['stormcrook', 'Ysolde'], ['galefletch', 'Tamsin'], ['oathscale', 'Varek'], ['nightloom', 'Isolde'], ['mossgrave', 'Corin'], ['redhand', 'Osric'], ['dawnwarden', 'Maud'], ['silkshade', 'Hugh']];

export function unit(id: number, o: Partial<Unit> & { key: string; name: string; side: Side; sq: Sq }): Unit {
  const kind: UnitKind = o.side === 2 ? 'monster' : 'hero';
  return { id, kind, group: 0, sz: 1, z: 0, at: 'in', lvl: 2, ab: [1, 1, 1, 1], hp: 20, hpMax: 20, thp: 0, ap: 5, apMax: 5, apHeld: 0, nrgHeld: 0, nrg: 0, nrgMax: 0, luck: 1, luckMax: 1, spd: 12, av: 2, wounds: 0, injuries: [], cond: [], lock: [], rules: [], weapons: [], items: [], nat: [], powers: [], tags: [], acted: false, acting: false, acts: 0, chain: 0, spentAp: 0, used: {}, carry: [], mon: null, ...o };
}
const cond = (...c: CondName[]): Unit['cond'] => c.map((x) => ({ c: x, by: -1 }));

/** Free ground for a footprint near a square. */
function room(map: MapData, taken: Uint8Array, near: Sq, n: number): Sq {
  const { w, h } = map, cx = near % w, cy = (near / w) | 0;
  for (let r = 0; r < 18; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const x = cx + i, y = cy + j; if (x < 0 || y < 0 || x + n > w || y + n > h) continue; let ok = true;
    for (let b = 0; b < n && ok; b++) for (let a = 0; a < n; a++) { const s = (y + b) * w + x + a; if (taken[s] || map.type[s] > 1 || map.tags[s] & 64) ok = false; }
    if (!ok) continue; for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) taken[(y + b) * w + x + a] = 1; return y * w + x;
  }
  return -1;
}
const SIZE = [1, 1, 2, 3];
/** A battle in its third round. `heroes` for each side, `monsters` in all. */
export function battle(map: MapData, seed = 1, heroes = 4, monsters = 24, o: { rival?: boolean; close?: boolean } = {}): State {
  const { w, h } = map, taken = new Uint8Array(w * h), units: Unit[] = [], groups: State['groups'] = [], at = (x: number, y: number): Sq => Math.round(y * (h - 1)) * w + Math.round(x * (w - 1));
  const mid = (zone: Sq[] | undefined, fall: Sq): Sq => (zone?.length ? zone[Math.floor(zone.length / 2 + w / 2) % zone.length] : fall), rival = o.rival ?? true;
  const heroAt = (side: 0 | 1, i: number): Sq => { const a = mid(map.zones[side ? 'B' : 'A'], at(0.5, side ? 0.1 : 0.9)), c = at(0.5, 0.5), t = (o.close ? 0.62 : 0.4) + 0.12 * rnd(seed, i, side), x = (a % w) * (1 - t) + (c % w) * t + (i - heroes / 2) * 2.4, y = ((a / w) | 0) * (1 - t) + ((c / w) | 0) * t + ((i % 2) - 0.5) * 2; return Math.max(0, Math.min(h - 1, Math.round(y))) * w + Math.max(0, Math.min(w - 1, Math.round(x))); };
  for (const side of rival ? ([0, 1] as const) : ([0] as const)) for (let i = 0; i < heroes; i++) {
    const [key, name] = HEROES[(i + side * heroes) % HEROES.length], hp = 24 + 3 * i; units.push(unit(units.length, { key: `hero.basic.${key}`, name, side, sq: room(map, taken, heroAt(side, i), 1), hp: Math.round(hp * [1, 0.7, 0.35, 0.9][(i + side) % 4]), hpMax: hp, acted: i === 0, leader: i === 0 }));
  }
  if (units[1]) units[1].acting = true; if (units[2]) units[2].cond = cond('burning', 'slowed'); if (units[3]) units[3].cond = cond('prone'); if (units[2]) units[2].thp = 4; if (units[heroes + 1]) units[heroes + 1].cond = cond('stunned'); if (units[heroes + 2]) { units[heroes + 2].cond = cond('knockedOut', 'prone'); units[heroes + 2].hp = 0; } if (units[heroes + 3]) units[heroes + 3].cond = cond('hidden');
  const foes = FOES[map.climate] ?? FOES.greenmark, marks = Object.entries(map.marks).filter(([k]) => /^g\d/.test(k)).map(([, v]) => v[0]); let left = monsters;
  foes.forEach(([key, name, sz, hp, n], i) => {
    const g = i + 1, many = i === foes.length - 1 ? Math.min(left, n) : Math.min(left, Math.max(1, Math.round((n * monsters) / 24))), base = marks[i] ?? at(0.2 + 0.6 * rnd(seed, i, 50), 0.35 + 0.3 * rnd(seed, i, 51)), ids: number[] = []; left -= many;
    const pull = i % 3 === 0 || o.close ? 0.55 : 0.1, near = Math.round(((base / w) | 0) * (1 - pull) + (h / 2) * pull) * w + Math.round((base % w) * (1 - pull) + (w / 2) * pull);
    for (let j = 0; j < many; j++) { const sq = room(map, taken, near, SIZE[sz]); if (sq < 0) continue; const id = units.length, u = unit(id, { key, name: n > 1 ? `${name} ${j + 1}` : name, side: 2, group: g, sz, sq, hp: j % 3 === 1 ? Math.ceil(hp * 0.55) : hp, hpMax: hp, acted: i === 0 && j < 2 }); if (i === 0 && j === 3) u.cond = cond('frightened'); if (i === 1 && j === 1) u.cond = cond('poisoned'); if (i === 0 && j === 4) u.cond = cond('prone'); units.push(u); ids.push(id); }
    groups.push({ n: g, name, units: ids, awake: i !== 2 && i !== 4, acted: false, guard: near });
  });
  for (const u of units) if (u.sq >= 0) u.z = Math.max(0, map.elev[u.sq]);
  const objs: Obj[] = [], put = (kind: string, name: string, near: Sq): Obj => { const x: Obj = { id: objs.length, kind, key: kind, name, sq: room(map, taken, near, 1), held: -1 }; objs.push(x); return x; };
  Object.entries(map.marks).filter(([k]) => /^c\d/.test(k)).slice(0, 3).forEach(([, v]) => put('chest', 'Chest', v[0])); if (!objs.length) put('chest', 'Chest', at(0.3, 0.5)); put('objective', 'Objective', at(0.62, 0.46)); put('light', 'Torch', at(0.42, 0.62)); put('marker', 'Marker', at(0.55, 0.68)); put('satchel', 'Satchel', at(0.36, 0.42));
  if (units[1]) units[1].carry = [90];
  const disc = (c: Sq, r: number): Sq[] => { const x = c % w, y = (c / w) | 0, out: Sq[] = []; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + r * 0.6 && x + i >= 0 && y + j >= 0 && x + i < w && y + j < h) out.push((y + j) * w + x + i); return out; };
  const zones: Zone[] = [{ id: 1, r: 'demo', own: 0, side: 0, name: 'Bless', cells: disc(units[0].sq, 3), on: units[0].id, radius: 6, until: 'game' as never }, { id: 2, r: 'demo', own: 5, side: 1, name: 'Wall of Vines', cells: disc(at(0.7, 0.55), 2).filter((s) => map.type[s] < 3), until: 'game' as never, hazard: true }];
  if (map.dark) for (const u of units.filter((x) => x.side !== 2)) zones.push({ id: 10 + u.id, r: 'demo', own: u.id, side: u.side, name: '', cells: disc(u.sq, 4), until: 'game' as never, light: true });
  return { map, units, objs, zones, groups, patches: [], terrKey: `${map.id}:0`, round: 3, turnNo: 1, global: [], scen: {}, parties: ([0, 1] as const).map((side) => ({ side, name: '', heroes: [], leader: -1, passed: false, coins: [], x: {} })) } as unknown as State;
}

/** A round of blows, walks, and bad luck for the playback. */
export function events(s: State): { events: Ev[]; after: State } {
  const after = structuredClone(s), w = s.map.w, by = (id: number): Unit => after.units[id], evs: Ev[] = [], e = (t: Ev['t'], o: Record<string, unknown> = {}): void => { evs.push({ t, ...o }); };
  const free = (q: Sq): boolean => q >= 0 && q < w * s.map.h && s.map.type[q] < 2 && !after.units.some((u) => u.at === 'in' && u.sq >= 0 && Math.abs((u.sq % w) - (q % w)) < SIZE[u.sz] && (q % w) >= (u.sq % w) && ((q / w) | 0) >= ((u.sq / w) | 0) && ((q / w) | 0) < ((u.sq / w) | 0) + SIZE[u.sz]);
  const walk = (u: Unit, to: Sq, max: number): void => {
    const path: Sq[] = []; let p = u.sq; for (let i = 0; i < max; i++) { const dx = Math.sign((to % w) - (p % w)), dy = Math.sign(((to / w) | 0) - ((p / w) | 0)), opts = [p + dx + dy * w, p + dx, p + dy * w].filter((q) => q !== p && Math.abs((q % w) - (p % w)) <= 1 && free(q)); if (!opts.length || Math.max(Math.abs((opts[0] % w) - (to % w)), Math.abs(((opts[0] / w) | 0) - ((to / w) | 0))) < 1) break; p = opts[0]; path.push(p); }
    e('move.start', { u: u.id, mode: 'walk', from: u.sq, path: path.map((q) => [q, 'w']), z: u.z }); for (const q of path) { e('step', { u: u.id, from: u.sq, sq: q, z: Math.max(0, s.map.elev[q]), how: 'w', cost: 1, mode: 'walk' }); u.sq = q; u.z = Math.max(0, s.map.elev[q]); } e('move.end', { u: u.id, sq: u.sq, z: u.z, why: 'done' });
  };
  let src = 1;
  const strike = (a: Unit, b: Unit, type: string, how: string, dice: [number, number][], flat: number, extra?: { dodge?: boolean; cond?: CondName; crit?: boolean }): void => {
    const sum = dice.reduce((n, [, r]) => n + r, 0) + flat; src++; e('attack', { u: a.id, tg: [b.id], src, how, name: 'Weapon', types: [type], nth: 0 });
    if (extra?.dodge !== undefined) { e('react', { u: b.id, src, name: 'Dodge', for: b.id, ap: 1 }); e('check', { u: b.id, kind: 'dodge', d: [extra.dodge ? 16 : 5], nat: extra.dodge ? 16 : 5, mod: 2, total: extra.dodge ? 18 : 7, ok: extra.dodge }); e('dodge', { u: b.id, by: a.id, ok: extra.dodge }); if (extra.dodge) return; }
    e('damage.roll', { u: a.id, src, dice: dice.map(([d, r], i) => ({ d, r, type, k: extra?.crit && i === dice.length - 1 ? 'explode' : 'base', kept: true })), flat, total: sum }); if (extra?.crit) e('crit', { u: a.id, tg: [b.id], src, type }); const was = b.hp; b.hp = Math.max(0, was - sum); e('damage', { u: b.id, by: a.id, src, n: sum, type }); e('hploss', { u: b.id, by: a.id, src, n: was - b.hp, was, now: b.hp, max: b.hpMax, type });
    if (extra?.cond && b.hp > 0) { b.cond.push({ c: extra.cond, by: a.id }); e('cond', { u: b.id, by: a.id, c: extra.cond }); }
    if (b.hp === 0) { e(b.side === 2 ? 'death' : 'ko', { u: b.id, by: a.id, sq: b.sq }); if (b.side === 2) b.at = 'dead'; else b.cond.push({ c: 'knockedOut', by: a.id }); }
  };
  const start = (u: Unit): void => { for (const x of after.units) x.acting = false; u.acting = true; e('act.start', { u: u.id, ap: 5 }); }, stop = (u: Unit): void => { u.acting = false; u.acted = true; e('act.end', { u: u.id }); };
  const far = (a: Unit, b: Unit): number => Math.max(Math.abs((a.sq % w) - (b.sq % w)), Math.abs(((a.sq / w) | 0) - ((b.sq / w) | 0))), nearest = (a: Unit, f: (u: Unit) => boolean): Unit => after.units.filter((u) => u.at === 'in' && f(u)).sort((x, y) => far(a, x) - far(a, y))[0];
  e('round.start', { r: 4 }); for (const u of after.units) u.acted = u.acting = false;
  const [h0, h1, h2] = [by(0), by(1), by(2)], foe = nearest(h0, (u) => u.side === 2);
  start(h0); walk(h0, foe.sq, 5); strike(h0, foe, 'slashing', 'melee', [[8, 6]], 3); const next = foe.hp > 0 ? foe : nearest(h0, (u) => u.side === 2); strike(h0, next, 'slashing', 'melee', [[8, 8], [8, 5]], 3, { crit: true }); stop(h0);
  const big = nearest(h1, (u) => u.side === 2 && u.id !== foe.id); start(h1); src++; const hit = after.units.filter((u) => u.at === 'in' && u.side === 2 && far(u, big) <= 2).slice(0, 5), bx = big.sq % w, byy = (big.sq / w) | 0, area: Sq[] = []; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (bx + i >= 0 && byy + j >= 0 && bx + i < w && byy + j < s.map.h) area.push((byy + j) * w + bx + i);
  e('cast', { u: h1.id, src, ent: 'pow', name: 'Fireball', tier: 2, trad: 'arcane', tg: hit.map((u) => u.id), cells: area }); e('check', { u: h1.id, kind: 'cast', d: [14], nat: 14, mod: 3, total: 17, ok: true }); e('cast.result', { u: h1.id, ok: true }); e('damage.roll', { u: h1.id, src, dice: [{ d: 6, r: 5, kept: true, k: 'base' }, { d: 6, r: 2, kept: true, k: 'base' }], flat: 2, total: 9 });
  for (const u of hit) { const was = u.hp; u.hp = Math.max(0, was - 9); e('hploss', { u: u.id, by: h1.id, src, n: was - u.hp, was, now: u.hp, max: u.hpMax, type: 'fire' }); if (!u.hp) { u.at = 'dead'; e('death', { u: u.id, sq: u.sq }); } } stop(h1);
  start(h2); e('heal', { u: h2.id, n: 8, was: h2.hp, now: Math.min(h2.hpMax, h2.hp + 8), max: h2.hpMax }); h2.hp = Math.min(h2.hpMax, h2.hp + 8); e('cond.end', { u: h2.id, c: 'burning' }); h2.cond = h2.cond.filter((c) => c.c !== 'burning'); stop(h2);
  const asleep = after.groups.find((g) => !g.awake); if (asleep) { asleep.awake = true; e('wake', { g: asleep.n, why: 'seen', by: h2.id, units: asleep.units }); }
  e('phase', { k: 'monster' }); const foes = after.units.filter((u) => u.side === 2);
  foes.forEach((m, i) => { if (m.at !== 'in' || !after.groups.find((g) => g.n === m.group)?.awake) return; const prey = nearest(m, (u) => u.side !== 2 && u.hp > 0); if (!prey) return; start(m); if (far(m, prey) > 1 && m.sz < 2) walk(m, prey.sq, 6); if (far(m, prey) <= 2 && i % 2 === 0) strike(m, prey, ['piercing', 'slashing', 'blunt'][i % 3], i % 5 === 4 ? 'ranged' : 'melee', [[6, 1 + (i % 6)]], 1, i % 4 === 0 ? { dodge: i % 8 === 0 } : i % 6 === 2 ? { cond: 'bleeding' } : {}); stop(m); });
  return { events: evs, after };
}

/** What the other scene leaves out: defences, throws, falls, summons, and spells that go wrong. */
export function feats(s: State): { events: Ev[]; after: State } {
  const after = structuredClone(s), w = s.map.w, evs: Ev[] = [], e = (t: Ev['t'], o: Record<string, unknown> = {}): void => { evs.push({ t, ...o }); }, a = after.units[1], ok = (q: Sq): boolean => q >= 0 && q < w * s.map.h && s.map.type[q] < 2 && !after.units.some((u) => u.at === 'in' && u.sq === q);
  const far = (u: Unit): number => Math.hypot((u.sq % w) - (a.sq % w), ((u.sq / w) | 0) - ((a.sq / w) | 0)), foe = after.units.filter((u) => u.side === 2 && u.sz < 2 && u.at === 'in').sort((x, y) => far(x) - far(y));
  const [b, c] = foe; let src = 90; const hurt = (u: Unit, by: Unit, n: number, type: string): void => { const was = u.hp; u.hp = Math.max(1, was - n); e('hploss', { u: u.id, by: by.id, src, n: was - u.hp, was, now: u.hp, max: u.hpMax, type }); };
  e('phase', { k: 'party' }); e('act.start', { u: a.id, ap: 5 });
  src++; e('attack', { u: a.id, tg: [b.id], src, how: 'melee', name: 'Mace', types: ['blunt'], nth: 0 }); e('damage.roll', { u: a.id, src, dice: [{ d: 8, r: 1, kept: true, k: 'base' }], flat: 3, total: 4, tm: true }); e('totalmiss', { u: a.id, tg: [b.id], src });
  src++; e('attack', { u: a.id, tg: [b.id], src, how: 'melee', name: 'Mace', types: ['blunt'], nth: 1 }); e('damage.roll', { u: a.id, src, dice: [{ d: 8, r: 6, kept: true, k: 'base' }], flat: 3, total: 9 }); hurt(b, a, 5, 'blunt');
  const dx = Math.sign((b.sq % w) - (a.sq % w)) || 1, path: Sq[] = []; for (let q = b.sq + dx; path.length < 3 && ok(q); q += dx) path.push(q); if (path.length) { e('forced', { u: b.id, by: a.id, path, sq: path[path.length - 1], n: path.length * 2 }); b.sq = path[path.length - 1]; } e('collision', { u: b.id, n: 2 }); hurt(b, a, 2, 'blunt'); b.cond.push({ c: 'prone', by: a.id }); e('cond', { u: b.id, by: a.id, c: 'prone' }); e('act.end', { u: a.id });
  e('phase', { k: 'monster' }); e('act.start', { u: c.id, ap: 2 }); for (const [type, how] of [['piercing', 'melee'], ['slashing', 'ranged']]) { src++; e('attack', { u: c.id, tg: [a.id], src, how, name: 'Spear', types: [type], nth: 0 }); if (how === 'melee') { e('react', { u: a.id, src, name: 'Parry' }); e('check', { u: a.id, kind: 'parry', d: [17], nat: 17, total: 21, ok: true }); e('parry', { u: a.id, by: c.id, ok: true }); e('riposte', { u: a.id, tg: [c.id] }); } else { e('react', { u: a.id, src, name: 'Block' }); e('block', { u: a.id, by: c.id, n: 3 }); e('damage.roll', { u: c.id, src, dice: [{ d: 6, r: 6, kept: true, k: 'base' }, { d: 6, r: 4, kept: true, k: 'explode' }], flat: 1, total: 11 }); hurt(a, c, 4, type); } } e('act.end', { u: c.id });
  e('phase', { k: 'party' }); const m = after.units[0]; e('act.start', { u: m.id, ap: 5 }); src++; e('cast', { u: m.id, src, name: 'Phase Step', tg: [] }); e('cast.result', { u: m.id, ok: true }); let to = m.sq; for (let r = 5; r > 1 && to === m.sq; r--) for (const q of [m.sq - r, m.sq + r * w, m.sq + r, m.sq - r * w]) if (ok(q)) { to = q; break; } e('teleport', { u: m.id, from: m.sq, sq: to, z: 0 }); m.sq = to;
  const pet = { ...structuredClone(after.units[0]), id: after.units.length, name: 'Wolf', key: 'mon.dire-wolf', cls: undefined, kind: 'summon', acting: false, sq: [m.sq + 1, m.sq - 1, m.sq + w].find(ok) ?? m.sq, hp: 10, hpMax: 10, cond: [], carry: [] } as unknown as Unit; after.units.push(pet); e('summon', { u: pet.id, by: m.id, sq: pet.sq });
  src++; e('cast', { u: m.id, src, name: 'Chain Lightning', tg: [c.id] }); e('check', { u: m.id, kind: 'cast', d: [1], nat: 1, total: 4, ok: false }); e('cast.result', { u: m.id, ok: false, fumble: true }); e('backlash', { u: m.id }); hurt(m, m, 3, 'electric'); e('fall', { u: m.id, n: 10, sq: m.sq, from: 10, to: 0 }); hurt(m, m, 4, 'blunt'); e('thp', { u: a.id, was: 0, now: 6 }); a.thp = 6; e('act.end', { u: m.id }); m.acted = true;
  return { events: evs, after };
}

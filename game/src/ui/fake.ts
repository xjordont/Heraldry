// A stand-in for the engine: invented positions, invented dice, and a few actions that look like the real ones. It shows every
// question that the real engine can ask, for '#demo' and for the tests of the interface. Nothing in the game uses it.
import type { ActionButton, EngineApi, MoveMap, Need, Preview, Targets } from '../engine/api.ts';
import { T_BLOCKING, T_COVER, T_IMPASSABLE, TAG, type ActionDecl, type Ask, type Choice, type Decision, type Ev, type MapData, type PathStep, type Sel, type Sq, type State, type StepResult, type Uid, type Unit } from '../engine/types.ts';
import type { LuckOdds, ReactOdds } from './orders.ts';
import { localSession } from './local.ts';
import type { Briefing, Session } from './session.ts';

const W = 24;
const sq = (x: number, y: number): Sq => y * W + x;
const side = (u: { sz: number }): number => (u.sz < 2 ? 1 : u.sz);

function map(): MapData {
  const n = W * W, m: MapData = { id: 'demo', w: W, h: W, type: new Uint8Array(n), tags: new Uint16Array(n), elev: new Int8Array(n), feat: new Int16Array(n).fill(-1), features: [], marks: {}, zones: {}, dark: false, climate: 'greenmark' };
  const add = (name: string, art: string, type: 0 | 1 | 2 | 3, tags: number, x: number, y: number, w: number, h: number, elev = 0): void => {
    const cells: Sq[] = [];
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const q = sq(i, j); cells.push(q); m.type[q] = type; m.tags[q] = tags; m.elev[q] = elev; m.feat[q] = m.features.length; }
    m.features.push({ id: `f${m.features.length}`, name, type, tags, cells, art });
  };
  add('Ruin wall', 'wall', T_BLOCKING, 0, 9, 11, 4, 1); add('Ruin wall', 'wall', T_BLOCKING, 0, 9, 12, 1, 3); add('Great oak', 'greattree', T_BLOCKING, TAG.natural, 4, 5, 2, 2); add('Great oak', 'greattree', T_BLOCKING, TAG.natural, 18, 4, 2, 2);
  add('Thicket', 'thicket', T_COVER, TAG.natural | TAG.difficult, 2, 13, 3, 3); add('Thicket', 'thicket', T_COVER, TAG.natural | TAG.difficult, 17, 15, 4, 2); add('Low wall', 'rubble', T_COVER, 0, 14, 7, 3, 1); add('Stream', 'water', 0, TAG.shallow | TAG.difficult, 0, 9, 7, 1); add('Boulder', 'plain-impassable', T_IMPASSABLE, TAG.natural, 7, 17, 2, 1); add('Knoll', 'hill', 0, 0, 19, 10, 3, 3, 1);
  m.zones = { '0': [], '1': [] };
  return m;
}
type U = Partial<Unit> & { key: string; name: string; side: 0 | 1 | 2; sq: Sq; hp: number };
function unit(id: Uid, x: U): Unit {
  const hero = x.side !== 2;
  return {
    id, kind: hero ? 'hero' : 'monster', group: hero ? 0 : 1, sz: 1, z: 0, at: 'in', lvl: 1, ab: hero ? [2, 1, 0, 0] : null, hpMax: x.hp, thp: 0, ap: hero ? 3 : 0, apMax: hero ? 3 : 0, apHeld: 0, nrgHeld: 0, nrg: 0, nrgMax: 0, luck: hero ? 1 : 0, luckMax: hero ? 1 : 0, spd: 10, av: 0, wounds: 0,
    injuries: [], cond: [], lock: [], rules: [], weapons: [], items: [], nat: [], powers: [], tags: [], acted: false, acting: false, acts: 0, chain: 0, spentAp: 0, used: {}, carry: [], mon: hero ? null : { m: x.key, lvl: 2, cv: 3, spent: {}, lastHit: -1 }, ...x,
  };
}
const item = (e: string, q = 1, slot?: Unit['items'][number]['slot']): Unit['items'][number] => ({ e, q, ...(slot ? { slot } : {}) });
export function demoState(): State {
  const units: U[] = [
    { key: 'hero:hero.basic.ironscar', name: 'Ironscar', side: 0, sq: sq(11, 17), hp: 14, hpMax: 19, ab: [4, 0, 0, 0], spd: 8, av: 1, cls: 'cls.fighter', anc: 'anc.dwarf', bg: 'bg.soldier', leader: true, weapons: [{ w: 'wpn.mace', i: 0, hands: 1 }], items: [item('wpn.mace', 1, 'main'), item('shd.heater-shield', 1, 'off'), item('arm.mail-shirt', 1, 'chest'), item('wpn.spear'), item('pot.t1.acid')], cond: [{ c: 'bleeding', by: 5 }] },
    { key: 'hero:hero.basic.hearthbell', name: 'Hearthbell', side: 0, sq: sq(9, 19), hp: 16, ab: [2, -2, -1, 4], spd: 8, av: 2, nrg: 8, nrgMax: 9, cls: 'cls.cleric', anc: 'anc.dwarf', bg: 'bg.soldier', weapons: [{ w: 'wpn.mace', i: 0, hands: 1 }], items: [item('wpn.mace', 1, 'main'), item('shd.heater-shield', 1, 'off'), item('arm.ring-shirt', 1, 'chest'), item('gear.bandages', 2)], powers: ['pow.divine.sacred-spark', 'pow.divine.healing-touch', 'pow.divine.armour-of-faith'] },
    { key: 'hero:hero.basic.starcinder', name: 'Starcinder', side: 0, sq: sq(13, 20), hp: 9, ab: [-2, 0, 5, 0], spd: 12, nrg: 11, nrgMax: 11, cls: 'cls.wizard', anc: 'anc.elf', bg: 'bg.artisan', weapons: [{ w: 'wpn.quarterstaff', i: 0, hands: 2 }], items: [item('wpn.quarterstaff', 1, 'both'), item('gear.bandages', 1)], powers: ['pow.arcane.arcane-dart', 'pow.arcane.burning-hands', 'pow.arcane.ice-ray'], acted: true, ap: 1 },
    { key: 'hero:hero.basic.blackknife', name: 'Blackknife', side: 1, sq: sq(15, 6), hp: 11, ab: [1, 3, 1, 0], ap: 1, acted: true, cls: 'cls.rogue', anc: 'anc.human', bg: 'bg.smuggler' },
    { key: 'hero:hero.basic.gallowtusk', name: 'Gallowtusk', side: 1, sq: sq(12, 8), hp: 9, hpMax: 15, ab: [4, 1, -2, -1], cls: 'cls.fighter', anc: 'anc.orc', bg: 'bg.vagabond', leader: true, cond: [{ c: 'prone', by: 0 }] },
    { key: 'mon.dire-wolf', name: 'Dire Wolf 1', side: 2, sq: sq(12, 16), hp: 15, hpMax: 15, spd: 16, av: 1 },
    { key: 'mon.dire-wolf', name: 'Dire Wolf 2', side: 2, sq: sq(14, 13), hp: 6, hpMax: 15, spd: 16, av: 1 },
    { key: 'mon.dire-wolf', name: 'Dire Wolf 3', side: 2, sq: sq(6, 12), hp: 15, hpMax: 15, spd: 16, av: 1 },
    { key: 'mon.forest-troll', name: 'Forest Troll', side: 2, sq: sq(20, 11), sz: 2, z: 1, hp: 40, hpMax: 40, spd: 12, av: 2, group: 2 },
  ];
  return {
    v: 1, rules: { id: 'core', wounds: true, injuries: true, luck: true, koDamageRemoves: false, koIsOut: false, freeGear: false, gearLimits: true, monsterAi: 'core' }, opts: { seed: 1, mode: 'pvpve', profile: 'core', scenario: 'scn.greenmark-1', size: 3 }, map: map(), patches: [], terrKey: '', rng: { setup: 1, dice: 7, rd: 1, cos: 1 }, scriptAt: 0, nextId: 1,
    round: 2, phase: 'party', monstersFirst: false, init: 0, initPrev: 1, turn: 0, active: -1, units: units.map((u, i) => unit(i, u)), objs: [{ id: 0, kind: 'chest', key: 'chest', name: 'Treasure Chest', sq: sq(10, 13), held: -1, cv: 5 }, { id: 1, kind: 'satchel', key: 'satchel', name: 'Dispatch Satchel', sq: sq(12, 13), held: -1 }], zones: [],
    groups: [{ n: 1, name: 'Dire Wolves', units: [5, 6, 7], awake: true, acted: false, guard: -1 }, { n: 2, name: 'Forest Troll', units: [8], awake: false, acted: false, guard: -1 }], parties: [{ side: 0, name: 'Road Wardens', heroes: [0, 1, 2], leader: 0, passed: false, coins: [{ n: 5, why: 'Dire Wolf', banked: true }], x: {} }, { side: 1, name: 'Black Briar Raiders', heroes: [3, 4], leader: 4, passed: false, coins: [], x: {} }],
    srcs: [], stack: [], global: [], damage: {}, apl: 1, scen: {}, ask: null, over: null, turnNo: 1,
  };
}

/* --------------------------------------------------------- the toy engine */

const clone = (s: State): State => ({ ...s, rng: { ...s.rng }, units: s.units.map((u) => ({ ...u, cond: u.cond.slice(), items: u.items.map((i) => ({ ...i })) })), objs: s.objs.map((o) => ({ ...o })), groups: s.groups.map((g) => ({ ...g })), parties: s.parties.map((p) => p && { ...p, coins: p.coins.slice() }), scen: { ...s.scen } });
const die = (s: State, d: number): number => { s.rng.dice = (Math.imul(s.rng.dice, 1103515245) + 12345) >>> 0; return ((s.rng.dice >>> 16) % d) + 1; };
const live = (s: State): Unit[] => s.units.filter((u) => u.at === 'in' && u.hp > 0);
const cells = (u: Unit): Sq[] => Array.from({ length: side(u) ** 2 }, (_, i) => u.sq + (i % side(u)) + Math.floor(i / side(u)) * W);
const gap = (a: Sq, b: Sq): number => Math.max(Math.abs((a % W) - (b % W)), Math.abs(Math.floor(a / W) - Math.floor(b / W)));
const far = (a: Unit, b: Unit): number => Math.min(...cells(a).flatMap((p) => cells(b).map((q) => gap(p, q))));
const has = (u: Unit, c: string): boolean => u.cond.some((x) => x.c === c);
function sight(s: State, a: Sq, b: Sq): boolean {
  const n = gap(a, b);
  for (let i = 1; i < n; i++) if (s.map.type[sq(Math.round((a % W) + (((b % W) - (a % W)) * i) / n), Math.round(Math.floor(a / W) + ((Math.floor(b / W) - Math.floor(a / W)) * i) / n))] === T_BLOCKING) return false;
  return true;
}
function flood(s: State, u: Unit, max: number): { cost: Int16Array; prev: Int16Array } {
  const cost = new Int16Array(W * W).fill(-1), prev = new Int16Array(W * W).fill(-1), taken = new Set(live(s).filter((x) => x.id !== u.id).flatMap(cells));
  cost[u.sq] = 0;
  const open = [u.sq];
  while (open.length) {
    open.sort((a, b) => cost[a] - cost[b]);
    const q = open.shift()!;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = (q % W) + dx, y = Math.floor(q / W) + dy, t = sq(x, y);
      if ((!dx && !dy) || x < 0 || y < 0 || x >= W || y >= W || s.map.type[t] >= T_IMPASSABLE || taken.has(t)) continue;
      const c = cost[q] + (dx && dy ? 3 : 2) * (s.map.tags[t] & TAG.difficult ? 2 : 1);
      if (c > max || (cost[t] >= 0 && cost[t] <= c)) continue;
      cost[t] = c; prev[t] = q; open.push(t);
    }
  }
  return { cost, prev };
}
const need = (k: Need['k'], label: string, i = 0): Need[] => [{ k, i, label, min: 1, max: 1 }];
const POW: Record<string, { name: string; ap: number; nrg: number; range: number; die: number; who: 'enemy' | 'ally' | 'cone' }> = {
  'pow.divine.sacred-spark': { name: 'Sacred Spark', ap: 1, nrg: 0, range: 10, die: 4, who: 'enemy' }, 'pow.divine.healing-touch': { name: 'Healing Touch', ap: 1, nrg: 1, range: 1, die: 10, who: 'ally' }, 'pow.divine.armour-of-faith': { name: 'Armour of Faith', ap: 1, nrg: 1, range: 12, die: 0, who: 'ally' },
  'pow.arcane.arcane-dart': { name: 'Arcane Dart', ap: 1, nrg: 0, range: 12, die: 4, who: 'enemy' }, 'pow.arcane.burning-hands': { name: 'Burning Hands', ap: 2, nrg: 2, range: 3, die: 6, who: 'cone' }, 'pow.arcane.ice-ray': { name: 'Ice Ray', ap: 2, nrg: 1, range: 18, die: 10, who: 'enemy' },
};
const NAMES: Record<string, string> = { 'wpn.mace': 'Mace', 'wpn.spear': 'Spear', 'wpn.quarterstaff': 'Quarterstaff', 'pot.t1.acid': 'Acid (Phosphoric)', 'gear.bandages': 'Bandages' };

function actions(s: State, id: Uid): ActionButton[] {
  const u = s.units[id], poor = (ap: number, nrg = 0): string | undefined => (u.ap < ap ? `This needs ${ap} AP, and ${u.name} has ${u.ap}.` : u.nrg < nrg ? `This needs ${nrg} NRG, and ${u.name} has ${u.nrg}.` : undefined);
  const b = (x: string, group: ActionButton['group'], label: string, ap: number, n: Need[], no?: string, more: Partial<ActionButton> = {}): ActionButton => ({ id: x, group, label, cost: { ap }, need: n, ...(no ?? poor(ap) ? { no: no ?? poor(ap) } : {}), ...more });
  const foes = live(s).filter((x) => x.side !== u.side);
  return [
    b('move', 'move', 'Move', 1, need('path', 'Choose where to go'), undefined, { ent: 'act.move' }), b('shift', 'move', 'Shift', 1, need('path', 'Choose where to go'), undefined, { ent: 'act.shift' }), ...(has(u, 'prone') ? [b('stand', 'move', 'Stand', 1, [], undefined, { ent: 'act.stand' })] : []),
    ...u.weapons.map((w, i) => b(`attack:${i}`, 'fight', NAMES[w.w], 1, need('unit', 'Choose an enemy'), poor(1) ?? (foes.some((f) => far(u, f) <= 1) ? undefined : 'No enemy is within reach.'), { ent: w.w, ...(w.w === 'wpn.mace' ? {} : { opts: [{ id: 'two', label: 'Use both hands' }] }) })),
    b('push', 'fight', 'Push', 1, need('unit', 'Choose whom to push'), poor(1) ?? (foes.some((f) => far(u, f) <= 1) ? undefined : 'Nobody is adjacent.'), { ent: 'act.push' }),
    ...u.powers.map((p) => { const x = POW[p]; return b(`power:${p}`, 'power', x.name, x.ap, x.who === 'cone' ? need('dir', 'Choose a direction') : need('unit', x.who === 'ally' ? 'Choose an ally' : 'Choose an enemy'), poor(x.ap, x.nrg), { cost: { ap: x.ap, nrg: x.nrg }, ent: p, ...(p === 'pow.arcane.burning-hands' ? { opts: [{ id: 'emp:1', label: 'Empower: Cone 6"', cost: { nrg: 1 } }] } : {}) }); }),
    ...u.items.flatMap((it, i) => (/^(pot|gear)\./.test(it.e) ? [b(`item:${i}`, 'item', `${NAMES[it.e]}${it.q > 1 ? ` (${it.q})` : ''}`, 1, need('unit', it.e.startsWith('pot') ? 'Choose an enemy' : 'Choose an ally'), it.e === 'gear.bandages' ? 'Nobody nearby has a severed artery.' : poor(1), { ent: it.e })] : [])),
    b('gear', 'item', 'Change what you hold', 1, need('pick', 'Choose what to hold'), u.items.length > 3 ? undefined : 'There is nothing else to hold.', { ent: 'rule.7-2' }),
    ...s.objs.filter((o) => !o.gone && o.held < 0 && gap(u.sq, o.sq) <= 1).map((o) => b(`interact:${o.id}:open`, 'other', `Interact: ${o.name}`, 1, [], undefined, { ent: 'act.interact' })),
    b('hide', 'other', 'Hide', 1, [], foes.some((f) => far(u, f) <= 8) ? 'An enemy can see you here.' : undefined, { ent: 'act.hide' }), b('wait', 'other', 'Wait', 1, [], undefined, { ent: 'act.wait' }),
    b('end', 'other', 'End activation', 0, [], u.spentAp > 0 ? undefined : 'Spend at least 1 AP first. Wait is enough.', { ent: 'rule.3-3-1' }),
  ];
}
function targets(s: State, id: Uid, button: string, sel: Sel[], opts: string[] = []): Targets {
  const u = s.units[id], b = actions(s, id).find((x) => x.id === button)!, n = b.need[0], x = sel[0], open = n && !(n.k === 'unit' ? x?.u : n.k === 'dir' ? x?.dir !== undefined : n.k === 'pick' ? opts.some((o) => !o.startsWith('emp') && o !== 'two') : x?.sq);
  const out: Targets = { units: [], squares: [], objects: [], picks: [], min: 1, max: 1, ...(open ? { need: n } : {}) };
  if (!open) return out;
  if (n.k === 'pick') out.picks = [{ id: 'main:3', label: 'Spear' }, { id: 'main:0,off:1', label: 'Mace and Heater Shield', no: 'You hold these now.' }];
  else if (n.k === 'dir') for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (dx || dy) out.squares.push(u.sq + dx + dy * W); }
  else if (n.k === 'path') moves(s, id, button === 'shift' ? 'shift' : 'walk').cost.forEach((c, q) => { if (c > 0) out.squares.push(q); });
  else {
    const p = POW[button.slice(6)], ally = p?.who === 'ally', range = p?.range ?? (button.startsWith('item') ? 6 : 1);
    for (const t of live(s)) if ((t.side === u.side) === ally) out.units.push({ u: t.id, ...(far(u, t) > range ? { no: `${t.name} is ${far(u, t)}" away. The range is ${range}".` } : !sight(s, u.sq, t.sq) ? { no: `${t.name} is out of sight.` } : range > 1 && s.map.type[t.sq] === T_COVER ? { cover: true } : {}) });
  }
  return out;
}
function moves(s: State, id: Uid, mode: MoveMap['mode']): MoveMap { const u = s.units[id], max = mode === 'shift' ? 2 : u.spd; return { mode, max, cost: flood(s, u, max).cost }; }
function path(s: State, id: Uid, mode: MoveMap['mode'], to: Sq, via: Sq[] = []): ReturnType<EngineApi['path']> {
  const u = s.units[id], max = mode === 'shift' ? 2 : u.spd, out: PathStep[] = [];
  let at = u.sq, cost = 0;
  for (const q of [...via.filter((v) => v !== to), to]) {
    const f = flood(s, { ...u, sq: at }, max - cost);
    if (f.cost[q] <= 0) return null;
    const leg: Sq[] = [];
    for (let k = q; k !== at; k = f.prev[k]) leg.unshift(k);
    out.push(...leg.map((x): PathStep => [x, 'w']));
    cost += f.cost[q]; at = q;
  }
  const near = live(s).filter((x) => x.side !== u.side && far(u, x) <= 1);
  return { path: out, cost, provokes: mode === 'shift' ? [] : near.filter((x) => out.some(([q]) => gap(q, x.sq) > 1)).map((x) => x.id), wakes: s.groups.filter((g) => !g.awake && g.units.some((x) => out.some(([q]) => gap(q, s.units[x].sq) <= 6))).map((g) => g.n), risks: out.some(([q]) => s.map.tags[q] & TAG.shallow) ? ['Shallow Water: 2" for each square'] : [] };
}
const cone = (s: State, u: Unit, dir: Sq, r: number): Sq[] => { const dx = (dir % W) - (u.sq % W), dy = Math.floor(dir / W) - Math.floor(u.sq / W), out: Sq[] = []; for (let q = 0; q < W * W; q++) { const x = (q % W) - (u.sq % W), y = Math.floor(q / W) - Math.floor(u.sq / W), d = Math.hypot(x, y); if (d > 0 && d <= r + 0.5 && (x * dx + y * dy) / (d * Math.hypot(dx, dy)) >= 0.7 && s.map.type[q] !== T_BLOCKING) out.push(q); } return out; };
function odds(d: number, mod: number, t: Unit): Preview['odds'][number] { const v = Array.from({ length: d }, (_, i) => Math.max(0, i + 1 + mod - t.av)), ko = v.filter((x) => x >= t.hp).length / d; return { u: t.id, avg: v.reduce((a, b) => a + b, 0) / d + 0.4, lo: v[0], hi: v[d - 1], ko, none: v.filter((x) => !x).length / d }; }
function preview(s: State, id: Uid, a: ActionDecl): Preview {
  const u = s.units[id], out: Preview = { cells: [], hits: [], odds: [], notes: [], reactions: [] };
  if (a.k === 'move' || a.k === 'shift') { if (u.ap <= 1 && !u.acted) out.notes.push(`${u.name} keeps no AP for a Reaction.`); return out; }
  const rx = (ts: Unit[]): void => { for (const t of ts) if (t.side !== 2 && t.ap > 0) out.reactions.push({ u: t.id, name: 'Dodge', ap: 1 }); };
  if (a.k === 'attack') { out.hits = a.t; const t = s.units[a.t[0]]; if (t) { out.odds = [odds(6, u.ab![0], t)]; rx([t]); if (u.chain) out.notes.push('Second attack this activation: Disadvantage.'); } }
  if (a.k === 'push') { out.hits = [a.t]; out.check = 0.6; }
  if (a.k === 'power') {
    const p = POW[a.p], m = p.nrg || p.who === 'cone' ? Math.max(...u.ab!) : 0;
    if (p.who === 'cone') { out.cells = cone(s, u, a.sel[0]?.dir ?? u.sq, a.emp ? 6 : 3); out.hits = live(s).filter((t) => t.id !== id && out.cells.includes(t.sq)).map((t) => t.id); } else out.hits = a.sel[0]?.u ?? [];
    const ts = out.hits.map((x) => s.units[x]);
    if (p.who !== 'ally') { out.check = 0.75; out.odds = ts.map((t) => odds(p.die, m, t)); rx(ts); if (ts.some((t) => t.side === u.side)) out.notes.push('This also hits an ally.'); }
  }
  return out;
}
function declare(s: State, id: Uid, button: string, sel: Sel[], opts: string[] = []): ActionDecl {
  const [k, rest] = [button.split(':')[0], button.slice(button.indexOf(':') + 1)], t = sel[0]?.u?.[0] ?? -1, e = opts.find((x) => x.startsWith('emp:'));
  if (k === 'attack') return { k, w: Number(rest), how: 'melee', t: t < 0 ? [] : [t], ...(opts.includes('two') ? { two: true } : {}) };
  if (k === 'push') return { k, t };
  if (k === 'power') return { k, p: rest, sel, ...(e ? { emp: Number(e.slice(4)) } : {}) };
  if (k === 'item') return { k, i: Number(rest), sel };
  if (k === 'interact') return { k, o: Number(rest.split(':')[0]), how: rest.split(':')[1] };
  if (k === 'gear') return { k, main: Number(opts[0]?.slice(5) ?? 0) };
  return { k: k as 'hide' };
}
function check(s: State, d: Decision): string | null {
  const a = s.ask;
  if (!a) return 'Nothing is being asked.';
  if (d.n !== a.n) return 'That answers an older question.';
  if (d.pick) { for (const p of d.pick) { const o = a.options.find((x) => x.id === p); if (!o) return 'No such option.'; if (o.no) return o.no; } return d.pick.length < (a.min ?? 1) && d.pick[0] !== 'no' ? `Choose ${a.min}.` : null; }
  if (!d.act) return 'An action is needed.';
  if (d.act.k === 'end') return s.units[a.u].spentAp > 0 ? null : 'Spend at least 1 AP first. Wait is enough.';
  return null;
}
const fallback = (_: State, a: Ask): Decision => (a.point === 'act' ? { n: a.n, act: { k: 'wait' } } : { n: a.n, pick: [a.options.find((o) => o.id === 'no')?.id ?? a.options.find((o) => !o.no)!.id] });

/* ------------------------------------------------------------- the story */

type P = Ask['point'];
function step(from: State, d: Decision): StepResult {
  const s = clone(from), evs: Ev[] = [], a = from.ask!, emit = (t: Ev['t'], x: Omit<Ev, 't'> = {}): void => { evs.push({ t, ...x }); };
  s.turnNo++; s.ask = null;
  let src = s.nextId;
  const ask = (point: P, u: Uid, title: string, options: Choice[] = [], x: Partial<Ask> = {}): void => { s.ask = { n: s.turnNo, side: 0, point, u, title, options, min: 1, max: 1, ctx: {}, ...x }; };
  const pay = (u: Unit, ap: number, nrg = 0): void => { emit('ap', { u: u.id, was: u.ap, now: u.ap - ap, why: 'action' }); u.ap -= ap; u.spentAp += ap; if (nrg) { emit('nrg', { u: u.id, was: u.nrg, now: u.nrg - nrg, why: 'Power' }); u.nrg -= nrg; } };
  const hurt = (u: Unit, n: number, type: string, by: Uid, sid: number): void => {
    emit('damage', { u: u.id, by, src: sid, n, raw: n + u.av, parts: [{ type, raw: n + u.av, av: u.av, red: 0, mult: 1, n }], type });
    if (!n) return;
    const was = u.hp; u.hp = Math.max(0, was - n);
    emit('hploss', { u: u.id, by, src: sid, n: was - u.hp, asked: n, was, now: u.hp, max: u.hpMax, kind: 'damage' });
    if (u.hp) return;
    if (u.mon) { u.at = 'dead'; emit('defeat', { u: u.id, by, src: sid, cv: 3, sq: u.sq }); } else { u.cond.push({ c: 'knockedOut', by }); emit('ko', { u: u.id, by, src: sid }); }
  };
  const strike = (u: Unit, t: Unit, name: string, ent: string, sides: number, mod: number, type: string, why?: string, adv = false): void => {
    src = s.nextId++; u.chain++;
    emit('attack', { u: u.id, tg: [t.id], src, how: 'melee', name, ent, types: [type], nth: u.chain });
    const r = die(s, sides), r2 = adv ? die(s, sides) : r, hi = Math.max(r, r2);
    emit('damage.roll', { u: u.id, src, name, dice: adv ? [{ d: sides, r, type, k: 'base', kept: r === hi }, { d: sides, r: r2, type, k: 'base', kept: r !== hi }] : [{ d: sides, r, type, k: 'base', kept: true }], flat: mod ? [{ n: mod, type, ...(why ? { why } : {}) }] : [], adv: adv ? ['Pack Tactics'] : [], dis: [], tm: hi === 1, crit: hi === sides, total: hi === 1 ? 0 : hi + mod, tg: [t.id] });
    if (hi === 1) { emit('totalmiss', { u: u.id, tg: t.id, src }); return; }
    const n = hi + mod;
    let av = t.av;
    if (t.side !== 2) { const x = die(s, 4); av = x; emit('av', { u: t.id, src, rolls: [{ d: 4, r: x, why: 'Mail Shirt' }], parts: [], full: x, n: x, why: [], used: Math.min(x, n) }); } else if (av) emit('av', { u: t.id, src, rolls: [], parts: [{ n: av, why: 'natural armour', ent: t.key }], full: av, n: av, why: [], used: av });
    hurt(t, Math.max(0, n - av), type, u.id, src);
  };
  const walk = (u: Unit, p: PathStep[], mode: string): void => { const at = u.sq; emit('move.start', { u: u.id, mode, from: at, path: p, z: u.z }); for (const [q] of p) { emit('step', { u: u.id, from: u.sq, sq: q, z: s.map.elev[q], how: 'w', cost: gap(u.sq, q) && u.sq % W !== q % W && Math.floor(u.sq / W) !== Math.floor(q / W) ? 3 : 2, mode }); u.sq = q; u.z = s.map.elev[q]; } emit('move.end', { u: u.id, sq: u.sq, z: u.z, from: at, why: 'done', mode }); };
  const act = (u: Unit): void => { ask('act', u.id, u.name, [], { domain: 'act', ctx: { end: u.spentAp > 0 } }); };
  const choose = (): void => { ask('activate', -1, 'Choose who activates', live(s).filter((x) => x.side === 0).map((x) => ({ id: String(x.id), label: x.name, u: x.id, ...(x.acted ? { no: `${x.name} has activated this round.` } : {}) }))); };
  const monsters = (): void => {
    s.phase = 'monster'; emit('phase', { k: 'monster' });
    for (const m of live(s).filter((x) => x.mon && s.groups[x.group - 1].awake)) {
      const t = live(s).filter((x) => x.side === 0).sort((x, y) => far(m, x) - far(m, y))[0];
      if (!t) break;
      s.active = m.id; m.chain = 0;
      emit('act.start', { u: m.id, ap: 0 });
      if (far(m, t) > 1) { const f = flood(s, m, m.spd); let best = -1; f.cost.forEach((c, q) => { if (c > 0 && (best < 0 || gap(q, t.sq) < gap(best, t.sq) || (gap(q, t.sq) === gap(best, t.sq) && c < f.cost[best]))) best = q; }); if (best >= 0) walk(m, path(s, m.id, 'walk', best)!.path, 'walk'); }
      if (far(m, t) <= 1) { strike(m, t, 'Bite', 'mon.dire-wolf.bite', 8, 2, 'piercing', undefined, m.id !== 5); if (t.hp > 0 && m.id === 6 && !has(t, 'prone')) { const r = die(s, 20); emit('check', { u: t.id, why: 'Takedown', kind: 'save', ab: 'STR', d: [r], nat: r, mod: t.ab![0], parts: [{ n: t.ab![0], why: 'STR' }], total: r + t.ab![0], ok: r + t.ab![0] >= 12, src }); if (r + t.ab![0] < 12) { t.cond.push({ c: 'prone', by: m.id }); emit('cond', { u: t.id, by: m.id, c: 'prone', src }); } } }
      emit('act.end', { u: m.id, ap: 0 });
    }
    s.active = -1; s.phase = 'end'; emit('phase', { k: 'end' });
    for (const u of live(s)) if (has(u, 'bleeding')) { const was = u.hp; u.hp = Math.max(0, was - 1); emit('hploss', { u: u.id, n: 1, was, now: u.hp, max: u.hpMax, kind: 'loss', name: 'Bleeding', ent: 'cond.bleeding' }); if (!u.hp) { u.cond.push({ c: 'knockedOut', by: -1 }); emit('ko', { u: u.id }); } }
    s.round++; emit('round.start', { r: s.round, ap: 3 });
    for (const u of s.units) { u.acted = false; u.spentAp = 0; if (u.apMax && u.hp > 0) u.ap = 3; }
    const x = die(s, 20), y = die(s, 20);
    emit('initiative', { mode: 'pvpve', rolls: [{ u: 0, r: x, n: 1, total: x + 1 }, { u: 4, r: y, n: 0, total: y }], winner: 0 });
    s.phase = 'party'; emit('phase', { k: 'party', first: 0 });
    ask('initiative.order', -1, 'You win Initiative. Who acts first?', [{ id: '0', label: 'Road Wardens' }, { id: '1', label: 'Black Briar Raiders' }]);
  };
  const u = a.u >= 0 ? s.units[a.u] : s.units[0], p = d.pick?.[0];
  switch (a.point) {
    case 'initiative.order': choose(); break;
    case 'activate': { const x = s.units[Number(p)]; s.active = x.id; x.acting = true; x.chain = 0; x.spentAp = 0; emit('act.start', { u: x.id, ap: x.ap }); act(x); break; }
    case 'react': {
      const w = s.units[5], id = s.nextId++;
      emit('attack', { u: 5, tg: [0], src: id, how: 'melee', name: 'Bite', ent: 'mon.dire-wolf.bite', types: ['piercing'], nth: 1 });
      if (p !== 'no') { emit('react', { u: 0, src: id, ent: `react.${p}`, name: p === 'dodge' ? 'Dodge' : p === 'block' ? 'Block' : 'Parry', for: 0, ap: 1, nrg: 0 }); emit('ap', { u: 0, was: u.ap, now: u.ap - 1, why: 'Reaction' }); u.ap--; }
      strike(w, u, 'Bite', 'mon.dire-wolf.bite', 8, 2, 'piercing');
      act(u); break;
    }
    case 'act': {
      const x = d.act!;
      if (x.k === 'move' || x.k === 'shift') { emit('action', { u: u.id, k: x.k, name: x.k === 'move' ? 'Move' : 'Shift', ap: 1 }); pay(u, 1); walk(u, x.path, x.k === 'move' ? 'walk' : 'shift'); if (gap(u.sq, s.units[8].sq) <= 6 && !s.groups[1].awake) { s.groups[1].awake = true; emit('wake', { g: 2, why: `${u.name} came within 6"`, units: [8] }); } }
      if (x.k === 'attack') { emit('action', { u: u.id, k: 'attack', name: 'Attack', ap: 1, tg: x.t }); pay(u, 1); strike(u, s.units[x.t[0]], NAMES[u.weapons[x.w].w], u.weapons[x.w].w, 6, u.ab![0], 'blunt', 'STR'); }
      if (x.k === 'power') {
        const w = POW[x.p], ts = preview(s, u.id, x).hits, id = s.nextId++, r = die(s, 20), m = Math.max(...u.ab!);
        emit('action', { u: u.id, k: 'power', name: w.name, ap: w.ap }); pay(u, w.ap, w.nrg + (x.emp ?? 0));
        emit('cast', { u: u.id, src: id, ent: x.p, name: w.name, tier: 1, ap: w.ap, nrg: w.nrg, tg: ts, point: -1, ...(x.emp ? { emp: x.emp } : {}) });
        emit('check', { u: u.id, why: w.name, kind: 'cast', ab: 'INT', d: [r], nat: r, mod: m, parts: [{ n: m, why: u.ab![2] >= u.ab![3] ? 'INT' : 'SPI' }], total: r + m, ok: r + m >= 12, src: id });
        emit('cast.result', { u: u.id, src: id, ent: x.p, ok: r + m >= 12, checked: true, crit: r === 20 });
        if (r + m >= 12) for (const q of ts) { const t = s.units[q]; if (w.who === 'ally') { const h = die(s, 10) + m, was = t.hp; t.hp = Math.min(t.hpMax, was + h); emit('heal', { u: q, by: u.id, src: id, n: t.hp - was, was, now: t.hp, max: t.hpMax }); } else { const y = die(s, w.die); emit('damage.roll', { u: u.id, src: id, name: w.name, dice: [{ d: w.die, r: y, type: 'fire', k: 'base', kept: true }], flat: [{ n: m, type: 'fire', why: 'INT' }], adv: [], dis: [], total: y + m, tg: [q] }); hurt(t, Math.max(0, y + m - t.av), 'fire', u.id, id); } }
      }
      if (x.k === 'interact') { pay(u, 1); const o = s.objs[x.o]; emit('interact', { u: u.id, obj: o.id, how: 'open', name: o.name, ap: 1 }); o.gone = true; emit('coins', { side: 0, n: 5, why: o.name }); s.parties[0]!.coins.push({ n: 5, why: o.name, banked: true }); }
      if (x.k === 'push' || x.k === 'item' || x.k === 'gear' || x.k === 'hide' || x.k === 'wait' || x.k === 'stand') { emit('action', { u: u.id, k: x.k, name: { push: 'Push', item: 'an item', gear: 'Interact', hide: 'Hide', wait: 'Wait', stand: 'Stand' }[x.k], ap: 1 }); pay(u, 1); if (x.k === 'stand') { u.cond = u.cond.filter((c) => c.c !== 'prone'); emit('cond.end', { u: u.id, c: 'prone' }); } }
      if (x.k !== 'end' && u.ap > 0 && u.hp > 0) { act(u); break; }
      u.acting = false; u.acted = true; s.active = -1; emit('act.end', { u: u.id, ap: u.ap });
      if (!live(s).some((q) => q.side !== 0)) { s.phase = 'over'; s.over = { winner: 0, grade: 'win', why: 'Every enemy has fallen', coins: [10, 0] }; emit('game.over', { ...s.over }); } else if (live(s).some((q) => q.side === 0 && !q.acted)) choose(); else monsters();
      break;
    }
    default: act(u.hp > 0 && u.side === 0 ? u : s.units[1]);
  }
  return { state: s, events: evs, next: s.ask };
}

/** Every question, ready to look at: '#demo/react' opens on that one. */
export const SCENES: Record<string, (s: State) => void> = {
  act: (s) => { s.active = 0; s.units[0].acting = true; put(s, 'act', 0, 'Ironscar', [], { domain: 'act', ctx: { end: false } }); },
  caster: (s) => { s.active = 2; Object.assign(s.units[2], { acting: true, acted: false, ap: 3, sq: sq(13, 18) }); put(s, 'act', 2, 'Starcinder', [], { domain: 'act', ctx: { end: false } }); },
  activate: (s) => put(s, 'activate', -1, 'Choose who activates', [{ id: '0', label: 'Ironscar', u: 0 }, { id: '1', label: 'Hearthbell', u: 1 }, { id: '2', label: 'Starcinder', u: 2, no: 'Starcinder has activated this round.' }]),
  react: (s) => { s.phase = 'monster'; s.active = 5; s.srcs = [{ id: 90, k: 'attack', by: 5, ent: 'mon.dire-wolf.bite', name: 'Bite', side: 2, harmful: true, damaging: true, area: false, melee: true, ranged: false, types: ['piercing'], tg: [0], aff: [0], reacted: [], protectedUnits: [], rx: [], pool: {}, dodged: {}, ward: [], opened: [], dealt: {} }]; put(s, 'react', 0, 'Dire Wolf 1 attacks Ironscar with Bite', [{ id: 'dodge', label: 'Dodge', u: 0, cost: { ap: 1 }, data: { for: 0, ent: 'react.dodge' } }, { id: 'block', label: 'Block', u: 0, cost: { ap: 1 }, data: { for: 0, ent: 'react.block' } }, { id: 'no', label: 'No Reaction' }], { ctx: { sid: 90, w: 'declare', by: 5, aff: [0] } }); },
  luck: (s) => put(s, 'luck', 0, 'Ironscar fails a STR Check, 9 against 12', [{ id: '0', label: 'Spend 1 Luck and roll again', cost: { luck: 1 } }, { id: 'no', label: 'Keep it' }], { ctx: { k: 'check', r: 5, u: 0 } }),
  order: (s) => put(s, 'order', 0, 'Several effects at once: which is first?', [{ id: 'a', label: 'Bleeding: lose 1 HP' }, { id: 'b', label: 'Second Wind: regain HP' }]),
  pick: (s) => put(s, 'pick', 0, 'Take 1 more damage to stay on your feet?', [{ id: 'yes', label: 'Take the damage' }, { id: 'no', label: 'Do not' }], { ent: 'cond.prone' }),
  units: (s) => put(s, 'units', 1, 'Choose up to 2 allies', [{ id: '0', label: 'Ironscar', u: 0 }, { id: '2', label: 'Starcinder', u: 2 }], { min: 1, max: 2 }),
  square: (s) => put(s, 'square', 2, 'Starcinder: teleport where?', [[13, 17], [14, 18], [15, 19], [15, 20], [14, 21], [12, 19]].map(([x, y]) => ({ id: String(sq(x, y)), label: `${String.fromCharCode(65 + x)}${y + 1}`, sq: sq(x, y) }))),
  first: (s) => put(s, 'initiative.order', -1, 'You win Initiative. Who acts first?', [{ id: '0', label: 'Road Wardens' }, { id: '1', label: 'Black Briar Raiders' }]),
  /** A full party, with two Heroes of the Learn to Play kind whose portraits the book does not print. */
  crowd: (s) => { [['Thornwarden', 'cls.ranger'], ['Quickthorn', 'cls.rogue'], ['Brother Aldous', 'cls.cleric']].forEach(([name, cls], i) => { const id = s.units.length; s.units.push(unit(id, { key: `hero:none.${i}`, name, side: 0, sq: sq(8 + i, 22), hp: 12 - i, ab: [1, 2, 0, 1], spd: 12, cls, anc: 'anc.human', bg: 'bg.soldier', ...(i ? { nrg: 5, nrgMax: 6 } : {}) })); s.parties[0]!.heroes.push(id); }); SCENES.act(s); },
  over: (s) => { s.phase = 'over'; s.over = { winner: 0, grade: 'win', why: 'The Road Wardens hold the Dispatch Satchel at the end of Round 5', coins: [13, 6] }; },
};
function put(s: State, point: P, u: Uid, title: string, options: Choice[], x: Partial<Ask> = {}): void { s.ask = { n: s.turnNo, side: 0, point, u, title, options, min: 1, max: 1, ctx: {}, ...x }; }

export const fakeApi: EngineApi = {
  newGame: () => { const state = demoState(); SCENES.act(state); return { state, events: [{ t: 'round.start', r: 2, ap: 3 }, { t: 'phase', k: 'party', first: 0 }, { t: 'act.start', u: 0, ap: 3 }], next: state.ask }; },
  step, viewFor: (s) => s, filterEvents: (e) => e, sampleState: (s) => s, actions, targets, moves, path, declare, check, preview, fallback, needs: (s, u, b) => actions(s, u).find((x) => x.id === b)?.need ?? [],
};
export function fakeSession(scene = 'act'): Session {
  const state = demoState();
  (SCENES[scene] ?? SCENES.act)(state);
  const evs: Ev[] = [{ t: 'round.start', r: 2, ap: 3 }, { t: 'initiative', mode: 'pvpve', rolls: [{ u: 0, r: 13, n: 1, total: 14 }, { u: 4, r: 10, n: 0, total: 10 }], winner: 0 }, { t: 'phase', k: 'party', first: 0 }, ...(state.active >= 0 && state.phase === 'party' ? [{ t: 'act.start' as const, u: state.active, ap: 3 }] : [])];
  const react = (): ReactOdds => ({ u: 0, ko: 0.06, avg: 5.2, lo: 1, hi: 11, ap: 3, enemies: 2, waits: true, options: [{ id: 'dodge', works: 0.45, ko: 0.03, avg: 2.9, ap: 1 }, { id: 'block', ko: 0, avg: 3.1, ap: 1, note: 'The Heater Shield takes 2 from the damage.' }] });
  const luck = (): LuckOdds => ({ better: 0.65, matters: true, stake: 'Failing means Prone.' });
  const brief = (s: State): Briefing => ({
    ent: 'scn.basic-1', name: "The Courier's Strongbox", rounds: 5, coins: [s.parties[0]!.coins.reduce((n, c) => n + c.n, 0), 0], clock: { name: 'Pressure Clock', now: 1, of: 4, text: 'At 4, Reinforcements arrive.' }, weather: { name: 'Clear Skies', text: 'No effect.' },
    goals: [{ name: 'Hold the Dispatch Satchel at the end of Round 5', now: 0, of: 1 }, { name: 'Open the Treasure Chest', now: s.objs[0].gone ? 1 : 0, of: 1, done: s.objs[0].gone, secondary: true }],
    ...(s.over ? { report: { grade: 'Victory', lines: [`${s.over.why}.`, 'Ironscar held the ruin alone for two rounds and took 14 damage there.', 'The rivals lost Gallowtusk in Round 3, after they spent their last AP on an attack and kept none to Dodge.'], coins: [{ n: 5, why: 'Treasure Chest' }, { n: 6, why: '2 Dire Wolves' }, { n: 2, why: 'Primary Objective' }], rival: 'They went for the satchel first, and never came for the chest.' } } : {}),
  });
  return localSession(fakeApi, { id: 'demo', title: 'A look at the table', first: { state, events: evs, next: state.ask }, others: (s, a) => fallback(s, a), brief, extra: { react, luck, area: (u, b, sel, o) => (b.includes('burning') && sel[0]?.dir !== undefined ? cone(state, state.units[u], sel[0].dir, o?.length ? 6 : 3) : []) }, leave: () => ({ withdraw: { text: 'Withdrawal ends the Expedition. Heroes who are not Knocked Out leave safely, and the party keeps the coins it has banked.', go: () => {} }, concede: { text: 'The rivals win. You keep only what is already banked, and injuries stand.', go: () => {} } }) });
}

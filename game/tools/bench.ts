// Benchmarks that the engine has to keep (docs/CONTRACTS.md, section 15). `--write G0` records the result.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cloneState } from '../src/engine/clone.ts';
import { legal, step } from '../src/engine/index.ts';
import { picker, randomAnswer } from '../src/ai/random.ts';
import { loadAll, newGame } from './load.ts';
import type { State, Unit } from '../src/engine/types.ts';

function fakeUnit(i: number): Unit {
  const hero = i < 8;
  return {
    id: i, key: hero ? `hero:${i}` : 'mon.goblin', name: `U${i}`, kind: hero ? 'hero' : 'monster', side: (hero ? (i < 4 ? 0 : 1) : 2) as 0 | 1 | 2,
    group: hero ? 0 : 1 + (i % 5), sz: 1, sq: i * 31, z: 0, at: 'in', lvl: 4, ab: hero ? [3, 1, 0, 1] : null, hp: 20, hpMax: 24, thp: 0,
    ap: 3, apMax: 3, apHeld: 0, nrgHeld: 0, nrg: 4, nrgMax: 6, luck: 1, luckMax: 2, spd: 10, av: 1, wounds: 0, injuries: [],
    cond: i % 3 ? [] : [{ c: 'bleeding', by: 2 }], lock: [],
    rules: Array.from({ length: hero ? 14 : 4 }, (_, k) => ({ r: `tal.x.${k}`, id: i * 100 + k, own: -1 })),
    weapons: hero ? [{ w: 'wpn.longsword', i: 0, hands: 1 }, { w: 'wpn.dagger', i: 1, hands: 1 }] : [],
    items: hero ? Array.from({ length: 7 }, (_, k) => ({ e: `itm.${k}`, q: 1 })) : [], nat: hero ? [] : ['mon.goblin.blade'],
    powers: ['a', 'b', 'c', 'd'], tags: [], acted: false, acting: false, acts: 3, chain: 0, spentAp: 0, used: { 'round:x': 3, 'adv:y': 1 }, carry: [],
    mon: hero ? null : { m: 'mon.goblin', lvl: 2, cv: 5, spent: {}, lastHit: 1 },
  };
}
const n = 36 * 36;
const s: State = {
  v: 1, rules: { id: 'core', wounds: true, injuries: true, luck: true, koDamageRemoves: false, koIsOut: false, freeGear: false, gearLimits: true, monsterAi: 'core' },
  opts: { seed: 1, mode: 'pvpve', profile: 'core', scenario: 'x', size: 4 },
  map: { id: 'm', w: 36, h: 36, type: new Uint8Array(n), tags: new Uint16Array(n), elev: new Int8Array(n), feat: new Int16Array(n), features: [], marks: {}, zones: {}, dark: false, climate: 'greenmark' },
  patches: [], terrKey: '', rng: { setup: 1, dice: 2, rd: 3, cos: 4 }, scriptAt: 0, nextId: 1, round: 3, phase: 'party', monstersFirst: false, init: 0, initPrev: 1, turn: 0, active: 2,
  units: Array.from({ length: 32 }, (_, i) => fakeUnit(i)),
  objs: Array.from({ length: 12 }, (_, i) => ({ id: i, kind: 'chest', key: `c${i}`, name: 'Chest', sq: i * 7, held: -1 })),
  zones: [], groups: Array.from({ length: 5 }, (_, i) => ({ n: i + 1, name: 'g', units: [8 + i, 13 + i], awake: true, acted: false, guard: 1 })),
  parties: [0, 1].map((side) => ({ side: side as 0 | 1, name: 'p', heroes: [0, 1, 2, 3], leader: 0, passed: false, coins: [], x: {} })),
  srcs: [], stack: [{ op: 'battle', step: 3, v: {} }, { op: 'phase.party', step: 2, v: { side: 0 } }, { op: 'activation', step: 1, v: { u: 2 } }], global: [], damage: { '1>9': 12 }, apl: 4, scen: { a: 1, b: [1, 2] },
  ask: null, over: null, turnNo: 40,
};
const time = (fn: () => unknown, reps: number): number => {
  for (let i = 0; i < reps / 4; i++) fn();
  const t = process.hrtime.bigint();
  for (let i = 0; i < reps; i++) fn();
  return Number(process.hrtime.bigint() - t) / reps / 1000;
};
const result = {
  cloneStateUs: +time(() => cloneState(s), 20000).toFixed(1),
  structuredCloneUs: +time(() => structuredClone({ ...s, map: null }), 2000).toFixed(1),
  jsonUs: +time(() => JSON.parse(JSON.stringify({ ...s, map: null })), 2000).toFixed(1),
  units: s.units.length,
};
console.log(JSON.stringify(result));
// Real battles: The Courier's Strongbox, four Heroes a side, with random answers.
const { db } = await loadAll(), spent: Record<string, [number, number]> = {};
const add = (k: string, us: number): void => { const x = (spent[k] ??= [0, 0]); x[0] += us; x[1]++; };
const us = (t: bigint): number => Number(process.hrtime.bigint() - t) / 1000;
for (let seed = 1; seed <= 24; seed++) {
  // The first games only warm up the compiler.
  if (seed === 5) for (const k in spent) delete spent[k];
  const pick = picker(seed);
  let r = newGame(db, { seed, scenario: 'scn.basic-1', size: 4 }, pick), k = 0;
  while (r.next && k++ < 3000) {
    const q = r.next;
    if (q.domain === 'act') { const t = process.hrtime.bigint(); legal.actions(r.state, q.u); add('legalActionsUs', us(t)); }
    const d = randomAnswer(r.state, q, pick), t = process.hrtime.bigint(), ph = r.state.phase, turn = r.state.turn;
    r = step(r.state, d);
    const e = us(t), n = r.next;
    add(q.domain === 'act' && ph === 'party' ? 'actionUs' : 'answerUs', e);
    const acts = r.events.filter((x) => x.t === 'act.start' && r.state.units[x.u!]?.kind === 'monster').length;
    // Everything between two questions in which Monsters acted, for each of their activations.
    if (acts) for (let i = 0; i < acts; i++) add('monsterUs', e / acts);
    // A simple action: a Move, a Shift, or an attack that asks nothing, and leaves the same combatant to act.
    if (q.domain === 'act' && 'act' in d && d.act && ['move', 'shift', 'attack'].includes(d.act.k) && n?.domain === 'act' && n.u === q.u && r.state.turn === turn) add('simpleUs', e);
  }
}
const battle = Object.fromEntries(Object.entries(spent).map(([k, [a, b]]) => [k, +(a / b).toFixed(1)]));
Object.assign(result, { battle });
console.log(JSON.stringify(battle));
const w = process.argv.indexOf('--write');
if (w > 0) {
  const dir = join(import.meta.dirname, '../docs/evidence');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `bench-${process.argv[w + 1]}.json`), JSON.stringify({ when: new Date().toISOString().slice(0, 10), node: process.version, ...result }, null, 2) + '\n');
}
if (result.cloneStateUs > 60) { console.error('FAIL: cloneState is over its 60 µs budget'); process.exit(1); }

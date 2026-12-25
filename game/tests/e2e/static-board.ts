// The static board of gate G3 (brief, sections 13 and 17): 8 Heroes on two sides and 24 Monsters in many states, seen on a phone and on a desktop,
// and the truth about every piece in a file of its own. Whoever judges the pictures must not open truth.json. This file checks that the board is the
// one it asked for, and says nothing about how well it reads.
// node tests/e2e/static-board.ts [--file=built page] [--out=folder] [--no-build]
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser } from 'playwright';
import { labelsOf, worstOf } from '../../src/board/pieces.ts';
import { loadDb } from '../../src/data/load.ts';
import { actor, enlist } from '../../src/engine/actors.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { D } from '../../src/engine/data.ts';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { engine } from '../../src/engine/index.ts';
import { maxHp, moved, touch } from '../../src/engine/query.ts';
import { group, stand } from '../../src/engine/setup.ts';
import type { CondName, State, Unit } from '../../src/engine/types.ts';
import { begin } from '../../src/game/battle.ts';
import { openEngine } from '../../src/game/engine.ts';
import { makePlan, type Plan } from '../../src/game/plan.ts';
import { seal } from '../../src/save/codec.ts';
import { invariants } from '../../tools/invariants.ts';
import { launch } from '../../tools/browsers.ts';

const args = process.argv.slice(2), opt = (k: string): string | undefined => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const root = join(import.meta.dirname, '../..'), file = resolve(opt('file') ?? join(root, 'dist/heraldry.html')), out = resolve(opt('out') ?? join(tmpdir(), 'heraldry-static-board'));
mkdirSync(out, { recursive: true });
let bad = 0, good = 0;
const check = (ok: unknown, what: string, more: unknown = ''): void => { if (ok) good++; else { bad++; console.log(`  FAIL ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`); } };

/* ------------------------------------------------------------- the board */

interface Put { at: [x: number, y: number]; hp?: number; cond?: CondName[]; acted?: true; carries?: string }
interface Pack { name: string; awake: boolean; kinds: string[]; who: Put[] }
/** Everybody stands inside the 11 columns that a phone shows by itself when the first Hero acts, so that nobody has to touch the camera, and clear of the overview in its corner.
 *  The player's party, then the rival's, in the order of the plan. The first of them acts. */
const HEROES: Put[] = [
  { at: [16, 22] }, { at: [13, 20], hp: 3, cond: ['poisoned'], acted: true }, { at: [14, 24], hp: 0, cond: ['knockedOut', 'prone'] }, { at: [21, 23], carries: 'Satchel' },
  { at: [17, 24] }, { at: [18, 20], hp: 7, cond: ['stunned', 'bleeding'] }, { at: [19, 26], hp: 0, cond: ['knockedOut', 'prone'] }, { at: [19, 22], acted: true, carries: 'Strongbox' },
];
/** They take the place of the Monsters that the scenario rolled, so that the board stays the same when a table or a die changes. */
const GROUPS: Pack[] = [
  { name: 'Dire Wolves', awake: true, kinds: ['mon.dire-wolf', 'mon.dire-wolf', 'mon.dire-wolf'], who: [{ at: [15, 23], hp: 6 }, { at: [17, 21], cond: ['frightened'] }, { at: [15, 21], hp: 9, cond: ['prone'] }] },
  { name: 'Dire Bear and Goblins', awake: true, kinds: ['mon.dire-bear', 'mon.goblin', 'mon.goblin', 'mon.goblin', 'mon.goblin'], who: [{ at: [18, 17], hp: 14, cond: ['burning'] }, { at: [14, 19] }, { at: [20, 20], cond: ['poisoned'] }, { at: [15, 18], hp: 2 }, { at: [21, 20] }] },
  { name: 'Bandits', awake: false, kinds: ['mon.bandit', 'mon.bandit', 'mon.bandit'], who: [{ at: [12, 26] }, { at: [14, 27] }, { at: [13, 25] }] },
  { name: 'Bandit Captain', awake: true, kinds: ['mon.bandit-captain'], who: [{ at: [18, 23], hp: 20, cond: ['immobilized'] }] },
  { name: 'Goblin Shaman and Briarlings', awake: false, kinds: ['mon.goblin-shaman', 'mon.briarling', 'mon.briarling', 'mon.briarling'], who: [{ at: [11, 17] }, { at: [12, 18] }, { at: [11, 19], hp: 5 }, { at: [12, 16] }] },
  { name: 'Great Forest Boar', awake: true, kinds: ['mon.great-forest-boar'], who: [{ at: [12, 22], hp: 31 }] },
  { name: 'Ogre', awake: true, kinds: ['mon.ogre'], who: [{ at: [20, 25], hp: 12, cond: ['blinded', 'slowed'] }] },
  { name: 'Orcs', awake: true, kinds: ['mon.orc', 'mon.orc'], who: [{ at: [16, 26], cond: ['weakened'] }, { at: [21, 22] }] },
  { name: 'Harpies and Giant Tarantulas', awake: false, kinds: ['mon.harpy', 'mon.harpy', 'mon.giant-tarantula', 'mon.giant-tarantula'], who: [{ at: [14, 17] }, { at: [16, 17] }, { at: [18, 27] }, { at: [20, 28] }] },
];
/** Open ground raised to 2 inches: columns 19 to 21, rows 22 to 24. */
const HILL = { x: [19, 21], y: [22, 24], z: 2 } as const;

function crowd(plan: Plan): State {
  let s = begin(plan).state;
  for (let i = 0; i < 400 && s.ask && !(s.ask.point === 'act' && s.ask.u === 0); i++) s = engine.step(s, engine.fallback(s, s.ask)).state;
  if (s.ask?.point !== 'act' || s.ask.u !== 0) throw new Error(`The first Hero never acted: ${s.ask?.title}`);
  s = cloneState(s);
  const w = s.map.w, hill: number[] = [];
  for (let y = HILL.y[0]; y <= HILL.y[1]; y++) for (let x = HILL.x[0]; x <= HILL.x[1]; x++) hill.push(y * w + x);
  s.patches.push({ id: s.nextId++, cells: hill, elev: HILL.z, name: 'Hill' });
  s.terrKey = terrKeyOf(s);
  s.round = 3;
  const put = (u: Unit, p: Put): void => {
    stand(s, u, p.at[1] * w + p.at[0]);
    if (p.hp !== undefined) u.hp = p.hp;
    // Knocked Out and Prone last until something ends them. The others end with the next activation.
    u.cond = (p.cond ?? []).map((c) => ({ c, by: -1, ...(c === 'poisoned' ? { d: 4 } : {}), ...(c === 'knockedOut' || c === 'prone' ? {} : { until: { t: 'actEnd', u: u.id, n: u.acts + 1 } as const }) }));
    if (p.acted) { u.acted = true; u.acts++; u.ap = 0; }
    if (p.carries) { const id = Math.max(-1, ...s.objs.map((o) => o.id)) + 1; s.objs.push({ id, kind: 'objective', key: `static-${id}`, name: p.carries, sq: -1, held: u.id, cv: 4, x: { carry: 1 } }); u.carry = [id]; }
  };
  const heroes = s.units.filter((u) => u.kind === 'hero');
  if (heroes.length !== HEROES.length || heroes.some((u, i) => u.id !== i)) throw new Error('The Heroes are no longer the first combatants of a battle.');
  s.units.length = heroes.length; s.groups = [];
  HEROES.forEach((p, i) => put(heroes[i], p));
  for (const p of GROUPS) {
    const g = group(s, p.name, p.who[0].at[1] * w + p.who[0].at[0], p.awake);
    p.kinds.forEach((id, k) => {
      const a = D.profile(id), n = s.units.filter((x) => x.key === id).length + 1;
      put(enlist(s, actor(s, a, { side: 2, group: g.n, name: n > 1 ? `${a.name} ${n}` : a.name })), p.who[k]);
    });
  }
  touch(s); moved(s);
  return s;
}

/* -------------------------------------------------------------- the page */

declare const __hs: { start(x: unknown): Promise<{ id: string }>; state(): any; now(): { ask: string | null; playing: boolean } | null; where(sq: number): { x: number; y: number; seen: boolean } | null };
interface Spot { x: number; y: number; seen: boolean }
async function shoot(b: Browser, name: string, width: number, height: number, plan: Plan, s: State): Promise<{ name: string; picture: string; width: number; height: number; density: number; pxPerSquare: number; spots: Map<number, Spot>; page: State }> {
  const phone = width < 900, density = phone ? 2 : 1, c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: density, ...(phone ? { hasTouch: true } : {}) }), p = await c.newPage();
  p.setDefaultTimeout(20_000);
  p.on('pageerror', (e) => check(false, `${name}: an error in the page`, e.message));
  p.on('console', (m) => { if (m.type() === 'error') check(false, `${name}: an error in the console`, m.text()); });
  await p.goto(pathToFileURL(file).href); await p.waitForSelector('h1');
  // The hook starts the battle. Its save then gets the crowded state, and the game opens it as it opens any save after a reload.
  const { id } = await p.evaluate((x) => __hs.start(x), plan as unknown);
  await p.waitForSelector('.map canvas'); await p.waitForFunction(() => !!__hs.now()); await p.waitForTimeout(600);
  const rec = seal({ id, kind: 'battle', name: 'Static board', note: 'Round 3', at: Date.now() }, { v: 1, plan, state: s, moves: [], deeds: [] }, 1_000_000);
  await p.evaluate(([key, r]) => new Promise<void>((ok, no) => {
    const o = indexedDB.open('heraldry-skirmish', 1); o.onerror = () => no(o.error);
    o.onsuccess = () => { const t = o.result.transaction('kv', 'readwrite'), k = t.objectStore('kv'); k.put(r, `s/${key}/0`); k.put(r, `s/${key}/1`); k.put((r as { meta: unknown }).meta, `m/${key}`); t.oncomplete = () => { o.result.close(); ok(); }; t.onerror = () => no(t.error); };
  }), [id, rec as unknown] as const);
  await p.reload(); await p.waitForSelector('.map canvas'); await p.waitForFunction(() => { const n = __hs.now(); return n?.ask === 'act' && !n.playing; });
  await p.waitForTimeout(2500); // The camera comes to rest, and the pictures arrive.
  const page = (await p.evaluate(() => __hs.state())) as State, w = s.map.w, spots = new Map<number, Spot>();
  for (const u of s.units) {
    const n = Math.max(1, u.sz), [a, z] = await p.evaluate((q) => q.map((x) => __hs.where(x)!), [u.sq, u.sq + (n - 1) * (w + 1)]);
    spots.set(u.id, { x: Math.round((a.x + z.x) / 2), y: Math.round((a.y + z.y) / 2), seen: a.seen && z.seen });
  }
  const px = await p.evaluate((q) => __hs.where(q + 1)!.x - __hs.where(q)!.x, s.units[0].sq), picture = join(out, `${name}.png`);
  await p.screenshot({ path: picture }); await c.close();
  return { name, picture, width, height, density, pxPerSquare: Math.round(px * 100) / 100, spots, page };
}

/* ------------------------------------------------------------------- run */

if (!args.includes('--no-build') && !opt('file')) { const r = spawnSync(process.execPath, ['tools/build.ts'], { cwd: root, encoding: 'utf8' }); if (r.status) { console.log(r.stdout, r.stderr); process.exit(1); } }
const db = await loadDb(), problems = openEngine(db);
check(!problems.length, 'the rules load', problems.slice(0, 3));
const plan = makePlan(db, { scenario: 'scn.greenmark-1', mode: 'pvpve', size: 4, level: 1, seed: 7, weather: 'none' }), s = crowd(plan);
const wrong = invariants(s); check(!wrong.length, 'the state is sound', wrong);
const b = await launch('chromium'), shots: Awaited<ReturnType<typeof shoot>>[] = [];
try { shots.push(await shoot(b, 'phone', 390, 844, plan, s)); shots.push(await shoot(b, 'desktop', 1440, 900, plan, s)); } finally { await b.close(); }
const labels = labelsOf(s.units), SIDES = ['yours', 'rival', 'monster'], SIZES = ['Small', 'Medium', 'Large', 'Huge'];
const truth = s.units.map((u) => {
  const g = s.groups.find((x) => x.n === u.group), max = maxHp(s, u), worst = worstOf(u.cond), ko = u.cond.some((c) => c.c === 'knockedOut');
  return {
    id: u.id, name: u.name, label: labels.get(u.id), side: SIDES[u.side], size: SIZES[u.sz], column: u.sq % s.map.w, row: Math.floor(u.sq / s.map.w),
    state: { acting: u.acting, activated: u.acted && !u.acting, ...(g ? { resting: !g.awake, awake: g.awake } : {}), knockedOut: ko, prone: u.cond.some((c) => c.c === 'prone'), wounded: !ko && u.hp < max, hp: u.hp, hpMax: max, conditions: u.cond.map((c) => c.c), worst, elevation: u.z, carrying: u.carry.map((i) => s.objs.find((o) => o.id === i)?.name) },
    seenAt: Object.fromEntries(shots.map((x) => [x.name, x.spots.get(u.id)])),
  };
});
const count = (f: (t: (typeof truth)[number]) => unknown): number => truth.filter(f).length;
check(count((t) => t.side === 'yours') === 4 && count((t) => t.side === 'rival') === 4 && count((t) => t.side === 'monster') === 24, 'four Heroes on each side, and 24 Monsters', truth.length);
for (const [what, f] of Object.entries({ Resting: (t) => t.state.resting, Awake: (t) => t.state.awake, wounded: (t) => t.state.wounded, 'Knocked Out': (t) => t.state.knockedOut, elevated: (t) => t.state.elevation > 0, Large: (t) => t.size === 'Large', carrying: (t) => t.state.carrying.length, 'with a Condition': (t) => t.state.conditions.some((c) => c !== 'knockedOut' && c !== 'prone') } as Record<string, (t: (typeof truth)[number]) => unknown>)) check(count(f) >= 2, `at least two pieces are ${what}`, count(f));
const brief = (x: State): string => JSON.stringify(x.units.map((u) => [u.id, u.name, u.side, u.at, u.sq, u.z, u.hp, u.acted, u.acting, u.carry, u.cond.map((c) => c.c), x.groups.find((g) => g.n === u.group)?.awake]));
for (const x of shots) {
  check(brief(x.page) === brief(s), `${x.name}: the page holds this very board`);
  const lost = truth.filter((t) => !x.spots.get(t.id)!.seen).map((t) => `${t.name} (${t.column}, ${t.row})`); check(!lost.length, `${x.name}: every piece is in view`, lost);
  console.log(`  ${x.picture}: ${x.width} x ${x.height} at density ${x.density}, ${x.pxPerSquare} pixels a square`);
}
writeFileSync(join(out, 'truth.json'), `${JSON.stringify({ pictures: shots.map(({ spots: _, page: __, ...x }) => x), hill: HILL, pieces: truth }, null, 1)}\n`);
console.log(`  ${join(out, 'truth.json')}: ${truth.length} pieces`);
console.log(bad ? `${bad} of ${good + bad} checks failed.` : `All ${good} checks passed.`);
process.exit(bad ? 1 : 0);

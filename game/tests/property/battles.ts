// Random battles with the printed Monster AI: node tests/property/battles.ts <from> <to> [lines of log for a failure]
// Printed Heroes, random Heroes, Hirelings, and Monsters of every climate on random ground, played by random answers. After every step the
// invariants must hold, and now and then the threat view is compared with what the Monster then does.
import { D } from '../../src/engine/data.ts';
import { invariants, ready, Table, table, type TableOpts, type Who } from '../kit.ts';
import { picker, randomAnswer } from '../../src/ai/random.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { advance, begin } from '../../src/engine/index.ts';
import { threat } from '../../src/monsters/index.ts';
import { record } from '../../src/setup/heroes.ts';
import type { Decision, Ev, State } from '../../src/engine/types.ts';

const db = await ready('monsters-basic');
const heroes = db.heroes.all.filter((h) => h.profile !== 'learn').map((h) => h.id);
const climates = new Map<string, string[]>();
for (const m of db.monsters.all) climates.set(m.climate, [...(climates.get(m.climate) ?? []), m.id]);
climates.set('basic', ['mon.basic.goblin', 'mon.basic.skeleton-warrior', 'mon.basic.bandit', 'mon.basic.ogre', 'mon.learn.dire-wolf', 'mon.satyr-reveler', 'mon.gorebeak-bear', 'mon.gargoyle', 'mon.ice-wyrm']);
const kinds = [...climates.keys()];
const from = Number(process.argv[2] ?? 1), to = Number(process.argv[3] ?? 50), show = Number(process.argv[4] ?? 0);
const errs = new Map<string, [number, number]>();
let steps = 0, acts = 0, over = 0, ais = 0, views = 0, sure = 0, rounds = 0;
const t0 = performance.now();

for (let seed = from; seed <= to; seed++) {
  const pick = picker(seed * 7919), any = <T>(l: readonly T[]): T => l[pick(l.length)];
  const w = 24 + pick(13), h = 20 + pick(13);
  const rows = Array.from({ length: h }, () => Array.from({ length: w }, () => '.nd1o~sw2#cx'[pick(40)] ?? '.'));
  const who: Record<string, Who> = {}, taken = new Set<string>();
  /** Room for a footprint of `n`, kept free of terrain that nobody stands on. */
  const place = (n: number): [number, number] => {
    for (;;) {
      const x = pick(w - n), y = pick(h - n), cells: [number, number][] = [];
      for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) cells.push([x + dx, y + dy]);
      if (cells.some(([a, b]) => taken.has(`${a},${b}`))) continue;
      for (const [a, b] of cells) { taken.add(`${a},${b}`); rows[b][a] = '.'; }
      return [x, y];
    }
  };
  let L = 0;
  const add = (o: Who, n: number): void => { const k = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[L++], [x, y] = place(n); rows[y][x] = k; who[k] = o; };
  const pve = pick(3) === 0, side = 1 + pick(4);
  for (let i = 0; i < side * (pve ? 1 : 2); i++) {
    const s = (pve ? 0 : i % 2) as 0 | 1;
    if (pick(8) === 0) { add({ hire: any(db.hirelings.all).id, side: s }, 1); continue; }
    if (pick(3)) { add({ hero: any(heroes), side: s }, 1); continue; }
    // A random Hero: any ancestry, background, and class, with the gear of a printed one and talents of the class.
    const cls = any(db.classes.all), lvl = 1 + pick(7), like = db.heroes.get(any(heroes))!, own = db.talents.all.filter((t) => t.id.startsWith(`tal.${cls.id.slice(4)}.`));
    const rec = record(db, { id: `r${i}`, name: `R${i}`, anc: any(db.ancestries.all).id, bg: any(db.backgrounds.all).id, cls: cls.id, lvl, talents: own.length ? [...new Set(Array.from({ length: lvl }, () => any(own).id))] : [], powers: Array.from({ length: cls.powers ? 3 : 0 }, () => any(db.powers.all.filter((p) => p.trad === cls.powers!.trad)).id), items: like.items.map((x) => ({ e: x.e, q: x.q })) });
    add({ plain: rec.ab, rec, side: s }, 1);
  }
  const packs = 1 + pick(4), climate = any(kinds);
  for (let g = 1; g <= packs; g++) {
    const n = climate === 'boss' ? 1 : 1 + pick(3), same = any(climates.get(climate)!);
    for (let k = 0; k < n && L < 26; k++) { const m = pick(2) ? same : any(climates.get(climate)!); add({ m, group: g, asleep: pick(3) === 0 }, Math.max(1, D.profile(m).sz)); }
  }
  let s = null as unknown as State, last: Decision | null = null, at = '';
  const log: unknown[] = [];
  try {
    const o = { rows: rows.map((r) => r.join('')), who, seed, mode: pve ? 'pve' : 'pvpve', apl: 1 + pick(5), size: side, dark: pick(5) === 0 } as TableOpts;
    s = cloneState(table(o).s); s.ask = null; s.stack = []; s.round = 0;
    const take = (ev: Ev[]): void => { for (const e of ev) if (e.t === 'ai') ais++; if (show) log.push(...ev); };
    { const r = begin(s); s = r.state; take(r.events); }
    for (let i = 0; i < 2500 && s.ask && !s.over && s.round < 9; i++) {
      if (pick(25) === 0) { at = 'threat'; look(s, pick); at = ''; }
      last = randomAnswer(s, s.ask, pick);
      if (s.ask.domain === 'act') acts++;
      if (show) log.push({ D: last.act ?? last.pick });
      take(advance(s, last)); steps++;
      const bad = invariants(s);
      if (bad.length) throw new Error(`INVARIANT ${bad[0]}`);
    }
    rounds += s.round;
    if (s.over) over++;
  } catch (x) {
    const e = x as Error;
    // There is no scenario here to end a battle in which nobody is left to ask.
    if (/^No progress/.test(e.message) && !s.units.some((u) => u.side < 2 && u.at === 'in' && u.hp > 0)) { over++; continue; }
    if (show) { console.log(JSON.stringify(s?.stack.map((f) => [f.op, f.step]))); for (const y of log.slice(-show)) console.log(JSON.stringify(y).slice(0, 400)); console.log(e.stack); }
    const k = `${at} ${String(e.message).replace(/\d+/g, 'N').slice(0, 200)} @ ${String(e.stack).split('\n').filter((l) => l.includes('/src/')).slice(0, 4).map((l) => l.replace(/.*\/src\//, '').replace(')', '')).join(' < ')} :: ${JSON.stringify(last?.act?.k ?? last?.pick)}`;
    const was = errs.get(k);
    if (was) was[0]++; else errs.set(k, [1, seed]);
  }
}
/** The threat view changes nothing, and a Monster whose intent is certain then does just that. */
function look(s: State, pick: (n: number) => number): void {
  const before = JSON.stringify(cloneState(s)), v = threat(s);
  views++;
  if (JSON.stringify(cloneState(s)) !== before) throw new Error('the threat view changed the state');
  const l = v.list.filter((i) => i.sure && !s.units[i.u].acting && !s.units[i.u].x?.cut);
  if (!l.length) return;
  const i = l[pick(l.length)], c = cloneState(s);
  c.ask = null; c.stack = []; c.srcs = []; c.active = -1;
  for (const u of c.units) u.acting = false;
  const t = new Table(c, {});
  t.s.stack = [{ op: 'test:idle', step: 0, v: {} }]; t.s.ask = null;
  t.s.ask = { ...(s.ask as NonNullable<State['ask']>), title: 'idle' };
  t.start(i.u);
  const a = t.last.find((e) => e.t === 'attack' && e.u === i.u && !e.reflex), first = t.last.find((e) => e.t === 'ai') as unknown as { by: string; tgt: number } | undefined;
  if (!first || t.last.some((e) => (e.t === 'cond' && e.u === i.u) || (e.t === 'attack' && e.reflex))) return;
  sure++;
  if (first.by !== i.by) throw new Error(`threat: said ${i.by}, was ${first.by}`);
  if (i.atk.length && a && i.by !== 'step' && !i.all.includes((a.tg as number[])[0])) throw new Error(`threat: another target was attacked${show ? ` ${JSON.stringify(i)} ${t.last.filter((e) => e.t !== 'step').map((e) => JSON.stringify(e).slice(0, 300)).join('\n')}` : ''}`);
}
console.log(`${to - from + 1} battles, ${steps} steps, ${acts} actions, ${ais} Monster decisions, ${rounds} rounds, ${over} finished, ${views} threat views (${sure} compared), ${((performance.now() - t0) / 1000).toFixed(1)} s`);
for (const [k, [n, seed]] of [...errs].sort((a, b) => b[1][0] - a[1][0]).slice(0, 25)) console.log(n, 'seed', seed, k);
if (errs.size) process.exitCode = 1;

// The hidden way in for automated play: window.__hs. Everything goes in and comes out as text. Not part of the game.
//   __hs.start('{"scenario":"scn.basic-1","size":3,"seed":7}')   starts a battle from a plan, or from as much of one as is given
//   __hs.state()   what the player may know, as an object      __hs.asks()   the open question, or null
//   __hs.options() every legal answer as JSON, with a line about each: send one back to __hs.decide()
//   __hs.decide(json)   null when it was taken, otherwise why not      __hs.text()   the log and the page as text
//   __hs.now()     what the screen shows of it                 __hs.where(sq)  the middle of a square on the page
//   __hs.auto(n)   answers up to n questions with anything legal       __hs.check()   plays the battle again from its seed
import { randomAnswer } from '../ai/random.ts';
import type { ActionDecl, Ask, Decision, State } from '../engine/types.ts';
import { replayNo } from '../game/battle.ts';
import { adventures } from '../game/plan.ts';
import { chance } from '../game/rival.ts';
import { suggested } from '../scenarios/index.ts';
import { session } from './app.tsx';
import { table } from './battle.tsx';
import { lessonFor } from './coach.tsx';
import { db } from './book.ts';
import { battle, ready, startGame } from './games.ts';
import { squareName } from './log.ts';
import type { Query } from './session.ts';

export interface Answer { say: string; answer: Decision }
/** Legal answers to a question, each with a line that says what it does. A Move is listed by its farthest squares only: any other square may be asked for with `moveTo`. */
export function answers(q: Query, s: State, a: Ask, most = 60): Answer[] {
  const out: Answer[] = [], nm = (u: number): string => `${s.units[u].name} (${s.units[u].hp} HP, ${squareName(s.map.w, s.units[u].sq)})`, put = (say: string, act: ActionDecl): void => { const d = { n: a.n, act }; if (out.length < 400 && q.check(d) === null) out.push({ say, answer: d }); };
  if (a.domain === 'act') {
    for (const b of q.actions(a.u)) {
      if (b.no) continue;
      const price = `${b.label} [${b.cost.ap} AP${b.cost.nrg ? `, ${b.cost.nrg} NRG` : ''}]`, n = b.need[0];
      if (!n) { put(price, q.declare(a.u, b.id, [], [])); continue; }
      const t = q.targets(a.u, b.id, [], []);
      if (n.k === 'path') { const m = q.moves(a.u, b.id === 'shift' ? 'shift' : 'walk'), foes = s.units.filter((x) => x.at === 'in' && x.side !== s.units[a.u].side), w = s.map.w, far = (x: number, y: number): number => Math.max(Math.abs((x % w) - (y % w)), Math.abs(Math.floor(x / w) - Math.floor(y / w))); const l = [...t.squares].sort((x, y) => m.cost[y] - m.cost[x]), near = foes.map((f) => [...t.squares].sort((x, y) => far(x, f.sq) - far(y, f.sq) || m.cost[x] - m.cost[y])[0]), goals = s.objs.filter((o) => !o.gone && o.held < 0 && o.sq >= 0).map((o) => [...t.squares].sort((x, y) => far(x, o.sq) - far(y, o.sq) || m.cost[x] - m.cost[y])[0]); for (const x of new Set([...goals, ...near, ...l.slice(0, 8)].filter((y) => y !== undefined))) put(`${price} to ${squareName(w, x)}`, q.declare(a.u, b.id, [{ sq: [x] }], [])); continue; }
      if (n.k === 'unit') { for (const x of t.units.filter((y) => !y.no)) put(`${price} at ${nm(x.u)}${x.cover ? ', in Cover' : ''}`, q.declare(a.u, b.id, [{ u: [x.u] }], [])); continue; }
      if (n.k === 'object') { for (const x of t.objects) put(`${price}: ${s.objs.find((o) => o.id === x)?.name}`, q.declare(a.u, b.id, [{ o: [x] }], [])); continue; }
      if (n.k === 'item') { for (const x of t.picks.filter((y) => !y.no)) put(`${price}: ${x.label}`, q.declare(a.u, b.id, [{ o: [Number(x.id)] }], [])); continue; }
      if (n.k === 'pick') { for (const x of t.picks.filter((y) => !y.no)) put(`${price}: ${x.label}`, q.declare(a.u, b.id, [], [x.id])); continue; }
      for (const x of t.squares.slice(0, 12)) put(`${price} at ${squareName(s.map.w, x)}`, q.declare(a.u, b.id, [n.k === 'area' ? { at: x } : n.k === 'dir' ? { dir: x } : { sq: [x] }], []));
    }
    return out;
  }
  for (const o of a.options.filter((x) => !x.no).slice(0, most)) out.push({ say: `${o.label}${o.u !== undefined && o.u >= 0 ? `, ${nm(o.u)}` : ''}${o.cost ? ` [${JSON.stringify(o.cost)}]` : ''}`, answer: { n: a.n, pick: [o.id] } });
  if (!out.length) out.push({ say: 'Whatever is legal', answer: q.fallback(a) });
  return out;
}
const decide = (d: Decision): string | null => { const t = table.peek(); return t ? t.decide(d) : session.peek()?.submit(d) ?? 'No battle is open.'; };
const breath = (): Promise<void> => new Promise((ok) => setTimeout(ok));
export function installHook(): void {
  (window as unknown as { __hs: unknown }).__hs = {
    state: () => session.peek()?.view.peek() ?? null,
    asks: () => session.peek()?.ask.peek() ?? null,
    /** What stands on the screen: the question that has been put, whether events are playing, and the phase that the page shows. */
    now: () => { const t = table.peek(), s = t?.stage.shown.peek(); return t ? { ask: t.play.ask.peek()?.point ?? null, n: t.play.ask.peek()?.n ?? -1, playing: t.stage.playing.peek(), phase: s!.phase, round: s!.round, over: !!t.s.view.peek().over && !t.stage.playing.peek(), lesson: lessonFor(t)?.id ?? null } : null; },
    /** Where a square lies on the page. */
    where: (sq: number) => table.peek()?.board?.where?.(sq) ?? null,
    decide: (json: string) => decide(JSON.parse(json) as Decision),
    text: () => `${table.peek()?.text() ?? ''}\n${document.getElementById('app')!.innerText}`,
    /** What can be started. */
    adventures: async () => { await ready(); return adventures(db.peek()!).map((a) => ({ id: a.id, name: a.name, modes: a.modes, sizes: a.sizes })); },
    start: async (json: string | object = '{}') => { const b = await startGame(typeof json === 'string' ? JSON.parse(json) : json); return { id: b.id, plan: b.plan }; },
    plan: () => battle()?.plan ?? null,
    options: () => { const s = session.peek(), a = s?.ask.peek(); return s && a ? JSON.stringify({ question: a.title, u: a.u >= 0 ? s.view.peek().units[a.u].name : undefined, min: a.min, max: a.max, suggested: suggested(a) ?? undefined, answers: answers(s.q, s.view.peek(), a) }) : null; },
    moveTo: (x: number, y: number) => { const s = session.peek(), a = s?.ask.peek(); if (!s || a?.domain !== 'act') return 'Nobody is choosing an action.'; return decide({ n: a.n, act: s.q.declare(a.u, 'move', [{ sq: [y * s.view.peek().map.w + x] }], []) }); },
    /** Resolves when it is the player's turn again, or the battle is over. */
    wait: async (ms = 60_000) => { const end = performance.now() + ms; for (;;) { const s = session.peek(), t = table.peek(); if (!s || s.view.peek().over || (s.ask.peek() && (!t || t.play.ask.peek()?.n === s.ask.peek()!.n))) return s?.view.peek().over ?? null; if (performance.now() > end) return 'Still waiting.'; t?.stage.skip(); await breath(); } },
    auto: async (n = 1, calm = 2) => {
      let k = 0;
      for (let i = 0; k < n && i < n * 400; i++) {
        const s = session.peek(), v = s?.view.peek(), a = s?.ask.peek();
        if (!s || !v || v.over) break;
        if (!a) { table.peek()?.stage.skip(); await breath(); continue; }
        const own = suggested(a), no = decide(own ? { n: a.n, pick: own } : randomAnswer(v, a, chance(battle()?.plan.seed ?? 1, a.n + 77), calm));
        if (no) decide(s.q.fallback(a));
        k++;
        await breath();
      }
      return k;
    },
    check: () => { const b = battle(); return b ? replayNo(b.saved()) ?? 'The same.' : 'No battle is open.'; },
  };
}

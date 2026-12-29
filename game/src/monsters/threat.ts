// The threat view: what every Awake Monster would do if they acted now, before any die is rolled. It asks plan.ts and strike.ts, which the real
// activation uses as well, on a copy whose Monsters stand at the start of an activation. Where a die or Random Determination decides, every outcome
// that it allows counts with its share.
import { actCtx } from '../engine/cast.ts';
import { C } from '../engine/content.ts';
import type { Ctx } from '../engine/flow.ts';
import type { Mode } from '../engine/move.ts';
import { attackOdds, type Odds } from '../engine/odds.ts';
import { harmOf, mockPower } from '../engine/preview.ts';
import { hasCond, moved as shifted, shareIx, touch } from '../engine/query.ts';
import { level } from '../engine/geom.ts';
import { adj, G2 } from '../engine/space.ts';
import { lookCtx, resolveWho } from '../engine/target.ts';
import { num, test } from '../engine/expr.ts';
import { G } from '../engine/core.ts';
import { condBlocked, helpless, profile, steered } from '../engine/unit.ts';
import type { CondInst, PathStep, Sq, State, Uid, Unit } from '../engine/types.ts';
import { charged, decide, legs, lookAt, named, rechargeOf, stepsOf, strikeArgs, swing, uses, approachGoes, type Look } from './plan.ts';
import { engagedAt, type Go } from './route.ts';
import { from, visible } from './sight.ts';
import { exposed, forecast, type Blow, type Forecast, type StrikeArgs } from './strike.ts';
import { foes, primaryOf } from './target.ts';

export interface Intent {
  u: Uid;
  /** The likeliest instruction, the AI Step or ability by id, and its name. */
  by: 'step' | 'use' | 'engaged' | 'visible' | 'search' | 'guard' | 'idle'; step?: string; name?: string;
  /** Primary Target (-1: none), and everyone who could be. */
  primary: Uid; primaries: Uid[];
  /** The Primary Target given up for a Blocked Route (7705). `primary` is then the new one. */
  blocked?: Uid;
  /** The target of the likeliest outcome (-1: nobody), and everyone who could be harmed. */
  t: Uid; all: Uid[];
  /** Whom else the rest of a Multi-Attack would go to if an earlier target falls, as long as that is not a matter of one chance in a thousand. */
  next: Uid[];
  /** False when a die or Random Determination decides between outcomes that differ. */
  sure: boolean;
  /** The way of the likeliest outcome. `cost` and `left` are in inches. */
  mode: Mode; path: PathStep[]; end: Sq; cost: number; left: number;
  atk: string[]; multi?: string;
  /** Expected damage to each combatant, and in all. */
  dmg: Record<Uid, number>; avg: number;
}
export interface ThreatView { list: Intent[]; /** For each combatant who could be attacked: by how many, and the expected damage. */ on: Record<Uid, { n: number; maybe: number; avg: number }> }

/** One way in which the activation could go, and how likely it is. */
interface Way { w: number; by: Intent['by']; step?: string; name?: string; t: Uid; prim: Uid; go: Go | null; atk: string[]; multi?: string; blocked?: Uid }

/** A copy for looking, in which one combatant may stand elsewhere. The original is not touched, and Monsters are ready for a new activation. */
export function peek(s: State, moved?: { u: Uid; sq: Sq; z?: number }): State {
  const g = G2(s), t: State = { ...s, units: s.units.map((x): Unit => {
    if (moved && x.id === moved.u) return { ...x, sq: moved.sq, z: moved.z ?? level(g, moved.sq, x.sz) };
    if (!x.mon) return x;
    const used: Unit['used'] = {};
    for (const k in x.used) if (!k.startsWith('act:')) used[k] = x.used[k];
    const own = { ...x.x };
    delete own.moved; delete own.cut;
    return { ...x, used, x: own, cond: x.cond.filter((c) => c.c !== 'prone'), mon: { ...x.mon, spent: { ...x.mon.spent }, shakenNow: !!x.mon.shaken, shakenRoll: !!x.mon.shakenRoll || !!x.mon.shaken } };
  }) };
  shareIx(s, t);
  return t;
}

/**
 * What every Awake Monster would do now. `moved` puts one combatant somewhere else first, for a move that is only being considered.
 * A Monster that sees nobody harms nobody, so its way back to the Guard Point is worked out only when `full` asks for it.
 */
export function threat(s: State, moved?: { u: Uid; sq: Sq; z?: number }, full = false): ThreatView {
  const t = peek(s, moved), list: Intent[] = [], on: ThreatView['on'] = {};
  for (const u of t.units) if (u.kind === 'monster' && u.at === 'in' && u.hp > 0 && u.mon && t.groups[u.group - 1]?.awake !== false && !helpless(t, u) && !steered(t, u, 'attacks', true)) list.push(intent(t, u, full));
  for (const i of list) for (const k of i.all) {
    const x = (on[k] ??= { n: 0, maybe: 0, avg: 0 });
    if (i.sure) x.n++; else x.maybe++;
    x.avg += i.dmg[k] ?? 0;
  }
  return { list, on };
}

/** After how many damaging attacks a Knocked Out Hero is dead: at the third Wound, or at once in Basic Mode. */
const deadAt = (s: State, x: Unit): number => (x.hp > 0 ? 99 : s.rules.koDamageRemoves ? 1 : s.rules.wounds ? 3 - x.wounds : 99);
const blunt = (s: State, u: Unit, b: Blow): boolean => { const p = profile(s, u, b.w, b.nat, b.how); return (p.dice[0]?.type ?? p.flat[0]?.type) === 'blunt'; };
/** Counts of something that may happen several times: the chance of 0, of 1, and so on. */
const tally = (m: Map<Uid, number[]>, x: Uid, p: number): void => { const a = m.get(x) ?? [1], b = [...a.map((q) => q * (1 - p)), 0]; a.forEach((q, i) => { b[i + 1] += q * p; }); m.set(x, b); };
const atLeast = (a: number[] | undefined, n: number): number => (a ? a.reduce((r, q, i) => (i >= n ? r + q : r), 0) : n > 0 ? 0 : 1);

function intent(s: State, u: Unit, full: boolean): Intent {
  const ways: Way[] = [], dmg: Record<Uid, number> = {}, all: Uid[] = [], next: Uid[] = [], home = u.sq, up = u.z, was = u.mon!.primary, seen = visible(s, u), p = primaryOf(s, u, seen), gx = new G(s);
  gx.listens = () => false;
  let dice = p.tied.length > 1;
  u.acting = true;
  const hurt = (t: Uid, n: number): void => { if (!all.includes(t)) all.push(t); dmg[t] = (dmg[t] ?? 0) + n; };
  /** The Monster as it will stand after moving, with the way it came for abilities such as Charge. */
  const walk = (go: Go): void => { u.sq = go.end; u.z = go.z; u.x!.trail = [-1, home, ...go.path.map((x) => x[0])]; };
  /** Counts the attacks from a place, and says what they are called. */
  const strikes = (a: StrikeArgs, go: Go | null, w: number, had?: Forecast): { atk: string[]; multi?: string; t: Uid; tied: Uid[] } => {
    const sq = go?.end ?? u.sq, z = go?.z ?? u.z, k = had ?? forecast(s, u, a, sq, z), atk: string[] = [];
    let t = -1; const tied: Uid[] = [], was = u.x!.trail;
    if (go) u.x!.trail = [-1, home, ...go.path.map((x) => x[0])];
    const known = new Map<string, Odds>(), worth = (b: Blow, x: Uid, fallen = false): Odds => {
      const q = `${b.nat ?? b.w}|${b.how}|${x}|${fallen}`, y = s.units[x], c = y.cond;
      let n = known.get(q);
      if (n) return n;
      if (fallen) { y.cond = [...c, { c: 'prone' } as CondInst]; shifted(s); }
      n = attackOdds(s, u, { w: b.w, ...(b.nat ? { nat: b.nat } : {}), how: b.how, t: [x], ...(a.adv ? { adv: a.adv } : {}), ...(a.dis ? { dis: a.dis } : {}) } as Parameters<typeof attackOdds>[2], y);
      if (fallen) { y.cond = c; shifted(s); }
      known.set(q, n);
      return n;
    };
    // What the earlier attacks of a sequence do to the later ones: a Knocked Out Hero may be dead by then, and a blunt Critical Hit may have knocked somebody Prone.
    const last = k.blows.at(-1)?.i ?? -1, wounds = new Map<Uid, number[]>(), crits = new Map<Uid, number[]>(), most = new Map<Uid, number>();
    from(u, sq, z, () => exposed(s, u, () => {
      for (let i = 0; i <= last; i++) {
        const now = k.blows.filter((b) => b.i === i), then: (() => void)[] = [];
        for (const b of now) {
          if (b.tied.length > 1 || b.of > 1) dice = true;
          if (!atk.includes(b.name)) atk.push(b.name);
          if (t < 0) t = b.tied[0];
          for (const x of b.tied) {
            const y = s.units[x], p = 1 / b.tied.length / b.of, live = 1 - atLeast(wounds.get(x), deadAt(s, y)), o = worth(b, x), prone = atLeast(crits.get(x), y.ap + 1);
            if (!tied.includes(x)) tied.push(x);
            hurt(x, w * p * live * (prone > 0 ? (1 - prone) * o.avg + prone * worth(b, x, true).avg : o.avg));
            if (i === last) continue;
            then.push(() => {
              if (y.hp <= 0) tally(wounds, x, p * (1 - o.none));
              else { let m = o.dist.length - 1, rare = 0; while (m > 0 && (rare += o.dist[m]) < 1e-3) m--; most.set(x, (most.get(x) ?? 0) + m); }
              if (y.hp > 0 && y.kind !== 'monster' && !hasCond(y, 'prone') && o.crit > 0 && blunt(s, u, b) && !condBlocked(s, y, 'prone', u.id)) tally(crits, x, p * o.crit);
            });
          }
        }
        for (const f of then) f();
      }
    }));
    // Whoever the rest of the sequence would go to, if somebody falls before its end.
    for (const x of tied) {
      const y = s.units[x], hp = y.hp, on = y.at;
      if (hp > 0 ? (most.get(x) ?? 0) < hp + y.thp : (wounds.get(x)?.length ?? 1) - 1 < deadAt(s, y)) continue;
      if (hp > 0) y.hp = 0; else y.at = 'dead';
      shifted(s);
      for (const b of forecast(s, u, a, sq, z).blows) for (const q of b.tied) if (!tied.includes(q) && !next.includes(q)) next.push(q);
      y.hp = hp; y.at = on; shifted(s);
    }
    if (was) u.x!.trail = was; else delete u.x!.trail;
    return { atk, ...(k.multi ? { multi: k.multi } : {}), t, tied };
  };
  /** The harm of an ability: its own damage, and the attacks that it makes. */
  const ability = (path: string, c: Ctx, w: number, goes?: Go): { atk: string[]; go: Go | null; tied: Uid[] } => {
    const act = C.acts.get(path)!, out = { atk: [] as string[], go: null as Go | null, tied: [] as Uid[] }, src = mockPower(s, u, act.ent, 'ability', act.spec.target ?? [], { tg: c.tgt >= 0 && c.tgt !== u.id ? [c.tgt] : [], aff: (c.names?.area as Uid[]) ?? [] }, act.prog, c);
    for (const [t, h] of harmOf(s, u, act.prog, c, src)) { let n = 0; for (let i = 1; i < h.dist.length; i++) n += h.dist[i] * i; hurt(t, n * w); if (!out.tied.includes(t)) out.tied.push(t); }
    // The look at the ability has worked out the way already, when it moves only once.
    const moves = (C.progs.get(act.prog) ?? []).filter((o) => o.op === 'approach'), only = moves.length === 1 ? moves[0] : null;
    const run = (q: string): void => { (C.progs.get(q) ?? []).forEach((o, i) => {
      const cond = (o as { if?: string }).if;
      if (o.op === 'if') { run(`${q}.${i}.${test(cond, lookCtx(s, c)) ? 'then' : 'else'}`); return; }
      if (cond && !test(cond, lookCtx(s, c))) return;
      if (o.op === 'approach') { out.go = (o === only ? goes : undefined) ?? approachGoes(s, u, c, o)?.[0] ?? out.go; if (out.go) walk(out.go); }
      else if (o.op === 'strike' || (o.op === 'attack' && o.who === 'self')) {
        const a: StrikeArgs = o.op === 'strike' ? strikeArgs(s, c, o, 'rule') : { u: u.id, only: 1, ...(o.at === 'choose' ? {} : { at: resolveWho(gx, c, o.at) }), ...(o.nat ? { nat: o.nat } : {}), ...(o.how === 'melee' || o.how === 'ranged' ? { how: o.how } : {}), ...(o.range === undefined ? {} : { range: num(o.range, lookCtx(s, c)) }) };
        // Modifiers that the step gives to its own attacks.
        const own = u.rules;
        if (o.mods) { u.rules = [...own, { r: `${q}.${i}.rule`, id: -1, own: u.id }]; touch(s); }
        const k = strikes(a, out.go, w); out.atk.push(...k.atk); out.tied.push(...k.tied);
        if (o.mods) { u.rules = own; touch(s); }
      } else if (o.op === 'ability') { const l = lookAt(s, u, o.id); if (l.ok) { const k = ability(o.id, named(s, u, l.act!.spec.target ?? [], l.sels[0], actCtx(s, u, l.act!)), w); out.atk.push(...k.atk); out.tied.push(...k.tied); } }
    }); };
    run(act.prog);
    u.sq = home; u.z = up; delete u.x!.trail;
    return out;
  };
  const step = (l: Look, path: string, by: 'step' | 'use', w: number, prim: Uid): Go | null => {
    const act = l.act!;
    let go: Go | null = null;
    // Many tied placements count alike: the first dozen stand for all.
    const n = Math.min(12, l.sels.length);
    if (n > 1) dice = true;
    for (let i = 0; i < n; i++) {
      const c = named(s, u, act.spec.target ?? [], l.sels[i], actCtx(s, u, act)), k = ability(path, c, w / n, l.via[i].go), t = l.via[i].t >= 0 && l.via[i].t !== u.id ? l.via[i].t : k.tied[0] ?? -1;
      go ??= k.go; ways.push({ w: w / n, by, step: act.ent, name: act.name, t, prim, go: k.go, atk: k.atk.length ? k.atk : [act.name] });
      if (t >= 0 && !all.includes(t)) all.push(t);
    }
    return go;
  };
  /** Steps 2 to 5 of the script. */
  const rest = (w: number, prim: Uid): void => {
    const nv = legs(s, u), d = decide(nv, prim, !full), n = Math.max(1, d.plans.length);
    if (d.plans.length > 1) dice = true;
    const was = d.blocked ? { blocked: prim } : {};
    if (!d.plans.length) { ways.push({ w, by: d.by, t: d.seek?.[0] ?? -1, prim, go: null, atk: [] }); return; }
    if (d.by === 'engaged') { attack(w, prim, { u: u.id }, null, d.by); return; }
    for (const q of d.plans) {
      // Equal ways count as one while they end beside the same enemies.
      const ends = new Map<string, Go | null>();
      for (const go of q.goes.length ? q.goes : [null]) { const k = go ? engagedAt(nv, go.end, go.z).map((x) => x.id).join() : ''; if (!ends.has(k)) ends.set(k, go); }
      if (q.goes.length > 1) dice = true;
      for (const go of ends.values()) { const a = d.by === 'visible' ? swing(s, u, q, go) : null, m = w / n / ends.size; if (a) attack(m, d.blocked ? q.t : prim, a, go, d.by, was); else ways.push({ w: m, by: d.by, t: q.t, prim: d.blocked ? q.t : prim, go, atk: [], ...was }); }
    }
  };
  const attack = (w: number, prim: Uid, a: StrikeArgs, go: Go | null, by: Intent['by'], was: { blocked?: Uid } = {}): void => {
    const k0 = forecast(s, u, a, go?.end, go?.z), n0 = a.at;
    // Exactly when `canStrike` says so, without asking about every attack twice.
    const ok = k0.blows.length > 0 && (!n0 || from(u, go?.end ?? u.sq, go?.z ?? u.z, () => k0.blows.some((b) => b.tied.some((t) => n0.includes(t) || (!a.only && s.units[t].hp > 0 && adj(s, u, s.units[t]))))));
    // An option is used only when no normal attack is legal (RC532 7878).
    const x = ok ? [] : from(u, go?.end ?? u.sq, go?.z ?? u.z, () => uses(s, u)), n = x.length || (ok ? 1 : 0);
    if (n > 1) dice = true;
    for (const y of x) from(u, go?.end ?? u.sq, go?.z ?? u.z, () => step(y.look, y.path, 'use', w / n, prim));
    if (ok) { const k = strikes(a, go, w, k0); ways.push({ w, by, t: k.t, prim, go, atk: k.atk, ...(k.multi ? { multi: k.multi } : {}), ...was }); }
    if (!n) ways.push({ w, by, t: a.at?.[0] ?? -1, prim, go, atk: [], ...was });
  };
  const prims = p.tied.length ? p.tied : [-1], st = stepsOf(s, u, !!u.mon!.boss && (u.mon!.bossActs ?? 0) > 0);
  for (const prim of prims) {
    let w = 1 / prims.length;
    u.mon!.primary = prim;
    for (const a of st.list) {
      // A spent Recharge ability may come back first, and a gate may fail: both are dice.
      const re = rechargeOf(u, a.id), spent = !!u.mon!.spent[a.id], back = !re || !spent ? 1 : u.used[`round:recharge:${a.id}`] ? 0 : (re[1] - re[0] + 1) / 6;
      if (!back) continue;
      if (spent) u.mon!.spent[a.id] = false;
      const path = `${a.id}#act.step`, l = !re || charged(u, a.id) ? lookAt(s, u, path) : null, q = w * back * (a.gate ? (7 - a.gate) / 6 : 1);
      if (l?.ok) {
        if (back < 1 || a.gate) dice = true;
        const go = step(l, path, 'step', q, prim);
        if (!a.ends) {
          const did = u.used['act:ownMove'];
          if (go) { u.sq = go.end; u.z = go.z; u.used['act:ownMove'] = 1; }
          rest(q, foes(s, u).length ? -1 : prim);
          u.sq = home; u.z = up;
          if (did === undefined) delete u.used['act:ownMove'];
        }
        w -= q;
      }
      if (spent) u.mon!.spent[a.id] = true;
      if (w < 1e-9) break;
    }
    if (w > 1e-9) rest(w, prim);
  }
  u.mon!.primary = was; u.acting = false;
  // A step that goes on is one way together with what follows it: the later entry has the same share, so the first one speaks for both.
  let best = ways[0];
  for (const x of ways) if (x.w > best.w + 1e-9) best = x;
  let avg = 0; for (const k in dmg) avg += dmg[k];
  const go = best.go;
  return {
    u: u.id, by: best.by, ...(best.step ? { step: best.step } : {}), ...(best.name ? { name: best.name } : {}), primary: best.prim, primaries: p.tied, ...(best.blocked === undefined ? {} : { blocked: best.blocked }), t: best.t, all, next: next.filter((x) => !all.includes(x)), sure: !dice,
    mode: go?.mode ?? 'walk', path: go?.path ?? [], end: go?.end ?? u.sq, cost: (go?.cost ?? 0) / 2, left: (go?.left ?? 0) / 2, atk: best.atk, ...(best.multi ? { multi: best.multi } : {}), dmg, avg,
  };
}

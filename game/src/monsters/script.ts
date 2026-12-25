// A Monster's activation (9.5, part C): the frames that carry out what plan.ts works out. Every tie is settled here by Random Determination, and
// every decision is reported by one event `ai`, which trace.ts puts into words.
import { MON } from '../engine/battle.ts';
import { C } from '../engine/content.ts';
import { defOps, take, type G } from '../engine/core.ts';
import { D } from '../engine/data.ts';
import type { CheckResult } from '../engine/flow.ts';
import { sqName } from '../engine/ops.ts';
import { entries, hasCond } from '../engine/query.ts';
import { dist } from '../engine/space.ts';
import { endCond, helpless, steered, touchUsed } from '../engine/unit.ts';
import type { AiNote, Choice, Sel, Uid, Unit } from '../engine/types.ts';
import { decide, legs, lookAt, primaryNow, rechargeOf, stepsOf, swing, uses, type Decision, type Look, type Plan } from './plan.ts';
import type { Go } from './route.ts';
import { visible } from './sight.ts';
import { canStrike, forecast, forms, multiOf, open, type StrikeArgs } from './strike.ts';
import { anyOf, foes, hpOf, primaryOf, settle } from './target.ts';

const fit = (g: G, u: Unit): boolean => u.at === 'in' && u.hp > 0 && !u.x?.cut && !helpless(g.s, u) && !g.s.over;

/** Marks a Recharge ability as used (7644). */
export function spend(u: Unit, id: string): void { if (!u.mon || !rechargeOf(u, id)) return; u.mon.spent[id] = true; touchUsed(u, `round:recharge:${id}`); }

/** Can anything that this Monster has name their Primary Target: an ability at the start, one in place of the attack (its area is placed by it, 7691), or a word of a rule? */
const asksPrimary = (g: G, u: Unit): boolean => [...entries(g.s, u.id).map((en) => en.r), ...[multiOf(g.s, u)?.id].flatMap((id) => (id && C.rules.get(id)) || [])]
  .some((r) => r.on.some((t) => t.at === 'actStart') || r.acts.some((a) => a.spec.id === 'use') || JSON.stringify(r.spec).includes('primary'));

/** 7786 and 1960: Prone ends, spent Recharge abilities roll, and the Primary Target is determined, all before start-of-activation abilities. */
MON.start = (g, u, later) => {
  const s = g.s;
  if (!u.mon) return;
  if (hasCond(u, 'prone')) endCond(g, u, 'prone', { why: 'gets up' });
  const p = D.profile(u.mon.m);
  for (const [id, [lo, hi]] of [...Object.entries(p.recharge ?? {}), ...(p.ai ?? []).filter((a) => a.recharge && !p.recharge?.[a.id]).map((a) => [a.id, a.recharge!] as const)]) if (u.mon.spent[id]) {
    const r = g.roll(6, `Recharge: ${C.name(id)}`, { u: u.id, ent: id }), ok = r >= lo && r <= hi;
    if (ok) u.mon.spent[id] = false;
    g.emit('note', { k: 'recharge', u: u.id, ent: id, r, lo, hi, ok });
  }
  const tied = primaryOf(s, u).tied;
  // Step 2 settles its own tie (7672). So a tie of an Engaged Monster is left open as long as nothing of theirs asks for the Primary Target.
  u.mon.primary = tied.length > 1 && foes(s, u).length && !stepsOf(s, u, later).list.length && !asksPrimary(g, u) ? -1 : settle(g, tied, `Primary Target of ${u.name}`);
};

/** Settles which of several equal ways to take. */
function way(g: G, u: Unit, l: Go[]): Go { return l[anyOf(g, l.length, `${u.name}: which way`, (i) => sqName(g.s.map.w, l[i].end))]; }

/** The facts that every decision shows: who counted, who won, and why. */
function facts(g: G, u: Unit, skip: AiNote['skip'], none: string): Omit<AiNote, 'by'> {
  const s = g.s, l = visible(s, u), p = primaryOf(s, u, l), prim = u.mon?.primary ?? -1;
  return {
    u: u.id, none, skip, eng: foes(s, u).map((x) => x.id), cands: l.map((x) => ({ u: x.id, d: dist(s, u, x) / 2, hp: hpOf(x) })),
    prim, why: p.tied.includes(prim) ? p.why : 'fixed', tgt: -1,
  };
}

defOps({
  /** The Standard Monster AI Script. v: { u, later }. `later` is a Boss's second or later activation in a round (10183). Ends without a result. */
  ai(g, f) {
    const s = g.s, v = f.v, u = s.units[v.u as Uid];
    const report = (x: Partial<AiNote> & Pick<AiNote, 'by'>): void => { g.emit('ai', { ...facts(g, u, v.skip ?? [], v.none ?? ''), ...x } as any); };
    switch (f.step) {
      // 1. AI Step abilities, in ascending order.
      case 0: {
        if (!fit(g, u)) return g.drop();
        // Somebody else decides on all of it: a movement, and then an attack (5832, 7129).
        if (steered(s, u, 'attacks')) {
          report({ by: 'steered' });
          const l = legs(s, u).modes;
          f.step = 21;
          if (l.length) ask(g, u, `${u.name}: move how?`, [...l.map((m): Choice => ({ id: m.mode, label: { walk: 'Move', fly: 'Fly', swim: 'Swim', burrow: 'Burrow' }[m.mode as 'walk'] })), { id: 'no', label: 'Stay' }]);
          return;
        }
        const st = stepsOf(s, u, !!v.later), skip = (v.skip = []) as AiNote['skip'];
        v.none = st.none;
        f.step = 2;
        for (const a of st.list) {
          const path = `${a.id}#act.step`, l = lookAt(s, u, path);
          if (!l.ok) { skip.push({ id: a.id, name: a.name, n: a.n, why: l.why }); continue; }
          let roll: AiNote['roll'];
          // The gate comes last, so that no die is rolled for a step that could not happen anyway.
          if (a.gate) { const r = g.roll(6, `AI Step ${a.n}: ${a.name}`, { u: u.id, ent: a.id }); roll = { r, need: a.gate }; if (r < a.gate) { skip.push({ id: a.id, name: a.name, n: a.n, why: `rolled ${r}, needs ${a.gate}+` }); continue; } }
          v.held = { path, sels: l.sels, via: l.via, note: { by: 'step', step: a.id, name: a.name, n: a.n, ...(roll ? { roll } : {}), ends: a.ends } } satisfies Held;
          f.step = 10;
          if (l.sels.length > 1 && steered(s, u, 'targets')) ask(g, u, `${u.name}, ${a.name}: which target?`, options(g, l));
          else f.v.$ = [String(pickOf(g, u, l, a.name))];
          return;
        }
        return;
      }
      // The ability on which the choice fell.
      case 10: {
        const i = Number((take(f) as string[])[0]), h = v.held as Held, via = h.via[i], n = h.note;
        delete v.held;
        report({ ...n, tgt: via.t, ...(n.by === 'step' && via.go ? road(via.go) : {}) });
        spend(u, n.step!);
        if (n.by === 'step') { v.ends = n.ends; v.skip = []; v.none = 'done'; f.step = 1; } else f.step = 9;
        g.push('ability', { u: u.id, r: h.path, sel: h.sels[i], free: 1 });
        return;
      }
      case 21: {
        const p = take(f) as string[] | null, m = legs(s, u).modes.find((x) => x.mode === p?.[0]);
        f.step = 22;
        if (m) g.push('walk', { u: u.id, mode: m.mode, d: m.max, move: 1, act: 1, by: -1 });
        return;
      }
      case 22: {
        take(f);
        if (!fit(g, u)) return g.drop();
        const m = multiOf(s, u), any = (nat?: string): boolean => open(s, u, forms(s, u, nat)).length > 0;
        const opts: Choice[] = [...(m?.seq.some((n) => any(n)) ? [{ id: 'multi', label: m.name }] : []), ...u.nat.filter(any).map((n) => ({ id: `nat:${n}`, label: C.name(n) === n ? D.nat(n).name : C.name(n) })), ...uses(s, u).map((x) => ({ id: `use:${x.path}`, label: x.look.act!.name }))];
        if (!opts.length) return g.drop();
        f.step = 23;
        return ask(g, u, `${u.name}: which attack?`, [...opts, { id: 'no', label: 'No attack' }]);
      }
      case 23: {
        const p = (take(f) as string[])[0], x = p.startsWith('use:') ? uses(s, u).find((y) => y.path === p.slice(4)) : undefined;
        f.step = 9;
        if (x) return use(g, f, u, x);
        if (p !== 'no') g.push('strike', { u: u.id, ...(p === 'multi' ? {} : { nat: p.slice(4) }) });
        return;
      }
      case 1: take(f); if (v.ends || !fit(g, u)) return g.drop(); f.step = 2; return;
      // 2. to 5. The rest of the script.
      case 2: {
        if (!fit(g, u)) return g.drop();
        if (u.mon && ((u.mon.primary ?? -1) >= 0 || !foes(s, u).length)) u.mon.primary = settle(g, primaryNow(s, u).tied, `Primary Target of ${u.name}`);
        const n = legs(s, u), prim = u.mon?.primary ?? -1, d: Decision = decide(n, visible(s, u).some((x) => x.id === prim) ? prim : -1);
        if (d.by === 'engaged') { report({ by: 'engaged', ...blows(g, u, { u: u.id }, null, d.plans.map((x) => x.t)) }); f.step = 4; v.plan = null; return; }
        if (d.by === 'search') { const t = settle(g, d.seek!, `${u.name}: whom to look for`); report({ by: 'search', tgt: t }); f.step = 5; v.t = t; g.push('check', { u: t, ab: 'DEX', kind: 'search', why: `${u.name} searches`, ent: 'rule.9-5', vs: u.id }); return; }
        if (d.by === 'idle') { report({ by: 'idle' }); f.step = 4; v.plan = null; return; }
        const p: Plan = d.plans[d.plans.length > 1 ? g.rd(d.plans.length, `New Primary Target of ${u.name}`, d.plans.map((x) => s.units[x.t].name)) : 0];
        if (d.blocked && u.mon) { v.was = u.mon.primary; u.mon.primary = p.t; }
        const go = p.goes.length ? way(g, u, p.goes) : null, hits = d.by === 'visible' ? swing(s, u, p, go) : null;
        report({ by: d.by, tgt: p.t, ...(d.blocked ? { blocked: v.was } : {}), ...(go ? road(go) : {}), ...(hits ? blows(g, u, hits, go) : {}) });
        v.plan = { t: p.t, hit: p.hit, fire: p.fire };
        // Step 5 is movement and nothing else: only step 3 goes on to an attack (7673, 7675).
        if (d.by === 'guard') v.calm = 1;
        f.step = 3;
        if (go?.path.length && steered(s, u, 'path')) { if (d.by === 'visible') v.plan.hit = true; g.push('walk', { u: u.id, mode: go.mode, d: legsMax(n, go), move: 1, act: 1, must: 1, by: -1, fall: go.path }); return; }
        if (go?.path.length) g.push('move', { u: u.id, mode: go.mode, path: go.path, max: legsMax(n, go), move: 1, act: 1 });
        return;
      }
      case 3: take(f); f.step = 4; if (!fit(g, u)) return g.drop(); return;
      // The attack step. An ability without a trigger is an option beside the normal attack (7787, ruling R-06).
      case 4: {
        if (!fit(g, u)) return g.drop();
        const a = v.calm ? null : swing(s, u, v.plan as Plan | null, null);
        const normal = !!a && canStrike(s, u, a), x = uses(s, u), i = x.length ? g.rd(x.length + (normal ? 1 : 0), `${u.name}: which attack`, [...x.map((y) => y.look.act!.name), ...(normal ? ['the normal attack'] : [])]) : 0;
        f.step = 9;
        if (x[i]) use(g, f, u, x[i]); else if (normal) { if (steered(s, u, 'targets')) delete a.at; g.push('strike', a); }
        return;
      }
      case 5: { const r = take(f) as CheckResult | null, t = s.units[v.t as Uid]; if (r && !r.ok) endCond(g, t, 'hidden', { why: 'found', explicit: true, by: u.id }); return g.drop(); }
      default: take(f); return g.drop();
    }
  },
});

/** An ability that waits for the choice of its targets, with what the event `ai` says about it. */
interface Held { path: string; sels: Sel[][]; via: Look['via']; note: Pick<AiNote, 'by' | 'step' | 'name' | 'n' | 'roll' | 'ends'> }
/** A question to whoever steers the Monster. */
function ask(g: G, u: Unit, title: string, opts: Choice[]): void {
  const k = steered(g.s, u, 'targets') ?? steered(g.s, u, 'attacks')!;
  g.ask(g.s.units[k.en.own].side, 'pick', u.id, title, opts, { ent: C.rules.get(k.en.r.path)?.ent });
}
/** An ability in place of the normal attack. */
function use(g: G, f: { step: number; v: Record<string, any> }, u: Unit, x: { path: string; look: Look }): void {
  const l = x.look;
  f.v.held = { path: x.path, sels: l.sels, via: l.via, note: { by: 'use', step: l.act!.ent, name: l.act!.name } } satisfies Held;
  f.step = 10;
  if (l.sels.length > 1 && steered(g.s, u, 'targets')) ask(g, u, `${u.name}, ${l.act!.name}: which target?`, options(g, l)); else f.v.$ = [String(pickOf(g, u, l))];
}
const options = (g: G, l: Look): Choice[] => l.sels.map((_, i): Choice => ({ id: String(i), label: nameOf(g, l, i), ...(l.via[i].t >= 0 ? { u: l.via[i].t } : {}) }));
const nameOf = (g: G, l: Look, i: number): string => { const s = g.s, x = l.sels[i][0]; return x?.u?.length ? x.u.map((y) => s.units[y].name).join(' and ') : x?.at !== undefined ? sqName(s.map.w, x.at) : x?.sq?.length ? sqName(s.map.w, x.sq[0]) : `option ${i + 1}`; };
/** Settles which of several equal choices an ability makes. */
export function pickOf(g: G, u: Unit, l: Look, what = l.act?.name ?? 'choice'): number {
  return anyOf(g, l.sels.length, `${u.name}: ${what}`, (i) => nameOf(g, l, i));
}
const legsMax = (n: ReturnType<typeof legs>, go: Go): number => n.modes.find((m) => m.mode === go.mode)?.max ?? go.cost;
const road = (go: Go): Partial<AiNote> => ({ to: go.end, cost: go.cost / 2, steps: go.path.length, mode: go.mode, ...(go.left > 0 ? { left: go.left / 2 } : {}), ...(go.met ? { met: true } : {}) });
/** What the Monster is about to attack with, for the event. */
function blows(g: G, u: Unit, a: StrikeArgs, go: Go | null, tied?: Uid[]): Partial<AiNote> {
  const k = forecast(g.s, u, a, go?.end, go?.z);
  return { ...(k.multi ? { multi: k.multi } : {}), atk: [...new Set(k.blows.map((b) => b.name))], any: k.blows.some((b) => b.of > 1), ...(tied ? { tgt: tied[0], ...(tied.length > 1 ? { tied } : {}) } : {}) };
}

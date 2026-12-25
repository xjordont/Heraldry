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
import { endCond, helpless, touchUsed } from '../engine/unit.ts';
import type { AiNote, Uid, Unit } from '../engine/types.ts';
import { decide, legs, lookAt, primaryNow, rechargeOf, stepsOf, swing, uses, type Decision, type Look, type Plan } from './plan.ts';
import type { Go } from './route.ts';
import { visible } from './sight.ts';
import { canStrike, forecast, type StrikeArgs } from './strike.ts';
import { anyOf, foes, hpOf, primaryOf, settle } from './target.ts';

const fit = (g: G, u: Unit): boolean => u.at === 'in' && u.hp > 0 && !u.x?.cut && !helpless(g.s, u) && !g.s.over;

/** Marks a Recharge ability as used (7644). */
export function spend(u: Unit, id: string): void { if (!u.mon || !rechargeOf(u, id)) return; u.mon.spent[id] = true; touchUsed(u, `round:recharge:${id}`); }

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
  // An Engaged Monster without AI Steps and start-of-activation abilities never asks who their Primary Target is, so a tie is left open.
  u.mon.primary = tied.length > 1 && foes(s, u).length && !stepsOf(s, u, later).list.length && !entries(s, u.id).some((en) => en.r.on.some((t) => t.at === 'actStart')) ? -1 : settle(g, tied, `Primary Target of ${u.name}`);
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
        const st = stepsOf(s, u, !!v.later), skip = (v.skip = []) as AiNote['skip'];
        v.none = st.none;
        f.step = 2;
        for (const a of st.list) {
          const path = `${a.id}#act.step`, l = lookAt(s, u, path);
          if (!l.ok) { skip.push({ id: a.id, name: a.name, n: a.n, why: l.why }); continue; }
          let roll: AiNote['roll'];
          // The gate comes last, so that no die is rolled for a step that could not happen anyway.
          if (a.gate) { const r = g.roll(6, `AI Step ${a.n}: ${a.name}`, { u: u.id, ent: a.id }); roll = { r, need: a.gate }; if (r < a.gate) { skip.push({ id: a.id, name: a.name, n: a.n, why: `rolled ${r}, needs ${a.gate}+` }); continue; } }
          const i = pickOf(g, u, l, a.name), via = l.via[i];
          report({ by: 'step', step: a.id, name: a.name, n: a.n, tgt: via.t, ...(roll ? { roll } : {}), ...(via.go ? road(via.go) : {}), ends: a.ends });
          spend(u, a.id);
          v.ends = a.ends; v.skip = []; v.none = 'done';
          f.step = 1;
          g.push('ability', { u: u.id, r: path, sel: l.sels[i], free: 1 });
          return;
        }
        return;
      }
      case 1: take(f); if (v.ends || !fit(g, u)) return g.drop(); f.step = 2; return;
      // 2. to 5. The rest of the script.
      case 2: {
        if (!fit(g, u)) return g.drop();
        if (!foes(s, u).length && u.mon) u.mon.primary = settle(g, primaryNow(s, u).tied, `Primary Target of ${u.name}`);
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
        if (x[i]) {
          const j = pickOf(g, u, x[i].look), via = x[i].look.via[j];
          report({ by: 'use', step: x[i].look.act!.ent, name: x[i].look.act!.name, tgt: via.t });
          spend(u, x[i].look.act!.ent);
          g.push('ability', { u: u.id, r: x[i].path, sel: x[i].look.sels[j], free: 1 });
        } else if (normal) g.push('strike', a);
        return;
      }
      case 5: { const r = take(f) as CheckResult | null, t = s.units[v.t as Uid]; if (r && !r.ok) endCond(g, t, 'hidden', { why: 'found', explicit: true, by: u.id }); return g.drop(); }
      default: take(f); return g.drop();
    }
  },
});

/** Settles which of several equal choices an ability makes. */
export function pickOf(g: G, u: Unit, l: Look, what = l.act?.name ?? 'choice'): number {
  const s = g.s, name = (i: number): string => { const x = l.sels[i][0]; return x?.u?.length ? x.u.map((y) => s.units[y].name).join(' and ') : x?.at !== undefined ? sqName(s.map.w, x.at) : x?.sq?.length ? sqName(s.map.w, x.sq[0]) : `option ${i + 1}`; };
  return anyOf(g, l.sels.length, `${u.name}: ${what}`, name);
}
const legsMax = (n: ReturnType<typeof legs>, go: Go): number => n.modes.find((m) => m.mode === go.mode)?.max ?? go.cost;
const road = (go: Go): Partial<AiNote> => ({ to: go.end, cost: go.cost / 2, steps: go.path.length, mode: go.mode, ...(go.left > 0 ? { left: go.left / 2 } : {}), ...(go.met ? { met: true } : {}) });
/** What the Monster is about to attack with, for the event. */
function blows(g: G, u: Unit, a: StrikeArgs, go: Go | null, tied?: Uid[]): Partial<AiNote> {
  const k = forecast(g.s, u, a, go?.end, go?.z);
  return { ...(k.multi ? { multi: k.multi } : {}), atk: [...new Set(k.blows.map((b) => b.name))], any: k.blows.some((b) => b.of > 1), ...(tied ? { tgt: tied[0], ...(tied.length > 1 ? { tied } : {}) } : {}) };
}

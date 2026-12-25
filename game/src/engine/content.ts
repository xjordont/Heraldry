// The registry: every rule, program, Power, and activated item, compiled from the effect files and found by path.
import { compile, dice, type DExpr, type Fn } from './expr.ts';
import type { ActSpec, EffectFile, Hook, Limit, Meta, Mod, Op, PowerSpec, QKey, ReactSpec, RuleSpec, TargetSpec, Trigger, Window } from './types.ts';
import type { Handler } from './core.ts';
import type { ECtx } from './expr.ts';

export interface CMod { q: QKey; path: string; name: string; if?: Fn; v: Fn | null; dice: DExpr | null; raw: string | number | undefined; type?: string; once?: Limit; stack?: 'item' | 'slot' | 'none' }
export interface CTrig { path: string; name: string; at: Hook; who: NonNullable<Trigger['who']>; within?: Fn; if?: Fn; once?: Limit; may?: string; spec: Trigger; prog: string }
export interface CReact { path: string; name: string; on: Window; spec: ReactSpec; if?: Fn; prog: string | null; rule: CRule }
export interface CAct { path: string; name: string; spec: ActSpec; if?: Fn; prog: string; ent: string }
export interface CAura { r: Fn; who: string; los: boolean; area: boolean; if?: Fn; rule: CRule }
export interface CRule {
  path: string;
  /** Ledger entry that it belongs to. */
  ent: string;
  name: string;
  /** Same-named effects share this key (2.1.2). */
  key: string;
  spec: RuleSpec;
  mods: Partial<Record<QKey, CMod[]>>;
  on: CTrig[];
  acts: CAct[];
  reacts: CReact[];
  aura: CAura[];
  strength?: Fn;
}
export interface CPower { id: string; spec: PowerSpec; prog: string; crit: string | null; emp: { prog: string | null }[]; react: CReact | null; meta?: Meta }

/** Handlers and functions that a batch supplies in <batch>.custom.ts. */
export interface CustomFile {
  /** Frame handlers: `{op: 'custom', fn: 'name'}` pushes frame 'x:name'. */
  ops?: Record<string, Handler>;
  /** Functions for expressions: fn('name', ...). */
  fns?: Record<string, (c: ECtx, ...a: any[]) => any>;
  /** Hooks by rule id for behaviour that no key covers. */
  rules?: Record<string, CustomRule>;
}
export interface CustomRule { [k: string]: any }

export class Content {
  rules = new Map<string, CRule>();
  progs = new Map<string, Op[]>();
  powers = new Map<string, CPower>();
  uses = new Map<string, CAct>();
  acts = new Map<string, CAct>();
  reacts = new Map<string, CReact>();
  trigs = new Map<string, CTrig>();
  meta = new Map<string, Meta>();
  customRules = new Map<string, CustomRule>();
  customFns: Record<string, (c: ECtx, ...a: any[]) => any> = Object.create(null);
  /** Display names by entry id, filled from the generated data. */
  names = new Map<string, string>();
  problems: string[] = [];

  name(id: string): string { return this.names.get(id) ?? this.rules.get(id)?.name ?? id; }
  rule(path: string): CRule {
    const r = this.rules.get(path);
    if (!r) throw new Error(`No rule "${path}"`);
    return r;
  }
  prog(path: string): Op[] {
    const p = this.progs.get(path);
    if (!p) throw new Error(`No program "${path}"`);
    return p;
  }

  load(file: EffectFile): void {
    const guard = (where: string, f: () => void): void => {
      try { f(); } catch (e) { this.problems.push(`${file.batch}: ${where}: ${(e as Error).message}`); }
    };
    for (const id in file.rules ?? {}) guard(id, () => { const r = file.rules![id]; if (this.rules.has(id)) throw new Error('defined twice'); this.addRule(id, id, r); if (r.meta) this.meta.set(id, r.meta); });
    for (const id in file.powers ?? {}) guard(id, () => { if (this.powers.has(id)) throw new Error('defined twice'); this.addPower(id, file.powers![id]); });
    for (const id in file.uses ?? {}) guard(id, () => { if (this.uses.has(id)) throw new Error('defined twice'); const a = file.uses![id]; this.uses.set(id, this.addAct(`${id}#use`, id, a)); if (a.meta) this.meta.set(id, a.meta); });
  }

  addRule(path: string, ent: string, spec: RuleSpec): CRule {
    const name = spec.name ?? this.names.get(ent) ?? ent;
    const r: CRule = { path, ent, name, key: spec.name ?? path, spec, mods: {}, on: [], acts: [], reacts: [], aura: [] };
    this.rules.set(path, r);
    for (const m of spec.mods ?? []) (r.mods[m.q] ??= []).push(this.mod(m, path, name));
    (spec.on ?? []).forEach((t, i) => r.on.push(this.trig(t, `${path}#on.${i}`, ent, name)));
    for (const a of spec.acts ?? []) r.acts.push(this.addAct(`${path}#act.${a.id}`, ent, a));
    for (const a of spec.reacts ?? []) r.reacts.push(this.addReact(`${path}#react.${a.id}`, ent, a, r));
    (spec.aura ?? []).forEach((a, i) => {
      const inner = this.addRule(`${path}#aura.${i}`, ent, { name: a.name ?? spec.name ?? name, mods: a.mods, on: a.on });
      r.aura.push({ r: compile(a.r), who: a.who, los: a.los ?? false, area: a.area ?? false, if: a.if ? compile(a.if) : undefined, rule: inner });
    });
    if (spec.strength !== undefined) r.strength = compile(spec.strength);
    for (const v of spec.multi ?? []) { if (v.if) compile(v.if); if (v.prefer) compile(v.prefer); if (v.pick && !RANKS.has(v.pick)) compile(v.pick); }
    return r;
  }
  private mod(m: Mod, path: string, name: string): CMod {
    const isDice = typeof m.v === 'string' && /(^|[^A-Za-z0-9_$.])(\d+|\))?d(\d|\()/.test(m.v);
    const text = typeof m.v === 'string' && /^[a-zA-Z][a-zA-Z ]*$/.test(m.v) && !/^(STR|DEX|INT|SPI|LVL)$/.test(m.v) && NAMED.has(m.q);
    return { q: m.q, path, name, if: m.if ? compile(m.if) : undefined, v: m.v === undefined || text || isDice ? null : compile(m.v), dice: isDice ? dice(m.v!) : null, raw: m.v, type: m.type, once: m.once, stack: m.stack };
  }
  private trig(t: Trigger, path: string, ent: string, name: string): CTrig {
    this.addProg(`${path}.do`, ent, t.do);
    const c: CTrig = { path, name, at: t.at, who: t.who ?? 'self', within: t.within === undefined ? undefined : compile(t.within), if: t.if ? compile(t.if) : undefined, once: t.once, may: t.may, spec: t, prog: `${path}.do` };
    this.trigs.set(path, c);
    return c;
  }
  addAct(path: string, ent: string, a: ActSpec): CAct {
    this.addProg(`${path}.do`, ent, a.do);
    this.targets(a.target, a.do);
    for (const o of a.opts ?? []) if (o.if) compile(o.if);
    const c: CAct = { path, name: a.name ?? this.names.get(ent) ?? a.id, spec: a, if: a.if ? compile(a.if) : undefined, prog: `${path}.do`, ent };
    this.acts.set(path, c);
    return c;
  }
  addReact(path: string, ent: string, a: ReactSpec, rule: CRule | null): CReact {
    if (a.do) this.addProg(`${path}.do`, ent, a.do);
    this.targets(a.target, a.do);
    if (a.effect?.k === 'reduce') dice(a.effect.roll);
    if (a.effect?.k === 'redirect' && a.effect.if) compile(a.effect.if);
    const c: CReact = { path, name: a.name ?? rule?.name ?? this.names.get(ent) ?? a.id, on: a.on, spec: a, if: a.if ? compile(a.if) : undefined, prog: a.do ? `${path}.do` : null, rule: rule ?? ({ path, ent, name: this.names.get(ent) ?? ent, key: path, spec: {}, mods: {}, on: [], acts: [], reacts: [], aura: [] } as CRule) };
    this.reacts.set(path, c);
    return c;
  }
  private targets(ts: TargetSpec[] | undefined, ops?: Op[]): void {
    ts?.forEach((t, i) => { if (t.t === 'square' && jumpsTo(ops, `t${i}`)) t.air = true; });
    for (const t of ts ?? []) {
      if (t.if) compile(t.if);
      if (t.n !== undefined) compile(t.n);
      if (t.range !== undefined && t.range !== 'melee' && t.range !== 'global') compile(t.range);
      if (t.near) compile(t.near[1]);
      if (t.rank && !RANKS.has(t.rank)) compile(t.rank);
      if (t.prefer) compile(t.prefer);
      const sh = t.shape as Record<string, any> | undefined;
      if (sh) for (const k in sh) (Array.isArray(sh[k]) ? sh[k] : [sh[k]]).forEach((x: string | number, i: number) => { if (!(k === 'line' && i === 0 && x === 'range' && t.range !== undefined)) compile(x); });
    }
  }
  addPower(id: string, p: PowerSpec & { meta?: Meta }): void {
    this.addProg(`${id}#do`, id, p.do);
    this.targets(p.target, p.do);
    if (p.if) compile(p.if);
    if (Array.isArray(p.crit)) this.addProg(`${id}#crit`, id, p.crit);
    const emp = (p.emp ?? []).map((e, i) => { this.targets(e.target); for (const k in e.set ?? {}) compile(e.set![k]); if (e.do) this.addProg(`${id}#emp.${i}`, id, e.do); return { prog: e.do ? `${id}#emp.${i}` : null }; });
    const react = p.react ? this.addReact(`${id}#react`, id, { ...p.react, id: 'power', cost: {}, power: id } as ReactSpec, null) : null;
    this.powers.set(id, { id, spec: p, prog: `${id}#do`, crit: Array.isArray(p.crit) ? `${id}#crit` : null, emp, react, meta: p.meta });
    if (p.meta) this.meta.set(id, p.meta);
  }
  /** Registers a list of ops and everything nested in it, and compiles every expression so that errors show at load. */
  addProg(path: string, ent: string, ops: Op[]): void {
    this.progs.set(path, ops);
    ops.forEach((o, i) => {
      const p = `${path}.${i}`;
      const x = o as any;
      for (const k of ['pass', 'fail', 'crit', 'fumble', 'then', 'else', 'do', 'collide']) if (Array.isArray(x[k])) this.addProg(`${p}.${k}`, ent, x[k]);
      if (o.op === 'choose') o.opts.forEach((c, j) => { if (c.if) compile(c.if); this.addProg(`${p}.opts.${j}`, ent, c.do); });
      if (o.op === 'table') o.rows.forEach((r, j) => this.addProg(`${p}.rows.${j}`, ent, r[2]));
      if ((o.op === 'grant' || o.op === 'zone') && typeof o.rule !== 'string') this.addRule(`${p}.rule`, ent, o.rule);
      if (o.op === 'pickUnits' || o.op === 'pickSquare') this.targets([o.from]);
      if ((o.op === 'attack' || o.op === 'strike') && o.mods) this.addRule(`${p}.rule`, ent, { mods: o.mods });
      if (x.if) compile(x.if);
      for (const k of ['within', 'pass']) if (typeof x[k] === 'string') compile(x[k]);
      if (o.op === 'strike') { if (o.pick && !RANKS.has(o.pick)) compile(o.pick); if (o.prefer) compile(o.prefer); }
      for (const k of ['adv', 'dis', 'half']) if (typeof x[k] === 'string') compile(x[k]);
      if (typeof x.roll === 'string') dice(x.roll);
      for (const a of x.also ?? []) dice(a.roll);
      for (const k of ['d', 'n', 'r', 'range', 'count']) if (typeof x[k] === 'string') { if (o.op === 'ap' || o.op === 'nrg' || o.op === 'luck' || o.op === 'coins') dice(x[k]); else compile(x[k]); }
      for (const k in x.v && typeof x.v === 'object' ? x.v : {}) dice(x.v[k]);
      if (o.op === 'set') dice(o.v);
      if (o.op === 'zone' && o.shape) this.targets([{ t: 'area', shape: o.shape }]);
    });
  }
}
/** Does the user of these ops teleport to the square of that choice? */
const jumpsTo = (x: unknown, to: string): boolean => Array.isArray(x) ? x.some((y) => jumpsTo(y, to)) : !!x && typeof x === 'object' && (((x as { op?: string }).op === 'teleport' && (x as { who?: string }).who === 'self' && (x as { to?: string }).to === to) || Object.values(x).some((y) => jumpsTo(y, to)));
/** Ways to rank targets that have a name (TargetSpec.rank, MultiSpec.pick, and op `strike`). Anything else is an expression about tgt. */
const RANKS: ReadonlySet<string> = new Set(['near', 'low', 'high', 'primary', 'engaged']);
/** Mods whose value is a name, not a number. */
export const NAMED: ReadonlySet<QKey> = new Set<QKey>(['resist', 'immune', 'vulnerable', 'condImmune', 'dmgType', 'ignoreResist', 'moveThrough', 'ignoreTerrain', 'ignoreHazard', 'priority', 'ignoreCover', 'noPower', 'climbFree', 'noUse', 'noGain']);

/** The one registry of the running program. Built by index.ts, or by tests. */
export let C: Content = new Content();
export const setContent = (c: Content): void => { C = c; };

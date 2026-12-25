// The registry: every rule, program, Power, and activated item, compiled from the effect files and found by path.
import { compile, dice, type DExpr, type Fn } from './expr.ts';
import { ABOUT, RESISTS, WHAT, checkWords } from './facts.ts';
import type { ActSpec, Cost, EffectFile, Hook, Limit, Meta, Mod, Op, PowerSpec, QKey, ReactSpec, RuleSpec, TargetSpec, Trigger, Window } from './types.ts';
import type { Handler } from './core.ts';
import type { ECtx } from './expr.ts';
import { CAUSE, TAG } from './types.ts';
import { distance, parsePlace, parseWho } from './who.ts';

export interface CMod { q: QKey; path: string; name: string; if?: Fn; v: Fn | null; dice: DExpr | null; raw: string | number | undefined; type?: string; once?: Limit; /** Rule whose uses it shares when it has a limit. */ led: string; uses: Fn | null; min: Fn | null; may?: string; stack?: 'item' | 'slot' | 'none'; /** Its `if` speaks of a target, so it says nothing before there is one. */ aimed?: boolean }
export interface CTrig { path: string; name: string; at: Hook; who: NonNullable<Trigger['who']>; within?: Fn; if?: Fn; once?: Limit; led: string; uses: Fn | null; may?: string; spec: Trigger; prog: string; /** It may end a movement (op `halt`). */ halts?: true; /** It keeps somebody above 0 HP (op `survive`), which `noRise` stops. */ undying?: true }
export interface CReact { path: string; name: string; on: Window; spec: ReactSpec; if?: Fn; prog: string | null; rule: CRule }
export interface CAct { path: string; name: string; spec: ActSpec; if?: Fn; prog: string; ent: string }
export interface CAura { r: Fn; who: string; los: boolean; area: boolean; if?: Fn; rule: CRule }
/** A choice at the declaration of an attack (RuleSpec.atkOpts). `path` is what its limit counts under. */
export interface COpt { id: string; label: string; path: string; if?: Fn; limit?: Limit }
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
  opts?: COpt[];
  /** A coating that one damaging attack takes along (7.14.1). One without `venom` works for as long as it lasts. */
  venom?: boolean;
  strength?: Fn;
  /** Everything it has is limited to `next`: a granted instance ends when its uses are gone. */
  next: boolean;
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
  /** Questions that some modifier answers a limited number of times, and those that somebody may decide about, so that nobody looks for them in vain. */
  limited = new Set<QKey>();
  optional = new Set<QKey>();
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
    // What reaches others is one effect with the same-named one of another profile (500), so an entry with an Aura goes by its printed name.
    const key = spec.name ?? (path === ent && (spec.aura?.length || spec.on?.some((t) => t.within !== undefined)) ? name : path);
    const r: CRule = { path, ent, name, key, spec, mods: {}, on: [], acts: [], reacts: [], aura: [], next: false };
    this.rules.set(path, r);
    for (const k of spec.tags ?? []) word(k, RULE_TAGS, 'tags');
    // A Size is changed at one moment, which finds room for it (633), so only a grant or an attached rule can hold it.
    if (spec.mods?.some((m) => m.q === 'size') && (path === ent ? /^(sa|mon|itm|wpn|arm|shd|qual|trait|inj|wea|cav)\./.test(ent) : /#aura\.\d+$/.test(path))) throw new Error('size: only the op grant can change a Size (633)');
    for (const m of spec.mods ?? []) (r.mods[m.q] ??= []).push(this.mod(m, path, name));
    (spec.on ?? []).forEach((t, i) => r.on.push(this.trig(t, `${path}#on.${i}`, ent, name)));
    for (const a of spec.acts ?? []) r.acts.push(this.addAct(`${path}#act.${a.id}`, ent, a));
    for (const a of spec.reacts ?? []) r.reacts.push(this.addReact(`${path}#react.${a.id}`, ent, a, r));
    (spec.aura ?? []).forEach((a, i) => {
      only(a, ['r', 'who', 'los', 'area', 'if', 'mods', 'on', 'name'], 'aura');
      const inner = this.addRule(`${path}#aura.${i}`, ent, { name: a.name ?? spec.name ?? name, mods: a.mods, on: a.on });
      r.aura.push({ r: distance(a.r), who: a.who, los: a.los ?? false, area: a.area ?? false, if: a.if ? compile(a.if) : undefined, rule: inner });
    });
    if (spec.atkOpts) r.opts = spec.atkOpts.map((o) => { only(o, OPT, 'atkOpts'); limitOk(o.limit, undefined); if (!o.id || !o.label || /^(sweep|two)$|:/.test(o.id)) throw new Error(`atkOpts: "${o.id}" needs an id of its own and a label`); return { id: o.id, label: o.label, path: `${path}#opt.${o.id}`, ...(o.if ? { if: compile(o.if) } : {}), ...(o.limit ? { limit: o.limit } : {}) }; });
    if (r.mods.venom || r.on.some((t) => t.at === 'venomed')) r.venom = true;
    if (spec.strength !== undefined) r.strength = compile(spec.strength);
    const parts = [...Object.values(r.mods).flat().map((m) => m.once), ...r.on.map((t) => t.once), ...r.acts.map((a) => a.spec.limit), ...r.reacts.map((a) => a.spec.limit), ...r.aura.map((a) => (a.rule.next ? 'next' : undefined))];
    r.next = parts.length > 0 && parts.every((x) => x === 'next');
    for (const v of spec.multi ?? []) { if (v.if) compile(v.if); if (v.prefer) compile(v.prefer); if (v.pick && !RANKS.has(v.pick)) compile(v.pick); }
    return r;
  }
  private mod(m: Mod, path: string, name: string): CMod {
    this.limits(m);
    const isDice = typeof m.v === 'string' && /(^|[^A-Za-z0-9_$.])(\d+|\))?d(\d|\()/.test(m.v);
    const text = typeof m.v === 'string' && /^[a-zA-Z][a-zA-Z ]*$/.test(m.v) && !/^(STR|DEX|INT|SPI|LVL)$/.test(m.v) && NAMED.has(m.q);
    return { q: m.q, path, name, if: m.if ? compile(m.if) : undefined, v: m.v === undefined || text || isDice ? null : compile(m.v), dice: isDice ? dice(m.v!) : null, raw: m.v, type: m.type, once: m.once, led: m.once === 'next' ? nestOf(path) : path, uses: m.uses === undefined ? null : compile(m.uses), min: m.min === undefined ? null : compile(m.min), ...(m.may ? { may: m.may } : {}), stack: m.stack, ...(m.if && /\btgt\b/.test(m.if) ? { aimed: true } : {}) };
  }
  /** An item that is part of a cost exists, and it is no part of a Reaction, whose cost may be held and given back. */
  private cost(c: Cost | undefined, react = false): void {
    if (!c?.item) return;
    if (react) throw new Error('A Reaction costs no item: give it a trigger with "may"');
    if (this.names.size && !this.names.has(c.item.e)) throw new Error(`cost: no item is called "${c.item.e}"`);
  }
  /** Refuses a limit that nothing would ever use up, and words that nobody knows. */
  private limits(m: Mod): void {
    limitOk(m.once, m.uses);
    if (m.once && !LIMITED.has(m.q)) throw new Error(`"once" means nothing for ${m.q}`);
    if ((m.q === 'noAdv' || m.q === 'noDis') && m.v !== undefined) for (const w of String(m.v).split(' ')) if (!CAUSE_WORDS.has(w)) throw new Error(`${m.q}: "${w}" is no cause`);
    if (m.once === 'recharge') throw new Error('Recharge is for triggers and abilities');
    if (m.min !== undefined && !FLOORS.has(m.q)) throw new Error(`"min" means nothing for ${m.q}`);
    if (m.may !== undefined && !OPTIONAL.has(m.q)) throw new Error(`"may" means nothing for ${m.q}`);
    if (m.q === 'size' && m.if) throw new Error('size holds as long as its grant: put the condition on the op that grants the rule');
    if (m.q === 'noSpace' && (m.if || m.v !== undefined)) throw new Error('noSpace holds always: it has no "if" and no "v"');
    if (m.q === 'gearOff' && (m.if || m.v === undefined)) throw new Error('gearOff names the equipment, and has no "if": put the condition on the op that grants the rule');
    if (VALUES[m.q] && m.v !== undefined) checkWords(String(m.v), VALUES[m.q]!, m.q);
    if (KINDS[m.q] && m.type !== undefined) checkWords(m.type, KINDS[m.q]!, `type of ${m.q}`);
    if (m.q === 'leash') { if (m.v === undefined) throw new Error('leash: v is the distance in inches'); if (m.type !== undefined && !/^v:\w+$/.test(m.type)) parsePlace(m.type); }
    if (m.once) this.limited.add(m.q);
    if (m.may) this.optional.add(m.q);
  }
  private trig(t: Trigger, path: string, ent: string, name: string): CTrig {
    limitOk(t.once, t.uses); this.cost(t.cost);
    this.addProg(`${path}.do`, ent, t.do);
    if (t.at !== 'checkRolled' && holds(t.do, 'reroll')) throw new Error('op reroll belongs in the hook checkRolled, or in a Reaction to a Check');
    if (!/^(enters|leaves|moveStart|moveStep)$/.test(t.at) && holds(t.do, 'halt')) throw new Error('op halt belongs in the hooks enters, leaves, moveStart, and moveStep');
    if (t.at !== 'checkFailed' && holds(t.do, 'pardon')) throw new Error('op pardon belongs in the hook checkFailed');
    if (t.at !== 'incoming' && holds(t.do, 'mitigate')) throw new Error('op mitigate belongs in the hook incoming');
    const c: CTrig = { path, name, at: t.at, who: t.who ?? 'self', within: t.within === undefined ? undefined : distance(t.within), if: t.if ? compile(t.if) : undefined, once: t.once, led: t.once === 'next' ? nestOf(path) : path, uses: t.uses === undefined ? null : compile(t.uses), may: t.may, spec: t, prog: `${path}.do`, ...(holds(t.do, 'halt') ? { halts: true as const } : {}), ...(holds(t.do, 'survive') ? { undying: true as const } : {}) };
    this.trigs.set(path, c);
    return c;
  }
  addAct(path: string, ent: string, a: ActSpec): CAct {
    limitOk(a.limit, a.uses); this.cost(a.cost); for (const o of a.opts ?? []) this.cost(o.cost);
    for (const k of a.tags ?? []) word(k, TAG_WORDS, 'tags');
    if (a.limit === 'source') throw new Error('An ability is a Source itself: it has no limit "source"');
    this.addProg(`${path}.do`, ent, a.do);
    this.targets(a.target, a.do);
    for (const w of a.affects ?? []) parseWho(w);
    for (const o of a.opts ?? []) if (o.if) compile(o.if);
    if (a.reach !== undefined) compile(a.reach);
    word(a.for, ['any', 'other', 'ally', 'allyOrSelf', 'enemy'], 'for');
    for (const k of a.caps ?? []) { only(k, ['n', 'per', 'key'], 'caps'); compile(k.n); perOk(k.per); }
    const c: CAct = { path, name: a.name ?? this.names.get(ent) ?? a.id, spec: a, if: a.if ? compile(a.if) : undefined, prog: `${path}.do`, ent };
    this.acts.set(path, c);
    return c;
  }
  addReact(path: string, ent: string, a: ReactSpec, rule: CRule | null): CReact {
    limitOk(a.limit, undefined); this.cost(a.cost, true);
    if (a.limit === 'source') throw new Error('Nobody reacts twice to one Source: leave the limit "source" out');
    if (a.do) this.addProg(`${path}.do`, ent, a.do);
    this.targets(a.target, a.do);
    if (a.effect?.k === 'reduce') dice(a.effect.roll);
    if (a.effect?.k === 'redirect' && a.effect.if) compile(a.effect.if);
    const c: CReact = { path, name: a.name ?? rule?.name ?? this.names.get(ent) ?? a.id, on: a.on, spec: a, if: a.if ? compile(a.if) : undefined, prog: a.do ? `${path}.do` : null, rule: rule ?? ({ path, ent, name: this.names.get(ent) ?? ent, key: path, spec: {}, mods: {}, on: [], acts: [], reacts: [], aura: [], next: false } as CRule) };
    this.reacts.set(path, c);
    return c;
  }
  /** `picks`: an op asks in the middle of an effect, and its earlier choices are those of the entry. */
  private targets(ts: TargetSpec[] | undefined, ops?: Op[], picks = false): void {
    ts?.forEach((t, i) => { if (t.t === 'square' && jumpsTo(ops, `t${i}`)) t.air = true; });
    (ts ?? []).forEach((t, i) => {
      only(t, AIM, 'target');
      if (!picks && ((t.near && !(t.near[0] >= 0 && t.near[0] < i)) || (t.distinct && !i))) throw new Error('target: near and distinct look at an earlier choice');
      if (picks && (t.together ?? t.chain) !== undefined) throw new Error('together and chain belong to the targets of an entry');
      if (t.together !== undefined || t.chain !== undefined || t.distinct) { if (t.t !== 'unit') throw new Error(`together, chain, and distinct belong to a target of t: 'unit', not '${t.t}'`); for (const x of [t.together, t.chain]) if (x !== undefined) compile(x); }
      if ((t.empty || t.apart) && t.t !== 'area') throw new Error(`empty and apart belong to a target of t: 'area', not '${t.t}'`);
      if (t.path !== undefined && (t.t !== 'square' || !(t.path >= 0 && t.path < i))) throw new Error("path belongs to a target of t: 'square', and names an earlier choice");
      if (t.if) compile(t.if);
      if (t.n !== undefined) compile(t.n);
      if (t.range !== undefined && t.range !== 'melee' && t.range !== 'global') compile(t.range);
      if (t.near) compile(t.near[1]);
      if (t.attack) { only(t.attack, HOW, 'attack'); how(t.attack.how); if (t.attack.with) compile(t.attack.with); if (t.t !== 'unit') throw new Error(`attack belongs to a target of t: 'unit', not '${t.t}'`); }
      if (t.rank && !RANKS.has(t.rank)) compile(t.rank);
      if (t.prefer) compile(t.prefer);
      const sh = t.shape as Record<string, any> | undefined;
      if (sh?.aura !== undefined && t.range !== undefined) throw new Error('An Aura of its user has no range. With its origin elsewhere it is { burst: r }');
      if (sh) for (const k in sh) (Array.isArray(sh[k]) ? sh[k] : [sh[k]]).forEach((x: string | number, i: number) => { if (!(k === 'line' && i === 0 && x === 'range' && t.range !== undefined)) compile(x); });
    });
  }
  addPower(id: string, p: PowerSpec & { meta?: Meta }): void {
    this.addProg(`${id}#do`, id, p.do);
    this.targets(p.target, p.do);
    for (const w of p.affects ?? []) parseWho(w);
    for (const k of p.tags ?? []) word(k, TAG_WORDS, 'tags');
    if (p.if) compile(p.if);
    for (const k in p.blood ?? {}) if (k !== 'add' && k !== 'always') throw new Error(`unknown key "${k}" in blood`);
    if (p.blood?.add !== undefined) compile(p.blood.add);
    if (Array.isArray(p.crit)) this.addProg(`${id}#crit`, id, p.crit);
    const emp = (p.emp ?? []).map((e, i) => { this.targets(e.target); for (const k in e.set ?? {}) compile(e.set![k]); if (e.do) this.addProg(`${id}#emp.${i}`, id, e.do); return { prog: e.do ? `${id}#emp.${i}` : null }; });
    const react = p.react ? this.addReact(`${id}#react`, id, { ...p.react, id: 'power', cost: {}, power: id } as ReactSpec, null) : null;
    this.powers.set(id, { id, spec: p, prog: `${id}#do`, crit: Array.isArray(p.crit) ? `${id}#crit` : null, emp, react, meta: p.meta });
    if (p.meta) this.meta.set(id, p.meta);
  }
  /** The ops about objects, counts, and parties. */
  private thing(o: Op, p: string, ent: string): void {
    const place = (w: string | undefined): void => { if (w !== undefined && w !== 'area') parsePlace(w); };
    switch (o.op) {
      case 'object': {
        word(o.how, OBJECT.how, 'object.how');
        if (o.of !== undefined && !/^(obj|carried|t\d|\$\w+|(obj|kind|nearest):.+)$/.test(o.of)) throw new Error(`object.of: "${o.of}" names no object`);
        for (const k in o) if (OBJECT.make.includes(k) && o.how !== 'place' && o.how !== 'set') throw new Error(`object: "${k}" belongs to place and set`);
        if (o.how === 'place' && o.of !== undefined) throw new Error('object: place makes a new one, so it has no "of"');
        if ((o.how === 'place' && !o.at) || (o.how === 'move' && !o.at)) throw new Error(`object: ${o.how} needs "at"`);
        if (o.at !== undefined && !['place', 'move', 'drop'].includes(o.how)) throw new Error(`object: ${o.how} has no "at"`);
        if (o.how === 'mend' && o.n === undefined) throw new Error('object: mend needs "n"');
        if ((o.each || o.item || o.until !== undefined) && o.how !== 'place') throw new Error('object: each, item, and until belong to place');
        place(o.at);
        if (o.to !== undefined) parseWho(o.to);
        if (o.rule !== undefined && typeof o.rule !== 'string') this.addRule(`${p}.rule`, ent, o.rule);
        if (o.bear !== undefined && typeof o.bear !== 'string') this.addRule(`${p}.bear`, ent, o.bear);
        for (const v of [o.cv, o.hp, o.av, o.light, o.single?.n, ...Object.values(o.x ?? {})]) if (v !== undefined) compile(v);
        if (o.single) { only(o.single, ['n', 'types'], 'single'); for (const t of o.single.types?.split(' ') ?? []) if (t !== 'explosion' && !DAMAGE.has(t)) throw new Error(`single: unknown type "${t}"`); }
        if (o.terrain) { only(o.terrain, ['type', 'tags', 'h'], 'terrain of an object'); words(o.terrain.tags, TAG, 'terrain'); word(o.terrain.type, ['0', '1', '2', '3'], 'type'); }
        for (const t of o.tags ?? []) checkWords(t, ABOUT, 'tags');
        return;
      }
      case 'tally': if (!o.key) throw new Error('tally: it needs a key'); if (o.n !== undefined && o.to !== undefined) throw new Error('tally: "n" adds and "to" sets, so write one of them'); for (const v of [o.min, o.max]) if (v !== undefined) compile(v); if (o.to !== undefined) dice(o.to); perOk(o.per); return;
      case 'claim': perOk(o.per); return;
      case 'party': if (!['winner', 'loser', 'each'].includes(o.side)) compile(o.side); return;
      case 'arrive':
        place(o.at); place(o.near);
        if ((o.group === undefined) === (o.units === undefined)) throw new Error('arrive: it brings a group that waits, or units');
        for (const u of o.units ?? []) { only(u, ['m', 'n'], 'units'); if (u.n !== undefined) dice(u.n); }
        if ((o.mid || o.free || o.near) && !/^edge:/.test(o.at ?? '')) throw new Error('arrive: mid, free, and near belong to an edge');
        if (o.cap !== undefined) compile(o.cap);
    }
  }
  /** Registers a list of ops and everything nested in it, and compiles every expression so that errors show at load. */
  addProg(path: string, ent: string, ops: Op[]): void {
    this.progs.set(path, ops);
    ops.forEach((o, i) => {
      const p = `${path}.${i}`;
      const x = o as any;
      whom(o, x);
      for (const k of ['pass', 'fail', 'crit', 'fumble', 'then', 'else', 'do', 'collide']) if (Array.isArray(x[k])) this.addProg(`${p}.${k}`, ent, x[k]);
      if (o.op === 'may') this.cost(o.cost);
      if (o.op === 'choose') o.opts.forEach((c, j) => { if (c.if) compile(c.if); this.addProg(`${p}.opts.${j}`, ent, c.do); });
      if (o.op === 'table') o.rows.forEach((r, j) => this.addProg(`${p}.rows.${j}`, ent, r[2]));
      if ((o.op === 'grant' || o.op === 'zone' || o.op === 'coat' || o.op === 'weather' || o.op === 'remove') && o.rule !== undefined && typeof o.rule !== 'string') this.addRule(`${p}.rule`, ent, o.rule);
      if ((o.op === 'zone' || o.op === 'weather') && typeof o.rule === 'object' && o.rule.mods?.some((m) => m.q === 'size')) throw new Error('size: only the op grant can change a Size (633)');
      if (o.op === 'grant' && o.weapon !== undefined && o.weapon !== 'choose') slot(o.weapon);
      if (o.op === 'coat') { slot(o.item); if (o.until && o.until !== 'roundEnd' && o.until !== 'adventure') throw new Error(`coat: until "${String(o.until)}"`); if (o.uses !== undefined) compile(o.uses); }
      if ((o.op === 'slide' || o.op === 'shift' || o.op === 'move') && o.dir !== undefined && !(o.op === 'slide' ? ['choose', 'random', 'last'] : ['random']).includes(o.dir)) compile(o.dir);
      if (HOWS[o.op]) only(o, HOWS[o.op]!, o.op);
      if (o.op === 'slide' && o.from !== undefined && o.dir !== undefined) throw new Error('slide: from and dir both name a direction');
      if (o.op === 'attack') { how(o.how); if (o.with) compile(o.with); }
      if (o.op === 'remove') { word(o.how, REMOVE, 'remove.how'); if (o.rule !== undefined && o.how !== 'swallowed' && o.how !== 'burrowed') throw new Error(`remove: a rule belongs to swallowed and burrowed`); }
      if (o.op === 'ring') word(o.kind, ['bell', 'chime'], 'ring.kind');
      if (o.op === 'lose') word(o.sure, ['true', 'false', 'reduce'], 'lose.sure');
      if (o.op === 'mitigate') { if (!/#on\.\d+\.do/.test(path)) throw new Error('op mitigate belongs in the hook incoming'); if (o.n !== 'all') dice(o.n); }
      if (o.op === 'check') { if (o.against !== undefined) checkWords(o.against, RESISTS, 'against'); if (o.about !== undefined) checkWords(o.about, ABOUT, 'about'); if (typeof o.tn === 'string') compile(o.tn); }
      if (THINGS[o.op]) { only(o, THINGS[o.op]!, o.op); this.thing(o, p, ent); }
      if (GROUND[o.op]) { only(o, GROUND[o.op]!, o.op); ground(o, x); if (x.shape) this.targets([{ t: 'area', shape: x.shape }]); }
      if (typeof x.until === 'string') { untilOk(x.until); if (x.until === 'lasting' && o.op !== 'grant') throw new Error(`${o.op}: only a granted rule is lasting`); }
      if (o.op === 'teleport' && o.where) compile(o.where);
      if (o.op === 'pickUnits' || o.op === 'pickSquare' || o.op === 'pickArea') this.targets([o.from], undefined, true);
      if ((o.op === 'attack' || o.op === 'strike') && o.mods) this.addRule(`${p}.rule`, ent, { mods: o.mods });
      if (x.if) compile(x.if);
      for (const k of ['within', 'pass']) if (typeof x[k] === 'string') compile(x[k]);
      if (o.op === 'strike') { if (o.pick && !RANKS.has(o.pick)) compile(o.pick); if (o.prefer) compile(o.prefer); }
      for (const k of ['adv', 'dis', 'half']) if (typeof x[k] === 'string') compile(x[k]);
      if (typeof x.roll === 'string') dice(x.roll);
      for (const a of x.also ?? []) dice(a.roll);
      for (const k of ['d', 'n', 'r', 'range', 'count']) if (typeof x[k] === 'string' && o.op !== 'mitigate') { if (o.op === 'ap' || o.op === 'nrg' || o.op === 'luck' || o.op === 'coins' || o.op === 'object' || o.op === 'tally') dice(x[k]); else compile(x[k]); }
      for (const k in x.v && typeof x.v === 'object' ? x.v : {}) dice(x.v[k]);
      if (o.op === 'set') dice(o.v);
      if (o.op === 'cv') compile(o.v);
    });
  }
}
/** Arguments of an op that name combatants, and those that may name a place as well. */
const WHOM: Partial<Record<Op['op'], { who?: string[]; place?: string[]; /** Words of its own. */ own?: string[] }>> = {
  push: { who: ['to'], place: ['from'] }, pull: { who: ['to'], place: ['from'] }, slide: { who: ['to'], place: ['from'] },
  shift: { who: ['who'], place: ['toward', 'away'] }, move: { who: ['who'], place: ['toward', 'away'] },
  teleport: { who: ['who'], place: ['of', 'to'] }, attack: { who: ['who', 'at'], own: ['choose'] }, summon: { place: ['at'], own: ['choose', 'near'] },
  wake: { who: ['who'], place: ['at'], own: ['all', 'group'] }, approach: { place: ['to'], own: ['guard', 'edge', 'cover'] }, strike: { who: ['at'] }, each: { who: ['of'] },
  escort: { who: ['who', 'with'] }, tally: { who: ['who'] }, back: { who: ['who'], place: ['at'] },
};
for (const k of ['damage', 'extra', 'lose', 'heal', 'thp', 'cond', 'uncond', 'grant', 'coat', 'revoke', 'ap', 'nrg', 'luck', 'treasure', 'item', 'survive', 'nowound', 'shake', 'wound', 'cv'] as const) WHOM[k] = { who: ['to'] };
for (const k of ['check', 'halt', 'divert', 'remove', 'choose', 'may', 'pickUnits', 'pickSquare', 'pickArea', 'endAct', 'extraAct', 'hide', 'still'] as const) WHOM[k] = { who: ['who'] };
/** Refuses a word for somebody or some place that nobody knows, before it is ever asked. */
function whom(o: Op, x: any): void {
  const w = WHOM[o.op], read = (k: string, f: (t: string) => unknown): void => { const t = x[k]; if (typeof t !== 'string' || w!.own?.includes(t)) return; try { f(t); } catch (e) { throw new Error(`${o.op}.${k}: ${(e as Error).message}`); } };
  if (!w) return;
  for (const k of w.who ?? []) read(k, parseWho);
  for (const k of w.place ?? []) read(k, parsePlace);
  if (o.op === 'teleport' && o.near && o.near[0] !== 'there') { parsePlace(o.near[0]); }
  if (o.op === 'summon') word(o.act, ['true', 'false', 'nextRound'], 'summon.act');
  if (o.op === 'summon' && o.within !== undefined) { compile(o.within); if (!o.at || o.at === 'choose' || o.at === 'near') throw new Error('summon: within is measured from a place'); }
}
/** The keys of a TargetSpec. */
const AIM = ['t', 'n', 'upTo', 'who', 'range', 'los', 'if', 'near', 'distinct', 'together', 'chain', 'empty', 'apart', 'clear', 'path', 'air', 'shape', 'hits', 'unseen', 'attack', 'label', 'rank', 'prefer'];
/** Is such an op among these, outside the rules that they grant? */
const holds = (x: unknown, op: string): boolean => Array.isArray(x) ? x.some((y) => holds(y, op)) : !!x && typeof x === 'object' && ((x as { op?: string }).op === op || Object.keys(x).some((k) => k !== 'rule' && holds((x as Record<string, unknown>)[k], op)));
/** Does the user of these ops teleport to the square of that choice? */
const jumpsTo = (x: unknown, to: string): boolean => Array.isArray(x) ? x.some((y) => jumpsTo(y, to)) : !!x && typeof x === 'object' && (((x as { op?: string }).op === 'teleport' && (x as { who?: string }).who === 'self' && (x as { to?: string }).to === to) || Object.values(x).some((y) => jumpsTo(y, to)));
const OPT = ['id', 'label', 'if', 'limit'], HOW = ['how', 'with'];
/** The keys of each op that moves somebody. */
const HOWS: Partial<Record<Op['op'], string[]>> = {
  push: ['op', 'to', 'd', 'from', 'upTo', 'if', 'collide'], pull: ['op', 'to', 'd', 'from', 'upTo', 'if', 'collide'], slide: ['op', 'to', 'd', 'dir', 'from', 'upTo', 'if', 'collide'],
  shift: ['op', 'who', 'd', 'may', 'if', 'free', 'toward', 'away', 'noReflex', 'straight', 'must', 'through', 'clear', 'dir'], move: ['op', 'who', 'd', 'may', 'if', 'free', 'toward', 'away', 'noReflex', 'straight', 'must', 'through', 'clear', 'dir'],
  halt: ['op', 'who', 'back', 'if'], ring: ['op', 'kind', 'if'], back: ['op', 'who', 'at', 'if'], remove: ['op', 'who', 'how', 'rule', 'v', 'until', 'if'], nowound: ['op', 'to', 'injury', 'if'],
  lose: ['op', 'to', 'roll', 'if', 'as', 'sure'], thp: ['op', 'to', 'n', 'set', 'if'], mitigate: ['op', 'n', 'if'], wound: ['op', 'to', 'n', 'if'], cv: ['op', 'to', 'v', 'if'],
};
const REMOVE = ['banished', 'gone', 'defeated', 'dead', 'escaped', 'swallowed', 'burrowed'];
/** Words of the op `object`: what it does, and what an object is made of (ObjMake). */
const OBJECT = {
  how: ['place', 'set', 'remove', 'take', 'drop', 'move', 'reveal', 'use', 'mend', 'break'],
  make: ['rule', 'bear', 'carry', 'cv', 'hp', 'av', 'broken', 'single', 'light', 'terrain', 'pass', 'tags', 'x', 'kind', 'name', 'key'],
};
const DAMAGE: ReadonlySet<string> = new Set(['acid', 'arcane', 'blunt', 'fire', 'holy', 'ice', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'slashing']);
/** The keys of the ops about objects, counts, and parties. */
const THINGS: Partial<Record<Op['op'], string[]>> = {
  object: ['op', 'how', 'of', ...OBJECT.make, 'at', 'each', 'item', 'to', 'n', 'until', 'as', 'if'],
  tally: ['op', 'key', 'who', 'n', 'to', 'min', 'max', 'per', 'as', 'if'], claim: ['op', 'key', 'per', 'do', 'else', 'if'], escort: ['op', 'who', 'with', 'if'],
  arrive: ['op', 'group', 'units', 'at', 'near', 'mid', 'free', 'within', 'name', 'key', 'awake', 'cap', 'as', 'if'], party: ['op', 'side', 'do', 'else', 'if'], still: ['op', 'who', 'off', 'if'],
};
/** For whom a tally, a claim, or a limit counts (object.ts). */
export const PER: ReadonlySet<string> = new Set(['unit', 'party', 'rival', 'object', 'round']);
const perOk = (t: string | undefined): void => { for (const w of t?.split(' ') ?? []) if (!PER.has(w)) throw new Error(`per: unknown word "${w}". It is one of: ${[...PER].join(' ')}`); };
/** The keys of each op that lays or changes ground. */
const GROUND: Partial<Record<Op['op'], string[]>> = {
  zone: ['op', 'at', 'shape', 'where', 'rule', 'until', 'name', 'on', 'still', 'light', 'dark', 'dim', 'cover', 'hazard', 'veil', 'quell', 'seal', 'rim', 'terrain', 'v', 'if'], endZone: ['op', 'zone', 'at', 'if'],
  area: ['op', 'at', 'shape', 'toward', 'dir', 'both', 'hits', 'where', 'tags', 'as', 'if'], pickArea: ['op', 'who', 'from', 'title', 'tags', 'as', 'if'],
  terrain: ['op', 'at', 'shape', 'where', 'whole', 'type', 'add', 'clear', 'cause', 'h', 'objects', 'until', 'name', 'if'], weather: ['op', 'rule', 'until', 'v', 'do', 'if'],
};
const word = (x: unknown, l: readonly string[], what: string): void => { if (x !== undefined && !l.includes(String(x))) throw new Error(`${what}: unknown word "${String(x)}". It is one of: ${l.join(' ')}`); };
const words = (x: readonly string[] | string | undefined, l: object, what: string): void => { for (const k of typeof x === 'string' ? x.split(' ') : x ?? []) word(k, Object.keys(l), what); };
/** Refuses what would lay or change nothing. */
function ground(o: Op, x: any): void {
  const place = (w: string | undefined, own: string[]): void => { if (w !== undefined && !own.includes(w)) parsePlace(w); };
  if (o.op !== 'pickArea' && o.op !== 'weather') place(x.at, ['area', 'point', 'map', 'zone']);
  for (const k of ['where', 'objects']) if (x[k] !== undefined) compile(x[k]);
  if (o.op === 'area' || o.op === 'pickArea') for (const k of o.tags ?? []) word(k, TAG_WORDS, 'tags');
  const line = !!x.shape && ('cone' in x.shape || 'line' in x.shape || 'wall' in x.shape);
  if (o.op === 'zone') {
    place(o.on, []); word(o.dark, ['normal', 'magical'], 'dark'); word(o.veil, ['through', 'opaque', 'wall'], 'veil'); word(o.quell, ['powers', 'areas'], 'quell');
    if (o.dim !== undefined) compile(o.dim);
    if (o.terrain) { only(o.terrain, ['type', 'tags', 'clear', 'h', 'cause'], 'terrain of a zone'); words(o.terrain.tags, TAG, 'terrain'); words(o.terrain.clear, TAG, 'terrain'); words(o.terrain.cause, CAUSE, 'cause'); }
    if (o.on && o.shape && !('aura' in o.shape)) throw new Error('zone: only an Aura goes with a combatant (on)');
    const goes = !!o.on || (!!x.shape && 'aura' in x.shape && !o.still && !/^(area|point|map|zone|t\d|\$.*)$/.test(o.at) && parsePlace(o.at).k === 'who');
    if (goes && (o.terrain || o.hazard || o.veil)) throw new Error('zone: terrain, a hazard, and a veil do not go with a combatant. Write still: true to lay them where they stand now');
  }
  if (line && o.op !== 'area') throw new Error(`${o.op}: a cone or a line needs a direction. Lay it with area or pickArea first, and write at: 'area'`);
  if (o.op === 'area') { place(o.toward, []); if (o.dir !== undefined && o.dir !== 'random') compile(o.dir); if (!x.shape) throw new Error('area: it has no shape'); if (line !== (o.toward !== undefined || o.dir !== undefined)) throw new Error('area: a cone or a line needs toward or dir, and nothing else has one'); word(o.hits, ['ally', 'allyOrSelf', 'enemy', 'other', 'any'], 'hits'); }
  if (o.op === 'pickArea' && o.from.t !== 'area') throw new Error(`pickArea: from is a target of t: 'area', not '${o.from.t}'`);
  if (o.op === 'terrain') { words(o.add, TAG, 'terrain'); if (o.clear !== 'all') words(o.clear, TAG, 'terrain'); words(o.cause, CAUSE, 'cause'); word(o.type, ['0', '1', '2', '3'], 'type'); if (o.type === undefined && !o.add && !o.clear && o.h === undefined && !o.objects) throw new Error('terrain: it changes nothing'); }
  if (o.op === 'weather') { word(o.do, ['end', 'roll'], 'weather'); if ((o.do === undefined) === (o.rule === undefined)) throw new Error('weather: it needs a rule, or do'); }
}
const UNTIL = /^(roundEnd|nextRoundEnd|nextRoundStart|actEnd|nextActEnd|nextActStart|ownActEnd|ownNextActEnd|ownNextActStart|curActEnd|adventure|lasting|source|zone|roundEnd\+\d+)$/;
const untilOk = (t: string): void => { if (!UNTIL.test(t)) throw new Error(`unknown duration "${t}"`); };
const TAG_WORDS = ['explosion', 'sound', 'speech', 'tremor', 'stone', 'heat', 'cold', 'gas', 'smoke'];
const RULE_TAGS = [...TAG_WORDS, 'ice', 'sand', 'dangerous', 'parry', 'undying'];
/** What tagged() may ask. */
export const TAGGED: ReadonlySet<string> = new Set(TAG_WORDS);
const only = (o: object, keys: string[], what: string): void => { for (const k in o) if (!keys.includes(k)) throw new Error(`${what}: unknown key "${k}"`); };
const how = (h: string | undefined): void => { if (h !== undefined && !/^(melee|ranged|weapon|any)$/.test(h)) throw new Error(`Unknown kind of attack "${h}"`); };
const slot = (t: string): void => { if (!/^t\d$/.test(t)) throw new Error(`"${t}" is no chosen item: write 't0'`); };
/** Ways to rank targets that have a name (TargetSpec.rank, MultiSpec.pick, and op `strike`). Anything else is an expression about tgt. */
const RANKS: ReadonlySet<string> = new Set(['near', 'low', 'high', 'primary', 'engaged']);
const LIMITS: ReadonlySet<string> = new Set<Limit>(['act', 'turn', 'round', 'adventure', 'source', 'next', 'recharge', 'party']);
function limitOk(once: Limit | undefined, uses: unknown): void {
  if (once !== undefined && !LIMITS.has(once)) throw new Error(`unknown limit "${once}"`);
  if (uses !== undefined && (!once || once === 'source' || once === 'recharge')) throw new Error('"uses" needs a limit that can be counted');
}
/** The rule that an Aura or a trigger belongs to. Parts with `next` share one use, wherever they stand in it. */
export const nestOf = (path: string): string => path.replace(/(#(on|aura|act|react)\.[\w-]+)+$/, '');
/** Costs, and the Range, whose reductions can have a printed minimum. */
const FLOORS: ReadonlySet<QKey> = new Set<QKey>(['costAp', 'costNrg', 'costBlood', 'standCost', 'range']);
/** Checks, damage rolls, and mitigation: what a holder can decide about before the dice (Mod.may). */
export const CHECKS: readonly QKey[] = ['check', 'dodge', 'cast', 'checkAdv', 'castAdv', 'checkAuto', 'checkNat', 'critCast'];
export const ROLLS: readonly QKey[] = ['dmg', 'bonusDice', 'baseDice', 'dmgAdv', 'dieStep', 'setDie', 'critOn', 'rerollOnes', 'rerollLow', 'bumpDie', 'maxDie', 'dmgType', 'ignoreAv'];
export const SOAKS: readonly QKey[] = ['ad', 'av', 'shieldAv', 'reduce', 'immune', 'resist'];
const OPTIONAL: ReadonlySet<QKey> = new Set<QKey>([...CHECKS, ...ROLLS, ...SOAKS]);
/** What is used up when an attack or a Power ends, and when a Move ends. */
export const AIMS: readonly QKey[] = ['range', 'rangeSet', 'rangeMax', 'reach', 'reachPlus', 'ignoreCover', 'ignoreElev', 'noChain', 'noReflex', 'finalDmg'];
export const MOVES: readonly QKey[] = ['speed', 'speedMax', 'speedMin', 'speedHalve', 'noReflex', 'noProvoke', 'ignoreTerrain', 'ignoreHazard', 'moveThrough', 'jumpFree'];
/** Questions with a moment at which the answer is used up, so that `once` means something. */
const LIMITED: ReadonlySet<QKey> = new Set<QKey>([...OPTIONAL, ...AIMS, ...MOVES, 'checkDis', 'castDis', 'dmgDis', 'noAdv', 'noDis', 'noCrit', 'noExplode', 'ignoreResist', 'defAdv', 'defDis', 'defDmg', 'defCrit', 'defNoCrit', 'defAv', 'defAvMult', 'vulnerable', 'dropExplode', 'maxAd', 'costAp', 'costNrg', 'costBlood', 'standCost', 'stayHidden', 'condWard', 'maxAd', 'dropExplode', 'ignoreImmune', 'sureDmg', 'heal', 'defNoRider', 'reduceLoss']);
/** The words by which `noAdv` and `noDis` name a cause, for the names that the log prints. Anything else is its own word: 'push', 'trip', 'entangle'. */
export const CAUSES: Record<string, string> = { Cover: 'cover', 'higher elevation': 'elevation', 'Prone target': 'prone', 'Multiple Attacks': 'multiple', Blinded: 'blinded', Weakened: 'weakened', Frightened: 'frightened', 'Invisible target': 'invisible', Hidden: 'hidden', 'Deep Water': 'water', Sweep: 'sweep', 'Reflex Attack': 'reflex', Shaken: 'shaken', 'Monster of a higher Level': 'level', 'No access to this Power': 'access' };
const CAUSE_WORDS: ReadonlySet<string> = new Set([...Object.values(CAUSES), 'push', 'trip', 'entangle', 'all']);
/** Mods whose value is a name, not a number. */
export const NAMED: ReadonlySet<QKey> = new Set<QKey>(['resist', 'immune', 'vulnerable', 'condImmune', 'dmgType', 'ignoreResist', 'moveThrough', 'ignoreTerrain', 'ignoreHazard', 'priority', 'ignoreCover', 'noPower', 'climbFree', 'noUse', 'noGain', 'noAdv', 'noDis', 'canBlock', 'canParry', 'gearOff', 'ignoreBlind', 'hideAnywhere', 'noWeather', 'ignoreImmune', 'defNoRider', 'noLose']);
/** The words that a mod of this key takes as its type. */
const KINDS: Partial<Record<QKey, ReadonlySet<string>>> = { waive: new Set(['act', 'natural']), barred: new Set(['avoid']), forcedBy: new Set(['may']) };
/** Those of them that take only these words. */
const VALUES: Partial<Record<QKey, ReadonlySet<string>>> = { defNoRider: new Set(['all']), noLose: new Set(['ap', 'nrg']), noWeather: new Set(['all', 'ice', 'sand']), ignoreTerrain: new Set(['all', 'natural', 'weather', 'ice', 'rain', 'wind', 'water', 'shallow', 'slippery']), gearOff: new Set(['chest', 'shield', 'hands', 'weapons', 'armour']), ignoreBlind: new Set(['sight', 'dis', 'all']), hideAnywhere: new Set(['cover']) };

/** The one registry of the running program. Built by index.ts, or by tests. */
export let C: Content = new Content();
export const setContent = (c: Content): void => { C = c; };

// The registry: every rule, program, Power, and activated item, compiled from the effect files and found by path.
import { compile, dice, type DExpr, type Fn } from './expr.ts';
import { ABOUT, RESISTS, WHAT, checkWords } from './facts.ts';
import type { ActSpec, Commit, Cost, EffectFile, Hook, Limit, LootTable, Meta, Mod, Moment, Op, PowerPick, PowerSpec, QKey, ReactSpec, RuleSpec, TargetSpec, Trigger, Window } from './types.ts';
import type { Handler } from './core.ts';
import type { ECtx } from './expr.ts';
import { CAUSE, NEGATIVE, TAG } from './types.ts';
import { distance, parsePlace, parseWho } from './who.ts';

export interface CMod { q: QKey; path: string; name: string; if?: Fn; v: Fn | null; dice: DExpr | null; raw: string | number | undefined; type?: string; once?: Limit; /** Rule whose uses it shares when it has a limit. */ led: string; uses: Fn | null; min: Fn | null; may?: string; /** It adds to fixed damage too. */ fixed?: true; /** It waits for a damage instance, so a Total Miss leaves it. */ inst?: true; stack?: 'item' | 'slot' | 'none'; /** Its `if` speaks of a target, so it says nothing before there is one. */ aimed?: boolean; /** What the area does to whoever enters: it is a hazard to those whom one of these would answer (R-331). */ by?: CTrig[]; cells?: Fn; air?: true }
export interface CTrig { path: string; name: string; at: Hook; who: NonNullable<Trigger['who']>; within?: Fn; if?: Fn; once?: Limit; led: string; uses: Fn | null; may?: string; spec: Trigger; prog: string; /** It may end a movement (op `halt`). */ halts?: true; /** It speaks of the ground of an area, and not of the air above it (its `if` asks `treads`, R-327). */ ground?: true; /** It keeps somebody above 0 HP (op `survive`), which `noRise` stops. */ undying?: true; /** It harms or tests: would it do so now, as far as its own conditions tell? */ harm?: Fn }
export interface CReact { path: string; name: string; on: Window[]; spec: ReactSpec; if?: Fn; prog: string | null; rule: CRule; /** It would keep damage of the Source from somebody (3111). */ guards: boolean; /** What a commitment waits for. */ commit: { at: Moment[]; who?: NonNullable<Trigger['who']>; within?: Fn; if?: Fn } | null }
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
export interface CPower { id: string; spec: PowerSpec; prog: string; crit: string | null; emp: { prog: string | null }[]; react: CReact | null; /** Its `mods`. */ own: CRule | null; meta?: Meta }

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
  /** What some committed Reaction waits for, so that every other event passes by at no cost. */
  moments = new Set<string>();
  problems: string[] = [];

  name(id: string): string { return this.names.get(id) ?? this.rules.get(id)?.name ?? id; }
  /** An item by its full name: 'Elven Rapier', and not 'Rapier', so that two of a kind can be told apart. */
  title(it: { e: string; name?: string; qual?: readonly string[] }): string { return it.name ?? [...(it.qual ?? []), it.e].map((x) => this.name(x)).join(' '); }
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
    if (path === ent && path.startsWith('hero.') && this.names.size && !this.names.has(path)) throw new Error('no printed Hero has this id');
    this.rules.set(path, r);
    for (const k of spec.tags ?? []) word(k, RULE_TAGS, 'tags');
    // A Size is changed at one moment, which finds room for it (633), so only a grant or an attached rule can hold it.
    if (spec.mods?.some((m) => m.q === 'size') && (path === ent ? /^(sa|mon|itm|wpn|arm|shd|qual|trait|inj|wea|cav)\./.test(ent) : /#aura\.\d+$/.test(path))) throw new Error('size: only the op grant can change a Size (633)');
    for (const m of spec.mods ?? []) (r.mods[m.q] ??= []).push(this.mod(m, path, name));
    (spec.on ?? []).forEach((t, i) => r.on.push(this.trig(t, `${path}#on.${i}`, ent, name)));
    // R-331: an area that does something to the ground, or that harms or tests whoever enters it, is a hazard to those whom it would answer (1405, 7698). So is the ground within that distance of an object that waits for whoever comes near. `barred` in move.ts asks.
    const by = path.includes('#aura.') ? [] : r.on.filter((t) => (t.ground && !t.at.startsWith('act')) || ((t.at === 'enters' || t.at === 'moveStep') && t.harm));
    if (by.length && !r.mods.barred) r.mods.barred = [{ q: 'barred', type: 'hazard', path, name, by, v: null, dice: null, raw: undefined, led: path, uses: null, min: null }];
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
    // Words that no expression has, for keys whose values are otherwise numbers.
    const text = (m.q === 'rerollOnes' && m.v === 'all') || m.q === 'powerWall' || typeof m.v === 'string' && /^[a-zA-Z](-?[a-zA-Z ])*$/.test(m.v) && !/^(STR|DEX|INT|SPI|LVL)$/.test(m.v) && NAMED.has(m.q);
    return { q: m.q, path, name, if: m.if ? compile(m.if) : undefined, v: m.v === undefined || text || isDice ? null : compile(m.v), dice: isDice ? dice(m.v!) : null, raw: m.v, type: m.type, once: m.once, led: m.once === 'next' ? nestOf(path) : path, uses: m.uses === undefined ? null : compile(m.uses), min: m.min === undefined ? null : compile(m.min), ...(m.may ? { may: m.may } : {}), ...(m.fixed ? { fixed: true as const } : {}), ...(m.inst ? { inst: true as const } : {}), ...(m.cells ? { cells: compile(m.cells) } : {}), ...(m.air ? { air: true as const } : {}), stack: m.stack, ...(m.if && /\btgt\b/.test(m.if) ? { aimed: true } : {}) };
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
    if (m.once && !LIMITED.has(m.q) && !(m.q === 'custom' && /'init(Adv|Twice|Skip)'/.test(m.if ?? ''))) throw new Error(`"once" means nothing for ${m.q}`);
    if ((m.q === 'noAdv' || m.q === 'noDis') && m.v !== undefined) for (const w of String(m.v).split(' ')) if (!CAUSE_WORDS.has(w)) throw new Error(`${m.q}: "${w}" is no cause`);
    if (m.q === 'powerWall') { if (m.v === undefined || m.if) throw new Error('powerWall: v is a list of Tiers, and it has no "if"'); tiersOk(String(m.v)); }
    if ((m.cells !== undefined || m.air !== undefined) && (m.q !== 'barred' || m.type !== 'hazard')) throw new Error('cells and air belong to barred with type hazard');
    if (m.once === 'recharge') throw new Error('Recharge is for triggers and abilities');
    if (m.min !== undefined && !FLOORS.has(m.q)) throw new Error(`"min" means nothing for ${m.q}`);
    if (m.may !== undefined && !OPTIONAL.has(m.q)) throw new Error(`"may" means nothing for ${m.q}`);
    if (m.fixed !== undefined && (m.q !== 'dmg' || m.may !== undefined)) throw new Error('"fixed" belongs to dmg without "may"');
    if (m.q === 'size' && m.if) throw new Error('size holds as long as its grant: put the condition on the op that grants the rule');
    if ((m.q === 'noSpace' || m.q === 'noEngage') && (m.if || m.v !== undefined)) throw new Error(`${m.q} holds always: it has no "if" and no "v"`);
    if (m.q === 'gearOff' && (m.if || m.v === undefined)) throw new Error('gearOff names the equipment, and has no "if": put the condition on the op that grants the rule');
    if (m.q === 'steer' && m.v === undefined) throw new Error('steer says what the maker decides: path, targets, attacks');
    if (ZONAL.has(m.q) && (m.v !== undefined || m.type !== undefined)) throw new Error(`${m.q} takes no "v" and no "type": its "if" says for whom`);
    if (VALUES[m.q] && m.v !== undefined) checkWords(String(m.v), VALUES[m.q]!, m.q);
    if (KINDS[m.q] && m.type !== undefined) checkWords(m.type, KINDS[m.q]!, `type of ${m.q}`);
    if (m.q === 'leash') { if (m.v === undefined) throw new Error('leash: v is the distance in inches'); if (m.type !== undefined && !/^v:\w+$/.test(m.type)) parsePlace(m.type); }
    if (m.once) this.limited.add(m.q);
    if (m.may) this.optional.add(m.q);
  }
  private trig(t: Trigger, path: string, ent: string, name: string): CTrig {
    limitOk(t.once, t.uses); this.cost(t.cost); word(t.at, HOOKS, 'at');
    this.addProg(`${path}.do`, ent, t.do);
    if (t.at !== 'checkRolled' && holds(t.do, 'reroll')) throw new Error('op reroll belongs in the hook checkRolled, or in a Reaction to a Check');
    if (!/^(enters|leaves|moveStart|moveStep)$/.test(t.at) && holds(t.do, 'halt')) throw new Error('op halt belongs in the hooks enters, leaves, moveStart, and moveStep');
    if (t.inside !== undefined && (t.at !== 'enters' || t.inside !== true)) throw new Error('inside is true, in the hook enters, or left out');
    if (t.at !== 'checkFailed' && holds(t.do, 'pardon')) throw new Error('op pardon belongs in the hook checkFailed');
    if (t.at !== 'incoming' && holds(t.do, 'mitigate')) throw new Error('op mitigate belongs in the hook incoming');
    if (t.at !== 'aimed' && holds(t.do, 'spare')) throw new Error('op spare belongs in the hook aimed, or in a Reaction');
    if (t.after && /^(zeroBefore|incoming|checkRolled|checkFailed|aimed|attackDeclared)$/.test(t.at)) throw new Error(`after: ${t.at} is answered at once or not at all`);
    const c: CTrig = { path, name, at: t.at, who: t.who ?? 'self', within: t.within === undefined ? undefined : distance(t.within), if: t.if ? compile(t.if) : undefined, ...(/\btreads\b/.test(t.if ?? '') ? { ground: true as const } : {}), once: t.once, led: t.once === 'next' ? nestOf(path) : path, uses: t.uses === undefined ? null : compile(t.uses), may: t.may, spec: t, prog: `${path}.do`, ...(holds(t.do, 'halt') ? { halts: true as const } : {}), ...((h) => (h ? { harm: h } : {}))(t.at === 'enters' || t.at === 'moveStep' ? harmOf(t.do) : null), ...(holds(t.do, 'survive') ? { undying: true as const } : {}) };
    this.trigs.set(path, c);
    return c;
  }
  /** An expression for the Power, or the id of one, which has to exist. */
  private powerPick(x: PowerPick): void {
    if (x.p !== undefined) { compile(x.p); const id = /^'(.*)'$/.exec(x.p)?.[1]; if (id && this.names.size && !this.names.has(id)) throw new Error(`no Power is called "${id}"`); }
    if (x.with !== undefined) compile(x.with);
    if (x.empower !== undefined && x.empower !== true) throw new Error('empower is true, or left out');
  }
  addAct(path: string, ent: string, a: ActSpec): CAct {
    if (a.power) { only(a.power, ['p', 'with', 'empower'], 'power'); this.powerPick(a.power); if (a.do.length || a.target || a.opts || a.interact || a.for) throw new Error('power: the button does what the Power does, so the act has no do, target, or opts of its own'); }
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
  addReact(path: string, ent: string, a: ReactSpec, rule: CRule | null, more: (Op[] | undefined)[] = []): CReact {
    limitOk(a.limit, undefined); this.cost(a.cost, true);
    only(a, REACT_KEYS, 'Reaction');
    const on = a.on === undefined ? [] : Array.isArray(a.on) ? a.on : [a.on], e = a.effect;
    for (const w of on) word(w, WINDOWS, 'on');
    if (new Set(on).size !== on.length || (!on.length && !a.with)) throw new Error('on: name each window once, and one at least');
    word(a.with, ['dodge', 'parry', 'block'], 'with');
    if (a.with && (on.length || a.commit || a.after || a.protects || a.target || a.power || (e && (e.k !== 'reroll' || a.with !== 'dodge')))) throw new Error('with: it goes with a core Reaction, so it has no window, protects, commit, after, or target, and only a Dodge has the effect "reroll"');
    word(a.protects, ['self', 'tgt', 'choose', 'watch', 'none'], 'protects'); word(a.who, ['ally', 'allyOrSelf', 'self', 'enemy', 'any'], 'who');
    word(a.bars, ['tgt'], 'bars');
    if (a.bars && !/^(tgt|choose|watch)$/.test(a.protects ?? '')) throw new Error("bars: 'tgt' needs somebody that it protects or watches");
    if (a.do) this.addProg(`${path}.do`, ent, a.do);
    this.targets(a.target, a.do);
    if (e?.k === 'reduce') { only(e, ['k', 'roll', 'types', 'for', 'who'], 'reduce'); word(e.for, ['tgt', 'area'], 'for'); if (e.roll !== 'all') dice(e.roll); if (e.who !== undefined) { if (e.for !== 'area') throw new Error("reduce: who belongs to for: 'area'"); parseWho(e.who); } }
    if (e?.k === 'redirect') { only(e, ['k', 'to', 'legal'], 'redirect'); if (e.legal && e.to !== 'self') throw new Error("redirect: legal belongs to to: 'self'"); }
    const k: Commit | undefined = a.commit === undefined ? undefined : typeof a.commit === 'string' ? { at: a.commit } : a.commit, at = k ? (Array.isArray(k.at) ? k.at : [k.at]) : [];
    if (k) { only(k, ['at', 'who', 'within', 'if'], 'commit'); for (const m of at) { word(m, MOMENTS, 'commit'); this.moments.add(m); } if (!at.length) throw new Error('commit: it waits for nothing'); word(k.who, ['self', 'ally', 'enemy', 'any', 'allyOrSelf'], 'commit.who'); if (k.within !== undefined && (k.who ?? 'self') === 'self') throw new Error('commit: within needs who'); }
    const c: CReact = { path, name: a.name ?? rule?.name ?? this.names.get(ent) ?? a.id, on, commit: k ? { at, ...(k.who ? { who: k.who } : {}), ...(k.within === undefined ? {} : { within: distance(k.within) }), ...(k.if ? { if: compile(k.if) } : {}) } : null, guards: GUARDS.has(e?.k ?? '') || [a.do, ...more].some((o) => holds(o, 'survive') || (!k && !a.after && STOPS.some((x) => holds(o, x)))), spec: a, if: a.if ? compile(a.if) : undefined, prog: a.do ? `${path}.do` : null, rule: rule ?? ({ path, ent, name: this.names.get(ent) ?? ent, key: path, spec: {}, mods: {}, on: [], acts: [], reacts: [], aura: [], next: false } as CRule) };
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
    word(p.limit, ['act', 'round', 'adventure'], 'limit');
    for (const k in p.blood ?? {}) if (k !== 'add' && k !== 'always') throw new Error(`unknown key "${k}" in blood`);
    if (p.blood?.add !== undefined) compile(p.blood.add);
    if (Array.isArray(p.crit)) this.addProg(`${id}#crit`, id, p.crit);
    const emp = (p.emp ?? []).map((e, i) => { this.targets(e.target); for (const k in e.set ?? {}) compile(e.set![k]); if (e.do) this.addProg(`${id}#emp.${i}`, id, e.do); return { prog: e.do ? `${id}#emp.${i}` : null }; });
    const react = p.react ? this.addReact(`${id}#react`, id, { ...p.react, id: 'power', cost: {}, power: id } as ReactSpec, null, [p.do, ...(p.emp ?? []).map((e) => e.do)]) : null;
    for (const m of p.mods ?? []) if (!OF_POWER.has(m.q) || m.once || m.may) throw new Error(`mods of a Power: ${m.q} is not asked about one Power, or has a limit. Known are ${[...OF_POWER].join(' ')}`);
    this.powers.set(id, { id, spec: p, prog: `${id}#do`, crit: Array.isArray(p.crit) ? `${id}#crit` : null, emp, react, own: p.mods ? this.addRule(`${id}#mods`, id, { mods: p.mods }) : null, meta: p.meta });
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
        if (o.terrain) { only(o.terrain, ['type', 'tags', 'h', 'powerWall'], 'terrain of an object'); tiersOk(o.terrain.powerWall); words(o.terrain.tags, TAG, 'terrain'); word(o.terrain.type, ['0', '1', '2', '3'], 'type'); }
        for (const t of o.tags ?? []) checkWords(t, ABOUT, 'tags');
        return;
      }
      case 'tally': if (!o.key) throw new Error('tally: it needs a key'); if (o.n !== undefined && o.to !== undefined) throw new Error('tally: "n" adds and "to" sets, so write one of them'); for (const v of [o.min, o.max]) if (v !== undefined) compile(v); if (o.to !== undefined) dice(o.to); perOk(o.per); return;
      case 'claim': perOk(o.per); return;
      case 'party': if (!['winner', 'loser', 'each'].includes(o.side)) compile(o.side); return;
      case 'arrive':
        place(o.at); place(o.near);
        if ([o.group, o.units, o.random].filter((y) => y !== undefined).length !== 1) throw new Error('arrive: it brings a group that waits, or units, or a random encounter');
        if (typeof o.random === 'object') { only(o.random, ['maxLvl', 'types'], 'random'); if (o.random.maxLvl !== undefined) compile(o.random.maxLvl); }
        if (o.else && !o.random) throw new Error('arrive: "else" belongs to a random encounter');
        if (o.npc !== undefined && o.npc !== true) word(o.npc, ['prey'], 'arrive.npc');
        if (o.npc) { if (!o.units) throw new Error('arrive: npc needs units'); for (const k of ['awake', 'hostile', 'cap', 'total', 'cv', 'ready'] as const) if (o[k] !== undefined) throw new Error(`arrive: "${k}" belongs to Monsters, not to an npc`); }
        if (o.worth !== undefined) { if (!o.npc) throw new Error('arrive: worth belongs to an npc'); compile(o.worth); }
        if (o.rule !== undefined && (o.npc || o.group !== undefined)) throw new Error('arrive: "rule" belongs to Monsters that an event sends');
        if (o.total !== undefined) compile(o.total);
        for (const u of o.units ?? []) { only(u, ['m', 'n'], 'units'); if (u.n !== undefined) dice(u.n); }
        if ((o.mid || o.free || o.near) && !/^edge:/.test(o.at ?? '')) throw new Error('arrive: mid, free, and near belong to an edge');
        if (o.cap !== undefined) compile(o.cap);
        if (o.rim && (o.npc || o.group !== undefined || o.within !== undefined)) throw new Error('arrive: rim is for Monsters that an event sends, without within');
        if (o.within === 'adj') { if (/^edge:/.test(o.at ?? '') || o.group !== undefined || o.npc) throw new Error('arrive: "adj" is for Monsters beside a combatant, an object, or a square'); }
        word(o.hostile, HOSTILE, 'arrive.hostile');
        return;
      case 'wake': if (o.maxLvl !== undefined) compile(o.maxLvl); return;
      case 'hostile': word(o.to, HOSTILE, 'hostile.to'); word(o.spare, ['party', 'rival'], 'hostile.spare'); return;
      case 'control': word(o.to, ['party', 'rival'], 'control.to'); if (o.ap !== undefined) compile(o.ap);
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
      if ((o.op === 'grant' || o.op === 'zone' || o.op === 'coat' || o.op === 'weather' || o.op === 'remove' || o.op === 'form') && o.rule !== undefined && typeof o.rule !== 'string') this.addRule(`${p}.rule`, ent, o.rule);
      if ((o.op === 'zone' || o.op === 'weather') && typeof o.rule === 'object' && o.rule.mods?.some((m) => m.q === 'size')) throw new Error('size: only the op grant can change a Size (633)');
      if (o.op === 'grant' && o.rule !== undefined && typeof o.rule !== 'string') for (const m of o.rule.mods ?? []) if (ZONAL.has(m.q)) throw new Error(`grant: ${m.q} belongs in the rule of a zone`);
      if (o.op === 'grant' && o.weapon !== undefined && o.weapon !== 'choose') slot(o.weapon);
      if (o.op === 'coat') { slot(o.item); if (o.until && o.until !== 'roundEnd' && o.until !== 'adventure') throw new Error(`coat: until "${String(o.until)}"`); if (o.uses !== undefined) compile(o.uses); }
      if ((o.op === 'slide' || o.op === 'push' || o.op === 'pull' || o.op === 'shift' || o.op === 'move') && o.dir !== undefined && !(o.op === 'slide' ? ['choose', 'random', 'last'] : o.op === 'push' || o.op === 'pull' ? ['random', 'last'] : ['random']).includes(o.dir)) compile(o.dir);
      if ((o.op === 'grant' || o.op === 'zone') && o.crit !== undefined && (o.crit as unknown !== true || o.rule === undefined || (typeof o.rule !== 'string' && !JSON.stringify(o.rule).includes('"op":"damage"')))) throw new Error(`${o.op}: crit is true, or left out, and its rule deals damage`);
      if (o.op === 'damage' && o.fixed && [o.roll, ...(o.also ?? []).map((a) => a.roll)].some((n) => dice(n).dice.length)) throw new Error('damage: a fixed amount has no dice');
      if (HOWS[o.op]) only(o, HOWS[o.op]!, o.op);
      if ((o.op === 'slide' || o.op === 'push' || o.op === 'pull') && [o.from, o.dir, o.op === 'slide' ? o.toward : undefined].filter((y) => y !== undefined).length > 1) throw new Error(`${o.op}: from, dir, and toward each name a direction`);
      if (o.op === 'slide' && o.clear !== undefined && (o.clear !== true || o.toward === undefined)) throw new Error('slide: clear is true, and belongs to toward');
      if (o.op === 'attack') { if (o.free !== undefined && o.free !== true) throw new Error('attack: free is true, or left out'); how(o.how); if (o.with) compile(o.with); }
      if (o.op === 'remove') { word(o.how, REMOVE, 'remove.how'); if (o.rule !== undefined && o.how !== 'swallowed' && o.how !== 'burrowed') throw new Error(`remove: a rule belongs to swallowed and burrowed`); }
      if (o.op === 'ring') word(o.kind, ['bell', 'chime'], 'ring.kind');
      if (o.op === 'lose') { word(o.sure, ['true', 'false', 'reduce'], 'lose.sure'); if (o.ent !== undefined && this.names.size && !this.names.has(o.ent)) throw new Error(`lose.ent: "${o.ent}" is no printed entry`); }
      if (o.op === 'mitigate') { if (!/#on\.\d+\.do/.test(path)) throw new Error('op mitigate belongs in the hook incoming'); if (o.n !== 'all') dice(o.n); }
      if (o.op === 'check') { if (o.against !== undefined) checkWords(o.against, RESISTS, 'against'); if (o.about !== undefined) checkWords(o.about, ABOUT, 'about'); if (typeof o.tn === 'string') compile(o.tn); }
      if (THINGS[o.op]) { only(o, THINGS[o.op]!, o.op); this.thing(o, p, ent); }
      if (GROUND[o.op]) { only(o, GROUND[o.op]!, o.op); ground(o, x); if (x.shape) this.targets([{ t: 'area', shape: x.shape }]); }
      if (typeof x.until === 'string') { untilOk(x.until); if (x.until === 'lasting' && o.op !== 'grant') throw new Error(`${o.op}: only a granted rule is lasting`); }
      if ((o.op === 'teleport' || o.op === 'place') && o.where) compile(o.where);
      if (o.op === 'secret' && !o.title) throw new Error('secret: it needs a title');
      if (o.op === 'pickUnits' || o.op === 'pickSquare' || o.op === 'pickArea') this.targets([o.from], undefined, true);
      if ((o.op === 'ap' || o.op === 'nrg' || o.op === 'luck') && (o.until ?? o.for) !== undefined) { if (o.op !== 'ap' || !o.until) throw new Error(`${o.op}: only AP that end at a moment have "until" and "for"`); for (const k of o.for?.split(' ') ?? []) word(k, SPENDS, 'for'); }
      if (o.op === 'each') { if (o.share !== undefined && !o.own) throw new Error('each: "share" belongs to separate effects, with own: true'); if (typeof o.share === 'string') compile(o.share); }
      if (o.op === 'cast') this.powerPick(o);
      if (o.op === 'dispel') { dispelOk(o.of); if (o.to === undefined && o.within === undefined) throw new Error('dispel: name the holders with "to", or a distance with "within"'); if (o.with) compile(o.with); }
      if (o.op === 'uncond' && o.of) compile(o.of);
      if ((o.op === 'attack' || o.op === 'strike' || o.op === 'cast') && o.mods) this.addRule(`${p}.rule`, ent, { mods: o.mods });
      if (x.if) compile(x.if);
      for (const k of ['within', 'pass']) if (typeof x[k] === 'string' && !(o.op === 'arrive' && x[k] === 'adj')) compile(x[k]);
      if (o.op === 'strike') { if (o.pick && !RANKS.has(o.pick)) compile(o.pick); if (o.prefer) compile(o.prefer); }
      for (const k of ['adv', 'dis', 'half']) if (typeof x[k] === 'string') compile(x[k]);
      if (typeof x.roll === 'string' && !(o.op === 'extra' && x.roll === 'baseDie')) dice(x.roll);
      for (const a of x.also ?? []) dice(a.roll);
      for (const k of ['d', 'n', 'r', 'range', 'count', 'ap', 'nrg']) if (typeof x[k] === 'string' && o.op !== 'mitigate') { if (o.op === 'ap' || o.op === 'nrg' || o.op === 'luck' || o.op === 'coins' || o.op === 'object' || o.op === 'tally') dice(x[k]); else compile(x[k]); }
      for (const k in x.v && typeof x.v === 'object' ? x.v : {}) dice(x.v[k]);
      if (o.op === 'set') dice(o.v);
      if (o.op === 'cv') compile(o.v);
      if (o.op === 'treasure') { if (o.table !== undefined) word(o.table, TABLES, 'treasure.table'); if (o.tier !== undefined) compile(o.tier); }
      if (o.op === 'coins' && o.carried && o.banked) throw new Error('coins: they are carried, or banked');
      if (o.op === 'item' && o.take && (o.carried || o.qual || o.plus)) throw new Error('item: "take" names the entry alone');
      if (o.op === 'attack' && o.pick !== undefined) word(o.pick, ['random'], 'attack.pick');
      if (o.op === 'form') {
        if (typeof o.of !== 'string') { for (const k in o.of) word(k, ['tag', 'lvl'], 'form.of'); if (!o.of.tag || !(o.of.lvl > 0)) throw new Error('form: `of` is an id, or a tag and the highest LVL'); compile(`it.tag('${o.of.tag}')`); }
        for (const a of o.ab ?? []) word(a, ['STR', 'DEX', 'INT', 'SPI'], 'form.ab');
        if (o.dice !== undefined) compile(o.dice);
      }
      if (o.op === 'approach' && o.full && !o.line) throw new Error('approach: full needs line');
      if (o.op === 'raise') { if (o.hp === undefined || o.wounds === undefined) throw new Error('raise: needs hp and wounds'); compile(o.hp); compile(o.wounds); }
    });
  }
}
/** Arguments of an op that name combatants, and those that may name a place as well. */
const WHOM: Partial<Record<Op['op'], { who?: string[]; place?: string[]; /** Words of its own. */ own?: string[] }>> = {
  push: { who: ['to'], place: ['from'] }, pull: { who: ['to'], place: ['from'] }, slide: { who: ['to'], place: ['from', 'toward'] },
  shift: { who: ['who'], place: ['toward', 'away'] }, move: { who: ['who'], place: ['toward', 'away'] },
  teleport: { who: ['who'], place: ['of', 'to'] }, attack: { who: ['who', 'at'], own: ['choose'] }, summon: { place: ['at'], own: ['choose', 'near'] },
  wake: { who: ['who'], place: ['at'], own: ['all', 'group', 'nearest'] }, approach: { place: ['to'], own: ['guard', 'edge', 'cover'] }, strike: { who: ['at'] }, each: { who: ['of'] },
  escort: { who: ['who', 'with'] }, mount: { who: ['who', 'on'] }, tally: { who: ['who'] }, back: { who: ['who'], place: ['at'] }, place: { who: ['who'], place: ['at'] },
};
for (const k of ['damage', 'extra', 'lose', 'heal', 'thp', 'cond', 'uncond', 'grant', 'coat', 'revoke', 'ap', 'nrg', 'luck', 'treasure', 'item', 'survive', 'nowound', 'shake', 'wound', 'cv', 'raise', 'form'] as const) WHOM[k] = { who: ['to'] };
WHOM.hostile = { who: ['who'] }; WHOM.control = { who: ['who'] };
for (const k of ['grant', 'revoke'] as const) WHOM[k]!.own = ['party', 'rival', 'scenario'];
for (const k of ['check', 'halt', 'divert', 'remove', 'choose', 'may', 'pickUnits', 'pickSquare', 'pickArea', 'endAct', 'extraAct', 'hide', 'still', 'spare'] as const) WHOM[k] = { who: ['who'] };
WHOM.cast = { who: ['who'] }; WHOM.spring = { place: ['at'] }; WHOM.dispel = { who: ['to'] };
/** Refuses a word for somebody or some place that nobody knows, before it is ever asked. */
function whom(o: Op, x: any): void {
  const w = WHOM[o.op], read = (k: string, f: (t: string) => unknown): void => { const t = x[k]; if (typeof t !== 'string' || w!.own?.includes(t) || (o.op === 'wake' && t.startsWith('group:'))) return; try { f(t); } catch (e) { throw new Error(`${o.op}.${k}: ${(e as Error).message}`); } };
  if (!w) return;
  for (const k of w.who ?? []) read(k, parseWho);
  for (const k of w.place ?? []) read(k, parsePlace);
  if (o.op === 'teleport' && o.near && o.near[0] !== 'there') { parsePlace(o.near[0]); }
  if ((o.op === 'shift' || o.op === 'move') && o.steps !== undefined) { if (o.steps !== true || o.straight || o.dir !== undefined || !o.toward === !o.away) throw new Error(`${o.op}: steps is true or left out. It needs toward or away, and a straight way or one with a dir has it already`); }
  if (o.op === 'mount' && (o.off ? o.on !== undefined || o.h !== undefined : o.on === undefined || o.h === undefined)) throw new Error('mount: it needs on and h, or else off: true alone');
  if (o.op === 'summon') word(o.act, ['true', 'false', 'nextRound'], 'summon.act');
  if (o.op === 'summon' && o.within !== undefined) { compile(o.within); if (!o.at || o.at === 'choose' || o.at === 'near') throw new Error('summon: within is measured from a place'); }
}
/** The keys of a TargetSpec. */
const AIM = ['t', 'n', 'upTo', 'due', 'who', 'range', 'los', 'if', 'near', 'distinct', 'together', 'chain', 'empty', 'apart', 'clear', 'path', 'air', 'shape', 'hits', 'unseen', 'attack', 'label', 'rank', 'prefer'];
/** Is such an op among these, outside the rules that they grant? */
const holds = (x: unknown, op: string): boolean => Array.isArray(x) ? x.some((y) => holds(y, op)) : !!x && typeof x === 'object' && ((x as { op?: string }).op === op || Object.keys(x).some((k) => k !== 'rule' && holds((x as Record<string, unknown>)[k], op)));
/** Does this program harm or test somebody, or give them a negative condition? The answer asks its conditions, except those about what only the program itself finds out (`n(...)`). Null: never. */
function harmOf(l: readonly Op[]): Fn | null {
  const out: Fn[] = [];
  const when = (e: string | undefined, f: Fn, not = false): Fn => { if (!e || /\bn\(|\$/.test(e)) return f; const g = compile(e); return (c) => !!g(c) !== not && f(c); };
  for (const o of l) {
    if (o.op === 'if') { const a = harmOf(o.then), b = o.else ? harmOf(o.else) : null; if (a) out.push(when(o.if, a)); if (b) out.push(when(o.if, b, true)); }
    else if (o.op === 'damage' || o.op === 'check' || (o.op === 'cond' && NEGATIVE.has(o.c as never))) out.push(when(o.if, () => true));
    else if (o.op === 'custom' && o.harm) out.push(() => true);
  }
  return out.length ? (c) => out.some((f) => f(c)) : null;
}
/** Does the user of these ops teleport to the square of that choice? */
const jumpsTo = (x: unknown, to: string): boolean => Array.isArray(x) ? x.some((y) => jumpsTo(y, to)) : !!x && typeof x === 'object' && (((x as { op?: string }).op === 'teleport' && (x as { who?: string }).who === 'self' && (x as { to?: string }).to === to) || Object.values(x).some((y) => jumpsTo(y, to)));
const OPT = ['id', 'label', 'if', 'limit'], HOW = ['how', 'with'];
/** The keys of each op that moves somebody. */
const TABLES: readonly LootTable[] = ['potions', 'poisons', 'scrolls', 'arcane-scrolls', 'divine-scrolls', 'special-items', 'special-weapons', 'special-armour-and-shields', 'enhanced-weapon-table', 'enhanced-armour-table', 'enhanced-shield-table'];
const HOWS: Partial<Record<Op['op'], string[]>> = {
  coins: ['op', 'to', 'n', 'why', 'banked', 'kind', 'carried', 'if'],
  treasure: ['op', 'tier', 'mode', 'n', 'table', 'to', 'carried', 'banked', 'if'],
  item: ['op', 'to', 'e', 'n', 'take', 'qual', 'plus', 'carried', 'if'],
  place: ['op', 'who', 'at', 'where', 'if'],
  push: ['op', 'to', 'd', 'dir', 'from', 'upTo', 'if', 'collide'], pull: ['op', 'to', 'd', 'dir', 'from', 'upTo', 'if', 'collide'], slide: ['op', 'to', 'd', 'dir', 'from', 'toward', 'clear', 'upTo', 'if', 'collide'],
  shift: ['op', 'who', 'd', 'may', 'if', 'free', 'toward', 'away', 'noReflex', 'straight', 'steps', 'must', 'through', 'clear', 'dir', 'steer'], move: ['op', 'who', 'd', 'may', 'if', 'free', 'toward', 'away', 'noReflex', 'straight', 'steps', 'must', 'through', 'clear', 'dir', 'steer'],
  each: ['op', 'of', 'do', 'if', 'own', 'share'], spring: ['op', 'at', 'r', 'as', 'if'],
  cast: ['op', 'who', 'p', 'with', 'empower', 'ap', 'nrg', 'may', 'tag', 'mods', 'if'], dispel: ['op', 'of', 'to', 'within', 'los', 'zones', 'n', 'all', 'may', 'bonus', 'with', 'if'],
  halt: ['op', 'who', 'back', 'if'], ring: ['op', 'kind', 'if'], back: ['op', 'who', 'at', 'if'], remove: ['op', 'who', 'how', 'rule', 'v', 'until', 'if'], nowound: ['op', 'to', 'injury', 'if'],
  survive: ['op', 'to', 'hp', 'then', 'if'], later: ['op', 'do', 'if'], cancel: ['op', 'if'], spare: ['op', 'who', 'if'], secret: ['op', 'title', 'do', 'if'],
  lose: ['op', 'to', 'roll', 'if', 'as', 'sure', 'ent'], thp: ['op', 'to', 'n', 'set', 'if'], mitigate: ['op', 'n', 'if'], wound: ['op', 'to', 'n', 'if'], cv: ['op', 'to', 'v', 'if'], raise: ['op', 'to', 'hp', 'wounds', 'if'], form: ['op', 'to', 'of', 'ab', 'dice', 'rule', 'v', 'until', 'if'],
};
/** Every hook, for the check that a rule waits for something that comes. */
const HOOKS = Object.keys({
  roundStart: 1, roundEnd: 1, monsterPhaseStart: 1, monsterPhaseEnd: 1, partyPhaseStart: 1, partyPhaseEnd: 1, actStart: 1, actEnd: 1, battleStart: 1, battleEnd: 1,
  attackDeclared: 1, attackRolled: 1, attackCrit: 1, attackMissed: 1, attackDamaged: 1, attackDone: 1, attackHit: 1, damaged: 1, dealtDamage: 1, lostHp: 1, healed: 1, defeats: 1, zeroBefore: 1, zeroAfter: 1, wounded: 1, died: 1, incoming: 1,
  checkRolled: 1, checkFailed: 1, checkPassed: 1, checkCrit: 1, castDeclared: 1, castDone: 1, castFailed: 1, critCast: 1, bloodPrice: 1, moveStart: 1, moveStep: 1, moveEnd: 1, enters: 1, leaves: 1, forcedEnd: 1, collided: 1, fell: 1, teleported: 1,
  condGained: 1, condEnded: 1, hiddenLost: 1, dodged: 1, blocked: 1, parried: 1, reactionUsed: 1, apSpent: 1, interacted: 1, pickedUp: 1, dropped: 1, claimed: 1, extracted: 1, itemUsed: 1, scrollRead: 1, woke: 1, summoned: 1, placed: 1,
  attached: 1, removed: 1, resolved: 1, actionDone: 1, destroyed: 1, tally: 1, venomed: 1, aimed: 1, abilityUsed: 1, rung: 1, treasure: 1, resized: 1,
} satisfies Record<Hook, 1>);
const MOMENTS = [...HOOKS, 'baseOne', 'force', 'check'];
const WINDOWS = Object.keys({ redirect: 1, declare: 1, cast: 1, resolve: 1, leave: 1, shift: 1, left: 1, enter: 1, step: 1, stop: 1, check: 1, blood: 1, loss: 1, fall: 1, use: 1, actStart: 1, actEnd: 1 } satisfies Record<Window, 1>);
/** What keeps damage from somebody: effects of a Reaction, and ops of its program that take effect before the damage does. */
const GUARDS: ReadonlySet<string> = new Set(['cancel', 'redirect', 'reduce', 'dodge', 'block', 'parry']), STOPS = ['cancel', 'divert', 'spare', 'teleport', 'shift', 'move'];
const REACT_KEYS = ['id', 'name', 'on', 'with', 'cost', 'limit', 'if', 'protects', 'who', 'commit', 'bars', 'effect', 'do', 'after', 'target', 'power'];
const REMOVE = ['banished', 'gone', 'defeated', 'dead', 'escaped', 'swallowed', 'burrowed'];
/** Words of the op `object`: what it does, and what an object is made of (ObjMake). */
const OBJECT = {
  how: ['place', 'set', 'remove', 'take', 'drop', 'move', 'reveal', 'use', 'mend', 'break'],
  make: ['rule', 'bear', 'carry', 'cv', 'hp', 'av', 'broken', 'single', 'light', 'terrain', 'pass', 'tags', 'x', 'kind', 'name', 'key'],
};
const DAMAGE: ReadonlySet<string> = new Set(['acid', 'arcane', 'blunt', 'fire', 'holy', 'ice', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'slashing']);
/** The keys of the ops about objects, counts, and parties. */
const THINGS: Partial<Record<Op['op'], string[]>> = {
  wake: ['op', 'who', 'r', 'at', 'maxLvl', 'as', 'else', 'if'],
  object: ['op', 'how', 'of', ...OBJECT.make, 'at', 'each', 'item', 'to', 'n', 'until', 'as', 'if'],
  tally: ['op', 'key', 'who', 'n', 'to', 'min', 'max', 'per', 'as', 'if'], claim: ['op', 'key', 'per', 'do', 'else', 'if'], escort: ['op', 'who', 'with', 'if'], mount: ['op', 'who', 'on', 'h', 'off', 'if'],
  arrive: ['op', 'npc', 'worth', 'group', 'units', 'random', 'total', 'cv', 'ready', 'else', 'at', 'near', 'mid', 'free', 'within', 'rim', 'rule', 'name', 'key', 'awake', 'hostile', 'cap', 'as', 'if'], hostile: ['op', 'who', 'to', 'spare', 'if'], control: ['op', 'who', 'to', 'ap', 'off', 'if'], party: ['op', 'side', 'do', 'else', 'if'], still: ['op', 'who', 'off', 'if'],
};
const HOSTILE = ['all', 'parties', 'party', 'rival', 'none'];
/** For whom a tally, a claim, or a limit counts (object.ts). */
export const PER: ReadonlySet<string> = new Set(['unit', 'party', 'rival', 'object', 'round']);
const perOk = (t: string | undefined): void => { for (const w of t?.split(' ') ?? []) if (!PER.has(w)) throw new Error(`per: unknown word "${w}". It is one of: ${[...PER].join(' ')}`); };
/** Tiers of Powers: '1 2'. */
function tiersOk(t: string | undefined): void { if (t !== undefined && !/^[0-3]( [0-3])*$/.test(t)) throw new Error(`powerWall: "${t}" is no list of Tiers`); }
/** The keys of each op that lays or changes ground. */
const GROUND: Partial<Record<Op['op'], string[]>> = {
  zone: ['op', 'at', 'shape', 'where', 'rule', 'until', 'name', 'on', 'still', 'light', 'dark', 'dim', 'cover', 'hazard', 'veil', 'quell', 'seal', 'rim', 'terrain', 'v', 'crit', 'if'], endZone: ['op', 'zone', 'at', 'if'],
  area: ['op', 'at', 'shape', 'toward', 'dir', 'both', 'hits', 'where', 'tags', 'as', 'if'], pickArea: ['op', 'who', 'from', 'title', 'tags', 'as', 'if'],
  terrain: ['op', 'at', 'shape', 'where', 'whole', 'type', 'add', 'clear', 'cause', 'h', 'objects', 'until', 'name', 'hidden', 'if'], unveil: ['op', 'at', 'shape', 'where', 'to', 'if'], weather: ['op', 'rule', 'until', 'v', 'do', 'if'],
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
    place(o.on, []); word(o.dark, ['normal', 'magical'], 'dark'); word(o.veil, ['through', 'opaque', 'wall', 'sheet', 'night'], 'veil'); word(o.quell, ['powers', 'areas'], 'quell');
    if (o.dim !== undefined) compile(o.dim);
    if (o.terrain) { only(o.terrain, ['type', 'tags', 'clear', 'h', 'cause', 'powerWall'], 'terrain of a zone'); tiersOk(o.terrain.powerWall); words(o.terrain.tags, TAG, 'terrain'); words(o.terrain.clear, TAG, 'terrain'); words(o.terrain.cause, CAUSE, 'cause'); }
    if (o.on && o.shape && !('aura' in o.shape)) throw new Error('zone: only an Aura goes with a combatant (on)');
    const goes = !!o.on || (!!x.shape && 'aura' in x.shape && !o.still && !/^(area|point|map|zone|t\d|\$.*)$/.test(o.at) && parsePlace(o.at).k === 'who');
    if (goes && (o.terrain || o.hazard || o.veil)) throw new Error('zone: terrain, a hazard, and a veil do not go with a combatant. Write still: true to lay them where they stand now');
  }
  if (line && o.op !== 'area') throw new Error(`${o.op}: a cone or a line needs a direction. Lay it with area or pickArea first, and write at: 'area'`);
  if (o.op === 'area') { place(o.toward, []); if (o.dir !== undefined && o.dir !== 'random') compile(o.dir); if (!x.shape) throw new Error('area: it has no shape'); if (line !== (o.toward !== undefined || o.dir !== undefined)) throw new Error('area: a cone or a line needs toward or dir, and nothing else has one'); word(o.hits, ['ally', 'allyOrSelf', 'enemy', 'other', 'any'], 'hits'); }
  if (o.op === 'pickArea' && o.from.t !== 'area') throw new Error(`pickArea: from is a target of t: 'area', not '${o.from.t}'`);
  if (o.op === 'unveil') { if (o.to === undefined) throw new Error('unveil: to is \'party\' or \'all\''); word(o.to, ['party', 'all'], 'unveil.to'); }
  if (o.op === 'terrain' && o.hidden !== undefined && (o.hidden !== true || o.whole || o.objects || o.until !== undefined)) throw new Error('terrain: hidden is true or left out, and goes without whole, objects, and until');
  if (o.op === 'terrain') { words(o.add, TAG, 'terrain'); if (o.clear !== 'all') words(o.clear, TAG, 'terrain'); words(o.cause, CAUSE, 'cause'); word(o.type, ['0', '1', '2', '3'], 'type'); if (o.type === undefined && !o.add && !o.clear && o.h === undefined && !o.objects) throw new Error('terrain: it changes nothing'); }
  if (o.op === 'weather') { word(o.do, ['end', 'roll'], 'weather'); if ((o.do === undefined) === (o.rule === undefined)) throw new Error('weather: it needs a rule, or do'); }
}
const UNTIL = /^(roundEnd|nextRoundEnd|nextRoundStart|actEnd|nextActEnd|nextActStart|ownActEnd|ownNextActEnd|ownNextActStart|curActEnd|adventure|lasting|source|zone|roundEnd\+\d+)$/;
const untilOk = (t: string): void => { if (!UNTIL.test(t)) throw new Error(`unknown duration "${t}"`); };
const TAG_WORDS = ['explosion', 'sound', 'speech', 'tremor', 'stone', 'heat', 'cold', 'gas', 'smoke'];
const RULE_TAGS = [...TAG_WORDS, 'ice', 'sand', 'climate', 'thirst', 'fatigue', 'dangerous', 'trap', 'parry', 'undying', 'curse', 'control', 'form', 'disguise'];
/** The kinds of action that AP are spent on (spendAp). */
export const SPENDS = ['move', 'shift', 'attack', 'push', 'trip', 'power', 'scroll', 'item', 'ability', 'interact', 'stand', 'hide', 'spot', 'reload', 'wait', 'douse', 'react', 'other'];
/** The classes of the op `dispel`, besides the conditions. `marks`: with what one of the other classes made, the conditions and Temporary HP that it gave (R-192). */
export const DISPELS: ReadonlySet<string> = new Set(['power', 'scroll', 'potion', 'poison', 'item', 'ability', 'curse', 'control', 'form', 'disguise', 'summon', 'marks']);
/** Refuses a class of effects that nobody knows. */
export const dispelOk = (of: string): void => { for (const w of of.split(' ')) if (!DISPELS.has(w) && !NEGATIVE.has(w as never)) throw new Error(`dispel: unknown word "${w}". It is one of: ${[...DISPELS].join(' ')}, or a condition`); };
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
export const SOAKS: readonly QKey[] = ['ad', 'av', 'shieldAv', 'adAdv', 'shieldAdv', 'reduce', 'immune', 'resist'];
const OPTIONAL: ReadonlySet<QKey> = new Set<QKey>([...CHECKS, ...ROLLS, ...SOAKS, 'reduceLoss']);
/** What a Power may say of itself (PowerSpec.mods): questions that are asked with its Source. */
const OF_POWER: ReadonlySet<QKey> = new Set<QKey>(['ignoreCover', 'ignoreElev', 'ignoreAv', 'ignoreResist', 'ignoreImmune', 'noAdv', 'noDis', 'noCrit', 'noExplode', 'sureDmg', 'finalDmg', 'dmg', 'dmgAdv', 'dmgDis', 'castAdv', 'castDis', 'barRx']);
/** What is used up when an attack or a Power ends, and when a Move ends. */
export const AIMS: readonly QKey[] = ['range', 'rangeSet', 'rangeMax', 'reach', 'reachPlus', 'ignoreCover', 'ignoreElev', 'noChain', 'noReflex', 'finalDmg'];
export const MOVES: readonly QKey[] = ['speed', 'speedMax', 'speedMin', 'speedHalve', 'noReflex', 'noProvoke', 'ignoreTerrain', 'ignoreHazard', 'moveThrough', 'jumpFree'];
/** Questions with a moment at which the answer is used up, so that `once` means something. */
const LIMITED: ReadonlySet<QKey> = new Set<QKey>([...OPTIONAL, ...AIMS, ...MOVES, 'checkDis', 'castDis', 'dmgDis', 'noAdv', 'noDis', 'noCrit', 'noExplode', 'ignoreResist', 'defAdv', 'defDis', 'defDmg', 'defCrit', 'defNoCrit', 'defAv', 'defAvMult', 'vulnerable', 'dropExplode', 'maxAd', 'costAp', 'costNrg', 'costBlood', 'standCost', 'stayHidden', 'condWard', 'condSkip', 'maxAd', 'dropExplode', 'ignoreImmune', 'sureDmg', 'heal', 'defNoRider', 'reduceLoss', 'steer']);
/** The words by which `noAdv` and `noDis` name a cause, for the names that the log prints. Anything else is its own word: 'push', 'trip', 'entangle'. */
export const CAUSES: Record<string, string> = { Cover: 'cover', 'higher elevation': 'elevation', 'Prone target': 'prone', 'Multiple Attacks': 'multiple', Blinded: 'blinded', Weakened: 'weakened', Frightened: 'frightened', 'Invisible target': 'invisible', Hidden: 'hidden', 'Deep Water': 'water', Sweep: 'sweep', 'Reflex Attack': 'reflex', Shaken: 'shaken', 'Monster of a higher Level': 'level', 'No access to this Power': 'access' };
const CAUSE_WORDS: ReadonlySet<string> = new Set([...Object.values(CAUSES), 'push', 'trip', 'entangle', 'all']);
/** Mods whose value is a name, not a number. */
export const NAMED: ReadonlySet<QKey> = new Set<QKey>(['resist', 'immune', 'vulnerable', 'condImmune', 'dmgType', 'ignoreResist', 'moveThrough', 'ignoreTerrain', 'ignoreHazard', 'priority', 'ignoreCover', 'noPower', 'climbFree', 'noUse', 'noGain', 'noAdv', 'noDis', 'canBlock', 'canParry', 'gearOff', 'ignoreBlind', 'hideAnywhere', 'noWeather', 'ignoreImmune', 'defNoRider', 'noLose', 'steer', 'barRx', 'shun']);
/** The words that a mod of this key takes as its type. */
const KINDS: Partial<Record<QKey, ReadonlySet<string>>> = { noWeather: new Set(['speed', 'aim']), waive: new Set(['act', 'natural']), barred: new Set(['avoid', 'hazard']), forcedBy: new Set(['may']), dmgType: new Set(['all']) };
/** They speak for the squares of a zone, so they mean nothing in a rule that somebody carries. */
const ZONAL: ReadonlySet<QKey> = new Set<QKey>(['noPast', 'noRaze']);
/** Those of them that take only these words. */
const HARMS: ReadonlySet<string> = new Set([...DAMAGE, 'all']);
const VALUES: Partial<Record<QKey, ReadonlySet<string>>> = { barRx: new Set(['all', 'damage', 'dodge', 'block', 'parry', 'reflex']), resist: HARMS, immune: HARMS, vulnerable: HARMS, ignoreResist: HARMS, ignoreImmune: HARMS, dmgType: DAMAGE, defNoRider: new Set(['all']), noLose: new Set(['ap', 'nrg']), noWeather: new Set(['all', 'ice', 'sand', 'heat', 'cold', 'thirst', 'fatigue']), ignoreTerrain: new Set(['all', 'natural', 'weather', 'ice', 'rain', 'wind', 'water', 'shallow', 'web', 'slippery', ...Object.keys(CAUSE).map((k) => `slippery-${k}`)]), gearOff: new Set(['chest', 'shield', 'hands', 'weapons', 'armour', 'wards']), ignoreBlind: new Set(['sight', 'dis', 'all']), hideAnywhere: new Set(['cover']), steer: new Set(['path', 'targets', 'attacks']), shun: new Set(['end']) };

/** The one registry of the running program. Built by index.ts, or by tests. */
export let C: Content = new Content();
export const setContent = (c: Content): void => { C = c; };

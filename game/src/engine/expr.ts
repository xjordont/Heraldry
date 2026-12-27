// The small expression language of the effect specs (docs/CONTRACTS.md, section 6). Compiled once into closures.
// The list of names is closed: an unknown name throws at load, so a misspelt rule never ships.

/** What an expression can see. Roles are unit ids; -1 means nobody. */
export interface ECtx {
  s: import('./types.ts').State;
  self: number;
  tgt: number;
  by: number;
  own: number;
  it: number;
  src: import('./types.ts').Src | null;
  /** Saved names from `as`, pickUnits, and so on. */
  names?: Record<string, unknown>;
  /** Numbers fixed on the rule instance. */
  v?: Record<string, number>;
  /** Extra facts of the moment: the event's amount, condition, ability, item, ... */
  e?: Record<string, unknown>;
  /** The zone whose rule asks, by its place in the list, while it is decided whether a trigger answers. */
  z?: number;
  /** Choices made for the TargetSpecs, those before this one while a choice is being made: `at('t0')`. */
  sel?: import('./types.ts').Sel[];
  /** The entry whose program asks. LOS in a query of a Power is that of the Power. */
  ent?: string;
}
export type Fn = (c: ECtx) => any;

/** Supplied by query.ts: members of a combatant, facts about the Source, and functions. */
export interface Vocabulary {
  member: Record<string, (c: ECtx, u: number, ...a: any[]) => any>;
  atk: Record<string, (c: ECtx) => any>;
  /** Arguments from the index `lazy` on arrive as closures: `count('allies', self, 'adj', it.undead)` asks the last one for each combatant. */
  fn: Record<string, { args: number | [number, number]; lazy?: number; /** A word written as an argument must be one of these. */ words?: ReadonlySet<string>; run: (c: ECtx, ...a: any[]) => any }>;
  constant: Record<string, (c: ECtx) => any>;
  /** `at(t0)`, `at('mark:camp')`: a place word as a value (target.ts). */
  place: (word: string) => Fn;
}
/** The same moment, seen from the Source that a Reaction Power answers. */
const answered = (c: ECtx): ECtx => { const o = c.names?.outer; return o === undefined ? c : { ...c, src: c.s.srcs.find((x) => x.id === o) ?? null }; };
export const VOC: Vocabulary = { member: {}, atk: {}, fn: {}, constant: {}, place: (w) => { throw new Error(`No places yet: "${w}"`); } };

/** The names of combatants that every rule knows. */
export const ROLES: ReadonlySet<string> = new Set(['self', 'tgt', 'by', 'own', 'it']);
/** Members that give another combatant, or -1 for nobody. An op may name them too: `to: 'self.primary'`. */
export const IDS: ReadonlySet<string> = new Set(['primary', 'lastHit', 'maker']);
/** Words that a quoted argument may be, by function: 'count', 'atk.of', or '.spentOn' for a member. Anything else there fails the build. */
export const WORDS: Record<string, (ReadonlySet<string> | undefined)[]> = {};
const ABIL: Record<string, 0 | 1 | 2 | 3> = { STR: 0, DEX: 1, INT: 2, SPI: 3 };

type Tok = { t: 'num'; v: number } | { t: 'str'; v: string } | { t: 'id'; v: string } | { t: 'op'; v: string };
function lex(src: string): Tok[] {
  const out: Tok[] = [];
  const re = /\s*(?:(\d+(?:\.\d+)?)|'([^']*)'|(\$?[A-Za-z_][A-Za-z0-9_]*)|(&&|\|\||==|!=|<=|>=|[-+*\/%<>!?:(),.\[\]]))/y;
  let i = 0;
  while (i < src.length) {
    if (/^\s*$/.test(src.slice(i))) break;
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) throw new Error(`Expression "${src}": unexpected "${src.slice(i, i + 8)}"`);
    i = re.lastIndex;
    if (m[1] !== undefined) out.push({ t: 'num', v: Number(m[1]) });
    else if (m[2] !== undefined) out.push({ t: 'str', v: m[2] });
    else if (m[3] !== undefined) out.push({ t: 'id', v: m[3] });
    else out.push({ t: 'op', v: m[4] });
  }
  return out;
}

const cache = new Map<string, Fn>();
export function compile(src: string | number): Fn {
  if (typeof src === 'number') return () => src;
  const hit = cache.get(src);
  if (hit) return hit;
  const toks = lex(src);
  let p = 0;
  const peek = (v: string): boolean => p < toks.length && toks[p].t === 'op' && toks[p].v === v;
  const eat = (v: string): boolean => (peek(v) ? (p++, true) : false);
  const need = (v: string): void => { if (!eat(v)) throw new Error(`Expression "${src}": expected "${v}"`); };
  const bin = (next: () => Fn, ops: Record<string, (a: any, b: any) => any>) => (): Fn => {
    let l = next();
    for (;;) {
      const t = toks[p];
      if (!t || t.t !== 'op' || !(t.v in ops)) return l;
      p++;
      const f = ops[t.v];
      const a = l;
      const b = next();
      l = (c) => f(a(c), b(c));
    }
  };
  const primary = (): Fn => {
    const t = toks[p++];
    if (!t) throw new Error(`Expression "${src}": ends too early`);
    if (t.t === 'num') { const v = t.v; return () => v; }
    if (t.t === 'str') { const v = t.v; return () => v; }
    if (t.t === 'op') {
      if (t.v === '(') { const e = ternary(); need(')'); return e; }
      if (t.v === '!') { const e = unary(); return (c) => !e(c); }
      if (t.v === '-') { const e = unary(); return (c) => -e(c); }
      throw new Error(`Expression "${src}": unexpected "${t.v}"`);
    }
    const id = t.v;
    if (id === 'true') return () => true;
    if (id === 'false') return () => false;
    if (id in ABIL) { const m = VOC.member[id]; if (!m) throw new Error(`Expression "${src}": abilities are not loaded`); return (c) => m(c, c.by >= 0 && c.self < 0 ? c.by : c.self); }
    if (id === 'LVL') { const m = VOC.member.lvl; return (c) => m(c, c.self); }
    let base: Fn | null = null;
    if (ROLES.has(id)) base = (c) => (c as any)[id];
    else if (id.startsWith('$')) { const n = id.slice(1); base = (c) => { const x = c.names?.[n]; return Array.isArray(x) ? (x.length === 1 ? x[0] : x) : x ?? -1; }; }
    if (base) {
      if (!eat('.')) return base;
      const m = toks[p++];
      if (!m || m.t !== 'id') throw new Error(`Expression "${src}": expected a member after "${id}."`);
      const f = VOC.member[m.v];
      if (!f) throw new Error(`Expression "${src}": unknown member "${m.v}"`);
      const b = base;
      if (peek('(')) { p++; const a = args(`.${m.v}`); return (c) => { const u = b(c); return u < 0 ? 0 : (f as any)(c, u, ...a.map((x) => x(c))); }; }
      const none = IDS.has(m.v) ? -1 : 0;
      return (c) => { const u = b(c); return typeof u === 'number' && u >= 0 ? f(c, u) : none; };
    }
    // `trig` is the Source that a Reaction answers: every fact of `atk`, in the program of a Reaction Power too, whose own Source `atk` is.
    if (id === 'atk' || id === 'trig') {
      need('.');
      const m = toks[p++];
      if (!m || m.t !== 'id' || !VOC.atk[m.v]) throw new Error(`Expression "${src}": unknown fact "${id}.${m && m.v}"`);
      const f = VOC.atk[m.v];
      if (f.length > 1 && !peek('(')) throw new Error(`Expression "${src}": atk.${m.v} needs an argument in brackets`);
      const at = id === 'atk' ? (c: ECtx): ECtx => c : answered;
      if (peek('(')) { p++; const a = args(`atk.${m.v}`); return (c) => { const k = at(c); return k.src ? (f as any)(k, ...a.map((x) => x(c))) : 0; }; }
      return (c) => { const k = at(c); return k.src ? f(k) : 0; };
    }
    if (peek('(')) {
      p++;
      // The one argument of at() is a place word, not a value: at(t0), at($sq), at('mark:camp').
      if (id === 'at') { const w = toks[p++]; if (!w || (w.t !== 'id' && w.t !== 'str')) throw new Error(`Expression "${src}": at() takes a place`); need(')'); return VOC.place(w.v); }
      const f = VOC.fn[id];
      if (!f) throw new Error(`Expression "${src}": unknown function "${id}"`);
      if (f.words) for (let i = p, d = 1; i < toks.length && d > 0; i++) { const k = toks[i]; if (k.t === 'op') d += k.v === '(' ? 1 : k.v === ')' ? -1 : 0; else if (k.t === 'str' && !f.words.has(k.v)) throw new Error(`Expression "${src}": ${id} knows no word "${k.v}". It is one of: ${[...f.words].join(' ')}`); }
      const a = args(id);
      const [lo, hi] = Array.isArray(f.args) ? f.args : [f.args, f.args];
      if (a.length < lo || a.length > hi) throw new Error(`Expression "${src}": ${id} takes ${lo}${hi > lo ? ` to ${hi}` : ''} arguments`);
      const run = f.run;
      if (f.lazy !== undefined) for (let i = f.lazy; i < a.length; i++) { const x = a[i]; a[i] = () => x; }
      if (a.length === 1) { const x = a[0]; return (c) => run(c, x(c)); }
      if (a.length === 2) { const [x, y] = a; return (c) => run(c, x(c), y(c)); }
      return (c) => run(c, ...a.map((x) => x(c)));
    }
    const k = VOC.constant[id];
    if (!k) throw new Error(`Expression "${src}": unknown name "${id}"`);
    return k;
  };
  const args = (of: string): Fn[] => {
    const a: Fn[] = [];
    if (eat(')')) return a;
    do {
      const t = toks[p], at = p, ok = WORDS[of]?.[a.length], z = toks[p + 1];
      // The distance words of a query stand with or without quotation marks, as in an op.
      if ((of === 'count' || of === 'nearest') && t?.t === 'id' && (t.v === 'adj' || t.v === 'melee') && z?.t === 'op' && (z.v === ',' || z.v === ')')) { p++; const w = t.v; a.push(() => w); } else a.push(ternary());
      if (ok && t?.t === 'str' && p === at + 1 && !ok.has(t.v)) throw new Error(`Expression "${src}": ${of}() knows no "${t.v}"`);
    } while (eat(','));
    need(')');
    return a;
  };
  const unary = (): Fn => primary();
  const mul = bin(unary, { '*': (a, b) => a * b, '/': (a, b) => Math.floor(a / b), '%': (a, b) => a % b });
  const add = bin(mul, { '+': (a, b) => +a + +b, '-': (a, b) => a - b });
  const compare = bin(add, { '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b, '==': (a, b) => a === b || +a === +b, '!=': (a, b) => !(a === b || +a === +b) });
  /** "Within 1 inch" takes in every adjacent square, a diagonal one too, and "more than 1 inch away" leaves it out (2.6, owner's section 9). Which of two is nearer still goes by the half inch. */
  const cmp = (): Fn => {
    const from = p, f = compare();
    if (toks[from]?.v !== 'dist' || toks[from + 1]?.v !== '(') return f;
    let k = from + 1, deep = 0;
    do { if (toks[k].v === '(') deep++; else if (toks[k].v === ')') deep--; k++; } while (deep);
    const op = toks[k]?.v;
    if (p !== k + 2 || (op !== '<=' && op !== '>') || toks[k + 1].v !== 1) return f;
    p = from; const d = add(); p = k + 2;
    return op === '<=' ? (c) => d(c) <= 1.5 : (c) => d(c) > 1.5;
  };
  const and = (): Fn => { let l = cmp(); while (eat('&&')) { const a = l, b = cmp(); l = (c) => a(c) && b(c); } return l; };
  const or = (): Fn => { let l = and(); while (eat('||')) { const a = l, b = and(); l = (c) => a(c) || b(c); } return l; };
  const ternary = (): Fn => { const a = or(); if (!eat('?')) return a; const b = ternary(); need(':'); const d = ternary(); return (c) => (a(c) ? b(c) : d(c)); };
  const f = ternary();
  if (p < toks.length) throw new Error(`Expression "${src}": unexpected "${toks[p].v}"`);
  cache.set(src, f);
  return f;
}
export const num = (e: string | number | undefined, c: ECtx, d = 0): number => {
  if (e === undefined) return d;
  if (typeof e === 'number') return e;
  const x = compile(e)(c);
  return x === true ? 1 : x === false || x == null ? 0 : typeof x === 'string' ? Number(x) || 0 : x;
};
export const test = (e: string | undefined, c: ECtx): boolean => e === undefined || !!compile(e)(c);

/* --------------------------------------------------------- dice expressions */

export interface DTerm { n: Fn; sides: Fn; sign: 1 | -1; raw: string }
export interface DExpr { raw: string; dice: DTerm[]; flat: { f: Fn; raw: string; sign: 1 | -1 }[] }
const dcache = new Map<string, DExpr>();
/** '2d8 + INT', '(self.lvl)d6 + 2', '1d(tgt.poison)'. Constant dice and formulas may be mixed freely. */
export function dice(src: string | number): DExpr {
  const raw = String(src);
  const hit = dcache.get(raw);
  if (hit) return hit;
  const parts: { t: string; sign: 1 | -1 }[] = [];
  let depth = 0, cur = '', sign: 1 | -1 = 1;
  const flush = (): void => { if (cur.trim()) parts.push({ t: cur.trim(), sign }); cur = ''; };
  for (const ch of raw) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (depth === 0 && (ch === '+' || ch === '-') && cur.trim() && !/[*\/?:<>=&|]$/.test(cur.trim())) { flush(); sign = ch === '+' ? 1 : -1; } else if (depth === 0 && ch === '-' && !cur.trim()) sign = -1;
    else cur += ch;
  }
  flush();
  const out: DExpr = { raw, dice: [], flat: [] };
  for (const { t, sign: sg } of parts) {
    const m = /^(\d+|\(.*\))?d(\d+|\(.*\))$/.exec(t);
    if (m) out.dice.push({ n: compile(m[1] ?? '1'), sides: compile(m[2]), sign: sg, raw: t });
    else out.flat.push({ f: compile(t), raw: t, sign: sg });
  }
  if (!out.dice.length && !out.flat.length) throw new Error(`Empty dice expression "${raw}"`);
  dcache.set(raw, out);
  return out;
}

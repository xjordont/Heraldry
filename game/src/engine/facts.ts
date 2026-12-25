// What a Check is for, in closed lists of words: what it resists, what it is about, and what called for it. Mods and triggers read them with
// resists('x'), about('x'), and e('what').
import type { Content } from './content.ts';
import { NEGATIVE, type Mod, type Obj, type Op, type QKey, type RuleSpec, type Src } from './types.ts';

const DAMAGE = ['acid', 'arcane', 'blunt', 'fire', 'holy', 'ice', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'slashing'];
/** What can call for a Check, a condition, or a movement. */
export const WHAT: ReadonlySet<string> = new Set(['attack', 'power', 'scroll', 'item', 'ability', 'poison', 'hazard', 'weather', 'terrain', 'fall', 'trip', 'action', 'condition', 'rule']);
/**
 * Words of `against` and resists(): the negative conditions, the damage types, what calls for the Check, `move` (forced movement), `choice`
 * (forced attacks and target choices), `area` (an Area of Effect), and a few things that the entries name.
 */
export const RESISTS: ReadonlySet<string> = new Set([...NEGATIVE, ...DAMAGE, ...WHAT, 'move', 'choice', 'area', 'smoke', 'wind', 'water', 'illusion', 'gas', 'lift', 'pray', 'escape', 'entangle']);
/** Words of `about`, about(), and Obj.tags: what somebody handles, reads, or looks for. */
export const ABOUT: ReadonlySet<string> = new Set(['mechanical', 'magical', 'lock', 'force', 'door', 'chest', 'trap', 'hazard', 'objective', 'object', 'clue', 'inscription', 'track', 'beast', 'monster', 'lever', 'mark', 'wound', 'sight', 'hearing', 'speech', 'search']);

const list = (t: string): string[] => t.split(' ').filter(Boolean);
/** Refuses a word that is not on the list, so that no item waits for a word that nobody writes. */
export function checkWords(t: string, of: ReadonlySet<string>, what: string): string[] {
  const l = list(t);
  for (const w of l) if (!of.has(w)) throw new Error(`${what}: unknown word "${w}". It is one of: ${[...of].join(' ')}`);
  return l;
}

const BY_ID: [RegExp, string][] = [
  [/^psn\./, 'poison'], [/^wea\./, 'weather'], [/^act\.trip$/, 'trip'], [/^(rule\.2-9|act\.(climb|jump)$)/, 'terrain'], [/^rule\.4-4-10$/, 'fall'], [/^rule\.5-6-2$/, 'trip'], [/^rule\.(4-3|5-6)/, 'action'], [/^act\./, 'action'],
  [/^(trait|mat|qual\.w)\./, 'attack'], [/^pow\./, 'power'], [/^scr\./, 'scroll'], [/^(pot|itm|wpn|shd|arm|gear|trinket|qual)\./, 'item'], [/^cond\./, 'condition'], [/^(tal|gen|cls|abi|anc|bg|sa)\./, 'ability'],
];
const kinds = new Map<string, string>();
/** What calls for it, by its entry. The entry of a Monster, or of anything else, leaves it to the Source. */
export function whatOf(ent: string | undefined, src: Src | null): string {
  let k = ent === undefined ? '' : kinds.get(ent);
  if (k === undefined) kinds.set(ent!, (k = BY_ID.find(([re]) => re.test(ent!))?.[1] ?? ''));
  if (k) return k;
  const beast = ent !== undefined && /^(mon|summon)\./.test(ent), s = src?.k;
  if (s === 'attack' || s === 'riposte') return beast && src!.ent !== ent && src!.nat !== ent ? 'ability' : 'attack';
  return s !== undefined && WHAT.has(s) ? s : beast ? 'ability' : 'rule';
}

type CheckOp = Extract<Op, { op: 'check' }>;
/** What a mod forces upon its holder: their target choices or attacks ('choice'), or the path of their own movement ('path', which is no forced movement). */
const steers = (m: Mod): string[] => (m.q === 'priority' ? ['choice'] : m.q === 'steer' ? list(String(m.v)).map((w) => (w === 'path' ? 'path' : 'choice')) : []);
/** Reads what a Check that fails brings to whoever rolls it, and what one that passes takes away. */
class Risk {
  out = new Set<string>();
  private C: Content;
  private who: string;
  /** Inside a rule that is given to somebody, 'self' is they. */
  private deep = 0;
  constructor(C: Content, who: string) { this.C = C; this.who = who; }
  /** Names of a type or a condition, also inside an expression that chooses one. */
  private word(t: unknown): void {
    if (typeof t !== 'string') return;
    for (const w of RESISTS.has(t) ? [t] : (t.match(/'([a-z]+)'/gi) ?? []).map((x) => x.slice(1, -1))) {
      if (!NEGATIVE.has(w as never) && !DAMAGE.includes(w)) continue;
      this.out.add(w);
      if (w === 'poisoned') this.out.add('poison');
      if (w === 'burning') this.out.add('fire');
    }
  }
  /** Does the op make somebody else do it, and not the user of the effect? */
  private forced(who: string | undefined): boolean { return who === this.who || (who !== undefined && who !== 'self' && who !== 'own' && who !== 'by'); }
  mods(l: Mod[] | undefined): void { for (const m of l ?? []) for (const w of steers(m)) this.out.add(w); }
  rule(r: RuleSpec | string | undefined): void {
    const s = typeof r === 'string' ? this.C.rules.get(r)?.spec : r;
    if (!s) return;
    this.deep++;
    this.mods(s.mods);
    for (const t of s.on ?? []) this.ops(t.do);
    for (const a of s.aura ?? []) { this.mods(a.mods); for (const t of a.on ?? []) this.ops(t.do); }
    this.deep--;
  }
  ops(l: Op[] | undefined): void { for (const o of l ?? []) this.op(o); }
  op(o: Op): void {
    const x = o as any;
    // Of a whole program, only what it does to others counts.
    if (this.who === '' && !this.deep && (x.to === 'self' || x.to === 'own') && (o.op === 'cond' || o.op === 'grant')) return;
    switch (o.op) {
      case 'cond': this.word(o.c); break;
      case 'damage': this.word(o.type); for (const a of o.also ?? []) this.word(a.type); break;
      case 'push': case 'pull': case 'slide': this.out.add('move'); break;
      case 'shift': case 'move': case 'teleport': if (!o.may && this.forced(o.who)) this.out.add('move'); break;
      case 'attack': if (!o.may && this.forced(o.who)) this.out.add('choice'); break;
      case 'grant': case 'zone': this.rule(o.rule); break;
    }
    for (const k of ['pass', 'fail', 'crit', 'fumble', 'then', 'else', 'do', 'collide']) if (Array.isArray(x[k])) this.ops(x[k]);
    if (o.op === 'choose') for (const c of o.opts) this.ops(c.do);
    if (o.op === 'table') for (const r of o.rows) this.ops(r[2]);
  }
  /** Conditions that a success ends: a Check to remove them. */
  frees(l: Op[] | undefined): void {
    for (const o of l ?? []) {
      if (o.op === 'uncond') for (const c of Array.isArray(o.c) ? o.c : [o.c]) this.word(c);
      if (o.op === 'if') { this.frees(o.then); this.frees(o.else); }
    }
  }
}
const caused = new WeakMap<object, ReadonlySet<string>>();
/** What a program may do to others: the names of conditions, 'condition' for any negative one, and 'force' for forced movement (2663). */
export function causesOf(C: Content, ops: Op[]): ReadonlySet<string> {
  const hit = caused.get(ops);
  if (hit) return hit;
  const r = new Risk(C, '');
  r.ops(ops);
  const out = new Set([...r.out].filter((x) => NEGATIVE.has(x as never)));
  if (out.size) out.add('condition');
  if (r.out.has('move')) out.add('force');
  caused.set(ops, out);
  return out;
}
/** Words of atk.causes(). */
export const CAUSES: ReadonlySet<string> = new Set([...NEGATIVE, 'condition', 'force']);
const known = new WeakMap<Op, readonly string[]>();
/**
 * What the Check at `path` resists by its own program: the conditions, damage types, and forced movement of its `fail` and `fumble`, those of the
 * ops after it that ask who failed, and the conditions that its `pass` ends.
 */
export function risksOf(C: Content, path: string, o: CheckOp): readonly string[] {
  const hit = known.get(o);
  if (hit) return hit;
  const r = new Risk(C, o.who);
  r.ops(o.fail); r.ops(o.fumble); r.frees(o.pass);
  if (o.as) {
    const bad = new RegExp(`\\$${o.as}Failed\\b|!\\s*in\\(\\$${o.as}\\b`), half = new RegExp(`in\\(\\$${o.as}\\b`);
    const later = (l: Op[]): void => {
      for (const x of l as any[]) {
        const asks = ['to', 'who', 'of', 'if'].some((k) => typeof x[k] === 'string' && bad.test(x[k])) || (typeof x.half === 'string' && half.test(x.half));
        if (asks) r.op(x); else for (const k of ['then', 'else', 'do']) if (Array.isArray(x[k])) later(x[k]);
      }
    };
    for (let p = path, at = p.lastIndexOf('.'); at > 0; p = p.slice(0, at), at = p.lastIndexOf('.')) {
      const l = C.progs.get(p.slice(0, at));
      if (l) later(l.slice(Number(p.slice(at + 1)) + 1));
    }
  }
  // 3073: whoever would choose their path would force their movement. For causes('force') it is not Forced Movement (2663).
  const out = [...new Set([...r.out].map((x) => (x === 'path' ? 'move' : x)))];
  known.set(o, out);
  return out;
}

/** What an object of the battlefield is, in words of ABOUT. */
export const aboutObj = (o: Obj | undefined): string[] => (o ? [...(ABOUT.has(o.kind) ? [o.kind] : []), ...(o.tags ?? []).flatMap(list)] : []);

// Reading the parts of a Monster: formulas, Speed, attacks, Multi-Attack, abilities, and AI Steps. Used for the bestiary
// (monsters.ts) and for the combatants of chapter 10 (monsters.scenario.ts).
import type {
  AbilityRef, Against, AiStep, Formula, LedgerInput, MonsterAttackGen, MonsterEntry, MonsterGen, MultiAttack, Oddity, UniversalAbility,
} from '../../src/data/gen.ts';
import type { Climate, CondName } from '../../src/engine/types.ts';
import { entry, fail, findDmg, IdSet, labelled, must, num, parseDice, parseDmg, parseSize, plain, rollRange, slug, titleSlug } from '../lib/index.ts';
import type { Ctx, Row } from '../lib/index.ts';

/* ---------------------------------------------------------------- formulas */

type Node = number | string | { op: string; a: Node[] };
const NAMES = new Map([['Party Size', 'size'], ['Boss Scale', 'scale'], ['APL', 'apl']]);
const PREC: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2 };

/** Reads '(5 × Party Size × (4 + (1 × APL))) / 2', or the same thing already in the language of the contracts. */
function parseExpr(text: string, line: number): Node {
  const toks = text.replace(/, rounded down/g, '').match(/\d+|[A-Za-z]+(?: [A-Za-z]+)*|\S/g) ?? [];
  let i = 0;
  const factor = (): Node => {
    const t = toks[i++];
    if (t === undefined) return fail(line, `formula ends too soon: ${text}`);
    if (/^\d+$/.test(t)) return parseInt(t, 10);
    if (t === '(') { const e = sum(); if (toks[i++] !== ')') fail(line, `formula does not close: ${text}`); return e; }
    if ((t === 'min' || t === 'max') && toks[i] === '(') {
      const a: Node[] = [];
      do { i++; a.push(sum()); } while (toks[i] === ',');
      if (toks[i++] !== ')') fail(line, `formula does not close: ${text}`);
      return { op: t, a };
    }
    if (NAMES.has(t)) return NAMES.get(t)!;
    if ([...NAMES.values()].includes(t)) return t;
    return fail(line, `cannot read ${t} in the formula ${text}`);
  };
  const chain = (next: () => Node, ops: Record<string, string>): Node => {
    let left = next();
    while (toks[i] !== undefined && toks[i] in ops) left = { op: ops[toks[i++]], a: [left, next()] };
    return left;
  };
  const product = (): Node => chain(factor, { '×': '*', '*': '*', '/': '/' });
  const sum = (): Node => chain(product, { '+': '+', '-': '-' });
  const out = sum();
  if (i !== toks.length) fail(line, `cannot read the end of the formula ${text}`);
  return out;
}
/** Prints with no more parentheses than the order of the operations needs: every division rounds down where it stands. */
function show(x: Node, min = 0): string {
  if (typeof x !== 'object') return String(x);
  const p = PREC[x.op];
  if (!p) return `${x.op}(${x.a.map((a) => show(a)).join(', ')})`;
  const s = `${show(x.a[0], p)} ${x.op} ${show(x.a[1], p + 1)}`;
  return p < min ? `(${s})` : s;
}
/** Value of a formula's `expr`. Every division rounds down (2.6). */
export function evalFormula(expr: string, vars: Record<string, number>): number {
  const run = (x: Node): number => {
    if (typeof x === 'number') return x;
    if (typeof x === 'string') return vars[x] ?? fail(1, `no value for ${x} in ${expr}`);
    const v = x.a.map(run);
    switch (x.op) {
      case '+': return v[0] + v[1];
      case '-': return v[0] - v[1];
      case '*': return v[0] * v[1];
      case '/': return Math.floor(v[0] / v[1]);
      case 'min': return Math.min(...v);
      default: return Math.max(...v);
    }
  };
  return run(parseExpr(expr, 1));
}

/** 'APL + 1 (min 3, max 7)', '2 × (2 + (4 × APL)) Coins each', '0c (see Victory Conditions)', 'None', '84 × Boss Scale'. */
export function parseFormula(cell: string, line: number): Formula {
  const raw = plain(cell).trim();
  if (raw === 'None') return { raw, expr: '0', note: raw };
  const coins = /^(\d+)c(?: \((.+)\))?$/.exec(raw);
  if (coins) return { raw, expr: coins[1], ...(coins[2] ? { note: coins[2] } : {}) };
  const clamp = /^(.+) \(min (\d+), max (\d+)\)$/.exec(raw);
  if (clamp) return { raw, expr: `max(${clamp[2]}, min(${clamp[3]}, ${show(parseExpr(clamp[1], line))}))` };
  const m = /^(.+?)(?: Coins(?: (each|if defeated))?)?$/.exec(raw);
  if (!m) return fail(line, 'an empty formula');
  const [, body, note] = m;
  return { raw, expr: show(parseExpr(body, line)), ...(note ? { note } : {}) };
}

/* --------------------------------------------------------------- stat line */

export const STAT_HEADER = ['HP', 'AV', 'SPD', 'LVL', 'CV', 'Sz'];
const MODES = ['fly', 'swim', 'climb', 'burrow'] as const;
type Move = NonNullable<MonsterGen['move']>;

/** '6"', '6" (Climb 6")', '4"; Burrow (3")', 'Fly 7"', '6" (ignores forest **Difficult Terrain**)'. */
export function parseSpeed(cell: string, line: number): { spd: number; move?: Move; flies?: true; spdNote?: string } {
  const mode = (name: string, n: string): Move => ({ [must(MODES.find((m) => m === name.toLowerCase()), line, `unknown movement mode ${name}`)]: parseInt(n, 10) });
  const only = /^Fly (\d+)"$/.exec(cell);
  if (only) return { spd: parseInt(only[1], 10), move: mode('fly', only[1]), flies: true };
  const m = /^(\d+)"(?: \((\w+) (\d+)"\)|; (\w+) \((\d+)"\)| \(([a-z].*)\))?$/.exec(cell);
  if (!m) fail(line, `cannot read SPD: ${cell}`);
  const name = m[2] ?? m[4];
  return { spd: parseInt(m[1], 10), ...(name ? { move: mode(name, m[3] ?? m[5]) } : {}), ...(m[6] ? { spdNote: m[6] } : {}) };
}

type Stats = Pick<MonsterEntry, 'hp' | 'av' | 'spd' | 'lvl' | 'cv' | 'sz' | 'move' | 'f'> & { flies?: true; spdNote?: string };
/** Stat row of a bestiary Monster, a Boss, or a scenario Monster. A value that is not a number stays as text, with its formula in `f`. */
export function parseStats(row: Row): Stats {
  const [hp, av, spd, lvl, cv, sz] = row.cells;
  const f: NonNullable<MonsterEntry['f']> = {};
  const value = (key: keyof typeof f, cell: string): number | string => {
    if (/^\d+c?$/.test(cell)) return num(cell, row.n)!;
    f[key] = parseFormula(cell, row.n);
    return f[key].raw;
  };
  const out = { hp: value('hp', hp), av: value('av', av), lvl: value('lvl', lvl), cv: value('cv', cv) };
  return { ...out, ...parseSpeed(spd, row.n), sz: parseSize(sz, row.n), ...(Object.keys(f).length ? { f } : {}) };
}

/* ----------------------------------------------------------------- shared */

/** What the parsers of one book need: conditions, universal abilities, climates, and melee distances. */
export interface Lore {
  ctx: Ctx;
  conditions: Map<string, CondName>;
  /** Universal abilities by every name they go by. */
  sa: Map<string, UniversalAbility>;
  climates: Map<string, Climate>;
  /** Melee distance of a normal attack and of a **Reach** attack, in squares (5.1). */
  melee: number;
  reach: number;
  /** Universal abilities whose holder is not a living combatant (2.1). */
  lifeless: string[];
}
/** A piece of a stat block with its place in the book: a list item, or one line that holds several pieces. */
export interface Piece { x: string; n: number; end?: number }
/** Hands out the ids of one Monster, and collects the ledger entries of its parts. */
export interface Owner { id: string; ids: IdSet; ledger: LedgerInput[] }

function claim(lore: Lore, own: Owner, kind: string, name: string, title: string, at: Piece): string {
  const id = own.ids.claim(`${own.id}.${titleSlug(title)}`, at.n);
  own.ledger.push({ kind, e: entry(lore.ctx, id, name, { n: at.n, end: at.end ?? at.n }, {}) });
  return id;
}

/* ----------------------------------------------------------------- attacks */

/** Damage and everything after it: '**Reach**, 1d8 blunt damage. When this attack damages a target, ...'. */
function attackBody(lore: Lore, body: string, line: number): Omit<MonsterAttackGen, 'id' | 'name' | 'text' | 'line' | 'copy'> {
  const melee = { kind: 'melee' as const, reach: lore.melee, range: null };
  const each = /^(Each .+?) suffers (\*\*[^*]+\*\*)\.$/.exec(body);
  if (each) return { ...melee, dmg: parseDmg(each[2], lore.ctx.types, line), each: each[1], extra: '' };
  const pre = /^\*\*(?:(Reach)|Ranged (\d+)")\*\*, /.exec(body);
  let rest = body.slice(pre?.[0].length ?? 0);
  const head = /^[^.;,]+/.exec(rest)?.[0] ?? '';
  rest = rest.slice(head.length);
  const post = /^, \*\*(Ranged|Thrown) (\d+)"\*\*(?=[.;,])/.exec(rest);
  if (post) rest = rest.slice(post[0].length);
  if (pre?.[2] && post) fail(line, 'attack prints two ranges');
  const extra = rest.replace(/^[.;,]\s*/, '');
  const range = pre?.[2] ?? post?.[2];
  const thrown = post?.[1] === 'Thrown';
  const out = {
    kind: range === undefined ? 'melee' as const : thrown ? 'both' as const : 'ranged' as const,
    reach: range !== undefined && !thrown ? 0 : pre?.[1] ? lore.reach : lore.melee,
    range: range === undefined ? null : parseInt(range, 10),
    ...(thrown ? { thrown } : {}),
    extra,
  };
  // The type is rolled: '1d8 damage. When declaring this attack, roll 1d4 to determine its damage type: 1 acid, 2 ice, ...'
  const untyped = /^(.+\d) damage$/.exec(head);
  if (untyped && !findDmg(head, lore.ctx.types, line).length) {
    const m = /roll 1d(\d+) to determine its damage type: ((?:\d+ [a-z]+(?:, )?)+)/.exec(plain(extra));
    if (!m) fail(line, `attack has no damage type: ${body}`);
    const types = m[2].split(', ').map((x, i) => {
      const [n, name] = x.split(' ');
      if (parseInt(n, 10) !== i + 1) fail(line, `damage types are out of order: ${m[2]}`);
      return must([...lore.ctx.types.names].find((t) => t === name), line, `unknown damage type ${name}`) as MonsterAttackGen['dmg'][number]['type'];
    });
    if (types.length !== parseInt(m[1], 10)) fail(line, `${types.length} damage types for a d${m[1]}`);
    return { ...out, dmg: [], rolled: { dice: parseDice(untyped[1], line), types } };
  }
  return { ...out, dmg: parseDmg(head, lore.ctx.types, line) };
}

/** '**Bite:** 1d6 + 2 piercing damage.', '**Guardian 1, Metal Claw:** ...', or 'Claw, 1d4 slashing damage.' in a one-line profile. */
export function parseAttack(lore: Lore, own: Owner, at: Piece): MonsterAttackGen {
  const m = /^\*\*([^*]+):\*\* ([\s\S]+)$/.exec(at.x) ?? /^([A-Z][^*,.;]+), ([\s\S]+)$/.exec(at.x);
  if (!m) fail(at.n, `cannot read attack: ${at.x}`);
  const copy = /^[A-Z][a-z]+ (\d+), (.+)$/.exec(m[1]);
  const name = copy ? copy[2] : m[1];
  return {
    id: claim(lore, own, 'attack', name, name, at), name, text: at.x, ...attackBody(lore, m[2], at.n), line: at.n,
    ...(copy ? { copy: parseInt(copy[1], 10) } : {}),
  };
}

export const isMulti = (x: string): boolean => x.startsWith('**Multi-Attack:**');
const COUNT = new Map([['one', 1], ['two', 2], ['three', 3], ['four', 4]]);
/** 'Makes one **Bite** attack and two **Claws** attacks during their attack step.' Every name must be one of `attacks`. */
export function parseMulti(lore: Lore, own: Owner, at: Piece, attacks: MonsterAttackGen[]): MultiAttack {
  const name = labelled(at.x)!.name;
  const seq: MultiAttack['seq'] = [];
  let rest = labelled(at.x)!.text;
  // A sequence with a condition in front of it ('If **Engaged**, makes one ...') has no single order: it stays in `extra`.
  for (let m; (m = /^(?:Makes|,? and|,) (one|two|three|four) \*\*([^*]+)\*\* attacks?/.exec(rest)); rest = rest.slice(m[0].length).replace(/^ (?=and )/, ' ')) {
    seq.push({ atk: must(attacks.find((a) => a.name === m![2]), at.n, `Multi-Attack names ${m[2]}, which is not an attack here`).id, n: COUNT.get(m[1])! });
  }
  if (!seq.length && !/^If /.test(rest)) fail(at.n, `cannot read Multi-Attack: ${at.x}`);
  return { id: claim(lore, own, 'multi-attack', name, name, at), name, text: at.x, line: at.n, sa: must(lore.sa.get(name), at.n, `9.6 has no ${name}`).id, seq, extra: rest.replace(/^[.,;]?\s*/, '') };
}

/* --------------------------------------------------------------- abilities */

const ONCE = 'once per adventure';

/** 'acid, **Frightened**', 'non-magical weapon damage', 'blunt, piercing, and slashing'. */
export function parseAgainst(lore: Lore, text: string, line: number): Against {
  const out: Against = { dmg: [], cond: [], other: [] };
  for (const part of plain(text).replace(/\.$/, '').split(/,? and |, /)) {
    const dmg = [...lore.ctx.types.names].find((t) => t === part);
    const cond = lore.conditions.get(part);
    if (dmg) out.dmg.push(dmg as Against['dmg'][number]);
    else if (cond) out.cond.push(cond);
    else if (/ damage$/.test(part)) out.other.push(part);
    else fail(line, `unknown damage type, source, or condition: ${part}`);
  }
  return out;
}

/**
 * '**Darkvision (9").**', '**Venom:** When ...', '**Umbral Veil (once per adventure):** ...', '**Hum [Recharge 5–6]:** ...'.
 * A bullet with the name of a universal ability is linked to it, and `x` holds that ability's value.
 */
export function parseAbility(lore: Lore, own: Owner, at: Piece): AbilityRef {
  const l = labelled(at.x);
  if (!l) return fail(at.n, `cannot read ability: ${at.x}`);
  const sa = lore.sa.get(l.name);
  const out: AbilityRef = { id: claim(lore, own, sa ? 'universal-use' : 'ability', l.name, l.name, at), name: l.name, ...(sa ? { sa: sa.id } : {}), text: at.x, line: at.n };
  if (l.tag) out.recharge = parseRecharge(l.tag, at.n);
  const inches = /^(Aura )?(\d+)"$/.exec(l.paren ?? '');
  if (l.paren === ONCE) out.once = true;
  else if (l.paren !== undefined) {
    out.param = l.paren;
    out.x = inches ? parseInt(inches[2], 10) : l.paren;
    if (inches && (inches[1] || (!sa && /^Aura\b/.test(l.name)))) out.aura = parseInt(inches[2], 10);
    if (!inches && !(sa && /^(?:\d+d\d+)(?:, Range \d+")?$/.test(l.paren))) fail(at.n, `unknown value in ${at.x}`);
  }
  if (sa?.param !== undefined && out.x === undefined) {
    if (/^type|^source/.test(sa.param)) {
      out.against = parseAgainst(lore, l.text, at.n);
      out.x = plain(l.text).replace(/\.$/, '');
    } else {
      const m = (sa.param === 'X"' ? /\*\*(\d+)"\*\*/ : sa.param === 'X' ? /\*\*(\d+) HP\*\*/ : /$^/).exec(l.text);
      if (!m) fail(at.n, `${l.name} (${sa.param}) prints no value in its name or its text`);
      out.x = parseInt(m[1], 10);
      out.xInText = true;
    }
  } else if (sa && sa.param === undefined && out.x !== undefined) fail(at.n, `${l.name} takes no value in 9.6`);
  if (sa?.x !== undefined && out.x !== sa.x) fail(at.n, `9.6 defines ${sa.name} (${sa.param}), and this prints ${out.x}`);
  return out;
}

/** '[Recharge 5–6]'. */
export function parseRecharge(tag: string, line: number): [number, number] {
  const m = /^\[Recharge (.+)\]$/.exec(tag);
  if (!m) fail(line, `cannot read ${tag}`);
  return rollRange(m[1], line);
}

/* ---------------------------------------------------------------- AI Steps */

/**
 * '**Frost Breath (AI Step 1, on d6 5+):** ...' in the bestiary, and '1. **Frost Breath [Recharge 5–6]:** ...' in a scenario,
 * where `n` is the number of the list item.
 */
export function parseStep(lore: Lore, own: Owner, at: Piece, n?: number): AiStep {
  const l = labelled(at.x);
  if (!l || !l.text) return fail(at.n, `cannot read AI Step: ${at.x}`);
  const m = n === undefined ? /^AI Step (\d+)(?:, on d6 (\d)\+)?$/.exec(l.paren ?? '') : null;
  if (n === undefined ? !m : l.paren !== undefined) return fail(at.n, `cannot read AI Step: ${at.x}`);
  const sa = lore.sa.get(l.name);
  const text = plain(l.text);
  // 'This Monster then ends their activation.', 'Then end this activation.', 'then continue their activation normally.'
  const ends = /\bend(?:s|ing)? (?:their|this)(?: current)? activation\b/.test(text);
  const goes = /\bcontinues? their activation normally\b|\bact normally\b/.test(text);
  if (!ends && !goes) fail(at.n, `does ${l.name} end the activation?`);
  // 'make three ranged fire attacks, **Ranged 10"**, ... Each attack deals **1d6 + 1 fire damage**.'
  const shot = /\bmakes? (?:\w+ )?ranged (?:\w+ )?attacks?, \*\*Ranged (\d+)"\*\*[\s\S]*?\b[Ee]ach attack deals (\*\*\d+d\d+[^*]*damage\*\*)/.exec(l.text);
  return {
    id: claim(lore, own, 'ai-step', l.name, l.name, at), n: n ?? parseInt(m![1], 10), name: l.name,
    ...(m?.[2] ? { gate: parseInt(m[2], 10) } : {}), ...(l.tag ? { recharge: parseRecharge(l.tag, at.n) } : {}),
    ...(ends === goes ? {} : { then: ends ? 'ends' as const : 'continues' as const }),
    ...(/^Once per adventure\b/.test(text) ? { once: true as const } : {}), ...(sa ? { sa: sa.id } : {}), ...(shot ? { attack: { range: parseInt(shot[1], 10), dmg: parseDmg(shot[2], lore.ctx.types, at.n) } } : {}), text: at.x, line: at.n,
  };
}
/** Throws unless the steps are numbered 1, 2, 3, and so on. */
export function checkSteps(steps: AiStep[], line: number): void {
  steps.forEach((s, i) => { if (s.n !== i + 1) fail(line, `AI Step ${s.n} is number ${i + 1} in its list`); });
}

/* ------------------------------------------------------------ whole Monster */

/** Movement modes that abilities such as Fly (8") give. */
export function moveOf(abilities: AbilityRef[], printed: Move | undefined, line: number): Move | undefined {
  const out: Move = { ...printed };
  for (const a of abilities) {
    const mode = MODES.find((m) => a.sa === `sa.${m}`);
    if (!mode) continue;
    if (out[mode] !== undefined || typeof a.x !== 'number') fail(line, `two values for ${mode}`);
    out[mode] = a.x as number;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Creature types from universal abilities, and from words outside the fields ('Neutral Beast'). */
export function tagsOf(lore: Lore, abilities: AbilityRef[], extra = ''): string[] {
  const types = [...new Set(lore.sa.values())].filter((s) => s.tag);
  const out = types.filter((s) => abilities.some((a) => a.sa === s.id) || new RegExp(`\\b${s.name}\\b`).test(extra)).map((s) => slug(s.name));
  return [...out, ...(lore.lifeless.some((id) => abilities.some((a) => a.sa === id)) ? [] : ['living'])];
}

/** Drops the fields that a Monster does not have. */
export const tidy = <T extends object>(x: T): T => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)) as T;

/* --------------------------------------------------------------- oddities */

/** Words after 'allied' that name nobody: neither a Monster, a creature type, nor a family in `kin`. */
function strangers(text: string, known: Set<string>): string[] {
  const singular = (w: string): string => (w.endsWith('s') && !known.has(w) ? w.slice(0, -1) : w);
  return [...plain(text).matchAll(/\b[Aa]llied ((?:[\w-]+ )+?)within \d/g)]
    .flatMap((m) => m[1].trim().replace(/ (?:is|are)$/, '').replace(/ (?:Monsters?|Group)$/, '').split(/ (?:and|or) /))
    .filter((w) => !known.has(singular(w)));
}

/** What the abilities and AI Steps print that a reader of 9.6 would not expect. `names` are the names of every Monster. */
export function oddParts(lore: Lore, monsters: Pick<MonsterEntry, 'name' | 'ai' | 'abilities' | 'sz' | 'lines'>[], names: string[], kin: string[]): Oddity[] {
  const all = [...new Set(lore.sa.values())];
  const known = new Set([...names, ...kin, ...all.filter((s) => s.tag).map((s) => s.name), 'Monster']);
  const small = must(all.find((s) => /^This Monster has Sz S\b/.test(plain(s.rule))), 1, '9.6 has no ability for Sz S').id;
  const out: Oddity[] = [];
  for (const m of monsters) {
    if ((m.sz === 0) !== m.abilities.some((a) => a.sa === small)) out.push({ line: m.lines[0], what: `${m.name}: Sz S and the ability for it do not go together`, reading: 'The stat line decides.' });
    for (const s of m.ai) if (s.sa) out.push({ line: s.line, what: `The AI Step ${s.name} of ${m.name} has the name of a universal ability, but neither its value nor its wording`, reading: 'The step resolves as its own text says.' });
    for (const a of m.abilities) {
      const rule = all.find((s) => s.id === a.sa)?.rule;
      // 'This ability functions as **Frightful Presence (X")**.'
      const same = lore.sa.get(/^This ability functions as \*\*([^*(]+?) ?[*(]/.exec(rule ?? '')?.[1] ?? '');
      const who = /^(An? .+?) within the listed range/.exec(plain(same?.rule ?? rule ?? ''))?.[1];
      const text = plain(labelled(a.text)?.text ?? '');
      if (who && text && !text.startsWith(who)) out.push({ line: a.line, what: `${a.name} of ${m.name} says "${text.split(/ (?:within|in) /)[0]}", where 9.6 says "${who}"`, reading: '9.6 is authoritative over a reminder in a stat block, as its first paragraph says.' });
    }
    for (const p of [...m.ai, ...m.abilities]) for (const w of strangers(p.text, known)) out.push({ line: p.line, what: `${p.name} of ${m.name} speaks of allied ${w}, and no Monster, creature type, or name defines who that is`, reading: 'Needs a ruling. No Monster has such a tag here.' });
  }
  return out;
}

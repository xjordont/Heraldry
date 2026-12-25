// Rules in prose for 1.4 to 1.6, chapters 2 to 6, 8.1 to 8.3, 9.1 to 9.6, 10, and 11, and every condition, action, Reaction, and Injury.
import type { Oddity, RuleGen } from '../src/data/gen.ts';
import { ruleRoots } from './ledger.ts';
import type { Block, Ctx, ExtractModule, Section } from './lib/index.ts';
import {
  boldTerms, checkRolls, column, costOf, entry, entryOf, expectCount, fail, labelled, must, num, onlyTable, plain, proseRules, records,
  slug, subtree,
} from './lib/index.ts';

const CLIMATE = /^Climate \d+: /;
/** Is every item of this list an action with a Town Action Point cost? */
const townActions = (b: Block): boolean => b.t === 'ul' && b.items.every((i) => / TAP\]$/.test(labelled(i.x)?.tag ?? ''));
/** Numbered, titled blocks such as '**1. The Arcane Anchors**'. */
const numbered = (b: Block): boolean => b.t === 'p' && /^\*\*\d+\. [^*]+\*\*$/.test(b.x);

/** Sections (by printed number) whose subsections or lists become entries in other modules. Everything else is prose. */
const ELSEWHERE: { sec: string; skip?: (s: Section) => boolean; owned?: (b: Block, s: Section) => boolean }[] = [
  { sec: '5.8.1', owned: (b) => b.t === 'table' }, // inj.*, below
  { sec: '6.7', owned: (b) => b.t === 'table' }, // trinket.*
  { sec: '6.9', skip: () => true }, // anc.*
  { sec: '6.10', skip: (s) => !s.body.some((b) => b.t === 'table') }, // bg.*; the random table stays
  { sec: '6.12', owned: (b, s) => b.t === 'ul' && s.children.length === 0 && s.body[0] === b }, // gen.*
  { sec: '6.13', skip: (s) => /Complexity\]$/.test(s.tag ?? '') }, // cls.*, pkg.*, tal.*
  { sec: '8.3', skip: () => true }, // pow.arcane.*
  { sec: '9.6', owned: (b, s) => b.t === 'ul' && s.num === '9.6' }, // sa.*
  { sec: '10.2', skip: (s) => CLIMATE.test(s.title) }, // sec.*
  { sec: '10.3', owned: (b, s) => b.t === 'table' && CLIMATE.test(s.title) }, // wea.*
  { sec: '10.4', skip: (s) => CLIMATE.test(s.title) }, // scn.*
  { sec: '11.2.1', owned: (b) => b.t === 'table' }, // exp.*
  { sec: '11.2.3', owned: (b, s) => b.t === 'table' && CLIMATE.test(s.title) }, // jny.*
  { sec: '11.2.4', owned: (b, s) => s.level > 4 && townActions(b) }, // town.*
  { sec: '11.2.5', owned: (b, s) => b.t === 'table' && / Roster$/.test(s.name) }, // hire.*
  { sec: '11.2.6', owned: (b, s) => b.t === 'table' && / Roster$/.test(s.name) }, // pet.*
  { sec: '11.3', skip: () => true }, // comp.*
  { sec: '11.4', owned: (b) => b.t === 'table' }, // vet.*
  { sec: '11.5.4', owned: (b, s) => { const at = s.body.findIndex(numbered); return at >= 0 && s.body.indexOf(b) >= at; } }, // tobj.*
  { sec: '11.5.4', owned: (b, s) => b.t === 'table' && /Boss Table$/.test(s.name) }, // tboss.*
];

/** Sections that are conditions, actions, or Reactions have an entry of that kind in place of a rule. */
function special(ctx: Ctx): RuleGen[] {
  const out: RuleGen[] = [];
  const body = (s: Section): [number, number][] => s.body.map((b) => [b.n, b.end]);
  const add = (id: string, s: Section, kind: RuleGen['kind'], rest: Partial<RuleGen> = {}): void => {
    if (s.children.length) fail(s.n, `${s.title} has subsections`);
    out.push(entryOf(ctx, id, s.name, body(s), { kind, sec: must(s.num ?? s.parent?.num, s.n, 'no section number'), anchor: s.anchor, ...costOf(s.tag, s.n), ...rest }));
  };

  const conditions = ctx.sec('5.9');
  expectCount('conditions', conditions.children.length, 16, conditions.n);
  // '... the negative conditions are **A**, **B**, and **C**. **D** and **E** are not negative conditions.'
  const [, yes, no] = must(conditions.body.map((b) => (b.t === 'p' ? /the negative conditions are ([^.]*)\. ([^.]*) are not negative conditions\./.exec(b.x) : null)).find((m) => m),
    conditions.n, 'no list of negative conditions');
  const base = (x: string): string => x.replace(/\s*\[[^\]]*\]$/, '');
  const negative = new Set(boldTerms(yes).map(base));
  const other = new Set(boldTerms(no).map(base));
  for (const s of conditions.children) {
    if (negative.has(s.name) === other.has(s.name)) fail(s.n, `is ${s.name} a negative condition?`);
    add(`cond.${slug(s.name)}`, s, 'condition', { negative: negative.has(s.name) });
    negative.delete(s.name);
  }
  if (negative.size) fail(conditions.n, `negative conditions without an entry: ${[...negative].join(', ')}`);

  const reactions = ctx.sec('5.5');
  expectCount('Reactions', reactions.children.length, 4, reactions.n);
  for (const s of reactions.children) add(`react.${slug(s.name)}`, s, 'reaction');

  // An action is its own section if it has one, and its row in the table of universal actions if not.
  const universal = ctx.sec('4.2');
  const own = new Map([...subtree(ctx.sec('4')), ...subtree(ctx.sec('5'))].filter((s) => s.tag && s.parent !== reactions && s.parent !== conditions).map((s) => [s.name, s]));
  const rows = records(onlyTable(universal), ['Action', 'AP Cost', 'Effect']);
  expectCount('universal actions', rows.length, 14, universal.n);
  for (const { n, cell } of rows) {
    const name = plain(cell.Action);
    const s = own.get(name);
    if (s) {
      const ap = num(cell['AP Cost'].replace(/ AP$/, ''), n);
      if (costOf(s.tag, s.n).cost?.ap !== ap) fail(n, `${name} costs ${cell['AP Cost']} here and ${s.tag} at line ${s.n}`);
      add(`act.${slug(name)}`, s, 'action');
      own.delete(name);
    } else {
      const cost = /^\d+ AP$/.test(cell['AP Cost']) ? costOf(`[${cell['AP Cost']}]`, n) : {};
      out.push(entry(ctx, `act.${slug(name)}`, name, { n }, { kind: 'action', sec: universal.num!, anchor: universal.anchor, ...cost }));
    }
  }
  for (const s of own.values()) fail(s.n, `${s.title} has a cost but is not a universal action`);

  const injuries = ctx.sec('5.8.1');
  const t = onlyTable(injuries);
  expectCount('Injuries', t.rows.length, 20, t.n);
  const name = column(t, 'Result');
  const rolls = t.rows.map((r) => num(r.cells[0], r.n) ?? fail(r.n, 'an Injury without a die result'));
  checkRolls(rolls.map((r) => [r, r]), 20, t.n);
  t.rows.forEach((r, i) => out.push(entry(ctx, `inj.${rolls[i]}`, plain(r.cells[name]), r, { kind: 'injury', sec: injuries.num!, anchor: injuries.anchor, roll: rolls[i] })));
  return out;
}

const rules: ExtractModule = {
  name: 'rules',
  run(ctx) {
    const kinds = special(ctx);
    const taken = new Set(kinds.filter((e) => e.kind !== 'injury').map((e) => e.anchor));
    taken.delete(ctx.sec('4.2').anchor);
    const within = (s: Section, num: string): boolean => { for (let p: Section | null = s; p; p = p.parent) if (p.num === num) return true; return false; };
    const skip = (s: Section): boolean => taken.has(s.anchor) || ELSEWHERE.some((x) => x.skip && s.num !== x.sec && within(s, x.sec) && x.skip(s));
    const owned = (b: Block, s: Section): boolean => ELSEWHERE.some((x) => x.owned && within(s, x.sec) && x.owned(b, s));
    // Chapters 8 and 9 hold rules in prose up to 8.3 and 9.6; other modules own the rest.
    const last: Record<string, string> = { 8: '8.3', 9: '9.6' };
    const prose = ruleRoots(ctx).filter((c) => !['7', 'A', 'B'].includes(c.num!)).flatMap((c) => {
      const end = last[c.num!] ? ctx.sec(last[c.num!]).end : Infinity;
      return proseRules(ctx, c, { skip: (s) => s.n > end || skip(s), owned });
    });
    const all = [...prose, ...kinds].sort((a, b) => a.lines[0] - b.lines[0] || b.lines[1] - a.lines[1]);
    const oddities: Oddity[] = [];
    const n = (kind: RuleGen['kind']): number => all.filter((e) => e.kind === kind).length;
    return { files: {}, ledger: [], rules: all, oddities, counts: { rules: n('rule'), conditions: n('condition'), actions: n('action'), reactions: n('reaction'), injuries: n('injury') } };
  },
};
export default rules;

// Ledger entries for rules in prose: one for each numbered or titled subsection, and one for each titled paragraph.
import type { RuleGen } from '../../src/data/gen.ts';
import type { Block } from './blocks.ts';
import { entry, entryOf } from './context.ts';
import type { Ctx } from './context.ts';
import { isCost, parseCost } from './dice.ts';
import { fail } from './error.ts';
import { isExample, isFlavour, isIntro, labelled } from './inline.ts';
import type { Labelled } from './inline.ts';
import { sectionNumber, subtree } from './sections.ts';
import type { Section } from './sections.ts';
import { slug } from './slug.ts';

export interface ProseOptions {
  /** Sections to leave out, with everything under them, because other entries cover them. */
  skip?: (s: Section) => boolean;
  /** Blocks to leave out of a section's own body, because other entries cover them (table rows, ability lists). */
  owned?: (b: Block, s: Section) => boolean;
}

/** 'rule.5-8-1', or 'rule.5-8.wounds' for a titled subsection, under the nearest printed number. */
export function ruleId(s: Section, title?: string): string {
  const base = `rule.${sectionNumber(s).toLowerCase().replace(/\./g, '-')}`;
  if (title !== undefined) return `${base}.${slug(title)}`;
  return s.num ? base : `${base}.${slug(s.name.replace(/\s*\([^()]*\)$/, ''))}`;
}

/** Printed cost in a heading or a label, as RuleGen keeps it. */
export function costOf(tag: string | undefined, line: number): Pick<RuleGen, 'cost'> {
  return tag && isCost(tag) ? { cost: parseCost(tag, line) } : {};
}

/** A paragraph that states no rule by its shape: flavour, or an example. */
const fluff = (b: Block): boolean => (b.t === 'p' || b.t === 'q') && (isFlavour(b.x) || isExample(b.x));
const intro = (b: Block): boolean => b.t === 'p' && isIntro(b.x);

/** The bold title of a paragraph such as '**Universal Rounding:** ...', if it has one. */
function titleOf(b: Block): Labelled | null {
  if (b.t !== 'p' && b.t !== 'q') return null;
  const l = labelled(b.x);
  return l && l.closed && l.text !== '' ? l : null;
}

/**
 * Rules in the prose under `root`, in book order. Each section gives one entry for its own body, up to the next heading.
 * A titled paragraph becomes an entry of its own if its title leads only one paragraph under `root` (a label that comes
 * back, such as a mode or a field, is not a title). A section left with only flavour, examples, or a chapter's or a
 * list's plain introduction gives no entry.
 */
export function proseRules(ctx: Ctx, root: Section, opts: ProseOptions = {}): RuleGen[] {
  const sections: Section[] = [];
  const visit = (s: Section): void => { if (!opts.skip?.(s)) { sections.push(s); s.children.forEach(visit); } };
  visit(root);
  const mine = new Map(sections.map((s) => [s, s.body.filter((b) => b.t !== 'hr' && !opts.owned?.(b, s))]));
  const count = new Map<string, number>();
  for (const blocks of mine.values()) for (const b of blocks) {
    const t = titleOf(b)?.name;
    if (t) count.set(t, (count.get(t) ?? 0) + 1);
  }
  const out: RuleGen[] = [];
  for (const s of sections) {
    const base = { kind: 'rule' as const, sec: sectionNumber(s), anchor: s.anchor };
    const all = mine.get(s)!;
    const titled = all.filter((b) => { const t = titleOf(b); return t && count.get(t.name) === 1; });
    const rest = all.filter((b) => !titled.includes(b));
    const lead = s.level <= 2 || all.length < s.body.filter((b) => b.t !== 'hr').length;
    if (!rest.every((b) => fluff(b) || (lead && intro(b)))) {
      out.push(entryOf(ctx, ruleId(s), s.name, rest.map((b): [number, number] => [b.n, b.end]), { ...base, ...costOf(s.tag, s.n) }));
    }
    for (const b of titled) {
      const t = titleOf(b)!;
      out.push(entry(ctx, ruleId(s, t.name), t.name, b, { ...base, ...costOf(t.tag, b.n) }));
    }
  }
  return out.sort((a, b) => a.lines[0] - b.lines[0] || b.lines[1] - a.lines[1]);
}

/** A place that holds no ledger entry yet: used by the orphan list. */
export interface Unit { a: number; b: number; s: Section; block: Block; mark: 'open' | 'flavour' | 'example' | 'intro' }
/** Every paragraph, list item, and table row under a section, with what its shape says about it. */
export function units(s: Section): Unit[] {
  return subtree(s).flatMap((x) => {
    const first = x.body.find((b) => !fluff(b) && b.t !== 'hr');
    const more = x.children.length > 0 || x.body.length > 1;
    return x.body.flatMap((block): Unit[] => {
      const u = (a: number, b: number, mark: Unit['mark'] = 'open'): Unit => ({ a, b, s: x, block, mark });
      switch (block.t) {
        case 'h': return fail(block.n, 'a heading inside a section body');
        case 'hr': return [];
        case 'ul': case 'ol': return block.items.map((i) => u(i.n, i.end));
        case 'table': return block.rows.map((r) => u(r.n, r.n));
        default: {
          const mark = isExample(block.x) ? 'example' : isFlavour(block.x) ? 'flavour' : block === first && more && intro(block) ? 'intro' : 'open';
          return [u(block.n, block.end, mark)];
        }
      }
    });
  });
}

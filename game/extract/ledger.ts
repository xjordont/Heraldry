// The coverage ledger: one entry for each rule that does something, and the paragraphs that no entry covers.
import type { LedgerEntry, LedgerInput, Orphan, Sourced } from '../src/data/gen.ts';
import { chapterOf, fail, hashText, IdSet, sectionNumber, units } from './lib/index.ts';
import type { Ctx, Section, Unit } from './lib/index.ts';

/**
 * Everything that states rules: chapters 2 to 11, Appendices A and B, and, from chapter 1, what a game needs, its goals, and
 * which rule wins (1.4 to 1.6). The rest of chapter 1 is lore, and an overview of what later chapters define. Appendix C is a
 * reference, which never overrides the main text (1.6).
 */
export function ruleRoots(ctx: Ctx): Section[] {
  return ctx.sections.filter((s) => (s.level === 2 && /^(?:[2-9]|1[01]|A|B)$/.test(s.num ?? '')) || (s.level === 3 && /^1\.[4-9]$/.test(s.num ?? '')));
}

/** Gate that audits a chapter's entries. */
function gateOf(ctx: Ctx, line: number): string {
  const at = ctx.at(line);
  const ch = chapterOf(at).num;
  if ((ch !== undefined && /^[2-5]$/.test(ch)) || (ch === '1' && ruleRoots(ctx).some((s) => s.n <= at.n && at.n <= s.end))) return 'G2';
  if (ch === 'A' || ch === 'B') return 'G3';
  if (ch !== undefined && /^[6-9]$/.test(ch)) return 'G4';
  if (ch === '10') return 'G5';
  if (ch === '11') return 'G7';
  return fail(line, `no gate audits chapter ${ch ?? '(none)'}`);
}

/** Throws unless the entry holds the manuscript's own text for its lines, and the hash of that text. */
function checkSource(ctx: Ctx, e: Sourced): void {
  const runs = e.parts ?? [e.lines];
  const text = runs.map(([a, b]) => ctx.ms.slice(a, b)).join('\n\n');
  if (e.text !== text) fail(e.lines[0], `the text of ${e.id} is not the manuscript's text for its lines`);
  if (e.hash !== hashText(text)) fail(e.lines[0], `the hash of ${e.id} does not match its text`);
}

/** Merges the entries of every module, in book order. Rejects a duplicate id. */
export function mergeLedger(ctx: Ctx, inputs: LedgerInput[]): LedgerEntry[] {
  const ids = new IdSet();
  return inputs.map(({ kind, e }): LedgerEntry => {
    ids.claim(e.id, e.lines[0]);
    checkSource(ctx, e);
    return { id: e.id, kind, name: e.name, lines: e.lines, ...(e.parts ? { parts: e.parts } : {}), textHash: e.hash, gate: gateOf(ctx, e.lines[0]) };
  }).sort((a, b) => a.lines[0] - b.lines[0] || b.lines[1] - a.lines[1] || (a.id < b.id ? -1 : 1));
}

/** Every paragraph, list item, and run of table rows under `ruleRoots` that no entry covers. */
export function findOrphans(ctx: Ctx, entries: LedgerEntry[]): Orphan[] {
  const covered = new Uint8Array(ctx.ms.lines.length + 2);
  for (const e of entries) for (const [a, b] of e.parts ?? [e.lines]) covered.fill(1, a, b + 1);
  const free = (u: Unit): boolean => {
    for (let n = u.a; n <= u.b; n++) if (!covered[n] && ctx.ms.line(n).trim()) return true;
    return false;
  };
  const out: Orphan[] = [];
  let last: Unit | null = null;
  for (const c of ruleRoots(ctx)) {
    for (const u of units(c)) {
      if (!free(u)) { last = null; continue; }
      const prev = out[out.length - 1];
      // Table rows next to each other make one orphan.
      if (last && last.block === u.block && u.block.t === 'table') prev.lines[1] = u.b;
      else out.push({ lines: [u.a, u.b], sec: sectionNumber(u.s), mark: u.mark, text: ctx.ms.line(u.a).trim().slice(0, 160) });
      last = u;
    }
  }
  return out;
}

/** Orphans by mark, for the summary. */
export function countMarks(orphans: Orphan[]): Record<Orphan['mark'], number> {
  const out = { open: 0, intro: 0, example: 0, flavour: 0 };
  for (const o of orphans) out[o.mark]++;
  return out;
}

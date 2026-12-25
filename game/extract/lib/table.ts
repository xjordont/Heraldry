// Reading table rows by column name, and reading cells.
import type { Row, TableBlock } from './blocks.ts';
import { fail } from './error.ts';
import { plain } from './inline.ts';

/** Index of a column by its printed header. Throws if the table has none, or two. */
export function column(t: TableBlock, header: string): number {
  const at = t.head.map((h, i) => (plain(h) === header ? i : -1)).filter((i) => i >= 0);
  if (at.length !== 1) fail(t.n, `table has ${at.length} columns named ${header} (it has ${t.head.join(', ')})`);
  return at[0];
}

/** Rows as records keyed by the printed header, each with its line. Checks that the header is exactly `expect` if given. */
export function records(t: TableBlock, expect?: string[]): { n: number; cell: Record<string, string>; row: Row }[] {
  const head = t.head.map(plain);
  if (expect && head.join('|') !== expect.join('|')) fail(t.n, `table header is ${head.join(', ')}; expected ${expect.join(', ')}`);
  if (new Set(head).size !== head.length) fail(t.n, 'table repeats a column name');
  return t.rows.map((row) => ({ n: row.n, cell: Object.fromEntries(head.map((h, i) => [h, row.cells[i]])), row }));
}

/** A number in a cell: '12', '12c', '10"', '+5', '-2', '7%', '**4**'. A lone '-' is null. Anything else throws. */
export function num(cell: string, line: number): number | null {
  const x = plain(cell).trim();
  if (x === '-') return null;
  const m = /^([+-]?\d+)(?:c|"|%)?$/.exec(x);
  if (!m) fail(line, `expected a number, found: ${x}`);
  return parseInt(m[1], 10);
}

/** A die result or a range: '7', '16–20', '01–23', '82–100'. */
export function rollRange(cell: string, line: number): [number, number] {
  const m = /^(\d+)(?:\s*[–-]\s*(\d+))?$/.exec(plain(cell).trim());
  if (!m) fail(line, `expected a die result or a range, found: ${cell}`);
  const a = parseInt(m[1], 10);
  const b = m[2] === undefined ? a : parseInt(m[2], 10);
  if (b < a) fail(line, `range runs backwards: ${cell}`);
  return [a, b];
}

/** Throws unless the ranges cover 1 to `sides` once each, in order. */
export function checkRolls(rolls: [number, number][], sides: number, line: number): void {
  let next = 1;
  for (const [a, b] of rolls) {
    if (a !== next) fail(line, `die results skip or repeat: expected ${next}, found ${a}`);
    next = b + 1;
  }
  if (next !== sides + 1) fail(line, `die results end at ${next - 1}, not ${sides}`);
}

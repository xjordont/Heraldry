// Line numbers of an earlier manuscript, carried to the active one. maps.ts and figures/src/scenario_specs.json cite lines
// of RC529; the patterns read at each line check that the words are still there.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readManuscript, REPO, sha256 } from './source.ts';

interface Versions { revisions: { number: number; path: string; sha256: string }[] }

/** Pairs of equal lines, 0-based, in order: a longest common subsequence (Myers). */
function common(a: readonly string[], b: readonly string[]): [number, number][] {
  let lo = 0;
  while (lo < a.length && lo < b.length && a[lo] === b[lo]) lo++;
  let hiA = a.length, hiB = b.length;
  while (hiA > lo && hiB > lo && a[hiA - 1] === b[hiB - 1]) { hiA--; hiB--; }
  const ids = new Map<string, number>(); const id = (s: string): number => { let v = ids.get(s); if (v === undefined) { v = ids.size; ids.set(s, v); } return v; };
  const x0 = a.slice(lo, hiA).map(id), y0 = b.slice(lo, hiB).map(id), n = x0.length, m = y0.length, max = n + m, off = max + 1;
  const v = new Int32Array(2 * max + 3); const trace: Int32Array[] = [];
  let depth = -1;
  for (let d = 0; d <= max && depth < 0; d++) {
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && x0[x] === y0[y]) { x++; y++; }
      v[off + k] = x;
      if (x >= n && y >= m) { depth = d; break; }
    }
    trace.push(v.slice(off - d, off + d + 1));
  }
  const pairs: [number, number][] = [];
  for (let i = a.length - 1, j = b.length - 1; i >= hiA; i--, j--) pairs.push([i, j]);
  let x = n, y = m;
  for (let d = depth; d > 0; d--) {
    const prev = trace[d - 1], get = (k: number): number => prev[k + d - 1], k = x - y;
    const pk = k === -d || (k !== d && get(k - 1) < get(k + 1)) ? k + 1 : k - 1, px = get(pk), start = pk === k + 1 ? px : px + 1;
    while (x > start && y > start - k) { x--; y--; pairs.push([lo + x, lo + y]); }
    x = px; y = px - pk;
  }
  while (x > 0 && y > 0) { x--; y--; pairs.push([lo + x, lo + y]); }
  for (let i = lo - 1; i >= 0; i--) pairs.push([i, i]);
  return pairs.reverse();
}

/** Every line of release candidate `rc`, checked against versions.json, for a document that cites that revision's words. */
export function readRevision(rc: number): string[] {
  const versions = JSON.parse(readFileSync(join(REPO, 'source/versions.json'), 'utf8')) as Versions;
  const rev = versions.revisions.find((r) => r.number === rc);
  if (!rev) throw new Error(`source/versions.json has no revision ${rc}`);
  const bytes = readFileSync(join(REPO, rev.path));
  if (sha256(bytes) !== rev.sha256) throw new Error(`${rev.path}: sha256 differs from versions.json`);
  return bytes.toString('utf8').split('\n');
}

const cache = new Map<number, (n: number) => number>();

/**
 * Maps line n of release candidate `rc` to the active manuscript, both 1-based. An equal line maps to itself. A changed line
 * maps to the same place among the lines that replaced it, or to the last of them. A line that was removed outright throws.
 */
export function lineMap(rc: number): (n: number) => number {
  const hit = cache.get(rc);
  if (hit) return hit;
  const ms = readManuscript();
  if (ms.rc === rc) { const same = (n: number): number => n; cache.set(rc, same); return same; }
  const old = readRevision(rc);
  const to = new Int32Array(old.length).fill(-1);
  const pairs = common(old, ms.lines);
  let pa = -1, pb = -1;
  for (const [i, j] of [...pairs, [old.length, ms.lines.length] as [number, number]]) {
    for (let k = pa + 1; k < i; k++) if (j > pb + 1) to[k] = Math.min(pb + 1 + (k - pa - 1), j - 1);
    if (i < old.length) to[i] = j;
    pa = i; pb = j;
  }
  const f = (n: number): number => {
    const j = to[n - 1];
    if (j === undefined || j < 0) throw new Error(`line ${n} of RC${rc} has no line in RC${ms.rc}`);
    return j + 1;
  };
  cache.set(rc, f);
  return f;
}

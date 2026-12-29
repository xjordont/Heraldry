// The manuscript that the game plays by: found through ../source/versions.json, verified, and read once.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Absolute path of `game/`. */
export const GAME = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** Absolute path of the repository. */
export const REPO = join(GAME, '..');
/**
 * The release candidate that the game is built from. The book goes on by itself, and a new one is taken in on purpose, together with its figures in `BASE`:
 * see "When the manuscript changes" in README.md.
 */
export const RC = 532;
/** The figures and the measured scenario maps as they were for `RC`, copied from ../figures/. */
export const BASE = join(GAME, 'extract', 'base');

export interface Manuscript {
  /** Release candidate number. */
  rc: number;
  /** Path relative to the repository. */
  path: string;
  sha256: string;
  /** Every line without its newline. `lines[0]` is line 1; prefer `line(n)`. */
  lines: string[];
  /** Line n, 1-based. */
  line(n: number): string;
  /** Exact text of lines a to b, inclusive, joined with newlines. */
  slice(a: number, b: number): string;
}

/** sha256 in hex. */
export function sha256(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

interface Versions { revisions: { number: number; path: string; sha256: string }[] }

let cached: Manuscript | null = null;

/** The manuscript of `RC`, checked against versions.json. Read once for each process. */
export function readManuscript(): Manuscript {
  if (cached) return cached;
  const versions = JSON.parse(readFileSync(join(REPO, 'source/versions.json'), 'utf8')) as Versions;
  const rev = versions.revisions.find((r) => r.number === RC);
  if (!rev) throw new Error(`source/versions.json has no revision ${RC}`);
  const bytes = readFileSync(join(REPO, rev.path));
  const sha = sha256(bytes);
  if (sha !== rev.sha256) throw new Error(`${rev.path}: sha256 is ${sha}, versions.json says ${rev.sha256}`);
  const text = bytes.toString('utf8');
  if (text.includes('\r')) throw new Error(`${rev.path}: unexpected carriage returns`);
  const lines = text.split('\n');
  cached = {
    rc: rev.number, path: rev.path, sha256: sha, lines,
    line: (n) => lines[n - 1] ?? '',
    slice: (a, b) => lines.slice(a - 1, b).join('\n'),
  };
  return cached;
}

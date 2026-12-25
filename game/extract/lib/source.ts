// The manuscript: found through ../source/versions.json, verified, and read once.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Absolute path of `game/`. */
export const GAME = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** Absolute path of the repository. */
export const REPO = join(GAME, '..');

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

interface Versions { current: number; revisions: { number: number; path: string; sha256: string }[] }

let cached: Manuscript | null = null;

/** The active manuscript, checked against versions.json and config/production.json. Read once for each process. */
export function readManuscript(): Manuscript {
  if (cached) return cached;
  const versions = JSON.parse(readFileSync(join(REPO, 'source/versions.json'), 'utf8')) as Versions;
  const rev = versions.revisions.find((r) => r.number === versions.current);
  if (!rev) throw new Error(`source/versions.json has no revision ${versions.current}`);
  const config = JSON.parse(readFileSync(join(REPO, 'config/production.json'), 'utf8')) as { source: string };
  if (config.source !== rev.path) throw new Error(`config/production.json names ${config.source}, versions.json names ${rev.path}`);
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

// What each gate checks. A check is a command, a function that returns an error or null, or a named result in the gate's evidence.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Check } from './gate.ts';

const root = join(import.meta.dirname, '..');
const has = (...ps: string[]): Check => ({
  name: `files: ${ps.join(', ')}`,
  fn: () => { const miss = ps.filter((p) => !existsSync(join(root, p))); return miss.length ? `missing ${miss.join(', ')}` : null; },
});
const mentions = (file: string, words: string[]): Check => ({
  name: `${file} covers ${words.length} hard cases`,
  fn: () => { const t = readFileSync(join(root, file), 'utf8'); const miss = words.filter((w) => !t.includes(w)); return miss.length ? `missing ${miss.join(', ')}` : null; },
});
const HARD = ['(2658)', '(2665)', '(2765)', '(3583)', '(3590)', '(3595)', '(4316)', '(3028)', '(3157)', '(5716)', '(5729)', '(5843)', '(5870)', '(6656)', '(7078)', '(6279)', '(7519)', '(10169)', '(7766)', '(9316)', '(14017)', '(14079)'];

const vitest = (name: string, ...files: string[]): Check => ({ name, cmd: ['npx', 'vitest', 'run', ...files] });
/** Every ledger entry of a gate has to be audited. */
const ledger = (gate: string): Check => ({ name: `ledger entries of ${gate} are audited`, cmd: ['node', 'tools/coverage.ts', '--gate', gate.slice(1)] });

export const GATES: Record<number, Check[]> = {
  0: [
    has('docs/BRIEF.md', 'docs/CONTRACTS.md', 'docs/RULINGS.md', 'docs/DECISIONS.md', 'docs/PROGRESS.md', 'CLAUDE.md', 'src/engine/types.ts', 'src/data/gen.ts', 'tools/setup.sh'),
    { name: 'CLAUDE.md is under 40 lines', fn: () => { const n = readFileSync(join(root, 'CLAUDE.md'), 'utf8').trimEnd().split('\n').length; return n < 40 ? null : `${n} lines`; } },
    { name: '13 role files', fn: () => { const n = readdirSync(join(root, 'docs/roles')).length; return n >= 13 ? null : `${n}`; } },
    { name: 'art pulled', fn: () => {
      const dir = join(root, '../assets/art/ink');
      const f = readdirSync(dir).filter((x) => x.endsWith('.png'));
      const small = f.filter((x) => statSync(join(dir, x)).size < 1000);
      return f.length >= 346 && !small.length ? null : `${f.length} files, ${small.length} still LFS pointers`;
    } },
    mentions('docs/CONTRACTS.md', HARD),
    { name: 'type check', cmd: ['npm', 'run', '-s', 'typecheck'] },
    { name: 'build', cmd: ['npm', 'run', '-s', 'build'] },
    { name: 'opens from disk in three browsers', cmd: ['npm', 'run', '-s', 'smoke'] },
    { name: 'state-copy benchmark', evidence: 'state-copy' },
  ],  1: [
    { name: 'counts of section 7', cmd: ['node', 'tools/counts.ts'] },
    vitest('extractor tests', 'tests/unit/extract-adventures.test.ts', 'tests/unit/extract-bundle.test.ts', 'tests/unit/extract-characters.test.ts', 'tests/unit/extract-core.test.ts', 'tests/unit/extract-equipment.test.ts', 'tests/unit/extract-monsters.test.ts'),
    { name: 'the ledger matches the parser', cmd: ['node', 'tools/coverage.ts'] },
    vitest('38 boards load, and generate', 'tests/unit/maps.test.ts'),
    vitest('art and font payloads', 'tests/unit/art.test.ts'),
    { name: 'payload within its budget', fn: () => { const n = statSync(join(root, '.cache/art.b64')).size / 1e6; return n <= 11 ? null : `art is ${n.toFixed(2)} MB of base64 (hard limit 11)`; } },
    { name: 'build', cmd: ['npm', 'run', '-s', 'build'] },
    { name: 'Codex renders every section and table', evidence: 'codex' },
    { name: 'art payload measured', evidence: 'art' },
  ],
  2: [
    vitest('worked example, Examples of chapters 2 to 5, and rules tests', 'tests/golden'),
    vitest('24 ready-made Heroes', 'tests/unit/heroes.test.ts'),
    vitest('properties', 'tests/property/engine.test.ts'),
    ledger('G2'),
    { name: 'property tests over 10,000 random activations', evidence: 'properties' },
    { name: 'full-activation benchmark', evidence: 'activation' },
  ],
};

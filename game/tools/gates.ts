// What each gate checks. A check is a command, a function that returns an error or null, or a named result in the gate's evidence.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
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

/** These reviewers of gate n must have given a verdict. runGate itself refuses a verdict with an open blocker or major finding. */
const judged = (n: number, ...by: string[]): Check => ({ name: `verdicts of ${by.join(', ')}`, fn: () => {
  const v = (JSON.parse(readFileSync(join(root, `docs/evidence/G${n}.json`), 'utf8')) as { verdicts?: { by: string }[] }).verdicts ?? [], miss = by.filter((b) => !v.some((x) => x.by === b));
  return miss.length ? `missing ${miss.join(', ')}` : null;
} });
/** One hash over everything that ends up in the game. */
export function sourceHash(): string {
  const h = createHash('sha256');
  const walk = (d: string): void => { for (const f of readdirSync(join(root, d), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = `${d}/${f.name}`; if (f.isDirectory()) walk(p); else h.update(p).update(readFileSync(join(root, p))); } };
  for (const d of ['src', 'data/generated', 'data/effects', 'data/art']) walk(d);
  return h.digest('hex').slice(0, 16);
}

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
  ],
  1: [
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
  3: [
    vitest('the ready-made Heroes, Learn to Play, and Basic Mode', 'tests/unit/learn.test.ts', 'tests/unit/heroes.test.ts', 'tests/unit/basic.test.ts', 'tests/unit/audit-learn.test.ts', 'tests/unit/audit-heroes.test.ts', 'tests/unit/audit-basic.test.ts'),
    vitest('odds, advice, and the interface', 'tests/unit/advice.test.ts', 'tests/unit/game.test.ts', 'tests/unit/ui.test.ts', 'tests/unit/ui-play.test.ts', 'tests/unit/ui-log.test.ts', 'tests/unit/board.test.ts'),
    ledger('G3'),
    { name: 'no spec is refused', cmd: ['node', 'tools/checkspecs.ts'] },
    { name: 'build', cmd: ['npm', 'run', '-s', 'build'] },
    { name: 'The Courier\'s Strongbox from draft to result, by taps, on a phone and a desktop', evidence: 'play' },
    { name: 'a full static board named from a phone screenshot', evidence: 'static-board' },
    judged(3, 'Playtester', 'Critic'),
  ],
  4: [
    vitest('every content batch', 'tests/unit'),
    ledger('G4'),
    { name: 'no spec is refused', cmd: ['node', 'tools/checkspecs.ts'] },
    { name: 'random battles with every Monster, talent, item, and Power', evidence: 'battles' },
    { name: 'every ability fires at least once', evidence: 'fired' },
  ],
  5: [
    vitest('every scenario', 'tests/scenario'),
    ledger('G5'),
    { name: 'every scenario won and lost in both modes at sizes 1 to 4', evidence: 'outcomes' },
    { name: 'generated maps of every board', evidence: 'maps' },
    judged(5, 'Scenario critic'),
  ],
  6: [
    vitest('the rival AI', 'tests/unit/rival.test.ts', 'tests/unit/audit-rival.test.ts', 'tests/unit/bot.test.ts'),
    { name: 'each level beats the one below', evidence: 'levels' },
    { name: 'styles and pairings are balanced', evidence: 'styles' },
    { name: 'tactical puzzles', evidence: 'puzzles' },
    { name: 'the scripted beginner against Recruit and Warlord', evidence: 'beginner' },
    { name: 'nothing hidden reaches the rival', evidence: 'fair' },
    { name: 'thinking time', evidence: 'time' },
    judged(6, 'Blind reader of styles', 'Playtester'),
  ],
  7: [
    vitest('campaign', 'tests/campaign'),
    ledger('G7'),
    { name: 'whole solo and rival campaigns to every kind of ending', evidence: 'campaigns' },
    { name: 'every ledger balances', evidence: 'balance' },
    { name: 'saves survive reloads and version changes', evidence: 'saves' },
    judged(7, 'Campaign critic'),
  ],
  8: [
    { name: 'type check', cmd: ['npm', 'run', '-s', 'typecheck'] },
    vitest('interface, board, sound, and saves', 'tests/unit/ui.test.ts', 'tests/unit/ui-play.test.ts', 'tests/unit/ui-log.test.ts', 'tests/unit/board.test.ts', 'tests/unit/audio.test.ts', 'tests/unit/save.test.ts'),
    { name: 'every screen at every size', evidence: 'screens' },
    { name: 'the tutorial from the first tap to the end', evidence: 'tutorial' },
    { name: 'accessibility', evidence: 'accessibility' },
    { name: 'the whole rulebook in the Codex', evidence: 'codex' },
    judged(8, 'Newcomer', 'Critic', 'Accessibility reviewer'),
  ],
  9: [
    { name: 'at least 20,000 games and 200 campaigns, and 500 games with the real rival', evidence: 'simulation' },
    { name: 'exact replay in Node and three browsers', evidence: 'replay' },
    { name: 'browser play in three browsers at five sizes, from disk and over HTTP', evidence: 'browsers' },
    { name: 'budgets of size and speed', evidence: 'budgets' },
    { name: 'nothing leaves the computer', evidence: 'offline' },
    { name: 'the second audit of a random 15% of the ledger', evidence: 'second-audit' },
    { name: 'broken on purpose, the tests fail', evidence: 'mutations' },
    { name: 'the evidence belongs to this source', fn: () => { const e = JSON.parse(readFileSync(join(root, 'docs/evidence/G9.json'), 'utf8')) as { source: string }, now = sourceHash(); return e.source.includes(now) ? null : `the evidence is for ${e.source}, and the source is ${now}`; } },
    judged(9, 'Critic'),
  ],
  10: [
    vitest('the whole suite', 'tests'),
    { name: 'coverage of the whole ledger', cmd: ['node', 'tools/coverage.ts', '--gate', '10'] },
    { name: 'build', cmd: ['npm', 'run', '-s', 'build'] },
    { name: 'opens from disk in the browsers of this computer', cmd: ['npm', 'run', '-s', 'smoke'] },
    { name: 'a new ten-minute sample of games', cmd: ['node', 'tools/sample.ts', '--minutes', '10'], timeout: 1_500_000 },
    ...['one file', 'every mode', 'ledger', 'golden tests', 'simulation', 'rival', 'look', 'no arithmetic'].map((x, i): Check => ({ name: `definition of done ${i + 1}: ${x}`, evidence: `done-${i + 1}` })),
  ],
};

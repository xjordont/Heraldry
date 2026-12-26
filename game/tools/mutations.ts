// Checks the checks: breaks one rule at a time in a copy of the game, and the tests must notice each time. `node tools/mutations.ts [--only 3] [--jobs 2]`
// The copy lies in the system's temporary folder, and the game itself is never touched.
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..'), arg = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
/** What is broken: the file, its line as it stands, the line as it is broken, and the tests that must fail. */
const M: { what: string; file: string; from: string; to: string; tests: string[] }[] = [
  { what: 'a Check of 12 fails', file: 'src/engine/flow.ts', from: 'total >= (a.tn ?? 12))', to: 'total > (a.tn ?? 12))', tests: ['tests/golden'] },
  { what: 'a natural 20 may fail', file: 'src/engine/flow.ts', from: 'would = auto || nat === 20 ||', to: 'would = auto ||', tests: ['tests/golden'] },
  { what: 'Advantage takes the lower die', file: 'src/engine/flow.ts', from: 'let nat = adv ? Math.max(...d) :', to: 'let nat = adv ? Math.min(...d) :', tests: ['tests/golden'] },
  { what: 'Resistance and halving round up', file: 'src/engine/hp.ts', from: ' u, p.type, src, a.by, used); p.mult = m.m; p.n = Math.floor(p.n * m.m);', to: ' u, p.type, src, a.by, used); p.mult = m.m; p.n = Math.ceil(p.n * m.m);', tests: ['tests/golden'] },
  { what: 'Armour takes nothing away', file: 'src/engine/hp.ts', from: 'const k = Math.min(p.n, left); p.av = k; p.n -= k; left -= k;', to: 'const k = Math.min(p.n, left); p.av = k; left -= k;', tests: ['tests/golden'] },
  { what: 'an Initiative of 12 lets the Monsters go first', file: 'src/engine/battle.ts', from: 's.monstersFirst = r + n < 12;', to: 's.monstersFirst = r + n <= 12;', tests: ['tests/golden'] },
  { what: 'one scroll can be promised twice', file: 'src/engine/flow.ts', from: "|| (d.st < 2 && d.v?.item !== undefined && !d.v.read", to: "|| (d.st < 0 && d.v?.item !== undefined && !d.v.read", tests: ['tests/unit/sorcery-1.test.ts'] },
  { what: 'Cover does not hide', file: 'src/engine/geom.ts', from: 'if (t === T_COVER || g & TAG.cover) hide[i] = 1;', to: 'if (t === T_COVER || g & TAG.cover) hide[i] = 0;', tests: ['tests/golden'] },
  { what: 'what lasts to the end of the next round ends now', file: 'src/engine/unit.ts', from: "case 'nextRoundEnd': return { t: 'roundEnd', r: s.round + 1 };", to: "case 'nextRoundEnd': return { t: 'roundEnd', r: s.round };", tests: ['tests/golden'] },
  { what: 'an autosave keeps no checksum', file: 'src/save/codec.ts', from: '&& r.sum === sumOf(r)', to: '', tests: ['tests/unit/save.test.ts'] },
];
const run = (dir: string, tests: string[]): Promise<{ code: number; said: string }> => new Promise((ok) => {
  const p = spawn('npx', ['vitest', 'run', ...tests, '--maxWorkers=1', '--reporter=dot', '--testTimeout=120000'], { cwd: dir });
  let t = ''; p.stdout.on('data', (d) => { t += d; }); p.stderr.on('data', (d) => { t += d; });
  p.on('close', (code) => ok({ code: code ?? 1, said: /^ *Tests +(\d.*)$/m.exec(t.replace(/\x1b\[[0-9;]*m/g, ''))?.[1] ?? t.slice(-200) }));
});
const only = arg('only', ''), list = M.filter((_, i) => !only || Number(only) === i + 1), out: { what: string; seen: boolean; said: string }[] = [];
await Promise.all(Array.from({ length: Number(arg('jobs', '3')) }, async () => {
  const top = mkdtempSync(join(tmpdir(), 'heraldry-broken-')), dir = join(top, 'game');
  cpSync(root, dir, { recursive: true, filter: (p) => !/\/(node_modules|\.cache|dist)(\/|$)/.test(p.slice(root.length)) });
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'));
  for (const x of ['source', 'config', 'assets', 'figures']) symlinkSync(join(root, '..', x), join(top, x));
  symlinkSync(join(root, '.cache'), join(dir, '.cache'));
  for (let m = list.shift(); m; m = list.shift()) {
    const f = join(dir, m.file), was = readFileSync(f, 'utf8');
    if (was.split(m.from).length !== 2) { out.push({ what: m.what, seen: false, said: `the line to break stands ${was.split(m.from).length - 1} times in ${m.file}` }); continue; }
    writeFileSync(f, was.replace(m.from, m.to));
    const r = await run(dir, m.tests);
    writeFileSync(f, was);
    out.push({ what: m.what, seen: r.code !== 0 && /failed/.test(r.said), said: r.said });
    console.log(`${out.at(-1)!.seen ? 'seen  ' : 'MISSED'}  ${m.what}: ${r.said}`);
  }
  rmSync(top, { recursive: true, force: true });
}));
const missed = out.filter((x) => !x.seen);
for (const x of missed) console.log(`MISSED  ${x.what}: ${x.said}`);
console.log(JSON.stringify({ broken: out.length, seen: out.length - missed.length }));
process.exit(missed.length ? 1 : 0);

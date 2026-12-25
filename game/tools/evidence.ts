// The evidence for gate 2, measured by the engine itself: `node tools/evidence.ts 2`.
// 10,000 random activations with the invariants and the replay checked, and what a whole activation costs, each in a few processes at once.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..'), arg = process.argv.slice(2);
interface Part { acts: number; games: number; bad: string[]; ends: Record<string, number>; party: number[]; monsters: number[] }

if (arg[0] === 'part') {
  const { play } = await import('./play.ts'), { loadAll, newGame } = await import('./load.ts'), { step } = await import('../src/engine/index.ts'), { picker, randomAnswer } = await import('../src/ai/random.ts');
  const { db } = await loadAll(), k = Number(arg[1]), of = Number(arg[2]), need = Number(arg[3]) / of;
  const out: Part = { acts: 0, games: 0, bad: [], ends: {}, party: [], monsters: [] };
  for (let i = 0; out.acts < need; i++) {
    const seed = 100_001 + k + i * of, learn = seed % 5 === 0;
    const r = play(db, { seed, scenario: learn ? 'scn.learn-1' : 'scn.basic-1', size: learn ? 2 : 1 + ((seed >> 2) % 4) }, { replay: seed % 3 === 0 });
    if (r.bad?.length) out.bad.push(...r.bad.map((x) => `seed ${seed}: ${x}`));
    out.acts += r.acts; out.games++;
    const e = `${r.grade ?? r.end ?? '?'}`; out.ends[e] = (out.ends[e] ?? 0) + 1;
  }
  // The time of a whole activation: every answer between its first question and the next activation.
  for (let i = 0; i < 6; i++) {
    const pick = picker(500 + k + i * of);
    let r = newGame(db, { seed: 500 + k + i * of, scenario: 'scn.basic-1', size: 4 }, pick), ms = 0, n = 0;
    while (r.next && n++ < 3000) {
      const d = randomAnswer(r.state, r.next, pick), t = process.hrtime.bigint();
      r = step(r.state, d);
      const took = Number(process.hrtime.bigint() - t) / 1e6, starts = r.events.filter((e) => e.t === 'act.start').length;
      if (r.state.phase === 'monster' && starts) out.monsters.push(took / starts);
      else { ms += took; if (starts) { if (i) out.party.push(ms); ms = 0; } }
    }
  }
  console.log(JSON.stringify(out));
} else {
  const n = Number(arg[1] ?? 12_000), parts = await Promise.all([0, 1, 2, 3].map((k) => new Promise<Part>((ok, no) => {
    const p = spawn(process.execPath, [import.meta.filename, 'part', String(k), '4', String(n)], { cwd: root }); let s = '', e = '';
    p.stdout.on('data', (x) => { s += x; }); p.stderr.on('data', (x) => { e += x; });
    p.on('close', (c) => { if (c) no(new Error(e.slice(-2000))); else ok(JSON.parse(s.trim().split('\n').at(-1)!) as Part); });
  })));
  const sum = (f: (p: Part) => number): number => parts.reduce((a, p) => a + f(p), 0), bad = parts.flatMap((p) => p.bad);
  const at = (l: number[], q: number): string => { const s = [...l].sort((a, b) => a - b); return (s[Math.floor((s.length - 1) * q)] ?? 0).toFixed(2); };
  const ends: Record<string, number> = {}; for (const p of parts) for (const [k, v] of Object.entries(p.ends)) ends[k] = (ends[k] ?? 0) + v;
  const party = parts.flatMap((p) => p.party), mon = parts.flatMap((p) => p.monsters), dir = join(root, 'docs/evidence'), file = join(dir, 'G2.json');
  const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as { results?: object } : {};
  const results = { ...(old.results ?? {}),
    properties: { pass: bad.length === 0 && sum((p) => p.acts) >= 10_000, detail: `${sum((p) => p.acts)} random activations in ${sum((p) => p.games)} games of scn.basic-1 and scn.learn-1, sizes 1 to 4: ${bad.length} broken invariants, stalls, or replays that differ. Endings: ${Object.entries(ends).map(([k, v]) => `${k} ${v}`).join(', ')}${bad.length ? `. First: ${bad.slice(0, 3).join(' | ')}` : ''}` },
    activation: { pass: party.length > 100, detail: `A whole activation of a Hero, every answer together: ${at(party, 0.5)} ms in the middle, ${at(party, 0.95)} ms at the 95th percentile (${party.length} measured). A Monster's: ${at(mon, 0.5)} ms and ${at(mon, 0.95)} ms (${mon.length} steps). Four processes on four cores, Node ${process.version}` } };
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify({ gate: 'G2', when: new Date().toISOString().slice(0, 10), source: 'node tools/evidence.ts 2', results }, null, 2) + '\n');
  console.log(JSON.stringify(results, null, 1)); if (bad.length) process.exitCode = 1;
}

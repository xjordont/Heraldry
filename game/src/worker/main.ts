// The rival's own thread: a classic script around the planner. src/boot.ts starts it wherever there is no page, and src/worker/client.ts makes the worker from the text of the page's own script.
// It runs in a Web Worker and in a worker thread of Node, and keeps nothing between two questions but the rules.
import { openCampaign } from '../campaign/index.ts';
import { loadDb } from '../data/load.ts';
import { init } from '../engine/index.ts';
import { CUSTOM_FILES, EFFECT_FILES, SCENARIO_FILES } from '../gen/content.ts';
import { think } from '../rival/think.ts';
import type { FromWorker, ToWorker } from './protocol.ts';

interface Port { postMessage(m: unknown): void; on?(t: 'message', f: (m: unknown) => void): void }
interface Node { getBuiltinModule?(id: string): { parentPort: Port | null } | undefined }
const node = (globalThis as { process?: Node }).process?.getBuiltinModule?.('node:worker_threads')?.parentPort ?? null;
const say = (m: FromWorker): void => { if (node) node.postMessage(m); else (globalThis as unknown as Port).postMessage(m); };
const line: Extract<ToWorker, { t: 'ask' }>[] = [];
let ready = false, busy = false;

async function open(data: string): Promise<void> {
  const db = await loadDb({ data });
  const problems = init(db.raw as never, { effects: EFFECT_FILES, customs: CUSTOM_FILES, scenarios: SCENARIO_FILES });
  // The battles of a campaign bring rules of their own.
  problems.push(...openCampaign(db));
  ready = true;
  say({ t: 'ready', problems });
  void work();
}
/** One question after the other, with a breath in between, so that a question can still be dropped. */
async function work(): Promise<void> {
  if (busy || !ready) return;
  busy = true;
  for (let q = line.shift(); q; q = line.shift()) {
    try { say({ t: 'answer', id: q.id, ...think(q.view, q.ask, { level: q.level, way: q.style ?? null, seed: q.seed, mercy: q.mercy ?? false }) }); } catch (e) { say({ t: 'failed', id: q.id, why: String((e as Error)?.message ?? e) }); }
    await new Promise((ok) => setTimeout(ok));
  }
  busy = false;
}
function hear(m: ToWorker): void {
  if (m.t === 'open') void open(m.data).catch((e: unknown) => say({ t: 'failed', id: -1, why: String((e as Error)?.message ?? e) }));
  else if (m.t === 'ask') { line.push(m); void work(); } else { const i = line.findIndex((x) => x.id === m.id); if (i >= 0) line.splice(i, 1); }
}
if (node) node.on!('message', (m) => hear(m as ToWorker));
else (globalThis as unknown as { onmessage: (e: MessageEvent) => void }).onmessage = (e) => hear(e.data as ToWorker);

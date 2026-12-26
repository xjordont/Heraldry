// The page's end of the rival's worker. It starts the worker if there can be one, hands it questions, and thinks on the main thread when there is none,
// or when the worker fails. What has been asked ahead of time, while the page still shows the last action, is answered from there.
import { think } from '../rival/think.ts';
import type { Answer, FromWorker, Question, ToWorker } from './protocol.ts';

export interface WorkerLike { postMessage(m: unknown): void; terminate(): unknown; onmessage?: ((e: MessageEvent) => void) | null; onerror?: ((e: ErrorEvent) => void) | null; on?(t: string, f: (m: unknown) => void): unknown }
export interface Brain {
  /** Thinks about a question. The same question asked twice is thought about once. */
  ask(q: Question): Promise<Answer>;
  /** Starts to think about a question that will be asked. Nobody waits for it. */
  ahead(q: Question): void;
  /** Where the thinking is done just now. */
  readonly where: 'worker' | 'page';
  close(): void;
}
export interface BrainOptions {
  /** The text of the worker's script (#hs-run), and the packed rules data (#hs-data). Without them everything runs on the page. */
  script?: string | null; data?: string | null;
  /** Makes the worker: a Blob in a page, a worker thread in Node. Throw to say that there is none. */
  make?: (script: string) => WorkerLike;
  /** Milliseconds after which the page takes a question back from a worker that says nothing. It only ever happens to a worker that has died. */
  patience?: number;
}
const inPage = (script: string): WorkerLike => { const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' })); try { return new Worker(url) as unknown as WorkerLike; } finally { setTimeout(() => URL.revokeObjectURL(url), 30_000); } };
/** All that an answer rests on. After an undo another question can have the same number, and differ in no more than a condition or a roll, so nothing is left out. */
const same = (q: Question): string => JSON.stringify([q.ask, q.level, q.style ?? null, q.seed, q.mercy ?? false, q.view]);

export function brain(o: BrainOptions): Brain {
  let w: WorkerLike | null = null, n = 0;
  const wait = new Map<number, { q: Question; ok: (a: Answer) => void; no: (e: unknown) => void }>(), known = new Map<string, Promise<Answer>>();
  // A breath first, so that the page draws what it has.
  const here = async (q: Question): Promise<Answer> => { await new Promise<void>((ok) => { setTimeout(ok); }); return think(q.view, q.ask, { level: q.level, way: q.style ?? null, seed: q.seed, mercy: q.mercy ?? false }); };
  /** The worker is gone: the page answers what is still open. */
  const lost = (): void => { const x = w; w = null; try { x?.terminate(); } catch { /* It is gone already. */ } for (const [id, y] of [...wait]) { wait.delete(id); here(y.q).then(y.ok, y.no); } };
  const hear = (m: FromWorker): void => {
    if (m.t === 'ready') { if (m.problems.length) lost(); return; }
    if (m.t === 'failed' && m.id < 0) { lost(); return; }
    const y = wait.get(m.id);
    if (!y) return;
    wait.delete(m.id);
    if (m.t === 'answer') y.ok({ decision: m.decision, reason: m.reason, nodes: m.nodes }); else here(y.q).then(y.ok, y.no);
  };
  if (o.script && o.data) try {
    w = (o.make ?? inPage)(o.script);
    if (w.on) { w.on('message', (m) => hear(m as FromWorker)); w.on('error', lost); } else { w.onmessage = (e) => hear(e.data as FromWorker); w.onerror = lost; }
    w.postMessage({ t: 'open', data: o.data } satisfies ToWorker);
  } catch { w = null; }
  const far = (q: Question): Promise<Answer> => new Promise<Answer>((ok, no) => {
    const id = ++n;
    wait.set(id, { q, ok, no });
    try { w!.postMessage({ t: 'ask', id, ...q } satisfies ToWorker); } catch { lost(); return; }
    const t = setTimeout(() => { if (wait.has(id)) lost(); }, o.patience ?? 60_000) as unknown as { unref?(): void };
    t.unref?.();
  });
  const ask = (q: Question): Promise<Answer> => {
    const k = same(q), was = known.get(k);
    if (was) return was;
    const a = w ? far(q) : here(q);
    known.set(k, a);
    // What failed is worth another try.
    a.catch(() => { known.delete(k); });
    if (known.size > 8) known.delete(known.keys().next().value!);
    return a;
  };
  return { ask, ahead(q) { void ask(q).catch(() => {}); }, get where() { return w ? 'worker' as const : 'page' as const; }, close() { const x = w; w = null; wait.clear(); known.clear(); try { x?.terminate(); } catch { /* Nothing to stop. */ } } };
}

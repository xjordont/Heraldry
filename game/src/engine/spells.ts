// Ops about magic: casting by a rule, and ending what a Power, a potion, or a special item keeps up.
import { test } from './expr.ts';
import { ex, MORE, type Run } from './ops.ts';
import type { Op } from './types.ts';

type As<K extends Op['op']> = Extract<Op, { op: K }>;

/** 10406: any bell or chime, wherever it hangs. */
MORE.ring = (r: Run, o: As<'ring'>) => { if (!o.if || test(o.if, ex(r))) r.g.fire('rung', { u: r.c.self, src: r.c.src, e: { kind: o.kind ?? 'bell' } }); };

// The owner's rulings, section 10: the Sealed Gateway of The Guardian's Test.
import { beforeAll, expect, it } from 'vitest';
import { load, scene } from './kit.ts';
import { G2 } from '../../src/engine/space.ts';

beforeAll(async () => { await load('scn-ashlands-1'); });

it('scn.ashlands-2 (12562, owner): the archway is Blocking Terrain until the Gateway opens, and open ground afterwards', () => {
  const t = scene('scn.ashlands-2', { size: 1 }).clear(true), arch = t.s.map.marks.arch, types = (): number[] => arch.map((q) => G2(t.s).type[q]);
  expect(types()).toEqual(arch.map(() => 3));
  t.ops('A1', [{ op: 'custom', fn: 'openGate' } as never]);
  expect(types().every((x) => x < 3)).toBe(true);
  t.put('A1', arch[0]);
  expect(t.u('A1').sq).toBe(arch[0]);
});

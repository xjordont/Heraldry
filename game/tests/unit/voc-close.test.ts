// The vocabulary is one thing in three places: types.ts gives each word its shape, content.ts checks it, and docs/EFFECTS.md tells an author what it means.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { VOC } from '../../src/engine/expr.ts';
import { ctx } from '../../src/engine/flow.ts';
import type { Op } from '../../src/engine/types.ts';

const file = (p: string): string => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const types = file('src/engine/types.ts').replace(/\/\*[\s\S]*?\*\//g, ''), content = file('src/engine/content.ts'), doc = file('docs/EFFECTS.md');
const literals = (t: string): string[] => [...t.matchAll(/'([^']+)'/g)].map((m) => m[1]);
const union = (name: string): string[] => { const at = types.indexOf(`export type ${name} =`); return literals(types.slice(at, types.indexOf(';', at)).replace(/\/\/.*$/gm, '')); };
/** The keys that stand directly in the first pair of braces. */
const keys = (t: string): string[] => { let d = 0, flat = ''; for (const c of t.slice(t.indexOf('{'))) { if ('{(['.includes(c)) d++; if (d === 1) flat += c; if ('})]'.includes(c) && !--d) break; } return [...flat.matchAll(/(\w+)\??:/g)].map((m) => m[1]); };
const told = (w: string): boolean => new RegExp(`(?<!\\w)${w.replace(/[^\w]/g, '\\$&')}(?!\\w)`).test(doc);
const ops = new Map<string, string[]>();
for (const m of types.slice(types.indexOf('export type Op ='), types.indexOf('export interface ObjMake')).matchAll(/^ *\| \(?(\{ op: ((?:'\w+'(?: \| )?)+)[^\n]*)/gm)) for (const o of literals(m[2])) ops.set(o, keys(m[1]));

beforeAll(async () => { await ready(); });

describe('one vocabulary', () => {
  it('docs/EFFECTS.md has every op, key, hook, window, duration, limit, tag, and condition', () => {
    expect(ops.size).toBeGreaterThan(70);
    const words = [...ops.keys(), ...['QKey', 'Hook', 'Window', 'Moment', 'Until', 'Limit', 'EffectTag', 'CondName', 'DmgType', 'Hostile', 'LootTable'].flatMap(union)];
    expect(words.filter((w) => !told(w))).toEqual([]);
  });
  it('docs/EFFECTS.md has every word of an expression, and every key of an op', () => {
    expect([VOC.member, VOC.atk, VOC.fn, VOC.constant].flatMap((x) => Object.keys(x)).filter((w) => !told(w))).toEqual([]);
    expect([...ops].flatMap(([o, l]) => l.filter((k) => !told(k)).map((k) => `${o}.${k}`))).toEqual([]);
  });
  it('content.ts accepts every key that types.ts gives an op', () => {
    const at = content.indexOf('const HOWS'), l = [...content.slice(at, content.indexOf('\n};', at)).matchAll(/(\w+): \[([^\]]*)\]/g)];
    expect(l.length).toBeGreaterThan(20);
    expect(l.flatMap(([, o, x]) => (ops.get(o) ?? []).filter((k) => !literals(x).includes(k)).map((k) => `${o}.${k}`))).toEqual([]);
  });
});

describe('movement that the user steers', () => {
  // Side 0 moves an enemy, and only the user may be asked where to.
  const go = (o: Partial<Op>): Table => {
    const t = table({ rows: ['A..B....', '........'], who: { A: { plain: [0, 0, 0, 0] }, B: { plain: [0, 0, 0, 0], side: 1 } } }), a = t.id('A'), b = t.id('B'), ent = `fx.voc-close.${Object.keys(o).length}`;
    C.addProg(`${ent}#do`, ent, [{ op: 'move', who: 'tgt', d: 2, ...o } as Op]);
    t.stop = true;
    return t.run((g) => g.push('prog', { c: ctx({ self: a, tgt: b, by: a, own: a, ent }), ps: [{ p: `${ent}#do`, i: 0 }] }));
  };
  it('steer: true is accepted, and asks the side of the user', () => { expect(go({ steer: true }).s.ask?.side).toBe(0); });
  it('without it the one who moves is asked', () => { expect(go({}).s.ask?.side).toBe(1); });
});

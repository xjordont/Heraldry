// Rules text with the numbers of one Hero in it: '1d10 + SPI HP' is '1d10 + 3 HP' for whoever has SPI +3. The words stay those of the book.
import type { Db } from '../data/load.ts';
import type { Ask, Choice } from '../engine/types.ts';
import type { HeroRecord } from '../engine/api.ts';
import { gear, sheet } from '../setup/create.ts';

const AB = ['STR', 'DEX', 'INT', 'SPI'], ANY = 'STR|DEX|INT|SPI';
/** The scores as they count in a total, so DEX with its DEX Pen (3715), and whether a damaging Tier 0 Power rolls one more die (2735). */
export interface Who { ab: readonly number[]; more?: boolean }
export function whoOf(d: Db, h: HeroRecord): Who {
  const g = gear(d), pen = h.items.reduce((n, it) => n + Math.min(0, (it.slot === 'chest' ? g.armour(it)?.dexPen : it.slot === 'off' || it.slot === 'main' ? g.shield(it)?.dexPen : 0) || 0), 0);
  return { ab: sheet(d, h).ab.map((x, i) => x + (i === 1 ? pen : 0)), more: d.classes.get(h.cls).abilities.some((x) => x.endsWith('.caster-supremacy') && (d.classAbilities.find(x)?.level ?? 1) <= h.lvl) };
}
/** `tier`: of the Power whose text this is. */
export function filled(text: string, who: Who | undefined, tier?: number): string {
  if (!who) return text;
  const of = (a: string): number => who.ab[AB.indexOf(a)] ?? 0;
  let t = text.replace(new RegExp(`(\\dd\\d+) \\+ (${ANY})\\b`, 'g'), (_, d: string, a: string) => { const n = of(a); return `${d}${n ? ` ${n < 0 ? '-' : '+'} ${Math.abs(n)}` : ''}`; })
    .replace(new RegExp(`\\b(\\d+) × (${ANY})\\b`, 'g'), (_, k: string, a: string) => `${Number(k) * of(a)}`)
    .replace(new RegExp(`(equal to your|points of your) (\\*\\*(${ANY})\\*\\*)( modifier)?`, 'g'), (_, l: string, b: string, a: string, m = '') => `${l} ${b}${m} (${of(a) > 0 ? '+' : ''}${of(a)})`);
  if (who.more && tier === 0) t = t.replace(/(\d+)d(\d+)(?=[^*]*damage)/, (_, n: string, d: string) => `${Number(n) + 1}d${d}`);
  return t;
}
/** A question that shares points out among damage instances: how many points there are, among how many, every way (`all`), and those that differ in more than the order of the hits on one and the same target (`l`). */
export function shareWords(a: Ask): { n: number; of: number; all: Choice[]; l: Choice[] } | null {
  const n = /: share out (-?\d+)$/.exec(a.title)?.[1];
  if (!n) return null;
  const rows = a.options.map((o) => ({ o, l: [...o.label.matchAll(/(.+?) ([+-]\d+)(?:, |$)/g)].map((m) => ({ who: m[1], k: m[2] })) }));
  // Hits on the same target that follow each other share its name: 'Redhand +2, +2, +2'.
  const all = rows.map(({ o, l }) => ({ ...o, label: l.map((x, i) => (i && l[i - 1].who === x.who ? x.k : `${x.who} ${x.k}`)).join(', ') || o.label }));
  const sorted = rows.map(({ l }) => l.every((x, i) => { const y = l.slice(i + 1).find((z) => z.who === x.who); return !y || Math.abs(Number(x.k)) >= Math.abs(Number(y.k)); }));
  return { n: Number(n), of: rows[0]?.l.length ?? 0, all, l: all.filter((_, i) => sorted[i]) };
}
/** A chance from 0 to 1, in words that never say 0% or 100% of what is not certain. */
export const pct = (x: number): string => (x > 1e-9 && x < 0.01 ? 'under 1%' : x < 1 - 1e-9 && x > 0.99 ? 'over 99%' : `${Math.round(x * 100)}%`);

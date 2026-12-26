// What the weapons of a Hero do in their hands, by the engine's own reckoning: ability, exploding dice, and Total Miss are all in it (1547, 1548).
import type { Db } from '../data/load.ts';
import type { HeroRecord } from '../engine/api.ts';
import { hold, type Hands } from '../engine/actors.ts';
import { attackRoll } from '../engine/attack.ts';
import { cloneState } from '../engine/clone.ts';
import { mockSrc, rollDist } from '../engine/odds.ts';
import { pool } from '../engine/roll.ts';
import type { ItemInst, State, Uid } from '../engine/types.ts';
import { attacksOf } from '../engine/unit.ts';
import { begin } from '../game/battle.ts';
import { makePlan } from '../game/plan.ts';
import { equipNo } from '../setup/create.ts';

/** One way to attack with something in hand: '1d4 + 3 piercing', and what a roll deals on average before armour. */
export interface Arm { /** Its place among the Hero's items. */ i: number; how: 'melee' | 'ranged' | 'thrown'; dice: string; avg: number; range: number; /** What else has a hand in the average, by name, such as Finesse Strike. */ by: string[] }
/** What is rolled, with every die and every bonus that always counts: '2d4 + 2 piercing'. */
function written(p: Pick<ReturnType<typeof pool>, 'base' | 'flat' | 'bonus' | 'minus'>): string {
  const types = [...new Set([...p.base, ...p.flat, ...p.bonus].map((x) => x.type))];
  return types.map((t) => {
    const n = new Map<number, number>(), plus = p.flat.filter((f) => f.type === t).reduce((s, f) => s + f.n, 0);
    for (const x of [...p.base, ...p.bonus]) if (x.type === t) n.set(x.sides, (n.get(x.sides) ?? 0) + x.n);
    const dice = [...n].map(([d, k]) => `${k}d${d}`).join(' + '), less = p.minus.filter((x) => x.type === t).map((x) => ` - ${x.n}d${x.sides}`).join('');
    return `${dice}${less}${plus ? (dice ? ` ${plus < 0 ? '-' : '+'} ${Math.abs(plus)}` : `${plus}`) : ''}`.replaceAll(' ', '\u00a0') + ` ${t}`;
  }).join(' + ');
}
/** `grip`: the id of a choice ('main:0,off:2'), or 'keep' for what is held now. */
export function armsOf(s: State, u: Uid, grip = 'keep'): Arm[] {
  try {
    const z = grip === 'keep' ? s : cloneState(s), x = z.units[u];
    if (z !== s) hold(null, z, x, Object.fromEntries(grip.split(',').map((y) => y.split(':')).filter((y) => y.length === 2).map(([h, i]) => [h, Number(i)])) as Hands);
    return attacksOf(z, x).filter((k) => k.w >= 0 && x.weapons[k.w]).map((k) => {
      const a = { w: k.w, how: k.how, t: [] as Uid[] }, src = mockSrc(z, x, a, k.w), sp = attackRoll(z, x, { ...a, u }, src, k.w), d = rollDist(z, sp, src), all = pool(z, sp, src);
      let avg = 0;
      for (const m of [d.plain, d.crit]) for (const [key, p] of m) for (let i = 0; i < d.types.length; i++) avg += (Math.floor(key / 256 ** i) % 256) * p;
      return { i: x.weapons[k.w].i, how: k.how, dice: written(all), avg, range: k.p.range, by: [...new Set(all.spend.map((m) => m.en.r.name).filter(Boolean))] };
    });
  } catch { return []; }
}
/** The ways to attack with each thing that a Hero has, or could buy, by the engine: the Hero stands alone on a map, and takes one after the other in hand. */
export function arsenal(db: Db, h: HeroRecord, more: readonly ItemInst[] = []): (it: ItemInst, both: boolean) => Arm[] {
  let s: State | null = null;
  const items = [...h.items, ...more.map((x) => ({ ...x, slot: undefined }))].map(({ slot, ...x }) => (slot ? { ...x, slot } : x)) as ItemInst[], key = (x: ItemInst): string => `${x.e}|${(x.qual ?? []).join()}|${x.plus ?? 0}`, seen = new Map<string, Arm[]>();
  return (it, both) => {
    const k = `${key(it)}${both ? '|both' : ''}`, was = seen.get(k);
    if (was) return was;
    let out: Arm[] = [];
    try {
      s ??= begin(makePlan(db, { seed: 1, mode: 'pve', size: 1, level: h.lvl, variants: ['auto-setup'], parties: [{ name: 'One', heroes: [{ ...h, items }], leader: 0 }] })).state;
      const u = s.units[s.parties[0]!.heroes[0]], i = u.items.findIndex((x) => key(x) === key(it));
      if (i >= 0 && !equipNo(db, h, it)) out = armsOf(s, u.id, `${both ? 'both' : 'main'}:${i}`).filter((a) => a.i === i);
    } catch { /* it has no attack to reckon */ }
    seen.set(k, out);
    return out;
  };
}
/** The average of the first way that is no throw. */
export const mean = (l: readonly Arm[]): number => (l.find((a) => a.how !== 'thrown') ?? l[0])?.avg ?? 0;

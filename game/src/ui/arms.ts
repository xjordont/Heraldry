// What the weapons of a Hero do in their hands, by the engine's own reckoning: ability, exploding dice, and Total Miss are all in it (1547, 1548).
import { hold, type Hands } from '../engine/actors.ts';
import { attackRoll } from '../engine/attack.ts';
import { cloneState } from '../engine/clone.ts';
import { mockSrc, rollDist } from '../engine/odds.ts';
import type { State, Uid } from '../engine/types.ts';
import { attacksOf } from '../engine/unit.ts';

/** One way to attack with something in hand: '1d4 + 3 piercing', and what a roll deals on average before armour. */
export interface Arm { /** Its place among the Hero's items. */ i: number; how: 'melee' | 'ranged' | 'thrown'; dice: string; avg: number; range: number }
/** `grip`: the id of a choice ('main:0,off:2'), or 'keep' for what is held now. */
export function armsOf(s: State, u: Uid, grip = 'keep'): Arm[] {
  try {
    const z = grip === 'keep' ? s : cloneState(s), x = z.units[u];
    if (z !== s) hold(null, z, x, Object.fromEntries(grip.split(',').map((y) => y.split(':')).filter((y) => y.length === 2).map(([h, i]) => [h, Number(i)])) as Hands);
    return attacksOf(z, x).filter((k) => k.w >= 0 && x.weapons[k.w]).map((k) => {
      const a = { w: k.w, how: k.how, t: [] as Uid[] }, src = mockSrc(z, x, a, k.w), sp = attackRoll(z, x, { ...a, u }, src, k.w), d = rollDist(z, sp, src), plus = sp.flat.reduce((n, f) => n + f.n, 0);
      let avg = 0;
      for (const m of [d.plain, d.crit]) for (const [key, p] of m) for (let i = 0; i < d.types.length; i++) avg += (Math.floor(key / 256 ** i) % 256) * p;
      return { i: x.weapons[k.w].i, how: k.how, dice: `${sp.base.map((b) => `${b.n}d${b.sides}`).join(' + ')}${plus ? ` ${plus < 0 ? '-' : '+'} ${Math.abs(plus)}` : ''}`.replaceAll(' ', '\u00a0') + (sp.base[0] ?? sp.flat[0] ? ` ${(sp.base[0] ?? sp.flat[0]).type}` : ''), avg, range: k.p.range };
    });
  } catch { return []; }
}

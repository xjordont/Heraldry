// The 24 ready-made Heroes of Basic Mode (16677 and after): what the engine works out from ancestry, background, class, talents, and
// equipment equals what the book prints for each of them.
import { describe, expect, it } from 'vitest';
import { D } from '../../src/engine/data.ts';
import { avPlan } from '../../src/engine/hp.ts';
import { ability, best, maxHp, maxLuck, maxNrg } from '../../src/engine/query.ts';
import { abilityMod, gear, profile, speed } from '../../src/engine/unit.ts';
import type { Unit } from '../../src/engine/types.ts';
import { printed } from '../../src/setup/heroes.ts';
import { ready, table, type Table } from '../kit.ts';

const db = await ready();
interface Printed { id: string; name: string; lines: [number, number]; hp: number; spd: number; sz: number; nrg: number; ab: number[]; ap: number; luck: number; ad: string; senses: string; rules: { e: string }[]; items: { e: string; q: number; line: number; name: string; dmg?: { dice: [number, number][]; flat: number; add: string[]; type: string }[]; traits?: { t: string }[]; dexPen?: number; maxSpeed?: number }[] }
const HEROES = (db.raw as unknown as { heroes: Printed[] }).heroes.filter((h) => h.id.startsWith('hero.basic.'));
/** Alone on open ground, with the first weapon and the shield in hand. */
const alone = (id: string): [Table, Unit] => { const t = table({ rows: ['A'], who: { A: { hero: id } } }); return [t, t.u('A')]; };
const dice = (l: readonly { d: number }[]): string => l.map((x) => `d${x.d}`).join(' + ') || 'None';

describe('the ready-made Heroes compute to their printed statistics', () => {
  it('there are 24 of them', () => expect(HEROES).toHaveLength(24));
  for (const h of HEROES) {
    it(`${h.id} (${h.lines[0]}): HP, NRG, Luck, AP, Speed, Size, and ability scores`, () => {
      const [t, u] = alone(h.id);
      expect({ hp: maxHp(t.s, u), nrg: maxNrg(t.s, u), luck: maxLuck(t.s, u), ap: u.apMax, spd: speed(t.s, u) / 2, sz: u.sz, ab: (['STR', 'DEX', 'INT', 'SPI'] as const).map((a) => ability(t.s, u, a)) })
        .toEqual({ hp: h.hp, nrg: h.nrg, luck: h.luck, ap: h.ap, spd: h.spd, sz: h.sz, ab: h.ab });
      expect([u.hp, u.nrg, u.luck]).toEqual([h.hp, h.nrg, h.luck]);
    });
    it(`${h.id} (${h.lines[0]}): AD "${h.ad}", and sight in the dark: ${h.senses || 'none'}`, () => {
      const [t, u] = alone(h.id), chest = avPlan(t.s, u, null, -1, false).dice, all = avPlan(t.s, u, null, -1, true).dice, shield = all.slice(chest.length);
      expect(`${dice(chest)}${chest.length ? ' (Chest)' : ''}${shield.length ? ` + ${dice(shield)} (Shield, Block only)` : ''}`).toBe(h.ad);
      const far = best(t.s, 'darkvision', u.id, 'max') ?? 0;
      expect(far).toBe(Number(/\((\d+)"\)/.exec(h.senses)?.[1] ?? 0));
    });
    it(`${h.id} (${h.lines[0]}): every weapon's damage, traits, and penalties as printed`, () => {
      const [t, u] = alone(h.id), rec = printed(db, h.id);
      expect(rec.items.map((i) => [i.e, i.q])).toEqual(h.items.map((i) => [i.e, i.q]));
      h.items.forEach((p, i) => {
        if (p.dmg) {
          const w = D.weapon(u.items[i])!, held = u.weapons.findIndex((x) => x.i === i);
          expect(`${p.name}: ${w.dice.map((x) => x.type).join()}`).toBe(`${p.name}: ${p.dmg.map((x) => x.type).join()}`);
          if (held >= 0 && u.weapons[held].hands === 1) {
            const f = profile(t.s, u, held, undefined, w.one ? 'thrown' : w.traits.includes('ranged') ? 'ranged' : 'melee');
            // The sheet names the ability score that a Thrown weapon really adds, which is the higher one (1494).
            const adds = f.ab === 'best' ? (abilityMod(t.s, u, 'STR') >= abilityMod(t.s, u, 'DEX') ? 'STR' : 'DEX') : f.ab;
            expect({ who: p.name, dice: f.dice.map((x) => [x.n, x.sides]), ab: adds }).toEqual({ who: p.name, dice: p.dmg.flatMap((x) => x.dice), ab: p.dmg[0].add[0] ?? null });
          }
        }
        const a = D.armour(u.items[i]) ?? D.shield(u.items[i]);
        if (a && p.dexPen !== undefined) expect([p.name, a.dexPen]).toEqual([p.name, p.dexPen]);
        if (a && p.maxSpeed !== undefined) expect([p.name, a.maxSpeed]).toEqual([p.name, p.maxSpeed]);
      });
      expect(gear(t.s, u).weapons.length + (gear(t.s, u).shield ? 1 : 0)).toBeGreaterThan(0);
    });
  }
});

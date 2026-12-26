// What the third independent reader of the Hero builder found: traits with no words, and a weapon that stayed in Storage after its Hero had the score for it.
import { beforeAll, describe, expect, it } from 'vitest';
import { picker } from '../../src/ai/random.ts';
import { loadDb, type Db } from '../../src/data/load.ts';
import { openEngine } from '../../src/game/engine.ts';
import * as R from '../../src/game/roster.ts';
import { equipNo, itemName } from '../../src/setup/create.ts';
import { quickHero } from '../../src/setup/party.ts';
import { entry, setDb, textOf } from '../../src/ui/book.ts';
import { longest } from '../../src/ui/kit.tsx';
import { said } from '../../src/ui/record.tsx';

let db: Db;
beforeAll(async () => { db = await loadDb(); expect(openEngine(db)).toEqual([]); setDb(db); });
const step = (m: R.Making, l: [string, string][]): R.Making => l.reduce((x, [q, a]) => R.answer(db, x, q, [a]), m);

describe('the words of a trait', () => {
  it('every ancestry trait says what it does (2191 to 2205)', () => {
    expect(db.ancestryTraits.all.filter((t) => !said(entry(t.id)?.e).text.trim()).map((t) => t.id)).toEqual([]);
    expect(said(entry('anc.elf.fey-ancestry')!.e).text).toBe('This Hero is **Immune** to **Sleeping**. Their **Checks** made to resist **Frightened** are rolled with **Advantage**.');
    expect(said(entry('anc.deep-elf.sunlight-sensitivity')!.e).text).toMatch(/\*\*Disadvantage\*\* on ranged attack damage rolls and on \*\*INT Checks\*\* relying on sight/);
    expect(textOf(entry('anc.demonborn.infernal-resistance')!.e)).toBe('- **Infernal Resistance:** This Hero is **Resistant** to fire damage.');
    // What has words of its own keeps them, once.
    expect(textOf(entry('anc.halfling.brave-heart')!.e)).toBe('- **Brave Heart:** You are **Immune** to **Frightened**.');
  });
});

describe('Storage (2063)', () => {
  const name = (l: { e: string }[]): string[] => l.map((x) => itemName(db, x as never));
  /** An Orc Assassin (DEX 0 + 2) raised as a Noble, who brings a Rapier that needs DEX 3. */
  const noble = (): R.Making => R.chooseRest(db, step(R.start('t'), [['anc', 'anc.orc'], ['bg', 'bg.noble'], ['cls', 'cls.assassin']]), picker(3));
  it('what the Hero lacks the score for stays there, and comes out at the Level that brings the score', () => {
    const one = noble(), v1 = R.view(db, one);
    expect(v1.hero!.ab[1]).toBeLessThan(3);
    expect(name(v1.storage)).toContain('Rapier');
    expect(equipNo(db, v1.hero!, v1.storage[0])).toMatch(/^The Rapier needs DEX 3, and this Hero has DEX \d\.$/);
    let m = one;
    for (let lvl = 2; lvl <= 4; lvl++) {
      m = R.setLevel(m, lvl);
      const q = R.levelAsks(db, m, lvl)!.asks.find((x) => x.id === 'scores');
      if (q) m = R.answerLevel(db, m, lvl, 'scores', q.need === 2 ? ['DEX', 'STR'] : ['DEX']);
      m = R.chooseRest(db, m, picker(5));
    }
    const v = R.view(db, m);
    expect(v.hero!.ab[1]).toBeGreaterThanOrEqual(3);
    expect(name(v.storage)).not.toContain('Rapier');
    expect(v.hero!.items.filter((x) => x.e === 'wpn.rapier').reduce((n, x) => n + x.q, 0)).toBe(1);
    expect(R.grips(db, v.hero!, R.bent(db, m)!.want).some((g) => /Rapier/.test(g.name))).toBe(true);
    // Back at Level 1, as a party may agree on, it waits again, and is there once.
    const low = R.view(db, m, { lvl: 1 });
    expect(name(low.storage)).toContain('Rapier');
    expect(low.hero!.items.some((x) => x.e === 'wpn.rapier')).toBe(false);
  });
  it('no dealt or rolled Hero of any Level leaves in Storage what they can equip, owns it twice, or loses it', () => {
    let freed = 0;
    for (let i = 0; i < 160; i++) {
      const lvl = 1 + (i % 10), x = quickHero(db, picker(i), { lvl, ...(i % 2 ? { cls: 'cls.assassin', bg: 'bg.noble' } : {}) }), count = (l: { e: string; q: number }[]): Record<string, number> => { const o: Record<string, number> = {}; for (const y of l) o[y.e] = (o[y.e] ?? 0) + y.q; return Object.fromEntries(Object.entries(o).sort()); };
      const m = R.fromMade(db, x, 't', 0), rolled = R.rollHero(db, picker(i), 't', 0, { lvl });
      for (const y of [m, rolled]) { const v = R.view(db, y); expect([i, v.open, v.dropped, v.storage.filter((s) => !equipNo(db, v.hero!, s)), R.faults(db, y)]).toEqual([i, [], [], [], []]); }
      const v = R.view(db, m);
      expect([i, count(v.hero!.items), name(v.storage)]).toEqual([i, count(x.hero.items), name(x.storage)]);
      if (R.view(db, m, { lvl: 1 }).storage.length > v.storage.length) freed++;
    }
    expect(freed).toBeGreaterThan(0);
  });
});
it('the longest word of a row of names', () => { expect(longest(['Osric of the Mill', 'Barrowwright', 'Ann-Marie'])).toBe(12); expect(longest([])).toBe(1); });

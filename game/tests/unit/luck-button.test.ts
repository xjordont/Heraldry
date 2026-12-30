// Luck after the fact (the owner, 2026-12-30): the Luck question is never shown when the dice fall, and the Luck button rerolls the last roll instead, when a
// Hero of the player's could have spent Luck on it and nothing has begun since. Every Reaction is asked about, and standing orders are gone.
import { describe, expect, it } from 'vitest';
import { randomAnswer } from '../../src/ai/random.ts';
import type { Decision } from '../../src/engine/types.ts';
import { newBattle, type Battle } from '../../src/game/battle.ts';
import { makePlan } from '../../src/game/plan.ts';
import { chance as pick, type Rival } from '../../src/game/rival.ts';
import { scripted } from '../../src/rival/scripted.ts';
import { suggested } from '../../src/scenarios/index.ts';
import { noLuck } from '../../src/ui/local.ts';
import { settings } from '../../src/ui/settings.ts';
import { Table } from '../../src/ui/table.ts';
import { cleanSettings } from '../../src/ui/settings.ts';
import { loadAll } from '../../tools/load.ts';
import { ready } from '../kit.ts';

const { db } = await loadAll();
await ready();
const sleep = (): Promise<void> => new Promise((ok) => setTimeout(ok));
const quick: Rival = { decide: async (v, a): Promise<Decision> => scripted(v, a, pick(3, a.n)) };

/** Plays with random answers until the player is asked about Luck, as the screen would be, and answers it as the screen does: the roll stands. */
async function toLuck(seed: number): Promise<Battle | null> {
  const b = newBattle(makePlan(db, { scenario: 'scn.greenmark-1', mode: 'pve', seed, size: 3, level: 3, variants: ['auto-setup'] }), { db, id: `luck-${seed}`, rival: quick });
  for (let i = 0; i < 4000 && !b.view.peek().over; i++) {
    const a = b.ask.peek();
    if (!a) { await sleep(); continue; }
    while (b.take());
    if (a.point === 'luck') { expect(b.submit({ n: a.n, pick: ['no'] }, true)).toBeNull(); return b; }
    const own = suggested(a);
    expect(b.submit(own ? { n: a.n, pick: own } : randomAnswer(b.view.peek(), a, pick(seed, a.n)))).toBeNull();
  }
  return null;
}

describe('the Luck button', () => {
  it('rerolls the last roll for the Hero who could have spent Luck on it, and the battle goes on from the reroll', { timeout: 240_000 }, async () => {
    let tried = 0;
    for (let seed = 1; seed <= 12 && tried < 3; seed++) {
      const b = await toLuck(seed);
      if (!b) continue;
      const lucky = b.moves.at(-1) as Decision, n = b.moves.length - 1;
      // The Luck question was the last thing asked about that roll; nothing new has begun if the button is open.
      if (!b.canLuck!.peek()) continue;
      tried++;
      const before = b.view.peek().units.filter((u) => u.side === 0).map((u) => u.luck);
      const r = b.again!();
      if ('no' in r) throw new Error(r.no);
      if ('n' in r) {
        // Several could pay: the question is back, to choose who.
        expect(b.ask.peek()?.point).toBe('luck'); expect(b.ask.peek()?.n).toBe(lucky.n);
        const who = b.ask.peek()!.options.find((o) => o.id !== 'no' && !o.no)!;
        expect(b.submit({ n: lucky.n, pick: [who.id] })).toBeNull();
      }
      // The decision that kept the roll is gone, and one Luck Point was spent instead.
      expect(b.moves[n]).toMatchObject({ n: lucky.n }); expect((b.moves[n] as Decision).pick?.[0]).not.toBe('no');
      const after = b.view.peek().units.filter((u) => u.side === 0).map((u) => u.luck);
      expect(after.reduce((x, y) => x + y, 0)).toBe(before.reduce((x, y) => x + y, 0) - 1);
      // Nothing can be taken back past it, and it cannot be pressed twice for one roll.
      expect(b.canUndo.peek()).toBe(false);
      const again = b.again!(); expect('no' in again).toBe(true);
    }
    expect(tried).toBeGreaterThan(0);
  });
  it('does nothing once anything has been decided since, and says why', { timeout: 240_000 }, async () => {
    for (let seed = 1; seed <= 12; seed++) {
      const b = await toLuck(seed);
      if (!b || !b.canLuck!.peek()) continue;
      const a = b.ask.peek();
      if (!a) continue;
      const moves = b.moves.length;
      expect(b.submit(randomAnswer(b.view.peek(), a, pick(seed, a.n)))).toBeNull();
      expect(b.canLuck!.peek()).toBe(false);
      const r = b.again!(); expect('no' in r && r.no).toMatch(/Luck/); expect(b.moves.length).toBeGreaterThan(moves);
      return;
    }
    throw new Error('No battle came to a Luck question.');
  });
  it('says why when the battle has no Luck, or nobody has any left', () => {
    const b = newBattle(makePlan(db, { scenario: 'scn.greenmark-1', mode: 'pve', seed: 2, size: 3, variants: ['auto-setup'] }), { db, id: 'none', rival: quick }), v = b.view.peek();
    expect(noLuck({ ...v, rules: { ...v.rules, luck: false } })).toBe('This battle is played without Luck.');
    expect(noLuck({ ...v, units: v.units.map((u) => ({ ...u, luck: 0 })) })).toBe('None of your Heroes has Luck left.');
    expect('no' in b.again!()).toBe(true);
  });
});

describe('the battle screen', () => {
  it('never stops for a Luck question, and its Luck button spends Luck on the roll that it let stand', { timeout: 240_000 }, async () => {
    settings.value = { ...settings.peek(), speed: 'instant' };
    for (let seed = 1; seed <= 12; seed++) {
      const b = newBattle(makePlan(db, { scenario: 'scn.greenmark-1', mode: 'pve', seed, size: 3, level: 3, variants: ['auto-setup'] }), { db, id: `screen-${seed}`, rival: quick }), t = new Table(b);
      let pressed = false;
      for (let i = 0; i < 6000 && !b.view.peek().over && !pressed; i++) {
        await sleep();
        const a = t.play.ask.peek();
        // The screen answered every Luck question by itself.
        expect(a?.point).not.toBe('luck');
        if (b.canLuck!.peek() && !t.stage.playing.peek()) {
          const was = b.view.peek().units.filter((u) => u.side === 0).reduce((n, u) => n + u.luck, 0);
          t.luckAgain();
          for (let k = 0; k < 50 && b.ask.peek()?.point === 'luck' && t.play.ask.peek()?.point !== 'luck'; k++) await sleep();
          // Several could pay: now the question is shown, to choose who.
          const q = t.play.ask.peek();
          if (q?.point === 'luck') t.decide({ n: q.n, pick: [q.options.find((o) => o.id !== 'no' && !o.no)!.id] });
          expect(b.view.peek().units.filter((u) => u.side === 0).reduce((n, u) => n + u.luck, 0)).toBe(was - 1);
          pressed = true;
          break;
        }
        if (!a || t.stage.playing.peek() || b.ask.peek() !== null && b.ask.peek()!.n !== a.n) continue;
        const own = suggested(a);
        t.decide(own ? { n: a.n, pick: own } : randomAnswer(b.view.peek(), a, pick(seed, a.n)));
      }
      t.destroy();
      if (pressed) return;
    }
    throw new Error('The Luck button never had a roll to reroll.');
  });
  it('says why, and changes nothing, when the last roll cannot be rerolled', () => {
    const b = newBattle(makePlan(db, { scenario: 'scn.greenmark-1', mode: 'pve', seed: 3, size: 3, variants: ['auto-setup'] }), { db, id: 'screen-no', rival: quick }), t = new Table(b), n = b.moves.length;
    t.luckAgain(); expect(t.play.said.peek()).toMatch(/Luck/); expect(b.moves.length).toBe(n); t.destroy();
  });
});

describe('settings', () => {
  it('keep no standing orders, even from an older copy that had them', () => {
    expect('orders' in cleanSettings({ orders: { react: { mode: 'never', ko: 0, dmg: 0 }, luck: { mode: 'never' } } })).toBe(false);
  });
});

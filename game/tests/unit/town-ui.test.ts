// The Town Phase as the page asks for it: what an errand would cost, the usual round, one step back, and what is left undone.
import { beforeAll, describe, expect, it } from 'vitest';
import { audit } from '../../src/campaign/bench.ts';
import type { Answer } from '../../src/campaign/index.ts';
import type { Db } from '../../src/data/load.ts';
import { CampaignSession, startCampaign, type CampOptions } from '../../src/game/campaign.ts';
import { ended, type Ending } from '../../src/game/quick.ts';
import { bossHp, handTo, left } from '../../src/game/town.ts';
import { ready } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); });
const RICH: Ending = { wounds: { 0: 1 }, injuries: { 0: 7 }, coins: [['The primary objective', 300]] };
/** A party in its first Town Phase. */
function town(seed = 11, end: Ending = RICH, opts: Partial<CampOptions> = {}): CampaignSession {
  const s = startCampaign({ mode: 'solo', seed, name: 'Quiet Bell', size: 3 }, { db, id: 'camp-t', name: 'Quiet Bell', keep: () => {}, breath: async () => {}, ...opts });
  s.deal();
  const until = (at: string): void => { for (let i = 0; i < 300 && s.place.value !== at; i++) if (s.place.value === 'home' && s.told) s.read(); else if (s.choose() === null) throw new Error(`${s.place.value} never becomes ${at}`); };
  until('brief');
  const b = s.fight(true); b.force({ state: ended(b.state, end), events: [], next: null }, { give: 0 });
  expect(s.finish()).toBeNull();
  until('town');
  expect(s.ask.value?.at).toBe('town.act');
  return s;
}
const p = (s: CampaignSession) => s.c.value.parties[0];

describe('an errand', () => {
  it('says what it would cost and what is still to be chosen, and changes nothing', () => {
    const s = town(), before = JSON.stringify(s.c.value), hero = p(s).heroes[0].hero.id, x = s.errand([{ a: 'town.train' }, { a: hero }]);
    expect(x.done).toBe(false);
    expect(x.state.ask?.at).toBe('town.level');
    const y = s.errand(x.path, true);
    expect(y.done).toBe(true);
    expect(y.state.parties[0].heroes[0].hero.lvl).toBe(2);
    expect(p(s).coins - y.state.parties[0].coins).toBeGreaterThan(0);
    expect(JSON.stringify(s.c.value)).toBe(before);
    expect(s.run(y.path.map((z) => z.a))).toBeNull();
    expect(p(s).heroes[0].hero.lvl).toBe(2);
    expect(p(s).town!.tap).toBe(3);
    expect(audit(s.c.value)).toEqual([]);
  });
  it('keeps later answers only while their questions stay the same', () => {
    const s = town(), [a, b] = p(s).heroes.map((m) => m.hero.id), x = s.errand([{ a: 'town.train' }, { a }], true), y = s.errand([{ a: 'town.train' }, { a: b }, ...x.path.slice(2)]);
    expect(x.path.length).toBeGreaterThan(2);
    expect(y.path[1].a).toBe(b);
    expect(y.path.slice(2).filter((z) => !z.self)).toEqual([]);
    expect(y.done).toBe(false);
  });
  it('buys, hands over, and puts on in one step, or does nothing at all', () => {
    const s = town(), hero = p(s).heroes[1].hero.id, had = p(s).coins, potion = 'pot.t1.healing-potion||0', buy: Answer[] = ['town.buy-and-sell-goods', `buy:${potion}`, 'none'];
    expect(s.look(['town.buy-and-sell-goods']).state.ask!.options.some((o) => o.id === `buy:${potion}` && !o.no)).toBe(true);
    expect(s.run([...buy, 'nonsense'])).toBeTruthy();
    expect(p(s).coins).toBe(had);
    const n = (): number => p(s).heroes[1].hero.items.filter((i) => i.e === potion.split('|')[0]).reduce((k, i) => k + i.q, 0), was = n();
    expect(s.run([...buy, ...handTo(potion, hero)])).toBeNull();
    expect(n()).toBe(was + 1);
    expect(p(s).coins).toBeLessThan(had);
    expect(s.undos.value).toBe(1);
    expect(s.undo()).toBe(true);
    expect([p(s).coins, n(), s.undos.value]).toEqual([had, was, 0]);
    expect(audit(s.c.value)).toEqual([]);
  });
});

describe('the usual round', () => {
  it('plans a sound Town Phase, says why, and does it at once', async () => {
    const s = town(), before = JSON.stringify(s.c.value), u = await s.usual([]);
    expect(JSON.stringify(s.c.value)).toBe(before);
    expect(u.lines.length).toBeGreaterThan(1);
    for (const x of u.lines) expect(x.why, x.key).toMatch(/\S.*[.!]$/);
    expect(u.lines.reduce((n, x) => n + x.coins, u.coins)).toBe(p(s).coins);
    expect(s.run(u.steps)).toBeNull();
    expect([p(s).coins, p(s).town!.tap]).toEqual([u.coins, u.tap]);
    expect(p(s).heroes).toHaveLength(3);
    expect(audit(s.c.value)).toEqual([]);
    expect(s.undo(), JSON.stringify(u.lines.map((x) => [x.key, x.entries.map((e) => e.why)]))).toBe(true);
    expect(JSON.stringify(s.c.value.parties)).toBe(JSON.stringify(JSON.parse(before).parties));
  });
  it('leaves alone what the player has struck out', async () => {
    const s = town(), all = await s.usual([]);
    for (const x of all.lines) {
      const y = await s.usual([x.key]);
      expect(y.lines.map((z) => z.key), x.key).not.toContain(x.key);
    }
    expect((await s.usual(all.lines.map((x) => x.key))).lines.map((x) => x.key).filter((k) => all.lines.some((x) => x.key === k))).toEqual([]);
  });
});

describe('leaving Town', () => {
  it('says what it sells out of somebody\'s hands, and offers no sale for a Hero who cannot come back', async () => {
    const s = town(11, { wounds: { 0: 3 }, injuries: {}, coins: [['The primary objective', 1]] }), u = await s.usual([]), c = s.c.value;
    expect(c.parties[0].dead.length).toBe(1);
    const has = (x: typeof c): number => x.parties[0].heroes.flatMap((m) => m.hero.items).filter((i) => i.slot).reduce((k, i) => k + i.q, 0), sells = u.lines.filter((x) => /^sell:/.test(x.key));
    if (sells.length && u.then && has(u.then) < has(c)) expect(sells.some((x) => /has the .+ in use$/.test(x.worn?.[0] ?? ''))).toBe(true);
    c.parties[0].dead[0].m.raised = 1;
    expect(left(db, c).map((x) => x.text).join(' ')).toContain('cannot be done again');
  });
  it('names what is left undone, and nothing more when all is done', () => {
    const s = town(), l = left(db, s.c.value), text = l.map((x) => x.text).join(' ');
    expect(text).toContain('first Component');
    expect(text).toContain('Wounds');
    expect(text).toContain('lingering injur');
    expect(text).toContain('4 TAP are not used');
    expect(text).not.toMatch(/undefined|NaN/);
  });
  it('says so when a dead Hero would be lost', () => {
    const s = town(11, { dead: [0], coins: [['The primary objective', 90]] }), who = p(s).dead[0].m.hero.name, l = left(db, s.c.value).filter((x) => x.lost);
    expect(l.some((x) => x.text.startsWith(who))).toBe(true);
  });
  it('takes nothing back once the party has left', () => {
    const s = town();
    expect(s.run([{ order: 'gear', op: 'dress', hero: p(s).heroes[0].hero.id }])).toBeNull();
    expect(s.undos.value).toBe(1);
    expect(s.say('end')).toBeNull();
    expect(s.undos.value).toBe(0);
    expect(s.undo()).toBe(false);
  });
});

describe('the Triumph Boss', () => {
  it('has the HP that the battle will give it, for every Boss and party', () => {
    for (const b of db.triumphBosses.all) { const m = db.monsters.get(b.id.replace('tboss.', 'mon.')); for (const size of [1, 4]) { const x = bossHp(m.hp as never, size); expect(x.n, b.name).toBe(x.each! * size); expect(x.each).toBeGreaterThan(50); } }
  });
});

describe('the judgement in Town', () => {
  it('comes to an end, and buys nothing that it sells again', async () => {
    for (const seed of [11, 12, 13]) for (const coins of [40, 300, 900]) {
      const s = town(seed, { coins: [['The primary objective', coins]] }), u = await s.usual([]), bought = u.lines.filter((x) => x.key.startsWith('buy:')).map((x) => x.key.slice(4)), sold = u.lines.filter((x) => x.key.startsWith('sell:')).map((x) => x.key.slice(5));
      expect(u.steps.length, `seed ${seed}, ${coins}c`).toBeLessThan(90);
      expect(u.why).not.toBe('');
      expect(bought.filter((x) => sold.includes(x))).toEqual([]);
    }
  });
});

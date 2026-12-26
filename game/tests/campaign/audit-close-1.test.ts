// The first closing audit: a Triumph Finale that is conceded (15875, 15877), and how many Heroes the advice in Town plans for (15795).
import { beforeAll, describe, expect, it } from 'vitest';
import { openCampaign } from '../../src/campaign/index.ts';
import { Camp } from '../../src/campaign/bench.ts';
import { decide, SOLO } from '../../src/campaign/rival.ts';
import { newGame, step } from '../../src/engine/index.ts';
import { printed } from '../../src/setup/heroes.ts';
import { concede } from '../../src/scenarios/index.ts';
import { legal, ready, type Db } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); openCampaign(db); });

describe('15877: a party may concede the Triumph Finale', () => {
  const ALL = ['the-arcane-anchors', 'the-endless-tide', 'the-artifact-extraction', 'the-gauntlet', 'collapse-the-portal', 'banish-the-shadows', 'the-moving-storm', 'the-twin-threat', 'defend-the-innocent', 'purge-the-altars'];
  for (const slug of ALL) it(`${slug}: at any question the battle is over at once, as a Defeat, and the replay ends alike`, () => {
    const start = () => newGame({ seed: 5, mode: 'pve', profile: 'core', scenario: `tobj.${slug}`, size: 2, weather: 'none', variants: ['ground:scn.greenmark-1', 'boss:mon.the-last-colossus', 'sec:none', 'auto-setup'] } as never, { parties: [{ side: 0, name: 'P', heroes: ['hero.basic.ironscar', 'hero.basic.hearthbell'].map((h) => printed(db, h)), leader: 0 }] } as never).state;
    let s = start(); const log: unknown[] = [];
    for (let i = 0; i < 60 && !s.over; i++) {
      if (i % 12 === 0) { const x = concede(s, 0).state; expect(x.over, `after ${i} answers`).toMatchObject({ winner: -1, grade: 'catastrophe', coins: [0, 0] }); expect(x.ask).toBeNull(); }
      const d = legal.fallback(s, s.ask!)!; log.push(d); s = step(s, d).state;
    }
    if (s.over) return;
    let y = start(); for (const d of log) y = step(y, JSON.parse(JSON.stringify(d))).state;
    expect(JSON.stringify(concede(y, 0).state)).toBe(JSON.stringify(concede(s, 0).state));
  });
});

describe('15795: the advice to a player without a rival plans for 1 to 4 Heroes', () => {
  it('sends four of six, all of three, and the only one, while the unattended campaigns send few', () => {
    const says = (lvl: number[]): number => { const t = Camp.at('solo', lvl); return t.c.ask?.at === 'party' ? (decide(t.c, { seed: 1 }).answer as string[]).length : lvl.length; };
    expect(SOLO.few).toBe(0);
    expect([says([1, 2, 3, 4, 5, 6]), says([3, 3, 3]), says([1])]).toEqual([4, 3, 1]);
    SOLO.few = 1;
    try { expect([says([1, 2, 3, 4, 5, 6]), says([8, 8, 8, 8])]).toEqual([1, 2]); } finally { SOLO.few = 0; }
  });
  it('between rivals nothing of it counts: both send as many as the campaign began with', () => {
    const t = Camp.at('rival', [1, 1, 1, 1]); expect(t.c.ask?.at === 'party' ? (decide(t.c, { seed: 1 }).answer as string[]).length : t.c.size).toBe(4);
  });
});

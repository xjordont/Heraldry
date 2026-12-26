// What an adventure lets a Hero do with an object is done beside that object (4.3.1: Interact reaches an adjacent battlefield element), also where the rule that holds the
// act speaks for the whole battlefield. Found by reading battles: Golden Lily Pollen (11893) was claimed from across the map, again and again.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene } from './kit.ts';
import { abilitiesOf, actions } from '../../src/engine/legal.ts';
import { globals } from '../../src/engine/query.ts';
import { SCN } from '../../src/scenarios/registry.ts';

beforeAll(async () => { await load(); });

describe('acts of objects', () => {
  it('sec.mire.territorial-lizardfolk-warrior (11893): the Pollen is claimed only from beside the pads, and from afar no button offers it', () => {
    const LILY = 'sec.mire.territorial-lizardfolk-warrior', t = scene('scn.mire-1', { size: 2, sec: LILY });
    t.start('A1');
    const mine = actions(t.s, t.id('A1')).filter((b) => b.id.includes(LILY));
    expect(mine.filter((b) => b.id.startsWith('ability:'))).toEqual([]);
    expect(t.no(t.way('lily', 'claim'))).not.toBeNull();
  });
  it('no Secondary Objective and no Core Scenario offers the act of an object to everybody, wherever they stand', () => {
    const bad: string[] = [];
    let seen = 0;
    const look = (scn: string, sec: string): void => {
      const t = scene(scn, { size: 2, sec }), u = t.s.units[t.id('A1')];
      for (const e of globals(t.s)) for (const a of e.r.acts) if (a.spec.interact && /^(scn|sec)\./.test(a.path)) { seen++; if (abilitiesOf(t.s, u).includes(a)) bad.push(a.path); }
    };
    for (const id of SCN.secondaries.keys()) look(`scn.${id.split('.')[1]}-1`, id);
    look('scn.undermarches-2', 'none');
    expect(bad).toEqual([]);
    expect(seen).toBeGreaterThan(40);
  });
});

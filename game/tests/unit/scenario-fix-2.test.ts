// What a critic of the 36 scenarios found wanting beside the map: ways out that nobody named, and Secondary Objectives without what decides them.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { begin } from '../../src/game/battle.ts';
import { briefing } from '../../src/game/brief.ts';
import { openRules } from '../../src/game/campaign.ts';
import { makePlan, type Plan } from '../../src/game/plan.ts';
import { wayOut } from '../../src/game/ways.ts';
import { SCN } from '../../src/scenarios/index.ts';
import { squareName } from '../../src/ui/log.ts';
import { ready } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); openRules(db); });
const plan = (scenario: string, mode: Plan['mode'], size: number, seed: number, more: string[] = []): Plan => makePlan(db, { from: 'skirmish', seed, scenario, mode, size, variants: ['auto-setup', ...more] });

describe('the way out', () => {
  it('scn.undermarches-6 (13331): names a tunnel that is only two squares wide at the edge, in the briefing and in the goal', () => {
    let narrow = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const p = plan('scn.undermarches-6', 'pve', 2, seed), s = begin(p).state, { w, h } = s.map, q = SCN.scenarios.get(p.scenario)!.exits!(s, s.units[s.parties[0]!.heroes[0]])!, said = wayOut(s);
      const goal = briefing(db, s, p, []).goals.find((g) => /leaves? the battlefield/.test(g.name))!;
      for (const [name, col] of [['west', 0], ['east', w - 1]] as const) {
        const l = q.filter((c) => c % w === col && c >= w && c < w * (h - 1));
        if (!l.length) { expect(said, `${seed}`).not.toContain(`the ${name} edge`); continue; }
        if (l.length === 2) narrow++;
        for (const text of [said, goal.text!]) { expect(text, `${seed}`).toContain(`the ${name} edge`); expect(text, `${seed}`).toContain(`${squareName(w, l[0])} and ${squareName(w, l[l.length - 1])}`); }
      }
    }
    expect(narrow).toBeGreaterThan(0);
  });
  it('does not take the corner of one edge for another edge', () => {
    const s = begin(plan('scn.undermarches-2', 'pve', 2, 1)).state;
    expect(wayOut(s)).toMatch(/^the \w+ edge, [^;]*$/);
    expect(wayOut(s).match(/the \w+ edge/g)).toHaveLength(1);
  });
});

describe('the short line of a Secondary Objective says what decides it', () => {
  const NEEDS: [string, RegExp[]][] = [
    ['sec.pale-city.decipher-glacial-prophecy', [/2 successful Checks in total by Heroes of the same party/, /Frozen Scroll Case/, /\d+ Coins/]],
    ['sec.mire.sinking-ruins-fragment', [/2 successful Checks in total/, /party that makes the second/, /sinks at the end of Round 3/, /1 Treasure roll/]],
    ['sec.undermarches.predators-treasure-lure', [/Coins are false/, /1 (Giant Black Widow|Vrymk|Cryptstrangler)\b/, /defeated, they leave a Chest that yields 1 Treasure roll/]],
    ['sec.undermarches.echoing-chasm-of-nightmares', [/3 echoes/, /Defeating them yields their CV plus \d+ Coins/]],
    ['sec.ashlands.twin-levers-puzzle', [/same party pull both in the same round/, /\d+ Coins/]],
    ['sec.greenmark.sacred-deer-of-the-grove', [/SPI Check to secure/, /end of Round 5/, /\d+ Coins/]],
    ['sec.pale-city.shifting-mirror-maze-illusory-ice-walls', [/first party to move a Hero entirely through one/, /\d+ Coins/]],
    ['sec.sun-drowned.desert-bloom-oasis-fleeting', [/start of Round 3/, /2 Drinks/, /end of Round 5/, /last Drink finds .* \d+ Coins/]],
  ];
  for (const [id, l] of NEEDS) it(id, () => {
    for (const [mode, size] of [['pve', 1], ['pve', 4], ['pvpve', 2]] as const) {
      const p = plan(`scn.${id.split('.')[1]}-1`, mode, size, 7, [`sec:${id}`]), g = briefing(db, begin(p).state, p, []).goals.find((x) => x.ent === id)!;
      for (const r of l) expect(g.text, `${mode} ${size}`).toMatch(r);
      expect(g.text).not.toMatch(/\bAPL\b|undefined|NaN|\*\*|\u00d7/);
    }
  });
});

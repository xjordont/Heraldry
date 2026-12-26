// The words of the panel and the log that a critic of the 36 scenarios found wanting.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import type { Ev, State } from '../../src/engine/types.ts';
import { begin } from '../../src/game/battle.ts';
import { aim, briefing, hereOf, inShort } from '../../src/game/brief.ts';
import { openRules } from '../../src/game/campaign.ts';
import { makePlan, type Plan } from '../../src/game/plan.ts';
import { SCN } from '../../src/scenarios/index.ts';
import { nameOf, setDb } from '../../src/ui/book.ts';
import { Log } from '../../src/ui/log.ts';
import { ready } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); setDb(db); openRules(db); });
const plan = (scenario: string, mode: Plan['mode'], size = mode === 'pve' ? 3 : 4, more: string[] = []): Plan => makePlan(db, { from: 'skirmish', seed: 7, scenario, mode, size, variants: ['auto-setup', ...more] });
const brief = (p: Plan) => { const s = begin(p).state; return { s, b: briefing(db, s, p, []) }; };
const told = (evs: Ev[], s: State): string => { const l = new Log({ name: (e) => nameOf(e) }); for (const e of evs) l.add(e, s); return l.lines.map((x) => x.text).join('\n'); };

describe('the log', () => {
  it('counts what is placed once, however often it is moved in the setup', () => {
    for (const [id, mode, size, kind, all] of [['scn.pale-city-1', 'pvpve', 2, 'chest', 'Arcane Treasure Chests'], ['scn.mire-2', 'pve', 2, '', 'Offering Piles']] as const) {
      const r = begin(plan(id, mode, size)), text = told(r.events, r.state), n = r.state.objs.filter((o) => (kind ? o.kind === kind : o.name === 'Offering Pile')).length;
      expect(n).toBeGreaterThan(1);
      const m = new RegExp(`(\\d+) ${all} at ([^;.]*?)(?:;|\\.|, the |, \\d)`).exec(text)!;
      expect(+m[1], id).toBe(n);
      expect(m[2].match(/[A-Z]+\d+/g), id).toHaveLength(n);
    }
  });
  it('says who arrives in good grammar', () => {
    const s = begin(plan('scn.ashlands-1', 'pve')).state, w = s.map.w, say = (name: string): string => told([{ t: 'round.start', r: 2 }, { t: 'reinforce', ok: true, n: 1, sq: 18 * w, name }] as unknown as Ev[], s);
    expect(say('Stone Sentinel, 3 Ghoul')).toContain('**Stone Sentinel and 3 Ghouls** arrive at A19.');
    expect(say('2 Miasma Serpent')).toContain('**2 Miasma Serpents** arrive at A19.');
    expect(say('Vrymk, 3 Kobold')).toContain('**Vrymk and 3 Kobolds** arrive at A19.');
    expect(say('Chasm Stalkers')).toContain('**Chasm Stalkers** arrive at');
    expect(say('Cursed Colossus')).toContain('**Cursed Colossus** arrives at');
    expect(say('Ice Wyrm')).toContain('**Ice Wyrm** arrives at');
  });
  it('names a rule that wakes a Group, and not its id', () => {
    const s = begin(plan('scn.ashlands-1', 'pve')).state, l = told([{ t: 'wake', g: 1, why: 'rule.10-4', units: [] }, { t: 'wake', g: 1, why: 'Wild Cry', units: [] }] as unknown as Ev[], s);
    expect(l).not.toContain('rule.10-4');
    expect(l).toContain('because of **Wild Cry**');
  });
});

describe('the terms', () => {
  it('leave no scrap of a sentence that is not for this way of playing (13735)', () => {
    for (const id of SCN.scenarios.keys()) for (const mode of ['pve', 'pvpve'] as const) {
      if (!/^scn\.(?!basic|learn)/.test(id)) continue;
      for (const f of brief(plan(id, mode)).b.facts!) for (const x of f.text.split('\n')) expect(x, `${id} ${f.head}`).not.toMatch(/^- *$|^- - |^(?:- )?[\d.]+\*\*/);
    }
    const w = brief(plan('scn.pale-city-5', 'pvpve')).b.facts!.find((x) => x.head === 'What wins')!.text;
    expect(w).toMatch(/\n- If the Hoard is not looted, the party with the most total Coin Value wins\.$/);
    expect(brief(plan('scn.pale-city-5', 'pve')).b.facts!.map((x) => x.text).join(' ')).not.toContain('In competitive play');
  });
  it('do not name an edge where nobody has to leave (13056)', () => {
    const x = brief(plan('scn.undermarches-2', 'pvpve')).b.facts!.find((f) => f.head === 'The way out')!;
    expect(x.text).toBe('None. The objective is reached by delivering the Map, not by escaping the battlefield.');
  });
});

describe('the goals', () => {
  it('give the short aim its object', () => {
    const of = (id: string): string => { const p = plan(id, 'pve', 4); return inShort(aim(db, id, 'pve', hereOf(p))); };
    expect(['scn.greenmark-4', 'scn.undermarches-1', 'scn.ashlands-4', 'scn.undermarches-3', 'scn.sun-drowned-3', 'scn.sun-drowned-5', 'scn.mire-1'].map(of)).toEqual([
      'Harvest and extract at least 2 of the 3 Spider Silk Bundles', 'Harvest and extract at least 3 of the 5 Crystal Clusters', 'Identify and extract the Greater Tablet Cache', 'Mine and extract at least 2 of the 3 Gemstone Clusters',
      'Loot and extract at least 2 of the 3 Royal Sarcophagi', 'Retrieve and extract the Heartstone of the Colossus', 'Retrieve and extract the Reliquary of Edrava Salttide']);
    for (const id of SCN.scenarios.keys()) if (/^scn\.(?!basic|learn)/.test(id)) expect(of(id), id).toMatch(/\S \S/);
  });
  it('say where things lie in good grammar, and those of one name once', () => {
    const at = (id: string, mode: Plan['mode']) => brief(plan(id, mode)).b.goals[0];
    expect(at('scn.ashlands-5', 'pve').text).toMatch(/^Kest's Reliquary lies at [A-Z]+\d+\.$/);
    expect(at('scn.ashlands-1', 'pve').text).toMatch(/^The Star Lens lies at \w+\. The Bronze Orrery Fragments lie at \w+, \w+, and \w+\.$/);
    const g = at('scn.undermarches-4', 'pvpve');
    expect(g.name).toBe('Full Objective: Steal the Battle Plans, defeat the Outpost Commander, and escape with the Plans');
    expect(g.text).toMatch(/^Partial Objective A: .* Partial Objective B: .* The Battle Plans lie at \w+\. To take the Battle Plans: Interact \[2 AP\] beside them\. .*\S\.$/);
  });
});

describe('a Secondary Objective that is easily lost', () => {
  const POST = 'sec.greenmark.goblin-ambush-signposts', SPRING = 'sec.undermarches.subterranean-spring-of-vigour', CURSE = 'sec.mire.curse-of-the-drowned-spirit';
  const line = (id: string, mode: Plan['mode'], size: number): string => { const { b } = brief(plan(`scn.${id.split('.')[1]}-1`, mode, size, [`sec:${id}`])), g = b.goals.find((x) => x.ent === id)!, f = b.facts!.find((x) => x.head === `Secondary Objective: ${g.name}`)!; expect(/Beware/.test(f.text)).toBe(/Beware/.test(g.text!)); return g.text!; };
  it('warns that a Signpost is sprung within 2" (11219), in both modes', () => {
    for (const mode of ['pve', 'pvpve'] as const) expect(line(POST, mode, 2)).toContain('moves within 2" of an unread Signpost springs it');
  });
  it('says when the party is too small for the fourth drink (11463)', () => {
    for (const n of [1, 2, 3]) expect(line(SPRING, 'pve', n)).toContain(`so a party of ${n} cannot complete it`);
    expect(line(SPRING, 'pve', 4)).not.toContain('Beware');
    expect(line(SPRING, 'pvpve', 2)).not.toContain('Beware');
  });
  it('says that a Hero alone cannot lift the curse (11842)', () => {
    expect(line(CURSE, 'pve', 1)).toContain('a Hero alone cannot complete it');
    expect(line(CURSE, 'pve', 2)).not.toContain('Beware');
  });
});

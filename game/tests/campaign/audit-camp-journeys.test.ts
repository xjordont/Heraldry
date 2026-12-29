// The independent audit of the 120 Journey results (15309 to 15453). The table was written from the printed lines, before the code was run.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { C, newGame, step } from '../../src/engine/index.ts';
import type { EffectFile, State } from '../../src/engine/types.ts';
import { battleOf, openCampaign, type Answer, type Campaign, type Roll } from '../../src/campaign/index.ts';
import { audit, Camp } from '../../src/campaign/bench.ts';
import { checkOf } from '../../src/campaign/outcomes.ts';
import { T } from '../../src/scenarios/data.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import { ready, table, type Table } from '../kit.ts';
import { readManuscript } from '../../extract/lib/source.ts';

let db: Db;
beforeAll(async () => { db = await ready(); expect(openCampaign(db)).toEqual([]); });
const book = readManuscript().lines;
const FROM: Record<string, number> = { greenmark: 15415, ashlands: 15440, undermarches: 15465, 'pale-city': 15490, 'sun-drowned': 15515, mire: 15540 };
type Land = keyof typeof FROM;
/** Two Heroes of Level 3 (APL 3, half of it 2) with 20c, home from a victory with this result. */
const home = (land: Land, n: number, more: Roll[] = [], f?: (c: Campaign) => void): Camp => Camp.at('solo', [3, 3], f).dice([6, 2, 'Core Scenario'], [10, 5, 'Event'], [20, n, 'Journey'], ...more).go('h1', 'h2').say(land).win();
/** Everything that has changed, in words. `rule`: the rule with the id of the result. */
function seen(t: Camp, id: string): string[] {
  const p = t.p(), out: string[] = [], own = (r: string): string => (r === id ? 'rule' : r);
  if (p.coins !== 20) out.push(`${p.coins - 20}c`);
  for (const x of p.storage) out.push(`${x.q} ${x.e.startsWith('scr.') ? `scroll T${db.scrolls.get(x.e).tier}` : x.e}`);
  for (const { hero = 'party', x } of p.next) out.push(x.k === 'hp' || x.k === 'luck' ? `${hero} ${x.k} ${x.n}` : x.k === 'cond' ? `${hero} ${x.c}${x.d ?? ''}${x.until === 'own' ? ' own' : ''}` : x.k === 'rule' ? `${x.all ? 'all' : hero} ${own(x.r)}` : x.k === 'global' ? `battle ${own(x.r)}` : x.k === 'groups' ? `groups ${x.n}` : x.k === 'weather' ? `weather ${x.how}` : x.k === 'rolloff' ? `rolloff ${x.to}` : x.k === 'fact' ? `${hero} ${x.key} ${x.n ?? ''}${x.v ? ` v${x.v}` : ''}`.trim() : x.k);
  if (p.town && p.town.tap !== 4) out.push(`tap ${p.town.tap}`);
  for (const m of p.mods) if (m.k !== 'tap') out.push(`${m.k} ${m.k === 'off' ? m.n : m.k === 'sale' ? m.pct : ''} ${'at' in m ? m.at.join('+') : ''} x${m.uses} ${m.hero ?? ''}`.replace(/ +/g, ' ').trim());
  for (const b of p.boons) out.push(`${b.hero} boon`);
  for (const m of p.heroes) { if (m.hero.wounds) out.push(`${m.hero.id} wound ${m.hero.wounds}`); for (const x of m.marks) out.push(`${m.hero.id} mark ${x.name}`); }
  return out;
}
const H2: Roll = [2, 2], SCROLL = (): Roll => [T.tables.get('tier-1-scrolls')!.die as number, 1], PASS: Roll = [20, 20], FAIL: Roll = [20, 1];
const ANTI = '1 pot.t1.antitoxin', HEAL = '1 pot.t1.healing-potion', WATER = '1 gear.holy-water', CARE = 'free town.chirurgeons-care x1 h2';
// After a failed Check the Hero has a Luck Point left, and says no to a second roll.
/** d20, words that the printed line must have, dice, answers, and what follows. */
type Row = [number, string, (Roll | (() => Roll))[], Answer[], string[]];
const LANDS: Record<Land, Row[]> = {
  greenmark: [
    [1, 'Lose **3c**', [], [], ['-3c']], [2, 'already lost **1d8 + half APL HP**, rounding half APL up', [H2, [8, 5]], [], ['h2 hp 7']], [3, 'Gain **Bandages**', [], [], ['1 gear.bandages']],
    [4, '**1 Hero** may deploy up to **2"** outside their normal deployment zone', [], ['h2'], ['h2 forward 2']], [5, 'usable only on the first **SPI Check** or **Injuries Table**', [], ['h2'], ['h2 rule']],
    [6, 'grants **3 TAP** instead of **4 TAP**, unless the party pays **3c**', [], ['1'], ['tap 3']], [6, 'pays **3c** before', [], ['0'], ['-3c']],
    [7, 'one item bought at the **Grand Hall** during this Town Phase by **2c**', [], [], ['off 2 town.buy-and-sell-goods x1']], [8, 'first time that Hero would become **Bleeding**, **Burning**, or **Poisoned [dX]**', [], ['h2'], ['h2 rule']],
    [9, 'Gain **1c**', [], [], ['1c']], [10, 'No effect', [], [], []], [11, 'reroll one random Monster Group result', [], [], ['party regroup 1']], [12, 'one **Tier 1** consumable at **75%**', [], ['none'], []],
    [13, 'One Hero gains **Advantage** on their first **SPI Check**', [], ['h2'], ['h2 rule']], [14, 'One random carried mundane item is lost unless the party pays **1c**', [], [], []], [15, 'with **+1 Luck Point**', [], ['h2'], ['h2 luck 1']],
    [16, 'one random hidden hazard immediately after setup', [], [], ['battle camp.reveal']], [17, 'gain **+1** on your party\'s Round 1 Initiative roll', [], [], ['all rule']], [18, '**Final Random Monster Groups** by **1**', [], [], ['groups 1']],
    [19, 'one paid **Chapel** service during this Town Phase by **2c**', [], [], ['off 2 the-chapel x1']], [20, 'Gain **1c** and **Bandages**', [], [], ['1c', '1 gear.bandages']],
  ],
  ashlands: [
    [1, 'already lost **1d6 HP**', [H2, [6, 4]], [], ['h2 hp 4']], [2, '**Weakened** until the end of their first activation', [H2], [], ['h2 weakened']], [3, 'Gain **2c** and **Advantage** on the first **INT Check**', [], [], ['2c', 'all rule']],
    [4, '**1 random Tier 1 Scroll**', [SCROLL, [20, 1]], [], ['1 scroll T1']], [5, '**3 TAP** instead of **4 TAP**', [], [], ['tap 3']], [6, 'Once during the next Town Phase, you may sell one item at the **Grand Hall** for **75%** of its base value', [], [], ['sale 75 x1']],
    [7, '**1 Antitoxin**. Choose one Hero; they gain **Advantage** on the first Check they make to resist **Cursed** or another curse effect', [], ['h2'], [ANTI, 'h2 rule']], [8, 'Lose **1c**', [], [], ['-1c']], [9, 'roll one additional Core Scenario', [], [], ['scenario']], [10, 'No effect', [], [], []],
    [11, '**+1** on the first **INT Check**', [], ['h2'], ['h2 rule']], [12, 'must pass a **SPI Check** or begin the next adventure **Frightened**', [H2, FAIL], ['no'], ['h2 frightened']], [12, '**SPI Check**', [H2, PASS], [], []],
    [13, 'one **Ironworks** action during this Town Phase by **4c**', [], [], ['off 4 the-ironworks x1']], [14, '**1 Antitoxin** and **1c**', [], [], ['1c', ANTI]], [15, '**+1 Luck Point**', [], ['h2'], ['h2 luck 1']], [16, 'rolled twice and the players choose one', [], [], ['weather twice']],
    [17, '**1 random Tier 2 Special Item** or **4c**, the party\'s choice', [], ['1'], ['4c']], [18, '**1d4 HP** and **Poisoned [d4]**', [H2, [4, 3]], [], ['h2 hp 3', 'h2 poisoned4 own']], [19, 'one **Arcane Spire** action during this Town Phase by **4c**', [], [], ['off 4 the-arcane-spire x1']],
    [20, 'Gain **4c** and **1 random Tier 1 Scroll**', [SCROLL, [20, 1]], [], ['4c', '1 scroll T1']],
  ],
  undermarches: [
    [1, '**1d6 HP**', [H2, [6, 6]], [], ['h2 hp 6']], [2, '**3 TAP**', [], [], ['tap 3']], [3, '**1 Healing Potion** and **1c**', [], [], ['1c', HEAL]], [4, '**1 Antitoxin**. Choose one Hero; they are **Resistant** to poison', [], ['h2'], [ANTI, 'h2 rule']],
    [5, 'receives no winner\'s choice', [], [], ['party noWinner']], [6, '**Chapel** service or **Ironworks** action during this Town Phase by **4c**', [], [], ['off 4 the-chapel+the-ironworks x1']], [7, '**1 Antitoxin**', [], [], [ANTI]], [8, 'by **1**', [], [], ['groups 1']],
    [9, 'first **STR Check** or **INT Check** made to interact with terrain', [], ['h2'], ['h2 rule']], [10, 'No effect', [], [], []], [11, '**+1** on your party\'s Round 1', [], [], ['all rule']], [12, 'Lose **1c** and one random carried consumable', [], [], ['-1c']],
    [13, 'must pass a **STR Check** or begin the next adventure **Slowed**', [H2, FAIL], ['no'], ['h2 slowed']], [13, '**STR Check**', [H2, PASS], [], []], [14, '**2c**', [], [], ['2c']], [15, '**1 Basic Venom**', [], [], ['1 psn.t1.basic-venom']],
    [16, 'reveal one random treasure marker before deployment', [], [], ['party treasure 1']], [17, 'Up to **2 Heroes** may deploy up to **2"** outside their normal deployment zone', [], [], ['party forward 2 v2']], [18, 'extracted no carried objective, lose **1c**', [], [], ['-1c']], [19, '**Arcane Spire** action during this Town Phase by **4c**', [], [], ['off 4 the-arcane-spire x1']],
    [20, 'Gain **3c** and one random Tier 1 Scroll', [SCROLL, [20, 1]], [], ['3c', '1 scroll T1']],
  ],
  'pale-city': [
    [1, '**3 TAP**', [], [], ['tap 3']], [2, '**1d6 HP**', [H2, [6, 1]], [], ['h2 hp 1']], [3, '**2c** and **1 Healing Potion**', [], [], ['2c', HEAL]], [4, '**Chapel** service during this Town Phase by **4c**. One chosen Hero gains **+1** on the next **SPI Check**', [], ['h2'], ['off 4 the-chapel x1', 'h2 boon']],
    [5, 'roll one additional Core Scenario', [], [], ['scenario']], [6, '**Slowed** until the end of their first activation', [H2], [], ['h2 slowed']], [7, '**Resistant** to **ice**', [], ['h2'], ['h2 rule']], [8, 'Lose **1c**', [], [], ['-1c']], [9, '**+1 Luck Point**', [], ['h2'], ['h2 luck 1']], [10, 'No effect', [], [], []],
    [11, 'Reveal one random hidden hazard immediately after setup', [FAIL], ['h2', 'no'], ['battle rule', 'h2 mark Heard the Song']], [11, 'One Hero must make a **SPI Check**', [PASS], ['h2'], ['battle rule']], [12, '**Burning**, **Poisoned [dX]**, or **Frightened**', [], ['h2'], ['h2 rule']],
    [13, 'suffers **-1** on their first attack damage roll', [H2], [], ['h2 rule']], [14, '**Tier 1** or **Tier 2** potion at **50%**', [], ['none'], []], [15, 'deals **-1 damage**', [], [], ['battle rule']], [16, '**1 Holy Water** and **1c**', [], [], ['1c', WATER]], [17, 'redeploy up to **2"**', [], [], ['battle rule']],
    [18, 'must pass a **STR Check** or gain **1 Wound**', [H2, FAIL], ['no'], [CARE, 'h2 wound 1']], [18, 'for **0 TAP**; the normal coin cost still applies', [H2, PASS], [], []], [19, 'first **Guild of Keys** action taken during this Town Phase costs **0 TAP**', [], [], ['free the-guild-of-keys x1']], [20, '**4c**', [], [], ['4c']],
  ],
  'sun-drowned': [
    [1, '**3 TAP**', [], [], ['tap 3']], [2, '**1d4 HP** and with **1 fewer Luck Point**', [H2, [4, 2]], [], ['h2 hp 2', 'h2 luck -1']], [3, '**Tier 1** consumable or one **Pack Mule** at **50%**', [], ['none'], []], [4, '**2c**', [], [], ['2c']], [5, '**Poisoned [dX]** or **Burning**', [], ['h2'], ['h2 rule']],
    [6, 'by **1**', [], [], ['groups 1']], [7, 'Up to **2 Heroes** may deploy up to **2"** outside their normal deployment zone', [], [], ['party forward 2 v2']], [8, 'Lose **1c**', [], [], ['-1c']], [9, '**STR Check** or begin the next adventure having already lost **1d4 HP** and **Poisoned [d4]**', [H2, FAIL, [4, 4]], ['no'], ['h2 hp 4', 'h2 poisoned4 own']], [9, '**STR Check**', [H2, PASS], [], []],
    [10, 'No effect', [], [], []], [11, 'one paid **Chapel** service or **Arcane Spire** action during this Town Phase by **4c**', [], [], ['off 4 the-chapel+the-arcane-spire x1']], [12, 'roll PvE Initiative twice', [], [], ['all rule']], [13, '**1 Basic Venom** and **1c**', [], [], ['1c', '1 psn.t1.basic-venom']],
    [14, 'extracted no carried objective, lose **1c**', [], [], ['-1c']], [15, '**Weakened**', [H2], [], ['h2 weakened']], [16, 'reroll the next adventure\'s Weather result once', [], [], ['weather again']], [17, '**3c**', [], [], ['3c']], [18, '**1 Holy Water**. Choose one Hero; the first time they would become **Frightened**', [], ['h2'], [WATER, 'h2 rule']],
    [19, 'one **Ironworks** action during this Town Phase by **4c**', [], [], ['off 4 the-ironworks x1']], [20, '**5c** and **1 random Tier 1 Scroll**', [SCROLL, [20, 1]], [], ['5c', '1 scroll T1']],
  ],
  mire: [
    [1, '**1d4 HP** and **Poisoned [d6]**', [H2, [4, 1]], [], ['h2 hp 1', 'h2 poisoned6 own']], [2, '**3 TAP**', [], [], ['tap 3']], [3, '**1 Antitoxin**. Choose one Hero; the first time they would become **Poisoned [dX]** or **Bleeding**', [], ['h2'], [ANTI, 'h2 rule']], [4, 'Gain **2c**. One chosen Hero gains **Advantage** on the first **DEX Check** or **STR Check**', [], ['h2'], ['2c', 'h2 rule']],
    [5, 'automatically win the **Setup Roll-off** in the next adventure. In solo or cooperative play, roll one additional', [], [], ['rolloff us', 'scenario']], [6, '**Weakened**', [H2], [], ['h2 weakened']], [7, 'one random consumable from Storage or lose **1c** if none', [], [], ['-1c']], [8, '**+1 Luck Point**', [], ['h2'], ['h2 luck 1']],
    [9, '**1 Antitoxin** and **1 Healing Potion**', [], [], [ANTI, HEAL]], [10, 'No effect', [], [], []], [11, 'by **1**', [], [], ['groups 1']], [12, 'first **INT Check** or **SPI Check**', [], ['h2'], ['h2 rule']], [13, '**STR Check** or gain **1 Wound**', [H2, FAIL], ['no'], [CARE, 'h2 wound 1']], [13, '**0 TAP**', [H2, PASS], [], []],
    [14, '**Tier 1** or **Tier 2** potion at **50%**', [], ['none'], []], [15, '**1 Holy Water** and **1c**', [], [], ['1c', WATER]], [16, 'Up to **2 Heroes** may deploy up to **2"** outside their normal deployment zone', [], [], ['party forward 2 v2']], [17, '**+1** on your party\'s Round 1', [], [], ['all rule']],
    [18, '**Chapel** service during this Town Phase by **4c**, but one random Hero must pass a **SPI Check**', [H2, FAIL], ['no'], ['h2 frightened', 'off 4 the-chapel x1']], [18, '**SPI Check**', [H2, PASS], [], ['off 4 the-chapel x1']], [19, 'may ignore the first reinforcement spawn', [], [], ['party ferry 1']], [20, '**4c** and **1 random Tier 1 Scroll**', [SCROLL, [20, 1]], [], ['4c', '1 scroll T1']],
  ],
};
describe('the 120 results, line by line', () => {
  for (const [land, rows] of Object.entries(LANDS)) for (let n = 1; n <= 20; n++) it(`audit jny.${land}.${n} (${FROM[land] + n}): what the printed line gives, and nothing else`, () => {
    const id = `jny.${land}.${n}`, l = rows.filter((r) => r[0] === n), line = book[FROM[land] + n - 1];
    expect(l.length).toBeGreaterThan(0);
    expect(line.startsWith(`| ${n} | **${db.journeys.get(id).name}:**`)).toBe(true);
    for (const [, words, dice, say, out] of l) {
      expect(line).toContain(words);
      const t = home(land, n, dice.map((d) => (typeof d === 'function' ? d() : d))).say(...say);
      expect(t.left).toBe(0);
      expect(seen(t, id).sort()).toEqual([...out].sort());
      expect(t.q.at).toBe('town.act');
      expect(audit(t.c).filter((x) => !/the ledger says|Wounds/.test(x))).toEqual([]);
    }
  });
});

describe('what the setup sequence reads', () => {
  /** On to the next battle. */
  const again = (t: Camp): Camp => { t.to('town.act').say('end').dice([6, 3, 'Core Scenario'], [10, 5, 'Event']).go('h1', 'h2'); if (t.q.at !== 'battle') t.say('greenmark'); return t; };
  const seat = (c: Campaign, o: object = {}): { s: State; to: (re: RegExp) => string[]; pick: (id: string) => void } => {
    const def = SCN.scenarios.get('scn.basic-1')!, b = battleOf(c), x = { s: null as unknown as State, titles: [] as string[] };
    const put = <R,>(f: () => R): R => { SCN.scenarios.set('scn.basic-1', { ...def, placing: undefined, groups: undefined, finalGroups: 0, clock: undefined, random: [], ...o } as never); try { return f(); } finally { SCN.scenarios.set('scn.basic-1', def); } };
    x.s = put(() => newGame({ ...b.opts, scenario: 'scn.basic-1', variants: ['sec:none'], weather: 'none' }, b.setup).state);
    const pick = (id: string): void => { x.s = put(() => step(x.s, { n: x.s.ask!.n, pick: [id] }).state); };
    /** Safe answers until a question with this title, and the titles on the way. */
    const to = (re: RegExp): string[] => { const l: string[] = []; for (let i = 0; i < 40 && !re.test(x.s.ask!.title); i++) { l.push(x.s.ask!.title); pick(String(x.s.ask!.ctx.suggest ?? x.s.ask!.options[0].id)); } return l; };
    return { get s() { return x.s; }, to, pick } as never;
  };
  const squares = (s: State): number[] => s.ask!.options.filter((o) => o.sq !== undefined).map((o) => o.sq!);
  const beyond = (s: State): number[] => { const zone = s.map.zones[(s.scen.zone as string[])[0]]; return squares(s).filter((q) => !zone.includes(q)); };
  it('audit forward (15375, 15415, 15449): both Heroes may stand 2" outside their zone in any direction (D-1043, owner), and nobody may without it', () => {
    for (const [land, n] of [['undermarches', 17], ['sun-drowned', 7], ['mire', 16]] as [Land, number][]) {
      const g = seat(again(home(land, n)).c);
      g.to(/^Place (Ash|Birch)/);
      const w = g.s.map.w, zone = g.s.map.zones[(g.s.scen.zone as string[])[0]], out = beyond(g.s);
      expect(out.length).toBeGreaterThan(0);
      for (const q of out) { expect(Math.min(...zone.map((z) => distHalf(w, q, 1, z, 1)))).toBeLessThanOrEqual(4); }
      g.pick(`sq:${out[0]}`);
      expect(beyond(g.s).length).toBeGreaterThan(0);
    }
    const g = seat(again(home('mire', 10)).c);
    g.to(/^Place (Ash|Birch)/);
    expect(beyond(g.s)).toEqual([]);
  });
  it('audit forward (15375): of three Heroes no more than two', () => {
    const t = Camp.at('solo', [3, 3, 3]).dice([6, 2], [10, 5], [20, 17, 'Journey']).go('h1', 'h2', 'h3').say('undermarches').win().to('town.act').say('end').dice([6, 3], [10, 5]).go('h1', 'h2', 'h3').say('greenmark'), g = seat(t.c);
    g.to(/^Place /);
    g.pick(`sq:${beyond(g.s)[0]}`); g.pick(`sq:${beyond(g.s)[0]}`);
    expect(g.s.ask!.title).toMatch(/^Place /);
    expect(beyond(g.s)).toEqual([]);
  });
  it('audit noWinner (15363): a solo party does not choose its zone, and otherwise it does', () => {
    const ask = (n: number): boolean => seat(again(home('undermarches', n)).c).to(/^Place (Ash|Birch)/).some((x) => /^Choose your/.test(x));
    expect([ask(10), ask(5)]).toEqual([true, false]);
  });
  it('audit treasure (15374): one marker with a hidden face is open for all before the first Hero is placed, and no trap', () => {
    const objects = (): object[] => [{ at: 'e1', key: 'a', kind: 'chest', name: 'Chest', secret: 'gold' }, { at: 'e1', key: 'b', kind: 'chest', name: 'Chest 2', secret: 'relic' }, { at: 'e1', key: 'c', kind: 'trap', name: 'Trap', secret: 'spikes' }];
    const hidden = (n: number): string[] => { const g = seat(again(home('undermarches', n)).c, { objects }); g.to(/^Place (Ash|Birch)/); return g.s.objs.filter((o) => o.known).map((o) => o.kind).sort(); };
    expect(hidden(10)).toEqual(['chest', 'chest', 'trap']);
    expect(hidden(16)).toEqual(['chest', 'trap']);
  });
  it('audit rolloff (15342, 15363, 15388, 15438): in competitive play the winner is settled without a roll', () => {
    for (const [climate, n, winner] of [[2, 9, 0], [3, 5, 1], [4, 5, 0], [6, 5, 0]]) {
      const t = Camp.at('rival', [1, 1], undefined, [6, climate, 'Climate'], [6, 2], [10, 5], [10, 5], [20, n, 'Journey'], [20, 10, 'Journey']).to('battle').win().free().to('town.act', 1).dice([6, 1, 'Climate'], [6, 3], [10, 5], [10, 5]).say('end').to('battle');
      expect(battleOf(t.c).setup.carried).toMatchObject({ rolloff: winner });
      const g = seat(t.c);
      expect(g.s.scen.winner).toBe(winner);
    }
  });
});

describe('Hidden Ferry (15452)', () => {
  const SENDS = 'fx.audit-ferry.send';
  const board = (sides: number[], units = 'mon.goblin'): Table => {
    C.load({ batch: 'audit-ferry', source: '-', rules: { [SENDS]: { name: 'Sends', acts: [{ id: 'go', name: 'Send', cost: { ap: 1 }, harmful: false, do: [{ op: 'arrive', key: 'sent', units: [{ m: units, n: 2 }], at: 'self', within: 3, total: 2 }] }] } } } as EffectFile);
    return table({ rows: ['A.......', '........', '........', '........', '.......B'], who: { A: { plain: [0, 0, 0, 0], ap: 4, rules: [SENDS] }, B: { plain: [0, 0, 0, 0], side: 1 } } }).set((s) => { s.scen.winner = 1; if (sides.length) s.scen.carried = { ferry: sides.map((side) => ({ side, n: 1, ent: 'jny.mire.19' })) }; }).start('A');
  };
  const send = (t: Table): number => { t.act(`ability:${SENDS}#act.go`); return t.s.units.filter((u) => u.kind === 'monster' && u.at === 'in').length; }, asks = (t: Table): number[] => t.asked.filter((q) => /ignore these reinforcements/.test(q.title)).map((q) => q.side as number);
  it('audit jny.mire.19 (15452): the first arrival is ignored, leaves no Group behind, and the second comes in full', () => {
    const t = board([0]).say('jny.mire.19', 'yes');
    expect([send(t), t.s.groups.length]).toEqual([0, 0]);
    expect([send(t), asks(t).length]).toEqual([2, 1]);
  });
  it('audit jny.mire.19 (15452): "may": they can come, and then it is spent', () => {
    const t = board([0]).say('jny.mire.19', 'no');
    expect(send(t)).toBe(2);
    send(t);
    expect(asks(t)).toHaveLength(1);
  });
  it('audit jny.mire.19 (15452): only the party with the ferry is asked, the second one too when the first lets them come, and nobody without it', () => {
    const none = board([]); expect([send(none), asks(none)]).toEqual([2, []]);
    const one = board([1]).say('jny.mire.19', 'no'); send(one); expect(asks(one)).toEqual([1]);
    const two = board([0, 1]).say('jny.mire.19', 'no').say('jny.mire.19', 'no'); expect(send(two)).toBe(2); send(two); expect(asks(two)).toEqual([0, 1]);
    const last = board([0, 1]).say('jny.mire.19', 'no').say('jny.mire.19', 'yes'); expect(send(last)).toBe(0);
  });
});

describe('Chapel of Saint Cael (15387)', () => {
  it('audit jny.pale-city.4 (15387): the +1 counts for the Checks of Lingering Hex and Rot-God Idol too, once, and not for a STR Check', () => {
    const go = (land: Land, n: number, ab: 'SPI' | 'STR', boon: boolean): [string[], number] => {
      const f = (c: Campaign): void => { if (boon) c.parties[0].boons.push({ ent: 'jny.pale-city.4', name: 'Chapel of Saint Cael', r: 'jny.pale-city.4', hero: 'h2' }); }, face = 11 - checkOf(Camp.at('solo', [3, 3]).m('h2'), ab, 'jny.greenmark.10').n;
      const t = home(land, n, [H2, [20, face]], f);
      if (t.q.at === 'outcome.luck') t.say('no');
      return [t.p().next.map((x) => x.x.k), t.p().boons.length];
    };
    for (const [land, n] of [['ashlands', 12], ['mire', 18]] as [Land, number][]) expect([go(land, n, 'SPI', false), go(land, n, 'SPI', true)]).toEqual([[['cond'], 0], [[], 0]]);
    expect(go('undermarches', 13, 'STR', true)).toEqual([['cond'], 1]);
  });
});

describe('against the real Town', () => {
  it('audit jny.ashlands.6 (15339): one sale at 75% of the base value, and the next at 50%', () => {
    const e = 'wpn.longsword', t = home('ashlands', 6, [], (c) => { c.parties[0].storage = [{ e, q: 2 }]; }), was = t.p().coins;
    t.say('town.buy-and-sell-goods');
    const sell = (): string => t.q.options.find((o) => o.id.startsWith('sell:'))!.id;
    t.say(sell()); expect(t.q.at).toBe('town.rate');
    const q = t.q.options.find((o) => o.id.startsWith('mod'))!; expect(q.label).toMatch(/75%/);
    t.say(q.id); const first = t.p().coins - was;
    expect(first).toBe(Math.floor((db.gear.find(e) ?? db.weapons.get(e) as { cost?: number }).cost! * 0.75));
    t.say(sell()); expect(t.q.at).not.toBe('town.rate');
  });
  it('audit jny.ashlands.13, jny.undermarches.6, jny.sun-drowned.19, jny.ashlands.19, jny.undermarches.19 (15346 to 15428): the reductions are for actions that stand at these places', () => {
    const at = (id: string): string => db.town.get(id).at as string;
    expect([at('town.masterwork-upgrade'), at('town.scribe-scroll'), at('town.research-power'), at('town.transcribe-lore'), at('town.chirurgeons-care'), at('town.accept-contract')]).toEqual(['the-ironworks', 'the-arcane-spire', 'the-arcane-spire', 'the-arcane-spire', 'the-chapel', 'the-guild-of-keys']);
  });
  it('audit jny.greenmark.8 (15316): Bleeding, Burning, and Poisoned share one use, and other conditions leave it alone', async () => {
    const { addCond } = await import('../../src/engine/unit.ts');
    const t = table({ rows: ['A.......'], who: { A: { plain: [0, 0, 0, 0], rules: ['jny.greenmark.8'] } } }), get = (c: 'prone' | 'burning' | 'bleeding' | 'poisoned', d?: number): string[] => { t.run((g) => { addCond(g, g.s.units[0], c, d ? { d } : {}); }); return t.u('A').cond.map((x) => x.c); };
    expect([get('prone'), get('poisoned', 4), get('burning', 6), get('bleeding')]).toEqual([['prone'], ['prone'], ['prone', 'burning'], ['prone', 'burning', 'bleeding']]);
  });
});

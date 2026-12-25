import { describe, expect, it } from 'vitest';
import codex from '../../extract/codex.ts';
import { buildSections, ExtractError, loadCtx, parseBlocks, slug, toJson } from '../../extract/lib/index.ts';
import type { Ctx, ExtractModule } from '../../extract/lib/index.ts';
import campaign from '../../extract/modules/campaign.ts';
import triumph from '../../extract/modules/campaign-triumph.ts';
import monsters from '../../extract/modules/monsters.ts';
import scenarioMonsters from '../../extract/modules/monsters.scenario.ts';
import { coinsIn, labelledLines, readLabel } from '../../extract/parse/scenarios.ts';
import secondaryModule from '../../extract/modules/scenarios-secondary.ts';
import tablesModule from '../../extract/modules/scenarios-tables.ts';
import scenariosModule from '../../extract/modules/scenarios.ts';
import rules from '../../extract/rules.ts';
import { build, runModules } from '../../extract/run.ts';
import type {
  AdventureTables, CampaignTables, ClockEntry, CoinFormula, ComponentEntry, HiredEntry, JourneyEntry, LedgerEntry, Orphan, ScenarioGen,
  ScenarioMonster, ScenarioRule, SecondaryGen, Sourced, TableRow, TownAction, TriumphBoss, TriumphObjective, TriumphTables, VeteranEntry, WeatherEntry,
} from '../../src/data/gen.ts';

const ctx = loadCtx();
const mine = [scenariosModule, secondaryModule, tablesModule, campaign, triumph];
const run = (c: Ctx): ReturnType<typeof build> => build(c, runModules(c, [codex, rules, monsters, scenarioMonsters, ...mine]));
const built = run(ctx);
const file = <T>(name: string): T => { const v = built.files.get(`data/generated/${name}`); if (!v) throw new Error(`no ${name}`); return v as T; };

const scenarios = file<ScenarioGen[]>('scenarios.json');
const scenarioRules = file<ScenarioRule[]>('scenario-rules.json');
const secondary = file<SecondaryGen[]>('secondary.json');
const weather = file<WeatherEntry[]>('weather.json');
const clocks = file<ClockEntry[]>('clocks.json');
const tables = file<AdventureTables>('adventure-tables.json');
const expedition = file<TableRow[]>('expedition.json');
const journeys = file<JourneyEntry[]>('journeys.json');
const town = file<TownAction[]>('town.json');
const hirelings = file<HiredEntry[]>('hirelings.json');
const companions = file<HiredEntry[]>('companions.json');
const components = file<ComponentEntry[]>('components.json');
const veterans = file<VeteranEntry[]>('veterans.json');
const bosses = file<TriumphBoss[]>('triumph-bosses.json');
const objectives = file<TriumphObjective[]>('triumph-objectives.json');
const money = file<CampaignTables>('campaign-tables.json');
const finale = file<TriumphTables>('triumph-tables.json');
const profiles = file<ScenarioMonster[]>('scenario-monsters.json');
const entries = built.shared.get('data/ledger/entries.json') as LedgerEntry[];
const everything: Sourced[] = [
  ...scenarios, ...scenarioRules, ...secondary, ...weather, ...clocks, ...expedition, ...journeys, ...town, ...hirelings, ...companions, ...components, ...veterans, ...bosses, ...objectives,
];
const get = <T extends Sourced>(all: T[], id: string): T => { const e = all.find((x) => x.id === id); if (!e) throw new Error(`no ${id}`); return e; };

/** Lines of a numbered section that match, counted straight from the manuscript. */
const lines = (sec: string): string[] => ctx.ms.lines.slice(ctx.sec(sec).n - 1, ctx.sec(sec).end);
const count = (sec: string, re: RegExp): number => lines(sec).filter((x) => re.test(x)).length;
/** Words and numbers only, so that text can be compared when its marks and line breaks differ. */
const words = (x: string): string => (x.match(/[\p{L}\p{N}]+/gu) ?? []).join(' ');
/** Value of a coin formula or a scaling expression. Every division rounds down. */
function value(expr: string, apl: number): number {
  const js = expr.replace(/\bapl\b/g, String(apl)).replace(/\bmax\b/g, 'Math.max');
  if (!/^[\d\s()+*/,]*(?:Math\.max[\d\s()+*/,]*)?$/.test(js)) throw new Error(`cannot evaluate ${expr}`);
  return Math.floor(Function(`return ${js}`)() as number);
}

/** The book with one line changed. */
function changed(line: number, from: string, to: string): Ctx {
  const old = ctx.ms.line(line);
  if (!old.includes(from)) throw new Error(`line ${line} has no ${from}`);
  const all = [...ctx.ms.lines];
  all[line - 1] = old.replace(from, to);
  const blocks = parseBlocks(all);
  const sections = buildSections(blocks);
  const ms = { ...ctx.ms, lines: all, line: (n: number) => all[n - 1], slice: (a: number, b: number) => all.slice(a - 1, b).join('\n') };
  return {
    ...ctx, ms, blocks, sections,
    sec: (num) => { const s = sections.find((x) => x.num === num); if (!s) throw new Error(`no section ${num}`); return s; },
    at: (n) => sections.filter((s) => s.n <= n).at(-1)!,
    use: <T>() => profiles as T,
  };
}
const running = (m: ExtractModule, line: number, from: string, to: string) => (): unknown => m.run(changed(line, from, to));

describe('counts', () => {
  it('has every entry that section 7 of the brief lists', () => {
    expect({
      scenarios: scenarios.length, secondary: secondary.length, weather: weather.length, clocks: clocks.length, journeys: journeys.length, expedition: expedition.length, town: town.length,
      hirelings: hirelings.length, companions: companions.length, components: components.length, veterans: veterans.length, bosses: bosses.length, objectives: objectives.length,
    }).toEqual({
      scenarios: 36, secondary: 120, weather: 36, clocks: 4, journeys: 120, expedition: 10, town: 16, hirelings: 15, companions: 11, components: 10, veterans: 10, bosses: 15, objectives: 10,
    });
  });
  it('agrees with a plain count of the lines of the manuscript', () => {
    expect(count('10.4', /^#+ Scenario \d+: /)).toBe(scenarios.length);
    expect(count('10.2', /^\*\*\d+\. .+\*\*$/)).toBe(secondary.length);
    expect(count('10.3', /^\| [1-6] \| [A-Z]/)).toBe(weather.length);
    expect(count('10.5.7', /^\| \d \| /)).toBe(clocks.length);
    expect(count('11.2.1', /^\| \d+ \| \*\*/)).toBe(expedition.length);
    expect(count('11.2.3', /^\| \d+ \| \*\*/)).toBe(journeys.length);
    expect(count('11.2.4', /^- \*\*[^*]+ \[\d TAP\]:\*\*/)).toBe(town.length);
    expect(count('11.2.5', /^\| \*\*[A-Z][^|]*\| \d/)).toBe(hirelings.length);
    expect(count('11.2.6', /^\| \*\*[A-Z][^|]*\| \d/)).toBe(companions.length);
    expect(count('11.3', /^\*\*Benefit:\*\*/)).toBe(components.length);
    expect(count('11.4', /^\| \*\*The /)).toBe(veterans.length);
    expect(count('11.5.4', /^\| \d+ \| /)).toBe(bosses.length);
    expect(count('11.5.4', /^\*\*\d+\. .+\*\*$/)).toBe(objectives.length);
  });
  it('gives each Climate its share', () => {
    const per = (all: { climate: string }[]): number[] => tables.scenarios.filter((r) => r.roll === 1).map((r) => all.filter((x) => x.climate === r.climate).length);
    expect(per(scenarios)).toEqual([6, 6, 6, 6, 6, 6]);
    expect(per(secondary)).toEqual([20, 20, 20, 20, 20, 20]);
    expect(per(weather)).toEqual([6, 6, 6, 6, 6, 6]);
    expect(per(journeys)).toEqual([20, 20, 20, 20, 20, 20]);
  });
});

describe('ids, text, and coverage', () => {
  it('uses the id patterns of the contracts, each once', () => {
    const ids = everything.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const climate = '(?:greenmark|ashlands|undermarches|pale-city|sun-drowned|mire)';
    const word = '[a-z0-9]+(?:-[a-z0-9]+)*';
    const shape = new RegExp(`^(?:scn\\.${climate}-[1-6](?:\\.${word})?|(?:sec|wea)\\.${climate}\\.${word}|jny\\.${climate}\\.\\d+|exp\\.\\d+|(?:clock|town|hire|pet|comp|vet|tboss|tobj)\\.${word})$`);
    expect(ids.filter((id) => !shape.test(id))).toEqual([]);
  });
  it('puts every entry in the ledger with its lines, and with the gate of its chapter', () => {
    for (const e of everything) {
      const l = entries.find((x) => x.id === e.id)!;
      expect(l).toMatchObject({ name: e.name, lines: e.lines, textHash: e.hash, gate: e.lines[0] >= ctx.sec('11').n ? 'G7' : 'G5' });
      expect(e.text).toBe(ctx.ms.slice(e.lines[0], e.lines[1]));
    }
  });
  it('leaves no paragraph of chapters 10 and 11 without an entry', () => {
    const orphans = built.shared.get('data/generated/orphans.json') as Orphan[];
    expect(orphans.filter((o) => o.mark === 'open' && /^1[01](?:\.|$)/.test(o.sec))).toEqual([]);
  });
  it('gives the same files twice', () => {
    const again = run(ctx);
    for (const [path, v] of built.files) expect(toJson(again.files.get(path)), path).toBe(toJson(v));
  });
});

describe('nothing is dropped', () => {
  const rest = (e: Sourced, parts: { line: number; end: number }[]): string[] => Array.from({ length: e.lines[1] - e.lines[0] }, (_, i) => e.lines[0] + 1 + i)
    .filter((n) => ctx.ms.line(n).trim() && !parts.some((p) => p.line <= n && p.end >= n)).map((n) => ctx.ms.line(n));

  it('puts every line of a scenario in one block, in order, apart from the flavour and rules', () => {
    for (const s of scenarios) {
      s.blocks.forEach((b, i) => { if (i) expect(b.line, `${s.id} ${b.label}`).toBeGreaterThan(s.blocks[i - 1].line); });
      for (const x of rest(s, s.blocks)) expect(x === '---' || /^\*[^*]/.test(x), `${s.id}: ${x}`).toBe(true);
      for (const b of s.blocks) {
        const printed = words(ctx.ms.slice(b.line, b.end));
        expect(words([b.label, b.paren ?? '', b.text].join(' ')), `${s.id} line ${b.line}`).toBe(printed);
      }
    }
  });
  it('keeps every line of a Secondary Objective as one block, with its label', () => {
    for (const e of secondary) {
      expect(e.blocks.map((b) => b.line)).toEqual(Array.from({ length: e.lines[1] - e.lines[0] }, (_, i) => e.lines[0] + 1 + i));
      for (const b of e.blocks) expect(words(`${b.label} ${b.text}`), `line ${b.line}`).toBe(words(ctx.ms.line(b.line)));
    }
  });
  it('puts every line of a Triumph Objective in one block', () => {
    for (const o of objectives) {
      expect(rest(o, o.blocks), o.id).toEqual([]);
      for (const b of o.blocks) {
        const printed = words(ctx.ms.slice(b.line, b.end));
        expect(printed.endsWith(words(b.text)) && printed.startsWith(words(b.label)), `line ${b.line}`).toBe(true);
      }
    }
  });
  it('keeps every word of the table rows and the Town actions', () => {
    const same = (e: Sourced, ...parts: (string | number | undefined)[]): void => {
      expect(words(parts.join(' ')), e.id).toBe(words(e.text));
    };
    for (const e of [...expedition, ...journeys, ...weather]) same(e, e.roll[0] === e.roll[1] ? e.roll[0] : e.roll.join(' '), e.name, e.effect);
    for (const c of clocks) same(c, c.roll, c.name, c.trigger, c.escalation, c.threshold, c.mitigation);
    for (const t of town) same(t, t.name, t.tap, 'TAP', t.effect);
    for (const v of veterans) same(v, get(components, v.component).name, v.name, v.benefit);
    for (const h of [...hirelings, ...companions]) {
      same(h, h.name, h.minSpi, `${h.cost}c`, h.spd, 'SMLH'[h.sz], h.hp, h.av, h.attack ? `${h.attack.name} ${h.attack.raw} ${h.attack.range ?? ''}` : 'None', h.special);
      const kept = h.abilities.map((a) => [a.name, a.ap === undefined ? '' : `${a.ap} AP`, a.nrg === undefined ? '' : `${a.nrg} NRG`, a.paren, a.text].join(' ')).join(' ');
      expect(words(kept), h.id).toBe(h.special === 'None.' ? '' : words(h.special));
    }
  });
});

describe('scenarios', () => {
  it('reads Hunt the Wild Beast', () => {
    const s = get(scenarios, 'scn.greenmark-1');
    expect(s).toMatchObject({ name: 'Hunt the Wild Beast', intro: true, n: 1, climate: 'greenmark', monsters: ['mon.great-forest-boar'], size: [36, 36] });
    expect(scenarios.filter((x) => x.intro).map((x) => x.id)).toEqual(tables.scenarios.filter((r) => r.intro).map((r) => r.scenario));
  });
  it('agrees with the table of scenarios and the Pressure Clocks', () => {
    expect(scenarios.map((s) => [s.id, s.name, s.glance])).toEqual(tables.scenarios.map((r) => [r.scenario, r.name, r.glance]));
    for (const s of scenarios) expect(clocks.map((c) => c.id), s.id).toContain(s.clock);
    for (const c of clocks) expect(scenarios.some((s) => s.clock === c.id), c.id).toBe(true);
  });
  it('gives each titled rule to its scenario', () => {
    for (const s of scenarios) {
      expect(s.rules).toEqual(scenarioRules.filter((r) => r.scenario === s.id).map((r) => r.id));
      expect(s.blocks.filter((b) => b.rule).map((b) => b.rule)).toEqual(s.rules);
      for (const id of s.rules) expect(id).toBe(`${s.id}.${slug(get(scenarioRules, id).name)}`);
      expect(s.rounds).toBeGreaterThanOrEqual(5);
    }
  });
  it('names the Monsters of every stat row, and every one-line profile belongs to an entry', () => {
    expect(scenarios.flatMap((s) => s.stats)).toHaveLength(37);
    expect(profiles.filter((p) => p.in.startsWith('scn.')).map((p) => p.id).sort()).toEqual(scenarios.flatMap((s) => s.monsters).sort());
    for (const p of profiles.filter((x) => x.in.startsWith('sec.'))) {
      const e = get(secondary, p.in);
      expect(p.lines[0] >= e.lines[0] && p.lines[1] <= e.lines[1], p.id).toBe(true);
    }
  });
  it('reads roles, Groups, and their arrival', () => {
    expect(scenarios.filter((s) => s.roles)).toHaveLength(count('10.4', /^\*\*Role Assignment:\*\*/));
    for (const s of scenarios) {
      const bullets = s.blocks.find((b) => b.label === 'Random Monster Setup')!.text.split('\n').filter((x) => x.startsWith('- '));
      expect(s.groups, s.id).toHaveLength(bullets.length);
      for (const g of s.groups) {
        expect(g.roll === s.climate || g.fixed !== undefined, `line ${g.line}`).toBe(true);
        expect(g.enters === 'round', `line ${g.line}`).toBe(g.round !== undefined);
      }
    }
  });
});

describe('coin formulas', () => {
  it('finds every one, and works out the printed arithmetic', () => {
    const all: CoinFormula[] = [...scenarios, ...secondary].flatMap((e) => e.coins ?? []);
    const printed = [...lines('10.2'), ...lines('10.4')].join('\n').match(/\(\d+ \+ \(\d+ × APL\)\)(?:\/\d+)? Coins/g)!.length;
    // The six bands stand in 10.2 before the first Climate.
    expect(all.length + tables.rewardBands.length).toBe(printed);
    for (const f of all) {
      const m = /^(?:(\d+) × )?\((\d+) \+ \((\d+) × APL\)\)(?:\/(\d+))? Coins(?:.*minimum(?: of)? (\d+)c)?$/.exec(f.raw)!;
      for (const apl of [1, 4, 10]) {
        const by = Math.floor((Number(m[1] ?? 1) * (Number(m[2]) + Number(m[3]) * apl)) / Number(m[4] ?? 1));
        expect(value(f.expr, apl), f.raw).toBe(Math.max(by, Number(m[5] ?? 0)));
      }
    }
  });
  it('has six bands, each one step above the last', () => {
    expect(tables.rewardBands.map((b) => value(b.coins.expr, 3))).toEqual([1, 2, 3, 4, 5, 6].map((k) => k * (2 + 4 * 3)));
  });
});

describe('tables of chapter 10', () => {
  it('covers one to eight Heroes in 10.6.4, and one to four in 10.6.10', () => {
    expect(tables.finalGroups.flatMap((g) => Array.from({ length: g.heroes[1] - g.heroes[0] + 1 }, () => g.groups))).toEqual([2, 3, 4, 4, 5, 5, 5, 5]);
    for (const x of tables.extraction) expect(x.min).toBe(Math.ceil(x.size / 2));
  });
  it('says what each outcome banks', () => {
    expect(tables.grades).toHaveLength(4);
    for (const g of tables.grades) expect(ctx.ms.line(g.bankingLine)).toContain(g.name);
    expect(tables.conversion).toHaveLength(6);
    expect(tables.directions).toHaveLength(8);
    expect(tables.forceSplits.map((f) => f.players)).toEqual([1, 2, 3, 4]);
    expect(tables.monsterCv.map((m) => m.times)).toEqual([1, 2, 3, 4]);
  });
  it('starts each clock in its printed round', () => {
    for (const c of clocks) expect(c.from).toBe(Number(/Round (\d+)/.exec(c.trigger)?.[1] ?? 1));
  });
});

describe('campaign', () => {
  it('agrees with the printed Journey example', () => {
    const example = ctx.ms.lines.find((x) => /^\*Example, Journey Home:\*/.test(x))!;
    const m = /After escaping \*\*The Mire\*\*.*?\*\*(\d+)\*\*.*?\*\*([^*]+)\*\*/.exec(example.replace(/\*\*1d20\*\*/, '1d20'));
    expect(m).not.toBeNull();
    expect(get(journeys, `jny.mire.${m![1]}`).name).toBe(m![2]);
  });
  it('reads the cost of every Town action that prints one', () => {
    for (const t of town) expect(t.cost !== undefined, t.id).toBe(/Cost: |\bpay \*\*/.test(t.text));
    const care = get(town, 'town.chirurgeons-care');
    expect(care).toMatchObject({ at: 'the-chapel', tap: 1, cost: { coins: 6, per: ["that Hero's Level"] } });
    expect(get(town, 'town.accept-contract').terms!.map((t) => t.roll)).toEqual([[1, 2], [3, 4], [5, 6]]);
    expect(money.locations.flatMap((l) => l.actions)).toEqual(town.map((t) => t.id));
    for (const t of town) expect(money.locations.map((l) => l.slug)).toContain(t.at);
  });
  it('costs what the text says to build the components', () => {
    const m = /Completing (\d+) different Components therefore costs \*\*(\d+)c\*\* in total\. .*each further Component costs \*\*(\d+)c\*\*/.exec(lines('11.3').join('\n'))!;
    expect(money.componentCost.slice(0, Number(m[1])).reduce((sum, r) => sum + r.cost, 0)).toBe(Number(m[2]));
    expect(money.componentCost.at(-1)).toMatchObject({ done: Number(m[1]), orMore: true, cost: Number(m[3]) });
  });
  it('links each Legendary Veteran to a component, and each Boss and Minion to the bestiary', () => {
    expect(new Set(veterans.map((v) => v.component))).toEqual(new Set(components.map((c) => c.id)));
    for (const b of bosses) expect(ctx.ms.line(b.profile)).toMatch(new RegExp(`^#{4,5} ${b.name} \\[Boss\\]$`));
    for (const m of finale.triumphMinions.flatMap((r) => r.minions)) expect(ctx.ms.line(m.profile)).toMatch(new RegExp(`^#{4,5} ${m.name} \\[Minion\\]$`));
    expect(entries.some((e) => e.id === finale.bossChoice.rule)).toBe(true);
    expect(finale.bossChoice.roll).toEqual([16, 20]);
  });
  it('parses the attacks and abilities of those for hire', () => {
    expect(get(hirelings, 'hire.crossbowman')).toMatchObject({ kind: 'specialist', attack: { range: 18, dmg: [{ dice: [[1, 10]], flat: 2, type: 'piercing' }] }, abilities: [{ name: 'Reload', ap: 1 }] });
    expect(get(hirelings, 'hire.apprentice').abilities[0]).toMatchObject({ name: 'Arcane Dart', ap: 2, nrg: 0 });
    expect(get(companions, 'pet.hawk').abilities[1]).toMatchObject({ name: 'Fly', paren: '10"' });
    expect(companions.every((p) => p.kind === 'companion' && p.attack)).toBe(true);
  });
  it('reads the counts and objects of the Triumph Objectives', () => {
    expect(get(objectives, 'tobj.the-arcane-anchors')).toMatchObject({ count: { what: 'Pillars', by: [1, 2, 3, 4] }, body: { what: 'Pillar', hp: 40, av: 2 } });
    const chest = get(objectives, 'tobj.the-artifact-extraction').blocks;
    expect(chest.map((b) => b.label)).toEqual(['Objective Scaling', 'Level Scaling', 'Reinforcement Limit', 'Setup', 'Interact', 'Success', 'Failure', '', 'Victory', 'Failure']);
  });
});

describe('errors', () => {
  it('names the line of what it cannot read', () => {
    const journey = get(journeys, 'jny.mire.12').lines[0];
    expect(running(campaign, journey, '| 12 |', '| 13 |')).toThrow(/^RC line \d+: /);
    expect(running(campaign, journey, ':**', '**')).toThrow(`RC line ${journey}: `);
    const care = get(town, 'town.chirurgeons-care').lines[0];
    expect(running(campaign, care, 'Cost: **6c', 'Cost: **six')).toThrow(`RC line ${care}: `);
    const vet = veterans[0].lines[0];
    expect(running(campaign, vet, '**The ', '**A ')).toThrow(`RC line ${vet}: `);
    expect(running(triumph, bosses[2].lines[0], bosses[2].name, 'Nobody')).toThrow(`RC line ${bosses[2].lines[0]}: `);
    expect(running(tablesModule, clocks[0].lines[0], 'At the end', 'At the start')).toThrow(`RC line ${clocks[0].lines[0]}: `);
    const rounds = scenarios[0].blocks.find((b) => b.label === 'Pressure Clock')!.line;
    expect(running(scenariosModule, rounds, 'Pressure Clock', 'Clock')).toThrow(/^RC line \d+: /);
    const reward = secondary[0].blocks.find((b) => b.label === 'Setup')!.line;
    expect(running(secondaryModule, reward, 'Setup', 'Set-up')).toThrow(`RC line ${reward}: `);
  });
  it('throws ExtractError for a label or a formula of another shape', () => {
    expect(readLabel('**Interact [2 AP]:** Pull.', 1)).toMatchObject({ label: 'Interact', ap: 2, text: 'Pull.' });
    expect(readLabel('No label here.', 1)).toBeNull();
    const at = tables.rewardBands[0].coins.line;
    expect(() => coinsIn(changed(at, '4 × APL)) Coins', '4 × APL)) Gold'), at, at)).toThrow(ExtractError);
    expect(() => labelledLines(ctx, ctx.sec('11').n + 2, ctx.sec('11').n + 2)).toThrow(ExtractError);
  });
});

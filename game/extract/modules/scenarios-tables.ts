// The Pressure Clocks (10.5.7), and the tables and lists of chapter 10 that hold numbers: 10.1, 10.2, 10.5, and 10.6.
import { checkRolls, entry, expectCount, fail, IdSet, labelled, ledger, must, num, onlyTable, plain, records, rollRange, slug, tables } from '../lib/index.ts';
import type { Ctx, ExtractModule, ListItem, Section } from '../lib/index.ts';
import type { AdventureTables, ClockEntry } from '../../src/data/gen.ts';
import { climates, coinsIn } from '../parse/scenarios.ts';

const COUNTED = /^(\d+)(?:–(\d+))? Hero(?:es)?$/;

/** The rows of a table that is alone in its section, or the one with this header. */
function rows(s: Section, head: string[]): ReturnType<typeof records> {
  const t = tables(s).filter((x) => x.head.map(plain).join('|') === head.join('|'));
  if (t.length !== 1) fail(s.n, `${s.title} has ${t.length} tables with the columns ${head.join(', ')}`);
  return records(t[0]);
}
/** Items of the bullet lists in a section's own body that match a shape. */
function bullets(s: Section, re: RegExp): { item: ListItem; m: RegExpExecArray }[] {
  return s.body.flatMap((b) => (b.t === 'ul' ? b.items : [])).flatMap((item) => { const m = re.exec(item.x); return m ? [{ item, m }] : []; });
}

function clocks(ctx: Ctx, ids: IdSet): ClockEntry[] {
  const t = onlyTable(ctx.sec('10.5.7'));
  const all = records(t, ['d4', 'Pressure Clock', 'Trigger', 'Escalation', 'Fail Threshold', 'Mitigation']).map(({ n, cell }) => {
    const name = plain(cell['Pressure Clock']);
    const when = /^At the end of each round(?:, beginning with \*\*Round (\d+)\*\*)?$/.exec(cell.Trigger) ?? fail(n, `cannot read the trigger: ${cell.Trigger}`);
    return entry(ctx, ids.claim(`clock.${slug(name)}`, n), name, { n }, {
      roll: rollRange(cell.d4, n)[0], trigger: cell.Trigger, from: Number(when[1] ?? 1), escalation: cell.Escalation, threshold: cell['Fail Threshold'], mitigation: cell.Mitigation,
    });
  });
  checkRolls(all.map((c) => [c.roll, c.roll]), 4, t.n);
  return all;
}

function reference(ctx: Ctx): AdventureTables {
  const names = climates(ctx);
  const chapter = ctx.sec('10');
  const named = (parent: Section, name: string): Section => must(parent.children.find((s) => s.name === name), parent.n, `${parent.title} has no ${name}`);
  const int = (cell: string, n: number): number => num(cell, n) ?? fail(n, 'an empty number');

  const directions = rows(named(ctx.sec('10.1'), 'Random Direction'), ['1d8', 'Direction']).map(({ n, cell }) => ({ roll: int(cell['1d8'], n), name: cell.Direction, line: n }));
  checkRolls(directions.map((d) => [d.roll, d.roll]), 8, directions[0].line);

  const scenarios = rows(ctx.sec('10.1.1'), ['Climate Roll', 'Climate', 'Scenario Roll', 'Core Scenario', 'Objective at a Glance']).map(({ n, cell }, i) => {
    const climate = must(names.get(cell.Climate), n, `unknown Climate ${cell.Climate}`);
    const [climateRoll, roll] = [int(cell['Climate Roll'], n), int(cell['Scenario Roll'], n)];
    if (climateRoll !== Math.floor(i / 6) + 1 || roll !== (i % 6) + 1) fail(n, `rolls ${climateRoll} and ${roll} are out of order`);
    const m = /^(.+?)( \[Intro\])?$/.exec(cell['Core Scenario'])!;
    return { climateRoll, climate, climateName: cell.Climate, roll, scenario: `scn.${climate}-${roll}`, name: m[1], intro: m[2] !== undefined, glance: cell['Objective at a Glance'], line: n };
  });
  expectCount('rows in 10.1.1', scenarios.length, 36, ctx.sec('10.1.1').n);

  const bands = ctx.sec('10.2').body.find((b) => b.t === 'p' && /^\*\*Secondary Objective Reward Bands\.\*\*/.test(b.x));
  if (bands?.t !== 'p') fail(ctx.sec('10.2').n, 'no Reward Bands');
  const bandNames = [...bands.x.matchAll(/\bAn? (\w+) Secondary Objective is worth/g)].map((m) => m[1]);
  const bandCoins = coinsIn(ctx, bands.n, bands.end);
  expectCount('Reward Bands', bandNames.length, bandCoins.length, bands.n);

  const forceSplits = bullets(ctx.sec('10.5.1'), /^\*\*(\d+) players?:\*\* (.+)$/).map(({ item, m }) => {
    const heroes = /^\*\*([^*]+)\*\*/.exec(m[2]) ?? fail(item.n, 'a force split without Heroes');
    return { players: Number(m[1]), heroes: heroes[1], text: m[2], line: item.n };
  });
  expectCount('default force splits', forceSplits.length, 4, ctx.sec('10.5.1').n);

  const conversion = rows(ctx.sec('10.5.5'), ['Competitive Scenario Type', 'Solo/Co-op Objective', 'Extraction Requirement']).map(({ n, cell }) => (
    { type: cell['Competitive Scenario Type'], objective: cell['Solo/Co-op Objective'], extraction: cell['Extraction Requirement'], line: n }));

  const bank = bullets(ctx.sec('10.5.11'), /^On a \*\*([^*]+)\*\*, (.+)$/);
  const grades = bullets(ctx.sec('10.5.10'), /^\*\*[^*]+:\*\* /).map(({ item }) => {
    const { name, text } = labelled(item.x)!;
    const b = must(bank.find((x) => x.m[1] === name), item.n, `10.5.11 does not say what a ${name} banks`);
    return { name, text, banking: b.m[2], bankingLine: b.item.n, line: item.n };
  });
  expectCount('outcome grades', grades.length, bank.length, ctx.sec('10.5.10').n);

  const finalGroups = rows(ctx.sec('10.6.4'), ['Total Heroes in Play', 'Final Random Monster Groups']).map(({ n, cell }) => {
    const m = COUNTED.exec(plain(cell['Total Heroes in Play'])) ?? fail(n, `not a number of Heroes: ${cell['Total Heroes in Play']}`);
    return { heroes: [Number(m[1]), Number(m[2] ?? m[1])] as [number, number], groups: int(cell['Final Random Monster Groups'], n), line: n };
  });
  checkRolls(finalGroups.map((g) => g.heroes), 8, finalGroups[0].line);

  const monsterCv = rows(named(ctx.sec('10.6.4'), 'Scenario-Specific Monster Coin Value'), ['LVL', 'CV multiplier']).map(({ n, cell }, i) => {
    const m = /^\*\*APL(?: \+ (\d+))?\*\*( or higher)?$/.exec(cell.LVL) ?? fail(n, `cannot read ${cell.LVL}`);
    const times = /^(\d+) ×$/.exec(cell['CV multiplier']) ?? fail(n, `cannot read ${cell['CV multiplier']}`);
    if (Number(m[1] ?? 0) !== i) fail(n, 'the multipliers are out of order');
    return { above: i, orMore: m[2] !== undefined, times: Number(times[1]), line: n };
  });

  const extraction = rows(ctx.sec('10.6.10'), ['Starting Party Size', 'Minimum Extracted Heroes']).map(({ n, cell }) => {
    const m = COUNTED.exec(plain(cell['Starting Party Size'])) ?? fail(n, `not a number of Heroes: ${cell['Starting Party Size']}`);
    return { size: Number(m[1]), min: int(cell['Minimum Extracted Heroes'], n), line: n };
  });
  checkRolls(extraction.map((x) => [x.size, x.size]), 4, extraction[0].line);

  const fields = rows(named(chapter, 'Scenario Scaling Field Reference'), ['Field', 'Use']).map(({ n, cell }) => ({ name: plain(cell.Field), use: cell.Use, line: n }));
  return { fields, directions, scenarios, rewardBands: bandNames.map((name, i) => ({ name, coins: bandCoins[i] })), forceSplits, conversion, grades, finalGroups, monsterCv, extraction };
}

const scenariosTables: ExtractModule = {
  name: 'scenarios-tables',
  run(ctx) {
    const clock = clocks(ctx, new IdSet());
    const t = reference(ctx);
    return {
      files: { 'clocks.json': clock, 'adventure-tables.json': t },
      ledger: ledger('clock', clock), data: { clocks: clock, tables: t },
      counts: { 'Pressure Clocks': expectCount('Pressure Clocks', clock.length, 4, ctx.sec('10.5.7').n), tables: Object.keys(t).length },
    };
  },
};
export default scenariosTables;

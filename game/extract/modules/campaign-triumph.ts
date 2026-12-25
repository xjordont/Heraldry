// The Triumph Finale (11.5.4): its Bosses, Objectives, and Minions.
import { checkRolls, child, entry, expectCount, fail, IdSet, ledger, must, onlyTable, parseSize, records, rollRange, ruleId, slug, subtree } from '../lib/index.ts';
import type { Ctx, ExtractModule, Section } from '../lib/index.ts';
import type { ObjectiveBlock, Oddity, RuleGen, TriumphBoss, TriumphObjective, TriumphTables } from '../../src/data/gen.ts';
import { climates, labelledLines, NUMBERED } from '../parse/scenarios.ts';

/** Heading of a Monster or Boss in the bestiary. */
function profileOf(ctx: Ctx, name: string, line: number): Section {
  const all = subtree(ctx.sec('9.7')).filter((s) => s.name === name);
  if (all.length !== 1) fail(line, `9.7 has ${all.length} entries named ${name}`);
  return all[0];
}

function objectives(ctx: Ctx, ids: IdSet): TriumphObjective[] {
  const finale = child(ctx.sec('11.5.4'), /^Triumph Objective Table$/);
  const titles = finale.body.flatMap((b) => { const m = b.t === 'p' ? NUMBERED.exec(b.x) : null; return m ? [{ line: b.n, n: Number(m[1]), name: m[2] }] : []; });
  checkRolls(titles.map((t) => [t.n, t.n]), 10, finale.n);
  return titles.map((t, i): TriumphObjective => {
    let end = i + 1 < titles.length ? titles[i + 1].line - 1 : finale.bodyEnd;
    while (!ctx.ms.line(end).trim()) end--;
    const blocks = labelledLines(ctx, t.line + 1 + (ctx.ms.line(t.line + 1).trim() ? 0 : 1), end).map((b): ObjectiveBlock => (
      { label: b.label, ...(b.paren ? { paren: b.paren } : {}), ...(b.ap !== undefined ? { ap: b.ap } : {}), text: b.text, line: b.line, end: b.end }));
    if (!blocks.some((b) => b.label === 'Setup') || !blocks.some((b) => b.label === 'Victory')) fail(t.line, `${t.name} has no Setup or no Victory`);

    // '- **2 Heroes:** 3 Chests'
    const rows = Array.from({ length: end - t.line }, (_, k) => t.line + 1 + k).flatMap((line) => {
      const m = /^- \*\*(\d+) Hero(?:es)?:\*\* (\d+) (.+)$/.exec(ctx.ms.line(line));
      return m ? [{ line, heroes: Number(m[1]), count: Number(m[2]), what: m[3] }] : [];
    });
    if (rows.length) checkRolls(rows.map((r) => [r.heroes, r.heroes]), 4, rows[0].line);
    const what = rows[rows.length - 1]?.what;
    if (rows.some((r) => r.what !== what && `${r.what}s` !== what)) fail(rows[0].line, 'the counts are of different things');
    // 'Each Pillar has **40 HP** and **AV 2**.' and 'Each Civilian is an ... with **5 HP**, **AV 0**, **Speed 4"**, and **Sz M**.'
    const bodies = Array.from({ length: end - t.line }, (_, k) => t.line + 1 + k).flatMap((line) => {
      const m = /^Each (\w+) (?:has|is an? [\w ]+ with) \*\*(\d+) HP\*\*,? (?:and )?\*\*AV (\d+)\*\*(?:, \*\*Speed (\d+)"\*\*, and \*\*Sz ([SMLH])\*\*)?\./.exec(ctx.ms.line(line));
      return m ? [{ what: m[1], hp: Number(m[2]), av: Number(m[3]), ...(m[4] ? { spd: Number(m[4]), sz: parseSize(m[5], line) } : {}), line }] : [];
    });
    const printed = Array.from({ length: end - t.line }, (_, k) => ctx.ms.line(t.line + 1 + k)).filter((x) => /^Each .*\*\*\d+ HP\*\*/.test(x)).length;
    expectCount(`objects with HP in ${t.name}`, bodies.length, printed, t.line);
    return entry(ctx, ids.claim(`tobj.${slug(t.name)}`, t.line), t.name, [t.line, end], {
      n: t.n, blocks,
      ...(rows.length ? { count: { what, by: rows.map((r) => r.count) as [number, number, number, number], line: rows[0].line } } : {}),
      ...(bodies.length ? { body: bodies[0] } : {}),
    });
  });
}

const triumph: ExtractModule = {
  name: 'campaign-triumph',
  run(ctx) {
    const ids = new IdSet();
    const finale = ctx.sec('11.5.4');
    const objective = objectives(ctx, ids);

    const bossSection = child(finale, /Boss Table$/);
    const bossTable = onlyTable(bossSection);
    const bossRows = records(bossTable, ['d20', 'Triumph Boss']).map(({ n, cell }) => ({ n, roll: rollRange(cell.d20, n), name: cell['Triumph Boss'] }));
    checkRolls(bossRows.map((r) => r.roll), 20, bossTable.n);
    // The last row is a range, and names no Boss.
    const choice = bossRows.filter((r) => r.roll[0] !== r.roll[1]);
    expectCount('rows without a Boss', choice.length, 1, bossTable.n);
    const boss = bossRows.filter((r) => r !== choice[0]).map(({ n, roll, name }): TriumphBoss => {
      const s = profileOf(ctx, name, n);
      return entry(ctx, ids.claim(`tboss.${slug(name)}`, n), name, { n }, { roll: roll[0], profile: s.n, anchor: s.anchor });
    });
    const rule: RuleGen = entry(ctx, ruleId(bossSection, choice[0].name), choice[0].name, { n: choice[0].n }, { kind: 'rule' as const, sec: '11.5.4', anchor: bossSection.anchor });

    const places = climates(ctx);
    const minionTable = onlyTable(child(finale, 'Triumph Minions'));
    const triumphMinions = records(minionTable, ['Finale Climate', 'Roll', 'Triumph Minion']).map(({ n, cell }): TriumphTables['triumphMinions'][number] => {
      const sides = Number(/^1d(\d+)$/.exec(cell.Roll)?.[1] ?? fail(n, `not a die: ${cell.Roll}`));
      const minions = cell['Triumph Minion'].split('; ').map((x) => {
        const m = /^(\d+) = (.+)$/.exec(x) ?? fail(n, `cannot read ${x}`);
        const s = profileOf(ctx, m[2], n);
        if (s.tag !== '[Minion]') fail(n, `${m[2]} is a ${s.tag ?? 'Monster without a Role'}`);
        return { roll: Number(m[1]), name: m[2], profile: s.n };
      });
      checkRolls(minions.map((m) => [m.roll, m.roll]), sides, n);
      return { climate: must(places.get(cell['Finale Climate']), n, `unknown Climate ${cell['Finale Climate']}`), sides, minions, line: n };
    });
    expectCount('Climates with Triumph Minions', new Set(triumphMinions.map((t) => t.climate)).size, places.size, minionTable.n);

    const oddities: Oddity[] = objective.flatMap((o) => o.blocks.filter((b, i) => o.blocks.findIndex((x) => x.label === b.label) !== i).map((b) => ({
      line: b.line, what: `${o.name} prints two blocks labelled ${b.label}.`, reading: 'The first is the result of the Interact above it, and the second ends the adventure.',
    })));
    const tables: TriumphTables = { triumphMinions, bossChoice: { roll: choice[0].roll, rule: rule.id, line: choice[0].n } };
    return {
      files: { 'triumph-bosses.json': boss, 'triumph-objectives.json': objective, 'triumph-tables.json': tables },
      ledger: [...ledger('triumph-boss', boss), ...ledger('triumph-objective', objective)],
      rules: [rule], oddities,
      counts: {
        'Triumph Bosses': expectCount('Triumph Bosses', boss.length, 15, bossTable.n),
        'Triumph Objectives': expectCount('Triumph Objectives', objective.length, 10, finale.n),
      },
    };
  },
};
export default triumph;

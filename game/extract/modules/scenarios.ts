// The 36 Core Scenarios (10.4): every labelled block with its lines, and one ledger entry for each titled rule.
import type { Oddity, ScenarioBlock, ScenarioGen, ScenarioGroup, ScenarioMonster, ScenarioRule, ScenarioStat } from '../../src/data/gen.ts';
import type { Climate } from '../../src/engine/types.ts';
import { entry, expectCount, fail, IdSet, isFlavour, ledger, must, onlyTable, plain, records, titleSlug } from '../lib/index.ts';
import type { Block, Ctx, ExtractModule, ListItem, Section, TableBlock } from '../lib/index.ts';
import { climates, climateSections, coinsIn, interactCosts, readLabel } from '../parse/scenarios.ts';

/** Names of the fields, from the table at the head of the chapter: 'Role Assignment' first, then those that every scenario has. */
export function fieldNames(ctx: Ctx): string[] {
  const s = ctx.sections.find((x) => x.parent?.num === '10' && x.name === 'Scenario Scaling Field Reference') ?? fail(ctx.sec('10').n, 'no field table in chapter 10');
  return records(onlyTable(s), ['Field', 'Use']).map((r) => plain(r.cell.Field));
}

/** '**Attacks**' fills its line and has no colon: a part of a stat block, or the heading of one. */
const open = (b: Block | undefined): string | null => (b?.t === 'p' ? (/^\*\*([^*]+[^*:.])\*\*$/.exec(b.x)?.[1] ?? null) : null);
const isStat = (b: Block | undefined): b is TableBlock => b?.t === 'table' && b.head[0] === 'HP';

interface Raw { kind: ScenarioBlock['kind']; label: string; paren?: string; line: number; end: number; text: string; blocks: Block[]; under: ScenarioRule['under'] }

/** Cuts a scenario's body into its labelled blocks. An unlabelled paragraph, list, or table belongs to the block above it. */
function cut(ctx: Ctx, s: Section, fields: string[]): Raw[] {
  const out: Raw[] = [];
  const body = s.body.filter((b) => b.t !== 'hr');
  let special = false, stat = false;
  body.slice(1).forEach((b, i) => {
    const last = out[out.length - 1];
    const heading = open(b);
    const l = b.t === 'p' ? readLabel(b.x.split('\n')[0], b.n) : null;
    let kind: Raw['kind'] | null = null;
    if (heading) {
      // A stat block starts with its name and holds a stat row before its first part.
      const next = body.slice(i + 2).find((x) => x.t !== 'p' || open(x));
      if (isStat(next) || /^Scenario-Specific /.test(heading)) kind = 'monster';
      else if (!stat) fail(b.n, `${heading} is not inside a stat block`);
    } else if (l && fields.includes(l.label)) kind = 'field';
    // 'Target Priority:' under 'AI Steps' is a part of the stat block.
    else if (l && !(stat && open(body[i]))) kind = /^Scenario-Specific /.test(l.label) ? 'monster' : 'rule';
    if (!kind) {
      if (!last) fail(b.n, 'text before the first field');
      last.end = b.end;
      last.blocks.push(b);
      return;
    }
    stat = kind === 'monster';
    if (kind === 'field') special = l!.label === 'Special Rules';
    const paren = l?.paren;
    out.push({ kind, label: heading ?? l!.label, ...(paren ? { paren } : {}), line: b.n, end: b.end, text: '', blocks: [b], under: special ? 'special' : 'block' });
  });
  for (const o of out) {
    const all = ctx.ms.slice(o.line, o.end);
    const first = readLabel(all.split('\n')[0], o.line);
    o.text = first ? (first.text + all.slice(all.split('\n')[0].length)).trim() : all.slice(all.split('\n')[0].length).trim();
  }
  return out;
}

const stats = (raw: Raw[]): ScenarioStat[] => raw.flatMap((r) => {
  const t = r.blocks.find(isStat);
  if (!t) return [];
  expectCount(`stat rows of ${r.label}`, t.rows.length, 1, t.n);
  const m = /^(?:Scenario-Specific Monsters?: )?(.+?)(?: \((\d+)\))?$/.exec(r.label)!;
  return [{ name: m[1], count: Number(m[2] ?? 1), line: r.line, end: r.end, row: t.rows[0].n }];
});

/** Reads one bullet under Random Monster Setup. */
function group(item: ListItem, climate: Climate, names: Map<string, Climate>): ScenarioGroup {
  const l = readLabel(item.x, item.n);
  const n = l ? Number(/^Group (\d+)$/.exec(l.label)?.[1] ?? fail(item.n, `expected 'Group n', found ${l.label}`)) : null;
  const text = l ? l.text : item.x;
  const out: ScenarioGroup = { n, line: item.n, text, state: 'resting', enters: 'setup' };
  const roll = /^(?:For each Final Random Monster Group, r|R)oll once on (?:the )?((?:The )?[\w -]+?) Random Monster Table\. /.exec(text);
  const fixed = /^(\w[\w ]*) \(×(APL)\/(\d+), rounded up\)\. /.exec(text);
  if (roll) {
    if (names.get(roll[1]) !== climate) fail(item.n, `the Group rolls on the ${roll[1]} table`);
    out.roll = climate;
  } else if (fixed) out.fixed = { name: fixed[1], raw: fixed[0].replace(/\. $/, ''), expr: `(apl + ${Number(fixed[3]) - 1}) / ${fixed[3]}` };
  else fail(item.n, `cannot read how the Group is made: ${text.slice(0, 80)}`);
  const sentences = text.split(/(?<=\.\**) (?=[A-Z*])/);
  const round = /at the start of Round (\d+)/.exec(text);
  const when = sentences.find((x) => /becomes? \*\*Awake\*\*/i.test(x));
  if (when) out.when = when;
  if (/begins off-battlefield/i.test(text)) {
    out.enters = 'round';
    out.round = Number(must(round, item.n, 'the Group has no arrival round')[1]);
    out.when = must(sentences.find((x) => /off-battlefield/.test(x)), item.n, 'no arrival sentence');
    if (!/\*\*Awake\*\* when it arrives\./.test(text)) fail(item.n, 'the state of the arriving Group is not printed');
    out.state = 'awake';
  } else if (/not on the battlefield until/.test(text)) {
    out.enters = 'marker';
    out.when = sentences.slice(sentences.findIndex((x) => /not on the battlefield until/.test(x))).join(' ');
  } else {
    const state = /(?:^|\s)(?:All Groups begin )?\*\*(Resting|Awake)\*\*\./.exec(text) ?? fail(item.n, 'the Group has no printed state');
    out.state = state[1] === 'Awake' ? 'awake' : 'resting';
  }
  return out;
}

function roles(b: Raw): ScenarioGen['roles'] {
  const random = /^Randomly determine which party is \*\*([^*]+)\*\* \(Party A\); the other party is \*\*([^*]+)\*\* \(Party B\)\. Roll \*\*1d2\*\*/.exec(b.text);
  const secret = /^Before deployment, both parties (?:simultaneously and )?secretly (?:write down|choose) \*\*([^*]+)\*\*(?: \([^()]*\))? or \*\*([^*]+)\*\*/.exec(b.text);
  const m = random ?? secret ?? fail(b.line, `cannot read the roles: ${b.text.slice(0, 80)}`);
  return { how: random ? 'random' : 'secret', names: [m[1], m[2]], line: b.line };
}

/** 'after Round 8', 'at the end of Round 7', or 'by the end of Round 8': the last round of the adventure. */
function lastRound(b: Raw): number {
  const all = [...b.text.matchAll(/(?<!Beginning )(?:after|at the end of|by the end of) Round (\d+)/g)].map((m) => Number(m[1]));
  if (new Set(all).size !== 1) fail(b.line, `expected one round limit, found ${all.join(', ') || 'none'}`);
  return all[0];
}

function ruleOf(ctx: Ctx, scenario: string, r: Raw, ids: IdSet): ScenarioRule {
  const party = /^Party ([AB])$/.exec(r.paren ?? '')?.[1] as 'A' | 'B' | undefined;
  const interact = interactCosts(r.text, r.line);
  const coins = coinsIn(ctx, r.line, r.end);
  return entry(ctx, ids.claim(`${scenario}.${titleSlug(r.label)}`, r.line), r.label, [r.line, r.end], {
    scenario, effect: r.text, under: r.under,
    ...(party ? { party } : r.paren ? { role: r.paren } : {}),
    ...(interact.length ? { interact } : {}), ...(coins.length ? { coins } : {}),
  });
}

const scenarios: ExtractModule = {
  name: 'scenarios',
  needs: ['monsters.scenario'],
  run(ctx) {
    const profiles = ctx.use<ScenarioMonster[]>('monsters.scenario');
    const fields = fieldNames(ctx);
    const names = climates(ctx);
    const table = records(onlyTable(ctx.sec('10.1.1')), ['Climate Roll', 'Climate', 'Scenario Roll', 'Core Scenario', 'Objective at a Glance']);
    const ids = new IdSet();
    const all: ScenarioGen[] = [];
    const rules: ScenarioRule[] = [];
    const oddities: Oddity[] = [];
    for (const { s: c, climate, name } of climateSections(ctx, ctx.sec('10.4'), / Scenarios$/)) {
      expectCount(`${name} scenarios`, c.children.length, 6, c.n);
      c.children.forEach((s, i) => {
        const m = /^Scenario (\d+): (.+)$/.exec(s.name) ?? fail(s.n, `not a scenario heading: ${s.title}`);
        const n = Number(m[1]);
        if (n !== i + 1) fail(s.n, `expected Scenario ${i + 1}`);
        if (s.tag && s.tag !== '[Intro]') fail(s.n, `unknown tag ${s.tag}`);
        const id = ids.claim(`scn.${climate}-${n}`, s.n);
        const row = must(table.find((r) => names.get(r.cell.Climate) === climate && Number(r.cell['Scenario Roll']) === n), s.n, `10.1.1 has no row for ${id}`);
        if (row.cell['Core Scenario'] !== m[2] + (s.tag ? ` ${s.tag}` : '')) fail(row.n, `10.1.1 prints ${row.cell['Core Scenario']}, and line ${s.n} prints ${s.title}`);

        const [first] = s.body;
        if (first?.t !== 'p' || !isFlavour(first.x)) fail(s.n, 'a scenario opens with flavour');
        const raw = cut(ctx, s, fields);
        const printed = raw.filter((r) => r.kind === 'field').map((r) => r.label);
        const want = printed[0] === fields[0] ? fields : fields.slice(1);
        if (printed.join() !== want.join()) fail(s.n, `fields are missing, repeated, or out of order: ${printed.join(', ')}`);
        const get = (label: string): Raw => must(raw.find((r) => r.label === label), s.n, `no ${label}`);

        const mine: ScenarioRule[] = [];
        const blocks = raw.map((r): ScenarioBlock => {
          const base = { kind: r.kind, label: r.label, ...(r.paren ? { paren: r.paren } : {}), text: r.text, line: r.line, end: r.end };
          if (r.kind !== 'rule') return base;
          const e = ruleOf(ctx, id, r, ids);
          mine.push(e);
          return { ...base, rule: e.id };
        });
        rules.push(...mine);

        const size = /^(\d+)"×(\d+)"$/.exec(get('Battlefield and Terrain').paren ?? '') ?? fail(s.n, 'no battlefield size');
        const final = get('Final Random Monster Groups').text;
        const count = /^(?:Determine using \*\*10\.6\.4\*\*\.$|(\d+)\. )/.exec(final) ?? fail(get('Final Random Monster Groups').line, `cannot read ${final}`);
        const setup = get('Random Monster Setup');
        const groups = setup.blocks.flatMap((b) => (b.t === 'ul' ? b.items : [])).map((x) => group(x, climate, names));
        const numbers = groups.map((g) => g.n);
        if (!(numbers.length === 1 && numbers[0] === null) && numbers.some((x, k) => x !== k + 1)) fail(setup.line, 'Groups are not numbered in order');
        if (!groups.length !== /^None\./.test(setup.text)) fail(setup.line, 'no Groups and no reason');
        if (groups.length && numbers[0] === null) oddities.push({ line: groups[0].line, what: 'Random Monster Setup prints one instruction without a Group number, where every other scenario numbers its Groups.', reading: 'It holds for every Final Random Monster Group, as its own words say.' });
        const swarm = /^(Yes|No)\.$/.exec(get('Minion Swarm').text) ?? fail(get('Minion Swarm').line, 'Minion Swarm is neither Yes nor No');
        const scaling = get('Objective Scaling');
        const scales = /^Apply \*\*10\.6\.9\*\* to the ([^.]+)\./.exec(scaling.text);
        if (!scales && !/^None\./.test(scaling.text)) fail(scaling.line, `cannot read ${scaling.text}`);
        // One sentence may say what the clock counts there: 'Until ..., every Tablet Cache marker ... counts as a Primary Objective marker for **Collapse**.'
        const clock = /^Use \*\*([^*]+)\*\* from \*\*10\.5\.7\*\*\.(?: [^.]+ for \*\*\1\*\*\.)?$/.exec(get('Pressure Clock').text) ?? fail(get('Pressure Clock').line, 'cannot read the Pressure Clock');
        const special = get('Special Rules');
        if (special.text) fail(special.line, 'text under Special Rules without a title');

        const secret = raw[0].label === fields[0] && roles(raw[0])!.how === 'secret';
        if (secret && !/\bsame\b/.test(raw[0].text)) oddities.push({ line: raw[0].line, what: 'The roles are a secret choice, and nothing says what happens if both parties choose the same one, as the other scenarios with a secret choice do.', reading: 'Both parties pursue it, as those scenarios say.' });
        const placed = stats(raw);
        const monsters = profiles.filter((x) => x.in === id);
        for (const x of monsters) if (x.lines[0] < s.n || x.lines[1] > s.end) fail(x.lines[0], `${x.id} is not printed in ${id}`);
        for (const x of placed) if (monsters.filter((y) => y.lines[0] <= x.row && y.lines[1] >= x.row && (y.count ?? 1) === x.count).length !== 1) fail(x.line, `no Monster for the stat row of ${x.name}`);

        all.push(entry(ctx, id, m[2], s, {
          climate, n, intro: s.tag !== undefined, blocks, monsters: monsters.map((x) => x.id), glance: row.cell['Objective at a Glance'],
          ...(raw[0].label === fields[0] ? { roles: roles(raw[0]) } : {}),
          size: [Number(size[1]), Number(size[2])], finalGroups: count[1] === undefined ? null : Number(count[1]), groups,
          minionSwarm: swarm[1] === 'Yes', scales: scales ? scales[1] : null, clock: `clock.${titleSlug(clock[1])}`, rounds: lastRound(get('Victory Conditions')),
          stats: placed, rules: mine.map((r) => r.id), coins: coinsIn(ctx, s.n, s.end),
        } satisfies Partial<ScenarioGen>));
      });
    }
    const sec = ctx.sec('10.4');
    const n = {
      scenarios: expectCount('Core Scenarios', all.length, 36, sec.n),
      'stat rows': expectCount('scenario stat rows', all.reduce((k, s) => k + s.stats.length, 0), 37, sec.n),
      'with roles': expectCount('scenarios that assign roles', all.filter((s) => s.roles).length, 11, sec.n),
      'scenario rules': rules.length,
    };
    return { files: { 'scenarios.json': all, 'scenario-rules.json': rules }, ledger: [...ledger('scenario', all), ...ledger('scenario-rule', rules)], oddities, data: { scenarios: all, rules }, counts: n };
  },
};
export default scenarios;

// Chapter 11 apart from the Triumph Finale: Expedition Events, Journeys, Town actions, Hirelings, Animal Companions, the
// Stronghold, Legendary Veterans, and the tables with prices, payouts, and limits.
import type {
  CampaignTables, ComponentEntry, HiredAbility, HiredEntry, JourneyEntry, Oddity, TableRow, TownAction, TownCost, VeteranEntry,
} from '../../src/data/gen.ts';
import { checkRolls, child, entry, expectCount, fail, IdSet, isCost, isFlavour, labelled, ledger, must, num, onlyTable, parseCost, parseDmg, parseSize, plain, records, rollRange, slug, tables } from '../lib/index.ts';
import type { Ctx, ExtractModule, ListItem, Section } from '../lib/index.ts';
import { climateSections, readLabel } from '../parse/scenarios.ts';

const int = (cell: string, n: number): number => num(cell, n) ?? fail(n, 'an empty number');
/** '**Name:** text' that fills a cell. */
function named(cell: string, n: number): { name: string; text: string } {
  const l = labelled(cell);
  if (!l || !l.closed || !l.text || l.tag || l.paren !== undefined) return fail(n, `expected '**Name:** text', found: ${cell.slice(0, 60)}`);
  return { name: l.name, text: l.text };
}

function expedition(ctx: Ctx, ids: IdSet): TableRow[] {
  const t = onlyTable(ctx.sec('11.2.1'));
  const all = records(t, ['d10', 'Expedition Event']).map(({ n, cell }) => {
    const { name, text } = named(cell['Expedition Event'], n);
    const roll = rollRange(cell.d10, n);
    return entry(ctx, ids.claim(`exp.${roll[0]}`, n), name, { n }, { roll, effect: text });
  });
  checkRolls(all.map((e) => e.roll), 10, t.n);
  return all;
}

function journeys(ctx: Ctx, ids: IdSet): JourneyEntry[] {
  return climateSections(ctx, ctx.sec('11.2.3'), / Journey Table \(1d20\)$/).flatMap(({ s, climate, name: place }) => {
    const t = onlyTable(s);
    const all = records(t, ['d20', 'Journey Result']).map(({ n, cell }) => {
      const { name, text } = named(cell['Journey Result'], n);
      const roll = rollRange(cell.d20, n);
      return entry(ctx, ids.claim(`jny.${climate}.${roll[0]}`, n), name, { n }, { climate, n: roll[0], roll, effect: text });
    });
    checkRolls(all.map((e) => e.roll), 20, t.n);
    expectCount(`${place} Journey results`, all.length, 20, t.n);
    return all;
  });
}

/** 'Cost: **6c × that Hero's Level**.', 'Cost: **60%** of ...', 'Cost: pay the difference ..., minimum **1c**, ...', or 'pay **10c** and ...'. */
function townCost(text: string, n: number): TownCost | undefined {
  const at = text.indexOf('Cost: ');
  if (at < 0) {
    const pay = /\bpay \*\*(\d+)c\*\*/.exec(text);
    return pay ? { raw: plain(pay[0]), coins: Number(pay[1]) } : undefined;
  }
  const raw = /^Cost: (.+?)\.(?= [A-Z]|$)/.exec(text.slice(at))?.[1] ?? fail(n, 'a Cost without an end');
  const coins = /^\*\*(\d+)c((?: × [^×*]+)*)\*\*$/.exec(raw);
  if (coins) {
    const per = coins[2].split(' × ').slice(1);
    return { raw: plain(raw), coins: Number(coins[1]), ...(per.length ? { per } : {}) };
  }
  const pct = /^\*\*(\d+)%\*\* of (.+)$/.exec(raw);
  if (pct) return { raw: plain(raw), pct: Number(pct[1]), of: plain(pct[2]) };
  const min = /, minimum \*\*(\d+)c\*\*/.exec(raw) ?? fail(n, `cannot read the cost: ${raw}`);
  return { raw: plain(raw), min: Number(min[1]) };
}

/** 'Accept Contract' rolls 1d6 for its term: '**1–2 Monster Writ:** Defeat ...'. */
function contractTerms(item: ListItem): TownAction['terms'] {
  const list = item.sub.find((b) => b.t === 'ul');
  if (list?.t !== 'ul') return undefined;
  const terms = list.items.map((it) => {
    const l = named(it.x, it.n);
    const m = /^(\d+(?:–\d+)?) (.+)$/.exec(l.name) ?? fail(it.n, `a contract term without its die results: ${l.name}`);
    return { roll: rollRange(m[1], it.n), name: m[2], text: l.text, line: it.n };
  });
  checkRolls(terms.map((t) => t.roll), 6, list.n);
  return terms;
}

function town(ctx: Ctx, ids: IdSet): { actions: TownAction[]; locations: CampaignTables['locations'] } {
  const actions: TownAction[] = [];
  const locations: CampaignTables['locations'] = [];
  for (const s of ctx.sec('11.2.4').children) {
    const lists = s.body.filter((b) => b.t === 'ul');
    if (lists.length !== 1) fail(s.n, `${s.title} has ${lists.length} lists`);
    const at = slug(s.name);
    const mine = (lists[0].t === 'ul' ? lists[0].items : []).map((item): TownAction => {
      const l = readLabel(item.x, item.n);
      const tap = l?.tag && isCost(l.tag) ? parseCost(l.tag, item.n).tap : undefined;
      if (!l || tap === undefined) return fail(item.n, `not a Town action: ${item.x.slice(0, 60)}`);
      const rest = item.sub.length ? `\n\n${ctx.ms.slice(item.n + 1, item.end).replace(/^ {2}/gm, '')}` : '';
      const cost = townCost(l.text, item.n);
      const terms = contractTerms(item);
      return entry(ctx, ids.claim(`town.${slug(l.label)}`, item.n), l.label, item, { at, tap, ...(cost ? { cost } : {}), effect: (l.text + rest).replace(/\n{3,}/g, '\n\n'), ...(terms ? { terms } : {}) });
    });
    actions.push(...mine);
    const [first] = s.body;
    locations.push({ slug: at, name: s.name, text: first.t === 'p' ? first.x : fail(s.n, 'a location opens with a sentence about it'), actions: mine.map((a) => a.id), line: s.n });
  }
  return { actions, locations };
}

/** Cuts an abilities cell at every bold label that closes with a colon or a full stop. Text before the first label has no name. */
function abilities(cell: string, n: number): HiredAbility[] {
  if (cell === 'None.') return [];
  const out: HiredAbility[] = [];
  const parts = cell.split(/(?=\*\*[^*]+[:.]\*\*)/);
  for (const part of parts) {
    const l = /^\*\*[^*]+[:.]\*\*/.test(part) ? labelled(part.trim()) : null;
    if (!l) { out.push({ text: part.trim() }); continue; }
    const cost = l.tag ? parseCost(l.tag, n) : {};
    out.push({ name: l.name, ...(l.paren !== undefined ? { paren: l.paren } : {}), ...(cost.ap !== undefined ? { ap: cost.ap } : {}), ...(cost.nrg !== undefined ? { nrg: cost.nrg } : {}), text: l.text.trim() });
  }
  return out;
}

function hired(ctx: Ctx, ids: IdSet, s: Section, kind: HiredEntry['kind'], prefix: string): HiredEntry[] {
  const t = onlyTable(s);
  const first = plain(t.head[0]);
  return records(t, [first, 'Min SPI', 'Cost', 'SPD', 'Sz', 'HP', 'AV', 'Attack', 'Special Abilities']).map(({ n, cell }) => {
    const name = plain(cell[first]);
    const m = /^\*\*([^*]+):\*\* \*\*([^*]+)\*\*(?:, \*\*(\d+)"\*\*)?$/.exec(cell.Attack);
    if (!m && cell.Attack !== 'None') fail(n, `cannot read the attack: ${cell.Attack}`);
    return entry(ctx, ids.claim(`${prefix}.${slug(name)}`, n), name, { n }, {
      kind, minSpi: int(cell['Min SPI'], n), cost: int(cell.Cost, n), spd: int(cell.SPD, n), sz: parseSize(cell.Sz, n), hp: int(cell.HP, n), av: int(cell.AV, n),
      attack: m ? { name: m[1], raw: m[2], dmg: parseDmg(m[2], ctx.types, n), range: m[3] ? Number(m[3]) : null } : null,
      special: cell['Special Abilities'], abilities: abilities(cell['Special Abilities'], n),
    });
  });
}

function components(ctx: Ctx, ids: IdSet): ComponentEntry[] {
  return ctx.sec('11.3').children.map((s) => {
    const paras = s.body.filter((b) => b.t !== 'hr').map((b) => (b.t === 'p' ? b : fail(b.n, 'a component holds only paragraphs')));
    const fields = paras.filter((b) => !isFlavour(b.x)).map((b) => readLabel(b.x, b.n) ?? fail(b.n, 'expected a labelled paragraph'));
    if (fields.map((f) => f.label).join() !== 'Cost,Benefit') fail(s.n, `${s.name} has the fields ${fields.map((f) => f.label).join(', ')}`);
    if (!fields[0].text.includes('**11.3**')) fail(s.n, `${s.name} does not use the table in 11.3`);
    return entry(ctx, ids.claim(`comp.${slug(s.name)}`, s.n), s.name, s, { cost: fields[0].text, benefit: fields[1].text });
  });
}

function veterans(ctx: Ctx, ids: IdSet, comps: ComponentEntry[]): VeteranEntry[] {
  const t = onlyTable(ctx.sec('11.4'));
  const all = records(t, ['Stronghold Component', 'Legendary Veteran Benefit']).map(({ n, cell }) => {
    const { name, text } = named(cell['Legendary Veteran Benefit'], n);
    const component = must(comps.find((c) => c.name === plain(cell['Stronghold Component'])), n, `unknown component ${cell['Stronghold Component']}`);
    return entry(ctx, ids.claim(`vet.${slug(name)}`, n), name, { n }, { component: component.id, benefit: text });
  });
  if (new Set(all.map((v) => v.component)).size !== comps.length) fail(t.n, 'a component has no Veteran benefit, or two');
  return all;
}

function moneyTables(ctx: Ctx, locations: CampaignTables['locations']): CampaignTables {
  const find = (num_: string, name: string): Section => {
    const all = ctx.sections.filter((s) => s.name === name && s.n > ctx.sec(num_).n && s.n <= ctx.sec(num_).end);
    if (all.length !== 1) fail(ctx.sec(num_).n, `${all.length} sections named ${name}`);
    return all[0];
  };
  const reference = records(onlyTable(find('11', 'Campaign Reference')), ['Phase or Topic', 'Reminder', 'Full Rule']).map(({ n, cell }) => (
    { topic: plain(cell['Phase or Topic']), reminder: cell.Reminder, rules: cell['Full Rule'], line: n }));

  const retirement = records(onlyTable(find('11.1.5', 'Retirement Payout')), ['Hero Level', 'Retirement Payout']).map(({ n, cell }) => (
    { level: int(cell['Hero Level'], n), coins: int(cell['Retirement Payout'], n), line: n }));
  checkRolls(retirement.map((r) => [r.level, r.level]), 10, retirement[0].line);

  const limits = child(ctx.sec('11.2.5'), /^Active Hirelings/);
  const hirelingLimits = records(onlyTable(limits), ['Heroes in the Party', 'Maximum Active Hirelings', 'Per-Hero Control Limit']).map(({ n, cell }) => {
    const per = /^(\d+) (?:per Hero|for that Hero)$/.exec(plain(cell['Per-Hero Control Limit'])) ?? fail(n, `cannot read ${cell['Per-Hero Control Limit']}`);
    return { heroes: int(cell['Heroes in the Party'], n), max: int(cell['Maximum Active Hirelings'], n), perHero: Number(per[1]), line: n };
  });
  checkRolls(hirelingLimits.map((r): [number, number] => [r.heroes, r.heroes]).reverse(), 4, hirelingLimits[0].line);

  const costs = tables(ctx.sec('11.3'));
  expectCount('tables in 11.3', costs.length, 1, ctx.sec('11.3').n);
  const componentCost = records(costs[0], ['Components already completed', 'Cost of the next Component']).map(({ n, cell }, i) => {
    const m = /^(\d+)( or more)?$/.exec(cell['Components already completed']) ?? fail(n, `cannot read ${cell['Components already completed']}`);
    if (Number(m[1]) !== i) fail(n, `expected a row for ${i} components`);
    return { done: i, orMore: m[2] !== undefined, cost: int(cell['Cost of the next Component'], n), line: n };
  });
  if (!componentCost[componentCost.length - 1].orMore) fail(costs[0].n, 'the component table has no open end');
  return { reference, retirement, locations, hirelingLimits, componentCost };
}

const campaign: ExtractModule = {
  name: 'campaign',
  run(ctx) {
    const ids = new IdSet();
    const exp = expedition(ctx, ids);
    const jny = journeys(ctx, ids);
    const { actions, locations } = town(ctx, ids);
    const roster = (num_: string): Section => child(ctx.sec(num_), / Roster$/);
    const hire = hired(ctx, ids, roster('11.2.5'), 'specialist', 'hire');
    const pet = hired(ctx, ids, roster('11.2.6'), 'companion', 'pet');
    const comp = components(ctx, ids);
    const vet = veterans(ctx, ids, comp);
    // A sentence that forbids something, after the text of a labelled ability that it has nothing to do with.
    const oddities: Oddity[] = [...hire, ...pet].flatMap((e) => e.abilities.filter((a) => a.name && /\. Cannot [^.]+\.$/.test(a.text)).map((a) => ({
      line: e.lines[0], what: `The last sentence of ${e.name}'s abilities has no label, so it reads as part of ${a.name!}.`, reading: 'It is a rule of its own and always holds.',
    })));
    return {
      files: {
        'expedition.json': exp, 'journeys.json': jny, 'town.json': actions, 'hirelings.json': hire, 'companions.json': pet, 'components.json': comp, 'veterans.json': vet,
        'campaign-tables.json': moneyTables(ctx, locations),
      },
      ledger: [
        ...ledger('expedition', exp), ...ledger('journey', jny), ...ledger('town', actions), ...ledger('hireling', hire), ...ledger('companion', pet),
        ...ledger('component', comp), ...ledger('veteran', vet),
      ],
      oddities,
      data: { components: comp },
      counts: {
        'Expedition Events': expectCount('Expedition Events', exp.length, 10, ctx.sec('11.2.1').n),
        'Journey results': expectCount('Journey results', jny.length, 120, ctx.sec('11.2.3').n),
        'Town actions': expectCount('Town actions', actions.length, 16, ctx.sec('11.2.4').n),
        'Specialist Hirelings': expectCount('Specialist Hirelings', hire.length, 15, ctx.sec('11.2.5').n),
        'Animal Companions': expectCount('Animal Companions', pet.length, 11, ctx.sec('11.2.6').n),
        'Stronghold Components': expectCount('Stronghold Components', comp.length, 10, ctx.sec('11.3').n),
        'Legendary Veterans': expectCount('Legendary Veterans', vet.length, 10, ctx.sec('11.4').n),
      },
    };
  },
};
export default campaign;

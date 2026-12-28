// Chapter 6 up to 6.11: ancestries and their traits, backgrounds, Human Trinkets, and the tables of Hero creation and
// advancement. Classes and Talents are in heroes-classes.ts.
import type { DmgType } from '../../src/engine/types.ts';
import type { Ctx, ExtractModule, ListItem, Section } from '../lib/index.ts';
import {
  checkRolls, child, entry, entryOf, expectCount, fail, fieldMap, fields, IdSet, labelled, ledger, must, num, onlyTable, parseSize, plain, records, rollRange, ruleId, slug,
} from '../lib/index.ts';
import type { AncestryGen, AncestryTrait, BackgroundGen, HeroTables, ItemRef, LevelGrant, TrinketRow } from '../../src/data/gen.ts';
import type { ClassData } from './heroes-classes.ts';
import type { Names } from './heroes-names.ts';
import { costOfTag, inches, int, onlyList, SCORES, scoreList } from './heroes-names.ts';

export interface HeroData extends ClassData { ancestries: AncestryGen[]; traits: AncestryTrait[]; backgrounds: BackgroundGen[]; trinkets: TrinketRow[]; tables: HeroTables }

/** Traits that 6.8 defines once for several ancestries. */
interface Common { name: string; rule: string; text: string; inches?: number }
function commonTraits(ctx: Ctx): Map<string, Common> {
  const s = ctx.sec('6.8');
  const out = new Map<string, Common>();
  for (const b of s.body) {
    const l = b.t === 'p' ? labelled(b.x) : null;
    if (!l?.closed) continue;
    const within = /within \*\*(\d+)"\*\* of this Hero/.exec(l.text);
    out.set(l.name, { name: l.name, rule: ruleId(s, l.name), text: l.text, ...(within ? { inches: parseInt(within[1], 10) } : {}) });
  }
  expectCount('common traits', out.size, 7, s.n);
  return out;
}

function trait(ctx: Ctx, ids: IdSet, common: Map<string, Common>, anc: string, it: ListItem): AncestryTrait {
  const l = labelled(it.x);
  if (!l || l.paren !== undefined || l.closed !== (l.text !== '')) return fail(it.n, 'cannot read an ancestry trait');
  const id = ids.claim(`${anc}.${slug(l.name)}`, it.n);
  if (!l.text) {
    const c = must(common.get(l.name), it.n, `${l.name} has no text here and none in 6.8`);
    if (it.sub.length || l.tag) fail(it.n, `${l.name}: unexpected text`);
    return entry(ctx, id, l.name, it, { anc, effect: c.text, rule: c.rule });
  }
  if (common.has(l.name)) fail(it.n, `${l.name} is also a common trait`);
  const options = it.sub.flatMap((b) => (b.t === 'ul' ? b.items : fail(b.n, 'expected a list of choices'))).map((o) => {
    const ol = labelled(o.x);
    if (!ol?.closed || !ol.text || o.sub.length) return fail(o.n, 'cannot read a choice');
    return { id: ids.claim(`${id}.${slug(ol.name)}`, o.n), name: ol.name, ...costOfTag(ol.tag, o.n), effect: ol.text, line: o.n };
  });
  if (l.text.endsWith(':') !== options.length > 0) fail(it.n, 'choices without an introduction, or the reverse');
  // 'Choose acid, fire, ice, lightning, or poison.'
  const pick = /^Choose ([a-z]+(?:, (?:or )?[a-z]+)+)\./.exec(l.text);
  const types = pick?.[1].split(/, (?:or )?/).map((t) => (ctx.types.names.has(t) ? t as DmgType : fail(it.n, `unknown damage type ${t}`)));
  return entry(ctx, id, l.name, it, { anc, ...costOfTag(l.tag, it.n), effect: l.text, ...(options.length ? { options } : {}), ...(types ? { types } : {}) });
}

const ANCESTRY_FIELDS = ['Base Ability Scores', 'Base HP', 'Sz', 'Speed', 'Senses', 'Luck'];
function ancestries(ctx: Ctx, ids: IdSet): { rows: AncestryGen[]; traits: AncestryTrait[] } {
  const top = ctx.sec('6.9');
  const common = commonTraits(ctx);
  // 'Goblin, Orc, ..., and Drakeblood are rare ancestries.'
  const list = must(top.body.map((b) => (b.t === 'p' ? /^\*\*[^*]+:\*\* (.+?) are rare ancestries\./.exec(b.x) : null)).find((m) => m), top.n, 'no list of rare ancestries');
  const rare = new Set(list[1].split(/, (?:and )?/));
  const rows: AncestryGen[] = [];
  const traits: AncestryTrait[] = [];
  for (const s of top.children) {
    const [flavour, stats, title, ul, ...more] = s.body;
    if (more.length || flavour?.t !== 'p' || stats?.t !== 'p' || title?.t !== 'p' || plain(title.x) !== 'Traits' || ul?.t !== 'ul') return fail(s.n, `${s.title}: unexpected blocks`);
    const f = fieldMap(stats);
    const odd = Object.keys(f).find((k) => !ANCESTRY_FIELDS.includes(k));
    if (odd) fail(stats.n, `unknown field ${odd}`);
    const get = (k: string): string => must(f[k], stats.n, `${s.name} has no ${k}`);
    const id = ids.claim(`anc.${slug(s.name)}`, s.n);
    const own = ul.items.map((it) => trait(ctx, ids, common, id, it));
    traits.push(...own);
    const sense = f.Senses === undefined ? null : must(common.get(f.Senses), stats.n, `unknown sense ${f.Senses}`);
    if (sense && sense.inches === undefined) fail(stats.n, `${sense.name} has no range in 6.8`);
    const base = scoreList(get('Base Ability Scores'), stats.n);
    rows.push(entryOf(ctx, id, s.name, [flavour, stats, title].map((b): [number, number] => [b.n, b.end]), {
      base, hp: int(get('Base HP'), stats.n), sz: parseSize(get('Sz'), stats.n), spd: inches(get('Speed'), stats.n),
      senses: sense?.name ?? '', ...(sense ? { dark: sense.inches, senseRule: sense.rule } : {}), luck: int(get('Luck'), stats.n),
      traits: own.map((t) => t.id), ...(rare.delete(s.name) ? { rare: true } : {}),
    }));
    if ((rows[rows.length - 1].sz === 0) !== own.some((t) => t.name === 'Small')) fail(s.n, `${s.name}: Size and the trait Small do not agree`);
  }
  if (rare.size) fail(top.n, `unknown rare ancestries: ${[...rare].join(', ')}`);
  expectCount('ancestries', rows.length, 11, top.n);
  return { rows, traits };
}

function backgrounds(ctx: Ctx, names: Names, ids: IdSet): BackgroundGen[] {
  const top = ctx.sec('6.10');
  const out = top.children.filter((s) => !s.body.some((b) => b.t === 'table')).map((s): BackgroundGen => {
    const [flavour, stats, ...more] = s.body;
    if (more.length || flavour?.t !== 'p' || stats?.t !== 'p') return fail(s.n, `${s.title}: unexpected blocks`);
    const [bonus, kit, rule, ...rest] = fields(stats);
    if (rest.length || bonus?.label !== 'Bonus' || kit?.label !== 'Starting Coins and Items' || rule?.label !== 'Special Rule') return fail(stats.n, `${s.title}: unexpected fields`);
    const score = /^\*\*\+(\d+) (STR|DEX|INT|SPI)\*\*$/.exec(bonus.text);
    const luck = /^Increase maximum \*\*Luck\*\* by \*\*(\d+)\*\*\.$/.exec(bonus.text);
    if (!score && !luck) fail(bonus.n, `cannot read a bonus: ${bonus.text}`);
    const [coins, ...goods] = kit.text.split(/,\s*/);
    const c = num(coins, kit.n) ?? fail(kit.n, 'no starting coins');
    if (!coins.endsWith('c')) fail(kit.n, `expected coins, found: ${coins}`);
    const named = labelled(rule.text);
    return entry(ctx, ids.claim(`bg.${slug(s.name)}`, s.n), s.name, [flavour.n, stats.end], {
      coins: c, bonus: bonus.text, ...(score ? { scores: { [score[2]]: parseInt(score[1], 10) } } : {}), ...(luck ? { luck: parseInt(luck[1], 10) } : {}),
      items: goods.map((g) => names.item(g, kit.n)), rule: rule.text, ...(named?.closed ? { ruleName: named.name } : {}),
    });
  });
  expectCount('backgrounds', out.length, 20, top.n);
  return out;
}

function trinkets(ctx: Ctx, ids: IdSet): TrinketRow[] {
  const s = ctx.sec('6.7');
  const rows = records(onlyTable(s), ['d10', 'Trinket', 'Value', 'Rules']).map(({ n, cell, row }): TrinketRow => {
    const roll = num(cell.d10, n) ?? fail(n, 'no die result');
    const name = /^(.+?)(?: ×(\d+))?$/.exec(plain(cell.Trinket))!;
    const value = /^(\d+)c(?: for all (\d+))?$/.exec(cell.Value) ?? fail(n, `cannot read a value: ${cell.Value}`);
    if (name[2] !== value[2]) fail(n, 'the number of items differs between two columns');
    const tag = /^\*\*(\[[^\]]+\])/.exec(cell.Rules);
    const cost = costOfTag(tag?.[1], n).cost;
    return entry(ctx, ids.claim(`trinket.${roll}`, n), name[1], row, {
      roll: [roll, roll] as [number, number], cost: parseInt(value[1], 10), ...(name[2] ? { qty: parseInt(name[2], 10) } : {}), ...cost, effect: cell.Rules,
    });
  });
  checkRolls(rows.map((r) => r.roll), 10, s.n);
  return rows;
}

/** 'Gain your **Automatic Archetype Ability 1**, and choose 1 **General Talent** or gain **+1** to one ability score.' */
function grantsOf(text: string, line: number): LevelGrant[] {
  const count: Record<string, number> = { one: 1, two: 2 };
  const one = (x: string): LevelGrant => {
    const t = /^(?:choose )?(\d+) (?:General|(\w+) Class) Talent$/i.exec(x);
    if (t) return t[2] ? { t: 'talent', tier: t[2].toLowerCase(), n: parseInt(t[1], 10) } : { t: 'general', n: parseInt(t[1], 10) };
    const s = /^gain \+1 to (one|two different) ability scores?$/i.exec(x);
    if (s) return { t: 'scores', n: count[s[1].split(' ')[0]] };
    const a = /^gain your Automatic Archetype Ability (\d)$/i.exec(x);
    if (a) return { t: 'auto', n: parseInt(a[1], 10) };
    return fail(line, `cannot read a Level benefit: ${x}`);
  };
  return plain(text).replace(/\.$/, '').split(/,? and /).map((part) => {
    const of = part.split(' or ').map(one);
    return of.length > 1 ? { t: 'choice', of } : of[0];
  });
}

function tables(ctx: Ctx, names: Names, classes: ClassData, anc: AncestryGen[], bgs: BackgroundGen[], trinketRows: TrinketRow[]): HeroTables {
  const byName = <T extends { id: string; name: string }>(rows: T[], name: string, line: number): string => must(rows.find((r) => r.name === name), line, `unknown name ${name}`).id;
  const random = ctx.sec('6.6');
  const tableOf = (s: Section, sides: number, head: string[]): { roll: [number, number]; cell: Record<string, string>; line: number }[] => {
    const rows = records(onlyTable(s), head).map(({ n, cell }) => ({ roll: rollRange(cell[head[0]], n), cell, line: n }));
    checkRolls(rows.map((r) => r.roll), sides, s.n);
    return rows;
  };
  // 'Gain a Masterwork Handaxe and a Ring Shirt', 'Gain a Masterwork Dagger and 5 uses of Basic Venom', 'Gain **1 Demon's Horn**'
  const gained = (bonus: string, line: number): { items?: ItemRef[] } => {
    const m = /^Gain (.+)$/.exec(plain(bonus));
    if (!m) return {};
    return { items: m[1].split(' and ').map((x) => {
      const part = x.replace(/^a /, '').replace(/^(\d+) uses of /, '$1 ');
      const t = /^(\d+) (.+)$/.exec(part);
      const trinket = t && trinketRows.find((r) => r.name === t[2]);
      return trinket ? { e: trinket.id, q: parseInt(t[1], 10), name: trinket.name } : names.item(part, line);
    }) };
  };
  const bonus = 'Random Ancestry Bonus';
  const randomAncestry = tableOf(child(random, 'Random Ancestry Table (d10)'), 10, ['d10', 'Ancestry', bonus]).map(({ roll, cell, line }): HeroTables['randomAncestry'][number] => {
    const isRare = /^Rare /.test(cell.Ancestry);
    return { roll, name: cell.Ancestry, ...(isRare ? { rare: true } : { anc: byName(anc, cell.Ancestry, line) }), bonus: cell[bonus], ...gained(cell[bonus], line), line };
  });
  const rareAncestry = tableOf(child(random, 'Rare Ancestry Table (d10)'), 10, ['d10', 'Rare Ancestry', bonus])
    .map(({ roll, cell, line }) => ({ roll, name: cell['Rare Ancestry'], anc: byName(anc, cell['Rare Ancestry'], line), bonus: cell[bonus], ...gained(cell[bonus], line), line }));
  const named = new Set([...randomAncestry, ...rareAncestry].map((r) => r.anc).filter(Boolean));
  expectCount('ancestries in the random tables', named.size, 11, random.n);
  for (const r of anc) if (rareAncestry.some((x) => x.anc === r.id) !== !!r.rare) fail(r.lines[0], `${r.name}: is it rare?`);

  const optional = ctx.sec('6.5');
  const scoreRolls = onlyList(child(optional, 'Random Background Bonus')).items.map((it) => {
    const l = labelled(it.x) ?? fail(it.n, 'expected a die result');
    return { roll: int(l.name, it.n), ab: must(SCORES.find((x) => x === l.text), it.n, `unknown score ${l.text}`), line: it.n };
  });
  checkRolls(scoreRolls.map((r) => [r.roll, r.roll]), 4, optional.n);

  const pack = child(optional, 'Random Starting Package Bonus');
  const text = pack.body.map((b) => (b.t === 'p' ? plain(b.x) : '')).join('\n');
  const die = /roll 1d(\d+)/.exec(text) ?? fail(pack.n, 'no die for the starting package');
  const packs = [...text.matchAll(/On (\d+[–-]\d+), use package ([A-Z])/g)].map((m) => ({ roll: rollRange(m[1], pack.n), letter: m[2] }));
  checkRolls(packs.map((p) => p.roll), int(die[1], pack.n), pack.n);
  expectCount('packages by die', packs.length, 3, pack.n);
  const coins = /the Hero gains \+(\d+)c/.exec(text) ?? fail(pack.n, 'no coins for a random package');

  const bgRows = tableOf(child(ctx.sec('6.10'), 'Random Background Table (d20)'), 20, ['d20', 'Background']);
  expectCount('backgrounds in the random table', new Set(bgRows.map((r) => r.cell.Background)).size, bgs.length, ctx.sec('6.10').n);
  const classRows = tableOf(ctx.sec('6.11'), 12, ['Result', 'Class']);
  expectCount('classes in the random table', new Set(classRows.map((r) => r.cell.Class)).size, classes.classes.length, ctx.sec('6.11').n);

  const steps = child(ctx.sec('6.13'), 'Universal Class Progression');
  const progression = onlyList(steps).items.map((it) => {
    const l = labelled(it.x);
    const m = /^Level (\d+)$/.exec(l?.name ?? '') ?? fail(it.n, 'expected a Level');
    return { level: int(m[1], it.n), grants: grantsOf(l!.text, it.n), text: l!.text, line: it.n };
  });
  checkRolls(progression.map((p) => [p.level, p.level]), 10, steps.n);
  for (const p of progression) for (const g of p.grants) if (g.t === 'talent' && classes.talentLevels[g.tier] > p.level) fail(p.line, `${g.tier} Talents are not open at Level ${p.level}`);

  const cost = child(ctx.sec('6.16'), 'Training Cost');
  const training = records(onlyTable(cost), ['Current Level', 'New Level', 'Training Cost'])
    .map(({ n, cell }) => ({ from: int(cell['Current Level'], n), to: int(cell['New Level'], n), cost: num(cell['Training Cost'], n) ?? fail(n, 'no cost'), line: n }));
  if (training.some((t, k) => t.from !== k + 1 || t.to !== k + 2)) fail(cost.n, 'training skips a Level');
  expectCount('training steps', training.length, 9, cost.n);

  return {
    randomAncestry, rareAncestry, randomBackgroundBonus: scoreRolls,
    randomBackground: bgRows.map(({ roll, cell, line }) => ({ roll: roll[0], name: cell.Background, bg: byName(bgs, cell.Background, line), line })),
    randomClass: classRows.map(({ roll, cell, line }) => ({ roll: roll[0], name: cell.Class, cls: byName(classes.classes, cell.Class, line), line })),
    randomPackage: { die: int(die[1], pack.n), rows: packs, coins: int(coins[1], pack.n), line: pack.n },
    progression, talentLevels: classes.talentLevels, training,
  };
}

const heroes: ExtractModule = {
  name: 'heroes',
  needs: ['heroes-names', 'heroes-classes'],
  run(ctx) {
    const names = ctx.use<Names>('heroes-names');
    const classes = ctx.use<ClassData>('heroes-classes');
    const ids = new IdSet();
    const { rows, traits } = ancestries(ctx, ids);
    const bgs = backgrounds(ctx, names, ids);
    const tr = trinkets(ctx, ids);
    const t = tables(ctx, names, classes, rows, bgs, tr);
    names.finish();
    const data: HeroData = { ...classes, ancestries: rows, traits, backgrounds: bgs, trinkets: tr, tables: t };
    return {
      files: { 'ancestries.json': rows, 'ancestry-traits.json': traits, 'backgrounds.json': bgs, 'trinkets.json': tr, 'hero-tables.json': t },
      ledger: [...ledger('ancestry', rows), ...ledger('ancestry-trait', traits), ...ledger('background', bgs), ...ledger('trinket', tr)],
      data, counts: { ancestries: rows.length, traits: traits.length, backgrounds: bgs.length, 'Human Trinkets': tr.length },
    };
  },
};
export default heroes;

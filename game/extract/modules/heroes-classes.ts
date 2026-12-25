// Classes (6.13): their abilities, starting packages, and Talents, the General Talents (6.12), Wild Shape, and the Infernal Imp.
import type {
  ClassAbility, ClassGen, ClassPowers, ItemRef, PackageGen, RuleGen, Sourced, SummonRow, TalentGen, WildShapeForm,
} from '../../src/data/gen.ts';
import type { Ability } from '../../src/engine/types.ts';
import type { Ctx, ExtractModule, ListBlock, ListItem, Section } from '../lib/index.ts';
import {
  child, entry, entryOf, expectCount, fail, fields, IdSet, labelled, ledger, must, onlyTable, parseDmg, parseSize, plain, proseRules, records, slug,
} from '../lib/index.ts';
import type { Names } from './heroes-names.ts';
import { costOfTag, inches, int, onlyList, SCORES, scoreList, triggerOf } from './heroes-names.ts';

export interface ClassData { classes: ClassGen[]; abilities: ClassAbility[]; packages: PackageGen[]; talents: TalentGen[]; forms: WildShapeForm[]; imp: SummonRow; talentLevels: Record<string, number> }

const ARCHETYPES: ClassGen['archetype'][] = ['Martial', 'Hybrid', 'Caster'];
const archetypeOf = (x: string, line: number): ClassGen['archetype'] => ARCHETYPES.find((a) => a === x) ?? fail(line, `unknown archetype: ${x}`);
/** Is this the section of a class: a heading that ends in '[3/5 Complexity]'? */
export const isClass = (s: Section): boolean => /^\[\d\/5 Complexity\]$/.test(s.tag ?? '');
const items = (s: Section): ListItem[] => onlyList(s).items;

/** A Talent from its bullet. */
function talent(ctx: Ctx, ids: IdSet, id: string, it: ListItem, rest: Omit<TalentGen, keyof Sourced | 'effect'>): TalentGen {
  const l = labelled(it.x);
  if (!l?.closed || l.paren !== undefined || !l.text) return fail(it.n, 'cannot read a Talent');
  if (it.sub.length) fail(it.n, `${l.name} has more than one paragraph`);
  const { cost } = costOfTag(l.tag, it.n);
  const { reaction, ...price } = cost ?? {};
  const trigger = triggerOf(l.text);
  if (!!reaction !== (trigger !== undefined)) fail(it.n, `${l.name}: a Talent has a Trigger if and only if it is a Reaction`);
  return entry(ctx, ids.claim(`${id}.${slug(l.name)}`, it.n), l.name, it, {
    ...rest, ...(cost ? { cost: price } : {}), ...(reaction ? { reaction } : {}), ...(trigger ? { trigger } : {}), effect: l.text,
  });
}

/** '**Universal Class Progression**' says when the Talents of each tier open. */
function talentLevels(s: Section): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of s.body) {
    if (b.t !== 'p') continue;
    for (const m of plain(b.x).matchAll(/\b([A-Z][a-z]+) talents (?:are available )?at Level (\d+) or higher/g)) out[m[1].toLowerCase()] = parseInt(m[2], 10);
  }
  expectCount('Talent tiers', Object.keys(out).length, 3, s.n);
  return out;
}

/** The two Automatic Special Abilities of each archetype, each its own entry. */
function automatic(ctx: Ctx, ids: IdSet, s: Section, members: Map<string, ClassGen['archetype']>): ClassAbility[] {
  const lists = s.body.filter((b): b is ListBlock => b.t === 'ul');
  const found = lists.flatMap((l) => l.items).filter((i) => labelled(i.x)?.closed);
  const grants = found.flatMap((i) => {
    const m = /^\*\*(\w+) Classes \(([^)]*)\):\*\* Automatically gain \*\*([^*]+)\*\* at Level (\d+) and \*\*([^*]+)\*\* at Level (\d+)\.$/.exec(i.x);
    if (!m) return [];
    const archetype = archetypeOf(m[1], i.n);
    const cls = m[2].split(/, /).map((c) => `cls.${slug(c)}`);
    const want = [...members].filter(([, a]) => a === archetype).map(([c]) => c);
    if (cls.length !== want.length || cls.some((c) => !want.includes(c))) fail(i.n, `${archetype} classes here are not those of the class entries`);
    return [{ archetype, name: m[3], level: int(m[4], i.n), cls }, { archetype, name: m[5], level: int(m[6], i.n), cls }];
  });
  expectCount('automatic abilities', grants.length, 6, s.n);
  const rules = found.filter((i) => !/Automatically gain/.test(i.x)).map((i) => ({ i, l: labelled(i.x)! }));
  return grants.map((g) => {
    const hit = rules.filter(({ l }) => l.name === g.name && (l.paren === undefined || l.paren.split(', ')[0] === g.archetype));
    if (hit.length !== 1) fail(s.n, `${hit.length} rules for ${g.name} (${g.archetype})`);
    const { i, l } = hit[0];
    const level = /Level (\d+)/.exec(l.paren ?? '');
    if (level && int(level[1], i.n) !== g.level) fail(i.n, `${g.name} is gained at Level ${g.level} above`);
    return entry(ctx, ids.claim(`cls.${slug(g.archetype)}.${slug(g.name)}`, i.n), l.name, i, { cls: g.cls, archetype: g.archetype, level: g.level, effect: l.text });
  });
}

/** 'Know **3 Tier 1 Divine Prayers**. Gain access to Tier 2 at Level 5 and Tier 3 at Level 9. Learn one additional ...' */
function classPowers(names: Names, label: string, text: string, line: number): ClassPowers {
  const x = plain(text);
  const m = /^Know (\d+) Tier 1 ([A-Za-z ]+)\. Gain access to (Tier \d at Level \d(?: and Tier \d at Level \d)*)\. Learn one additional ([A-Za-z ]+) at Levels ([\d, and]+)\.$/.exec(x);
  if (!m) return fail(line, `cannot read: ${x}`);
  const trad = names.tradition(label, line);
  if (names.tradition(m[2], line) !== trad || names.tradition(m[4], line) !== trad) fail(line, 'names two traditions');
  const access: Record<string, number> = { 1: 1 };
  for (const a of m[3].matchAll(/Tier (\d) at Level (\d)/g)) access[a[1]] = parseInt(a[2], 10);
  return { trad, start: parseInt(m[1], 10), access, learn: [...m[5].matchAll(/\d+/g)].map((d) => parseInt(d[0], 10)) };
}

/** '- **A. Vanguard (Defensive):** Shortsword, Targe, Ring Shirt, Dagger.' */
function starting(ctx: Ctx, names: Names, ids: IdSet, cls: string, it: ListItem): PackageGen {
  const l = labelled(it.x);
  const m = /^([A-Z])\. (.+)$/.exec(l?.name ?? '');
  if (!l || !m || l.paren === undefined || !l.text.endsWith('.')) return fail(it.n, 'cannot read a starting package');
  const got: ItemRef[] = [];
  let coins = 0;
  for (const part of l.text.slice(0, -1).split(/,\s*/)) {
    const c = /^(\d+)c$/.exec(part);
    if (c) { if (coins) fail(it.n, 'coins twice'); coins = parseInt(c[1], 10); } else got.push(names.item(part, it.n));
  }
  return entry(ctx, ids.claim(`pkg.${slug(cls)}.${m[1].toLowerCase()}`, it.n), m[2], it, { cls: `cls.${slug(cls)}`, letter: m[1], label: l.paren, items: got, coins });
}

/** Attacks and abilities of the Infernal Imp stand in single lines: '**Infernal Bolt:** Ranged 8", **1d6 + 4 fire damage**. ...' */
function infernalImp(ctx: Ctx, names: Names, s: Section, by: string): SummonRow {
  const list = onlyList(s);
  if (list.t !== 'ul') fail(s.n, 'expected a bullet list');
  const f = Object.fromEntries(fields(list).map((x) => [x.label, x]));
  const get = (k: string): { text: string; n: number } => must(f[k], s.n, `${s.name} has no ${k}`);
  expectCount('fields', Object.keys(f).length, 8, s.n);
  const title = s.body.find((b) => b.t === 'p' && /^\*\*[^*]+\*\*$/.test(b.x));
  if (title?.t !== 'p') return fail(s.n, 'no name above the stat block');
  const name = plain(title.x);
  const id = `mon.summon.${slug(name)}`;
  const spd = /^(\d+"); \*\*Fly \((\d+)"\)\*\*$/.exec(get('SPD').text) ?? fail(get('SPD').n, 'cannot read SPD');
  const attacks = [...get('Attacks').text.matchAll(/\*\*([A-Z][^*]*):\*\*\s*(?:Ranged (\d+)",\s*)?\*\*([^*]+)\*\*\.\s*(.*?)(?=\s*\*\*[A-Z][^*]*:\*\*|$)/g)];
  if (attacks.map((m) => m[0].trim()).join(' ') !== get('Attacks').text) fail(get('Attacks').n, 'cannot read every attack');
  const abilities = get('Special Abilities').text.replace(/\.$/, '').split(/;\s*/).map((x) => {
    const m = /^\*\*([^*:]+):?\*\*(?:\s*(.+))?$/.exec(x) ?? fail(get('Special Abilities').n, `cannot read an ability: ${x}`);
    const sa = names.sa(m[1]);
    return { id: `${id}.${slug(m[1])}`, name: m[1], ...(sa ? { sa } : {}), ...(m[2] ? { x: m[2] } : {}), text: x, line: get('Special Abilities').n };
  });
  const fly = parseInt(spd[2], 10);
  return entryOf(ctx, id, name, s.body.map((b): [number, number] => [b.n, b.end]), {
    climate: 'summon' as const, role: '', by, count: 1,
    hp: int(get('HP').text, get('HP').n), av: int(get('AV').text, get('AV').n), spd: inches(spd[1], get('SPD').n), lvl: 0, cv: 0, sz: parseSize(get('Sz').text, get('Sz').n),
    move: { fly }, ai: [],
    attacks: attacks.map((m) => ({
      id: `${id}.${slug(m[1])}`, name: m[1], text: m[0].trim(), kind: m[2] ? 'ranged' as const : 'melee' as const, reach: m[2] ? 0 : 1, range: m[2] ? parseInt(m[2], 10) : null,
      dmg: parseDmg(m[3], ctx.types, get('Attacks').n), extra: m[4], line: get('Attacks').n,
    })),
    abilities: [{ id: `${id}.fly`, name: 'Fly', ...(names.sa('Fly') ? { sa: names.sa('Fly') } : {}), x: fly, text: get('SPD').text.split('; ')[1], line: get('SPD').n }, ...abilities],
    ab: scoreList(get('Abilities').text, get('Abilities').n), ap: int(get('AP').text, get('AP').n),
  });
}

/** The table of Beast Forms. */
function wildShape(ctx: Ctx, ids: IdSet, s: Section, talentId: string): WildShapeForm[] {
  const rows = records(onlyTable(s), ['Form', 'Tier', 'SPD', 'Sz', 'AV', 'Natural Attack', 'Form Trait']);
  expectCount('Wild Shape forms', rows.length, 7, s.n);
  return rows.map(({ n, cell, row }) => {
    const name = plain(cell.Form);
    const id = ids.claim(`${talentId}.${slug(name)}`, n);
    const spd = /^(\d+")(?:, Fly \((\d+)"\))?$/.exec(cell.SPD) ?? fail(n, `cannot read SPD: ${cell.SPD}`);
    const tier = cell.Tier.toLowerCase();
    if (tier !== 'novice' && tier !== 'apex') return fail(n, `unknown form tier: ${cell.Tier}`);
    const a = labelled(cell['Natural Attack']) ?? fail(n, 'cannot read the natural attack');
    return entry(ctx, id, name, row, {
      tier, spd: inches(spd[1], n), ...(spd[2] ? { fly: parseInt(spd[2], 10) } : {}), sz: parseSize(cell.Sz, n), av: int(cell.AV, n),
      attack: { id: `${id}.${slug(a.name)}`, name: a.name, text: cell['Natural Attack'], kind: 'melee' as const, reach: 1, range: null, dmg: parseDmg(a.text, ctx.types, n), extra: '', line: n },
      trait: cell['Form Trait'],
    });
  });
}

const KNOWN = ['Archetype', 'Class Modifiers', 'Starting HP Bonus', 'Max HP Gained per Level', 'Primary Casting Score', 'NRG Pool'];

const classes: ExtractModule = {
  name: 'heroes-classes',
  needs: ['heroes-names'],
  run(ctx) {
    const names = ctx.use<Names>('heroes-names');
    const top = ctx.sec('6.13');
    const ids = new IdSet();
    const summary = new Map(records(onlyTable(top), ['Class', 'Archetype', 'Complexity', 'Role']).map((r) => [plain(r.cell.Class), r]));
    const opens = talentLevels(child(top, 'Universal Class Progression'));

    const out: ClassGen[] = [];
    const abilities: ClassAbility[] = [];
    const packages: PackageGen[] = [];
    const talents: TalentGen[] = [];
    const rules: RuleGen[] = [];
    const members = new Map<string, ClassGen['archetype']>();
    let forms: WildShapeForm[] = [];
    let imp: SummonRow | undefined;

    // General Talents: four lists of ten.
    for (const list of ctx.sec('6.12').children) {
      const m = /^([A-Z]{3}) General Talents$/.exec(list.name);
      if (!m) continue;
      const ab = must(SCORES.find((x): x is Ability => x === m[1]), list.n, `unknown list: ${m[1]}`);
      // The quotation box after the last list is a rule in prose (rule.6-12.recommended-first-party).
      expectCount(list.name, items(list).length, 10, list.n);
      items(list).forEach((it, k) => talents.push(talent(ctx, ids, 'gen', it, { cls: null, list: ab, roll: k + 1 })));
    }
    expectCount('General Talents', talents.length, 40, ctx.sec('6.12').n);

    for (const s of top.children.filter(isClass)) {
      const id = ids.claim(`cls.${slug(s.name)}`, s.n);
      const [flavour, stats, title, list, ...more] = s.body;
      if (more.length || flavour?.t !== 'p' || stats?.t !== 'p' || title?.t !== 'p' || plain(title.x) !== 'Starting Packages' || list?.t !== 'ul') return fail(s.n, `${s.title}: unexpected blocks`);
      const f = fields(stats);
      const get = (k: string): { text: string; n: number } => must(f.find((x) => x.label === k), stats.n, `${s.name} has no ${k}`);
      const archetype = archetypeOf(get('Archetype').text, get('Archetype').n);
      members.set(id, archetype);
      const cast = get('Primary Casting Score').text;
      const nrg = !f.some((x) => x.label === 'NRG Pool' && x.text === 'None');
      const own: ClassAbility[] = [];
      let powers: ClassPowers | undefined;
      for (const x of f) {
        if (KNOWN.includes(x.label)) continue;
        const start = /^Starting (.+)$/.exec(x.label);
        if (start) { if (powers) fail(x.n, 'two traditions'); powers = classPowers(names, start[1], x.text, x.n); }
        own.push(entry(ctx, ids.claim(`${id}.${slug(x.label)}`, x.n), x.label, { n: x.n }, { cls: [id], level: 1, effect: x.text }));
      }
      if ((cast === 'None') === !!powers || nrg !== !!powers) fail(stats.n, `${s.name}: casting score, NRG pool, and Powers do not agree`);
      abilities.push(...own);
      expectCount(`${s.name} packages`, list.items.length, 3, list.n);
      const kits = list.items.map((it) => starting(ctx, names, ids, s.name, it));
      if (kits.map((k) => k.letter).join('') !== 'ABC') fail(list.n, 'packages are not A, B, and C');
      packages.push(...kits);

      const mine: TalentGen[] = [];
      for (const c of s.children) {
        const m = /^(\w+) (.+) Talents$/.exec(c.name);
        if (m) {
          const tier = m[1].toLowerCase();
          if (m[2] !== s.name || !(tier in opens)) fail(c.n, `${c.name} under ${s.name}`);
          mine.push(...items(c).map((it) => talent(ctx, ids, `tal.${slug(s.name)}`, it, { cls: id, tier, minLevel: opens[tier] })));
        } else if (/ Summon$/.test(c.name)) {
          const granted = mine.filter((t) => c.body.some((b) => b.t === 'p' && b.x.includes(`with the **${t.name}** talent`)));
          if (imp || granted.length !== 1) fail(c.n, 'which Talent grants this Summon?');
          imp = infernalImp(ctx, names, c, granted[0].id);
          ids.claim(imp.id, c.n);
        } else if (/ Forms$/.test(c.name)) {
          const granted = mine.filter((t) => c.name === `${t.name} Forms`);
          if (forms.length || granted.length !== 1) fail(c.n, 'which Talent grants these forms?');
          forms = wildShape(ctx, ids, c, granted[0].id);
          rules.push(...proseRules(ctx, c, { owned: (b) => b.t === 'table' }));
        } else fail(c.n, `unexpected section ${c.name}`);
      }
      expectCount(`${s.name} Talents`, mine.length, 11, s.n);
      for (const t of mine) {
        const need = /^Requires \*\*([^*]+)\*\*\./.exec(t.effect);
        if (need) t.requires = [must(mine.find((x) => x.name === need[1]), t.lines[0], `${t.name} requires an unknown Talent`).id];
      }
      talents.push(...mine);

      const row = must(summary.get(s.name), s.n, `${s.name} is not in the table of classes`);
      const complexity = s.tag!.slice(1, -1).replace(/ Complexity$/, '');
      if (row.cell.Archetype !== archetype || row.cell.Complexity !== complexity) fail(row.n, `${s.name} differs from line ${s.n}`);
      out.push(entryOf(ctx, id, s.name, [flavour, stats, title].map((b): [number, number] => [b.n, b.end]), {
        archetype, mods: scoreList(get('Class Modifiers').text, get('Class Modifiers').n), hp: int(get('Starting HP Bonus').text, get('Starting HP Bonus').n),
        hpLevel: int(get('Max HP Gained per Level').text, get('Max HP Gained per Level').n),
        ...(cast === 'None' ? {} : { cast: must(SCORES.find((x) => x === cast), stats.n, `unknown casting score ${cast}`) }),
        nrg, ...(powers ? { powers } : {}), fields: Object.fromEntries(f.map((x) => [x.label, x.text])), complexity, role: row.cell.Role,
        packages: kits.map((k) => k.id), talents: mine.map((t) => t.id), abilities: own.map((a) => a.id),
      }));
    }
    expectCount('classes', out.length, 12, top.n);
    expectCount('rows in the table of classes', summary.size, 12, top.n);
    expectCount('starting packages', packages.length, 36, top.n);
    expectCount('Class Talents', talents.length - 40, 132, top.n);
    const auto = automatic(ctx, ids, child(top, 'Automatic Special Abilities'), members);
    for (const c of out) c.abilities.push(...auto.filter((a) => a.cls.includes(c.id)).map((a) => a.id));
    abilities.push(...auto);
    names.finish();

    const data: ClassData = { classes: out, abilities, packages, talents, forms, imp: must(imp, top.n, 'no Summon in a class entry'), talentLevels: opens };
    return {
      files: { 'classes.json': out, 'class-abilities.json': abilities, 'packages.json': packages, 'talents.json': talents, 'wild-shape.json': forms },
      ledger: [
        ...ledger('class', out), ...ledger('class-ability', abilities), ...ledger('package', packages),
        ...ledger('general-talent', talents.filter((t) => t.cls === null)), ...ledger('class-talent', talents.filter((t) => t.cls !== null)), ...ledger('wild-shape-form', forms),
      ],
      rules, data,
      counts: { classes: out.length, abilities: abilities.length, packages: packages.length, 'Class Talents': 132, 'General Talents': 40, forms: forms.length },
    };
  },
};
export default classes;

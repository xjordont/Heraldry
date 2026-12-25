// Chapter 9: the 120 Monsters and 15 Bosses of the bestiary (9.7), the universal abilities (9.6), the random Monster tables
// (9.8), and the prose of 9.7 and 9.8. The combatants of chapter 10 are in monsters.scenario.ts.
import type { LedgerInput, MonsterEntry, Oddity, RandomMonsterTable, UniversalAbility } from '../../src/data/gen.ts';
import type { Climate, CondName } from '../../src/engine/types.ts';
import { checkRolls, child, entry, expectCount, fail, IdSet, isFlavour, labelled, ledger, must, plain, proseRules, records, rollRange, ruleId, slug } from '../lib/index.ts';
import type { Block, Ctx, ExtractModule, ListItem, Section } from '../lib/index.ts';
import { checkSteps, isMulti, moveOf, oddParts, parseAbility, parseAttack, parseMulti, parseStats, parseStep, STAT_HEADER, tagsOf, tidy } from '../parse/monsters.ts';
import type { Lore, Owner } from '../parse/monsters.ts';

/** What monsters.scenario.ts needs from here. */
export interface MonsterData { lore: Lore; monsters: MonsterEntry[]; roles: string[]; kin: string[]; ids: IdSet }

/** The bullets of 9.6: '- **Fly (X"):** This **Monster** ...', '- **Reach X:** ...', '- **Ethereal / Etherealness:** ...'. */
function readUniversal(ctx: Ctx, ids: IdSet): UniversalAbility[] {
  const sec = ctx.sec('9.6');
  const lists = sec.body.filter((b) => b.t === 'ul');
  expectCount('lists in 9.6', lists.length, 1, sec.n);
  return lists.flatMap((b) => (b.t === 'ul' ? b.items : [])).map((it) => {
    const l = labelled(it.x);
    if (!l || !l.text || l.tag) return fail(it.n, `cannot read universal ability: ${it.x}`);
    const bare = / X$/.exec(l.name) ? 'X' : undefined;
    const name = bare ? l.name.slice(0, -2) : l.name;
    const param = l.paren ?? bare;
    const x = /^(\d+)"$/.exec(param ?? '');
    const names = name.split(' / ');
    // 'This Monster is a natural or giant animal', 'This Monster is Immune to Poisoned, ...': its holder is a type of creature.
    const tag = param === undefined && /^This Monster is (?:an? |Immune to Poisoned )/.test(plain(l.text));
    return entry(ctx, ids.claim(`sa.${slug(name)}`, it.n), name, it, {
      ...(param !== undefined ? { param } : {}), ...(x ? { x: parseInt(x[1], 10) } : {}), ...(names.length > 1 ? { aka: names } : {}),
      ...(tag ? { tag } : {}), rule: l.text,
    });
  });
}

/** Climates in book order, from the headings of 10.4: 'Climate 6: The Mire Scenarios'. */
function readClimates(ctx: Ctx): Map<string, Climate> {
  const out = new Map(ctx.sec('10.4').children.flatMap((s) => {
    const m = /^Climate \d+: (.+) Scenarios$/.exec(s.name);
    return m ? [[m[1], slug(m[1].replace(/^The /, '')) as Climate] as const] : [];
  }));
  expectCount('climates', out.size, 6, ctx.sec('10.4').n);
  return out;
}

function readLore(ctx: Ctx, universal: UniversalAbility[]): Lore {
  const camel = (x: string): string => x.split(' ').map((w, i) => (i ? w : w.toLowerCase())).join('');
  const conditions = new Map(ctx.sec('5.9').children.map((s) => [s.name, camel(s.name) as CondName]));
  const sa = new Map(universal.flatMap((u) => [u.name, ...(u.aka ?? [])].map((n) => [n, u] as const)));
  const find = (num: string, re: RegExp): string[] => {
    for (const b of ctx.sec(num).body) { const m = b.t === 'p' ? re.exec(b.x) : null; if (m) return m.slice(1); }
    return fail(ctx.sec(num).n, `nothing in ${num} matches ${String(re)}`);
  };
  const [melee] = find('5.1', /^A \*\*melee attack\*\* normally targets [^.]+\. In \*\*Tabletop Mode\*\*, this means within \*\*(\d+)"\*\*/);
  const [reach] = find('5.1', /^\*\*Reach\*\* is [^.]+\. A melee attack made with \*\*Reach\*\* may [^.]*within \*\*(\d+)"\*\* in \*\*Tabletop Mode\*\*/);
  const living = ctx.blocks.map((b) => (b.t === 'p' ? /^A \*\*living combatant\*\* is any combatant that does not have the \*\*(\w+)\*\* or \*\*(\w+)\*\* ability\.$/.exec(b.x) : null)).find((m) => m);
  const lifeless = must(living, 1, 'no definition of a living combatant').slice(1).map((n) => must(sa.get(n), living!.index, `9.6 has no ${n}`).id);
  return { ctx, conditions, sa, climates: readClimates(ctx), melee: parseInt(melee, 10), reach: parseInt(reach, 10), lifeless };
}

/** Items of the list under a bold title such as '**Attacks**'. */
function listUnder(blocks: Block[], at: number, title: string): ListItem[] | null {
  const p = blocks[at];
  if (p?.t !== 'p' || p.x !== `**${title}**`) return null;
  const list = blocks[at + 1];
  if (list?.t !== 'ul') return fail(p.n, `no list under ${title}`);
  for (const it of list.items) if (it.sub.length) fail(it.n, 'a bullet with blocks of its own');
  return list.items;
}

/** One bestiary entry: flavour, stat line, AI Steps (if any), Attacks, and Special Abilities, in that order and nothing else. */
function readMonster(lore: Lore, s: Section, climate: MonsterEntry['climate'], roles: string[], ids: IdSet, out: LedgerInput[]): MonsterEntry {
  const { ctx } = lore;
  const role = /^\[(.+)\]$/.exec(s.tag ?? '')?.[1];
  if (!role || roles.includes(role) === (climate === 'boss')) fail(s.n, `unknown role ${s.tag}`);
  if (s.children.length) fail(s.n, 'a Monster with subsections');
  const id = ids.claim(`mon.${slug(s.name)}`, s.n);
  const own: Owner = { id, ids, ledger: [] };
  const [lead, table] = s.body;
  if (lead?.t !== 'p' || !isFlavour(lead.x) || table?.t !== 'table') return fail(s.n, `${s.name} does not open with a description and a stat line`);
  const [row] = records(table, STAT_HEADER);
  expectCount('stat rows', table.rows.length, 1, table.n);
  let at = 2;
  const steps = listUnder(s.body, at, 'AI Steps');
  if (steps) at += 2;
  const attackItems = listUnder(s.body, at, 'Attacks') ?? fail(s.n, `${s.name} has no Attacks`);
  const abilityItems = listUnder(s.body, at + 2, 'Special Abilities') ?? fail(s.n, `${s.name} has no Special Abilities`);
  if (s.body.length !== at + 4) fail(s.body[at + 4].n, `text after the Special Abilities of ${s.name}`);

  const { move, f, ...stats } = parseStats(row.row);
  const ai = (steps ?? []).map((it) => parseStep(lore, own, it));
  checkSteps(ai, s.n);
  const multi = attackItems.filter((it) => isMulti(it.x));
  if (multi.length > 1 || (multi.length && multi[0] !== attackItems[0])) fail(attackItems[0].n, 'Multi-Attack is not first');
  const attacks = attackItems.slice(multi.length).map((it) => parseAttack(lore, own, it));
  const multiAttack = multi.length ? parseMulti(lore, own, multi[0], attacks) : undefined;
  const abilities = abilityItems.map((it) => parseAbility(lore, own, it));
  const mon = entry(ctx, id, s.name, s, tidy({
    climate, role, ...stats, move: moveOf(abilities, move, s.n), ai, attacks, multiAttack, abilities,
    anchor: s.anchor, tags: tagsOf(lore, abilities), f,
  }));
  out.push(...ledger('monster', [mon]), ...own.ledger);
  return mon;
}

/**
 * Families that a rule speaks of as 'allied White Court Monster' or 'Allied Deep Elf and Spider Monsters': words that are part
 * of a Monster's name and are neither a whole name nor a creature type. The longest reading that names somebody counts.
 */
function readKin(ctx: Ctx, names: string[], types: string[]): string[] {
  const text = plain(ctx.ms.slice(ctx.sec('9.7').n, ctx.sec('10.4').end));
  const words = [...text.matchAll(/\b[Aa]llied ((?:[A-Z][a-z]+ )*[A-Z][a-z]+)(?: (?:and|or) ((?:[A-Z][a-z]+ )*[A-Z][a-z]+))?/g)]
    .flatMap((m) => [m[1], m[2]]).filter((x) => x !== undefined).map((x) => x.replace(/ (?:Monsters?|Group)$/, ''));
  return [...new Set(words)].filter((w) => !names.includes(w) && !types.includes(w) && names.some((n) => inName(w, n))).sort();
}
const inName = (words: string, name: string): boolean => new RegExp(`\\b${words}\\b`).test(name);
export const kinOf = (kin: string[], name: string): string[] | undefined => {
  const out = kin.filter((k) => inName(k, name)).map(slug);
  return out.length ? out : undefined;
};

/** '**APL 1–2 (d10)**' and its table, five for each Climate. Every name must be a Monster of that Climate. */
function readRandom(lore: Lore, monsters: MonsterEntry[]): RandomMonsterTable[] {
  const { ctx } = lore;
  const by = new Map(monsters.map((m) => [m.name, m]));
  return ctx.sec('9.8').children.flatMap((s) => {
    const title = /^(.+) Random Monster Table$/.exec(s.name);
    const climate = must(lore.climates.get(title?.[1] ?? ''), s.n, `unknown Climate in ${s.name}`);
    const out: RandomMonsterTable[] = [];
    let next = 1;
    for (let i = 0; i < s.body.length; i += 2) {
      const [p, table] = [s.body[i], s.body[i + 1]];
      const m = p.t === 'p' ? /^\*\*(APL (\d+)–(\d+)) \(d(\d+)\)\*\*$/.exec(p.x) : null;
      if (!m || table?.t !== 'table') return fail(p.n, 'expected an APL band and its table');
      const apl: [number, number] = [parseInt(m[2], 10), parseInt(m[3], 10)];
      if (apl[0] !== next) fail(p.n, `APL bands skip or repeat: expected ${next}`);
      next = apl[1] + 1;
      const heroes = ['1 Hero', '2 Heroes', '3 Heroes', '4 Heroes'];
      const die = `d${m[4]}`;
      const recs = records(table, [die, ...heroes]);
      checkRolls(recs.map((r) => rollRange(r.cell[die], r.n)), parseInt(m[4], 10), table.n);
      const rows = recs.map((r) => ({
        roll: rollRange(r.cell[die], r.n)[0],
        cells: heroes.map((h) => ({
          heroes: h, text: r.cell[h],
          group: r.cell[h].split(', ').map((part) => {
            const g = /^(\d+) (.+)$/.exec(part);
            const mon = must(by.get(g?.[2] ?? ''), r.n, `unknown Monster: ${part}`);
            if (mon.climate !== climate) fail(r.n, `${mon.name} is not a Monster of ${title![1]}`);
            return { mon: mon.id, n: parseInt(g![1], 10) };
          }),
        })),
        line: r.n,
      }));
      out.push(entry(ctx, ruleId(s, `${climate} ${m[1]}`), `${s.name}, ${m[1]}`, [p.n, table.end], { climate, apl, rows, line: table.n }));
    }
    if (next !== 11) fail(s.n, `APL bands end at ${next - 1}`);
    return out;
  });
}

/** Results that a random table prints twice, Climate Monsters that none prints, and what the abilities do. */
function findOddities(lore: Lore, monsters: MonsterEntry[], random: RandomMonsterTable[], kin: string[]): Oddity[] {
  const drawn = new Set(random.flatMap((t) => t.rows.flatMap((r) => r.cells.flatMap((c) => c.group.map((g) => g.mon)))));
  const never = monsters.filter((m) => m.climate !== 'boss' && !drawn.has(m.id));
  const twice = random.flatMap((t) => t.rows.flatMap((r, i) => r.cells.flatMap((c, h) => {
    const first = t.rows.slice(0, i).find((x) => x.cells[h].text === c.text);
    return first ? [{ line: r.line, what: `${t.name}, ${c.heroes}: ${c.text} is the result of ${first.roll} and of ${r.roll}`, reading: 'Both stay. They are the same Group, so the second is a duplicate result.' }] : [];
  })));
  return [
    ...twice,
    ...never.map((m) => ({ line: m.lines[0], what: `${m.name} is in no random Monster table`, reading: 'Only a rule that names them places them.' })),
    ...oddParts(lore, monsters, monsters.map((m) => m.name), kin),
  ];
}

const monsters: ExtractModule = {
  name: 'monsters',
  run(ctx) {
    const ids = new IdSet();
    const universal = readUniversal(ctx, ids);
    const lore = readLore(ctx, universal);
    const book = ctx.sec('9.7');
    const roleSection = child(book, 'Monster Roles');
    const roles = roleSection.body.flatMap((b) => (b.t === 'ul' ? b.items.map((it) => labelled(it.x)!.name) : []));
    const parts: LedgerInput[] = [];
    const all: MonsterEntry[] = [];
    for (const [name, climate] of lore.climates) for (const s of child(book, `${name} Bestiary`).children) all.push(readMonster(lore, s, climate, roles, ids, parts));
    const climateCount = all.length;
    const bossSection = child(book, 'Bosses');
    for (const s of bossSection.children) all.push(readMonster(lore, s, 'boss', roles, ids, parts));
    const kin = readKin(ctx, all.map((m) => m.name), universal.filter((u) => u.tag).map((u) => u.name));
    for (const m of all) { const k = kinOf(kin, m.name); if (k) m.kin = k; }
    const random = readRandom(lore, all);
    const cells = random.flatMap((t) => t.rows.flatMap((r) => r.cells));

    const bestiary = (s: Section): boolean => (s.parent === book && / Bestiary$/.test(s.name)) || s.parent === bossSection;
    const n = (pick: (m: MonsterEntry) => number): number => all.reduce((sum, m) => sum + pick(m), 0);
    const counts = {
      'Climate Monsters': expectCount('Climate Monsters', climateCount, 120, book.n),
      Bosses: expectCount('Bosses', all.length - climateCount, 15, bossSection.n),
      attacks: expectCount('attacks', n((m) => m.attacks.length), 191, book.n),
      'Multi-Attack lines': expectCount('Multi-Attack lines', n((m) => (m.multiAttack ? 1 : 0)), 48, book.n),
      'AI Steps': expectCount('AI Steps', n((m) => m.ai.length), 100, book.n),
      'ability bullets': expectCount('ability bullets', n((m) => m.abilities.length), 562, book.n),
      'universal abilities': expectCount('universal abilities', universal.length, 57, ctx.sec('9.6').n),
      'creature types': expectCount('creature types', universal.filter((u) => u.tag).length, 8, ctx.sec('9.6').n),
      'random tables': expectCount('random Monster tables', random.length, 30, ctx.sec('9.8').n),
      'random rows': expectCount('random Monster rows', random.reduce((a, t) => a + t.rows.length, 0), 300, ctx.sec('9.8').n),
      'random cells': expectCount('random Monster cells', cells.length, 1200, ctx.sec('9.8').n),
    };
    return {
      files: { 'monsters.json': all, 'universal-abilities.json': universal, 'random-monsters.json': random },
      ledger: [...ledger('universal-ability', universal), ...parts, ...ledger('random-table', random)],
      rules: [
        ...proseRules(ctx, book, { skip: bestiary }),
        ...proseRules(ctx, ctx.sec('9.8'), { skip: (s) => s.parent === ctx.sec('9.8') }),
      ],
      oddities: findOddities(lore, all, random, kin),
      data: { lore, monsters: all, roles, kin, ids } satisfies MonsterData,
      counts,
    };
  },
};
export default monsters;

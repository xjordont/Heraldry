// Chapter 10: the Scenario-Specific Monsters with a stat row, the combatants with a one-line profile, and the bestiary Monster
// that a scenario changes. The rules around them (Boss Deployment, special rules) belong to the scenario module.
import type { AbilityRef, LedgerInput, MultiAttack, Oddity, ScenarioMonster, Sourced } from '../../src/data/gen.ts';
import type { Climate } from '../../src/engine/types.ts';
import { entry, expectCount, fail, isFlavour, labelled, ledger, must, parseSize, plain, records, slug, subtree } from '../lib/index.ts';
import type { Block, ExtractModule, ListBlock, ParaBlock, Row, Section, TableBlock } from '../lib/index.ts';
import { kinOf } from './monsters.ts';
import type { MonsterData } from './monsters.ts';
import { checkSteps, isMulti, moveOf, oddParts, parseAbility, parseAttack, parseFormula, parseMulti, parseSpeed, parseStats, parseStep, STAT_HEADER, tagsOf, tidy } from '../parse/monsters.ts';
import type { Owner, Piece } from '../parse/monsters.ts';

/** Where a line of chapter 10 is: Climate, id of the scenario or Secondary Objective, and what makes an id unique there. */
interface Where { home: Climate; in: string; suffix: string }
type Body = Omit<ScenarioMonster, keyof Sourced | 'home' | 'in' | 'anchor' | 'kin'>;
/** A profile whose id is not known yet, because names repeat. */
interface Draft { name: string; at: Piece; where: Where; read(own: Owner): Body }

function whereIs({ lore }: MonsterData, line: number): Where {
  const { ctx } = lore;
  const s = ctx.at(line);
  let c: Section | null = s;
  while (c && !/^Climate \d+: /.test(c.name)) c = c.parent;
  const name = /^Climate \d+: (.+) (?:Scenarios|Secondary Objectives)\b/.exec(c?.name ?? '')?.[1];
  const home = must(lore.climates.get(name ?? ''), line, 'a combatant outside every Climate');
  const scn = /^Scenario (\d+): /.exec(s.name);
  if (scn) return { home, in: `scn.${home}-${scn[1]}`, suffix: `${home}-${scn[1]}` };
  // A Secondary Objective opens with its number and name on a line of its own: '**5. Sacred Deer of the Grove.**'
  for (let n = line; n > s.n; n--) {
    const m = /^\*\*(\d+)\. (.+?)\.?\*\*$/.exec(ctx.ms.line(n));
    if (m) return { home, in: `sec.${home}.${slug(m[2])}`, suffix: `sec-${home}-${m[1]}` };
  }
  return fail(line, 'a combatant outside every scenario');
}

/** The singular of a name that comes with a number: 'Chasm Stalkers (2)', '1d2 Thornling Sprouts'. */
const singular = (name: string, line: number): string => (name.endsWith('s') ? name.slice(0, -1) : fail(line, `a number of a singular name: ${name}`));

/* -------------------------------------------------------------- stat rows */

/** '**Scenario-Specific Monsters: Chasm Stalkers (2)**', '**Outpost Commander: Deep Elf Profile**', '**... Tomb Herald (Mummy)**'. */
function readTitle(x: string, line: number): { name: string; printed?: string; count?: number } {
  const printed = /^\*\*(?:Scenario-Specific Monsters?: )?([^*]+)\*\*$/.exec(x)?.[1] ?? fail(line, `expected the name of a scenario Monster, found: ${x}`);
  const [, words, paren] = /^(.+?)(?: \(([^()]+)\))?(?: Profile)?$/.exec(printed)!;
  const count = /^\d+$/.test(paren ?? '') ? parseInt(paren, 10) : undefined;
  const name = count === undefined ? words : singular(words, line);
  return { name, ...(name === printed ? {} : { printed }), ...(count === undefined ? {} : { count }) };
}

/** A stat row. The Elite Guards print 'Commander AV -1' and 'Commander SPD': `like.of` holds that word until ids are known. */
function readRow(row: Row): Omit<ReturnType<typeof parseStats>, 'spd'> & Pick<ScenarioMonster, 'spd' | 'like'> {
  const [hp, av, spd, ...rest] = row.cells;
  const a = /^([A-Z][a-z]+) AV (-\d+)$/.exec(av);
  const b = /^([A-Z][a-z]+) SPD$/.exec(spd);
  if (!a && !b) return parseStats(row);
  if (!a || !b || a[1] !== b[1]) return fail(row.n, `cannot read AV ${av} and SPD ${spd}`);
  return { ...parseStats({ n: row.n, cells: [hp, '0', '0"', ...rest] }), av, spd: null, like: { of: [a[1]], av: parseInt(a[2], 10), spd: 0 } };
}

const FIELDS = ['AI Steps', 'Attacks', 'Special Abilities'];
const isPriority = (b: Block | undefined): b is ParaBlock => b?.t === 'p' && b.x.startsWith('**Target Priority:** ');

/** A stat table with the name above it and the fields under it. It ends at the first block that is not part of a stat block. */
function readTable(data: MonsterData, s: Section, table: TableBlock, oddities: Oddity[]): Draft {
  const { lore } = data;
  const i = s.body.indexOf(table);
  const above = s.body.slice(0, i).reverse().find((b) => !(b.t === 'p' && isFlavour(b.x)));
  if (above?.t !== 'p') return fail(table.n, 'a stat row without a name');
  const { name, ...title } = readTitle(above.x, above.n);
  expectCount('stat rows', table.rows.length, 1, table.n);

  const spd = records(table, STAT_HEADER)[0].cell.SPD;
  if (spd.includes(';')) oddities.push({ line: table.rows[0].n, what: `The SPD of ${name} is printed as ${spd}, where the other stat rows put the mode in parentheses, as in 6" (Climb 6")`, reading: 'The same thing: a Speed, and a second movement mode.' });

  const lists = new Map<string, ListBlock>();
  let priority: ParaBlock | undefined;
  let k = i + 1;
  for (let rank = -1; ;) {
    const b = s.body[k];
    const field = b?.t === 'p' ? FIELDS.findIndex((f) => b.x === `**${f}**`) : -1;
    if (field < 0) break;
    if (field <= rank) fail(b.n, `${FIELDS[field]} is out of order`);
    rank = field;
    k++;
    const p = s.body[k];
    if (field === 0 && isPriority(p)) { priority = p; k++; }
    const list = s.body[k];
    if (list?.t === (field === 0 ? 'ol' : 'ul')) { lists.set(FIELDS[field], list as ListBlock); k++; }
    else if (p !== priority || !priority) fail(b.n, `no list under ${FIELDS[field]}`);
  }
  const items = (f: string): Piece[] => {
    for (const it of lists.get(f)?.items ?? []) for (const b of it.sub) {
      // The only blocks inside a bullet are one-line profiles, which are combatants of their own.
      if (b.t !== 'ul' || !b.items.every((x) => PROFILE.test(x.x))) fail(b.n, 'text inside a bullet');
    }
    return (lists.get(f)?.items ?? []).map(({ x, n, end }) => ({ x, n, end }));
  };
  const abilityItems = items('Special Abilities');
  const tail = s.body[k];
  if (abilityItems.length && tail?.t === 'p' && !labelled(tail.x) && !isFlavour(tail.x)) {
    const last = abilityItems[abilityItems.length - 1];
    last.x += `\n\n${tail.x}`;
    last.end = tail.end;
    k++;
    oddities.push({ line: tail.n, what: `A paragraph follows the list of ${name}'s Special Abilities`, reading: `It continues the last of them, ${labelled(last.x)!.name}.` });
  }

  return { name, at: { x: above.x, n: above.n, end: s.body[k - 1].end }, where: whereIs(data, above.n), read(own) {
    const target = priority && { id: own.ids.claim(`${own.id}.target-priority`, priority.n), name: labelled(priority.x)!.name, text: priority.x, line: priority.n };
    if (target) own.ledger.push({ kind: 'target-priority', e: entry(lore.ctx, target.id, target.name, priority!, {}) });
    const ai = items('AI Steps').map((it, at) => parseStep(lore, own, it, lists.get('AI Steps')!.start + at));
    checkSteps(ai, above.n);
    const attacks = items('Attacks').map((it) => parseAttack(lore, own, it));
    if (!attacks.length) fail(above.n, `${name} has no Attacks`);
    let multiAttack: MultiAttack | undefined;
    const abilities: AbilityRef[] = [];
    for (const it of abilityItems) if (isMulti(it.x)) multiAttack = parseMulti(lore, own, it, attacks); else abilities.push(parseAbility(lore, own, it));
    const { move, f, ...stats } = readRow(records(table, STAT_HEADER)[0].row);
    return {
      climate: 'scenario', role: '', ...title, ...stats, move: moveOf(abilities, move, table.n),
      priority: target, ai, attacks, multiAttack, abilities, tags: tagsOf(lore, abilities), f,
    };
  } };
}

/* ------------------------------------------------------- one-line profiles */

/** 'HP 5 | AV 0 | SPD 4" | Sz M | LVL 0 | CV 1c' inside a line. */
const PROFILE = /HP (\d+) \| AV (\d+) \| SPD ([^|]+?) \| Sz ([A-Z]) \| LVL (\d+)(?: \| CV (\d+)c)?(?:\*\*)?/;

/** The text up to the parenthesis that closes one which opened before it. */
function inside(text: string, line: number): string {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++;
    if (text[i] === ')' && depth-- === 0) return text.slice(0, i);
  }
  return fail(line, 'the profile does not close');
}

/**
 * '*Ice Mephit [Minion]:* HP 8 | ... **Attacks:** ... **Special Abilities:** ...' and '*Captured Emissary (NPC):* HP 5 | ...' on a
 * line of their own, or a parenthesis in a sentence: 'Place a **Majestic Stag** marker (**HP 6 | ...**, Neutral Beast)'.
 */
function readLine(data: MonsterData, n: number, oddities: Oddity[]): Draft {
  const { lore, roles } = data;
  const line = lore.ctx.ms.line(n);
  const m = PROFILE.exec(line)!;
  const before = line.slice(0, m.index);
  const alone = /\*([^*]+?) (?:\[([A-Za-z]+)\]|\([^()]+\)):\* $/.exec(before);
  const inText = /(?:(\d+d\d+) )?"?([A-Z][a-z]+(?: [A-Z][a-z]+)*)"?(?: marker| NPC)? \($/.exec(plain(before));
  if (!alone && !inText) fail(n, 'a profile without a name');
  const [role, count] = [alone?.[2] ?? '', alone ? undefined : inText![1]];
  if (role && !roles.includes(role)) fail(n, `unknown role ${role}`);
  const printed = alone?.[1] ?? inText![2];
  const name = count ? singular(printed, n) : printed;

  if (m[6] === undefined) oddities.push({ line: n, what: `The profile of ${name} prints no CV`, reading: 'Defeating them awards no coins.' });

  const after = line.slice(m.index + m[0].length);
  let rest = (alone ? after : inside(after, n)).replace(/\*\*Special Ability: ([^*]+)\*\*/, '**Special Abilities:** **$1**');
  const cut = (re: RegExp): string => { const x = re.exec(rest); if (x) rest = rest.slice(0, x.index); return x?.[1] ?? ''; };
  const abilityText = cut(/\*\*Special Abilities:\*\* (.+)$/);
  const attackText = cut(/\*\*Attacks:\*\* (.+?);? *$/);
  const extra = rest.replace(/^[.,; ]+|[; ]+$/g, '');

  return { name, at: { x: line, n }, where: whereIs(data, n), read(own) {
    const attacks = attackText ? [parseAttack(lore, own, { x: attackText, n })] : [];
    const abilities = abilityText.split(/; (?=\*\*)/).filter((x) => x).map((x) => parseAbility(lore, own, { x: x.replace(/^(\*\*[^*]+\*\*)\.$/, '$1'), n }));
    const { move, ...speed } = parseSpeed(m[3], n);
    return {
      climate: role ? 'scenario' : 'npc', role, ...(count ? { printed, count } : {}),
      hp: parseInt(m[1], 10), av: parseInt(m[2], 10), ...speed, lvl: parseInt(m[5], 10), cv: parseInt(m[6] ?? '0', 10), sz: parseSize(m[4], n),
      move: moveOf(abilities, move, n), ai: [], attacks, abilities, tags: tagsOf(lore, abilities, extra), extra: extra || undefined,
    };
  } };
}

/* ---------------------------------------------------------------- variants */

/** '**Restless Spirits:** ... Use the canonical **Ice Wraith** profile with **LVL 3**, **HP 10 + (2 × APL)**, ..., minimum **1c**. ...' */
const VARIANT = /^\*\*([^*:]+):\*\* .*\bthe canonical \*\*([^*]+)\*\* profile with (.+?)\. /;

function readVariant(data: MonsterData, n: number): Draft {
  const line = data.lore.ctx.ms.line(n);
  const [, printed, baseName, change] = VARIANT.exec(line)!;
  const base = must(data.monsters.find((x) => x.name === baseName), n, `unknown Monster ${baseName}`);
  const f: NonNullable<ScenarioMonster['f']> = {};
  const put: Partial<Record<'hp' | 'av' | 'lvl' | 'cv', number | string>> = {};
  for (const [, key, value] of change.matchAll(/\*\*(HP|AV|LVL|CV) ([^*]+)\*\*/g)) {
    const k = key.toLowerCase() as keyof typeof put;
    if (/^\d+$/.test(value)) { put[k] = parseInt(value, 10); continue; }
    f[k] = parseFormula(value, n);
    put[k] = f[k].raw;
  }
  const least = /, rounded down, minimum \*\*(\d+)c\*\*$/.exec(change);
  if (!least || !f.cv || Object.keys(put).length !== 4) return fail(n, `cannot read the changes to ${baseName}: ${change}`);
  f.cv.expr = `max(${least[1]}, ${f.cv.expr})`;
  return { name: singular(printed, n), at: { x: line, n }, where: whereIs(data, n), read: () => ({
    climate: 'scenario', role: base.role, printed, base: base.id, hp: base.hp, av: base.av, lvl: base.lvl, cv: base.cv, ...put, spd: base.spd, sz: base.sz,
    move: base.move, ai: base.ai, attacks: base.attacks, multiAttack: base.multiAttack, abilities: base.abilities, tags: base.tags, f,
  }) };
}

/* ------------------------------------------------------------------ module */

const scenarioMonsters: ExtractModule = {
  name: 'monsters.scenario',
  needs: ['monsters'],
  run(ctx) {
    const data = ctx.use<MonsterData>('monsters');
    const chapter = ctx.sec('10');
    const oddities: Oddity[] = [];
    const tables = subtree(chapter).flatMap((s) => s.body.filter((b): b is TableBlock => b.t === 'table' && b.head.join('|') === STAT_HEADER.join('|')).map((t) => readTable(data, s, t, oddities)));
    const lines = Array.from({ length: chapter.end - chapter.n }, (_, i) => chapter.n + i);
    const oneLine = lines.filter((n) => PROFILE.test(ctx.ms.line(n))).map((n) => readLine(data, n, oddities));
    const variants = lines.filter((n) => VARIANT.test(ctx.ms.line(n))).map((n) => readVariant(data, n));
    const drafts = [...tables, ...oneLine, ...variants].sort((a, b) => a.at.n - b.at.n);

    // A name that the bestiary or another scenario also uses gets its place as a suffix: 'mon.mire-titan-mire-3'.
    const { ids } = data;
    const uses = new Map<string, number>();
    for (const d of drafts) uses.set(slug(d.name), (uses.get(slug(d.name)) ?? 0) + 1);
    const parts: LedgerInput[] = [];
    const all = drafts.map((d): ScenarioMonster => {
      const plainId = `mon.${slug(d.name)}`;
      const taken = data.monsters.some((m) => m.id === plainId) || uses.get(slug(d.name))! > 1;
      const own: Owner = { id: ids.claim(taken ? `${plainId}-${d.where.suffix}` : plainId, d.at.n), ids, ledger: [] };
      const { climate, role, ...body } = d.read(own);
      const mon = entry(ctx, own.id, d.name, d.at, tidy({ climate, role, home: d.where.home, in: d.where.in, ...body, anchor: ctx.at(d.at.n).anchor, kin: kinOf(data.kin, d.name) }));
      parts.push(...ledger('scenario-monster', [mon]), ...own.ledger);
      return mon;
    });
    for (const m of all) if (m.like) {
      const [word] = m.like.of;
      m.like.of = all.filter((x) => x.in === m.in && x !== m && new RegExp(`\\b${word}\\b`).test(x.name)).map((x) => x.id);
      if (!m.like.of.length) fail(m.lines[0], `nobody here is a ${word}`);
    }
    const printed = all.filter((m) => !m.base);
    oddities.push(...oddParts(data.lore, printed, [...data.monsters, ...printed].map((m) => m.name), data.kin));
    const multi = printed.flatMap((m) => (m.multiAttack ? [m.multiAttack.line] : []));
    oddities.push({ line: multi[0], what: `Chapter 10 lists Multi-Attack under Special Abilities (lines ${multi.join(', ')}), and the bestiary lists it under Attacks`, reading: 'It is the same thing in both places.' });
    const untyped = printed.filter((m) => m.tags.every((t) => t === 'living'));
    oddities.push({
      line: untyped[0].lines[0], what: `These combatants of chapter 10 print no creature type of 9.6: ${untyped.map((m) => `${m.name} (${m.lines[0]})`).join(', ')}`,
      reading: 'None is added, so a rule for Beasts, Plants, or another type passes them by. The names of some are those of animals and plants: needs a ruling.',
    });
    for (const m of printed) {
      const same = [...data.monsters, ...printed].filter((x) => x.name === m.name && x.lines[0] < m.lines[0]);
      if (same.length) oddities.push({ line: m.lines[0], what: `${m.name} is also the name of the profile at ${same.map((x) => `line ${x.lines[0]}`).join(' and ')}`, reading: 'Each profile holds in its own place, under its own id.' });
      if (m.f?.hp && !/\bsize\b/.test(m.f.hp.expr)) oddities.push({ line: m.lines[0], what: `The HP of ${m.name} do not grow with Party Size, as those of the other scenario Monsters with a formula do`, reading: 'The formula holds as printed.' });
      if (m.f?.cv && m.f.cv.note === m.f.cv.raw) oddities.push({ line: m.lines[0], what: `The CV of ${m.name} is printed as ${m.f.cv.raw}`, reading: 'Defeating them awards no coins.' });
    }
    const n = (pick: (m: ScenarioMonster) => number): number => printed.reduce((sum, m) => sum + pick(m), 0);
    return {
      files: { 'scenario-monsters.json': all },
      ledger: parts,
      oddities: oddities.sort((a, b) => a.line - b.line),
      data: all,
      counts: {
        'stat rows': expectCount('scenario stat rows', tables.length, 37, chapter.n),
        'one-line profiles': expectCount('one-line profiles', oneLine.length, 10, chapter.n),
        variants: expectCount('changed bestiary profiles', variants.length, 1, chapter.n),
        attacks: n((m) => m.attacks.length), 'Multi-Attack lines': n((m) => (m.multiAttack ? 1 : 0)), 'AI Steps': n((m) => m.ai.length),
        'Target Priorities': n((m) => (m.priority ? 1 : 0)), 'ability bullets': n((m) => m.abilities.length),
      },
    };
  },
};
export default scenarioMonsters;

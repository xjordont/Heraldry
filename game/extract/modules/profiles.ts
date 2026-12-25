// Appendices A and B: the 28 ready-made Heroes, the 5 Monster profiles that hold only there, the two scenarios, the Basic
// Mode variants, and the rules in prose around them.
import type {
  ExampleRow, HeroGen, HeroItem, MonsterAttackGen, MonsterGen, Oddity, PrintedCost, ProfileItem, QuickBlock, QuickRule,
  QuickScenario, RuleGen, Sourced, VariantRow, Versus,
} from '../../src/data/gen.ts';
import type { Block, Ctx, ExtractModule, ListBlock, ListItem, ParaBlock, Section } from '../lib/index.ts';
import {
  entry, entryOf, expectCount, fail, fieldMap, IdSet, isFlavour, labelled, ledger, must, parseDice, parseDmg, parseSize, parseTraits, plain, proseRules, records, slug,
} from '../lib/index.ts';
import type { HeroData } from './heroes.ts';
import type { Names } from './heroes-names.ts';
import { costOfTag, inches, int, SCORES } from './heroes-names.ts';
import type { PowerData } from './powers.ts';

export interface ProfileData { heroes: HeroGen[]; monsters: MonsterGen[]; variants: VariantRow[]; scenarios: QuickScenario[] }

interface Book { ctx: Ctx; names: Names; data: HeroData; powers: PowerData; traits: Sourced[]; rules: RuleGen[]; oddities: Oddity[]; extra: ProfileItem[]; ids: IdSet }

/** Is this paragraph nothing but a title in bold? */
const bold = (b: Block | undefined): boolean => b?.t === 'p' && /^\*\*[^*]+\*\*$/.test(b.x);
const textOf = (b: Block | undefined): string => (b?.t === 'p' ? plain(b.x) : '');
const squash = (x: string): string => plain(x).replace(/\s+/g, ' ').trim();
/** Compares a line of a profile with the full rule. */
function versus(own: string, full: string): Versus {
  const [a, b] = [squash(own), squash(full)];
  return a === b ? 'same' : a.includes(b) ? 'more' : 'own';
}

/** The label of a bullet. In '**2 Basic Venom** **[1 AP]:** ...' the cost has its own bold run. */
function bullet(book: Book, it: ListItem): { name: string; paren?: string; text: string; cost?: PrintedCost } {
  const l = labelled(it.x);
  if (!l) return fail(it.n, 'expected a labelled bullet');
  const apart = l.closed ? null : /^\*\*(\[[^\]]+\]):\*\*\s*([\s\S]*)$/.exec(l.text);
  if (apart) book.oddities.push({ line: it.n, what: `The cost of ${l.name} stands outside the bold label; other profiles print it inside.`, reading: 'It is the cost of the item, as in the other profiles.' });
  else if (!l.closed && l.text) return fail(it.n, 'cannot read a label');
  const tag = apart ? apart[1] : l.tag;
  return { name: l.name, ...(l.paren === undefined ? {} : { paren: l.paren }), text: apart ? apart[2] : l.text, ...costOfTag(tag, it.n) };
}

/** A line of equipment: what it is, how many, and the numbers printed for it. */
function item(book: Book, hero: string, it: ListItem): HeroItem {
  const { ctx, names, traits } = book;
  const b = bullet(book, it);
  if (it.sub.length) fail(it.n, 'an item with a list in it');
  const full = b.paren === undefined ? null : names.find(`${b.name} (${b.paren})`, it.n);
  // A scroll that prints its tradition, its range, and its effect needs no entry in chapter 7.
  const scroll = /^Use with \*\*Read Scroll \[1 AP\]\*\*\. This is an? ([A-Z][a-z]+) scroll: .+ \*\*Effect:\*\* /.exec(b.text);
  if (scroll && !full && !names.find(b.name, it.n)) {
    const kind = slug(scroll[1]);
    const own = entry(ctx, book.ids.claim(`scr.${kind}.basic.${slug(b.name)}`, it.n), b.name, it, { hero, kind: 'scroll', ...(b.cost ? { cost: b.cost } : {}), effect: b.text });
    book.extra.push(own);
    book.oddities.push({ line: it.n, what: `${b.name} is not among the scrolls of 7.15.`, reading: `The profile prints its whole rule, so it is an item of its own (${own.id}), with no Tier and no price.` });
    return { name: b.name, text: b.text, line: it.n, e: own.id, q: 1, ...(b.cost ? { cost: b.cost } : {}) };
  }
  const ref = full ?? names.item(b.name, it.n);
  if (!ref.e) return { name: b.name, text: b.text, line: it.n, e: '', q: 0 };
  const kind = must(names.byId.get(ref.e), it.n, `no item ${ref.e}`).kind;
  const out: HeroItem = {
    name: ref.name, text: b.text, line: it.n, e: ref.e, q: ref.q, ...(ref.qual ? { qual: ref.qual } : {}), ...(b.cost ? { cost: b.cost } : {}),
    ...(b.paren !== undefined && !full ? { note: b.paren } : {}),
  };
  if (kind === 'wpn') {
    // '**1d6 + STR piercing damage** one-handed or **1d8 + STR piercing damage** two-handed', '1d8/1d10 + STR slashing'
    const got = [...b.text.matchAll(/\*\*([^*]+ damage)\*\*/g)].map((m) => m[1]);
    const short = /^(\d+d\d+)(?:\/(\d+d\d+))?( \+ [A-Z]{3} [a-z]+)(?=,|$)/.exec(b.text);
    const dmg = got.length ? got : short ? [short[1] + short[3], ...(short[2] ? [short[2] + short[3]] : [])] : fail(it.n, `no damage for ${ref.name}`);
    if (dmg.length > 2 || (got.length === 2) !== /\*\* one-handed or \*\*/.test(b.text)) fail(it.n, `cannot read the damage of ${ref.name}`);
    out.dmg = parseDmg(dmg[0], ctx.types, it.n);
    if (dmg[1]) out.two = parseDmg(dmg[1], ctx.types, it.n);
    else if (/\*\*, two-handed\b/.test(b.text)) out.hands = 2;
    else if (/\bOne hand\./.test(b.text)) out.hands = 1;
    const known = new Set(traits.map((t) => t.id));
    const terms = [...(b.text.split(/(?<=\*\*)\.(?: |$)/)[0]).matchAll(/\*\*[^*]+\*\*/g)].map((m) => m[0]).filter((x) => !/ damage\*\*$/.test(x));
    const all = terms.length ? parseTraits(terms.join(', '), it.n) : [];
    const quality = ref.qual?.replace(/^.*\./, '');
    out.traits = all.filter((t) => t.t !== quality);
    if (out.traits.some((t) => !known.has(`trait.${t.t}`))) fail(it.n, `unknown trait of ${ref.name}`);
    if (quality && all.length === out.traits.length) fail(it.n, `${ref.name} does not list its quality`);
  } else if (kind === 'arm' || kind === 'shd') {
    const ad = /^(Chest|Shield) \*\*AD (d\d+)\*\*/.exec(b.text) ?? fail(it.n, `no AD for ${ref.name}`);
    if ((ad[1] === 'Chest') !== (kind === 'arm')) fail(it.n, `${ref.name}: ${ad[1]}?`);
    out.ad = parseDice(ad[2], it.n);
    const pen = /\*\*DEX Pen (-?\d+)\*\*/.exec(b.text), max = /\*\*Max Speed (\d+)"\*\*/.exec(b.text);
    if (pen) out.dexPen = parseInt(pen[1], 10);
    if (max) out.maxSpeed = parseInt(max[1], 10);
  }
  const unmet = /Carried only: this Hero does not meet its ([A-Z]{3} Req \d+)\./.exec(b.text);
  if (unmet) out.unmet = unmet[1];
  return out;
}

/** The one entry with this name, or undefined. */
function byName<T extends Sourced>(rows: T[], name: string, line: number): T | undefined {
  const hits = rows.filter((r) => r.name === name);
  if (hits.length > 1) fail(line, `${name} is ${hits.map((h) => h.id).join(' and ')}`);
  return hits[0];
}

/** '**Range:** 24". **Target:** 1 combatant. **Effect:** ... **[Empower 1 NRG]:** ...' against the Power's own fields. */
function powerVersus(text: string, p: PowerData['powers'][number]): Versus {
  const want: [string, string | undefined][] = [
    ['Range', p.range], ['Trigger', p.trigger], ['Target', p.target], ['Area', p.area], ['Effect', p.effect], ['Critical Cast', p.critical], ...p.empower.map((e): [string, string] => [`[Empower ${e.nrg} NRG]`, e.text]),
  ];
  const full = want.flatMap(([k, v]) => (v === undefined ? [] : [`**${k}:** ${v.replace(/\.$/, '')}.`])).join(' ');
  return versus(text, full);
}

/** A bullet of 'Ancestry Traits', 'Background Rule', 'Talents, Powers, and Special Rules', or 'Weapon Trait Rules'. */
function ruleLine(book: Book, h: HeroGen, group: string, it: ListItem): void {
  const { data, powers, traits } = book;
  const b = bullet(book, it);
  const body = [b.text, ...it.sub.flatMap((x) => (x.t === 'ul' ? x.items.map((i) => `- ${i.x}`) : fail(x.n, 'expected a list')))].join('\n');
  const push = (e: string, full: string): void => {
    h.rules.push({ group, name: b.name, text: body, line: it.n, ...(b.cost ? { cost: b.cost } : {}), ...(b.paren === undefined ? {} : { pick: b.paren }), e, vs: versus(body, full) });
  };
  if (group === 'Ancestry Traits') {
    const t = must(byName(data.traits.filter((x) => x.anc === h.anc), b.name, it.n), it.n, `${h.name}: ${b.name} is not a trait of ${h.anc}`);
    const option = b.paren === undefined ? undefined : t.options?.find((o) => o.name === b.paren);
    if (t.options && !option) fail(it.n, `unknown choice for ${t.name}`);
    if (t.types && !t.types.some((x) => x === b.paren)) fail(it.n, `unknown damage type for ${t.name}`);
    // '**Small**' alone has no text of its own.
    if (option) push(option.id, option.effect); else push(t.id, body ? t.effect : '');
  } else if (group === 'Background Rule') {
    const bg = must(data.backgrounds.find((x) => x.id === h.bg), it.n, `no background ${h.bg}`);
    if (b.name !== bg.name + (bg.ruleName ? `, ${bg.ruleName}` : '')) fail(it.n, `${h.name} is a ${bg.name}, and this is the rule of ${b.name}`);
    push(bg.id, bg.ruleName ? labelled(bg.rule!)!.text : bg.rule!);
  } else if (group === 'Weapon Trait Rules') {
    const t = must(byName(traits, b.name, it.n), it.n, `unknown weapon trait ${b.name}`);
    const cells = t.text.split('|').map((x) => x.trim());
    push(t.id, cells[2]);
  } else {
    const cls = must(data.classes.find((c) => c.id === h.cls), it.n, `no class ${h.cls}`);
    const known = powers.powers.filter((p) => p.trad === cls.powers?.trad);
    const p = byName(known, b.name, it.n);
    if (p) {
      if (!b.cost || JSON.stringify([b.cost.ap, b.cost.nrg, b.cost.blood ?? 0, !!b.cost.reaction]) !== JSON.stringify([p.ap, p.nrg, p.blood ?? 0, p.reaction])) fail(it.n, `${b.name} has another cost at line ${p.lines[0]}`);
      h.powers.push({ name: b.name, text: body, line: it.n, cost: b.cost, ids: [p.id], vs: powerVersus(body, p) });
      return;
    }
    if (/^Choose one: /.test(body)) {
      const three = known.filter((x) => x.tier === 0 && x.cls?.includes(h.cls));
      const listed = [...body.matchAll(/(?:^Choose one: |; (?:or )?)\*\*([^*]+)\*\*,/g)].map((m) => m[1]);
      if (listed.join() !== three.map((x) => x.name).join()) fail(it.n, `${b.name}: expected ${three.map((x) => x.name).join(', ')}, and read ${listed.join(', ')}`);
      const { cost } = b;
      if (!cost || three.some((x) => x.ap !== cost.ap || x.nrg !== cost.nrg || x.blood !== cost.blood)) return fail(it.n, `${b.name} has another cost`);
      h.powers.push({ name: b.name, text: body, line: it.n, cost, ids: three.map((x) => x.id) });
      return;
    }
    const t = byName(data.talents.filter((x) => x.cls === null || x.cls === h.cls), b.name, it.n);
    const ability = byName(data.abilities.filter((x) => x.cls.includes(h.cls)), b.name, it.n);
    if (t) return push(t.id, t.effect);
    if (ability) return push(ability.id, ability.effect);
    // 'Blood Price' is a rule of the tradition.
    const rule = book.rules.filter((r) => cls.powers && r.anchor === book.names.traditions.find((x) => x.trad === cls.powers!.trad)?.sec.anchor && r.text.includes(`**${b.name}**`));
    if (rule.length !== 1) fail(it.n, `${h.name}: unknown rule ${b.name}`);
    push(rule[0].id, rule[0].text);
  }
}

const GROUPS = ['Ancestry Traits', 'Background Rule', 'Equipment and Items', 'Talents, Powers, and Special Rules', 'Weapon Trait Rules'];
type Stats = Pick<HeroGen, 'hp' | 'spd' | 'sz' | 'nrg' | 'ab'>;
/** '**HP:** 16 | **Speed:** 5" | ...', and the four ability scores. */
function stats(f: Record<string, string>, speed: string, line: number): Stats {
  const get = (k: string): string => must(f[k], line, `no ${k}`);
  return { hp: int(get('HP'), line), spd: inches(get(speed), line), sz: parseSize(get('Sz'), line), nrg: int(get('NRG'), line), ab: SCORES.map((x) => int(get(x), line)) as HeroGen['ab'] };
}

/** One Hero of B.4. */
function basicHero(book: Book, ids: IdSet, s: Section, roster: Map<string, Record<string, string>>): HeroGen {
  const { ctx, data } = book;
  const [who, line, scores, ...rest] = s.body;
  if (who?.t !== 'p' || line?.t !== 'p' || scores?.t !== 'p') return fail(s.n, `${s.title}: unexpected blocks`);
  const f = { ...fieldMap(who), ...fieldMap(line), ...fieldMap(scores) };
  const get = (k: string): string => must(f[k], who.n, `${s.name} has no ${k}`);
  const row = must(roster.get(s.name), s.n, `${s.name} is not in the Hero Roster`);
  const cls = must(byName(data.classes, get('Class'), who.n), who.n, `unknown class ${f.Class}`);
  const both = get('Ancestry and Background');
  const anc = data.ancestries.find((a) => both.startsWith(`${a.name} `)) ?? fail(who.n, `unknown ancestry: ${both}`);
  const bg = must(byName(data.backgrounds, both.slice(anc.name.length + 1), who.n), who.n, `unknown background: ${both}`);
  if (row.Class !== cls.name || row.Ancestry !== anc.name || row.Background !== bg.name) fail(who.n, `${s.name} differs from the Hero Roster`);
  const senses = f.Senses ?? '';
  if (senses !== (anc.senses ? `${anc.senses} (${anc.dark}")` : '')) fail(line.n, `${s.name}: ${anc.name} has other senses`);
  const coins = /^(\d+)c$/.exec(get('Coins')) ?? fail(line.n, 'cannot read Coins');
  const count = Object.keys(f).length - (f.Senses === undefined ? 0 : 1);
  expectCount('fields of a Hero profile', count, 15, s.n);
  const h: HeroGen = entry(ctx, ids.claim(`hero.basic.${slug(s.name)}`, s.n), s.name, [s.body[0].n, s.end], {
    profile: 'basic' as const, role: row.Role, cls: cls.id, anc: anc.id, bg: bg.id, lvl: int(get('Level'), who.n), ...stats(f, 'SPD', line.n), ad: get('AD'), ap: int(get('AP'), line.n), luck: int(get('Luck'), line.n),
    coins: parseInt(coins[1], 10), senses, items: [], powers: [], rules: [],
  });
  const seen: string[] = [];
  for (let i = 0; i < rest.length; i += 2) {
    const [title, list] = [rest[i], rest[i + 1]];
    if (!bold(title) || list?.t !== 'ul') return fail(rest[i].n, 'expected a title and a list');
    const group = textOf(title);
    if (!GROUPS.includes(group) || seen.includes(group)) fail(title.n, `unexpected group ${group}`);
    seen.push(group);
    for (const it of list.items) if (group === 'Equipment and Items') h.items.push(item(book, h.id, it)); else ruleLine(book, h, group, it);
  }
  // A Hero without a weapon trait has no list of them.
  if (seen.join() !== GROUPS.filter((g) => g !== 'Weapon Trait Rules' || seen.includes(g)).join()) fail(s.n, `${s.name}: groups are missing or out of order`);
  audit(book, h);
  return h;
}

/** What must be true of every Hero of B.4. */
function audit(book: Book, h: HeroGen): void {
  const { data } = book;
  const n = h.lines[0];
  const cls = data.classes.find((c) => c.id === h.cls)!, anc = data.ancestries.find((a) => a.id === h.anc)!;
  const own = h.rules.filter((r) => r.group === 'Ancestry Traits').map((r) => r.e);
  if (own.length !== anc.traits.length || anc.traits.some((t) => !own.some((e) => e === t || e.startsWith(`${t}.`)))) fail(n, `${h.name} does not have the traits of ${anc.name}`);
  expectCount(`${h.name}: Background Rule`, h.rules.filter((r) => r.group === 'Background Rule').length, 1, n);
  const talents = h.rules.flatMap((r) => data.talents.filter((t) => t.id === r.e));
  expectCount(`${h.name}: General Talents`, talents.filter((t) => t.cls === null).length, 1, n);
  expectCount(`${h.name}: Novice Class Talents`, talents.filter((t) => t.cls !== null && t.tier === 'novice').length, 1, n);
  expectCount(`${h.name}: Talents`, talents.length, 2, n);
  expectCount(`${h.name}: choices of Tier 0 Powers`, h.powers.filter((p) => p.ids.length > 1).length, cls.powers ? 1 : 0, n);
}

/** A.3: '**Edric, the Road Captain**' with its stat lines, and then a list. */
function learnHeroes(book: Book, ids: IdSet, top: Section, ap: number): { heroes: HeroGen[]; owned: Set<Block> } {
  const { ctx, data } = book;
  const owned = new Set<Block>();
  const heroes: HeroGen[] = [];
  const lead = top.body.map((b) => (b.t === 'p' ? b.x : '')).join('\n');
  const leaders = [...lead.matchAll(/\b([A-Z][a-z]+) is the [A-Z][A-Za-z ]+(?:'s|') \*\*Party Leader\*\*/g)].map((m) => m[1]);
  for (const s of top.children) {
    const party = /^Party [A-Z]: (.+)$/.exec(s.title);
    if (!party) continue;
    const before = heroes.length;
    for (let i = 0; i < s.body.length; i += 2) {
      const [p, list] = [s.body[i], s.body[i + 1]];
      if (p.t !== 'p' || list?.t !== 'ul') return fail(p.n, 'expected a Hero and a list');
      const m = /^\*\*([^*,]+), ([^*]+)\*\*\n([\s\S]+)$/.exec(p.x.trim()) ?? fail(p.n, 'cannot read the name of a Hero');
      const f = fieldMap({ t: 'p', n: p.n + 1, end: p.end, x: m[3] });
      expectCount('fields of a Hero profile', Object.keys(f).length, 9, p.n);
      const cls = must(byName(data.classes, must(f.Class, p.n, 'no Class'), p.n), p.n, `unknown class ${f.Class}`);
      const h: HeroGen = entry(ctx, ids.claim(`hero.learn.${slug(m[1])}`, p.n), m[1], [p.n, list.end], {
        profile: 'learn' as const, epithet: m[2], party: party[1], ...(leaders.includes(m[1]) ? { leader: true } : {}), cls: cls.id, anc: '', bg: '', lvl: 1, ...stats(f, 'Speed', p.n), ad: '', ap, luck: 0, coins: 0, senses: '',
        items: [], powers: [], rules: [], unprinted: ['anc', 'bg', 'lvl', 'ad', 'luck', 'coins', 'senses'],
      });
      for (const it of list.items) {
        const l = labelled(it.x);
        const t = byName(data.talents.filter((x) => x.cls === cls.id), l?.name ?? '', it.n);
        if (t) h.rules.push({ group: '', name: t.name, text: l!.text, line: it.n, e: t.id, vs: versus(l!.text, t.effect) });
        else h.items.push(item(book, h.id, it));
      }
      heroes.push(h);
      owned.add(p).add(list);
    }
    expectCount(`Heroes in ${party[1]}`, heroes.length - before, 2, s.n);
    expectCount(`Party Leaders in ${party[1]}`, heroes.slice(before).filter((h) => h.leader).length, 1, s.n);
  }
  return { heroes, owned };
}

/** '**Short Sling:** **Ranged 8"**, 1d4 + 1 blunt damage.' */
function attack(ctx: Ctx, id: string, it: ListItem): MonsterAttackGen {
  const l = labelled(it.x);
  const m = /^(?:\*\*Ranged (\d+)"\*\*, )?([^.*]+ damage)\.\s*([\s\S]*)$/.exec(l?.text ?? '');
  if (!l?.closed || !m || it.sub.length) return fail(it.n, 'cannot read an attack');
  return {
    id: `${id}.${slug(l.name)}`, name: l.name, text: it.x, kind: m[1] ? 'ranged' : 'melee', reach: m[1] ? 0 : 1, range: m[1] ? parseInt(m[1], 10) : null,
    dmg: parseDmg(m[2], ctx.types, it.n), extra: m[3], line: it.n,
  };
}

function monster(book: Book, ids: IdSet, climate: 'learn' | 'basic', name: string, at: [number, number], stat: ParaBlock, attacks: ListItem[], abilities: ListItem[]): MonsterGen {
  const f = fieldMap(stat);
  const get = (k: string): string => must(f[k], stat.n, `${name} has no ${k}`);
  expectCount('fields of a Monster profile', Object.keys(f).length, 6, stat.n);
  const id = ids.claim(`mon.${climate}.${slug(name)}`, at[0]);
  const cv = /^(\d+)c$/.exec(get('CV')) ?? fail(stat.n, 'cannot read CV');
  return entry(book.ctx, id, name, at, {
    climate, role: '', hp: int(get('HP'), stat.n), av: int(get('AV'), stat.n), spd: inches(get('SPD'), stat.n), lvl: int(get('LVL'), stat.n), cv: parseInt(cv[1], 10), sz: parseSize(get('Sz'), stat.n),
    ai: [], attacks: attacks.map((it) => attack(book.ctx, id, it)),
    abilities: abilities.map((it): MonsterGen['abilities'][number] => {
      const l = labelled(it.x);
      if (!l?.closed || l.tag || l.paren !== undefined || it.sub.length) return fail(it.n, 'cannot read an ability');
      const sa = book.names.sa(l.name);
      return { id: ids.claim(`${id}.${slug(l.name)}`, it.n), name: l.name, ...(sa ? { sa } : {}), text: it.x, line: it.n };
    }),
  });
}

/** The labelled blocks of A.4 or B.6. */
function quickScenario(book: Book, ids: IdSet, climate: 'learn' | 'basic', s: Section, monsters: MonsterGen[]): { scenario: QuickScenario; rules: QuickRule[] } {
  const { ctx } = book;
  const name = must(/^[A-Z][a-z]+ Scenario: (.+)$/.exec(s.name), s.n, `not a scenario: ${s.name}`)[1];
  const id = ids.claim(`scn.${climate}-1`, s.n);
  const rules: QuickRule[] = [];
  const blocks: QuickBlock[] = [];
  const add = (label: string, text: string, a: number, b: number): void => {
    const rule = entry(ctx, ids.claim(`${id}.${slug(label)}`, a), label, [a, b], { scenario: id, effect: text });
    rules.push(rule);
    blocks.push({ label, text, line: a, end: b, rule: rule.id });
  };
  s.body.forEach((b, i) => {
    const next = s.body[i + 1];
    if (b.t === 'p' && isFlavour(b.x)) return;
    if (bold(b)) { if (next?.t === 'ul') add(textOf(b), next.items.map((x) => `- ${x.x}`).join('\n'), b.n, next.end); return; }
    if (b.t === 'ul' && bold(s.body[i - 1])) return;
    if (b.t !== 'p') return fail(b.n, `${s.title}: unexpected block`);
    const l = labelled(b.x);
    if (!l?.closed || !l.text) return fail(b.n, `${s.title}: unexpected paragraph`);
    add(l.name, l.text, b.n, b.end);
  });
  const all = plain(blocks.map((b) => b.text).join('\n'));
  const limit = blocks.find((b) => b.label === 'Round Limit');
  const rounds = [...(limit ? plain(limit.text) : all).matchAll(limit ? /^(\d+) rounds\.$/g : /end of Round (\d+)/g)].map((m) => m[1]);
  if (new Set(rounds).size !== 1) fail(s.n, `${name}: how many rounds?`);
  const field = /(\d+)"×(\d+)"/.exec(blocks.find((b) => b.label === 'Battlefield')?.text ?? book.ctx.sec(s.num!.replace(/\.\d+$/, '.1')).body.map((b) => (b.t === 'table' ? b.rows.map((r) => r.cells.join(' ')).join('\n') : '')).join('\n')) ?? fail(s.n, `${name}: how large?`);
  // Profiles that the scenario places by name: '**4 Goblins**', '**4 Dire Wolves**'.
  const placed = monsters.filter((m) => m.climate === climate && new RegExp(String.raw`\b\d+ ${m.name.replace(/f$/, '(?:f|ves)')}s?\b`).test(all)).map((m) => m.id);
  if (!placed.length) fail(s.n, `${name} places no Monster`);
  const scenario: QuickScenario = entry(ctx, id, name, [s.body[0].n, s.end], { climate, n: 1, intro: false, blocks, monsters: placed, rounds: parseInt(rounds[0], 10), size: [parseInt(field[1], 10), parseInt(field[2], 10)] as [number, number] });
  return { scenario, rules };
}

/** Titled paragraphs, some with a list of steps under them. */
function replayVariants(ctx: Ctx, ids: IdSet, s: Section): { rows: VariantRow[]; owned: Set<Block> } {
  const rows: VariantRow[] = [];
  const owned = new Set<Block>();
  s.body.forEach((b, i) => {
    if (b.t === 'ul') { if (!owned.has(b)) fail(b.n, 'a list without a title'); return; }
    const l = b.t === 'p' ? labelled(b.x) : null;
    if (!l?.closed) { if (i) fail(b.n, 'expected a variant'); return; }
    const list = s.body[i + 1]?.t === 'ul' ? s.body[i + 1] as ListBlock : undefined;
    const steps = (list?.items ?? []).map((it) => {
      const m = /^\*\*([^*[]+?)?\s*(\[[^\]]+\])?(?:, ([^*]+?))?:\*\*\s*([\s\S]+)$/.exec(it.x);
      if (!m) return { text: it.x, line: it.n };
      const label = [m[1], m[3]].filter((x) => x !== undefined).join(', ');
      return { label, ...costOfTag(m[2], it.n), text: m[4], line: it.n };
    });
    owned.add(b);
    if (list) owned.add(list);
    rows.push(entry(ctx, ids.claim(`variant.${slug(l.name)}`, b.n), l.name, [b.n, list?.end ?? b.end], { effect: l.text, steps }));
  });
  expectCount('Basic Mode variants', rows.length, 9, s.n);
  return { rows, owned };
}

const profiles: ExtractModule = {
  name: 'profiles',
  needs: ['heroes-names', 'heroes', 'powers', 'traits'],
  run(ctx) {
    const names = ctx.use<Names>('heroes-names');
    const data = ctx.use<HeroData>('heroes');
    const powers = ctx.use<PowerData>('powers');
    const oddities: Oddity[] = [];
    // The rules of 8.4 to 8.7, for a profile that names one ('Blood Price').
    const traditions = names.traditions.flatMap((t) => proseRules(ctx, t.sec, { skip: (s) => s !== t.sec }));
    const book: Book = { ctx, names, data, powers, traits: ctx.use<Sourced[]>('traits'), rules: traditions, oddities, extra: [], ids: new IdSet() };
    const { ids } = book;
    const [a, b] = [ctx.sec('A'), ctx.sec('B')];

    const refresh = must(ctx.sec('A.6').body.map((x) => (x.t === 'p' ? /all Heroes refresh to \*\*(\d+) AP\*\*/.exec(x.x) : null)).find((m) => m), ctx.sec('A.6').n, 'no AP for the Heroes of Appendix A');
    const learn = learnHeroes(book, ids, ctx.sec('A.3'), parseInt(refresh[1], 10));
    const pack = must(ctx.sec('A.3').children.find((s) => /^Neutral Monsters: /.test(s.title)), ctx.sec('A.3').n, 'no Monsters in A.3');
    const [, stat, list] = pack.body;
    const head = /^\*\*([^*]+)\*\*\n([\s\S]+)$/.exec(stat?.t === 'p' ? stat.x.trim() : '');
    if (pack.body.length !== 3 || stat?.t !== 'p' || list?.t !== 'ul' || !head) return fail(pack.n, 'cannot read the Monsters of A.3');
    const first = list.items.filter((it) => /^[^.]* damage\./.test(labelled(it.x)?.text ?? ''));
    const monsters = [monster(book, ids, 'learn', head[1], [stat.n, list.end], { ...stat, n: stat.n + 1, x: head[2] }, first, list.items.filter((it) => !first.includes(it)))];

    const cast = ctx.sec('B.4');
    const table = records(must(cast.body.find((x) => x.t === 'table'), cast.n, 'no Hero Roster') as Extract<Block, { t: 'table' }>, ['Hero', 'Class', 'Ancestry', 'Background', 'Role']);
    const roster = new Map(table.map((r) => [plain(r.cell.Hero), Object.fromEntries(Object.entries(r.cell).map(([k, v]) => [k, plain(v)]))]));
    const basic = cast.children.map((s) => basicHero(book, ids, s, roster));
    expectCount('Heroes in the Hero Roster', roster.size, 24, cast.n);
    expectCount('Basic Mode Heroes', basic.length, 24, cast.n);
    expectCount('Learn to Play Heroes', learn.heroes.length, 4, a.n);
    names.finish();
    const heroes = [...learn.heroes, ...basic];

    for (const s of ctx.sec('B.5').children) {
      const [line, t1, attacks, t2, abilities, ...more] = s.body;
      if (more.length || line?.t !== 'p' || !bold(t1) || textOf(t1) !== 'Attacks' || attacks?.t !== 'ul' || !bold(t2) || textOf(t2) !== 'Special Abilities' || abilities?.t !== 'ul') return fail(s.n, `${s.title}: unexpected blocks`);
      const name = must(/^Basic Mode (.+)$/.exec(s.name), s.n, `not a Basic Mode Monster: ${s.name}`)[1];
      monsters.push(monster(book, ids, 'basic', name, [line.n, s.end], line, attacks.items, abilities.items));
    }
    expectCount('Monster profiles', monsters.length, 5, b.n);

    const quick = [quickScenario(book, ids, 'learn', ctx.sec('A.4'), monsters), quickScenario(book, ids, 'basic', ctx.sec('B.6'), monsters)];
    const variants = replayVariants(ctx, ids, ctx.sec('B.7'));
    // A.8 ends with two titled examples, and A.11 is one long example.
    const short = ctx.sec('A.8').body.filter((x): x is ParaBlock => x.t === 'p' && / Example$/.test(labelled(x.x)?.name ?? ''));
    const sample = ctx.sec('A.11');
    const examples: ExampleRow[] = [
      ...short.map((x) => { const { name } = labelled(x.x)!; return entry(ctx, ids.claim(`example.a-8.${slug(name)}`, x.n), name, x, {}); }),
      entryOf(ctx, ids.claim('example.a-11', sample.n), sample.name, sample.body.map((x): [number, number] => [x.n, x.end]), {}),
      ...sample.children.map((s) => {
        const round = /^Round (\d+)$/.exec(s.title);
        return entry(ctx, ids.claim(`example.a-11.${slug(s.title)}`, s.n), s.title, [s.body[0].n, s.end], round ? { round: parseInt(round[1], 10) } : {});
      }),
    ];

    const taken = new Set<Section>([ctx.sec('A.4'), sample, ...cast.children, ...ctx.sec('B.5').children, ctx.sec('B.6')]);
    const owned = new Set<Block>([...learn.owned, stat, list, ...short, ...variants.owned]);
    const rules = [a, b].flatMap((s) => proseRules(ctx, s, { skip: (x) => taken.has(x), owned: (x) => owned.has(x) }));
    const result: ProfileData = { heroes, monsters, variants: variants.rows, scenarios: quick.map((q) => q.scenario) };
    const quickRules = quick.flatMap((q) => q.rules);
    return {
      files: {
        'heroes.json': heroes, 'profile-items.json': book.extra, 'profiles.json': monsters, 'variants.json': variants.rows, 'quickplay.json': result.scenarios, 'quickplay-rules.json': quickRules, 'worked-example.json': examples,
      },
      ledger: [
        ...ledger('hero', heroes), ...ledger('profile-item', book.extra), ...ledger('monster-profile', monsters), ...ledger('basic-variant', variants.rows), ...ledger('scenario', result.scenarios), ...ledger('scenario-rule', quickRules), ...ledger('example', examples),
      ],
      rules, oddities, data: result,
      counts: { Heroes: heroes.length, 'Monster profiles': monsters.length, variants: variants.rows.length, scenarios: quick.length, rules: rules.length },
    };
  },
};
export default profiles;

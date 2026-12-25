// Mundane equipment: weapons (7.8, 7.9), Chest armour (7.10), Item Qualities (7.11), shields (7.12), and adventuring gear
// (7.16), with the rules of 7.2 that classify them, and the prose of the whole chapter.
import type { Armour, DiceExpr, Gear, Oddity, Placed, Quality, Req, Shield, Trait, TraitRef, Weapon } from '../../src/data/gen.ts';
import {
  boldTerms, child, entry, expectCount, fail, IdSet, labelled, ledger, must, num, onlyTable, parseDice, parseDmg, parseReq, parseTraits,
  parseWeaponDamage, plain, proseRules, records, slug, titleSlug,
} from '../lib/index.ts';
import type { Block, Ctx, ExtractModule, ListItem, Section } from '../lib/index.ts';

/* ----------------------------------------------------------- cells and names */

/** 'Gambeson (Padded)' is { name: 'Gambeson', paren: 'Padded' }. */
export function splitName(printed: string): { name: string; paren?: string } {
  const m = /^(.+?)\s*\(([^()]+)\)$/.exec(plain(printed).trim());
  return m ? { name: m[1], paren: m[2] } : { name: plain(printed).trim() };
}

export interface AdAv { ad: DiceExpr | null; av: number; only?: string; kind?: 'chest' | 'shield' }
/** 'd6', '+1 AV', 'd12+5', '+6', '**Shield:** d4 AD, +1 AV', '**Shield:** d4 AD against melee attacks only', or '-'. */
export function parseAdAv(cell: string, line: number): AdAv {
  const out: AdAv = { ad: null, av: 0 };
  let x = plain(cell).trim();
  const kind = /^(Chest|Shield):\s*/.exec(x);
  if (kind) { out.kind = kind[1].toLowerCase() as 'chest' | 'shield'; x = x.slice(kind[0].length); }
  if (x === '-') return out;
  for (const part of x.split(/,\s*/)) {
    const ad = /^(\d*d\d+(?:\+\d+)?)(?: AD)?(?: (against .+ only))?$/.exec(part);
    const av = /^\+(\d+)(?: AV)?$/.exec(part);
    if (ad && !out.ad) { out.ad = parseDice(ad[1], line); if (ad[2]) out.only = ad[2]; }
    else if (av && !out.av) out.av = parseInt(av[1], 10);
    else fail(line, `cannot read AD/AV: ${cell}`);
  }
  return out;
}

/** Range, area, and self-only wording that opens an effect. */
export function placed(effect: string): Placed {
  const x = plain(effect);
  const thrown = /^Thrown (\d+)" \(Aura \d+"\):/.exec(x);
  const range = /^Range (\d+)"\. /.exec(x);
  const area = /(?:Aura|Cone|Line) \d+"|\d+"×\d+"/.exec(x);
  const r = thrown ?? range;
  return { ...(r ? { rangeIn: parseInt(r[1], 10) } : {}), ...(thrown ? { thrown: true } : {}), ...(/^Self only\. /.test(x) ? { self: true } : {}), ...(area ? { area: area[0] } : {}) };
}

/** A rule cell: '-' is no rule. */
export const ruleCell = (cell: string): string | undefined => (cell.trim() === '-' ? undefined : cell);
/** Names in bold lists such as '**Club, Net,** and **Weighted Cord**'. */
const boldNames = (md: string): string[] => boldTerms(md).flatMap((t) => t.split(',')).map((t) => t.trim()).filter(Boolean);

/* --------------------------------------------------------------- rules of 7.2 */

/** The bullet of a section's lists that starts with this bold label. */
function bullet(items: ListItem[], label: string, line: number): ListItem {
  const hit = items.filter((i) => labelled(i.x)?.name === label);
  if (hit.length !== 1) fail(line, `${hit.length} bullets are labelled ${label}`);
  return hit[0];
}
/** Every bullet of a section's own body. */
export const bullets = (s: Section): ListItem[] => s.body.flatMap((b) => (b.t === 'ul' ? b.items : []));
/** The first match of a pattern in a bullet of a section: the match, and the bullet's line. */
export function findRule(s: Section, re: RegExp): { m: RegExpExecArray; n: number } {
  const hits = bullets(s).flatMap((i) => { const m = re.exec(i.x); return m ? [{ m, n: i.n }] : []; });
  if (hits.length !== 1) fail(s.n, `${s.title}: ${hits.length} bullets match ${String(re)}`);
  return hits[0];
}

export interface ItemRules {
  /** Equipment types, lower case: 'chest', 'head', ... */
  slots: Set<string>;
  /** Kind of item, singular and lower case, to its equipment type: 'cloak' to 'back'. */
  slotOf: Map<string, string>;
  /** Hands that a shield or another one-handed held item takes. */
  held: 1;
  /** Chest armour that counts as metal, by name, and the words that make a named Chest item metal. */
  metalChest: string[];
  metalWords: string[];
  /** Weapons that do not count as metal. */
  notMetal: string[];
  metalQualities: string[];
  plainQualities: string[];
  /** Mundane items that using expends. */
  expended: string[];
  /** Inches that a Thrown weapon without a printed range reaches. */
  thrown: number;
  /** Other names for a mundane weapon in 7.17: 'Maul' for one War Maul, 'Dual Daggers' for two Daggers. */
  alias: Map<string, { name: string; n: number }>;
}

const NUMBERS: Record<string, number> = { one: 1, two: 2 };
export const wordNumber = (word: string, line: number): number => must(NUMBERS[word], line, `unknown number: ${word}`);
/** 'Cloaks' to 'cloak', the form of the keys of `slotOf`. */
export const single = (x: string): string => x.toLowerCase().replace(/(ch|sh|x)es$/, '$1').replace(/s$/, '');

function readRules(ctx: Ctx, traits: Trait[]): ItemRules {
  const s = ctx.sec('7.2');
  const list = bullets(s);
  const types = findRule(s, /one of these equipment types only: \*\*([^*]+)\*\*/);
  const slots = new Set(types.m[1].split(/,\s*/).map((x) => x.toLowerCase()));
  expectCount('equipment types', slots.size, 9, types.n);
  const slotOf = new Map<string, string>();
  const mapping = bullet(list, 'Type mapping', s.n);
  for (const t of boldTerms(mapping.x).slice(1)) {
    const m = /^(.+) = ([A-Z][a-z]+)$/.exec(t);
    if (!m || !slots.has(m[2].toLowerCase())) fail(mapping.n, `cannot read type mapping: ${t}`);
    for (const k of m[1].split(' / ')) slotOf.set(single(k), m[2].toLowerCase());
  }
  const held = findRule(s, /one-handed weapon, shield, .* uses \*\*(\d) hand\*\*/);
  if (held.m[1] !== '1') fail(held.n, 'a shield no longer takes one hand');

  const metal = bullet(list, 'Metal equipment', s.n);
  const kinds = metal.sub.flatMap((b) => (b.t === 'ul' ? b.items : []));
  const chest = labelled(bullet(kinds, 'Chest armour', metal.n).x)!.text;
  const words = must(/identifies it as (.+), or another form of metal armour/.exec(chest), metal.n, 'no words for metal armour')[1].split(/,\s*/);
  // 'half plate' and 'full plate' are two forms of one thing, so their shared noun stands for the group: 'Stormwrack Plate'.
  const nouns = words.map((w) => w.split(' ')).filter((w) => w.length > 1).map((w) => w[w.length - 1]);
  const shared = nouns.filter((w, i) => nouns.indexOf(w) !== i);
  const weapons = labelled(bullet(kinds, 'Weapons', metal.n).x)!.text;
  const except = must(/^Every weapon except (.+?)\. /.exec(weapons), metal.n, 'no list of weapons that are not metal')[1];
  const qualities = labelled(bullet(kinds, 'Qualities', metal.n).x)!.text;
  const [, yes, no] = must(/^(.+) are metal qualities and make an item metal\. (.+) are not metal by themselves\.$/.exec(qualities), metal.n, 'no list of metal qualities');

  const expended = boldNames(findRule(s, /^\*\*Consumables:\*\* (Potions, poisons, scrolls, and .+?) are expended when used/).m[1]);
  const thrown = must(traits.find((t) => t.id === 'trait.thrown'), s.n, 'no Thrown trait');
  const reach = must(/ranged attack out to \*\*(\d+)"\*\*/.exec(thrown.text), thrown.lines[0], 'the Thrown trait prints no range');

  const names = ctx.sec('7.17.2');
  const alias = new Map<string, { name: string; n: number }>();
  for (const b of names.body) if (b.t === 'p') for (const m of b.x.matchAll(/\*\*([^*]+)\*\* means (?:([a-z]+) )?\*\*([^*]+)\*\*/g)) {
    alias.set(m[1], m[2] ? { name: m[3].replace(/s$/, ''), n: wordNumber(m[2], b.n) } : { name: m[3], n: 1 });
  }
  expectCount('other names for mundane weapons', alias.size, 2, names.n);
  return {
    slots, slotOf, held: 1, metalChest: boldNames(chest), metalWords: [...words, ...shared], notMetal: boldNames(except),
    metalQualities: boldNames(yes), plainQualities: boldNames(no), expended, thrown: parseInt(reach[1], 10), alias,
  };
}

/* -------------------------------------------------------------------- tables */

/** Checks that every trait of a profile is a trait of 7.7. */
export function knownTraits(refs: TraitRef[], traits: Trait[], line: number): TraitRef[] {
  for (const r of refs) if (!traits.some((t) => t.id === `trait.${r.t}` || t.id === `mat.${r.t}`)) fail(line, `unknown weapon trait: ${r.t}`);
  return refs;
}
/** Range of a weapon: the printed one, or the usual range of a Thrown weapon. */
export const rangeOf = (printed: number | null, traits: TraitRef[], rules: ItemRules): number | null =>
  printed ?? (traits.some((t) => t.t === 'thrown') ? rules.thrown : null);

function readWeapons(ctx: Ctx, rules: ItemRules, traits: Trait[], ids: IdSet, num_: '7.8' | '7.9'): Weapon[] {
  const s = ctx.sec(num_);
  const t = onlyTable(s);
  const ranged = num_ === '7.9';
  const head = ['Weapon', 'Cost (c)', 'Hands', ...(ranged ? ['Range'] : []), 'STR Req', 'DEX Req', 'Damage', 'Traits'];
  return records(t, head).map(({ n, cell }): Weapon => {
    const { name, paren } = splitName(cell.Weapon);
    if (paren !== undefined && !/^\d+$/.test(paren)) fail(n, `cannot read weapon name: ${cell.Weapon}`);
    const damage = parseWeaponDamage(cell.Damage, ctx.types, n);
    const refs = knownTraits(parseTraits(cell.Traits, n), traits, n);
    const versatile = refs.some((r) => r.t === 'versatile');
    if (!/^(?:1|2|1\/2)$/.test(cell.Hands)) fail(n, `cannot read Hands: ${cell.Hands}`);
    if ((cell.Hands === '1/2') !== versatile || !!damage?.two !== versatile) fail(n, `${name}: Hands, damage, and Versatile do not agree`);
    if (ranged && cell.Range === '-') fail(n, `${name} has no range`);
    // A paragraph of the section that opens with the weapon's name holds a rule for it.
    const rule = s.body.find((b) => b.t === 'p' && labelled(b.x)?.name === name);
    return entry(ctx, ids.claim(`wpn.${slug(name)}`, n), name, { n }, {
      table: ranged ? 'ranged' as const : 'melee' as const, cost: num(cell['Cost (c)'], n), hands: cell.Hands === '2' ? 2 as const : 1 as const,
      req: scores({ STR: cell['STR Req'], DEX: cell['DEX Req'] }, n), range: rangeOf(ranged ? num(cell.Range, n) : null, refs, rules),
      dmg: damage?.dmg ?? [], ...(damage?.two ? { two: damage.two } : {}), ...(damage?.choice ? { choice: damage.choice } : {}), traits: refs,
      ...(paren ? { qty: parseInt(paren, 10) } : {}), metal: !rules.notMetal.includes(name), ...(rule?.t === 'p' ? { rule: rule.x } : {}),
    });
  });
}

/** Requirement columns, one for each ability score. */
export function scores(cells: Record<string, string>, line: number): Req {
  return parseReq(Object.entries(cells).filter(([, v]) => v.trim() !== '-').map(([k, v]) => `${k} ${plain(v)}`).join(', '), line);
}

const WEARABLE = ['Cost (c)', 'AD', 'STR Req', 'DEX Pen', 'Max Speed', 'Rule'];
/** The columns that Chest armour and shields share. */
function wearable(cell: Record<string, string>, n: number): Pick<Armour, 'cost' | 'ad' | 'av' | 'only' | 'req' | 'dexPen' | 'maxSpeed' | 'rule'> {
  const { ad, av, only } = parseAdAv(cell.AD, n);
  const rule = ruleCell(cell.Rule);
  return {
    cost: num(cell['Cost (c)'], n), ad, av, ...(only ? { only } : {}), req: scores({ STR: cell['STR Req'] }, n),
    dexPen: num(cell['DEX Pen'], n) ?? 0, maxSpeed: num(cell['Max Speed'], n), ...(rule ? { rule } : {}),
  };
}

function readArmour(ctx: Ctx, rules: ItemRules): Armour[] {
  const t = onlyTable(ctx.sec('7.10'));
  const ids = new IdSet();
  return records(t, ['Armour', ...WEARABLE]).map(({ n, cell }) => {
    const { name, paren } = splitName(cell.Armour);
    return entry(ctx, ids.claim(`arm.${slug(name)}`, n), name, { n }, { ...(paren ? { aka: paren } : {}), ...wearable(cell, n), metal: rules.metalChest.includes(name) });
  });
}

/** A shield whose entry says that it does not count as metal. */
export const saysNonMetal = (text: string): boolean => /\bnon-metal\b/.test(text);

/** Shields, and an attack profile for each one that is also a weapon. */
function readShields(ctx: Ctx, rules: ItemRules, traits: Trait[], ids: IdSet): { shields: Shield[]; weapons: Weapon[] } {
  const t = onlyTable(ctx.sec('7.12'));
  const own = new IdSet();
  const weapons: Weapon[] = [];
  const shields = records(t, ['Shield', ...WEARABLE]).map(({ n, cell }): Shield => {
    const { name, paren } = splitName(cell.Shield);
    const base = wearable(cell, n);
    const id = own.claim(`shd.${slug(name)}`, n);
    const metal = !saysNonMetal(cell.Rule);
    const m = /It is also a (\*\*[^.]+\*\*) melee weapon that deals \*\*(.+?)\*\* damage\./.exec(cell.Rule);
    if (m) {
      weapons.push(entry(ctx, ids.claim(`wpn.${slug(name)}`, n), name, { n }, {
        table: 'shield' as const, of: id, cost: null, hands: rules.held, req: base.req, range: null, dmg: parseDmg(`${m[2]} damage`, ctx.types, n),
        traits: knownTraits(parseTraits(m[1], n), traits, n), metal,
      }));
    }
    return entry(ctx, id, name, { n }, { ...(paren ? { aka: paren } : {}), hands: rules.held, ...base, metal, ...(m ? { weapon: weapons[weapons.length - 1].id } : {}) });
  });
  return { shields, weapons };
}

function readQualities(ctx: Ctx, rules: ItemRules, traits: Trait[]): Quality[] {
  const ids = new IdSet();
  const read = (heading: string, of: 'weapon' | 'armour'): Quality[] => records(onlyTable(child(ctx.sec('7.11'), heading)), ['Quality', 'Rule']).map(({ n, cell }) => {
    const name = plain(cell.Quality);
    const plus = /^Enchanted \+(\d)$/.exec(name);
    const group = plus ? 'Enchanted' : name;
    const metal = rules.metalQualities.includes(group);
    if (metal === rules.plainQualities.includes(group)) fail(n, `does ${name} make an item metal?`);
    const base = { of, ...(plus ? { plus: parseInt(plus[1], 10) } : {}), metal };
    if (of === 'weapon') {
      const grant = /^This weapon gains the \*\*([^*]+)\*\* trait\.$/.exec(cell.Rule);
      const trait = grant ? must(traits.find((t) => t.group === 'material' && t.name === grant[1]), n, `unknown trait ${grant[1]}`).id : undefined;
      if (!!trait === !!plus) fail(n, `${name}: expected a trait or a damage bonus`);
      return entry(ctx, ids.claim(`qual.w.${slug(name)}`, n), name, { n }, { ...base, ...(trait ? { grantsTrait: trait } : {}) });
    }
    // '**Metal only. Chest:** ... **Metal only. Shield:** ...', '**Chest or Shield:** ...', '**Chest only:** ...'
    const use: { chest?: string; shield?: string } = {};
    const parts = [...cell.Rule.matchAll(/\*\*(Metal only\. )?(Chest or Shield|Chest only|Chest|Shield):\*\* (.+?)(?= \*\*(?:Metal only\. )?(?:Chest|Shield)[a-zA-Z ]*:\*\*|$)/g)];
    if (parts.map((p) => p[0]).join(' ') !== cell.Rule) fail(n, `cannot read what ${name} applies to`);
    for (const [, , who, text] of parts) {
      if (who.startsWith('Chest')) use.chest = text;
      if (who.endsWith('Shield')) use.shield = text;
    }
    const metalOnly = parts.map((p) => !!p[1]);
    if (new Set(metalOnly).size !== 1) fail(n, `${name} is only partly limited to metal`);
    return entry(ctx, ids.claim(`qual.a.${slug(name)}`, n), name, { n }, { ...base, ...use, ...(metalOnly[0] ? { metalOnly: true } : {}) });
  });
  return [...read('Weapon Qualities', 'weapon'), ...read('Armour and Shield Qualities', 'armour')];
}

function readGear(ctx: Ctx, rules: ItemRules, ids: IdSet): { gear: Gear[]; weapons: Weapon[] } {
  const t = onlyTable(ctx.sec('7.16'));
  const own = new IdSet();
  const weapons: Weapon[] = [];
  const gear = records(t, ['Item', 'Cost (c)', 'In-Game Effect']).map(({ n, cell }): Gear => {
    const { name, paren } = splitName(cell.Item);
    const effect = cell['In-Game Effect'];
    const id = own.claim(`gear.${titleSlug(cell.Item)}`, n);
    // Only a cost that opens the entry is the cost of using it. Others belong to a part of the effect.
    const use = /^(Consumable\. )?\*\*(Interact )?\[(\d+) AP\]:\*\*/.exec(effect);
    const blow = /functions as a (one|two)-handed melee weapon that deals (\S+ \([A-Za-z]+\)) damage\./.exec(effect);
    if (blow) {
      weapons.push(entry(ctx, ids.claim(`wpn.${slug(name)}`, n), name, { n }, {
        table: 'gear' as const, of: id, cost: num(cell['Cost (c)'], n), hands: wordNumber(blow[1], n) as 1 | 2, req: {}, range: null,
        dmg: must(parseWeaponDamage(blow[2], ctx.types, n), n, 'no damage').dmg, traits: [], metal: !rules.notMetal.includes(name),
      }));
    }
    const slot = rules.slotOf.get(single(name));
    return entry(ctx, id, name, { n }, {
      ...(paren && !/^\d+$/.test(paren) ? { aka: paren } : {}), cost: num(cell['Cost (c)'], n), ...(use ? { ap: parseInt(use[3], 10) } : {}), ...(use?.[2] ? { interact: true } : {}),
      ...(paren && /^\d+$/.test(paren) ? { qty: parseInt(paren, 10) } : {}), ...(use?.[1] || rules.expended.includes(name) ? { consumable: true } : {}),
      ...(slot ? { slot } : {}), ...placed(effect), ...(blow ? { weapon: weapons[weapons.length - 1].id } : {}), effect,
    });
  });
  for (const x of rules.expended) if (!gear.some((g) => g.name === x)) fail(t.n, `${x} is expended when used, but is not in the table`);
  return { gear, weapons };
}

/* ---------------------------------------------------------------- the module */

type Base = { weapon: Weapon; armour: Armour; shield: Shield };
export interface EquipmentData {
  rules: ItemRules;
  traits: Trait[];
  /** Mundane weapons, and the profiles of shields and gear that are also weapons. */
  weapons: Weapon[];
  armours: Armour[];
  shields: Shield[];
  qualities: Quality[];
  gear: Gear[];
  /** Mundane item by its printed name, with or without its parentheses, or by another name for it. Throws if there is none. */
  base<K extends keyof Base>(kind: K, name: string, line: number): Base[K];
  /** Mundane item that the last words of a name identify: 'Seeker Longbow'. The longest name wins. Null if none does. */
  baseIn<K extends keyof Base>(kind: K, name: string): Base[K] | null;
  /** Quality and mundane item: 'Cold Iron War Pick', 'Enchanted +1 Dagger'. Null if the name does not open with a quality. */
  enhanced<K extends keyof Base>(kind: K, name: string, line: number): { quality: Quality; base: Base[K] } | null;
}

function makeData(parts: Omit<EquipmentData, 'base' | 'baseIn' | 'enhanced'>): EquipmentData {
  const mundane = { weapon: parts.weapons.filter((w) => !w.of), armour: parts.armours, shield: parts.shields };
  const find = <K extends keyof Base>(kind: K, name: string): Base[K] | null => {
    const want = parts.rules.alias.get(name)?.name ?? name;
    const hit = (mundane[kind] as Base[K][]).filter((x) => x.name === want || ('aka' in x && (x.aka === want || `${x.name} (${x.aka})` === want)));
    return hit.length === 1 ? hit[0] : null;
  };
  const data: EquipmentData = {
    ...parts,
    base: (kind, name, line) => find(kind, name) ?? fail(line, `unknown ${kind}: ${name}`),
    baseIn: (kind, name) => {
      const words = name.split(' ');
      for (let i = 0; i < words.length; i++) { const hit = find(kind, words.slice(i).join(' ')); if (hit) return hit; }
      return null;
    },
    enhanced: (kind, name, line) => {
      const q = parts.qualities.filter((x) => x.of === (kind === 'weapon' ? 'weapon' : 'armour') && name.startsWith(`${x.name} `));
      if (q.length > 1) fail(line, `${name} opens with several qualities`);
      return q.length ? { quality: q[0], base: data.base(kind, name.slice(q[0].name.length + 1), line) } : null;
    },
  };
  return data;
}

/** Catalogue tables, whose rows are entries of their own. The Enhanced and Treasure Tables are rules: one entry for each table. */
function owned(b: Block, s: Section): boolean {
  const under = (n: string): boolean => { for (let p: Section | null = s; p; p = p.parent) if (p.num === n) return true; return false; };
  return b.t === 'table' && ['7.7', '7.8', '7.9', '7.10', '7.11', '7.12', '7.13', '7.14', '7.15', '7.16', '7.17'].some(under) && !/ Enhanced [A-Z][a-z]+ Table$/.test(splitName(s.name).name);
}

const equipment: ExtractModule = {
  name: 'equipment',
  needs: ['traits'],
  run(ctx) {
    const traits = ctx.use<Trait[]>('traits');
    const rules = readRules(ctx, traits);
    const ids = new IdSet();
    const melee = readWeapons(ctx, rules, traits, ids, '7.8');
    const ranged = readWeapons(ctx, rules, traits, ids, '7.9');
    const armours = readArmour(ctx, rules);
    const { shields, weapons: shieldWeapons } = readShields(ctx, rules, traits, ids);
    const qualities = readQualities(ctx, rules, traits);
    const { gear, weapons: gearWeapons } = readGear(ctx, rules, ids);
    const at = (sec: string): number => ctx.sec(sec).n;
    expectCount('melee weapons', melee.length, 43, at('7.8'));
    expectCount('ranged weapons', ranged.length, 14, at('7.9'));
    expectCount('Chest armours', armours.length, 16, at('7.10'));
    expectCount('shields', shields.length, 11, at('7.12'));
    expectCount('weapon qualities', qualities.filter((q) => q.of === 'weapon').length, 12, at('7.11'));
    expectCount('armour and shield qualities', qualities.filter((q) => q.of === 'armour').length, 12, at('7.11'));
    expectCount('pieces of adventuring gear', gear.length, 27, at('7.16'));
    // Every name in the lists of 7.2 is a real item.
    for (const x of rules.notMetal) if (![...melee, ...ranged].some((w) => w.name === x)) fail(at('7.2'), `unknown weapon in the list of non-metal weapons: ${x}`);
    expectCount('metal Chest armours', armours.filter((a) => a.metal).length, rules.metalChest.length, at('7.2'));

    // Gear that is thrown, placed, or sold by number, and whose entry does not say whether using it uses it up.
    const spent = gear.filter((g) => !g.consumable && (g.thrown || g.qty || /^(?:\*\*\[\d+ AP\]:\*\* )?(?:Place|Hang) /.test(g.effect)));
    const expends = findRule(ctx.sec('7.2'), /^\*\*Consumables:\*\*/);
    const oddities: Oddity[] = spent.length === 0 ? [] : [{
      line: expends.n, what: `The rule names the consumables that use expends, and these pieces of gear are not among them, although their entries place, throw, or count them: ${spent.map((g) => `${g.name} (line ${g.lines[0]})`).join(', ')}`,
      reading: 'Only what the book calls expended or a consumable has the mark `consumable`. For these the game needs a ruling.',
    }];

    const weapons = [...melee, ...ranged, ...shieldWeapons, ...gearWeapons];
    const data = makeData({ rules, traits, weapons, armours, shields, qualities, gear });
    return {
      files: { 'weapons.json': weapons, 'armours.json': armours, 'shields.json': shields, 'qualities.json': qualities, 'gear.json': gear },
      ledger: [...ledger('weapon', [...melee, ...ranged]), ...ledger('armour', armours), ...ledger('shield', shields), ...ledger('quality', qualities), ...ledger('gear', gear)],
      rules: proseRules(ctx, ctx.sec('7'), { skip: (s) => s.num === '7.17.3', owned }),
      oddities,
      data,
      counts: { melee: melee.length, ranged: ranged.length, armours: armours.length, shields: shields.length, qualities: qualities.length, gear: gear.length },
    };
  },
};
export default equipment;

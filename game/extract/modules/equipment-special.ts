// Permanent special items (7.17): the printed tables, the entries of 7.17.3, and the weapon, armour, and shield profiles of both.
import type { Armour, Oddity, Req, Shield, SpecialItem, Weapon } from '../../src/data/gen.ts';
import {
  checkRolls, entryOf, expectCount, fail, IdSet, labelled, ledger, must, num, onlyTable, parseReq, parseTraits, parseWeaponDamage, plain,
  records, rollRange, slug, tables,
} from '../lib/index.ts';
import type { Block, Ctx, ExtractModule, Section } from '../lib/index.ts';
import { knownTraits, parseAdAv, rangeOf, ruleCell, saysNonMetal, scores, single, splitName } from './equipment.ts';
import type { EquipmentData } from './equipment.ts';

type Pool = SpecialItem['pool'];
/** Pool of a printed table, from its heading without the tier. */
const POOLS: [RegExp, Pool][] = [
  [/^Special Armour and Shields$/, 'armour-shield'], [/^Legendary Shields$/, 'armour-shield'], [/^Special Weapons$/, 'weapon'],
  [/^Legendary Artifact Weapons$/, 'artifact-weapon'], [/^Legendary Artifact Armour and Shields$/, 'artifact-armour-shield'],
  [/^Special Items$/, 'item'], [/^Legendary Artifacts$/, 'artifact'],
];
/** Pool of a 7.17.3 entry, from the label above its name (7.17.2). */
const LABELS: Record<string, Pool> = { 'Special Item': 'item', 'Special Weapon': 'weapon', 'Legendary Artifact': 'artifact', 'Legendary Weapon': 'artifact-weapon' };

export interface SpecialTable { id: string; name: string; tier: number; line: number; die: number; pool: Pool; entries: SpecialItem[] }
export interface SpecialData { all: SpecialItem[]; tables: SpecialTable[]; weapons: Weapon[]; armours: Armour[]; shields: Shield[] }

/** A row or an entry before it becomes a special item. */
interface Draft { at: [number, number][]; n: number; tier: number; pool: Pool; roll?: [number, number]; from: 'table' | 'named'; name: string; paren?: string; cost: number | null; effect: string }

class Reader {
  readonly out: SpecialData = { all: [], tables: [], weapons: [], armours: [], shields: [] };
  readonly ids = new IdSet();
  readonly oddities: Oddity[] = [];
  readonly ctx: Ctx;
  readonly eq: EquipmentData;
  constructor(ctx: Ctx, eq: EquipmentData) {
    this.ctx = ctx;
    this.eq = eq;
    for (const x of [...eq.weapons, ...eq.armours, ...eq.shields]) this.ids.claim(x.id, x.lines[0]);
  }

  /** Mundane item named in the parentheses, or by the last words of the name. */
  base<K extends 'weapon' | 'shield'>(kind: K, d: Draft): ReturnType<typeof this.eq.base<K>> {
    return d.paren !== undefined ? this.eq.base(kind, d.paren, d.n) : must(this.eq.baseIn(kind, d.name), d.n, `no mundane ${kind} in the name ${d.name}`);
  }

  item(d: Draft, slot: string, req: Req, rest: Partial<SpecialItem> = {}): SpecialItem {
    if (!this.eq.rules.slots.has(slot)) fail(d.n, `unknown equipment type: ${slot}`);
    for (const w of d.name.split(' ')) if ((this.eq.rules.slotOf.get(single(w)) ?? slot) !== slot) fail(d.n, `${d.name} is a ${slot} item, and 7.2 gives ${w} another type`);
    const it = entryOf(this.ctx, this.ids.claim(`itm.${slug(d.name)}`, d.n), d.name, d.at, {
      tier: d.tier, pool: d.pool, from: d.from, ...(d.roll ? { roll: d.roll } : {}), cost: d.cost, req, slot, ...rest,
      ...(saysNonMetal(d.effect) || saysNonMetal(rest.note ?? '') ? { nonMetal: true } : {}), effect: d.effect,
    });
    this.out.all.push(it);
    return it;
  }

  /** Special weapon. The mundane one gives what the entry does not print: Hands and requirements (tables only), and Range. */
  weapon(d: Draft, damage: string, traits: string, own?: { req: Req; hands: 1 | 2; note?: string }): void {
    const { ctx, eq } = this;
    const base = this.base('weapon', d);
    const dmg = must(parseWeaponDamage(damage, ctx.types, d.n), d.n, 'a special weapon without damage');
    const refs = knownTraits(parseTraits(traits, d.n), eq.traits, d.n);
    if (!!dmg.two !== refs.some((t) => t.t === 'versatile')) fail(d.n, `${d.name}: damage and Versatile do not agree`);
    const q = eq.qualities.find((x) => x.of === 'weapon' && d.name === `${x.name} ${base.name}`);
    if (q && !refs.some((t) => t.t === slug(q.name))) this.oddities.push({
      line: d.n, what: `The name of the special weapon ${d.name} is also a ${base.name} with the ${q.name} Item Quality, but its Traits do not list ${q.name}`,
      reading: 'It has only its printed traits and rule. A mundane weapon with that quality is a different item.',
    });
    const pair = d.paren === undefined ? 1 : eq.rules.alias.get(d.paren)?.n ?? 1;
    const range = /\*\*Thrown\*\* attacks with this weapon have \*\*Range (\d+)"\*\*/.exec(d.effect);
    // A weapon that is thrown by its own entry uses the normal range (7.17.2), and any other uses its mundane one.
    const reach = rangeOf(range ? parseInt(range[1], 10) : base.traits.some((t) => t.t === 'thrown') ? null : base.range, refs, eq.rules);
    const hands = (own?.hands ?? base.hands * pair) as 1 | 2;
    const req = own?.req ?? base.req;
    const id = this.ids.claim(`wpn.${slug(d.name)}`, d.n);
    const it = this.item(d, 'hands', req, { hands, weapon: id, ...(own?.note ? { note: own.note } : {}) });
    this.out.weapons.push(entryOf(ctx, id, d.name, d.at, {
      table: d.from === 'named' ? 'named' as const : 'special' as const, of: it.id, cost: d.cost, hands, req, range: reach, ...dmg, traits: refs,
      ...(pair > 1 ? { qty: pair, pair: true } : {}), metal: base.metal && !it.nonMetal, tier: d.tier, base: base.id, ...(d.effect ? { rule: d.effect } : {}),
    }));
  }

  chest(d: Draft, cell: string, req: Req, dexPen: number, maxSpeed: number | null): void {
    const { ad, av, only } = parseAdAv(cell, d.n);
    const { metalWords } = this.eq.rules;
    const id = this.ids.claim(`arm.${slug(d.name)}`, d.n);
    const it = this.item(d, 'chest', req, { armour: id });
    const metal = !it.nonMetal && metalWords.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(d.name));
    this.out.armours.push(entryOf(this.ctx, id, d.name, d.at, { of: it.id, cost: d.cost, ad, av, ...(only ? { only } : {}), req, dexPen, maxSpeed, metal, ...(d.effect ? { rule: d.effect } : {}), tier: d.tier }));
  }

  /** Special shield. One that names a mundane shield keeps its DEX Pen, Max Speed, and other rules (7.17.2). */
  shield(d: Draft, cell: string, req: Req, own?: { dexPen: number; maxSpeed: number | null }, note?: string): void {
    const { ctx, eq } = this;
    const { ad, av, only } = parseAdAv(cell, d.n);
    const base = own ? this.eq.baseIn('shield', d.paren ?? d.name) : this.base('shield', d);
    if (own && base) fail(d.n, `${d.name} has its own profile and names a mundane shield`);
    const { dexPen, maxSpeed } = own ?? must(base, d.n, 'no mundane shield');
    const id = this.ids.claim(`shd.${slug(d.name)}`, d.n);
    const blow = base?.weapon ? must(eq.weapons.find((w) => w.id === base.weapon), d.n, `no profile ${base.weapon}`) : undefined;
    const weapon = blow ? this.ids.claim(`wpn.${slug(d.name)}`, d.n) : undefined;
    const it = this.item(d, 'hands', req, { hands: eq.rules.held, shield: id, ...(weapon ? { weapon } : {}), ...(note ? { note } : {}) });
    const metal = (base?.metal ?? true) && !it.nonMetal;
    this.out.shields.push(entryOf(ctx, id, d.name, d.at, {
      of: it.id, cost: d.cost, ad, av, ...(only ? { only } : {}), req, dexPen, maxSpeed, metal, hands: eq.rules.held, ...(base ? { base: base.id } : {}),
      ...(weapon ? { weapon } : {}), ...(d.effect ? { rule: d.effect } : {}), tier: d.tier,
    }));
    if (!blow || !weapon) return;
    // 'deal **1d6 piercing damage** instead of **1d4 piercing damage**, and gain the **Agile** trait.'
    const m = /deal \*\*(\S+) ([a-z]+) damage\*\* instead of \*\*(\S+) ([a-z]+) damage\*\*, and gain the (\*\*[^*]+\*\*) trait\./.exec(d.effect);
    if (m && (m[2] !== m[4] || blow.dmg[0].raw !== m[3] || blow.dmg[0].type !== m[4])) fail(d.n, `${d.name} does not replace the damage of ${blow.id}`);
    const abbr = [...ctx.types.byAbbr].find(([, t]) => t === m?.[2])?.[0];
    const dmg = m ? must(parseWeaponDamage(`${m[1]} (${abbr ?? ''})`, ctx.types, d.n), d.n, 'no damage').dmg : blow.dmg;
    this.out.weapons.push(entryOf(ctx, weapon, d.name, d.at, {
      table: 'special' as const, of: it.id, cost: null, hands: blow.hands, req, range: blow.range, dmg,
      traits: m ? [...blow.traits, ...knownTraits(parseTraits(m[5], d.n), eq.traits, d.n)] : blow.traits, metal, tier: d.tier, base: blow.id,
      ...(d.effect ? { rule: d.effect } : {}),
    }));
  }

  /** One printed table. */
  table(s: Section, tier: number, pool: Pool): void {
    const t = onlyTable(s);
    const head = t.head.map(plain);
    const die = parseInt(must(/^d(\d+)$/.exec(head[0]), t.n, 'the table has no die')[1], 10);
    const first = this.out.all.length;
    for (const { n, cell } of records(t)) {
      const { name, paren } = splitName(cell.Name);
      const cost = num(cell['Cost (c)'], n);
      const effect = ruleCell(cell.Rule ?? cell.Description) ?? '';
      const d: Draft = { at: [[n, n]], n, tier, pool, roll: rollRange(cell[head[0]], n), from: 'table', name, ...(paren ? { paren } : {}), cost, effect };
      if ('Damage' in cell) { this.weapon(d, cell.Damage, cell.Traits); continue; }
      if ('Req' in cell) {
        const req = parseReq(cell.Req, n);
        const { kind } = parseAdAv(cell['AD/AV'], n);
        if (kind === 'shield') this.shield(d, cell['AD/AV'], req);
        else if (kind === 'chest') {
          const m = must(/^\*\*DEX Pen (-?\d+)\*\*, \*\*Max Speed (\d+)"\*\*\. /.exec(effect), n, 'no DEX Pen and Max Speed');
          this.chest(d, cell['AD/AV'], req, parseInt(m[1], 10) || 0, parseInt(m[2], 10));
        } else fail(n, `neither a Chest item nor a shield: ${cell['AD/AV']}`);
        continue;
      }
      const req = scores({ STR: cell.STR, DEX: cell.DEX, INT: cell.INT, SPI: cell.SPI }, n);
      const slot = plain(cell['Equipment Type']).toLowerCase();
      const adAv = cell['AD/AV'];
      if (adAv === undefined) { this.item(d, slot, req, slot === 'hands' ? { hands: this.eq.rules.held } : {}); continue; }
      const own = { dexPen: num(cell['DEX Pen'], n) ?? 0, maxSpeed: num(cell['Max Speed'], n) };
      if (slot === 'chest') this.chest(d, adAv, req, own.dexPen, own.maxSpeed);
      else if (slot === 'hands') this.shield(d, adAv, req, own);
      else {
        const { ad, av } = parseAdAv(adAv, n);
        if (ad || own.maxSpeed !== null || own.dexPen) fail(n, `${name} is neither armour nor a shield, but has a profile`);
        // The text repeats the bonus of the cell. A different one would be a second bonus.
        if (!effect.startsWith(`Gain **+${av} AV**`)) fail(n, `${name}: the AD/AV cell and the text do not agree`);
        this.item(d, slot, req, { av });
      }
    }
    const entries = this.out.all.slice(first);
    checkRolls(entries.map((e) => e.roll!), die, t.n);
    this.out.tables.push({ id: slug(splitName(s.name).name), name: splitName(s.name).name, tier, line: s.n, die, pool, entries });
  }

  /** One entry of 7.17.3: a label, a header line, flavour, and the effect to the end. */
  named(blocks: Block[]): void {
    const [label, header, flavour, ...body] = blocks;
    const n = label.n;
    if (label.t !== 'p' || header?.t !== 'p' || flavour?.t !== 'p' || !body.length) fail(n, 'cannot read this entry');
    const m = must(/^\*\*Tier (\d) (.+)\*\*$/.exec(label.x), n, `unknown label: ${label.x}`);
    const pool = must(LABELS[m[2]], n, `unknown label: ${label.x}`);
    const [line, more, ...rest] = header.x.split('\n');
    const [title, ...cells] = line.split(' | ');
    const field: Record<string, string> = {};
    for (const c of cells) {
      const f = must(/^(Cost|Damage|Traits|Req|Equipment): (.+)$/.exec(c), header.n, `cannot read ${c}`);
      if (field[f[1]] !== undefined) fail(header.n, `${f[1]} appears twice`);
      field[f[1]] = f[2];
    }
    const ad = more === undefined ? undefined : labelled(more);
    if (rest.length || (ad !== undefined && ad?.name !== 'AD') || !/^\*\*[^*]+\*\*$/.test(title)) fail(header.n, `cannot read the header of ${title}`);
    if (body[0].t !== 'p' || !body[0].x.startsWith('**Effect:** ')) fail(body[0].n, 'the entry has no effect');
    const end = body[body.length - 1].end;
    const { name, paren } = splitName(title);
    const d: Draft = {
      at: [[n, end]], n: header.n, tier: parseInt(m[1], 10), pool, from: 'named', name, ...(paren ? { paren } : {}),
      cost: num(must(field.Cost, header.n, 'no cost'), header.n), effect: this.ctx.ms.slice(body[0].n, end).replace(/^\*\*Effect:\*\* /, ''),
    };
    if (field.Equipment && /\b(Weapon|Shield)\b/.test(field.Equipment) && (pool === 'item' || pool === 'artifact')) this.oddities.push({
      line: n, what: `${name} is a ${/\bWeapon\b/.test(field.Equipment) ? 'weapon' : 'shield'}, but its label is ${m[2]}`,
      reading: 'The label decides which Treasure group it joins (7.17.2), so it is not in the group of the weapons or the shields.',
    });
    const req = parseReq(must(field.Req, header.n, 'no requirement'), header.n);
    const e = must(/^([A-Z][a-z]+)(?: \((.+)\))?$/.exec(plain(must(field.Equipment, header.n, 'no equipment type'))), header.n, `cannot read ${field.Equipment}`);
    const slot = e[1].toLowerCase();
    const notes = e[2]?.split(/[;,] /) ?? [];
    const note = e[2] === undefined ? {} : { note: e[2] };
    const known = /^(?:Weapon|Shield|[12] Hands?|Consumable(?: supplement)?|Must be held|occupies both hands|non-metal for 8\.2)$/;
    for (const x of notes) if (!known.test(x)) fail(header.n, `unknown note on the equipment type: ${x}`);
    const hands = notes.map((x) => /^([12]) Hands?$/.exec(x)).find((x) => x);
    if (notes.includes('Weapon')) {
      if (slot !== 'hands' || !hands) fail(header.n, 'a weapon without Hands');
      this.weapon(d, must(field.Damage, header.n, 'no damage'), must(field.Traits, header.n, 'no traits'), { req, hands: parseInt(hands[1], 10) as 1 | 2, ...note });
      return;
    }
    if (field.Damage !== undefined || field.Traits !== undefined || (ad && !notes.includes('Shield'))) fail(header.n, `${name} has a profile, but is not a weapon or a shield`);
    if (notes.includes('Shield')) { this.shield(d, must(ad, header.n, 'no AD').text, req, undefined, e[2]); return; }
    const consumable = notes.some((x) => x.startsWith('Consumable'));
    const both = notes.includes('occupies both hands');
    this.item(d, slot, req, { ...note, ...(consumable ? { consumable } : slot === 'hands' ? { hands: both ? 2 : this.eq.rules.held } : {}) });
  }
}

const special: ExtractModule = {
  name: 'equipment-special',
  needs: ['equipment'],
  run(ctx) {
    const r = new Reader(ctx, ctx.use<EquipmentData>('equipment'));
    const top = ctx.sec('7.17');
    for (const s of top.children) {
      if (!tables(s).length) continue;
      const m = must(/^Tier (\d) ([^(]+?)(?: \(.+\))?$/.exec(s.name), s.n, `unknown table: ${s.title}`);
      const pool = must(POOLS.find(([re]) => re.test(m[2])), s.n, `unknown table: ${s.title}`)[1];
      r.table(s, parseInt(m[1], 10), pool);
    }
    const printed = r.out.all.length;
    // Rules between the entries of 7.17.3 separate them.
    const named = ctx.sec('7.17.3');
    let run: Block[] = [];
    for (const b of named.body) if (b.t !== 'hr') run.push(b); else { if (run.length) r.named(run); run = []; }
    if (run.length) r.named(run);
    const { all, weapons, armours, shields } = r.out;
    expectCount('permanent special items', all.length, 143, top.n);
    return {
      files: { 'special-items.json': all, 'special-profiles.json': { weapons, armours, shields } },
      ledger: ledger('item', all),
      oddities: r.oddities,
      data: r.out,
      counts: { 'special items': all.length, printed, named: all.length - printed, weapons: weapons.length, armours: armours.length, shields: shields.length },
    };
  },
};
export default special;

import { describe, expect, it } from 'vitest';
import { buildSections, ExtractError, hashText, loadCtx, parseBlocks, plain, toJson } from '../../extract/lib/index.ts';
import type { Ctx } from '../../extract/lib/index.ts';
import consumablesModule from '../../extract/modules/equipment-consumables.ts';
import specialModule from '../../extract/modules/equipment-special.ts';
import equipmentModule, { parseAdAv, placed, saysNonMetal, splitName } from '../../extract/modules/equipment.ts';
import type { EquipmentData } from '../../extract/modules/equipment.ts';
import traitsModule from '../../extract/modules/traits.ts';
import treasureModule from '../../extract/modules/treasure.ts';
import { build, runModules } from '../../extract/run.ts';
import type {
  Armour, Consumable, DiceExpr, DmgExpr, EnhancedRow, Gear, LedgerEntry, Oddity, Orphan, Quality, Req, RuleGen, Shield, Sourced,
  SpecialItem, Trait, TreasureRow, TreasureTable, Weapon,
} from '../../src/data/gen.ts';

const ctx = loadCtx();
const mine = [traitsModule, equipmentModule, consumablesModule, specialModule, treasureModule];
const run = (c: Ctx): ReturnType<typeof build> => build(c, runModules(c, mine));
const built = run(ctx);
const file = <T>(name: string): T => { const v = built.files.get(`data/generated/${name}`); if (!v) throw new Error(`no ${name}`); return v as T; };

const traits = file<Trait[]>('traits.json');
const weapons = file<Weapon[]>('weapons.json');
const armours = file<Armour[]>('armours.json');
const shields = file<Shield[]>('shields.json');
const qualities = file<Quality[]>('qualities.json');
const gear = file<Gear[]>('gear.json');
const potions = file<Consumable[]>('potions.json');
const poisons = file<Consumable[]>('poisons.json');
const scrolls = file<Consumable[]>('scrolls.json');
const items = file<SpecialItem[]>('special-items.json');
const profiles = file<{ weapons: Weapon[]; armours: Armour[]; shields: Shield[] }>('special-profiles.json');
const enhanced = file<EnhancedRow[]>('enhanced.json');
const treasure = file<{ rows: TreasureRow[]; tables: TreasureTable[] }>('treasure.json');
const oddities = built.shared.get('data/generated/oddities.json') as Oddity[];
const consumables = [...potions, ...poisons, ...scrolls];
const mundane = weapons.filter((w) => w.table === 'melee' || w.table === 'ranged');

const byId = new Map<string, Sourced>();
for (const x of [...traits, ...weapons, ...armours, ...shields, ...qualities, ...gear, ...consumables, ...items, ...profiles.weapons, ...profiles.armours, ...profiles.shields]) byId.set(x.id, x);
const get = <T extends Sourced = Sourced>(id: string): T => { const x = byId.get(id); if (!x) throw new Error(`no ${id}`); return x as T; };
const table = (id: string): TreasureTable => { const t = treasure.tables.find((x) => x.id === id); if (!t) throw new Error(`no table ${id}`); return t; };
const names = (id: string): string[] => table(id).entries.map((e) => ('item' in e ? get(e.item.e).name : table(e.table).name));

/* ---- Prints parsed fields the way the book does. The parser is not used, so a field that it lost or changed shows up. */
const ABBR = new Map([...ctx.types.byAbbr].map(([a, t]) => [t, a]));
const OPT = (x: number | string | null | undefined): string => (x === undefined || x === null ? '-' : String(x));
const dice = (d: DiceExpr): string => d.dice.map(([n, s]) => `${n}d${s}`).join(' + ') + (d.flat ? `${d.dice.length ? '+' : ''}${d.flat}` : '');
const dmg = (w: { dmg: DmgExpr[]; two?: DmgExpr[]; choice?: string[] }): string => {
  if (!w.dmg.length) return '-';
  const type = (w.choice ?? [w.dmg[0].type]).map((t) => ABBR.get(t as DmgExpr['type'])).join('/');
  return `${dice(w.dmg[0])}${w.two ? `/${dice(w.two[0])}` : ''} (${type})`;
};
const traitNames = (w: Weapon): string => w.traits.map((t) => traits.find((x) => x.id === `trait.${t.t}` || x.id === `mat.${t.t}`)!.name).join(', ') || '-';
const inches = (n: number | null): string => (n === null ? '-' : `${n}"`);
const roll = ([a, b]: [number, number], pad = 0): string => [...new Set([a, b])].map((x) => String(x).padStart(pad, '0')).join('–');
/** The parser keeps the scores in printed order. */
const reqs = (r: Req): string => Object.entries(r).map(([k, n]) => `${k} ${n}`).join(', ') || '-';
const named = (x: { name: string; aka?: string; qty?: number }): string => x.name + (x.qty ? ` (${x.qty})` : x.aka ? ` (${x.aka})` : '');
const adCell = (x: { ad: DiceExpr | null; av: number }): string => (x.ad ? x.ad.raw : `+${x.av} AV`);
/** Cells of a table row in the manuscript, without bold. */
const cells = (n: number): string[] => ctx.ms.line(n).split('|').slice(1, -1).map((c) => plain(c.trim()));
const raw = (n: number): string[] => ctx.ms.line(n).split('|').slice(1, -1).map((c) => c.trim());

describe('counts', () => {
  it('match section 7 of the brief', () => {
    expect(weapons.filter((w) => w.table === 'melee')).toHaveLength(43);
    expect(weapons.filter((w) => w.table === 'ranged')).toHaveLength(14);
    expect(armours).toHaveLength(16);
    expect(shields).toHaveLength(11);
    expect(qualities.filter((q) => q.of === 'weapon')).toHaveLength(12);
    expect(qualities.filter((q) => q.of === 'armour')).toHaveLength(12);
    expect([potions.length, poisons.length, scrolls.length, gear.length, items.length]).toEqual([100, 100, 120, 27, 143]);
    expect(items.filter((x) => x.from === 'named')).toHaveLength(29);
    expect(new Set(enhanced.filter((r) => !r.item).map((r) => `${r.base} ${r.qualities.join()}`)).size).toBe(228);
    expect(new Set(enhanced.filter((r) => !r.item).map((r) => r.name)).size).toBe(228);
  });

  it('cover every row of every table in the chapter, once', () => {
    const [from, to] = [ctx.sec('7.8').n, ctx.sec('7.17.3').n];
    const read = new Set([...byId.values(), ...enhanced.map((r) => ({ lines: [r.line, r.line] }))].map((x) => x.lines[0]));
    const missed: number[] = [];
    for (let n = from; n < to; n++) {
      // A table row that is not a header and not a rule under a header.
      if (ctx.ms.line(n).startsWith('|') && !/^\|[\s:|-]+\|$/.test(ctx.ms.line(n)) && !/^\|[\s:|-]+\|$/.test(ctx.ms.line(n + 1)) && !read.has(n)) missed.push(n);
    }
    expect(missed).toEqual([]);
    expect((built.shared.get('data/generated/orphans.json') as Orphan[]).filter((o) => o.sec.split('.')[0] === '7' && o.mark === 'open')).toEqual([]);
  });

  it('have unique ids, and exact text and hashes', () => {
    const all = [...weapons, ...armours, ...shields, ...qualities, ...gear, ...consumables, ...items, ...profiles.weapons, ...profiles.armours, ...profiles.shields];
    expect(new Set(all.map((x) => x.id)).size).toBe(all.length);
    for (const x of all) {
      if (!x.parts) expect(x.text).toBe(ctx.ms.slice(...x.lines));
      expect(x.hash).toBe(hashText(x.text));
      expect(x.id).toMatch(/^(wpn|arm|shd|qual\.[wa]|gear|itm|(pot|psn)\.t[1-5]|scr\.(arcane|divine)\.t[1-3])\.[a-z0-9]+(-[a-z0-9]+)*$/);
    }
    const kinds = (built.shared.get('data/ledger/entries.json') as LedgerEntry[]).reduce<Record<string, number>>((m, e) => ({ ...m, [e.kind]: (m[e.kind] ?? 0) + 1 }), {});
    expect(kinds).toMatchObject({ weapon: 57, armour: 16, shield: 11, quality: 24, potion: 100, poison: 100, scroll: 120, gear: 27, item: 143 });
  });
});

describe('fields, printed again', () => {
  it('give every mundane weapon row', () => {
    for (const w of mundane) {
      expect([named(w), OPT(w.cost), w.two ? '1/2' : String(w.hands), ...(w.table === 'ranged' ? [inches(w.range)] : []), OPT(w.req.STR), OPT(w.req.DEX), dmg(w), traitNames(w)], w.id).toEqual(cells(w.lines[0]));
    }
  });

  it('give every armour and shield row', () => {
    for (const a of armours) expect([named(a), OPT(a.cost), adCell(a), OPT(a.req.STR), String(a.dexPen), inches(a.maxSpeed), a.rule === undefined ? '-' : plain(a.rule)], a.id).toEqual(cells(a.lines[0]));
    for (const s of shields) expect([named(s), OPT(s.cost), adCell(s), OPT(s.req.STR), String(s.dexPen), inches(s.maxSpeed), s.rule === undefined ? '-' : plain(s.rule)], s.id).toEqual(cells(s.lines[0]));
  });

  it('give every consumable and gear row', () => {
    for (const g of gear) expect([named(g), OPT(g.cost), g.effect], g.id).toEqual([cells(g.lines[0])[0], ...raw(g.lines[0]).slice(1)]);
    for (const c of consumables) {
      const cost = `**[${c.ap} AP${c.reaction ? ' Reaction' : ''}]:**`;
      const effect = c.trigger === undefined ? c.effect : `${cost} ${c.extra ? `${c.extra} ` : ''}**Trigger:** ${c.trigger} **Effect:** ${c.effect}`;
      const [d20, name, price, text] = raw(c.lines[0]);
      expect([String(c.roll), String(c.cost), effect], c.id).toEqual([d20, price, text]);
      expect(name.startsWith(c.name), c.id).toBe(true);
    }
  });

  it('give every row of the special item tables', () => {
    for (const x of items.filter((i) => i.from === 'table')) {
      const n = x.lines[0];
      const r = cells(n);
      expect([roll(x.roll!), splitName(r[1]).name, x.name], x.id).toEqual([r[0], x.name, x.name]);
      const effect = raw(n)[r.length - 1];
      expect(x.effect || '-', x.id).toBe(effect);
      const av = x.shield ? get<Shield>(x.shield) : x.armour ? get<Armour>(x.armour) : undefined;
      if (x.weapon && !x.shield) {
        const w = get<Weapon>(x.weapon);
        expect([OPT(x.cost), dmg(w), traitNames(w)], x.id).toEqual(r.slice(2, 5));
      } else if (r.length === 6) {
        const profile = [av!.ad ? `${av!.ad.raw} AD${av!.only ? ` ${av!.only}` : ''}` : '', av!.av ? `+${av!.av} AV` : ''].filter(Boolean).join(', ');
        expect([OPT(x.cost), reqs(x.req), `${x.armour ? 'Chest' : 'Shield'}: ${profile}`], x.id).toEqual(r.slice(2, 5));
        if (x.armour) expect(effect).toContain(`**DEX Pen ${av!.dexPen}**, **Max Speed ${av!.maxSpeed}"**.`);
      } else {
        const score = (['STR', 'DEX', 'INT', 'SPI'] as const).map((k) => OPT(x.req[k]));
        const slot = x.slot[0].toUpperCase() + x.slot.slice(1);
        const twelve = r.length === 12;
        const adAv = av ? av.ad?.raw ?? `+${av.av}` : `+${x.av}`;
        expect([slot, ...(twelve ? [adAv] : []), ...score, ...(twelve ? [av ? String(av.dexPen) : '-', av ? inches(av.maxSpeed) : '-'] : []), OPT(x.cost)], x.id).toEqual(r.slice(2, -1));
      }
    }
  });

  it('give the header of every entry of 7.17.3', () => {
    for (const x of items.filter((i) => i.from === 'named')) {
      const lines = x.text.split('\n');
      const header = plain(lines[2]);
      const w = x.weapon ? get<Weapon>(x.weapon) : undefined;
      const s = x.shield ? get<Shield>(x.shield) : undefined;
      const base = w?.base ?? s?.base;
      const slot = x.slot[0].toUpperCase() + x.slot.slice(1);
      expect([
        `${x.name}${base ? ` (${get(base).name})` : ''}`, `Cost: ${x.cost}c`, ...(w ? [`Damage: ${dmg(w)}`, `Traits: ${traitNames(w)}`] : []), `Req: ${reqs(x.req)}`, `Equipment: ${slot}${x.note ? ` (${x.note})` : ''}`,
      ].join(' | '), x.id).toBe(header);
      if (s) expect(plain(lines[3]), x.id).toBe(`AD: ${s.ad!.raw}`); else expect(lines[3], x.id).toBe('');
      const label = { item: 'Special Item', weapon: 'Special Weapon', artifact: 'Legendary Artifact', 'artifact-weapon': 'Legendary Weapon' } as Record<string, string>;
      expect(lines[0], x.id).toBe(`**Tier ${x.tier} ${label[x.pool]}**`);
      // Label, header, flavour, and effect are the whole entry.
      expect(x.text.endsWith(`**Effect:** ${x.effect}`), x.id).toBe(true);
      expect(x.flavour, x.id).toBeTruthy();
    }
  });

  it('give every Enhanced row and every Treasure row', () => {
    for (const r of enhanced) {
      const printed = r.item ? get(r.item).name : `${get(r.qualities[0]).name} ${get(r.base).name}`;
      expect([roll(r.roll), printed, String(r.value)], `line ${r.line}`).toEqual(cells(r.line));
    }
    for (const r of treasure.rows) {
      const gain = r.gains.map((g) => ('table' in g ? `the ${table(g.table).name}` : get(g.item.e).name)).join(' and ');
      expect([roll(r.roll, 2), `${r.coins}c + ${'table' in r.gains[0] ? 'roll on ' : ''}${gain}`, `${r.chance}%`], `line ${r.line}`).toEqual(cells(r.line));
    }
  });
});

describe('format traps', () => {
  it('reads each kind of armour value', () => {
    expect(parseAdAv('+1 AV', 1)).toEqual({ ad: null, av: 1 });
    expect(parseAdAv('+6', 1)).toEqual({ ad: null, av: 6 });
    expect(parseAdAv('d12+5', 1)).toMatchObject({ ad: { dice: [[1, 12]], flat: 5 }, av: 0 });
    expect(parseAdAv('**Shield:** d4 AD, +1 AV', 1)).toMatchObject({ kind: 'shield', ad: { dice: [[1, 4]] }, av: 1 });
    expect(parseAdAv('**Shield:** d4 AD against melee attacks only', 1)).toMatchObject({ ad: { dice: [[1, 4]] }, only: 'against melee attacks only' });
    expect(() => parseAdAv('d6 or so', 7)).toThrow('RC line 7');
  });

  it('reads where an effect lands, and does not guess', () => {
    expect(placed('**Thrown** 6" (Aura 1"): All')).toEqual({ rangeIn: 6, thrown: true, area: 'Aura 1"' });
    expect(placed('Range 24". 2"×2" square. Deal')).toEqual({ rangeIn: 24, area: '2"×2"' });
    expect(placed('Self only. Gain **+4 AV**')).toEqual({ self: true });
    expect(placed('Teleport to a space within **6"**.')).toEqual({});
  });

  it('takes two names for one item', () => {
    const eq = runModules(ctx, mine).get('equipment')!.data as EquipmentData;
    for (const name of ['Gambeson (Padded)', 'Gambeson', 'Padded']) expect(eq.base('armour', name, 1).id).toBe('arm.gambeson');
    expect(eq.base('weapon', 'Maul', 1).id).toBe('wpn.war-maul');
    expect(eq.base('shield', 'Main-Gauche', 1).id).toBe('shd.main-gauche');
    expect(eq.baseIn('weapon', 'Assassin\'s Hand Crossbow')?.id).toBe('wpn.hand-crossbow');
    expect(eq.baseIn('shield', 'Adamantine Wall')).toBeNull();
    expect(eq.enhanced('weapon', 'Cold Iron War Pick', 1)).toMatchObject({ quality: { id: 'qual.w.cold-iron' }, base: { id: 'wpn.war-pick' } });
    expect(() => eq.enhanced('weapon', 'Silvered Spoon', 9)).toThrow('RC line 9');
  });

  it('knows metal from what is not (7.2)', () => {
    const plainWeapons = mundane.filter((w) => !w.metal).map((w) => w.name).sort();
    expect(plainWeapons).toEqual(['Blowgun', 'Club', 'Composite Bow', 'Greatbow', 'Lasso', 'Longbow', 'Net', 'Quarterstaff', 'Shortbow', 'Sling', 'Unarmed Combat', 'Weighted Cord']);
    expect(armours.filter((a) => a.metal)).toHaveLength(11);
    expect(shields.filter((s) => !s.metal).map((s) => s.name)).toEqual(['Wooden Shield']);
    expect(profiles.armours.filter((a) => !a.metal).map((a) => a.name)).toEqual(['Pilgrim\'s Quilted Coat', 'Emberguard Jack', 'Nightshroud Armour', 'Archsage Vestments', 'Hawkflight Harness']);
    for (const w of profiles.weapons) expect(w.metal, w.id).toBe(get<Weapon>(w.base!).metal);
    for (const x of items) if (x.nonMetal) expect(saysNonMetal(x.text), x.id).toBe(true);
  });

  it('gives a special weapon what 7.17.2 takes from the mundane one, and nothing more', () => {
    for (const w of profiles.weapons.filter((x) => x.table === 'special')) {
      const base = get<Weapon>(w.base!);
      expect(w.hands, w.id).toBe(w.pair ? 2 : base.hands);
      if (get<SpecialItem>(w.of!).shield === undefined) expect(w.req, w.id).toEqual(base.req);
      if (base.table === 'ranged' && !w.traits.some((t) => t.t === 'thrown')) expect(w.range, w.id).toBe(base.range);
    }
    expect(get('wpn.serpents-fangs')).toMatchObject({ base: 'wpn.dagger', qty: 2, pair: true, hands: 2, range: null });
    expect(get('wpn.the-sevenfold-star')).toMatchObject({ range: 12 });
    expect(get('wpn.windcaller-spear')).toMatchObject({ range: 6, two: [{ dice: [[1, 8]] }] });
    expect(get('wpn.caels-brand')).toMatchObject({ table: 'named', req: { SPI: 2 }, hands: 1, base: 'wpn.shortsword' });
    expect(get('wpn.caels-vigil-blade')).not.toHaveProperty('two');
    expect(get('wpn.brawlers-spiked-targe')).toMatchObject({ dmg: [{ dice: [[1, 6]], type: 'piercing' }], traits: [{ t: 'light' }, { t: 'agile' }] });
    expect(get('shd.the-echoing-aegis')).toMatchObject({ base: 'shd.heater-shield', dexPen: -1, maxSpeed: 6, ad: { dice: [[1, 8]] } });
    expect(get('itm.cloak-of-eternity')).toMatchObject({ slot: 'back', av: 1 });
  });

  it('splits scrolls into cost, trigger, and effect, and marks the names they share with Powers', () => {
    const reactions = scrolls.filter((s) => s.reaction);
    expect(reactions).toHaveLength(10);
    // Each printed Reaction, counted in the manuscript itself.
    const top = ctx.sec('7.15');
    expect(ctx.ms.lines.slice(top.n - 1, top.end).filter((l) => /^\|.*\| \*\*\[\d AP Reaction\]:\*\*/.test(l))).toHaveLength(10);
    for (const s of scrolls) {
      expect([s.ap, s.nrg, !!s.trigger, s.apLine === undefined], s.id).toEqual([1, 0, !!s.reaction, !!s.reaction]);
      for (const p of s.power ?? []) expect(p, s.id).toMatch(new RegExp(`^pow\\.[a-z]+\\.${s.id.replace(/^.*\.scroll-of-/, '')}$`));
    }
    expect(scrolls.filter((s) => s.power)).toHaveLength(24);
    expect(get('scr.divine.t1.scroll-of-healing-word')).toMatchObject({ extra: 'Declare before the source\'s damage dice under **4.5**.', reaction: true });
    expect(get('scr.divine.t3.scroll-of-spirit-host')).toMatchObject({ summon: { name: 'Spirit Summon', n: 2, ap: 2, spd: 6, sz: 1, av: 2, hp: 6, attack: { dmg: [{ dice: [[1, 8]], type: 'holy' }] } } });
    expect(scrolls.filter((s) => s.summon).map((s) => s.lines[0])).toEqual(ctx.ms.lines.flatMap((l, i) => (i + 1 > top.n && i + 1 <= top.end && l.includes('**Summon Power Standard**') ? [i + 1] : [])));
  });

  it('gives each quality what it applies to', () => {
    const of = (id: string): Quality => get<Quality>(id);
    expect(qualities.filter((q) => q.plus).map((q) => q.plus)).toEqual([1, 2, 3, 4, 5, 1, 2, 3, 4, 5]);
    for (const q of qualities.filter((x) => x.of === 'armour' && x.plus)) expect(q.shield, q.id).toBeUndefined();
    expect(of('qual.a.elven')).toMatchObject({ metalOnly: true });
    expect(of('qual.a.elven').shield).toBeUndefined();
    expect(of('qual.a.adamantine').shield).not.toBe(of('qual.a.adamantine').chest);
    for (const q of qualities.filter((x) => x.of === 'weapon' && !x.plus)) expect(get(q.grantsTrait!).name).toBe(q.name);
  });
});

describe('references', () => {
  it('all lead to an entry', () => {
    const want: string[] = [];
    for (const w of [...weapons, ...profiles.weapons]) want.push(...(w.of ? [w.of] : []), ...(w.base ? [w.base] : []));
    for (const s of [...shields, ...profiles.shields]) want.push(...(s.of ? [s.of] : []), ...(s.base ? [s.base] : []), ...(s.weapon ? [s.weapon] : []));
    for (const x of items) want.push(...[x.weapon, x.armour, x.shield].filter((y) => y !== undefined));
    for (const r of enhanced) want.push(r.base, ...r.qualities, ...(r.item ? [r.item] : []));
    for (const t of treasure.tables) {
      if (t.instead) table(t.instead);
      for (const e of t.entries) if ('item' in e) want.push(e.item.e, ...(e.item.qual ?? [])); else table(e.table);
    }
    expect(want.filter((id) => !byId.has(id))).toEqual([]);
    expect(want.length).toBeGreaterThan(1000);
    for (const w of [...weapons, ...profiles.weapons]) for (const t of w.traits) expect(byId.has(`trait.${t.t}`) || byId.has(`mat.${t.t}`), w.id).toBe(true);
  });

  it('keep an equipment type and at most one kind of profile for each special item', () => {
    for (const x of items) {
      if (x.armour) expect(x.slot).toBe('chest');
      if (x.weapon || x.shield) expect(x.slot).toBe('hands');
      if (x.slot === 'hands') expect(!!x.hands, x.id).toBe(!x.consumable);
    }
    expect(items.filter((x) => x.consumable).map((x) => x.name)).toEqual(['Vane\'s Marginal Notes', 'Old Wode\'s Tithe-Bundle', 'Vial of Iron-Vein Blood']);
    // RC532 3463: "Bandages, Bells, Caltrops, Candles, Holy Water, Oil, Snares, Iron Spikes, and Waterskins are expended when used".
    expect(gear.filter((x) => x.consumable).map((x) => x.name)).toEqual(['Bell', 'Caltrops', 'Candles', 'Bandages', 'Holy Water', 'Snare', 'Oil', 'Spikes, Iron', 'Waterskin']);
  });
});

describe('Enhanced and Treasure tables', () => {
  it('resolve every enhanced item to a legal quality', () => {
    for (const r of enhanced.filter((x) => !x.item)) {
      const q = get<Quality>(r.qualities[0]);
      expect(r.qualities).toHaveLength(1);
      expect(r.plus).toBe(q.plus ?? 0);
      expect(q.of).toBe(r.of === 'weapon' ? 'weapon' : 'armour');
      if (r.of === 'shield') expect(q.shield, `line ${r.line}`).toBeTruthy();
      if (q.metalOnly) expect(get<Armour>(r.base).metal, `line ${r.line}`).toBe(true);
      // 7.5: only the Tier 4 and Tier 5 tables grant Enchanted +4 and +5.
      if (r.plus > 3) expect(r.tier).toBeGreaterThan(3);
    }
    expect(enhanced.filter((r) => r.item).every((r) => r.of === 'shield' && r.value === get<SpecialItem>(r.item!).cost)).toBe(true);
    // RC531 prints 8: The Aegis and Wall of the World left the Tier 5 Enhanced Shield Table (4215, 4216).
    expect(new Set(enhanced.filter((r) => r.item).map((r) => r.name)).size).toBe(8);
  });

  it('put the entries of 7.17.3 into the pools', () => {
    const pool = (id: string): [number, number, number] => [table(id).die, table(id).entries.length, table(id).entries.filter((e) => 'item' in e && get<SpecialItem>(e.item.e).from === 'named').length];
    expect(['tier-1-special-items', 'tier-2-special-items', 'tier-3-special-items', 'tier-4-special-items', 'tier-5-legendary-artifacts'].map(pool)).toEqual([[10, 10, 0], [0, 6, 6], [0, 5, 5], [0, 5, 5], [0, 26, 6]]);
    expect(['tier-1-special-weapons', 'tier-2-special-weapons', 'tier-3-special-weapons', 'tier-4-special-weapons', 'tier-5-legendary-artifact-weapons'].map(pool)).toEqual([[10, 10, 0], [0, 11, 1], [0, 13, 3], [0, 12, 2], [0, 11, 1]]);
    expect(names('tier-5-legendary-artifact-weapons')).toContain('The Burning Bridge');
    expect(names('tier-5-legendary-artifacts')).toContain('The Three-Strike Staff');
    expect(names('tier-4-special-items')).toContain('The Echoing Aegis');
    // Each label of 7.17.3, counted in the manuscript itself.
    const top = ctx.sec('7.17.3');
    expect(ctx.ms.lines.slice(top.n - 1, top.end).filter((l) => /^\*\*Tier \d [A-Z][a-z]+ [A-Z][a-z]+\*\*$/.test(l))).toHaveLength(29);
  });

  it('give a die to every table that is rolled on, and none to a Random Determination', () => {
    for (const t of treasure.tables) {
      if (!t.die) { expect(t.entries.some((e) => e.roll), t.id).toBe(false); continue; }
      let next = 1;
      for (const e of t.entries) { expect(e.roll![0], t.id).toBe(next); next = e.roll![1] + 1; }
      expect(next, t.id).toBe(t.die + 1);
    }
    expect(names('tier-3-scrolls')).toEqual(['Tier 3 Arcane Scrolls', 'Tier 3 Divine Scrolls']);
  });

  it('cover 1 to 100 in each tier, with the printed chances', () => {
    for (const tier of [1, 2, 3, 4, 5]) {
      const rows = treasure.rows.filter((r) => r.tier === tier);
      expect(rows.reduce((a, r) => a + r.chance, 0)).toBe(100);
      expect(rows.every((r) => r.roll[1] - r.roll[0] + 1 === r.chance)).toBe(true);
    }
    expect(treasure.rows.flatMap((r) => r.gains).filter((g) => 'item' in g).map((g) => get(('item' in g && g.item.e) as string).name)).toEqual(
      ['Healing Potion', 'Healing Potion', 'Potion of Greater Healing', 'Potion of Greater Healing', 'Potion of Superior Healing']);
  });

  it('name the lower table for each table that holds a Legendary Artifact (7.6.2)', () => {
    expect(Object.fromEntries(treasure.tables.filter((t) => t.instead).map((t) => [t.id, t.instead]))).toEqual({
      // RC531 prints no Legendary Artifact on the Tier 5 Enhanced Shield Table (4215, 4216), so it names no lower table.
      'tier-5-legendary-shields': 'tier-4-special-armour-and-shields',
      'tier-5-legendary-artifact-armour-and-shields': 'tier-4-special-armour-and-shields', 'tier-5-legendary-artifacts': 'tier-4-special-items',
      'tier-5-legendary-artifact-weapons': 'tier-4-special-weapons',
    });
  });
});

describe('the run', () => {
  it('writes the same bytes each time', () => {
    const again = run(ctx);
    for (const [path, value] of built.files) expect(toJson(again.files.get(path))).toBe(toJson(value));
  });

  it('reports each printed oddity with its line', () => {
    for (const o of oddities) {
      expect(ctx.at(o.line).num ?? '7', o.what).toBeTruthy();
      expect(o.what.length * o.reading.length).toBeGreaterThan(0);
    }
    // RC531 settles four of RC529's: 7.2 now names Bandages and spent gear (3467), the Aegis left the Tier 5 Enhanced Shield Table (4215, 4216), and both rarity rules say "Each Tier table" (4254, 4395).
    expect(oddities.map((o) => o.line)).toEqual([4453, 4561, 4567, 4621, 4703, 4793, 4825, 5167, 5248]);
  });

  it('leaves the prose of the chapter to rules, without the catalogue tables', () => {
    const prose = (built.shared.get('data/generated/rules.json') as RuleGen[]).filter((r) => r.sec.split('.')[0] === '7');
    expect(prose.length).toBeGreaterThan(40);
    expect(prose.filter((r) => /-table$/.test(r.id))).toHaveLength(20);
    expect(prose.some((r) => r.sec === '7.17.3')).toBe(false);
  });

  /** The book with one line changed. */
  const altered = (n: number, from: string, to: string): Ctx => {
    expect(ctx.ms.line(n), `line ${n}`).toContain(from);
    const lines = ctx.ms.lines.slice();
    lines[n - 1] = lines[n - 1].replace(from, to);
    const blocks = parseBlocks(lines);
    const sections = buildSections(blocks);
    return {
      ...ctx, blocks, sections, ms: { ...ctx.ms, lines, line: (i) => lines[i - 1] ?? '', slice: (a, b) => lines.slice(a - 1, b).join('\n') },
      sec: (num) => { const s = sections.find((x) => x.num === num); if (!s) throw new Error(num); return s; },
      at: (line) => sections.filter((s) => s.n <= line).at(-1)!,
    };
  };
  const line = (id: string): number => get(id).lines[0];
  const breaks: [string, number, string, string][] = [
    ['an unknown weapon trait', line('wpn.club'), '| - |', '| **Bouncy** |'],
    ['a weapon whose Hands and damage disagree', line('wpn.longsword'), '1/2', '1'],
    ['an unknown damage type', line('wpn.mace'), '(B)', '(Q)'],
    ['a repeated d20 result', line('pot.t2.gunpowder'), '| 2 |', '| 3 |'],
    ['a Reaction without an effect', line('scr.arcane.t1.scroll-of-shield'), '**Effect:** ', ''],
    ['a special weapon with no mundane one', line('itm.guardian-mace'), 'Guardian Mace', 'Guardian Thing'],
    ['an unknown equipment type', line('itm.ring-of-perfect-will'), '| Ring |', '| Tail |'],
    ['a type against the mapping of 7.2', line('itm.belt-of-the-titans'), '| Waist |', '| Neck |'],
    ['a shield with a quality that shields cannot have', enhanced.find((r) => r.of === 'shield' && !r.item)!.line, 'Masterwork', 'Enchanted +1'],
    ['a value that differs between two tables', enhanced.filter((r) => r.name === 'Palesteel War Maul')[1].line, '| 48 |', '| 49 |'],
    ['a Treasure table that does not exist', treasure.rows[0].line, 'Tier 1 Potions', 'Tier 6 Potions'],
    ['a chance that is not the width of its range', treasure.rows[0].line, '23%', '24%'],
  ];
  it.each(breaks)('stops at %s, with the line', (_what, n, from, to) => {
    const c = altered(n, from, to);
    let error: unknown;
    try { runModules(c, mine); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(ExtractError);
    // Some checks need the whole table, so they name its first line.
    const at = parseInt(/RC line (\d+)/.exec(String(error))![1], 10);
    expect(at).toBeGreaterThan(n - 25);
    expect(at).toBeLessThanOrEqual(n + 1);
  });
});

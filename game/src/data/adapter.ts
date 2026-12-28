// Turns the generated data into the profiles that the engine reads. No rules here, and no numbers of its own.
import type { ActorProfile, ArmourProfile, EngineDb, Flat, PowerProfile, Term, WeaponProfile } from '../engine/data.ts';
import type { DmgType, EffectFile, ItemInst, Mod, NatAttack, RuleSpec, Slot, Tradition } from '../engine/types.ts';
import type { Armour, Consumable, DmgExpr, MonsterAttackGen, MonsterGen, Quality, Req, Shield, Weapon } from './gen.ts';

/** 3467, R-37: adventuring equipment that its use hangs, places, throws, or drives in, and so is expended. A set (Candles (5)) holds that many uses. */
export const LEFT_BEHIND: ReadonlySet<string> = new Set(['gear.bell', 'gear.caltrops', 'gear.candles', 'gear.holy-water', 'gear.snare', 'gear.oil', 'gear.spikes-iron', 'gear.rope', 'gear.grappling-hook']);

/** Every generated file by name, as the bundle ships it. */
export type Raw = Record<string, any>;
type Row = { id: string; name: string; [k: string]: any };

const SLOT: Record<string, Slot | 'hands' | 'ring'> = { chest: 'chest', head: 'head', back: 'cloak', neck: 'neck', waist: 'belt', arms: 'gloves', feet: 'boots', ring: 'ring', hands: 'hands' };
const TYPES: ReadonlySet<string> = new Set<DmgType>(['acid', 'arcane', 'blunt', 'fire', 'holy', 'ice', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'slashing']);
const CONDS: ReadonlySet<string> = new Set(['bleeding', 'blinded', 'burning', 'cursed', 'frightened', 'immobilized', 'poisoned', 'prone', 'silenced', 'sleeping', 'slowed', 'stunned', 'weakened']);

/** The families that rules speak of, read from the printed names (9092, 8923, 7963): "Vrymk" is Vrymk and Elder Vrymk. The spiders are those of R-183. */
const FAMILIES: [string, RegExp][] = [...['orc', 'goblin', 'bandit', 'ratkin', 'white-court', 'lizardfolk', 'vrymk', 'vaultfang', 'forsaken', 'troglodyte'].map((k): [string, RegExp] => [k, new RegExp(`(^|-)${k}(-|$)`)]), ['spider', /(^|-)(spider|tarantula|black-widow)(-|$)/]];

const terms = (d: DmgExpr[]): Term[] => d.flatMap((x) => x.dice.map(([n, sides]) => ({ n, sides, type: x.type })));
const flats = (d: DmgExpr[]): Flat[] => d.filter((x) => x.flat).map((x) => ({ n: x.flat, type: x.type }));
/** '1d8 + APL/2' as an expression of the engine. INT and SPI on a Summon are the caster's (8.2). */
const roll = (d: DmgExpr): string => [...d.dice.map(([n, s]) => `${n}d${s}`), ...(d.flat ? [String(d.flat)] : []), ...(d.add ?? []).map((a) => (/^APL/.test(a) ? `(${a.toLowerCase()})` : a))].join(' + ') || '0';

/** Rules of a universal ability whose parameter is words: 'Resistant: arcane, necrotic, and ice' (9.6). */
export function worded(sa: string, x: string): RuleSpec | null {
  const parts = x.split(/,|\band\b/).map((t) => t.trim()).filter(Boolean);
  const kind = sa.slice(3) as 'resistant' | 'immune' | 'vulnerable';
  if (kind !== 'resistant' && kind !== 'immune' && kind !== 'vulnerable') return null;
  const q = { resistant: 'resist', immune: 'immune', vulnerable: 'vulnerable' }[kind] as Mod['q'];
  const mods: Mod[] = [];
  for (const p of parts) {
    const l = p.toLowerCase();
    if (TYPES.has(l)) { mods.push({ q, v: l }); if (q === 'immune' && l === 'poison') mods.push({ q: 'condImmune', v: 'poisoned' }); }
    else if (CONDS.has(l) && q === 'immune') mods.push({ q: 'condImmune', v: l });
    else if (l === 'non-magical weapon damage') mods.push({ q, v: 'all', if: 'atk.attack && !atk.magical' });
    else throw new Error(`${sa}: cannot read "${p}"`);
  }
  return { mods };
}

export interface Adapted { db: EngineDb; /** Rules made from worded parameters. Load them before the batches. */ params: EffectFile; names: Map<string, string>; attacks: Map<string, NatAttack>; actors: Map<string, ActorProfile> }

export function adapt(raw: Raw): Adapted {
  const list = (f: string): Row[] => (raw[f] as Row[] | undefined) ?? [];
  const by = (rows: Row[]): Map<string, Row> => new Map(rows.map((r) => [r.id, r]));
  const special = by(list('special-items'));
  const sp = (raw['special-profiles'] ?? {}) as Record<string, Row[]>;
  const weapons = by([...list('weapons'), ...(sp.weapons ?? [])]) as unknown as Map<string, Weapon & { of?: string }>;
  const armours = by([...list('armours'), ...(sp.armours ?? [])]) as unknown as Map<string, Armour & { of?: string; base?: string }>;
  const shields = by([...list('shields'), ...(sp.shields ?? [])]) as unknown as Map<string, Shield & { of?: string }>;
  const quals = by(list('qualities')) as unknown as Map<string, Quality & { metal: boolean; plus?: number }>;
  const gear = by(list('gear'));
  const powers = by(list('powers')), scrolls = by([...list('scrolls'), ...list('profile-items').filter((x) => x.kind === 'scroll')]);
  const classes = by(list('classes')), ancestries = by(list('ancestries')), traits = by(list('ancestry-traits')), abilities = by(list('class-abilities'));
  const names = new Map<string, string>();
  for (const f in raw) if (Array.isArray(raw[f])) for (const r of raw[f]) { if (r && typeof r.id === 'string' && r.name) names.set(r.id, r.name); for (const k of ['attacks', 'abilities', 'ai', 'options']) if (Array.isArray(r?.[k])) for (const a of r[k]) if (a?.id && a.name) names.set(a.id, a.name); }
  for (const k in sp) for (const r of sp[k]) names.set(r.id, r.name);

  /** The materials and workmanship that a weapon can have as a trait (7.7): 'elven', 'silvered', ... */
  const MATS = new Set([...quals.values()].map((q) => /^mat\.(.+)/.exec(q.grantsTrait ?? '')?.[1]).filter((x) => x !== undefined));
  const less = (req: Req, a: 'STR' | 'DEX'): Req => { const r = { ...req }; if (r[a]) { r[a]!--; if (r[a]! < 1) delete r[a]; } return r; };
  const cache = new Map<string, unknown>();
  /** Nearly every item is a plain one, which its id alone names. */
  const plain: Record<string, Map<string, unknown>> = { w: new Map(), a: new Map(), s: new Map(), r: new Map() };
  const memo = <T>(kind: string, it: ItemInst, f: () => T): T => {
    if (!it.qual?.length && !it.plus) { const m = plain[kind]; let v = m.get(it.e); if (v === undefined && !m.has(it.e)) m.set(it.e, (v = f())); return v as T; }
    const k = `${kind}|${it.e}|${it.qual?.join() ?? ''}|${it.plus ?? 0}`; if (cache.has(k)) return cache.get(k) as T; const v = f(); cache.set(k, v); return v;
  };
  /** Items outside the equipment tables that are a mundane one with a rule of their own. The Heirloom Shortsword uses the mundane profile, without requirements (2172, 2174). */
  const BUILT: Record<string, { on: string; req: Req }> = { 'trinket.10': { on: 'wpn.shortsword', req: {} } };
  const part = (e: string, k: 'weapon' | 'armour' | 'shield'): string => (e.startsWith('itm.') ? (special.get(e)?.[k] as string | undefined) ?? '' : k === 'weapon' && /^(gear|shd)\./.test(e) ? ((gear.get(e) ?? shields.get(e) as unknown as Row | undefined)?.weapon as string | undefined) ?? '' : BUILT[e]?.on ?? e);
  /** Its own entry, and the mundane entry it is built on when that one prints a rule (4685). */
  const own = (e: string, id: string, base?: string): string[] => { const o: string[] = []; if (e.startsWith('itm.') || BUILT[e]) o.push(e); else o.push(id); if (base && base !== id) o.push(base); return o; };
  const plusOf = (it: ItemInst): number => Math.max(it.plus ?? 0, ...(it.qual ?? []).map((q) => quals.get(q)?.plus ?? 0));

  const weapon = (it: ItemInst): WeaponProfile | null => memo('w', it, () => {
    const w = weapons.get(part(it.e, 'weapon'));
    if (!w) return null;
    // From its qualities, and printed among its own traits (4739).
    const mats = [...new Set([...w.traits.map((t) => t.t).filter((t) => MATS.has(t)), ...(it.qual ?? []).map((q) => (quals.get(q)?.grantsTrait ?? '').replace(/^mat\./, '')).filter(Boolean)])];
    // A shield that is a weapon too (4161) is one item: its quality is that of a shield, and it has one requirement and one metal.
    const built = BUILT[it.e], held = shield(it);
    let req = built?.req ?? held?.req ?? w.req;
    if (mats.includes('elven')) req = less(req, 'DEX');
    if (mats.includes('palesteel')) req = less(req, 'STR');
    const traits = [...new Set([...w.traits.map((t) => t.t), ...mats])];
    return {
      id: it.e.startsWith('itm.') ? it.e : w.id, name: built ? names.get(it.e) ?? w.name : w.name, hands: w.hands, versatile: traits.includes('versatile'), dice: terms(w.dmg), flat: flats(w.dmg), dice2: w.two ? terms(w.two) : null, flat2: w.two ? flats(w.two) : null,
      choice: w.choice ?? null, traits, range: w.range, req, metal: w.metal || (it.qual ?? []).some((q) => quals.get(q)?.metal), magical: !!w.of?.startsWith('itm.') || plusOf(it) > 0, plus: plusOf(it), quals: it.qual ?? [],
      ...(w.id === 'wpn.throwing-knives' || w.base === 'wpn.throwing-knives' ? { one: true } : {}), ...(w.qty !== undefined ? { qty: w.qty } : {}), ...(w.pair ? { pair: true } : {}),
      rules: [...own(it.e, w.id, built ? w.id : w.base), ...mats.map((m) => `mat.${m}`)],
    };
  });
  const armourOf = (a: Armour & { of?: string; base?: string }, it: ItemInst, shield: boolean): ArmourProfile => {
    const qs = it.qual ?? [];
    const has = (q: string): boolean => qs.includes(`qual.a.${q}`);
    const metal = a.metal || qs.some((q) => quals.get(q)?.metal);
    return {
      id: it.e.startsWith('itm.') ? it.e : a.id, name: [...qs.map((q) => quals.get(q)?.name ?? q), a.name].join(' '), ad: a.ad?.dice[0]?.[1] ?? 0, adN: a.ad?.dice[0]?.[0] ?? 0, adFlat: (a.ad?.flat ?? 0) + (shield ? 0 : plusOf(it)), av: a.av, dexPen: a.dexPen, maxSpeed: a.maxSpeed,
      metal, castMetal: metal && !(has('elven') && !shield), req: has('palesteel') ? less(a.req, 'STR') : a.req, plus: plusOf(it), quals: qs, ...(a.only ? { meleeOnly: true } : {}),
      rules: [...own(it.e, a.id, a.base), ...qs.filter((q) => !quals.get(q)?.plus).map((q) => (shield ? `${q}#shield` : q))],
    };
  };
  const armour = (it: ItemInst): ArmourProfile | null => memo('a', it, () => { const a = armours.get(part(it.e, 'armour')); return a ? armourOf(a, it, false) : null; });
  const shield = (it: ItemInst): ArmourProfile | null => memo('s', it, () => { const a = shields.get(part(it.e, 'shield')); return a ? armourOf(a, it, true) : null; });
  const slotOf = (it: ItemInst): Slot | 'hands' | 'ring' | null => {
    const e = it.e;
    if (e.startsWith('wpn.') || e.startsWith('shd.')) return 'hands';
    if (e.startsWith('arm.')) return 'chest';
    // Applied to a Scroll before the adventure begins, and never held (4977, D-511).
    if (e === 'itm.vanes-marginal-notes') return null;
    if (e.startsWith('itm.')) return SLOT[special.get(e)?.slot as string] ?? null;
    if (e.startsWith('gear.')) return SLOT[gear.get(e)?.slot as string] ?? null;
    return e === 'trinket.8' ? 'ring' : e === 'trinket.10' ? 'hands' : null;
  };
  // The profile comes last, because an Elven weapon asks for 1 DEX less than its row says (3622).
  const asks = (it: ItemInst): ReturnType<EngineDb['asks']> => { const x = special.get(it.e), w = weapon(it), req = { ...x?.req, ...(w ?? armour(it) ?? shield(it))?.req }; if (w?.traits.includes('elven') && !w.req.DEX) delete req.DEX; return { req, two: x?.hands === 2 }; };
  // 3467 names potions, poisons, scrolls, Bandages, and Waterskins; gear that its use hangs, places, throws, or drives in is expended too (R-37).
  const usesOf = (e: string): number => { if (/^(pot|psn|scr)\./.test(e)) return 1; const g = gear.get(e); return g && (g.consumable || LEFT_BEHIND.has(e)) ? Number(g.qty ?? 1) : 0; };
  const itemRules = (it: ItemInst): string[] => memo('r', it, () => {
    const out = new Set<string>();
    for (const p of [weapon(it), armour(it), shield(it)]) if (p) for (const r of p.rules) out.add(r);
    if (!out.size) out.add(it.e);
    return [...out];
  });

  /* ------------------------------------------------------------ combatants */
  const attacks = new Map<string, NatAttack>();
  const actors = new Map<string, ActorProfile>();
  const params: Record<string, RuleSpec> = {};
  const nat = (a: MonsterAttackGen, special = false): string => {
    attacks.set(a.id, { id: a.id, name: a.name, kind: a.kind, reach: a.kind === 'ranged' ? 0 : Math.max(1, a.reach), ...(a.range ? { range: a.range } : {}), dmg: a.rolled ? [{ roll: roll({ ...a.rolled.dice, type: a.rolled.types[0] } as never), type: a.rolled.types[0] }] : a.dmg.map((d) => ({ roll: roll(d), type: d.type })), ...(a.rolled ? { rolled: a.rolled.types } : {}), ...(a.extra ? { rules: [a.id] } : {}), ...(a.thrown ? { thrown: true } : {}), ...(special ? { special: true } : {}) });
    return a.id;
  };
  const kinds: [string, ActorProfile['kind']][] = [['monsters', 'monster'], ['scenario-monsters', 'monster'], ['profiles', 'monster'], ['summons', 'summon']];
  for (const [file, kind] of kinds) {
    for (const m of list(file) as unknown as (MonsterGen & Row)[]) {
      const rules: ActorProfile['rules'] = [];
      const recharge: Record<string, [number, number]> = {};
      const tags = new Set<string>((m.tags as string[] | undefined) ?? []), own: string[] = [];
      for (const [k, x] of FAMILIES) if (x.test(m.name.toLowerCase().replace(/[^a-z]+/g, '-'))) tags.add(k);
      // "Any Greenmark bestiary entry" (5082): the climate under which 9.7 lists it.
      if (file === 'monsters' && m.climate !== 'boss') tags.add(`from:${m.climate}`);
      for (const a of m.abilities ?? []) {
        if (a.recharge) recharge[a.id] = a.recharge;
        if (a.sa) own.push(a.id);
        if (!a.sa) { rules.push(a.id); continue; }
        const tag = a.sa.slice(3);
        if (['beast', 'construct', 'fey', 'fiend', 'lycanthrope', 'ooze', 'plant', 'undead'].includes(tag)) tags.add(tag);
        if (typeof a.x === 'number') rules.push({ r: a.sa, v: { x: a.x } });
        else if (typeof a.x === 'string') {
          const d = /^(\d+)d(\d+)$/.exec(a.x);
          if (d) rules.push({ r: a.sa, v: { n: Number(d[1]), x: Number(d[2]) } });
          else { const w = worded(a.sa, a.x); if (w) { params[a.id] = { name: a.name, ...w }; rules.push(a.id); } else rules.push(a.id); }
        } else rules.push(a.sa);
      }
      // A Speed that stands in the statistics alone: "6" (Fly 8")" (13691).
      const modes = (['fly', 'swim', 'climb', 'burrow'] as const).filter((k) => m.move?.[k] && !m.abilities?.some((a) => a.sa === `sa.${k}`));
      if (modes.length) { params[`${m.id}.move`] = { name: 'Speed', mods: modes.map((q) => ({ q, v: m.move![q]! })) }; rules.push(`${m.id}.move`); }
      // An attack that an AI Step prints with its range and its damage has no line under Attacks (14194). It has the id of the step, for `strike { nat }` alone.
      for (const a of m.ai ?? []) if (a.attack) nat({ id: a.id, name: a.name, kind: 'ranged', reach: 0, range: a.attack.range, dmg: a.attack.dmg, extra: '' } as unknown as MonsterAttackGen, true);
      const one = (v: unknown): number => (typeof v === 'number' ? v : 0);
      const fx: Record<string, string> = {};
      for (const k in m.f ?? {}) fx[k] = m.f[k].expr;
      const ma = m.multiAttack as { id: string; text: string; seq: { atk: string; n: number }[] } | undefined;
      actors.set(m.id, {
        id: m.id, name: m.name, kind: (m.kind as ActorProfile['kind']) ?? kind, hp: one(m.hp), av: one(m.av), spd: m.spd ?? 0, lvl: one(m.lvl), cv: one(m.cv), sz: m.sz, ap: m.ap ?? 2, ab: m.ab ?? null, tags: [...tags], rules,
        nat: (m.attacks ?? []).map((a) => nat(a)), ...(m.climate === 'boss' ? { boss: true } : {}), ...(Object.keys(fx).length ? { f: fx } : {}),
        ...(m.ai?.length ? { ai: m.ai.map((a) => ({ id: (a as unknown as Row).id, n: a.n, name: a.name, ...(a.gate ? { gate: a.gate } : {}), ...(a.recharge ? { recharge: a.recharge } : {}), ends: (a as unknown as Row).then !== 'continues' })) } : {}),
        ...(Object.keys(recharge).length ? { recharge } : {}), ...(own.length || ma ? { own: [...own.filter((x) => !rules.includes(x)), ...(ma ? [ma.id] : [])] } : {}), ...(ma ? { multi: { id: ma.id, text: ma.text, seq: ma.seq.map((x) => ({ nat: x.atk, n: x.n })) } } : {}),
      });
    }
  }
  // The forms of 3230 to 3236, for the op `form`. Nobody fields one.
  for (const w of list('wild-shape')) actors.set(w.id, { id: w.id, name: w.name, kind: 'npc', hp: 1, av: w.av, spd: w.spd, lvl: 1, cv: 0, sz: w.sz, ap: 0, ab: null, tags: ['beast'], rules: w.fly ? [{ r: 'sa.fly', v: { x: w.fly } }] : [], nat: [(w.attack as MonsterAttackGen).id] });
  // Combatants whose statistics stand in the text of a scroll (4598, 4602, 4622, 4625): '<scroll id>.summon', which attacks with '<scroll id>.summon.attack'.
  for (const x of list('scrolls') as unknown as (Consumable & Row)[]) if (x.summon) {
    const m = x.summon, id = `${x.id}.summon`, nid = `${id}.attack`;
    attacks.set(nid, { id: nid, name: m.attack.name, kind: 'melee', reach: 1, dmg: m.attack.dmg.map((d) => ({ roll: roll(d), type: d.type })) });
    actors.set(id, { id, name: m.name, kind: 'summon', hp: m.hp, av: m.av, spd: m.spd, lvl: 0, cv: 0, sz: m.sz, ap: m.ap, ab: null, tags: [], rules: [], nat: [nid] });
    names.set(id, m.name); names.set(nid, m.attack.name);
  }
  // The Elite Guard takes AV and SPD from whichever Outpost Commander is in play (13190 to 13205).
  for (const m of list('scenario-monsters')) if (m.like) for (const of of m.like.of as string[]) {
    const c = actors.get(of)!, e = actors.get(m.id)!;
    const p = { ...e, av: 0, spd: c.spd + (m.like.spd ?? 0), f: { ...e.f, av: `${c.f?.av ?? c.av} + ${m.like.av}`.replace('+ -', '- ') } };
    actors.set(`${m.id}~${of}`, p);
    if (!e.spd) actors.set(m.id, p);
  }
  const hired = (file: string, kind: 'hireling' | 'companion'): void => {
    for (const h of list(file)) {
      const a = h.attack as { name: string; dmg: DmgExpr[]; range: number | null } | null;
      const nid = `${h.id}.attack`;
      if (a) attacks.set(nid, { id: nid, name: a.name, kind: a.range ? 'ranged' : 'melee', reach: a.range ? 0 : 1, ...(a.range ? { range: a.range } : {}), dmg: a.dmg.map((d) => ({ roll: roll(d), type: d.type })) });
      if (a) names.set(nid, a.name);
      const sh = /Gain \*\*d(\d+) AD\*\* when using \*\*Block\*\*/.exec(h.special ?? '');
      actors.set(h.id, { id: h.id, name: h.name, kind, hp: h.hp, av: h.av, spd: h.spd, lvl: 1, cv: 0, sz: h.sz, ap: 2, ab: [0, 0, 0, 0], tags: kind === 'companion' ? ['beast'] : [], rules: [h.id], nat: a ? [nid] : [], ...(sh ? { shieldAd: Number(sh[1]) } : {}) });
    }
  };
  hired('hirelings', 'hireling');
  hired('companions', 'companion');
  // 3221: the natural attack of a form is no weapon for the rules that speak of weapons.
  for (const w of list('wild-shape')) attacks.get(nat(w.attack as MonsterAttackGen))!.weapon = false;

  // Ancestry statlines and trait choices that are a number or a name in a table (6.8, 6.9).
  // Superior Darkvision of a Hero reaches farther and no more: Magical Darkness stops it too (2197). That of a Monster does not stop there (7765).
  for (const a of ancestries.values()) if (a.dark) params[a.id] = { name: a.senses, mods: [{ q: 'darkvision', v: a.dark }] };
  for (const t of traits.values()) {
    for (const ty of (t.types as string[] | undefined) ?? []) params[`${t.id}.${ty}`] = { name: t.name, mods: [{ q: 'resist', v: ty }] };
    const teeth = /natural melee weapon occupying \*\*0 Hands\*\*: \*\*(\d+d\d+) (\w+) damage\*\*, \*\*Finesse\*\*/.exec(t.effect ?? '');
    if (teeth) attacks.set(t.id, { id: t.id, name: t.name, kind: 'melee', reach: 1, dmg: [{ roll: teeth[1], type: teeth[2] as DmgType }], traits: ['finesse'], ab: 'DEX', weapon: true });
  }

  const power = (p: Row): PowerProfile => ({ id: p.id, name: p.name, trad: p.trad, tier: p.tier, ap: p.ap ?? 0, nrg: p.nrg ?? 0, blood: p.blood ?? 0, reaction: !!p.reaction, ...(p.rangeIn ? { range: p.rangeIn } : {}) });
  const pw = new Map<string, PowerProfile>();
  for (const p of powers.values()) pw.set(p.id, power(p));
  const sc = new Map<string, PowerProfile>();
  // A scroll on a printed Hero's own sheet (17525) has no row in 7.15, and its id names its type as every other does.
  for (const p of scrolls.values()) sc.set(p.id, power({ ...p, trad: p.trad ?? p.id.split('.')[1], tier: p.tier ?? 1, ap: p.ap ?? 1, nrg: 0 }));
  const need = <T>(m: Map<string, T>, id: string, what: string): T => { const v = m.get(id); if (!v) throw new Error(`No ${what} "${id}"`); return v; };

  const db: EngineDb = {
    weapon, armour, shield, slotOf, asks, usesOf, itemRules, permanent: (e) => e.startsWith('itm.') && !special.get(e)?.consumable,
    nat: (id) => need(attacks, id, 'natural attack'),
    power: (id) => need(pw, id, 'Power'),
    scroll: (id) => sc.get(id) ?? null,
    profile: (id) => need(actors, id, 'profile'), bestiary: list('monsters').map((m) => m.id as string),
    name: (id) => names.get(id) ?? id,
    hero: (h) => {
      const a = ancestries.get(h.anc), c = classes.get(h.cls);
      const rules: string[] = a ? [a.id] : [];
      const nats: string[] = [];
      for (const id of (a?.traits as string[] | undefined) ?? []) {
        const t = traits.get(id)!;
        rules.push(t.rule ?? id);
        const pick = h.picks?.[id];
        if (pick && (t.options as Row[] | undefined)?.some((o) => o.id === pick)) rules.push(pick);
        if (pick && (t.types as string[] | undefined)?.includes(pick)) rules.push(`${id}.${pick}`);
        if (attacks.has(id)) nats.push(id);
      }
      if (h.bg) rules.push(h.bg);
      for (const x of (c?.abilities as string[] | undefined) ?? []) if ((abilities.get(x)?.level ?? 1) <= h.lvl) rules.push(x);
      rules.push(...h.talents);
      return { rules, nat: nats, sz: a?.sz ?? 1, spd: a?.spd ?? 0, cast: c?.cast ?? null, martial: !c || c.archetype === 'Martial' };
    },
    access: (cls, lvl) => {
      const p = classes.get(cls)?.powers as { trad: Tradition; access: Record<string, number> } | undefined;
      if (!p) return null;
      let t = 0;
      for (const k in p.access) if (p.access[k] <= lvl) t = Math.max(t, Number(k));
      return t ? { [p.trad]: t } : {};
    },
  };
  return { db, params: { batch: 'params', source: '7715-7770', rules: params }, names, attacks, actors };
}

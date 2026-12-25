import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GAME, labelled, loadCtx, plain, toJson } from '../../extract/lib/index.ts';
import type { ModuleResult } from '../../extract/lib/index.ts';
import audit from '../../extract/modules/heroes-audit.ts';
import classesModule from '../../extract/modules/heroes-classes.ts';
import heroesModule from '../../extract/modules/heroes.ts';
import namesModule from '../../extract/modules/heroes-names.ts';
import powersModule from '../../extract/modules/powers.ts';
import profilesModule from '../../extract/modules/profiles.ts';
import traitsModule from '../../extract/modules/traits.ts';
import { build, runModules } from '../../extract/run.ts';
import type {
  AncestryGen, AncestryTrait, BackgroundGen, BacklashRow, ClassAbility, ClassGen, ExampleRow, HeroGen, HeroTables, MonsterGen, Orphan,
  PackageGen, PowerGen, ProfileItem, QuickRule, QuickScenario, Sourced, SummonRow, TalentGen, TrinketRow, VariantRow, WildShapeForm,
} from '../../src/data/gen.ts';

const ctx = loadCtx();
const mine = [namesModule, classesModule, heroesModule, powersModule, profilesModule, audit];
const run = (): Map<string, ModuleResult> => runModules(ctx, [traitsModule, ...mine]);
const out = run();
const files: Record<string, unknown> = Object.assign({}, ...mine.map((m) => out.get(m.name)!.files));
const file = <T>(name: string): T => { const f = files[`${name}.json`]; if (f === undefined) throw new Error(`no ${name}`); return f as T; };

const ancestries = file<AncestryGen[]>('ancestries');
const ancestryTraits = file<AncestryTrait[]>('ancestry-traits');
const backgrounds = file<BackgroundGen[]>('backgrounds');
const trinkets = file<TrinketRow[]>('trinkets');
const tables = file<HeroTables>('hero-tables');
const classes = file<ClassGen[]>('classes');
const abilities = file<ClassAbility[]>('class-abilities');
const packages = file<PackageGen[]>('packages');
const talents = file<TalentGen[]>('talents');
const forms = file<WildShapeForm[]>('wild-shape');
const powers = file<PowerGen[]>('powers');
const summons = file<SummonRow[]>('summons');
const backlash = file<BacklashRow[]>('backlash');
const heroes = file<HeroGen[]>('heroes');
const profiles = file<MonsterGen[]>('profiles');
const items = file<ProfileItem[]>('profile-items');
const variants = file<VariantRow[]>('variants');
const quick = file<QuickScenario[]>('quickplay');
const quickRules = file<QuickRule[]>('quickplay-rules');
const examples = file<ExampleRow[]>('worked-example');
const basic = heroes.filter((h) => h.profile === 'basic');
const everything: Sourced[] = Object.values(files).filter((f) => Array.isArray(f)).flat() as Sourced[];

const lines = ctx.ms.lines;
const line = (n: number): string => ctx.ms.line(n);
/** Lines of the manuscript that match, found without the parser. */
const count = (from: number, to: number, re: RegExp): number => lines.slice(from - 1, to).filter((x) => re.test(x)).length;
const must = <T>(x: T | undefined | null, what: string): T => { if (x === undefined || x === null) throw new Error(`no ${what}`); return x; };
const one = <T extends { id: string }>(list: T[], id: string): T => must(list.find((x) => x.id === id), id);
const bold = (n: number, label: string): string => plain(must(new RegExp(`\\*\\*${label}:\\*\\* ([^|]+?)(?: \\||<br>|$)`).exec(line(n)), `${label} at ${n}`)[1]);

describe('counts of section 7', () => {
  it('finds every part of chapter 6', () => {
    expect([ancestries.length, backgrounds.length, trinkets.length]).toEqual([11, 20, 10]);
    expect([classes.length, packages.length]).toEqual([12, 36]);
    expect(talents.filter((t) => t.cls !== null)).toHaveLength(132);
    expect(talents.filter((t) => t.cls === null)).toHaveLength(40);
    expect(forms).toHaveLength(7);
  });
  it('finds 324 Powers, in five traditions', () => {
    const by = (trad: string): number => powers.filter((p) => p.trad === trad).length;
    expect(['arcane', 'divine', 'druidic', 'sorcery', 'psychic'].map(by)).toEqual([66, 66, 66, 63, 63]);
    expect(powers).toHaveLength(324);
  });
  it('finds 33 Reaction Powers, 35 Empower options, and 11 Summon Powers', () => {
    expect(powers.filter((p) => p.reaction)).toHaveLength(33);
    expect(powers.flatMap((p) => p.empower)).toHaveLength(35);
    expect(summons.filter((s) => s.by.startsWith('pow.'))).toHaveLength(11);
    expect(powers.filter((p) => p.place)).toHaveLength(11);
  });
  it('agrees with the lines that a search finds', () => {
    const from = ctx.sec('8.3').n, to = ctx.sec('8').end;
    expect(count(from, to, /^\d+\. .+ \*\*\[\d AP/)).toBe(powers.length);
    expect(count(from, to, /^\d+\. .+ \*\*\[\d AP Reaction/)).toBe(33);
    expect(count(from, to, /^- \*\*\[Empower/)).toBe(35);
    expect(count(from, to, /^- \*\*Summon \(/)).toBe(11);
  });
  it('finds 30 backlash results, in five tables of six', () => {
    expect(backlash).toHaveLength(30);
    const tablesOf = [...new Set(backlash.map((b) => b.id.split('.').slice(0, 3).join('.')))];
    expect(tablesOf).toHaveLength(5);
    for (const t of tablesOf) expect(backlash.filter((b) => b.id.startsWith(`${t}.`)).map((b) => b.roll[0]), t).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it('finds the parts of Appendices A and B', () => {
    expect([heroes.length - basic.length, basic.length]).toEqual([4, 24]);
    expect(profiles.map((p) => p.id)).toEqual(['mon.learn.dire-wolf', 'mon.basic.goblin', 'mon.basic.skeleton-warrior', 'mon.basic.bandit', 'mon.basic.ogre']);
    expect(variants).toHaveLength(9);
    expect(quick.map((s) => s.id)).toEqual(['scn.learn-1', 'scn.basic-1']);
  });
});

describe('ids and sources', () => {
  it('gives every entry one id of its own', () => {
    const inner = [...summons, ...profiles].flatMap((m) => [...m.attacks, ...m.abilities]).concat(forms.map((f) => f.attack));
    const ids = [...everything, ...inner].map((x) => x.id);
    expect(ids.filter((x, i) => ids.indexOf(x) !== i)).toEqual([]);
    for (const id of ids) expect(id).toMatch(/^[a-z]+(\.[a-z0-9-]+)+$/);
  });
  it('quotes the manuscript', () => {
    for (const e of everything) {
      expect(e.lines[0], e.id).toBeGreaterThan(0);
      expect(line(e.lines[0]).length, e.id).toBeGreaterThan(0);
      expect(e.text, e.id).toContain(line(e.lines[0]).replace(/<br>$/, '').trim());
      expect(e.name, e.id).not.toMatch(/[*[\]]/);
    }
  });
  it('resolves every reference inside this part', () => {
    const ids = new Set([...everything.map((e) => e.id), ...ancestryTraits.flatMap((t) => (t.options ?? []).map((o) => o.id))]);
    const has = (id: string, by: string): void => { expect(ids.has(id), `${id}, in ${by}`).toBe(true); };
    for (const a of ancestries) for (const t of a.traits) has(t, a.id);
    for (const c of classes) for (const x of [...c.packages, ...c.talents, ...c.abilities]) has(x, c.id);
    for (const t of talents) for (const x of t.requires ?? []) has(x, t.id);
    for (const p of powers) for (const c of p.cls ?? []) has(c, p.id);
    for (const s of summons) has(s.by, s.id);
    for (const h of heroes) {
      for (const x of [h.cls, h.anc, h.bg]) if (x) has(x, h.id);
      for (const x of h.powers.flatMap((p) => p.ids)) has(x, h.id);
      for (const r of h.rules) if (/^(anc|bg|tal|gen|cls)\./.test(r.e)) has(r.e, h.id);
    }
    for (const q of quick) for (const b of q.blocks) has(b.rule, q.id);
    expect(quickRules).toHaveLength(quick.flatMap((q) => q.blocks).length);
  });
  // The equipment files come from other modules, which name the same rows on their own.
  const others = ['weapons', 'armours', 'shields', 'gear', 'potions', 'poisons', 'scrolls'].map((f) => join(GAME, 'data/generated', `${f}.json`));
  it.skipIf(!others.every((f) => existsSync(f)))('names items as the equipment files do', () => {
    const known = new Set(others.flatMap((f) => (JSON.parse(readFileSync(f, 'utf8')) as Sourced[]).map((x) => x.id)));
    const used = [...packages.flatMap((p) => p.items), ...backgrounds.flatMap((b) => b.items), ...heroes.flatMap((h) => h.items)].map((i) => i.e);
    expect([...new Set(used)].filter((x) => !known.has(x))).toEqual(items.map((i) => i.id));
  });
});

describe('ancestries and backgrounds', () => {
  it('reads the fields of an ancestry', () => {
    for (const a of ancestries) {
      const at = (label: string): string => { for (let n = a.lines[0]; n <= a.lines[1]; n++) if (line(n).startsWith(`**${label}:**`)) return bold(n, label); throw new Error(`${a.name}: no ${label}`); };
      expect(at('Base Ability Scores'), a.id).toBe(['STR', 'DEX', 'INT', 'SPI'].map((s, i) => `${s} ${a.base[i] > 0 ? '+' : ''}${a.base[i]}`).join(', '));
      expect(Number(at('Base HP')), a.id).toBe(a.hp);
      expect(at('Speed'), a.id).toBe(`${a.spd}"`);
      expect(Number(at('Luck')), a.id).toBe(a.luck);
      expect(at('Sz'), a.id).toBe(a.sz === 0 ? 'S' : 'M');
    }
  });
  it('gives each ancestry its traits, and a bare trait the text of 6.8', () => {
    expect(ancestryTraits).toHaveLength(ancestries.flatMap((a) => a.traits).length);
    for (const t of ancestryTraits) expect(t.effect.length, t.id).toBeGreaterThan(10);
    const small = ancestryTraits.filter((t) => t.name === 'Small');
    expect(new Set(small.map((t) => t.effect)).size).toBe(1);
    expect(small.map((t) => t.anc).sort()).toEqual(ancestries.filter((a) => a.sz === 0).map((a) => a.id).sort());
  });
  it('reads the bonus and the coins of a background', () => {
    for (const b of backgrounds) {
      expect(Object.values(b.scores ?? {}).reduce((x, y) => x + y, 0) + (b.luck ?? 0), b.id).toBe(1);
      expect(b.text, b.id).toContain(`**Starting Coins and Items:** ${b.coins}c`);
      expect(b.items.length > 0 || /nothing|scroll|None/i.test(b.text) || /Items:\*\* \dc$/m.test(b.text), b.id).toBe(true);
    }
  });
});

describe('random tables and Levels', () => {
  it('covers every result once', () => {
    const covers = (rows: { roll: [number, number] }[], sides: number): void => { expect(rows.flatMap((r) => Array.from({ length: r.roll[1] - r.roll[0] + 1 }, (_, i) => r.roll[0] + i))).toEqual(Array.from({ length: sides }, (_, i) => i + 1)); };
    covers(tables.randomAncestry, 10);
    covers(tables.rareAncestry, tables.rareAncestry.at(-1)!.roll[1]);
    covers(tables.randomPackage.rows, tables.randomPackage.die);
    covers(trinkets, 10);
    expect(tables.randomBackground.map((r) => r.roll)).toEqual(backgrounds.map((_, i) => i + 1));
    expect(new Set(tables.randomBackground.map((r) => r.bg)).size).toBe(20);
    expect(new Set(tables.randomClass.map((r) => r.cls)).size).toBe(12);
    expect(new Set([...tables.randomAncestry, ...tables.rareAncestry].flatMap((r) => (r.anc ? [r.anc] : []))).size).toBe(11);
  });
  it('gives something at every Level', () => {
    expect(tables.progression.map((p) => p.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const p of tables.progression) expect(p.grants.length, `Level ${p.level}`).toBeGreaterThan(0);
  });
});

describe('classes', () => {
  it('has 3 packages and 11 Talents in each class', () => {
    for (const c of classes) {
      expect(packages.filter((p) => p.cls === c.id).map((p) => p.letter), c.id).toEqual(['A', 'B', 'C']);
      expect(c.talents, c.id).toHaveLength(11);
      expect(talents.filter((t) => t.cls === c.id).map((t) => t.id), c.id).toEqual(c.talents);
      expect(c.nrg, c.id).toBe(c.archetype !== 'Martial');
      expect(c.powers === undefined, c.id).toBe(c.archetype === 'Martial');
    }
  });
  it('splits a package into as many items as it prints', () => {
    for (const p of packages) {
      const list = must(/:\*\* (.+)$/.exec(line(p.lines[0])), p.id)[1].replace(/\.$/, '').split(', ').filter((x) => !/^\d+c$/.test(x));
      expect(p.items.map((i) => `${i.q > 1 && !i.set ? `${i.q} ` : ''}${i.name}`).length, p.id).toBe(list.length);
      p.items.forEach((i, k) => { expect(list[k], p.id).toContain(i.name.replace(/ \(.+\)$/, '')); });
    }
  });
  it('has 10 General Talents for each ability score', () => {
    for (const s of ['STR', 'DEX', 'INT', 'SPI']) expect(talents.filter((t) => t.list === s).map((t) => t.roll), s).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
  it('reads the cost of a Talent from its label', () => {
    for (const t of talents) {
      const l = must(labelled(line(t.lines[0]).replace(/^- /, '')), t.id);
      expect(/\bAP\b|\bNRG\b/.test(must(/^- \*\*([^*]+)\*\*/.exec(line(t.lines[0])), t.id)[1]), t.id).toBe(t.cost !== undefined);
      expect(l.name.startsWith(t.name), t.id).toBe(true);
      if (t.reaction) expect(t.trigger, t.id).toBeTruthy();
    }
  });
  it('has every automatic ability of an archetype on its classes', () => {
    for (const a of abilities.filter((x) => x.archetype)) expect([...a.cls].sort(), a.id).toEqual(classes.filter((c) => c.archetype === a.archetype).map((c) => c.id).sort());
  });
  it('reads the Wild Shape forms', () => {
    expect(forms.filter((f) => f.tier === 'novice')).toHaveLength(4);
    expect(forms.filter((f) => f.fly)).toHaveLength(1);
    for (const f of forms) {
      const c = line(f.lines[0]).split('|').map((x) => plain(x).trim());
      expect([c[1], c[2].toLowerCase(), c[5]], f.id).toEqual([f.name, f.tier, String(f.av)]);
      expect(c[6].startsWith(`${f.attack.name}: ${f.attack.dmg[0].raw} ${f.attack.dmg[0].type}`), f.id).toBe(true);
    }
  });
});

describe('Powers', () => {
  it('prints back the cost of every Power', () => {
    for (const p of powers) {
      const cost = [`${p.ap} AP${p.reaction ? ' Reaction' : ''}`, `${p.nrg} NRG`, ...(p.blood === undefined ? [] : [`Blood: ${p.blood}`])].join(', ');
      expect(line(p.lines[0]), p.id).toBe(`${p.n}. ${p.name} **[${cost}]**`);
    }
  });
  it('loses no line of a Power', () => {
    for (const p of powers) {
      const s = summons.filter((x) => x.by === p.id);
      const kept = [p.range, p.target, p.area, p.trigger, p.effect, p.critical, ...p.empower.map((e) => e.text), ...s.map((x) => x.text)].filter((x) => x !== undefined).join('\n');
      for (let n = p.lines[0] + 1; n <= p.lines[1]; n++) {
        const x = line(n);
        if (!x) continue;
        const l = labelled(x.replace(/^- /, ''));
        expect(kept.includes(x.replace(/^- /, '')) || (l !== null && l.text !== '' && kept.includes(l.text)), `line ${n}: ${x}`).toBe(true);
      }
    }
  });
  it('gives a Blood value to Sorceries, and only to them', () => {
    for (const p of powers) expect(p.blood !== undefined, p.id).toBe(p.trad === 'sorcery');
  });
  it('gives a trigger to Reactions, and only to them', () => {
    for (const p of powers) expect(Boolean(p.trigger), p.id).toBe(p.reaction);
  });
  it('gives Tier 0 Powers to the classes of their tradition', () => {
    for (const p of powers) expect((p.cls ?? []).length > 0, p.id).toBe(p.tier === 0);
    for (const c of classes.filter((x) => x.powers)) {
      const own = powers.filter((p) => p.cls?.includes(c.id));
      expect(own, c.id).toHaveLength(3);
      expect(new Set(own.map((p) => p.trad)), c.id).toEqual(new Set([c.powers!.trad]));
    }
  });
  it('reads the stat line of every Summon', () => {
    expect(summons).toHaveLength(12);
    for (const s of summons) {
      expect(s.hp, s.id).toBeGreaterThan(0);
      expect(s.attacks.length, s.id).toBeGreaterThan(0);
      expect(plain(s.text), s.id).toMatch(new RegExp(`HP:? ${s.hp}\\b`));
      expect(plain(s.text), s.id).toMatch(new RegExp(`SPD:? ${s.spd}"`));
    }
    expect(summons.filter((s) => s.count > 1).map((s) => s.name)).toHaveLength(1);
    expect(one(summons, 'mon.summon.infernal-imp').by).toBe('tal.sorcerer.infernal-familiar');
  });
});

describe('ready-made Heroes', () => {
  it('prints back the stat line of every Hero of B.4', () => {
    const sign = (n: number): string => `${n < 0 ? '' : '+'}${n}`;
    for (const h of basic) {
      const at = h.lines[0];
      const stats = lines.slice(at - 1, h.lines[1]).findIndex((x) => x.startsWith('**HP:**')) + at;
      const scores = lines.slice(at - 1, h.lines[1]).findIndex((x) => x.startsWith('**STR:**')) + at;
      expect([bold(stats, 'HP'), bold(stats, 'AD'), bold(stats, 'SPD'), bold(stats, 'AP'), bold(stats, 'Luck'), bold(stats, 'NRG'), bold(stats, 'Coins')], h.id)
        .toEqual([`${h.hp}`, h.ad, `${h.spd}"`, `${h.ap}`, `${h.luck}`, `${h.nrg}`, `${h.coins}c`]);
      expect(['STR', 'DEX', 'INT', 'SPI'].map((s) => bold(scores, s)), h.id).toEqual(h.ab.map(sign));
      expect(h.senses, h.id).toBe(/\*\*Senses:\*\*/.test(line(stats)) ? bold(stats, 'Senses') : '');
      expect(h.unprinted, h.id).toBeUndefined();
    }
  });
  it('keeps every bullet of a profile', () => {
    for (const h of heroes) expect(h.items.length + h.powers.length + h.rules.length, h.id).toBe(count(h.lines[0], h.lines[1], /^- /));
  });
  it('gives Appendix B two Heroes of each class, and Appendix A two parties of two', () => {
    for (const c of classes) expect(basic.filter((h) => h.cls === c.id), c.id).toHaveLength(2);
    const learn = heroes.filter((h) => h.profile === 'learn');
    for (const p of new Set(learn.map((h) => h.party))) expect(learn.filter((h) => h.party === p).map((h) => h.leader ?? false)).toEqual([true, false]);
  });
  it('compares each Hero with chapters 6 and 7, and finds what is really there', () => {
    const odd = out.get('heroes-audit')!.oddities!;
    // One Hero wears armour that is too heavy for them, two bows do not say that they need two hands, and two notes are on the
    // Powers and the equipment of all Heroes of Basic Mode.
    expect(odd).toHaveLength(5);
    const load = (xs: { e: string; q: number; qual?: string }[]): string[] => [...new Set(xs.map((x) => `${x.e}+${x.qual ?? ''}`))].map((k) => `${k}: ${xs.filter((x) => `${x.e}+${x.qual ?? ''}` === k).reduce((n, x) => n + x.q, 0)}`).sort();
    const kits = (h: HeroGen): string[][] => packages.filter((p) => p.cls === h.cls).map((p) => load([...p.items, ...must(backgrounds.find((b) => b.id === h.bg), 'a background').items]));
    const own = basic.filter((h) => !kits(h).some((k) => k.join() === load(h.items).join()));
    expect(must(odd.find((o) => o.what.includes('starting package')), 'the equipment').what).toMatch(new RegExp(`^${own.length} of the ${basic.length} `));
    const armour = must(odd.find((o) => o.what.includes('does not meet')), 'the armour');
    const hero = must(heroes.find((h) => h.lines[0] <= armour.line && armour.line <= h.lines[1]), 'the Hero');
    const req = Number(must(/line (\d+)/.exec(armour.what), 'its row')[1]);
    expect(Number(line(req).split('|')[4])).toBe(hero.ab[0] + 1);
  });
  it('sees a changed number', () => {
    const list = structuredClone(heroes);
    const wrong = list.find((h) => h.profile === 'basic')!;
    wrong.hp += 1; wrong.items[0].dmg![0].type = 'fire';
    const data = new Map([...out].map(([k, v]) => [k, v.data]));
    const fake = { ...ctx, use: <T>(k: string): T => (k === 'profiles' ? { ...(data.get(k) as object), heroes: list } : data.get(k)) as T };
    const more = audit.run(fake).oddities!;
    expect(more).toHaveLength(out.get('heroes-audit')!.oddities!.length + 2);
  });
  it('keeps an item that chapter 7 does not have', () => {
    expect(items).toHaveLength(1);
    const [i] = items;
    expect(lines.filter((x) => x.includes(i.name))).toHaveLength(1);
    expect(one(heroes, i.hero).items.some((x) => x.e === i.id)).toBe(true);
  });
  it('names the full rule of every line, and says how it differs', () => {
    const full = new Map<string, string | undefined>([
      ...ancestryTraits.flatMap((t) => [[t.id, t.effect] as const, ...(t.options ?? []).map((o) => [o.id, o.effect] as const)]),
      ...backgrounds.map((b) => [b.id, b.rule] as const), ...talents.map((t) => [t.id, t.effect] as const), ...abilities.map((a) => [a.id, a.effect] as const),
    ]);
    let same = 0;
    for (const h of heroes) for (const r of h.rules) {
      const f = full.get(r.e);
      if (f === undefined || r.vs === 'own' || !r.text) continue;
      expect(plain(r.text).replace(/^Trigger: /, ''), `${h.name}, ${r.name}`).toContain(plain(f).replace(/^(Trigger|Dark Devotion): /, ''));
      same++;
    }
    expect(same).toBeGreaterThan(80);
  });
});

describe('the appendices as games', () => {
  it('reads the size and the rounds of both scenarios', () => {
    for (const q of quick) {
      expect(q.size[0], q.id).toBeGreaterThan(0);
      expect(q.rounds, q.id).toBeGreaterThan(0);
      expect(ctx.ms.slice(q.lines[0], q.lines[1]), q.id).toContain(`${q.rounds}`);
      for (const m of q.monsters) expect(profiles.some((p) => p.id === m), m).toBe(true);
    }
  });
  it('keeps the two rounds of the worked example', () => {
    expect(examples.filter((e) => e.round).map((e) => e.round)).toEqual([1, 2]);
  });
  it('leaves no paragraph of 8.3 to 8.7, A, and B without an entry', () => {
    const orphans = build(ctx, out).shared.get('data/generated/orphans.json') as Orphan[];
    // The lead of 8.3 belongs to the core.
    const open = orphans.filter((o) => o.mark === 'open' && /^(8\.[4-7]|A|B)(\.|$)/.test(o.sec));
    expect(open.map((o) => `${o.lines[0]}: ${o.text.slice(0, 60)}`)).toEqual([]);
    expect(orphans.filter((o) => o.sec === '8.3' && o.mark === 'open').every((o) => o.lines[1] < powers[0].lines[0])).toBe(true);
  });
});

describe('output', () => {
  it('is the same on every run', () => {
    const again = run();
    for (const m of mine) expect(toJson(again.get(m.name)!.files), m.name).toBe(toJson(out.get(m.name)!.files));
  });
  it('is on disk', () => {
    for (const [name, value] of Object.entries(files)) expect(readFileSync(join(GAME, 'data/generated', name), 'utf8'), name).toBe(toJson(value));
  });
  it('gives each oddity a line and a reading', () => {
    for (const m of mine) for (const o of out.get(m.name)!.oddities ?? []) {
      expect(line(o.line).length).toBeGreaterThan(0);
      expect(o.reading.length).toBeGreaterThan(0);
    }
  });
});

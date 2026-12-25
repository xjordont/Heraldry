import { describe, expect, it } from 'vitest';
import { ExtractError, IdSet, labelled, loadCtx, plain, records, toJson } from '../../extract/lib/index.ts';
import type { TableBlock } from '../../extract/lib/index.ts';
import { runModules } from '../../extract/run.ts';
import monsters from '../../extract/modules/monsters.ts';
import type { MonsterData } from '../../extract/modules/monsters.ts';
import { evalFormula, parseAbility, parseAgainst, parseAttack, parseFormula, parseMulti, parseSpeed, parseStep } from '../../extract/parse/monsters.ts';
import type { Owner } from '../../extract/parse/monsters.ts';
import scenario from '../../extract/modules/monsters.scenario.ts';
import type { MonsterAttackGen, MonsterEntry, RandomMonsterTable, ScenarioMonster, UniversalAbility } from '../../src/data/gen.ts';

const ctx = loadCtx();
const run = (): ReturnType<typeof runModules> => runModules(ctx, [monsters, scenario]);
const out = run();
const main = out.get('monsters')!;
const extra = out.get('monsters.scenario')!;
const all = main.files['monsters.json'] as MonsterEntry[];
const sas = main.files['universal-abilities.json'] as UniversalAbility[];
const tables = main.files['random-monsters.json'] as RandomMonsterTable[];
const scen = extra.files['scenario-monsters.json'] as ScenarioMonster[];
const { lore } = main.data as MonsterData;
const both = [...all, ...scen];

const must = <T>(x: T | undefined, what: string): T => { if (x === undefined) throw new Error(`no ${what}`); return x; };
/** The Monster whose entry holds a line of the manuscript. */
const at = <T extends { lines: [number, number] }>(list: T[], line: number): T => must(list.find((m) => m.lines[0] <= line && line <= m.lines[1]), `Monster at ${line}`);
const attackAt = (line: number): MonsterAttackGen => must(both.flatMap((m) => m.attacks).find((a) => a.line === line), `attack at ${line}`);
const owner = (): Owner => ({ id: 'mon.test', ids: new IdSet(), ledger: [] });
const lineOf = (n: number): string => ctx.ms.line(n);
/** Bullets of some lines, counted without the parser. */
const count = (from: number, to: number, re: RegExp): number => ctx.ms.lines.slice(from - 1, to).filter((x) => re.test(x)).length;

describe('counts of section 7', () => {
  it('finds every part of the bestiary', () => {
    expect(all.filter((m) => m.climate !== 'boss')).toHaveLength(120);
    expect(all.filter((m) => m.climate === 'boss')).toHaveLength(15);
    expect(all.flatMap((m) => m.attacks)).toHaveLength(191);
    expect(all.filter((m) => m.multiAttack)).toHaveLength(48);
    expect(all.flatMap((m) => m.ai)).toHaveLength(100);
    expect(all.flatMap((m) => m.abilities)).toHaveLength(562);
    expect(sas).toHaveLength(57);
  });
  it('finds 20 Monsters in each Climate', () => {
    for (const climate of lore.climates.values()) expect(all.filter((m) => m.climate === climate), climate).toHaveLength(20);
  });
  it('finds 30 random tables, 300 rows, and 1,200 cells', () => {
    expect(tables).toHaveLength(30);
    expect(tables.flatMap((t) => t.rows)).toHaveLength(300);
    expect(tables.flatMap((t) => t.rows.flatMap((r) => r.cells))).toHaveLength(1200);
  });
  it('finds the 37 stat rows and the 10 one-line profiles of chapter 10', () => {
    const own = scen.filter((m) => !m.base);
    expect(own.filter((m) => m.lines[0] !== m.lines[1])).toHaveLength(37);
    expect(own.filter((m) => m.lines[0] === m.lines[1]).map((m) => m.lines[0])).toEqual([11222, 11260, 11271, 11293, 12333, 13354, 13797, 14209, 14295, 14519]);
    expect(scen.filter((m) => m.base)).toHaveLength(1);
  });
  it('accounts for every bullet of the bestiary', () => {
    const s = ctx.sec('9.7');
    const parts = all.reduce((n, m) => n + m.attacks.length + m.abilities.length + m.ai.length + (m.multiAttack ? 1 : 0), 0);
    expect(parts).toBe(count(all[0].lines[0], s.end, /^- /));
  });
});

describe('Monsters', () => {
  it('has unique ids that begin with the id of their Monster', () => {
    const ids = [...both, ...all.flatMap((m) => [...m.attacks, ...m.abilities, ...m.ai]), ...scen.filter((m) => !m.base).flatMap((m) => [...m.attacks, ...m.abilities, ...m.ai])].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of both) {
      expect(m.id).toMatch(/^mon\.[a-z0-9-]+$/);
      for (const p of [...m.attacks, ...m.abilities, ...m.ai]) expect(p.id.startsWith(`${('base' in m ? m.base : undefined) ?? m.id}.`)).toBe(true);
    }
  });
  it('keeps the printed stat row', () => {
    for (const m of all) {
      const table = must(ctx.at(m.lines[0]).body.find((b): b is TableBlock => b.t === 'table'), 'table');
      const { cell } = records(table)[0];
      expect(plain(cell.HP)).toBe(String(m.hp));
      expect([String(m.av), `${m.spd}"`, String(m.lvl), `${m.cv}c`, 'SMLH'[m.sz]]).toEqual([cell.AV, cell.SPD, cell.LVL, cell.CV, cell.Sz]);
    }
  });
  it('keeps every bullet as printed', () => {
    for (const m of both) for (const p of [...m.attacks, ...m.abilities, ...m.ai, ...(m.multiAttack ? [m.multiAttack] : [])]) {
      const [first, ...more] = p.text.split('\n\n');
      // A one-line profile holds its parts inside the line, where bold words can hold the label too: '**Special Ability: Small**'.
      if (m.lines[0] === m.lines[1] && p.line === m.lines[0]) expect(plain(lineOf(p.line))).toContain(plain(first));
      else expect(lineOf(p.line).replace(/^ *(?:-|\d+\.) /, '')).toBe(first);
      if (more.length) expect(more).toEqual([lineOf(m.lines[1])]);
    }
  });
  it('gives a Boss its HP by Boss Scale, and everyone else a number', () => {
    for (const m of all) {
      if (m.climate !== 'boss') { expect(typeof m.hp).toBe('number'); expect(m.f).toBeUndefined(); continue; }
      const hp = parseInt(String(m.hp), 10);
      expect(m.hp).toBe(`${hp} × Boss Scale`);
      expect(evalFormula(m.f!.hp!.expr, { scale: 3 })).toBe(3 * hp);
      expect([m.lvl, m.cv, m.role]).toEqual([10, 200, 'Boss']);
    }
  });
  it('reads movement modes from the abilities', () => {
    for (const m of all) for (const [mode, inches] of Object.entries(m.move ?? {})) expect(m.abilities.some((a) => a.sa === `sa.${mode}` && a.x === inches)).toBe(true);
    expect(at(all, 8653)).toMatchObject({ spd: 1, move: { climb: 1 } });
  });
  it('tags everyone as living, undead, or a construct', () => {
    for (const m of both) expect(m.tags.filter((t) => t === 'living' || t === 'undead' || t === 'construct'), m.id).toHaveLength(1);
    expect(all.filter((m) => m.tags.includes('undead'))).toHaveLength(count(all[0].lines[0], ctx.sec('9.7').end, /^- \*\*Undead[.:]/));
  });
  it('numbers AI Steps from 1, with gates from 2 to 6', () => {
    for (const m of both) expect(m.ai.map((s) => s.n)).toEqual(m.ai.map((_, i) => i + 1));
    for (const s of all.flatMap((m) => m.ai)) {
      const gate = /on d6 (\d)\+/.exec(lineOf(s.line));
      expect(s.gate).toBe(gate ? parseInt(gate[1], 10) : undefined);
    }
    // Only one step says both that the activation ends, and that it does not.
    expect(both.flatMap((m) => m.ai).filter((s) => !s.then).map((s) => s.line)).toEqual([8074]);
  });
  it('resolves every attack of a Multi-Attack', () => {
    for (const m of both) if (m.multiAttack) for (const s of m.multiAttack.seq) expect(m.attacks.map((a) => a.id)).toContain(s.atk);
    expect(both.filter((m) => m.multiAttack && !m.multiAttack.seq.length).map((m) => m.multiAttack!.line)).toEqual([13854]);
  });
});

describe('universal abilities', () => {
  it('links a bullet exactly when 9.6 has its name', () => {
    const names = new Map(sas.flatMap((s) => [s.name, ...(s.aka ?? [])].map((n) => [n, s.id] as const)));
    for (const a of both.flatMap((m) => m.abilities)) expect(a.sa).toBe(names.get(a.name));
  });
  it('gives a value to every link that needs one', () => {
    const by = new Map(sas.map((s) => [s.id, s]));
    for (const a of both.flatMap((m) => m.abilities)) if (a.sa) expect(a.x !== undefined, `${a.id} at ${a.line}`).toBe(by.get(a.sa)!.param !== undefined);
  });
  it('takes the value from the text when the name prints none', () => {
    const inText = all.flatMap((m) => m.abilities).filter((a) => a.xInText);
    expect(inText.filter((a) => a.line === 8160 || a.line === 10065).map((a) => a.x)).toEqual([5, 5]);
    expect(inText.filter((a) => a.x === 6)).toHaveLength(9);
    expect(inText).toHaveLength(11);
    for (const a of inText) expect(plain(a.text)).toContain(String(a.x));
  });
  it('knows which ones make a type of creature', () => {
    expect(sas.filter((s) => s.tag).map((s) => s.id)).toEqual(['beast', 'construct', 'fey', 'fiend', 'lycanthrope', 'ooze', 'plant', 'undead'].map((x) => `sa.${x}`));
    expect(sas.find((s) => s.aka)!.aka).toHaveLength(2);
  });
});

describe('traps', () => {
  it('keeps the target of the Vaultfang apart from the damage (8665)', () => {
    expect(attackAt(8665)).toMatchObject({ kind: 'melee', range: null, dmg: [{ type: 'piercing' }], extra: plainAfter(8665) });
  });
  it('reads a Thrown range after the damage (9448)', () => {
    expect(attackAt(9448)).toMatchObject({ kind: 'both', thrown: true, reach: 1, range: 6, extra: '' });
  });
  it('reads a rolled damage type, an attack without a target, and an attack of one copy', () => {
    const vials = attackAt(13501);
    expect(vials.dmg).toEqual([]);
    expect(vials.rolled!.types).toHaveLength(4);
    expect(attackAt(13635)).toMatchObject({ copy: 2, extra: '' });
    expect(attackAt(13635).each).toMatch(/^Each enemy /);
  });
  it('joins the paragraph after a list to its last bullet (14128)', () => {
    const m = at(scen, 14128);
    expect(m.lines[1]).toBe(14128);
    expect(m.abilities[m.abilities.length - 1].text.endsWith(lineOf(14128))).toBe(true);
  });
  it('gives the Elite Guards the AV and Speed of either Commander (13199)', () => {
    const m = at(scen, 13199);
    expect(m).toMatchObject({ spd: null, count: 2, like: { av: -1, spd: 0 } });
    expect(m.like!.of).toEqual([at(scen, 13161).id, at(scen, 13181).id]);
  });
  it('makes a repeated name unique by its place', () => {
    expect(at(scen, 14422).id).toBe(`${must(all.find((m) => m.name === at(scen, 14422).name), 'bestiary Monster').id}-mire-3`);
    expect([at(scen, 11293).id, at(scen, 14519).id].map((x) => x.replace(/^mon\.[a-z]+-[a-z]+/, ''))).toEqual(['-sec-greenmark-17', '-mire-4']);
  });
});
function plainAfter(line: number): string { return lineOf(line).replace(/^.*? damage\. /, ''); }

describe('formulas', () => {
  const v = (raw: string, apl: number, size = 1): number => evalFormula(parseFormula(raw, 1).expr, { apl, size });
  it('round down after every division, and keep the printed text', () => {
    expect(parseFormula('(5 × Party Size × (4 + (1 × APL))) / 2', 1).expr).toBe('5 * size * (4 + 1 * apl) / 2');
    expect(v('(5 × Party Size × (4 + (1 × APL))) / 2', 3, 1)).toBe(17);
    expect(v('(5 × Party Size × (4 + (1 × APL))) / 2', 3, 4)).toBe(70);
    expect(v('1 + (APL/3, rounded down)', 5)).toBe(2);
    expect(v('10 - (APL - 1)', 4)).toBe(7);
    expect(v('8 / (4 / 2)', 1)).toBe(4);
    expect(['APL + 1 (min 3, max 7)'].flatMap((x) => [1, 4, 10].map((apl) => v(x, apl)))).toEqual([3, 5, 7]);
    expect(parseFormula('2 × (2 + (4 × APL)) Coins each', 1)).toEqual({ raw: '2 × (2 + (4 × APL)) Coins each', expr: '2 * (2 + 4 * apl)', note: 'each' });
    expect(parseFormula('0c (see Victory Conditions)', 1)).toMatchObject({ expr: '0', note: 'see Victory Conditions' });
    expect(parseFormula('None', 1)).toEqual({ raw: 'None', expr: '0', note: 'None' });
  });
  it('have a value in every scenario, at every APL and Party Size', () => {
    for (const m of scen) for (const key of ['hp', 'av', 'lvl', 'cv'] as const) {
      const f = m.f?.[key];
      if (typeof m[key] === 'number') expect(f).toBeUndefined();
      else if (!m.like || key !== 'av') expect(f!.raw).toBe(m[key]);
      if (f) for (let apl = 1; apl <= 10; apl++) for (let size = 1; size <= 4; size++) expect(evalFormula(f.expr, { apl, size })).toBeGreaterThanOrEqual(key === 'hp' ? 1 : 0);
    }
  });
  it('refuses what it cannot read', () => {
    for (const bad of ['5 × Level', '(5 × APL', '5 APL', '']) expect(() => parseFormula(bad, 77)).toThrow(ExtractError);
  });
});

describe('random tables', () => {
  it('covers APL 1 to 10 and every d10 result in every Climate', () => {
    for (const climate of lore.climates.values()) expect(tables.filter((t) => t.climate === climate).map((t) => t.apl)).toEqual([[1, 2], [3, 4], [5, 6], [7, 8], [9, 10]]);
    for (const t of tables) expect(t.rows.map((r) => r.roll)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
  it('prints back every cell from its ids and counts', () => {
    const names = new Map(all.map((m) => [m.id, m]));
    for (const t of tables) for (const r of t.rows) {
      const cells = r.cells.map((c) => c.group.map((g) => `${g.n} ${names.get(g.mon)!.name}`).join(', '));
      expect(lineOf(r.line)).toBe(`| ${r.roll} | ${cells.join(' | ')} |`);
      for (const c of r.cells) for (const g of c.group) expect(names.get(g.mon)!.climate).toBe(t.climate);
    }
  });
});

describe('parts', () => {
  it('reads speeds', () => {
    expect(parseSpeed('6" (Climb 6")', 1)).toEqual({ spd: 6, move: { climb: 6 } });
    expect(parseSpeed('4"; Burrow (3")', 1)).toEqual({ spd: 4, move: { burrow: 3 } });
    expect(parseSpeed('Fly 7"', 1)).toEqual({ spd: 7, move: { fly: 7 }, flies: true });
    expect(parseSpeed('6" (ignores forest **Difficult Terrain**)', 1).spdNote).toBe('ignores forest **Difficult Terrain**');
    expect(() => parseSpeed('6" (Hover 6")', 5)).toThrow(/line 5/);
  });
  it('reads attacks', () => {
    const read = (x: string): MonsterAttackGen => parseAttack(lore, owner(), { x, n: 9176 });
    expect(read('**Lash:** **Reach**, 1d10 + 4 ice damage. When it hits, stop.')).toMatchObject({ kind: 'melee', reach: 2, range: null, extra: 'When it hits, stop.' });
    expect(read('**Bow:** **Ranged 18"**, 1d6 + 1d4 fire damage.')).toMatchObject({ kind: 'ranged', reach: 0, range: 18, extra: '' });
    expect(read('**Bow:** 1d6 + APL/2 fire damage, **Ranged 8"**.')).toMatchObject({ kind: 'ranged', range: 8, extra: '' });
    for (const bad of ['**Lash:** 1d6 sharp damage.', '**Lash:** ice damage.', '**Bow:** **Ranged 8"**, 1d6 fire damage, **Ranged 9"**.', 'Lash']) expect(() => read(bad), bad).toThrow(ExtractError);
  });
  it('refuses a Multi-Attack with an attack that is not there', () => {
    const one = parseAttack(lore, owner(), { x: '**Lash:** 1d6 ice damage.', n: 9176 });
    expect(parseMulti(lore, owner(), { x: '**Multi-Attack:** Makes two **Lash** attacks during their attack step.', n: 9176 }, [one]).seq).toEqual([{ atk: one.id, n: 2 }]);
    expect(() => parseMulti(lore, owner(), { x: '**Multi-Attack:** Makes two **Kick** attacks.', n: 9176 }, [one])).toThrow(/Kick/);
    expect(() => parseMulti(lore, owner(), { x: '**Multi-Attack:** Attacks twice.', n: 9176 }, [one])).toThrow(ExtractError);
  });
  it('refuses an ability with a value that 9.6 does not take, or without one that it needs', () => {
    const read = (x: string): unknown => parseAbility(lore, owner(), { x, n: 9176 });
    expect(read('**Fly (8").**')).toMatchObject({ sa: 'sa.fly', x: 8 });
    expect(read('**Odd Thing (Aura 3"):** Text.')).toMatchObject({ aura: 3, x: 3 });
    for (const bad of ['**Fly.**', '**Small (3").**', '**Darkvision (12").**', '**Odd Thing (sometimes):** Text.', 'No name']) expect(() => read(bad), bad).toThrow(ExtractError);
  });
  it('splits what Immune, Resistant, and Vulnerable name', () => {
    expect(parseAgainst(lore, 'acid, **Frightened**, and non-magical weapon damage.', 1)).toEqual({ dmg: ['acid'], cond: ['frightened'], other: ['non-magical weapon damage'] });
    expect(() => parseAgainst(lore, 'acid, cheese', 3)).toThrow(/cheese/);
  });
  it('refuses an AI Step that says nothing about the activation', () => {
    expect(() => parseStep(lore, owner(), { x: '**Roar (AI Step 1):** Everyone hears it.', n: 9176 })).toThrow(ExtractError);
    expect(parseStep(lore, owner(), { x: '**Roar [Recharge 5–6]:** Loud. Then end this activation.', n: 9176 }, 1)).toMatchObject({ n: 1, recharge: [5, 6], then: 'ends' });
  });
});

describe('module', () => {
  it('gives the prose of 9.7 and 9.8 to rules, and nothing that is in a stat block', () => {
    const ids = main.rules!.map((r) => r.id);
    expect(ids.filter((x) => x.startsWith('rule.9-7'))).toHaveLength(5);
    expect(ids).toContain('rule.9-8');
    for (const r of main.rules!) for (const m of all) expect(r.lines[1] < m.lines[0] || r.lines[0] > m.lines[1], `${r.id} and ${m.id}`).toBe(true);
  });
  it('names a line for every oddity', () => {
    for (const o of [...main.oddities!, ...extra.oddities!]) { expect(lineOf(o.line)).not.toBe(''); expect(o.what && o.reading).toBeTruthy(); }
    expect(new Set(extra.oddities!.map((o) => o.line))).toContain(14128);
  });
  it('writes the same files twice', () => {
    const again = run();
    for (const name of ['monsters', 'monsters.scenario']) expect(toJson(again.get(name)!.files)).toBe(toJson(out.get(name)!.files));
  });
  it('keeps every Target Priority as a part with an id', () => {
    const some = scen.filter((m) => m.priority);
    expect(some).toHaveLength(count(ctx.sec('10').n, ctx.sec('10').end, /^\*\*Target Priority:\*\* /));
    for (const m of some) {
      expect(m.priority!.id).toBe(`${m.id}.target-priority`);
      expect(m.priority!.text).toBe(ctx.ms.line(m.priority!.line));
      expect(labelled(labelled(m.priority!.text)!.text)).toBeNull();
    }
  });
});

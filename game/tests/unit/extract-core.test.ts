import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import codex, { checkRoundTrip, manuscriptWords } from '../../extract/codex.ts';
import { findOrphans, mergeLedger, ruleRoots } from '../../extract/ledger.ts';
import {
  anchorSlug, boldTerms, checkRolls, child, entry, entryOf, ExtractError, expectCount, fieldMap, fields, findDmg, GAME, hashText, IdSet,
  isExample, isFlavour, isIntro, labelled, ledger, loadCtx, num, onlyTable, parseBlocks, parseCost, parseDice, parseDmg, parseReq,
  parseTraits, parseWeaponDamage, plain, records, REPO, rollRange, ruleId, sha256, slug, spans, subtree, titleSlug, toJson,
} from '../../extract/lib/index.ts';
import type { ExtractModule, ListBlock, ParaBlock } from '../../extract/lib/index.ts';
import rules from '../../extract/rules.ts';
import { build, runModules } from '../../extract/run.ts';
import traits from '../../extract/modules/traits.ts';
import type { CodexBlock, GlossaryTerm, LedgerEntry, RuleGen } from '../../src/data/gen.ts';
import { lineMap } from '../../extract/lib/relines.ts';

const ctx = loadCtx();
const core = [codex, rules, traits];
const first = build(ctx, runModules(ctx, core));
const prose = first.shared.get('data/generated/rules.json') as RuleGen[];
const entries = first.shared.get('data/ledger/entries.json') as LedgerEntry[];
const rule = (id: string): RuleGen => { const r = prose.find((x) => x.id === id); if (!r) throw new Error(`no ${id}`); return r; };
const inventory = <T>(name: string): T => JSON.parse(readFileSync(join(REPO, 'production/inventory', name), 'utf8')) as T;
/** production/inventory comes from the book build, which may stand on an earlier revision: its summary names the manuscript by sha256. Its lines are carried to the active one. */
const built = ((): ((n: number) => number) => {
  const sha = inventory<{ sha256: string }>('summary.json').sha256, rev = (JSON.parse(readFileSync(join(REPO, 'source/versions.json'), 'utf8')) as { revisions: { number: number; sha256: string }[] }).revisions.find((r) => r.sha256 === sha);
  if (!rev) throw new Error(`production/inventory/summary.json names a manuscript that source/versions.json does not hold (${sha})`);
  return lineMap(rev.number);
})();

describe('manuscript', () => {
  it('is the active snapshot, read whole', () => {
    expect(ctx.ms.sha256).toBe(sha256(readFileSync(join(REPO, ctx.ms.path))));
    expect(ctx.ms.lines.join('\n')).toBe(readFileSync(join(REPO, ctx.ms.path), 'utf8'));
    expect(ctx.ms.line(1)).toMatch(/^# /);
  });
});

describe('blocks', () => {
  it('keeps nested lists, lazy lines, and later paragraphs of an item inside the item', () => {
    const [p, ul, end] = parseBlocks(['Lead:', '- **A:** one', 'lazy', '  - inner', '', '  after', '- two', '', 'End'], 10) as [ParaBlock, ListBlock, ParaBlock];
    expect(p).toMatchObject({ t: 'p', n: 10, end: 10 });
    expect(ul.items.map((i) => [i.n, i.end, i.x])).toEqual([[11, 15, '**A:** one\nlazy'], [16, 16, 'two']]);
    expect(ul.items[0].sub.map((b) => [b.t, b.n])).toEqual([['ul', 13], ['p', 15]]);
    expect(end).toMatchObject({ x: 'End', n: 18 });
  });
  it('keeps the first number of an ordered list, and line breaks', () => {
    expect(parseBlocks(['6. six', '7. seven'])[0]).toMatchObject({ t: 'ol', start: 6 });
    expect(parseBlocks(['**A**<br>', '**B:** 1'])[0]).toMatchObject({ t: 'p', x: '**A**\n**B:** 1', end: 2 });
  });
  it('throws with the line on a broken table', () => {
    expect(() => parseBlocks(['| a | b |', '| --- | --- |', '| 1 |'], 5)).toThrow('RC line 7: row has 1 cells, its header has 2');
    expect(() => parseBlocks(['| a | b |', 'text'], 5)).toThrow('RC line 5');
  });
});

describe('sections', () => {
  it('match the headings of the book build', () => {
    const want = inventory<{ anchor: string; level: number; title: string; line: number }[]>('headings.json');
    expect(ctx.sections.map((s) => [s.anchor, s.level, s.title, s.n])).toEqual(want.map((h) => [h.anchor, h.level, h.title, built(h.line)]));
  });
  it('split a heading into its number, name, and tag', () => {
    expect(ctx.sec('4.3.1')).toMatchObject({ num: '4.3.1', name: 'Interact', tag: '[1 AP]' });
    expect(ctx.sec('A').level).toBe(2);
    expect(child(ctx.sec('9.5'), 'Perception')).toMatchObject({ title: 'B. Perception', parent: { num: '9.5' } });
    expect(child(ctx.sec('9.5'), 'Perception').num).toBeUndefined();
    expect(() => ctx.sec('99.1')).toThrow('99.1');
    expect(() => child(ctx.sec('9.5'), 'Nothing')).toThrow(`RC line ${ctx.sec('9.5').n}`);
  });
  it('cover each line once, and nest', () => {
    for (const s of ctx.sections) {
      expect(s.end).toBeGreaterThanOrEqual(s.bodyEnd);
      if (s.parent) expect(s.n > s.parent.n && s.end <= s.parent.end).toBe(true);
      expect(ctx.at(s.bodyEnd)).toBe(s);
      expect(ctx.ms.line(s.end).trim()).not.toBe('');
    }
    expect(subtree(ctx.sections[0])).toHaveLength(ctx.sections.length);
  });
});

describe('inline marks', () => {
  it('close in every block of the book', () => {
    expect(spans('***Name** is* here')).toEqual([{ x: 'Name', b: true, i: true }, { x: ' is', b: false, i: true }, { x: ' here', b: false, i: false }]);
    expect(spans('**open')).toBeNull();
    expect(plain('**A** *b* [c](#d)')).toBe('A b c');
    expect(boldTerms('**A**, b, and **C D**')).toEqual(['A', 'C D']);
  });
  it('tell flavour, examples, and introductions by shape', () => {
    expect(isFlavour('*A **Dark** wood.*')).toBe(true);
    expect(isFlavour('***Wolf** is grey.*')).toBe(true);
    expect(isFlavour('*Note* the rule.')).toBe(false);
    expect(isFlavour('*Example, Sweep:* *A Hero swings.*')).toBe(false);
    expect(isExample('*Example, Sweep:* *A Hero swings.*')).toBe(true);
    expect(isIntro('Every round follows this sequence:')).toBe(true);
    expect(isIntro('The Chapel restores the injured.')).toBe(true);
    expect(isIntro('Potion effects expire at the end of the round.')).toBe(false);
    expect(isIntro('Gain **Hidden**.')).toBe(false);
  });
  it('split labels', () => {
    expect(labelled('**Bite [1 AP Reaction]:** 1d6')).toEqual({ name: 'Bite', tag: '[1 AP Reaction]', text: '1d6', closed: true });
    expect(labelled('**Leap (6").** Move.')).toEqual({ name: 'Leap', paren: '6"', text: 'Move.', closed: true });
    expect(labelled('**Interact [2 AP]**: x')).toMatchObject({ name: 'Interact', tag: '[2 AP]', text: 'x', closed: true });
    expect(labelled('**Hidden** is a state.')).toMatchObject({ closed: false });
    expect(labelled('plain')).toBeNull();
  });
  it('split fields, and join a line without a label to the field above', () => {
    const block = parseBlocks(['**HP:** 16 | **Speed:** 5" | **Sz:** M', '**Note:** one', 'two'], 3)[0];
    expect(fields(block)).toEqual([{ label: 'HP', text: '16', n: 3 }, { label: 'Speed', text: '5"', n: 3 }, { label: 'Sz', text: 'M', n: 3 }, { label: 'Note', text: 'one\ntwo', n: 4 }]);
    expect(() => fieldMap(parseBlocks(['**A:** 1', '**A:** 2'], 3)[0])).toThrow('RC line 4');
    expect(() => fields(parseBlocks(['no label'], 9)[0])).toThrow('RC line 9');
  });
});

describe('slugs and ids', () => {
  it('drop apostrophes and turn other marks into one hyphen', () => {
    expect(slug("Hollow Crown's Seal")).toBe('hollow-crowns-seal');
    expect(slug('**Throwing Knives** (3)')).toBe('throwing-knives-3');
    expect(titleSlug('Poisoned [dX]')).toBe('poisoned');
    expect(anchorSlug('2.1.1 Core Stats and Abbreviations')).toBe('211-core-stats-and-abbreviations');
    fc.assert(fc.property(fc.string(), (x) => { const s = slug(x); return slug(s) === s && /^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/.test(s); }));
  });
  it('collide loudly', () => {
    const ids = new IdSet();
    ids.claim('wpn.mace', 5);
    expect(() => ids.claim('wpn.mace', 9)).toThrow('RC line 9: id wpn.mace is already used at line 5');
    expect(() => ids.claim('wpn.Mace', 9)).toThrow('malformed');
  });
});

describe('dice, damage, costs, and requirements', () => {
  it('reads dice', () => {
    expect(parseDice('d12+5', 1)).toEqual({ raw: 'd12+5', dice: [[1, 12]], flat: 5 });
    expect(parseDice('2d6 + STR', 1)).toEqual({ raw: '2d6 + STR', dice: [[2, 6]], flat: 0, add: ['STR'] });
    expect(parseDice('**1d10 + APL/3**', 1)).toMatchObject({ dice: [[1, 10]], add: ['APL/3'] });
    expect(parseDice('1d6 + half your Level + 2', 1)).toMatchObject({ dice: [[1, 6]], flat: 2, add: ['LVL/2'] });
    expect(() => parseDice('2d6 + luck', 7)).toThrow('RC line 7');
    expect(() => parseDice('', 7)).toThrow('RC line 7');
    fc.assert(fc.property(fc.integer({ min: 1, max: 9 }), fc.constantFrom(3, 4, 6, 8, 10, 12, 20), fc.integer({ min: -9, max: 9 }), (n, d, k) => {
      expect(parseDice(`${n}d${d}${k < 0 ? ` - ${-k}` : `+${k}`}`, 1)).toMatchObject({ dice: [[n, d]], flat: k });
    }));
  });
  it('reads damage in prose', () => {
    expect(parseDmg('2d6 + STR fire damage', ctx.types, 1)).toEqual([{ raw: '2d6 + STR', dice: [[2, 6]], flat: 0, add: ['STR'], type: 'fire' }]);
    expect(parseDmg('2d8 + 4 piercing damage + 1d6 necrotic damage', ctx.types, 1)).toMatchObject([{ dice: [[2, 8]], flat: 4, type: 'piercing' }, { dice: [[1, 6]], type: 'necrotic' }]);
    expect(() => parseDmg('2d6 purple damage', ctx.types, 3)).toThrow('RC line 3');
  });
  it('finds every typed damage roll of the book', () => {
    const type = [...ctx.types.names].join('|');
    const re = new RegExp(`\\d*d\\d+(?: ?[+] ?[A-Za-z0-9/]+)*(?: \\+ half your Level)? (?:${type}) damage`, 'g');
    let want = 0;
    ctx.ms.lines.forEach((x, k) => {
      const at = [...plain(x).matchAll(re)].map((m) => m.index);
      want += at.length;
      const got = findDmg(x, ctx.types, k + 1).map((f) => f.at);
      expect(at.filter((i) => !got.includes(i)), `line ${k + 1}`).toEqual([]);
    });
    expect(want).toBeGreaterThan(700);
  });
  it('reads weapon cells, and every weapon row of 7.8 and 7.9', () => {
    expect(parseWeaponDamage('1d8+1 (S)', ctx.types, 1)).toEqual({ dmg: [{ raw: '1d8+1', dice: [[1, 8]], flat: 1, type: 'slashing' }] });
    expect(parseWeaponDamage('1d8/1d10 (S)', ctx.types, 1)).toMatchObject({ dmg: [{ dice: [[1, 8]] }], two: [{ dice: [[1, 10]], type: 'slashing' }] });
    expect(parseWeaponDamage('1d6 (P/S)', ctx.types, 1)).toMatchObject({ choice: ['piercing', 'slashing'] });
    expect(parseWeaponDamage('-', ctx.types, 1)).toBeNull();
    expect(() => parseWeaponDamage('1d6 (Q)', ctx.types, 4)).toThrow('RC line 4');
    for (const s of ['7.8', '7.9']) for (const r of records(onlyTable(ctx.sec(s)))) {
      parseWeaponDamage(r.cell.Damage, ctx.types, r.n);
      parseTraits(r.cell.Traits, r.n);
      num(r.cell['STR Req'], r.n);
    }
  });
  it('reads traits, costs, requirements, numbers, and die results', () => {
    expect(parseTraits('**Agile**, **Thrown 12"**, **Off-Hand**', 1)).toEqual([{ t: 'agile' }, { t: 'thrown', x: 12 }, { t: 'off-hand' }]);
    expect(parseCost('[2 AP, 5 NRG, Blood: 4]', 1)).toEqual({ ap: 2, nrg: 5, blood: 4 });
    expect(parseCost('[1 AP Reaction, 3 NRG]', 1)).toEqual({ ap: 1, reaction: true, nrg: 3 });
    expect(() => parseCost('[1 AP, soon]', 6)).toThrow('RC line 6');
    expect(parseReq('**INT 2, SPI 3**', 1)).toEqual({ INT: 2, SPI: 3 });
    expect(parseReq('0 / 3 / 0 / 0', 1)).toEqual({ DEX: 3 });
    expect(parseReq('-', 1)).toEqual({});
    expect(() => parseReq('LCK 2', 8)).toThrow('RC line 8');
    expect([num('12c', 1), num('-2', 1), num('10"', 1), num('-', 1)]).toEqual([12, -2, 10, null]);
    expect(rollRange('16–20', 1)).toEqual([16, 20]);
    expect(() => checkRolls([[1, 3], [5, 6]], 6, 2)).toThrow('RC line 2');
    expect(() => expectCount('rows', 3, 4, 2)).toThrow('RC line 2: expected 4 rows, found 3');
  });
  it('takes damage types from 5.4.3', () => {
    expect(ctx.types.names.size).toBe(12);
    expect(ctx.types.byAbbr.get('Po')).toBe('poison');
  });
});

describe('codex', () => {
  const blocks = first.files.get('data/generated/codex.json') as CodexBlock[];
  it('reproduces every word of the manuscript in order', () => {
    // An independent count: every run of characters that is not space, a list mark, a heading mark, or table ruling.
    const words = ctx.ms.lines.join('\n').replace(/^\|[\s:|-]+\|$/gm, '').replace(/^\|.*\|$/gm, (x) => x.replace(/\|/g, ' ')).replace(/^\s*(?:-{3,}|#{1,6}|-|>)(?=\s|$)/gm, '')
      .replace(/<br>/g, ' ').split(/\s+/).filter(Boolean);
    expect(manuscriptWords(ctx.ms.lines).map((w) => w.w)).toEqual(words);
    expect(checkRoundTrip(blocks, ctx.ms.lines)).toBe(words.length);
  });
  it('fails the round trip, with a line, when a word is lost', () => {
    const cut = structuredClone(blocks);
    const at = cut.findIndex((b) => b.t === 'p' && b.n > 5000);
    const p = cut[at] as { x: string; n: number };
    p.x = p.x.replace(/\S+$/, '');
    expect(() => checkRoundTrip(cut, ctx.ms.lines)).toThrow(ExtractError);
  });
  it('gives every heading and table a unique anchor, and matches the tables of the book build', () => {
    const ids = blocks.flatMap((b) => (b.t === 'h' || b.t === 'table' ? [b.id] : []));
    expect(new Set(ids).size).toBe(ids.length);
    const want = inventory<{ src: [number, number]; columns: number; rows: number; header: string[] }[]>('tables.json');
    const got = blocks.flatMap((b) => (b.t === 'table' ? [[b.n, b.h.length, b.r.length, b.h.map(plain)]] : []));
    expect(got).toEqual(want.map((t) => [built(t.src[0]), t.columns, t.rows, t.header.map(plain)]));
  });
  it('indexes the glossary and the headings', () => {
    const { terms, sections } = first.files.get('data/generated/glossary.json') as { terms: GlossaryTerm[]; sections: Record<string, string> };
    const ids = new Set(blocks.flatMap((b) => (b.t === 'h' ? [b.id] : [])));
    for (const t of terms) for (const a of [t.anchor, ...(t.see ?? [])]) expect(ids.has(a), `${t.term} -> ${a}`).toBe(true);
    const find = (x: string): GlossaryTerm | undefined => terms.find((t) => t.term === x);
    expect(find('Bleeding')?.anchor).toBe('bleeding');
    expect(find('Bleeding')?.def).toBeTruthy();
    expect(find('Mitigation Order')?.anchor).toBe(ctx.sec('5.1.1').anchor);
    expect(sections['10.6.10']).toBe(ctx.sec('10.6.10').anchor);
    const glossary = ctx.sections.find((s) => s.name.startsWith('Glossary'))!;
    expect(terms.filter((t) => t.def)).toHaveLength(ctx.ms.lines.slice(glossary.n, glossary.end).filter((x) => /^\*\*[^*]+:\*\*/.test(x)).length);
  });
});

describe('rules in prose', () => {
  it('has the counts of the brief', () => {
    const count = (kind: string): number => prose.filter((r) => r.kind === kind).length;
    expect([count('condition'), count('action'), count('reaction'), count('injury')]).toEqual([16, 14, 4, 20]);
    expect(prose.filter((r) => r.negative)).toHaveLength(13);
  });
  it('leaves no numbered or titled subsection of its chapters without an entry', () => {
    const anchors = new Set(prose.map((r) => r.anchor));
    const chapters = ['1.4', '1.5', '1.6', '2', '3', '4', '5'].flatMap((c) => subtree(ctx.sec(c)));
    expect(chapters.filter((s) => s.body.length && !anchors.has(s.anchor)).map((s) => s.title)).toEqual([]);
    expect(findOrphans(ctx, entries).filter((o) => /^[1-5](?:\.|$)/.test(o.sec) || (/^(?:9\.[1-5]|10\.[156]|8\.[12]|6\.[1-6]|6\.8|6\.1[4-7])(?:\.|$)/.test(o.sec) && o.mark !== 'example'))).toEqual([]);
  });
  it('splits titled paragraphs from their section, and keeps the rest of it', () => {
    const own = rule('rule.2-6.universal-rounding');
    expect(own.lines[0]).toBe(own.lines[1]);
    expect(own.text).toBe(ctx.ms.line(own.lines[0]));
    const section = rule('rule.4-5');
    expect(section.parts).toHaveLength(2);
    expect(section.text).not.toContain(rule('rule.4-5.declaration-timing').text);
  });
  it('gives actions, Reactions, and conditions one entry in place of a rule', () => {
    expect(rule('act.move')).toMatchObject({ sec: '4.4.2', cost: { ap: 1 } });
    expect(rule('act.stand')).toMatchObject({ sec: '4.2', cost: { ap: 1 } });
    expect(rule('act.power').cost).toBeUndefined();
    expect(rule('react.parry')).toMatchObject({ sec: '5.5.3', cost: { ap: 1 } });
    expect(rule('cond.poisoned')).toMatchObject({ sec: '5.9', negative: true });
    expect(rule('cond.hidden').negative).toBe(false);
    expect(prose.some((r) => r.id === 'rule.4-4-2' || r.id === 'rule.5-9.poisoned')).toBe(false);
    expect(rule('inj.20').roll).toBe(20);
  });
  it('names subsections under the nearest printed number', () => {
    expect(ruleId(child(ctx.sec('9.5'), 'Perception'))).toBe('rule.9-5.perception');
    expect(rule('rule.6-16.train').cost).toEqual({ tap: 1 });
  });
});

describe('ledger', () => {
  it('holds each entry once, with the manuscript text it was hashed from, and its gate', () => {
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);
    for (const e of entries) expect(e.textHash).toBe(hashText((e.parts ?? [e.lines]).map(([a, b]) => ctx.ms.slice(a, b)).join('\n\n')));
    const gate = (id: string): string | undefined => entries.find((e) => e.id === id)?.gate;
    expect([gate('rule.1-6'), gate('rule.5-2'), gate('rule.6-4'), gate('trait.sweep'), gate('rule.9-2'), gate('rule.10-2'), gate('rule.11-1-1')]).toEqual(['G2', 'G2', 'G4', 'G4', 'G4', 'G5', 'G7']);
  });
  it('rejects a duplicate id, a changed text, and a chapter without a gate', () => {
    const e = entry(ctx, 'rule.x', 'X', [500, 500], {});
    expect(() => mergeLedger(ctx, ledger('rule', [e, e]))).toThrow('RC line 500: id rule.x is already used');
    expect(() => mergeLedger(ctx, ledger('rule', [{ ...e, text: `${e.text} more` }]))).toThrow("not the manuscript's text");
    expect(() => mergeLedger(ctx, ledger('rule', [entry(ctx, 'rule.y', 'Y', ctx.sec('1.1'), {})]))).toThrow('no gate');
  });
  it('finds what no entry covers, and marks it by shape', () => {
    const orphans = findOrphans(ctx, []);
    for (const mark of ['open', 'flavour', 'example', 'intro'] as const) expect(orphans.some((o) => o.mark === mark)).toBe(true);
    const all = ruleRoots(ctx);
    expect(all.map((s) => s.num)).toEqual(['1.4', '1.5', '1.6', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', 'A', 'B']);
    expect(findOrphans(ctx, mergeLedger(ctx, ledger('rule', all.map((s) => entry(ctx, `rule.all-${slug(s.num!)}`, s.name, s, {})))))).toEqual([]);
  });
  it('attaches flavour, and joins runs that only blank lines part', () => {
    const at = ctx.blocks.find((b) => b.t === 'p' && b.n > 2207 && isFlavour(b.x))!;
    expect(entry(ctx, 'rule.f', 'F', at, {}).flavour).toBe(plain((at as ParaBlock).x));
    const s = ctx.sec('2.2');
    expect(entryOf(ctx, 'rule.g', 'G', s.body.map((b) => [b.n, b.end]), {})).toEqual(entry(ctx, 'rule.g', 'G', [s.body[0].n, s.bodyEnd], {}));
  });
});

describe('modules', () => {
  const mod = (name: string, needs: string[], file = `${name}.json`): ExtractModule => ({
    name, needs, run: (c) => ({ files: { [file]: needs.map((n) => c.use<string>(n)) }, ledger: [], data: `<${name}>` }),
  });
  it('run after what they need, and get its data', () => {
    const done = runModules(ctx, [mod('b', ['a']), mod('a', [])]);
    expect([...done.keys()]).toEqual(['a', 'b']);
    expect(done.get('b')!.files).toEqual({ 'b.json': ['<a>'] });
  });
  it('fail on a cycle, a missing need, a shared file, and data they did not ask for', () => {
    expect(() => runModules(ctx, [mod('a', ['b']), mod('b', ['a'])])).toThrow('need each other');
    expect(() => runModules(ctx, [mod('a', ['b'])])).toThrow('needs b');
    expect(() => runModules(ctx, [mod('a', [], 'x.json'), mod('b', [], 'x.json')])).toThrow('both write x.json');
    expect(() => runModules(ctx, [mod('a', [], 'rules.json')])).toThrow('both write rules.json');
    expect(() => runModules(ctx, [mod('a', []), { name: 'b', run: (c) => ({ files: {}, ledger: [], data: c.use('a') }) }])).toThrow('does not list it');
  });
  it('traits: 17 mechanical and 7 material (7.7)', () => {
    const all = first.files.get('data/generated/traits.json') as { id: string; group: string; lines: [number, number]; text: string }[];
    expect(all.filter((t) => t.id.startsWith('trait.') && t.group === 'mechanical')).toHaveLength(17);
    expect(all.filter((t) => t.id.startsWith('mat.') && t.group === 'material')).toHaveLength(7);
    for (const t of all) expect(t.text).toBe(ctx.ms.line(t.lines[0]));
  });
  it('write the same bytes every time, and the files on disk are current', () => {
    const again = build(ctx, runModules(ctx, core));
    const print = (b: typeof first): string[] => [...b.files, ...b.shared].map(([f, v]) => f + toJson(v));
    expect(print(again)).toEqual(print(first));
    for (const [f, v] of first.files) expect(readFileSync(join(GAME, f), 'utf8') === toJson(v), f).toBe(true);
    for (const [f, v] of [...first.files, ...first.shared]) expect(JSON.parse(toJson(v)), f).toEqual(JSON.parse(JSON.stringify(v)));
  });
});

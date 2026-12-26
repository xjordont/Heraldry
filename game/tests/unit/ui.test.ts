// The look, the words, the reader, and the settings: everything on the page that needs no page.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CodexBlock } from '../../src/data/gen.ts';
import { loadDb } from '../../src/data/load.ts';
import { all, codex, entry, findSection, findTerm, flavourOf, meaning, setDb } from '../../src/ui/book.ts';
import { armsOf } from '../../src/ui/arms.ts';
import { headParts, inline, plain, titleTag } from '../../src/ui/inline.ts';
import { blockText, index, paginate, parseText, search } from '../../src/ui/pages.ts';
import { href, parse } from '../../src/ui/route.ts';
import { purpose, thirdPerson } from '../../src/ui/acts.ts';
import { tells } from '../../src/ui/table.ts';
import { ready, table } from '../kit.ts';

const root = join(import.meta.dirname, '../..'), read = (f: string): string => readFileSync(join(root, f), 'utf8');
const css = read('src/ui/style.css'), tok = JSON.parse(read('../config/design_tokens.json'));
beforeAll(async () => { await ready(); setDb(await loadDb()); });

describe('design tokens', () => {
  const at = (scope: string): Record<string, string> => { const b = css.slice(css.indexOf(scope)); return Object.fromEntries([...b.slice(0, b.indexOf('\n}') > 0 && scope === ':root {' ? b.indexOf('\n}') : b.indexOf('}')).matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()])); };
  const base = at(':root {'), more = { ...base, ...at(':root[data-contrast=more] {') };
  const grey = (v: string): number => (v === '#000' ? 0 : Number(/^rgb\((\d+)%/.exec(v)![1]) / 100), alpha = (v: string): number => Number(/\/ (\.\d+)\)/.exec(v)![1]), pts = (v: string): number => Number(/calc\(([\d.]+) \* var\(--pt\)\)/.exec(v)![1]);
  it('are the ones of the book', () => {
    expect(base['--paper']).toBe(tok.substrate.warm_cream_hex);
    expect([grey(base['--ink']), grey(base['--ink-2']), grey(base['--ink-3'])]).toEqual([tok.ink.essential_text_gray, tok.ink.secondary_text_gray, tok.ink.furniture_gray]);
    expect([alpha(base['--hair']), alpha(base['--band']), alpha(base['--roll'])]).toEqual([tok.ink.hairline_alpha, tok.ink.band_alpha, tok.ink.roll_band_alpha]);
    expect([pts(base['--body']), pts(base['--lead']), pts(base['--tag']), pts(base['--stat']), pts(base['--unit'])]).toEqual([tok.type_pt.body, tok.type_pt.body_leading_additive, tok.type_pt.tag, tok.type_pt.stat_value, tok.spacing_pt.unit]);
    expect([base['--serif'], base['--sans'], base['--goth'], base['--fell']].map((f) => f.split(',')[0].replace(/'/g, '').toLowerCase())).toEqual([tok.fonts.body, tok.fonts.table_label, tok.fonts.display, tok.fonts.flavour].map((f: string) => f.toLowerCase()));
  });
  it('keep every ink readable on every ground: 4.5 to 1, and 7 to 1 in high contrast', () => {
    const lin = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), lum = (r: number[]): number => 0.2126 * lin(r[0]) + 0.7152 * lin(r[1]) + 0.0722 * lin(r[2]);
    for (const [t, want] of [[base, 4.5], [more, 7]] as const) {
      const hex = t['--paper'] === '#FFF' ? '#FFFFFF' : t['--paper'], paper = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      for (const g of [0, alpha(t['--band']), alpha(t['--roll'])]) for (const ink of ['--ink', '--ink-2', '--ink-3']) {
        // The furniture grey of the book is too light on its roll band, so nothing puts it there: the next test sees to that.
        if (ink === '--ink-3' && g === alpha(t['--roll'])) continue;
        const under = lum(paper.map((c) => c * (1 - g))), v = grey(t[ink]), over = lum([v, v, v]);
        expect((under + 0.05) / (over + 0.05), `${ink} on ${g}`).toBeGreaterThanOrEqual(want);
      }
    }
  });
  it('put no grey words on the roll band', () => { for (const [rule] of css.matchAll(/[^{}]+\{[^{}]*var\(--roll\)[^{}]*\}/g)) if (!rule.includes('--roll:')) expect(rule).not.toMatch(/ink-3/); expect(css).not.toMatch(/\.ledger[^{]*\{[^}]*var\(--roll\)/); });
  it('allow no shadow, glass, rounded card, or colour', () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(rules).not.toMatch(/box-shadow|text-shadow|backdrop-filter|border-radius:(?!\s*0\b)/);
    for (const [x] of rules.matchAll(/#[0-9a-f]{3,8}\b(?=[\s;,)])/gi)) expect(['#000', '#FFF', '#FCFAF5'], x).toContain(x);
    for (const [x, r, g, b] of rules.matchAll(/rgba?\((\d+)%? (\d+)%? (\d+)%?/g)) expect((r === g && g === b) || [r, g, b].join(' ') === '252 250 245', x).toBe(true);
  });
});

describe('words', () => {
  it('use straight quotes, hyphens, Canadian spelling, and no emoji', () => {
    const bad: string[] = [];
    for (const d of ['src/ui', 'src/save']) for (const f of readdirSync(join(root, d))) {
      if (!/\.(tsx?|html)$/.test(f) || f === 'assets.ts') continue;
      read(`${d}/${f}`).split('\n').forEach((l, i) => {
        const code = l.replace(/\/\/.*$/, '');
        // An en dash stands between two numbers only: `{lo}–{hi}`.
        if (/[—…“”‘’]|\p{Extended_Pictographic}/u.test(l) || /–/.test(l.replace(/\}–[{$]/g, '').replace(/\[[^\]]*–[^\]]*\]/g, '')) || /\b(gray|defense|honor|armor|center(ed)?|color)\b/.test(code.replace(/['"`{:. (]*(center|color|gray)\b(?=['"`:,)}])/g, ''))) bad.push(`${f}:${i + 1} ${l.trim().slice(0, 120)}`);
      });
    }
    expect(bad).toEqual([]);
  });
});

describe('inline text', () => {
  it('reads bold, italics, links, and breaks', () => {
    expect(inline('a **b *c*** d')).toEqual([{ k: 't', s: 'a ' }, { k: 'b', c: [{ k: 't', s: 'b ' }, { k: 'i', c: [{ k: 't', s: 'c' }] }] }, { k: 't', s: ' d' }]);
    expect(inline('[x](#y)<br>z')).toEqual([{ k: 'a', href: '#y', c: [{ k: 't', s: 'x' }] }, { k: 'br' }, { k: 't', s: 'z' }]);
    expect(plain('**Dodge [1 AP]:** 2 * 3')).toBe('Dodge [1 AP]: 2 * 3');
  });
  it('takes headings apart', () => {
    expect(headParts('5.2 The Attack Sequence')).toMatchObject({ num: '5.2', title: 'The Attack Sequence' });
    expect(titleTag('Dire Wolf [Skirmisher]')).toEqual(['Dire Wolf', 'Skirmisher']);
  });
});

describe('the reader', () => {
  const book = (): { c: readonly CodexBlock[] } & ReturnType<typeof paginate> => { const c = JSON.parse(read('data/generated/codex.json')) as CodexBlock[]; return { c, ...paginate(c) }; };
  it('puts every block on one page, and every anchor on its page', () => {
    const { c, pages, at, chapters } = book(), seen = new Uint8Array(c.length);
    for (const p of pages) for (let i = p.from; i < p.to; i++) seen[i]++;
    const first = pages[0].from;
    expect([...seen.slice(first)].every((n) => n === 1)).toBe(true);
    expect(chapters).toHaveLength(14);
    c.forEach((b, i) => { if (b.t === 'h' && i >= first) { const p = pages[at.get(b.id)!]; expect(p.from <= i && i < p.to, b.id).toBe(true); } });
  });
  it('has no page too long to find a place on', () => { const { c, pages } = book(); for (const p of pages) expect(c.slice(p.from, p.to).reduce((n, b) => n + blockText(b).length, 0), p.title).toBeLessThan(60000); });
  it('finds a rule by its name first, and a word inside a table', () => {
    const { c, pages } = book(), rows = index(c, pages), titles = (q: string): string[] => search(c, pages, rows, q).map((h) => h.title);
    for (const [q, want] of [['conditions', 'Conditions'], ['dire wolf', 'Dire Wolf'], ['5.2', 'The Attack Sequence'], ['burning hands', 'Burning Hands'], ['whispering grove', 'Whispering Grove'], ['heater shield', 'Shields'], ['knocked out', 'Knocked Out'], ['goblin', 'Goblin']]) expect(titles(q).slice(0, 4).join('|'), q).toContain(want);
    expect(titles('zzzzqq')).toEqual([]);
    const h = search(c, pages, rows, 'dire wolf');
    expect(h[0]).toMatchObject({ title: 'Dire Wolf', where: 'Greenmark Bestiary' });
    expect(h[0].snip).toContain('Bigger than a pony');
    expect(new Set(h.map((x) => x.anchor)).size).toBe(h.length);
  });
  it('searches fast enough to follow typing', () => {
    const { c, pages } = book(), rows = index(c, pages), t = performance.now();
    for (const q of ['r', 're', 'rea', 'reac', 'react', 'reaction', 'the', 'damage', 'knocked out', 'move 1 ap']) search(c, pages, rows, q);
    expect((performance.now() - t) / 10).toBeLessThan(60);
  });
  it('reads the text of an entry with the same blocks', () => {
    expect(parseText('Intro\n\n- a\n- b\n\n| A | B |\n| --- | --- |\n| 1 | 2 |').map((b) => b.t)).toEqual(['p', 'ul', 'table']);
  });
});

describe('the book', () => {
  it('knows bold terms in the forms that the rules use', () => {
    for (const w of ['Prone', 'Knocked Out', 'AP', 'Total Miss', 'Reactions', 'Interact [1 AP]:', 'STR Check', 'Pushed', 'Dodge']) { const t = findTerm(w); expect(t, w).toBeDefined(); expect(meaning(t!).length, w).toBeGreaterThan(20); }
    expect(findTerm('the')).toBeUndefined();
    expect(findSection('5.2')).toBe('52-the-attack-sequence');
    expect(findSection('8.2 Casting Powers')).toBe('82-casting-powers');
    expect(findSection('99.9')).toBeUndefined();
  });
  it('has a name for every entry, and the book\'s own words for every Monster', () => {
    for (const k of ['monster', 'power', 'item', 'condition', 'reaction'] as const) { expect(all(k).length, k).toBeGreaterThan(3); for (const e of all(k)) expect(entry(e.id)?.e.name, e.id).toBeTruthy(); }
    // Those of 9.7. Monsters printed inside one scenario or appendix have a stat line and no words of their own.
    const c = JSON.parse(read('data/generated/codex.json')) as CodexBlock[], line = (id: string): number => c.find((b) => b.t === 'h' && b.id === id)!.n;
    const own = all('monster').filter((x) => x.lines![0] > line('97-the-bestiary') && x.lines![0] < line('98-random-monster-generation-tables'));
    expect(own.length).toBeGreaterThan(130);
    for (const e of own) expect(flavourOf(e)?.length ?? 0, e.id).toBeGreaterThan(40);
  });
  it('has a shared codex signal that starts empty until the book is read', () => { expect(Array.isArray(codex.value)).toBe(true); });
});

describe('addresses', () => {
  it('go there and back', () => {
    expect(parse('#/codex/5-combat')).toEqual({ name: 'codex', arg: '5-combat' });
    expect(parse('')).toEqual({ name: 'title', arg: '' });
    for (const [n, a] of [['codex', 'a b/c'], ['settings', ''], ['title', '']]) expect(parse(href(n, a))).toEqual({ name: n, arg: a });
  });
});
describe('what the weapons in hand do', () => {
  it('counts the ability, the exploding die, and the Total Miss (1547, 1548, 16748), and the +1 of Finesse Strike', () => {
    const t = table({ rows: ['AB..', '....'], who: { A: { hero: 'hero.basic.blackknife' }, B: { hero: 'hero.basic.hearthbell' } } }), of = (who: string): ReturnType<typeof armsOf> => t.s.units[t.id(who)].items.flatMap((x, i) => (/^wpn/.test(x.e) ? armsOf(t.s, t.id(who), `main:${i}`) : [])), knives = of('A').filter((x) => /^1d4.\+.3 piercing/.test(x.dice)), mace = of('B').find((x) => /^1d6.\+.2 blunt/.test(x.dice))!;
    // Thrown: 1 is a miss; 2 and 3 deal 5 and 6; 4 deals 7 and one more die, which may explode again. In melee, Finesse Strike makes a 1 a 2, and a 3 a 4.
    const more = 2.5 / (1 - 1 / 4);
    expect(knives.find((x) => x.how === 'thrown')!.avg).toBeCloseTo((5 + 6 + 7 + more) / 4, 2);
    expect(knives.find((x) => x.how === 'melee')!.avg).toBeCloseTo((5 + 6 + 2 * (7 + more)) / 4, 2);
    expect(mace.avg).toBeCloseTo((4 + 5 + 6 + 7 + 8 + 3.5 / (1 - 1 / 6)) / 6, 2);
  });
});

describe('what an action does, before it is done', () => {
  const t = (): ReturnType<typeof table> => table({ rows: ['AB..', '....'], who: { A: { hero: 'hero.basic.blackknife', name: 'Wren' }, B: { hero: 'hero.basic.ironscar', name: 'Oswin', side: 1 } } } as never);
  it('names who is pushed, tripped, or hidden, and how far (1216 to 1223)', () => {
    const y = t(), u = y.u('A'), b = y.id('B');
    expect(purpose(y.s, u, { id: 'push' }, b)).toBe('On a success, Oswin is Pushed 2" directly away from Wren. On a failure, nothing happens.');
    expect(purpose(y.s, u, { id: 'trip:0' }, b)).toContain('Oswin becomes Prone');
    expect(purpose(y.s, u, { id: 'hide' })).toMatch(/nobody who needs Line of Sight can target them.*an enemy who comes within 2"/);
    expect(purpose(y.s, u, { id: 'attack:0' }, b)).toBeNull();
  });
  it('says what the Strongbox costs its carrier, and where a thing comes to lie (17649)', () => {
    const y = t(), u = y.u('A'), box = { id: 0, key: 'sb', kind: 'objective', name: 'Strongbox', sq: 1, held: -1, cv: 12, x: { strongbox: 1 } }, bag = { id: 1, key: 's1', kind: 'objective', name: 'Satchel', sq: -1, held: u.id, cv: 4, x: {} }, s = { ...y.s, objs: [box, bag] } as never, me = { ...u, carry: [1] };
    { const h = structuredClone(s) as unknown as typeof y.s, x = h.units[me.id], o = h.objs.find((q) => q.x?.strongbox)!; o.held = x.id; x.carry = [o.id]; expect(purpose(h, x, { id: 'ability:scn.core.bearer#act.give' })).toMatch(/^The ally then carries the Strongbox\. Nothing is rolled\./); }
    expect(purpose(s, me, { id: 'interact:0:scn.basic-1.interact#act.take' })).toBe('The Strongbox is worth 12c to the party that carries it off the battlefield. Whoever carries it has -2" Speed, to a minimum of 1", and can carry only one.');
    expect(purpose(s, me, { id: 'ability:core.bearer#act.place' })).toMatch(/^The Satchel then lies at A1, where Wren stands\./);
    expect(purpose(s, me, { id: 'drop' }, undefined, '0')).toMatch(/ then lies at A1, where Wren stands\. This costs nothing\./);
  });
  it('turns the words of a card to the one who played it (5955)', () => {
    expect(thirdPerson("the target's attack damage rolls against any ally other than you are made with **Disadvantage**.", 'Hearthbell')).toBe("the target's attack damage rolls against any ally other than Hearthbell are made with **Disadvantage**.");
    expect(thirdPerson('When you gain NRG, you are Hidden, and your Speed counts.', 'Wren')).toBe("When Wren gains NRG, Wren is Hidden, and Wren's Speed counts.");
  });
  it('quotes of a talent the part that is asked about (2638)', () => {
    const w = /\b(Shift|Move|Teleport)\b.*\d/i;
    expect(tells('', 'Camouflage', w)).toMatch(/^Once during your activation, .*\*\*Shift 1"\*\*\.$/); expect(tells('', 'Camouflage')).toMatch(/^While you are in/);
  });
});

// The look, the words, the reader, and the settings: everything on the page that needs no page.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { CodexBlock } from '../../src/data/gen.ts';
import { loadDb } from '../../src/data/load.ts';
import { all, codex, entry, findName, findSection, findTerm, flavourOf, leads, meaning, placeOf, setDb } from '../../src/ui/book.ts';
import { armsOf } from '../../src/ui/arms.ts';
import { allItalic, headParts, inline, plain, titleTag } from '../../src/ui/inline.ts';
import { blockText, holds, index, leadAt, paginate, parseText, partsOf, rulesOf, search, single, slips } from '../../src/ui/pages.ts';
import { readFigures } from '../../tools/figs.ts';
import { back, go, home, href, overlay, parse, route, turn } from '../../src/ui/route.ts';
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
  it('reads an italic paragraph that opens with a bold name (279, 295, 329)', () => {
    expect(inline('***Ash** and **Oak***')).toEqual([{ k: 'i', c: [{ k: 'b', c: [{ k: 't', s: 'Ash' }] }, { k: 't', s: ' and ' }, { k: 'b', c: [{ k: 't', s: 'Oak' }] }] }]);
    expect(inline('***a***')).toEqual([{ k: 'b', c: [{ k: 'i', c: [{ k: 't', s: 'a' }] }] }]);
    expect(inline('***a* b**')).toEqual([{ k: 'b', c: [{ k: 'i', c: [{ k: 't', s: 'a' }] }, { k: 't', s: ' b' }] }]);
    expect([allItalic('***A** b*'), allItalic('*a* b *c*'), allItalic('**a**'), allItalic('*a*')]).toEqual(['**A** b', null, null, 'a']);
  });
  it('leaves no asterisk of the manuscript in what a reader sees', () => {
    const c = JSON.parse(read('data/generated/codex.json')) as CodexBlock[], left = c.filter((b) => blockText(b).includes('*'));
    expect(left.map((b) => `${b.n}: ${blockText(b).slice(0, 80)}`)).toEqual([]);
    for (const n of [279, 287, 295, 303, 311, 319, 329, 331, 333, 335, 337, 15047]) expect(allItalic((c.find((b) => b.n === n) as { x: string }).x), `${n}`).toMatch(/^\*\*[^*]+\*\* /);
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
  it('parts a long page without losing a block or an anchor', () => {
    const { c, pages, at } = book(), all = pages.map((p) => partsOf(c.slice(p.from, p.to)));
    all.forEach((l, i) => { expect(l.flat()).toEqual(c.slice(pages[i].from, pages[i].to)); for (const x of l.slice(1)) expect(x[0].t).toBe('h'); });
    expect(Math.max(...all.map((l) => l.length))).toBeGreaterThan(5);
    for (const [id, i] of at) expect(all[i].filter((l) => holds(l, id)).length, id).toBe(1);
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
  it('forgives a slip of the finger, and spells as the reader does', () => {
    const { c, pages } = book(), rows = index(c, pages), first = (q: string): string | undefined => search(c, pages, rows, q)[0]?.title;
    for (const [q, want] of [['initative', 'Initiative'], ['gobiln', 'Goblin'], ['gobilns', 'Goblin'], ['stuned', 'Stunned'], ['knockd out', 'Knocked Out'], ['dire wofl', 'Dire Wolf'], ['oportunity attack', 'Reflex Attack'], ['armor', 'Armour']]) expect(first(q), q).toContain(want);
    expect(search(c, pages, rows, 'gobiln')[0].as).toBe('goblin');
    expect(search(c, pages, rows, 'goblin')[0].as).toBeUndefined();
    expect([slips('gobiln', 'goblin', 2), slips('stuned', 'stunned', 2), slips('cat', 'horse', 2)]).toEqual([1, 1, 3]);
  });
  it('gives the section whose number is asked for, then its parts, and no number that only contains it', () => {
    const { c, pages } = book(), rows = index(c, pages), ids = (q: string): string[] => search(c, pages, rows, q).map((h) => h.anchor);
    for (const [q, want] of [['6.2', '62-'], ['5.5', '55-'], ['10.6', '106-'], ['2.10', '210-'], ['5.5.2', '552-'], ['section 5.2', '52-'], ['\u00a75.2', '52-'], ['A.12', 'a12-'], ['chapter 5', '5-'], ['appendix b', 'appendix-b']]) expect(ids(q)[0].startsWith(want), `${q}: ${ids(q)[0]}`).toBe(true);
    expect(ids('5.5').slice(1, 3).every((x) => x.startsWith('55'))).toBe(true);
    for (const h of search(c, pages, rows, '6.2')) expect(blockText(c[h.block]) + h.title, h.title).not.toMatch(/^(2\.6\.2|5\.6\.2|10\.6\.2)/);
  });
  it('finds an abbreviation and a plural by what they stand for', () => {
    const { c, pages } = book(), rows = index(c, pages), first = (q: string): string => search(c, pages, rows, q)[0].title;
    for (const [q, want] of [['AP', 'AP'], ['AV', 'Armour Value (AV)'], ['los', 'Line of Sight (LOS)'], ['NRG', 'NRG'], ['ogres', 'Ogre'], ['dire wolves', 'Dire Wolf'], ['wizards', 'Wizard'], ['goblins', 'Goblin'], ['prone', 'Prone']]) expect(first(q), q).toBe(want);
    expect(first('dex')).toBe('Ability Scores');
    expect(['wolves', 'dwarves', 'knives', 'bodies', 'boss', 'bosses', 'ogres', 'status'].map(single)).toEqual(['wolf', 'dwarf', 'knife', 'body', 'boss', 'boss', 'ogre', 'status']);
    // A term of the glossary has a place of its own to go to.
    const { at } = book();
    for (const h of search(c, pages, rows, 'los')) expect(at.has(h.anchor), h.anchor).toBe(true);
  });
  it('leads from the name of a Talent or a Special Ability to the line that gives its rules, before anybody who has it (2617 to 3214, 7717)', () => {
    const { c, pages, at } = book(), rows = index(c, pages), lines = read('../source/Heraldry_RC529.md').split('\n'), wrong: string[] = [];
    const list = (f: string): { name: string; line?: number; lines?: [number, number] }[] => { const l = JSON.parse(read(`data/generated/${f}.json`)); return Array.isArray(l) ? l : Object.values(l).flat() as never; };
    let n = 0;
    for (const e of [...list('talents'), ...list('universal-abilities')]) {
      const q = e.name.replace(/\s*\(.*\)$/, '').replace(/ X.*$/, ''), says = plain(lines[(e.lines?.[0] ?? e.line!) - 1].replace(/^- /, '')).slice(0, 60), hits = search(c, pages, rows, q);
      n++;
      // The entry that defines it may stand behind a heading, a Power, or a glossary term of the same name, and behind nothing else.
      const i = hits.findIndex((h) => h.anchor.startsWith('rule-') && h.snip.startsWith(says)), before = hits.slice(0, i < 0 ? 1 : i).filter((h) => !/^(term|power|rule)-/.test(h.anchor) && !h.title.toLowerCase().startsWith(q.toLowerCase().slice(0, 5)));
      if (i < 0 || before.length) wrong.push(`${q}: ${i} behind ${before.map((h) => h.title).join(', ')}`);
      else expect(at.has(hits[i].anchor), q).toBe(true);
    }
    expect(n).toBeGreaterThan(200);
    expect(wrong).toEqual([]);
    for (const q of ['Bulwark', 'Shield Master', 'Pack Tactics', 'Multi-Attack', 'Frightful Presence', 'Stalwart', 'Etherealness', 'Practised Vanishing']) expect(search(c, pages, rows, q)[0].anchor, q).toMatch(/^rule-|trickster/);
  });
  it('gives a Climate, and a rule under another word for it, before what only mentions it', () => {
    const { c, pages } = book(), rows = index(c, pages), first = (q: string): string => { const h = search(c, pages, rows, q)[0]; expect(h.snip.length, q).toBeGreaterThan(20); return h.title; };
    for (const n of ['Greenmark', 'Ashlands', 'Undermarches', 'Pale City', 'Sun-Drowned', 'Mire']) { expect(first(n.toLowerCase()), n).toBe(`The ${n}`); expect(first(`the ${n}`), n).toBe(`The ${n}`); }
    for (const [q, want] of [['teleport', 'Teleportation'], ['treasure chest', 'Treasure Rolls'], ['treasure chests', 'Treasure Rolls'], ['immunity', 'Immune'], ['vulnerability', 'Vulnerable'], ['invisibility', 'Invisible'], ['fall', 'Falling']]) expect(first(q), q).toBe(want);
    // The other words are for the search alone.
    for (const q of ['teleport', 'immunity', 'fall']) for (const h of search(c, pages, rows, q)) { expect(blockText(c[h.block]).includes(h.snip.slice(0, 20)) || h.snip.length > 20, h.title).toBe(true); for (const [a, b] of h.marks) expect(b, h.title).toBeLessThanOrEqual(h.snip.length); }
  });
  it('sets only the line that opens a page larger (1.3.4)', () => {
    const { c, pages, at } = book(), of = (id: string): CodexBlock[] => { const p = pages[at.get(id)!]; return c.slice(p.from, p.to); }, l = of('134-magic-in-the-dying-lands');
    expect((l[leadAt(l)] as { x: string }).x).toMatch(/^\*The Five Traditions/);
    expect(leadAt(of('52-the-attack-sequence'))).toBe(-1);
    // Each of the 20 Monsters of a Bestiary has its flavour text in one size, and so has each example of C.12.
    for (const id of ['greenmark-bestiary', 'ashlands-bestiary', 'undermarches-bestiary', 'pale-city-bestiary', 'sun-drowned-bestiary', 'the-mire-bestiary', 'c12-play-examples']) expect(leadAt(of(id)), id).toBe(-1);
  });
  it('gives the rule or the price list for an everyday word, before what only has it in its name', () => {
    const { c, pages } = book(), rows = index(c, pages), first = (q: string): string | undefined => search(c, pages, rows, q)[0]?.title;
    for (const [q, want] of [['crossbow', 'Ranged Weapons'], ['bow', 'Ranged Weapons'], ['staff', 'Melee Weapons'], ['axe', 'Melee Weapons'], ['swords', 'Melee Weapons'], ['weapons', 'Melee Weapons'], ['class', 'Hero Classes'], ['classes', 'Hero Classes'], ['ancestry', 'Ancestries'], ['fall damage', 'Falling'], ['falling damage', 'Falling'], ['setup', 'Adventure Preparation Sequence'], ['knocked-out', 'Knocked Out'], ['knock-out', 'Knocked Out'], ['rats', 'Ratkin']]) expect(first(q), q).toBe(want);
    // The book has no rats: its ratkin come nearest, and 'rate' is no reading of the word.
    expect(search(c, pages, rows, 'rats')[0].as).toBeUndefined();
    for (const q of ['off-hand', 'Hook-and-Chain', 'multi-attack']) expect(search(c, pages, rows, q).length, q).toBeGreaterThan(0);
    expect(search(c, pages, rows, 'bats').slice(0, 3).map((h) => h.title)).toContain('Giant Bat');
  });
  it('gives an everyday word its rule, and no word that only looks like it', () => {
    const { c, pages } = book(), rows = index(c, pages), all = (q: string) => search(c, pages, rows, q), first = (q: string): string | undefined => all(q)[0]?.title;
    for (const [q, want] of [['phases', 'Overview of a Round'], ['turn', 'Hero Activations'], ['round', 'Round'], ['burn', 'Burning'], ['great axe', 'Melee Weapons'], ['short bow', 'Ranged Weapons'], ['tie', 'Initiative Phase'], ['end of the round', 'End of Round'], ['health', 'HP'], ['cast a power', 'Casting Powers']]) expect(first(q), q).toBe(want);
    // No Fleet for 'flee', and no Power Durations for 'rations': the rows that have the word itself come first (3271, 11224, 11595).
    for (const [q, word] of [['flee', /\bflee/i], ['rations', /\brations\b/i]] as const) expect(blockText(c[all(q)[0].block]), q).toMatch(word);
    expect(first('flee')).not.toMatch(/^Fleet|Goblin/);
    for (const q of ['vampires', 'vampire', 'charmed']) expect(all(q), q).toEqual([]);
    // A word inside one that is made of two is still found.
    expect(first('staff')).toBe('Melee Weapons'); expect(first('fire ball')).toBe('Fireball');
  });
  it('gives an exact name before the same letters written as one word', () => {
    const { c, pages } = book(), rows = index(c, pages), all = (q: string) => search(c, pages, rows, q);
    for (const [q, want] of [['thorn lash', 'Thorn Lash'], ['Morning Star', 'Tier 2 Potions'], ['morningstar', 'Melee Weapons'], ['arm', 'Armour'], ['armo', 'Armour'], ['armour', 'Armour']]) expect(all(q)[0].title, q).toBe(want);
    // The weapon is still close by, and nothing is told twice.
    expect(all('morning star').slice(0, 3).map((h) => h.title)).toContain('Melee Weapons');
    for (const q of ['thorn lash', 'morning star']) expect(new Set(all(q).map((h) => h.anchor)).size, q).toBe(all(q).length);
    // Every Power and every heading of two words or more that the book writes apart is the first answer to its own name.
    const lost: string[] = [];
    for (const r of rows) if (r.head && !r.num) for (const n of r.names ?? []) if (n.plain && n.w.length > 1 && !n.short && !n.nth) { const h = all(n.plain)[0]; if (!h || !`${h.title} ${h.snip}`.toLowerCase().includes(n.plain)) lost.push(`${n.plain}: ${h?.title}`); }
    expect(lost).toEqual([]);
  });
  it('leads from every word for trade to Buy and Sell Goods (15482)', () => {
    const { c, pages } = book(), rows = index(c, pages);
    for (const q of ['sell', 'selling', 'sale', 'buy', 'buying', 'shop', 'shops', 'shopping', 'purchase', 'trade', 'trading', 'buy and sell goods']) { const h = search(c, pages, rows, q)[0]; expect(h.title, q).toBe('The Grand Hall'); expect(blockText(c[h.block]), q).toMatch(/^Buy and Sell Goods/); expect(h.as, q).toBeUndefined(); }
  });
  it('knows a slip from another word', () => {
    const { c, pages } = book(), rows = index(c, pages), as = (q: string): string | undefined => search(c, pages, rows, q)[0]?.as;
    expect(search(c, pages, rows, 'zombies').map((h) => h.title)).toContain('Zombie');
    expect(search(c, pages, rows, 'zombies')[0].title).toBe(search(c, pages, rows, 'zombie')[0].title);
    expect(as('ocr')).toBe('orc'); expect(as('trp')).toMatch(/^tr[ai]p$/);
    for (const q of ['dash', 'horse', 'horses', 'mounted', 'grapple', 'monk', 'restrained']) expect(search(c, pages, rows, q), q).toEqual([]);
  });
  it('has the 77 figures of the book, each behind a block of the section that its caption names', () => {
    const { c, pages } = book(), figs = readFigures(), ids = figs.flatMap((f) => [...f.svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    expect(figs).toHaveLength(77);
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of figs) {
      const i = c.findIndex((b) => b.n === f.line), secs = [.../\(see ([^()]*)\)/.exec(f.caption)![1].matchAll(/(?:\d+|[ABC])\.\d+/g)].map((m) => m[0]), page = pages.find((p) => p.from <= i && i < p.to)!;
      expect(i, `${f.id} at ${f.line}`).toBeGreaterThan(0);
      let j = i; while (!(c[j].t === 'h' && (c[j] as { l: number }).l === 3)) j--;
      // The book sets the second diagram of 10.4's Ravine beside the preparation steps of 10.1.
      if (f.id === 'fig-14') secs.push('10.1');
      expect(headParts((c[j] as { x: string }).x).num, `${f.id} on ${page.title}`).toSatisfy((n: string) => secs.includes(n));
      expect(f.caption + f.svg, f.id).not.toMatch(/FIG-\d/);
      for (const [, x] of f.svg.matchAll(/url\(#([^)]+)\)/g)) expect(ids, f.id).toContain(x);
    }
  });
  it('reads the text of an entry with the same blocks', () => {
    expect(parseText('Intro\n\n- a\n- b\n\n| A | B |\n| --- | --- |\n| 1 | 2 |').map((b) => b.t)).toEqual(['p', 'ul', 'table']);
  });
});

describe('the book', () => {
  it('leads from the card of a Talent or a Special Ability to its own line', () => {
    const lines = read('../source/Heraldry_RC529.md').split('\n'), c = JSON.parse(read('data/generated/codex.json')) as CodexBlock[], { pages, at } = paginate(c), names = new Map(pages.flatMap((p) => [...rulesOf(c.slice(p.from, p.to)).values()].flat()).filter((x) => !!x).map((x) => [x.id, x.name])), wrong: string[] = [];
    let n = 0;
    for (const e of [...all('talent'), ...all('trait')]) {
      const to = placeOf(e)!, line = plain(lines[(e.lines?.[0] ?? e.line!) - 1]).replace(/^\s*- /, '');
      expect(at.has(to), `${e.id}: ${to}`).toBe(true);
      if (!names.has(to)) { if (/^(tal|gen|sa)\./.test(e.id)) wrong.push(`${e.id}: ${to}`); continue; }
      n++;
      if (!line.startsWith(names.get(to)!)) wrong.push(`${e.id}: ${names.get(to)}`);
    }
    expect(wrong).toEqual([]);
    expect(n).toBeGreaterThan(200);
  });
  it('leads from every bold name of a log line to its entry', () => {
    const to = (w: string, ...ents: string[]): string[] => leads(w, ents, `**${w}**`).map((x) => x.ent ?? x.t?.anchor ?? `(${x.words})`);
    for (const w of ['Teleport', 'Teleports', 'Teleported']) expect(findTerm(w)?.anchor, w).toBe('445-teleportation');
    expect(to('Blackwater Deluge')).toEqual(['wea.greenmark.blackwater-deluge']);
    expect(to('Hydra and 4 Zombies')).toEqual(['mon.hydra', '( and )', 'mon.zombie']);
    expect(to('Handaxe and Main-Gauche', 'wpn.handaxe')).toEqual(['wpn.handaxe', '( and )', 'wpn.main-gauche']);
    // 4214: a potion, and no weapon.
    expect(to('Morning Star')).toEqual(['pot.t2.morning-star']);
    expect(to('Morningstar')).toEqual(['wpn.morningstar']);
    expect(to('Masterwork Dagger', 'wpn.dagger')).toEqual(['wpn.dagger']);
    expect(entry(to('Dwarven Resilience')[0])?.e.name).toBe('Dwarven Resilience');
    expect(entry(to('Caltrops')[0])?.e.name).toBe('Caltrops');
    // What a Monster fights with stands in its own entry, and what a Hero holds in its own.
    expect(to('Short Sling', 'mon.goblin.short-sling')).toEqual(['mon.goblin.short-sling']);
    expect(to('Battleaxe', 'wpn.battleaxe')).toEqual(['wpn.battleaxe']);
    expect(to('3 AP')).toEqual([findTerm('AP')!.anchor]);
    expect(to('6"')).toEqual(['(6")']);
  });
  it('leads from a bold name in a card, a preview, or the Codex to its entry', () => {
    const lines = read('../source/Heraldry_RC529.md').split('\n'), of = (line: number, w: string): string | undefined => { const s = lines[line - 1]; expect(s, `${line}`).toContain(w); const t = findTerm(w, s) ?? findName(w, s); return t?.ent ?? t?.anchor; };
    for (const [n, w, to] of [[1880, 'Potion of Remove Curse', 'pot.t5.potion-of-remove-curse'], [1880, 'Purify', 'pow.divine.purify'], [2186, 'Infernal Imp', 'mon.summon.infernal-imp'], [11206, 'Healing Potion', 'pot.t1.healing-potion'], [1758, 'Counter Attack', 'gen.counter-attack'], [2389, 'Draconic Resistance', 'anc.drakeblood.draconic-resistance'], [13149, 'Pursuit', 'clock.pursuit'], [17681, 'Goblin', 'mon.basic.goblin']] as const) expect(of(n, w), `${n}: ${w}`).toBe(to);
    // The Commander's profile, and not the ancestry (13157), each at its own place on the page.
    const c = JSON.parse(read('data/generated/codex.json')) as CodexBlock[], { at } = paginate(c);
    for (const [w, line] of [['Deep Elf', 13159], ['Dwarf Commander', 13177]] as const) { const t = findTerm(w, lines[13156])!; expect(t.anchor).toBe(`profile-${line}`); expect(at.has(t.anchor!)).toBe(true); }
    expect(findTerm('Deep Elf', 'A **Deep Elf** has')?.anchor).toBe('deep-elf');
    // A label, an entry about itself, and the weapon in a Monster's own hand lead nowhere.
    expect(of(2837, 'Backstab:')).toBeUndefined(); expect(of(3210, 'Great Shape')).toBeUndefined(); expect(of(8507, 'Rapier')).toBeUndefined();
    expect(findName('Vital Surge', lines[6523])?.ent).toBe('pow.sorcery.vital-surge'); expect(findName('Vital Surge', lines[6523], { name: 'Vital Surge' })).toBeUndefined();
    expect(findName('the')).toBeUndefined();
    // Every such name of the whole book has a place, and words for its slip unless it leads straight there.
    const lost: string[] = [], seen = new Set<string>();
    const walk = (l: ReturnType<typeof inline>, line: string): void => { for (const n of l) { if (n.k === 'b') { const w = plain(n.c), t = findTerm(w, line) ? undefined : findName(w, line); if (!t) continue; seen.add(w); if (!t.anchor || !at.has(t.anchor) || (!t.bare && !meaning(t))) lost.push(`${w}: ${t.anchor}`); } else if (n.k === 'i') walk(n.c, line); } };
    for (const l of lines.slice(260)) if (!l.startsWith('#')) walk(inline(l), l);
    expect(seen.size).toBeGreaterThan(100);
    expect(lost).toEqual([]);
  });
  it('leads from every term of the glossary to a page that speaks of it', () => {
    const c = JSON.parse(read('data/generated/codex.json')) as CodexBlock[], { pages, at } = paginate(c), away: string[] = [];
    const list = c.slice(c.findIndex((b) => b.t === 'h' && /Glossary of Terms/.test(b.x))).flatMap((b) => (b.t === 'p' ? [/^\*\*([^*]+?):\*\*/.exec(b.x)?.[1] ?? ''] : [])).filter(Boolean);
    expect(list.length).toBeGreaterThan(150);
    for (const w of list) { const t = findTerm(w); if (!t) continue; const p = pages[at.get(t.anchor!)!], name = w.replace(/\s*[([].*$/, '').replace(/ X.*$/, '').toLowerCase(); if (!c.slice(p.from, p.to).some((b) => blockText(b).toLowerCase().includes(name))) away.push(`${w}: ${t.anchor}`); }
    expect(away).toEqual([]);
    for (const [w, to] of [['Wild Shape', 'rule-3196-1'], ['Blood Surge', 'rule-3141-1'], ['Boss Scale', 'bosses'], ['Treasury', '1114-treasury-and-storage'], ['Primary Weapon', 'automatic-special-abilities'], ['Off-Hand Weapon', 'automatic-special-abilities'], ['Explosion', '21-core-terms']]) expect(findTerm(w)?.anchor, w).toBe(to);
  });
  it('leads from the name of a Town action, a trinket, and an injury to its entry (1803, 1807, 15222, 15504)', () => {
    const lines = read('../source/Heraldry_RC529.md').split('\n');
    for (const [n, w, to] of [[1803, "Chirurgeon's Care", 'town.chirurgeons-care'], [1807, 'Cleanse Affliction', 'town.cleanse-affliction'], [3336, 'Buy and Sell Goods', 'town.buy-and-sell-goods'], [15222, 'Recruit Hero [1 TAP]', 'town.recruit-hero'], [15504, 'Research Power', 'town.research-power'], [15504, 'Transcribe Lore', 'town.transcribe-lore'], [17681, 'Monsters Placed After Setup', 'rule.10.monsters-placed-after-setup']] as const) { const s = lines[n - 1]; expect(s, `${n}`).toContain(w); const t = findTerm(w, s) ?? findName(w, s); expect(t?.ent, `${n}: ${w}`).toBe(to); expect(meaning(t!).length, w).toBeGreaterThan(20); }
    expect(findName('Glyph of Resurrection')?.ent).toBe('trinket.1');
    // Its own line leads nowhere.
    expect(findName('Recruit Hero [1 TAP]:', lines[15484])).toBeUndefined();
  });
  it('puts no link inside a button', () => {
    const bad: string[] = [], dir = join(root, 'src/ui');
    for (const f of readdirSync(dir, { recursive: true }) as string[]) if (f.endsWith('.tsx')) for (const [b] of readFileSync(join(dir, f), 'utf8').matchAll(/<(button|Btn)\b[\s\S]*?<\/\1>/g)) for (const [x] of b.matchAll(/<(?:Rich|Blocks|PowerFields)\b.*?\/>/g)) if (!x.includes('links={false}')) bad.push(`${f}: ${x}`);
    expect(bad).toEqual([]);
  });
  it('knows bold terms in the forms that the rules use', () => {
    for (const w of ['Prone', 'Knocked Out', 'AP', 'Total Miss', 'Reactions', 'Interact [1 AP]:', 'STR Check', 'Pushed', 'Dodge']) { const t = findTerm(w); expect(t, w).toBeDefined(); expect(meaning(t!).length, w).toBeGreaterThan(20); }
    expect(findTerm('the')).toBeUndefined();
    expect(findSection('5.2')).toBe('52-the-attack-sequence');
    expect(findSection('8.2 Casting Powers')).toBe('82-casting-powers');
    expect(findSection('99.9')).toBeUndefined();
  });
  it('reads a word with two meanings by where it stands', () => {
    const lines = read('../source/Heraldry_RC529.md').split('\n'), of = (line: number, w: string, col?: string): string | undefined => { const t = findTerm(w, lines[line - 1].replace(/^\s*- /, ''), { col }); return t?.ent ?? t?.anchor; };
    for (const n of [772, 775, 779, 783, 2203, 5935, 7747, 11935, 11945, 11972, 18155]) expect(of(n, 'Light'), `${n}`).toBe('282-light');
    for (const n of [1762, 3610, 16181, 16191, 16708, 17068]) expect(of(n, 'Light'), `${n}`).toBe('trait.light');
    expect(findTerm('Light', '**Light**', { col: 'Traits' })?.ent).toBe('trait.light');
    expect(findTerm('Trip', '**Trip**', { col: 'Traits' })?.ent).toBe('trait.trip');
    expect(of(16993, 'Trip')).toBe('trait.trip');
    expect(of(3597, 'Trip', 'Rule')).toBe('act.trip');
    expect([of(8124, 'Heavy:'), of(17003, 'Heavy:'), of(3589, 'Heavy', 'Trait')]).toEqual(['sa.heavy', 'trait.heavy', 'trait.heavy']);
    for (const w of ['Elven', 'Masterwork', 'Sacred', 'Silvered', 'Cold Iron', 'Palesteel']) { const t = findTerm(w, `**${w}**`, { col: 'Traits' })!; expect(t.ent, w).toMatch(/^mat\./); expect(meaning(t), w).not.toMatch(/gains the \*\*/); }
    expect(findTerm('Elven', '**Elven**', { col: 'Quality', head: 'Armour and Shield Qualities' })?.ent).toBe('qual.a.elven');
  });
  it('leads from every bold term to words and a place in the Codex', () => {
    const c = JSON.parse(read('data/generated/codex.json')) as CodexBlock[], { at } = paginate(c), lost = new Set<string>(), seen = new Set<string>();
    const walk = (l: ReturnType<typeof inline>, line: string): void => { for (const n of l) { if (n.k === 'b') { const w = plain(n.c), t = findTerm(w, line); if (!t || seen.has(w)) continue; seen.add(w); if (!t.anchor || !at.has(t.anchor)) lost.add(`${w}: ${t.anchor}`); else if (!t.bare && !meaning(t)) lost.add(`${w}: no words`); } else if (n.k === 'i') walk(n.c, line); } };
    for (const l of read('../source/Heraldry_RC529.md').split('\n').slice(260)) if (!l.startsWith('#')) walk(inline(l), l);
    expect(seen.size).toBeGreaterThan(400);
    expect([...lost]).toEqual([]);
    for (const [w, words] of [['Resting', 'does not activate'], ['DEX', 'ranged accuracy'], ['STR', 'melee force'], ['INT', 'perception'], ['SPI', 'willpower'], ['Town Phase', ''], ['Grid Mode', 'battle map'], ['Tabletop Mode:', 'closest points'], ['Sz', ''], ['CV', ''], ['LVL', 'Monster Level'], ['Pull', ''], ['Pulled 1"', ''], ['Pushed 2"', ''], ['Slide', 'direction named'], ['Hide distance', '2"'], ['0 HP', ''], ['Darkvision (9").', 'Darkness'], ['Tremorsense (9").', ''], ['Keen Senses (9").', ''], ['Fly (12").', ''], ['Monster\'s', ''], ['DEX Pen -1', ''], ['Sz S', ''], ['AV 1', ''], ['Arcane Spell', ''], ['Ranged 8"', 'ranged attack'], ['Cone 6"', 'triangle'], ['Recharge 5-6', '']]) { const t = findTerm(w); expect(t, w).toBeDefined(); expect(meaning(t!), w).toContain(words); expect(meaning(t!).length, w).toBeGreaterThan(10); }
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
  it('keep a page that is picked or turned from an open sheet', () => {
    let open = true;
    home(); go('codex', 'one');
    const off = overlay(() => { open = false; });
    go('codex', 'two');
    expect(open).toBe(false); off();
    expect(route.value).toEqual({ name: 'codex', arg: 'two' });
    back(); expect(route.value.arg).toBe('one');
    const shut = overlay(() => undefined);
    turn('three'); shut();
    expect(route.value).toEqual({ name: 'codex', arg: 'three' });
    home(); expect(route.value.name).toBe('title');
  });
  it('are kept for the Forward of the browser, with the line that was being read, and a sheet is not', async () => {
    // As a browser keeps its history: it moves a moment later, and tells it to the page.
    const list: { s: unknown; u: string }[] = [{ s: null, u: '' }];
    let i = 0, slow = 0, told: (e: { state: unknown }) => void = () => undefined;
    const move = (k: number): void => { if (list[i + k]) { i += k; told({ state: list[i].s }); } }, rest = (): Promise<void> => new Promise((r) => { setTimeout(r, 20); });
    vi.stubGlobal('window', {}); vi.stubGlobal('location', { get hash() { return list[i].u; } });
    vi.stubGlobal('addEventListener', (_: string, f: typeof told) => { told = f; });
    vi.stubGlobal('history', { pushState: (s: unknown, _: string, u: string) => { list.splice(++i, 99, { s, u }); }, replaceState: (s: unknown, _: string, u: string) => { list[i] = { s, u }; }, go: (k: number) => { /* Where it leads is settled when it is asked for, and it arrives later. */ const to = i + k; setTimeout(() => move(slow ? to - i : k), slow); } });
    try {
      vi.resetModules();
      const r = await import('../../src/ui/route.ts'), at = (): string => { expect(list[i].u).toBe(r.href(r.route.value.name, r.route.value.arg)); return r.route.value.arg || r.route.value.name; };
      let y = 0;
      r.reading.place = () => ({ id: r.route.peek().arg, k: 0, y, h: 9 });
      r.go('codex'); y = 1; r.go('codex', 'one'); y = 2; r.go('codex', 'two'); y = 3;
      move(-1); expect([at(), r.place()?.y]).toEqual(['one', 2]);
      y = 4; move(1); expect([at(), r.place()?.y]).toEqual(['two', 3]);
      move(-1); expect([at(), r.place()?.y]).toEqual(['one', 4]);
      // By the page's own Back, over two steps, and over several at once.
      r.back(); await rest(); expect(at()).toBe('codex');
      move(1); expect(at()).toBe('one'); move(1); expect(at()).toBe('two');
      r.home(); await rest(); expect(at()).toBe('title');
      move(3); expect(at()).toBe('two'); move(-2); expect(at()).toBe('codex');
      // A new step takes the place of what lay ahead.
      r.go('codex', 'three'); expect(list).toHaveLength(3); move(1); expect(at()).toBe('three');
      // A step back and a new one in the same breath.
      r.go('codex', 'four'); r.go('codex', 'five'); move(-1); r.back(); r.go('codex', 'six'); await rest();
      expect(at()).toBe('six'); move(1); expect(at()).toBe('five'); move(-1); expect(at()).toBe('six');
      // A sheet that Back has closed stays closed, and the page under it stays.
      let open = true;
      r.overlay(() => { open = false; }); move(-1); expect([open, at()]).toEqual([false, 'six']);
      move(1); await rest(); expect(at()).toBe('six'); move(-1); expect(at()).toBe('three');
      // What an earlier visit left ahead is not known, and is not opened.
      (list[i + 1].s as { visit: number }).visit = 1; move(1); await rest(); expect(at()).toBe('three');
      // A sheet that opens while the browser is still on its way back over the one before it: it never goes further back than the game.
      const tick = (ms = 0): Promise<void> => new Promise((f) => { setTimeout(f, ms); });
      slow = 6; const here = i;
      for (const gap of [0, 1, 2, 4, 7, 9]) {
        for (let n = 0; n < 6; n++) { const off = r.overlay(() => undefined); await tick(gap); off(); await tick(gap); }
        const off = r.overlay(() => undefined), off2 = r.overlay(() => undefined); await tick(1); off2(); await tick(1); const off3 = r.overlay(() => undefined);
        await tick(60); expect([i, at()], `a gap of ${gap} ms`).toEqual([here + 2, 'three']);
        off3(); off(); await tick(60); expect([i, at()], `a gap of ${gap} ms`).toEqual([here, 'three']);
      }
      // The same when a page opens instead.
      { const off = r.overlay(() => undefined); await tick(20); off(); await tick(2); r.go('codex', 'seven'); await tick(40); expect([i, at()]).toEqual([here + 1, 'seven']); r.back(); await tick(40); expect([i, at()]).toEqual([here, 'three']); }
    } finally { vi.unstubAllGlobals(); vi.resetModules(); }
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
    expect(purpose(y.s, u, { id: 'push' }, b)).toBe('On a success, Oswin is Pushed up to 2" directly away from Wren. On a failure, nothing happens.');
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

// Powers (8.3 to 8.7), the Summons that they and the Infernal Familiar Talent create, and the backlash tables of 8.2.
import type { BacklashRow, Oddity, PowerGen, RuleGen, SummonRow } from '../../src/data/gen.ts';
import type { Block, Ctx, ExtractModule, ListBlock, ListItem, Section } from '../lib/index.ts';
import { checkRolls, entry, expectCount, fail, fields, IdSet, labelled, ledger, must, parseCost, parseDmg, parseSize, plain, proseRules, slug } from '../lib/index.ts';
import type { ClassData } from './heroes-classes.ts';
import type { Names, TraditionRef } from './heroes-names.ts';
import { inches, int } from './heroes-names.ts';

export interface PowerData { powers: PowerGen[]; summons: SummonRow[]; backlash: BacklashRow[] }

const isTier = (s: Section): boolean => /^Tier \d /.test(s.title);
const HEAD = /^(.+?) \*\*(\[[^\]]+\])\*\*$/;
/** Is this block the numbered heading of a Power: '4. Fireball **[2 AP, 3 NRG]**'? */
const isHead = (b: Block): b is ListBlock => b.t === 'ol' && b.items.length === 1 && HEAD.test(b.items[0].x);

/** '12"', '6" (Place 1 **Summon**)', 'Self', or 'Global'. */
function rangeOf(text: string, n: number): Pick<PowerGen, 'range' | 'rangeIn' | 'self' | 'global' | 'place'> {
  const x = plain(text);
  if (x === 'Self') return { range: text, rangeIn: null, self: true };
  if (x === 'Global') return { range: text, rangeIn: null, global: true };
  const m = /^(\d+)"(?: \(Place (\d+) Summons?\))?$/.exec(x) ?? fail(n, `cannot read a range: ${x}`);
  return { range: text, rangeIn: parseInt(m[1], 10), ...(m[2] ? { place: parseInt(m[2], 10) } : {}) };
}

/** The Summon in the last bullets of a Power: a stat line, its Special Abilities, and its attacks. */
function summon(ctx: Ctx, names: Names, ids: IdSet, by: string, place: number, bullets: ListItem[]): SummonRow {
  const [stat, ...rest] = bullets;
  const l = labelled(stat.x) ?? fail(stat.n, 'cannot read a Summon');
  const [name, each] = must(l.paren, stat.n, 'a Summon without a name').split(', ');
  if ((each === 'Each') !== place > 1 || (each !== undefined && each !== 'Each')) fail(stat.n, `${name}: how many?`);
  const f: Record<string, string> = {};
  for (const part of plain(l.text).split(' | ')) {
    const m = /^([A-Za-z]+) (\S+)$/.exec(part) ?? fail(stat.n, `cannot read ${part}`);
    f[m[1]] = m[2];
  }
  const get = (k: string): string => must(f[k], stat.n, `${name} has no ${k}`);
  expectCount('stats', Object.keys(f).length, 4, stat.n);
  const id = ids.claim(`mon.summon.${slug(name)}`, stat.n);
  const move: NonNullable<SummonRow['move']> = {};
  const abilities: SummonRow['abilities'] = [];
  const attacks: SummonRow['attacks'] = [];
  for (const it of rest) {
    const b = labelled(it.x);
    if (!b?.closed || !b.text || it.sub.length) return fail(it.n, `cannot read a line of ${name}`);
    if (/^Special Abilit(?:y|ies)$/.test(b.name)) {
      for (const x of b.text.split(/;\s*/)) {
        const m = /^\*\*([^*(.]+?)(?: \((\d+)"\))?\.?\*\*\.?$/.exec(x) ?? fail(it.n, `cannot read an ability: ${x}`);
        const sa = names.sa(m[1]);
        abilities.push({ id: `${id}.${slug(m[1])}`, name: m[1], ...(sa ? { sa } : {}), ...(m[2] ? { x: parseInt(m[2], 10) } : {}), text: x, line: it.n });
        if (m[1] === 'Fly') move.fly = parseInt(must(m[2], it.n, 'Fly without a speed'), 10);
      }
      continue;
    }
    // '**Claw:** **1d6 + SPI fire damage**. ...' or '**Needle (Range 12"):** ...'
    const range = b.paren === undefined ? null : parseInt((/^Range (\d+)"$/.exec(b.paren) ?? fail(it.n, `cannot read ${b.paren}`))[1], 10);
    const m = /^\*\*([^*]+ damage)\*\*\.\s*([\s\S]*)$/.exec(b.text) ?? fail(it.n, `cannot read the damage of ${b.name}`);
    attacks.push({ id: `${id}.${slug(b.name)}`, name: b.name, text: it.x, kind: range === null ? 'melee' : 'ranged', reach: range === null ? 1 : 0, range, dmg: parseDmg(m[1], ctx.types, it.n), extra: m[2], line: it.n });
  }
  if (!attacks.length) fail(stat.n, `${name} has no attack`);
  const sz = parseSize(get('Sz'), stat.n);
  if ((sz === 0) !== abilities.some((a) => a.name === 'Small')) fail(stat.n, `${name}: Size and Small do not agree`);
  return entry(ctx, id, name, [stat.n, bullets[bullets.length - 1].end], {
    climate: 'summon' as const, role: '', by, count: place, hp: int(get('HP'), stat.n), av: int(get('AV'), stat.n), spd: inches(get('SPD'), stat.n), lvl: 0, cv: 0, sz,
    ...(Object.keys(move).length ? { move } : {}), ai: [], attacks, abilities,
  });
}

/** Powers of one section: a numbered heading, and then a list of fields. */
function readTier(ctx: Ctx, names: Names, ids: IdSet, t: TraditionRef, s: Section, cls: string | undefined, summons: SummonRow[]): PowerGen[] {
  const tier = parseInt(/^Tier (\d) /.exec(s.title)![1], 10) as PowerGen['tier'];
  const blocks = s.body.filter((b) => b.t !== 'hr');
  const first = blocks.findIndex(isHead);
  if (blocks.slice(0, first).some((b) => b.t !== 'p') || first > 1) fail(s.n, `${s.title}: unexpected blocks before the first Power`);
  const out: PowerGen[] = [];
  for (let i = first; i < blocks.length; i += 2) {
    const [head, list] = [blocks[i], blocks[i + 1]];
    if (!isHead(head) || list?.t !== 'ul') return fail(blocks[i].n, 'expected a Power and its fields');
    const it = head.items[0];
    const [, name, tag] = HEAD.exec(it.x)!;
    const { ap, nrg, blood, tap, reaction } = parseCost(tag, it.n);
    if (ap === undefined || nrg === undefined || tap !== undefined) return fail(it.n, `${name}: cannot use the cost ${tag}`);
    if ((blood !== undefined) !== (t.trad === 'sorcery')) fail(it.n, `${name}: only Sorceries have a Blood Price`);
    const id = ids.claim(`pow.${t.trad}.${slug(name)}`, it.n);
    const at = list.items.findIndex((x) => /^\*\*Summon \(/.test(x.x));
    const own = at < 0 ? list.items : list.items.slice(0, at);
    if (own.some((x) => x.sub.length)) fail(list.n, `${name}: a field with a list in it`);
    const got: Record<string, { text: string; n: number }> = {};
    const empower: PowerGen['empower'] = [];
    for (const f of fields({ ...list, items: own })) {
      const e = /^\[Empower (\d+) NRG\]$/.exec(f.label);
      if (e) empower.push({ nrg: parseInt(e[1], 10), text: f.text });
      else if (f.label in got) fail(f.n, `${name}: ${f.label} twice`);
      else got[f.label] = { text: f.text, n: f.n };
    }
    const take = (label: string): string | undefined => { const v = got[label]?.text; delete got[label]; return v; };
    const range = rangeOf(must(got.Range, it.n, `${name} has no Range`).text, got.Range.n);
    delete got.Range;
    const [trigger, target, area, duration, critical] = ['Trigger', 'Target', 'Area', 'Duration', 'Critical Cast'].map(take);
    const effect = must(take('Effect'), it.n, `${name} has no Effect`);
    if (!!reaction !== (trigger !== undefined)) fail(it.n, `${name}: a Power has a Trigger if and only if it is a Reaction`);
    const other = Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v.text]));
    let made: SummonRow | undefined;
    if (at >= 0) {
      made = summon(ctx, names, ids, id, must(range.place, it.n, `${name}: how many Summons?`), list.items.slice(at));
      summons.push(made);
    } else if (range.place !== undefined) fail(it.n, `${name} places a Summon and has no stat line`);
    out.push(entry(ctx, id, name, [head.n, list.end], {
      trad: t.trad, tier, n: head.start, ...(cls ? { cls: [cls] } : {}), ap, nrg, ...(blood !== undefined ? { blood } : {}), reaction: !!reaction,
      ...(trigger !== undefined ? { trigger } : {}), ...range, ...(target !== undefined ? { target } : {}), ...(area !== undefined ? { area } : {}),
      ...(duration !== undefined ? { duration } : {}), effect, ...(critical !== undefined ? { critical } : {}), empower,
      ...(Object.keys(other).length ? { other } : {}), ...(made ? { summon: made.id } : {}),
    }));
  }
  const die = /\(d(\d+)\)$/.exec(s.title);
  if (!die !== (tier === 0)) fail(s.n, `${s.title}: only Tiers 1 to 3 have a die`);
  checkRolls(out.map((p) => [p.n, p.n]), die ? parseInt(die[1], 10) : 3, s.n);
  return out;
}

/** The class that knows the Tier 0 Powers of a section, from the text of the classes: 'You know the three Cleric **Tier 0 Orisons** listed in **8.4**.' */
function tierZeroClass(s: Section, sec: string, data: ClassData): string {
  const hits = data.abilities.flatMap((a) => {
    const m = /^You know the (?:three|3) (?:(\w+) )?\*\*(Tier 0 [^*]+)\*\* listed in \*\*([\d.]+)\*\*\./.exec(a.effect);
    if (!m || m[3] !== sec) return [];
    const name = must(data.classes.find((c) => c.id === a.cls[0]), a.lines[0], 'a class').name;
    if (m[1] && m[1] !== name) fail(a.lines[0], `${name} knows the Powers of ${m[1]}`);
    return s.title.endsWith(`: ${name}`) || s.title === m[2] ? [a.cls[0]] : [];
  });
  if (hits.length !== 1) fail(s.n, `${s.title}: ${hits.length} classes know these Powers`);
  return hits[0];
}

const singular = (x: string): string => x.replace(/ies$/, 'y').replace(/s$/, '');
/** The five tables that a natural 1 rolls on. */
function backlash(ctx: Ctx, names: Names, ids: IdSet): BacklashRow[] {
  const top = ctx.sec('8.2');
  const out: BacklashRow[] = [];
  const seen = new Set<string>();
  for (const s of top.children) {
    const list = s.body.filter((b): b is ListBlock => b.t === 'ol');
    const intro = s.body.map((b) => (b.t === 'p' ? b.x : '')).join('\n');
    const die = /roll \*\*1d(\d+)\*\*/.exec(intro);
    if (!list.length || !die || !/natural \*\*1\*\*/.test(intro)) continue;
    if (list.length > 1) fail(s.n, `${s.title}: two lists`);
    const trads = names.traditions.filter((t) => plain(intro).includes(singular(t.name)));
    if (trads.length !== 1 || seen.has(trads[0].trad)) fail(s.n, `${s.title}: which tradition?`);
    seen.add(trads[0].trad);
    const table = slug(s.name.replace(/\s*\([^()]*\)$/, ''));
    const rows = list[0].items.map((it, k): BacklashRow => {
      const l = labelled(it.x);
      if (!l?.closed || !l.text || l.tag || l.paren !== undefined || it.sub.length) return fail(it.n, 'cannot read a backlash result');
      const roll = list[0].start + k;
      return entry(ctx, ids.claim(`rule.8-2.${table}.${slug(l.name)}`, it.n), l.name, it, { trad: trads[0].trad, die: parseInt(die[1], 10), roll: [roll, roll] as [number, number], effect: l.text });
    });
    checkRolls(rows.map((r) => r.roll), parseInt(die[1], 10), s.n);
    out.push(...rows);
  }
  expectCount('backlash tables', seen.size, 5, top.n);
  expectCount('backlash results', out.length, 30, top.n);
  return out;
}

/** Wording that differs from the way every other Power says the same thing. The text stays as printed. */
function wording(out: PowerGen[]): Oddity[] {
  const odd: Oddity[] = [];
  for (const p of out) {
    const note = (what: string, reading: string): void => { odd.push({ line: p.lines[0], what: `${p.name}: ${what}`, reading }); };
    for (const sentence of plain(p.effect).split(/(?<=\.) /)) {
      const twice = /^(until the end of the [a-z]+), [^,]*\b\1\b[^,]*$/i.exec(sentence);
      if (twice) note(`the effect says '${twice[1].toLowerCase()}' twice in one sentence.`, 'One duration; the repetition changes nothing.');
      if (/\breduce\b.* damage .*\bby \d+d\d+/i.test(sentence) && !/to a minimum of 0/.test(sentence)) note('the reduction of damage does not say \'to a minimum of 0\', and the other Powers do.', 'Damage cannot go below 0.');
      if (/teleport.* a legal space\b/i.test(sentence)) note('the teleport is to \'a legal space\', and the other Powers say \'a legal unoccupied space\'.', 'The space must be unoccupied, as for the others.');
    }
  }
  return odd;
}

/** Summons whose name holds a movement mode that their profile does not have. */
function misnamed(summons: SummonRow[]): Oddity[] {
  return summons.flatMap((s) => {
    const mode = (['fly', 'swim', 'climb', 'burrow'] as const).find((m) => s.name.toLowerCase().split(' ').includes(m) && !s.move?.[m]);
    return mode ? [{ line: s.lines[0], what: `${s.name} has no ${mode} movement, although its name says so.`, reading: 'It moves as its profile prints.' }] : [];
  });
}

const powers: ExtractModule = {
  name: 'powers',
  needs: ['heroes-names', 'heroes-classes'],
  run(ctx) {
    const names = ctx.use<Names>('heroes-names');
    const data = ctx.use<ClassData>('heroes-classes');
    const ids = new IdSet();
    const out: PowerGen[] = [];
    const summons: SummonRow[] = [];
    const rules: RuleGen[] = [];
    const count: Record<string, number> = { arcane: 66, divine: 66, druidic: 66, sorcery: 63, psychic: 63 };
    for (const t of names.traditions) {
      const odd = t.sec.children.find((s) => !isTier(s) || s.children.length > 0);
      if (odd) fail(odd.n, `${odd.title}: not a list of Powers`);
      const own = t.sec.children.flatMap((s) => readTier(ctx, names, ids, t, s, /^Tier 0 /.test(s.title) ? tierZeroClass(s, t.sec.num!, data) : undefined, summons));
      expectCount(t.name, own.length, count[t.trad], t.sec.n);
      out.push(...own);
      // The core reads the lead of 8.3 itself.
      if (t.sec.num !== '8.3') rules.push(...proseRules(ctx, t.sec, { skip: isTier }));
    }
    const top = ctx.sec('8').n;
    expectCount('Powers', out.length, 324, top);
    expectCount('Reaction Powers', out.filter((p) => p.reaction).length, 33, top);
    expectCount('Empower options', out.reduce((n, p) => n + p.empower.length, 0), 35, top);
    expectCount('Summon Powers', summons.length, 11, top);
    ids.claim(data.imp.id, data.imp.lines[0]);
    summons.push(data.imp);
    const back = backlash(ctx, names, ids);
    const result: PowerData = { powers: out, summons, backlash: back };
    return {
      files: { 'powers.json': out, 'summons.json': summons, 'backlash.json': back },
      ledger: [...ledger('power', out), ...ledger('summon', summons), ...ledger('backlash', back)],
      rules, oddities: [...wording(out), ...misnamed(summons)], data: result,
      counts: { Powers: out.length, Reactions: 33, 'Empower options': 35, Summons: summons.length, 'backlash results': back.length },
    };
  },
};
export default powers;

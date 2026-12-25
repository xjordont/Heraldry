// The 120 Secondary Objectives (10.2) and the 36 Weather results (10.3).
import type { Oddity, SecondaryBlock, SecondaryGen, WeatherEntry } from '../../src/data/gen.ts';
import { boldTerms, checkRolls, entry, expectCount, fail, IdSet, isFlavour, ledger, onlyTable, plain, records, rollRange, slug, titleSlug } from '../lib/index.ts';
import type { Ctx, ExtractModule } from '../lib/index.ts';
import { climateSections, coinsIn, interactCosts, NUMBERED, readLabel } from '../parse/scenarios.ts';

/** Field names of the Interaction Template, as slugs: 'setup', 'trigger', 'interact', ... */
function template(ctx: Ctx): Set<string> {
  const s = ctx.sec('10.2');
  const p = s.body.find((b) => b.t === 'p' && /^\*\*Interaction Template\.\*\*/.test(b.x));
  if (p?.t !== 'p') fail(s.n, 'no Interaction Template');
  return new Set(boldTerms(p.x).slice(1).map((x) => titleSlug(x)));
}

/** 'Interact [1 AP], Inspect', 'Escape, Failure', and 'Critical Failure (natural 1)' name a field and what it belongs to. */
function block(x: string, line: number, known: Set<string>): SecondaryBlock | null {
  const l = readLabel(x, line);
  if (!l) return null;
  const label = /^\*\*([^*]+?)(?::\*\*|\*\*:)/.exec(x)![1];
  const parts = l.label.split(', ').map((p) => ({ p, field: titleSlug(p.replace(/^Critical /, '')), critical: p.startsWith('Critical ') }));
  const at = parts.filter((p) => known.has(p.field));
  if (at.length !== 1 || parts.length > 2) fail(line, `${label} is not a field of the Interaction Template`);
  const of = parts.find((p) => p !== at[0])?.p;
  // The cost stands before the comma in 'Interact [1 AP], Inspect', and at the end in 'Interact [1 AP]'.
  const cost = l.ap ?? (/ \[(\d+) AP\]$/.exec(at[0].p)?.[1] as string | undefined);
  if (at[0].field === 'interact' && cost === undefined) fail(line, 'an Interact without a cost');
  return {
    label, text: l.text, line, field: at[0].field, ...(of ? { of } : {}), ...(cost === undefined ? {} : { ap: Number(cost) }),
    ...(at[0].critical ? { critical: true as const } : {}), ...(l.paren ? { paren: l.paren } : {}),
  };
}

function secondary(ctx: Ctx, ids: IdSet): SecondaryGen[] {
  const known = template(ctx);
  return climateSections(ctx, ctx.sec('10.2'), / Secondary Objectives \(1d20\)$/).flatMap(({ s, climate, name }) => {
    if (s.children.length) fail(s.n, 'subsections under a Secondary Objective list');
    const body = s.body.filter((b) => b.t !== 'hr');
    expectCount(`${name} Secondary Objectives`, body.length, 20, s.n);
    return body.map((b, i): SecondaryGen => {
      if (b.t !== 'p') fail(b.n, `expected a Secondary Objective, found ${b.t}`);
      const lines = b.x.split('\n');
      if (lines.length !== b.end - b.n + 1) fail(b.n, 'the lines of this entry do not match the manuscript');
      const m = NUMBERED.exec(lines[0]) ?? fail(b.n, `expected '**N. Name.**', found: ${lines[0]}`);
      if (Number(m[1]) !== i + 1) fail(b.n, `expected number ${i + 1}, found ${m[1]}`);
      const flavour: string[] = [];
      const blocks = lines.slice(1).map((x, k): SecondaryBlock => {
        const line = b.n + 1 + k;
        const made = block(x, line, known);
        if (made) return made;
        if (!isFlavour(x)) fail(line, `expected a field, found: ${x.slice(0, 60)}`);
        flavour.push(plain(x));
        return { label: '', text: x, line, field: 'flavour' };
      });
      if (!['setup', 'trigger'].includes(blocks[0]?.field)) fail(b.n, `${m[2]} opens with neither Setup nor Trigger`);
      const coins = coinsIn(ctx, b.n, b.end);
      return entry(ctx, ids.claim(`sec.${climate}.${slug(m[2])}`, b.n), m[2], b, {
        climate, roll: i + 1, blocks, ...(flavour.length ? { flavour: flavour.join('\n\n') } : {}), ...(coins.length ? { coins } : {}),
      });
    });
  });
}

function weather(ctx: Ctx, ids: IdSet): WeatherEntry[] {
  return climateSections(ctx, ctx.sec('10.3'), / (?:Weather|Cavern Conditions) Table$/).flatMap(({ s, climate }) => {
    const t = onlyTable(s);
    if (!/ Condition$/.test(t.head[1])) fail(t.n, `the second column is ${t.head[1]}`);
    const rows = records(t, ['1d6', t.head[1], 'Effect']).map(({ n, cell }) => {
      const name = plain(cell[t.head[1]]);
      return entry(ctx, ids.claim(`wea.${climate}.${slug(name)}`, n), name, { n }, { climate, roll: rollRange(cell['1d6'], n), effect: cell.Effect });
    });
    checkRolls(rows.map((r) => r.roll), 6, t.n);
    expectCount(`${climate} Weather results`, rows.length, 6, t.n);
    return rows;
  });
}

const PROFILE = /\bHP \d+ \| AV \d+ \| SPD \d+"/;

const module: ExtractModule = {
  name: 'scenarios-secondary',
  run(ctx) {
    const ids = new IdSet();
    const sec = secondary(ctx, ids);
    const wea = weather(ctx, ids);
    // An entry that rewards nobody and names no success cannot be completed, and 10.5.10 asks a party to complete it.
    const rewards = (e: SecondaryGen): boolean => e.blocks.some((x) => x.field === 'reward' || x.field === 'success' || /\b(?:gains|worth) \*\*[^*]*Coins/.test(x.text));
    const oddities: Oddity[] = sec.filter((e) => !rewards(e)).map((e) => ({
      line: e.lines[0], what: `${e.name} prints no Success, no Reward, and nothing to gain, but a Major Victory (10.5.10) asks the party to complete every listed Secondary Objective.`,
      reading: 'It is a hazard. Ruling R-20 (docs/RULINGS.md) says when it counts as completed.',
    }));
    for (const e of sec) {
      const [first] = e.blocks;
      if (first.field !== 'setup') oddities.push({ line: e.lines[0], what: `${e.name} has no Setup, where every other Secondary Objective opens with one.`, reading: 'Nothing is placed: a field that an entry omits has no effect (Interaction Template, 10.2).' });
      for (const x of e.blocks) if (x.field === 'setup' && interactCosts(x.text, x.line).length) oddities.push({ line: x.line, what: `${e.name} prints its Interacts inside Setup.`, reading: 'They are available in play, like an Interact field.' });
      for (const x of e.blocks) if (x.critical) oddities.push({ line: x.line, what: `${e.name} prints a ${x.label}, which is not a field of the Interaction Template (10.2).`, reading: 'It is the result of a natural 1. The field is marked `critical`.' });
      for (const f of e.coins ?? []) if (f.expr.startsWith('max(') && !f.expr.includes('/')) oddities.push({ line: f.line, what: `${e.name} gives a minimum to ${f.raw}, which is never below it at APL 1 or more.`, reading: 'The minimum is kept, and never applies.' });
    }
    // Combatants with a one-line profile, in this part and in the scenarios.
    let profiles = 0;
    const [from, to] = [ctx.sec('10.2').n, ctx.sec('10.4').end];
    for (let n = from; n <= to; n++) if (PROFILE.test(plain(ctx.ms.line(n)))) profiles++;
    return {
      files: { 'secondary.json': sec, 'weather.json': wea },
      ledger: [...ledger('secondary', sec), ...ledger('weather', wea)],
      oddities, data: { secondary: sec, weather: wea },
      counts: {
        'Secondary Objectives': expectCount('Secondary Objectives', sec.length, 120, ctx.sec('10.2').n),
        'Weather results': expectCount('Weather results', wea.length, 36, ctx.sec('10.3').n),
        'one-line profiles in 10.2 to 10.4': expectCount('one-line profiles', profiles, 10, from),
      },
    };
  },
};
export default module;

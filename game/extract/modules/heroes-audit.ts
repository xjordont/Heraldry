// Checks each ready-made Hero against chapters 6 to 8: the items of all 28, and the numbers of the 24 of Basic Mode (B.4), which
// name their ancestry and background. It writes no file: every difference becomes an oddity, and the profile stays as printed.
import type { HeroGen, HeroItem, ItemRef, Oddity, Req, Sourced } from '../../src/data/gen.ts';
import type { Ctx, ExtractModule } from '../lib/index.ts';
import { must, parseReq, parseTraits, parseWeaponDamage, plain } from '../lib/index.ts';
import type { HeroData } from './heroes.ts';
import type { CatalogItem, Names } from './heroes-names.ts';
import { inches, int, SCORES } from './heroes-names.ts';
import type { ProfileData } from './profiles.ts';

const show = (x: number[]): string => x.map((n, i) => `${SCORES[i]} ${n > 0 ? '+' : ''}${n}`).join(', ');
const sum = (h: HeroGen, re: RegExp): number => h.rules.reduce((n, r) => { const m = re.exec(plain(r.text)); return n + (m ? parseInt(m[1], 10) : 0); }, 0);

/** Requirements of a row in chapter 7, after a quality that lowers one. */
function reqOf(it: CatalogItem, qual: string | undefined): Req {
  const parts = (['STR Req', 'DEX Req'] as const).flatMap((k) => { const v = plain(it.cell[k] ?? '-'); return v === '-' ? [] : [`${k.slice(0, 3)} ${v}`]; });
  const req = parseReq(parts.join(', '), it.line);
  // Elven: 'Reduce this weapon's DEX requirement by 1. If this would reduce the requirement below 1, the weapon has no DEX Req.'
  if (qual === 'qual.w.elven' && req.DEX !== undefined) { if (req.DEX > 1) req.DEX--; else delete req.DEX; }
  return req;
}

const heroesAudit: ExtractModule = {
  name: 'heroes-audit',
  needs: ['heroes-names', 'heroes', 'profiles', 'traits'],
  run(ctx) {
    const names = ctx.use<Names>('heroes-names');
    const data = ctx.use<HeroData>('heroes');
    const traits = ctx.use<Sourced[]>('traits');
    const oddities: Oddity[] = [];
    const t = must(traits.find((x) => x.id === 'trait.thrown'), ctx.sec('7.7').n, 'no Thrown');
    const thrown = int(must(/ranged attack out to (\d+)" unless/.exec(plain(t.text)), t.lines[0], 'Thrown without a range')[1], t.lines[0]);
    const fewer: string[] = [];
    let others = 0;
    const load = (xs: ItemRef[]): string => { const n = new Map<string, number>(); for (const x of xs) { const k = `${x.e} ${x.qual ?? ''}`; n.set(k, (n.get(k) ?? 0) + x.q); } return [...n].map((x) => x.join(' ')).sort().join(); };
    const { heroes } = ctx.use<ProfileData>('profiles');
    for (const h of heroes) {
      const odd = (line: number, what: string, reading = 'The profile holds as printed.'): void => { oddities.push({ line, what, reading }); };
      // An item that chapter 7 does not have was reported when it was read.
      for (const i of h.items) { const row = names.byId.get(i.e); if (row) checkItem(ctx, h, i, row, thrown, odd); }
      if (h.profile !== 'basic') continue;
      const cls = must(data.classes.find((c) => c.id === h.cls), h.lines[0], 'no class');
      const anc = must(data.ancestries.find((a) => a.id === h.anc), h.lines[0], 'no ancestry');
      const bg = must(data.backgrounds.find((b) => b.id === h.bg), h.lines[0], 'no background');
      const compare = (what: string, printed: number | string, built: number | string, line = h.lines[0] + 2): void => {
        if (printed !== built) odd(line, `${h.name} prints ${what} ${printed}; ancestry, background, class, Talents, and equipment give ${built}.`);
      };

      const built = SCORES.map((s, i) => anc.base[i] + cls.mods[i] + (bg.scores?.[s] ?? 0));
      const more = h.ab.map((v, i) => v - built[i]);
      // Versatile adds +1 to one score.
      const free = h.rules.some((r) => /add \+1 to any one ability score/.test(plain(r.text))) ? 1 : 0;
      if (more.some((v) => v < 0) || more.reduce((a, b) => a + b, 0) !== free) odd(h.lines[0] + 4, `${h.name} prints ${show(h.ab)}; ancestry, background, and class give ${show(built)}${free ? ', and one more +1' : ''}.`);

      compare('HP', h.hp, anc.hp + cls.hp + sum(h, /(?:increase your Max HP by |Gain \+)(\d+)(?= Max HP|[.,])/));
      compare('Luck', h.luck, anc.luck + (bg.luck ?? 0));
      const cast = cls.cast ? h.ab[SCORES.indexOf(cls.cast)] : 0;
      const pool = cls.nrg ? Math.max(0, h.lvl + 2 * cast) + sum(h, /Increase your Max NRG by (\d+)/) + (h.rules.some((r) => /Max NRG by \d+ \+ your Level/.test(plain(r.text))) ? h.lvl : 0) : 0;
      compare('NRG', h.nrg, pool);
      compare('Coins', `${h.coins}c`, `${bg.coins ?? 0}c`);
      const worn = h.items.filter((i) => i.maxSpeed !== undefined && !i.unmet);
      compare('SPD', h.spd, Math.min(anc.spd + sum(h, /Gain \+(\d+)" SPD/), ...worn.map((i) => i.maxSpeed!)));
      const dice = (e: string): string | undefined => worn.find((i) => i.e.startsWith(e))?.ad?.raw;
      const [chest, shield] = [dice('arm.'), dice('shd.')];
      compare('AD', h.ad, [...(chest ? [`${chest} (Chest)`] : []), ...(shield ? [`${shield} (Shield, Block only)`] : [])].join(' + ') || 'None');

      // The rules of the weapon traits belong to the weapons that the Hero can equip. A quality may have one too (Masterwork).
      const usable = h.items.filter((i) => !i.unmet);
      const need = new Set(usable.flatMap((i) => (i.traits ?? []).map((t) => `trait.${t.t}`)));
      const quality = new Set(usable.flatMap((i) => (i.qual ? [i.qual.replace(/^qual\.w\./, 'mat.')] : [])));
      const have = new Set(h.rules.filter((r) => r.group === 'Weapon Trait Rules').map((r) => r.e));
      const list = (x: string[]): string => x.map((t) => must(traits.find((y) => y.id === t), h.lines[0], `no trait ${t}`).name).join(', ');
      const missing = [...need].filter((t) => !have.has(t)), extra = [...have].filter((t) => !need.has(t) && !quality.has(t));
      if (missing.length) odd(h.lines[1], `${h.name}'s Weapon Trait Rules do not restate ${list(missing)}, which a weapon in the profile has.`, 'The trait holds, with its text in 7.7.');
      if (extra.length) odd(h.lines[1], `${h.name}'s Weapon Trait Rules restate ${list(extra)}, which no weapon that this Hero can equip has.`, 'It has no effect.');

      if (!data.packages.some((p) => p.cls === h.cls && load([...p.items, ...bg.items]) === load(h.items))) others++;
      const start = cls.powers?.start ?? 0, known = h.powers.filter((p) => p.ids.length === 1).length;
      if (start !== known) fewer.push(`${h.name} (${known} of ${start})`);
    }
    if (fewer.length) oddities.push({
      line: ctx.sec('B.4').body[0].n, what: `Basic Mode Heroes list fewer Tier 1 Powers than 6.13 gives their class: ${fewer.join(', ')}.`,
      reading: 'The Powers listed on a profile are that Hero\'s known Powers for Basic Mode, as B.4 says.',
    });
    if (others) oddities.push({
      line: ctx.sec('B.4').n, what: `${others} of the ${heroes.filter((h) => h.profile === 'basic').length} Basic Mode Heroes carry other equipment than a starting package of their class (6.13) with the items of their background (6.10).`,
      reading: 'The listed equipment is what they carry, as B.4 says.',
    });
    return { files: {}, ledger: [], oddities, counts: { 'Heroes compared': heroes.length } };
  },
};

/** An item of a profile against its row in chapter 7. */
function checkItem(ctx: Ctx, h: HeroGen, i: HeroItem, row: CatalogItem, thrown: number, odd: (line: number, what: string, reading?: string) => void): void {
  const differs = (what: string, a: string, b: string): void => { if (a !== b) odd(i.line, `${h.name}'s ${i.name} prints ${what} ${a || 'none'}; line ${row.line} prints ${b || 'none'}.`); };
  if (row.kind === 'wpn') {
    const full = must(parseWeaponDamage(row.cell.Damage, ctx.types, row.line), row.line, 'no damage');
    const die = (d: HeroItem['dmg']): string => (d ?? []).map((x) => `${x.dice.map(([n, s]) => `${n}d${s}`).join('+')}${x.flat ? `+${x.flat}` : ''} ${x.type}`).join(' and ');
    differs('damage', die(i.dmg), die(full.dmg));
    // 'Longsword (one-handed with shield)' has no use for the two-handed die.
    if (i.two || !i.note) differs('two-handed damage', die(i.two), die(full.two));
    // 'Thrown 6"' and 'Ranged 12"' in a profile: the range is a column of the ranged table, and 7.7 gives it for the melee table.
    const range = row.cell.Range === undefined ? thrown : inches(row.cell.Range, row.line);
    const print = (t: { t: string; x?: number | string }[]): string => t.map((x) => `${x.t}${x.x === undefined ? '' : ` ${x.x}"`}`).sort().join(', ');
    differs('the traits', print(i.traits ?? []), print(parseTraits(row.cell.Traits, row.line).map((t) => ((t.t === 'thrown' || t.t === 'ranged') && t.x === undefined ? { ...t, x: range } : t))));
    // 'one-handed or ... two-handed' covers a Versatile weapon.
    if (i.hands !== undefined) differs('Hands', String(i.hands), plain(row.cell.Hands));
    else if (!i.two && plain(row.cell.Hands) === '2') odd(i.line, `${h.name}'s ${i.name} does not say that it needs two hands (line ${row.line}).`, 'It needs two hands.');
  } else if (row.kind === 'arm' || row.kind === 'shd') {
    differs('AD', i.ad?.raw ?? '', plain(row.cell.AD));
    if (i.dexPen !== undefined) differs('DEX Pen', String(i.dexPen), String(int(row.cell['DEX Pen'], row.line)));
    if (i.maxSpeed !== undefined) differs('Max Speed', String(i.maxSpeed), String(inches(row.cell['Max Speed'], row.line)));
  } else return;
  const req = reqOf(row, i.qual);
  const unmet = SCORES.flatMap((s, k) => (req[s] !== undefined && h.ab[k] < req[s]! ? [`${s} Req ${req[s]}`] : [])).join(', ');
  if (unmet !== (i.unmet ?? '')) odd(i.line, i.unmet
    ? `${h.name}'s ${i.name}: the profile says that the Hero does not meet ${i.unmet}; line ${row.line} and the Hero's scores give ${unmet || 'no unmet requirement'}.`
    : `${h.name} does not meet the ${unmet} of ${i.name} (line ${row.line}), and the profile does not say so.`);
}
export default heroesAudit;

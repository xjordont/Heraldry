// Campaign setup (11.1.3), and the creation of Heroes for it and for recruits.
import { choose, draft, finish, isRare, itemName, missing, roll, type Built, type Chance, type Draft, type Format } from '../setup/create.ts';
import { leaderNo, quickHero } from '../setup/party.ts';
import { die } from '../engine/rng.ts';
import type { Side } from '../engine/types.ts';
import { DB, defOps, DRAFT, Illegal, K, WAIT } from './core.ts';
import type { DraftMove, Frame, Gear } from './types.ts';

const chance = (k: K): Chance => (n) => die(k.c.rng, 'setup', n) - 1;
/** Answers that a roll settles for good. The book lets a player roll or choose, and not roll until it suits them. */
const FIXED: Record<string, string[]> = { anc: ['anc'], bg: ['bg'], cls: ['cls'], pkg: ['pkg', 'cls'], 'cls.talent': ['cls.list'], scrolls: ['bg.apprentice', 'bg'] };
const names = (k: K): string[] => k.c.parties.flatMap((p) => [...p.heroes, ...p.dead.map((x) => x.m), ...p.graves.map((x) => x.m)].map((m) => m.hero.name));

DRAFT.move = (k, f, m: DraftMove) => {
  const d = f.v.draft as Draft, o = f.v.format as Format, fixed = (f.v.fixed ??= []) as string[];
  if ('set' in m) {
    if (fixed.includes(m.set)) throw new Illegal('That was rolled, and the roll stands.');
    f.v.draft = choose(DB, d, m.set, m.ids, o);
  } else if ('roll' in m) {
    if (!FIXED[m.roll] || FIXED[m.roll].some((x) => x === m.roll && fixed.includes(x)) || d.dice[m.roll]) throw new Illegal('That was rolled, and the roll stands.');
    const x = roll(DB, d, m.roll, chance(k), { ...o, ...(m.die ? { die: m.die } : {}) });
    for (const r of x.dice[m.roll] ?? []) k.ev.push({ t: 'roll', d: 0, r, why: `Hero creation: ${m.roll}`, ent: 'rule.6-5' });
    f.v.draft = x;
    fixed.push(...FIXED[m.roll].filter((y) => !fixed.includes(y)));
  } else if ('name' in m) { f.v.draft = { ...d, name: String(m.name).slice(0, 40) }; if (m.portrait) f.v.portrait = String(m.portrait).slice(0, 80); }
  else if ('quick' in m) {
    if (fixed.length) throw new Illegal('Something was rolled for this Hero, and the roll stands.'); 
    // In a campaign all starting coins go to the Treasury (2042), and there is no Town before the first adventure: the choices of the builder count, and its purchases do not.
    f.v.built = finish(DB, quickHero(DB, chance(k), { ...m.quick, id: d.id, lvl: 1, save: true, matched: o.matched, rare: o.rare, not: names(k) }).draft, o);
  }
  else { const no = missing(DB, d, o); if (no.length) throw new Illegal(no.join(' ')); f.v.built = finish(DB, d, o); }
};

/** Coins by their source (15093). What is left over comes from random creation. */
function purse(k: K, side: Side, b: Built): void {
  const h = b.hero, bg = DB.backgrounds.get(h.bg), pkg = b.draft.a.pkg?.[0], x = pkg ? DB.packages.get(pkg).coins : 0, y = Math.min(bg.coins ?? 0, b.coins - x);
  if (pkg) k.coins(side, x, `${h.name}: starting package`, pkg);
  k.coins(side, y, `${h.name}: ${bg.name}`, h.bg);
  k.coins(side, b.coins - x - y, `${h.name}: random creation`, 'rule.6-5');
}

defOps({
  /** Creates one Hero and adds them to the Roster. v: { side, recruit? }. */
  create(k, f: Frame) {
    const side = f.v.side as Side, p = k.party(side), recruit = !!f.v.recruit;
    if (!f.v.draft) {
      f.v.draft = draft(`h${k.c.next++}`);
      // 15141 and 15230: no random-creation bonus in a rival campaign, and none for a recruit. 2211: one rare ancestry in a starting Roster.
      f.v.format = { matched: k.rival || recruit, rare: !recruit && p.heroes.some((m) => isRare(DB, m.hero.anc)) } satisfies Format;
    }
    if (!f.v.built) { k.put({ k: 'draft', key: 'draft', side, at: 'create', title: recruit ? 'Create the new recruit.' : `Create Hero ${p.heroes.length + 1} of ${k.c.size}.`, ent: recruit ? 'rule.11-1-6' : 'rule.6-2', options: [], draft: f.v.draft, format: f.v.format }); return WAIT; }
    const b = f.v.built as Built, h = b.hero;
    if (f.v.portrait) h.portrait = f.v.portrait as string;
    if (recruit) h.items = [...h.items, ...b.storage].map((it): Gear => ({ ...it, issue: 1 }));
    p.heroes.push({ hero: h, joined: k.c.n, done: 0, marks: [] });
    k.log(side, { k: 'join', hero: h.id, name: h.name, why: recruit ? 'Recruited at the Grand Hall' : 'One of the first', ent: recruit ? 'rule.11-1-6' : 'rule.11-1-3.starting-roster', pub: 1 });
    if (recruit) return;
    purse(k, side, b);
    for (const it of b.storage) k.give(side, it, `${h.name} cannot equip the ${itemName(DB, it)}`, 'rule.11-1-3.starting-treasury-and-storage');
  },
  'setup.heroes'(k, f) { if (k.party(f.v.side).heroes.length < k.c.size) return k.push('create', { side: f.v.side }); k.party(f.v.side).active = k.party(f.v.side).heroes.map((m) => m.hero.id); },
  /** The first Party Leader, and a new one after the Fate of the last (2018 to 2028). */
  leader(k, f) {
    const p = k.party(f.v.side), l = p.heroes.map((m) => m.hero);
    if (l.some((h) => h.id === p.leader)) return;
    const x = k.one(f, 'who', { side: f.v.side, at: 'leader', title: 'Who is the Party Leader?', ent: 'rule.6-1.party-leader', options: l.map((h) => { const no = leaderNo(l, h.id); return { id: h.id, label: h.name, note: `INT + SPI: ${h.ab[2] + h.ab[3]}`, ...(no ? { no } : {}) }; }) });
    if (x === null) return WAIT;
    p.leader = x;
  },
  'setup.outfit'(k, f) { return k.one(f, 'ok', { side: f.v.side, at: 'setup.outfit', title: 'Equip the party for its first adventure.', ent: 'rule.11-1-3.starting-treasury-and-storage', options: [{ id: 'ready', label: 'Ready' }], orders: ['gear'] }) === null ? WAIT : undefined; },
});

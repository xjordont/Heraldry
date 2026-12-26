// Journey Home from the Undermarches and the Pale City (15359 to 15403): the 40 results, their hooks, and the rules that they bring into a battle.
import { canPlace, distHalf } from '../engine/geom.ts';
import { take, type Handler as BattleStep } from '../engine/core.ts';
import { touch } from '../engine/query.ts';
import { G2, occ } from '../engine/space.ts';
import { squareName } from '../engine/summon.ts';
import { stand } from '../engine/setup.ts';
import type { EffectFile, Obj, Side, Sq, State, Uid, Unit } from '../engine/types.ts';
import { lies, reveal } from '../scenarios/objects.ts';
import { part, WAIT } from './core.ts';
import { HOOKS } from './outcomes.ts';
import type { CarriedOut, Out } from './types.ts';

const HEAL = 'pot.t1.healing-potion', ANTI = 'pot.t1.antitoxin';
/** 10405. It stays until Quiet the Bells lifts it (15493). */
export const SONG = 'mon.the-voice-beneath-the-bells.heard-the-song';
const some: Out = { o: 'who', how: 'random' }, pick = (why: string): Out => ({ o: 'who', how: 'choose', why });
const slowed: Out = { o: 'next', x: { k: 'cond', c: 'slowed' } };
const rule = (r: string): Out => ({ o: 'next', x: { k: 'rule', r } });

export const JOURNEYS_2: Record<string, Out[]> = {
  'jny.undermarches.1': [some, { o: 'next', x: { k: 'hp', n: '1d6' } }],
  'jny.undermarches.2': [{ o: 'town', m: { k: 'tap', n: 3 } }],
  'jny.undermarches.3': [{ o: 'item', e: HEAL }, { o: 'coins', n: 1 }],
  'jny.undermarches.4': [{ o: 'item', e: ANTI }, pick('Underground Spring: who is Resistant to poison at first?'), rule('jny.undermarches.4')],
  'jny.undermarches.5': [{ o: 'custom', fn: 'j2.mode', v: { rival: [{ o: 'next', x: { k: 'rolloff', to: 'them' } }], solo: [{ o: 'next', x: { k: 'fact', key: 'noWinner' } }] } }],
  'jny.undermarches.6': [{ o: 'town', m: { k: 'off', n: 4, at: ['the-chapel', 'the-ironworks'], uses: 1 } }],
  'jny.undermarches.7': [{ o: 'item', e: ANTI }],
  'jny.undermarches.8': [{ o: 'next', x: { k: 'groups', n: 1 } }],
  'jny.undermarches.9': [pick('Abandoned Tools: who takes them along?'), rule('jny.undermarches.9')],
  'jny.undermarches.10': [],
  'jny.undermarches.11': [{ o: 'next', x: { k: 'rule', r: 'jny.undermarches.11', all: true } }],
  'jny.undermarches.12': [{ o: 'coins', n: -1 }, { o: 'lose', what: 'consumable', from: 'carried' }],
  'jny.undermarches.13': [some, { o: 'check', ab: 'STR', fail: [slowed] }],
  'jny.undermarches.14': [{ o: 'coins', n: 2 }],
  'jny.undermarches.15': [{ o: 'item', e: 'psn.t1.basic-venom' }],
  'jny.undermarches.16': [{ o: 'next', x: { k: 'fact', key: 'treasure', n: 1 } }],
  'jny.undermarches.17': [{ o: 'next', x: { k: 'fact', key: 'forward', n: 2, v: 2 } }],
  'jny.undermarches.18': [{ o: 'custom', fn: 'j2.bridge' }],
  'jny.undermarches.19': [{ o: 'town', m: { k: 'off', n: 4, at: ['the-arcane-spire'], uses: 1 } }],
  'jny.undermarches.20': [{ o: 'coins', n: 3 }, { o: 'item', table: 'tier-1-scrolls' }],

  'jny.pale-city.1': [{ o: 'town', m: { k: 'tap', n: 3 } }],
  'jny.pale-city.2': [some, { o: 'next', x: { k: 'hp', n: '1d6' } }],
  'jny.pale-city.3': [{ o: 'coins', n: 2 }, { o: 'item', e: HEAL }],
  'jny.pale-city.4': [{ o: 'town', m: { k: 'off', n: 4, at: ['the-chapel'], uses: 1 } }, pick('Chapel of Saint Cael: who is steadier against fear?'), { o: 'custom', fn: 'j2.boon' }],
  'jny.pale-city.5': [{ o: 'custom', fn: 'j2.mode', v: { rival: [{ o: 'next', x: { k: 'rolloff', to: 'us' } }], solo: [{ o: 'next', x: { k: 'scenario' } }] } }],
  'jny.pale-city.6': [some, slowed],
  'jny.pale-city.7': [pick('Seal-Skin Cloak: who wears it?'), rule('jny.pale-city.7')],
  'jny.pale-city.8': [{ o: 'coins', n: -1 }],
  'jny.pale-city.9': [pick('Warm Refuge: who begins with 1 more Luck Point?'), { o: 'next', x: { k: 'luck', n: 1 } }],
  'jny.pale-city.10': [],
  'jny.pale-city.11': [{ o: 'next', x: { k: 'global', r: 'jny.pale-city.11' } }, pick('Bell Tower View: who listens at the stairs, and makes a SPI Check?'), { o: 'check', ab: 'SPI', fail: [{ o: 'custom', fn: 'j2.song' }] }],
  'jny.pale-city.12': [pick('Pilgrim Fire: who warms themselves?'), rule('jny.pale-city.12')],
  'jny.pale-city.13': [some, rule('jny.pale-city.13')],
  'jny.pale-city.14': [{ o: 'buy', what: 'potion', tiers: [1, 2], pct: 50, noSale: true }],
  'jny.pale-city.15': [{ o: 'next', x: { k: 'global', r: 'jny.pale-city.15' } }],
  'jny.pale-city.16': [{ o: 'item', e: 'gear.holy-water' }, { o: 'coins', n: 1 }],
  'jny.pale-city.17': [{ o: 'next', x: { k: 'global', r: 'jny.pale-city.17' } }],
  'jny.pale-city.18': [some, { o: 'check', ab: 'STR', fail: [{ o: 'wound' }, { o: 'town', m: { k: 'free', at: ['town.chirurgeons-care'], uses: 1, that: true } }] }],
  'jny.pale-city.19': [{ o: 'town', m: { k: 'free', at: ['the-guild-of-keys'], uses: 1 } }],
  'jny.pale-city.20': [{ o: 'coins', n: 4 }],
};

Object.assign(HOOKS, {
  /** One list for competitive play, and another for solo and cooperative play. */
  'j2.mode'(k, f) { if (!k.outs(f, 'do', (f.v.x.v as Record<string, Out[]>)[k.rival ? 'rival' : 'solo'], f.v.ent, f.v.from)) return WAIT; },
  /** "The next SPI Check they make" (15387) may come in any later adventure, so it stays until it has been used. */
  'j2.boon'(k, f) {
    const side = f.v.side as Side, ent = f.v.ent as string;
    for (const hero of (f.v.that ?? []) as string[]) { k.party(side).boons.push({ ent, name: k.name(ent), r: ent, hero }); k.log(side, { k: 'mark', hero, name: k.name(ent), why: 'Until it has been used', ent }); }
  },
  /** 15394. Only one copy, and nobody hears it with The Bell's Tongue in hand (5197). */
  'j2.song'(k, f) {
    const side = f.v.side as Side, ent = f.v.ent as string;
    for (const id of (f.v.that ?? []) as string[]) {
      const m = k.member(side, id);
      if (m.marks.some((x) => x.r === SONG) || m.hero.items.some((x) => x.slot && k.name(x.e) === "The Bell's Tongue")) continue;
      m.marks.push({ r: SONG, name: k.name(SONG) });
      k.log(side, { k: 'mark', hero: id, name: k.name(SONG), why: k.name(ent), ent });
    }
  },
  /** 15376. Rewards for an extracted objective are the lines that bear its name, and things of that name to sell. */
  'j2.bridge'(k, f) {
    const side = f.v.side as Side, ent = f.v.ent as string, why = k.name(ent), p = k.party(side), r = k.c.adv!.result!, end = r.sides[side]!, l = ((r.facts.carried ?? []) as unknown as CarriedOut[]).filter((x) => x.side === side);
    if (!l.length) { k.coins(side, -1, why, ent); return; }
    const a = k.one(f, 'which', { side, at: 'journey.objective', title: `${why}: which carried objective is at stake?`, ent, options: l.map((x, i) => ({ id: String(i), label: x.name, ...(x.n ? { note: `${x.n}c` } : {}) })) });
    if (!a) return WAIT;
    const x = l[Number(a)];
    if (p.coins >= 1) {
      const b = k.one(f, 'pay', { side, at: 'outcome.pay', title: `${why}: the ${x.name} would be lost, with every reward for it.`, ent, options: [{ id: 'pay', label: 'Pay 1c and keep it' }, { id: 'no', label: 'Let it go' }] });
      if (!b) return WAIT;
      if (b === 'pay') { k.pay(side, 1, why, ent); return; }
    }
    x.lost = 1;
    k.log(side, { k: 'mark', name: x.name, why: `${why}: lost on the way home`, ent });
    const line = end.lines.find((y) => y.kept && y.why === x.name && y.n === x.n && y.ent === x.ent);
    if (line) {
      // A costly victory has paid three quarters of the sum (14849), except what was banked at once (Q20), so the reward is worth what the sum is less without it.
      const paid = (l: typeof end.lines): number => { let n = 0, safe = 0; for (const y of l) if (y.kept) { if (y.safe) safe += y.n; else n += y.n; } return safe + (end.cut ? Math.floor((n * 3) / 4) : n); };
      k.coins(side, paid(end.lines.filter((y) => y !== line)) - paid(end.lines), `${why}: ${x.name}`, ent);
      for (const it of line.items ?? []) for (let q = it.q; q > 0; q--) {
        const i = p.storage.findIndex((y) => y.road && y.e === it.e && y.plus === it.plus && JSON.stringify(y.qual ?? []) === JSON.stringify(it.qual ?? []));
        if (i >= 0) k.gone(side, part(p.storage, i), why, ent);
      }
    }
    const last = p.goods.findLastIndex((y) => y.name === x.name && end.lasting.some((z) => z.goods && z.name === x.name && z.ent === y.ent));
    if (last >= 0) { p.goods.splice(last, 1); k.log(side, { k: 'item', n: -1, name: x.name, why, ent }); }
  },
} satisfies typeof HOOKS);

/* ---------------------------------------------------------- in the battle */

export const RULES_2: EffectFile = {
  batch: 'camp-journey-2', source: '15359 to 15403',
  rules: {
    'jny.undermarches.4': { name: 'Underground Spring', mods: [{ q: 'resist', v: 'poison', if: 'round <= 1' }] },
    'jny.undermarches.9': { name: 'Abandoned Tools', mods: [{ q: 'checkAdv', once: 'adventure', if: "kind == 'interact' && (ab == 'STR' || ab == 'INT') && e('okind') != ''" }] },
    'jny.undermarches.11': { name: 'Echoing Tunnel', mods: [{ q: 'custom', if: "e('k') == 'init' && round == 1", v: 1 }] },
    'jny.pale-city.4': { name: 'Chapel of Saint Cael', mods: [{ q: 'check', type: 'SPI', v: 1, once: 'adventure', if: "resists('frightened')" }] },
    'jny.pale-city.7': { name: 'Seal-Skin Cloak', mods: [{ q: 'resist', v: 'ice', if: 'round <= 1' }] },
    'jny.pale-city.11': { name: 'Bell Tower View', on: [{ at: 'battleStart', who: 'any', do: [{ op: 'custom', fn: 'j2.hazard' }] }] },
    'jny.pale-city.12': { name: 'Pilgrim Fire', on: [{ at: 'condGained', once: 'adventure', if: "cname == 'burning' || cname == 'poisoned' || cname == 'frightened'", do: [{ op: 'custom', fn: 'j2.ignore' }] }] },
    'jny.pale-city.13': { name: 'Frostbitten Fingers', mods: [{ q: 'dmg', v: -1, once: 'adventure', if: 'atk.attack' }] },
    'jny.pale-city.15': { name: 'Snowed-In Patrol', on: [{ at: 'woke', who: 'any', do: [{ op: 'custom', fn: 'j2.patrol', a: { woke: 1 } }] }, { at: 'actStart', who: 'any', do: [{ op: 'custom', fn: 'j2.patrol' }] }, { at: 'attackDeclared', who: 'any', do: [{ op: 'custom', fn: 'j2.patrol' }] }] },
    'fx.camp-journey-2.patrol': { name: 'Snowed-In Patrol', mods: [{ q: 'finalDmg', v: -1, once: 'adventure', if: 'atk.attack' }] },
    'jny.pale-city.17': { name: 'Glacial Shortcut', on: [{ at: 'battleStart', who: 'any', do: [{ op: 'custom', fn: 'j2.redeploy' }] }] },
  },
};
/** Parties that brought this rule, the winner of the Setup Roll-off first (15254). */
const brought = (s: State, r: string): Side[] => ([0, 1] as Side[]).filter((x) => s.parties[x]?.x[r]).sort((a, b) => Number(b === s.scen.winner) - Number(a === s.scen.winner));
const isHazard = (o: Obj): boolean => /hazard|trap|plate/.test(o.kind) || !!o.tags?.some((t) => t === 'hazard' || t === 'trap');
/** Where a Hero may redeploy to: up to 2" away. */
const near = (s: State, u: Unit): Sq[] => { const g = G2(s), o = occ(s), out: Sq[] = []; for (let q = 0; q < g.n; q++) if (q !== u.sq && distHalf(s.map.w, u.sq, 1, q, 1) <= 4 && canPlace(g, o, q, u.sz, u.id)) out.push(q); return out; };
export const OPS_2: Record<string, BattleStep> = {
  /** 15394: one hidden hazard, face up for everybody. Without one nothing happens (15299). */
  'x:j2.hazard'(g) {
    g.pop();
    for (const _ of brought(g.s, 'jny.pale-city.11')) {
      const l = g.s.objs.filter((o) => lies(o) && o.known && o.secret !== undefined && isHazard(o));
      if (l.length) reveal(g, l[g.rd(l.length, 'Bell Tower View', l.map((o) => o.name))]);
    }
  },
  /** 15395: as if it had never come, so it leaves no immunity behind (`endCond` would). */
  'x:j2.ignore'(g, f) {
    const c = f.v.c as { it: Uid; e?: { c?: string } }, u = g.s.units[c.it], i = u.cond.findIndex((x) => x.c === c.e?.c), why = 'Pilgrim Fire';
    g.pop();
    if (i < 0) return;
    const [x] = u.cond.splice(i, 1);
    touch(g.s);
    g.emit('cond.end', { u: u.id, c: x.c, why });
    g.emit('note', { u: u.id, c: x.c, why, k: 'immune' });
  },
  /** 15398: the first Group that wakes, and of that Group the Monster who first acts. */
  'x:j2.patrol'(g, f) {
    const s = g.s, u = s.units[(f.v.c as { it: Uid }).it], KEY = 'jny.pale-city.15', woke = !!f.v.a.woke;
    g.pop();
    if (!u || u.kind !== 'monster' || s.scen[`${KEY}:done`]) return;
    const group = s.groups.find((x) => x.units.includes(u.id));
    if (!group?.awake) return;
    if (s.scen[KEY] === undefined) { if (woke) s.scen[KEY] = group.n; return; }
    if (s.scen[KEY] !== group.n || woke) return;
    s.scen[`${KEY}:done`] = 1;
    u.rules.push({ r: 'fx.camp-journey-2.patrol', id: g.id(), own: -1 });
    touch(s);
  },
  /** 15400: up to 2 Heroes, each up to 2" from where they were placed. */
  'x:j2.redeploy'(g, f) {
    const s = g.s, v = f.v as { q?: { side: Side; done: Uid[] }[]; u: Uid }, ent = 'jny.pale-city.17', q = (v.q ??= brought(s, ent).map((side) => ({ side, done: [] })));
    for (;;) {
      const x = q[0];
      if (!x) return g.pop();
      if (f.step === 0) {
        const l = s.units.filter((u) => u.kind === 'hero' && u.side === x.side && u.at === 'in' && !x.done.includes(u.id) && near(s, u).length);
        if (x.done.length >= 2 || !l.length) { q.shift(); continue; }
        f.step = 1;
        return g.ask(x.side, 'pick', -1, 'Glacial Shortcut: who redeploys up to 2"?', [...l.map((u) => ({ id: `u:${u.id}`, label: u.name, u: u.id })), { id: 'none', label: x.done.length ? 'Nobody else' : 'Nobody' }], { ent });
      }
      const a = (take(f) as string[])[0];
      if (f.step === 1) {
        if (a === 'none') { q.shift(); f.step = 0; continue; }
        v.u = Number(a.slice(2)); f.step = 2;
        return g.ask(x.side, 'pick', v.u, `Glacial Shortcut: where does ${s.units[v.u].name} go?`, near(s, s.units[v.u]).map((y) => ({ id: `sq:${y}`, label: squareName(s.map.w, y), sq: y })), { ent });
      }
      const u = stand(s, s.units[v.u], Number(a.slice(3)));
      x.done.push(u.id); f.step = 0;
      g.emit('place', { u: u.id, sq: u.sq, z: u.z, how: 'deploy' });
    }
  },
};

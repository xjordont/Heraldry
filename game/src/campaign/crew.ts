// Hirelings and Animal Companions between battles (11.2.5, 11.2.6): recruiting, gifts, and who commands whom. Deployment is in expedition.ts, dismissal in orders.ts, and what they do in battle in data/effects/camp-crew.ts.
import type { Json, Side } from '../engine/types.ts';
import { HIRELINGS_MAX, hireList, type Hired } from '../setup/advance.ts';
import { sheet } from '../setup/create.ts';
import { DB, defOps, Illegal, K, WAIT } from './core.ts';
import { HOOKS } from './outcomes.ts';
import { cannot, toll } from './town.ts';
import type { Option, Party } from './types.ts';

/** The battle rule that reads `crewFacts`. */
export const COMMAND = 'rule.11-2-5.active-hirelings-and-summon-limits';
const RULE = 'rule.11-2-5';
const find = (id: string): Hired => { const x = hireList(DB).find((y) => y.id === id); if (!x) throw new Error(`No Hireling "${id}"`); return x; };
/** Why nobody else fits on the roster, or null (15539). */
export const rosterNo = (p: Party): string | null => (p.hirelings.length >= HIRELINGS_MAX ? `The Stronghold roster holds ${HIRELINGS_MAX} Hirelings, Animal Companions included, and it is full.` : null);
/** Adds one to the Stronghold roster, bought or given. Whoever sells them takes the Coins first. Their id. */
export function enrol(k: K, side: Side, entry: string, why: string, ent: string): string {
  const p = k.party(side), no = rosterNo(p), x = find(entry), id = `x${k.c.next++}`;
  if (no) throw new Illegal(no);
  // Two of a kind are told apart by a number. It is never given twice while the other one is there.
  let name = x.name;
  for (let n = 2; p.hirelings.some((y) => y.name === name); n++) name = `${x.name} ${n}`;
  p.hirelings.push({ id, entry, name });
  k.log(side, { k: 'hire', n: 1, name, e: entry, why, ent });
  return id;
}
/** The line in the list of the Town Phase. */
export function hireOption(k: K, side: Side): Option {
  const no = rosterNo(k.party(side)) ?? cannot(k, side, 'hire.porter', Math.min(...hireList(DB).map((x) => x.cost)));
  return { id: 'hire', label: 'Recruit a Hireling', ent: RULE, note: '1 TAP', ...(no ? { no } : {}) };
}
/** For the battle: each Hero of the Active Party, the SPI on their sheet, and whom they command. Nothing without Hirelings. */
export function crewFacts(k: K): Json[] {
  return k.c.parties.flatMap((p) => (Object.keys(p.command).length ? k.crew(p.side).map((m) => ({ side: p.side, ent: RULE, hero: m.hero.id, n: sheet(DB, m.hero).ab[3], v: p.hirelings.filter((x) => p.command[x.id] === m.hero.id).map((x) => x.id) })) : []));
}

defOps({
  /** 15537: 1 TAP and the listed price. */
  'town.hire'(k, f) {
    const side = f.v.side as Side, p = k.party(side), top = Math.max(...p.heroes.map((m) => sheet(DB, m.hero).ab[3]));
    const id = k.one(f, 'who', { side, at: 'town.hire', title: 'Whom do you recruit?', ent: RULE, back: 1, options: hireList(DB).map((x) => { const no = cannot(k, side, x.id, x.cost); return { id: x.id, label: x.name, ent: x.id, note: `${x.cost}c, Min SPI ${x.minSpi}${x.minSpi > top ? ', and nobody on the Roster can command them now' : ''}`, ...(no && !f.v.did?.toll ? { no } : {}) }; }) });
    if (!id || !toll(k, f, id, find(id).cost)) return WAIT;
    enrol(k, side, id, 'Recruited', RULE);
  },
});
/** 15615: a class feature, an item, or a reward gives one. { o: 'custom', fn: 'crew.gift', v: 'pet.x' }. With a full roster somebody has to leave for them, or they do not come. */
HOOKS['crew.gift'] = (k, f) => {
  const side = f.v.side as Side, p = k.party(side), x = find(String(f.v.x.v));
  if (rosterNo(p) || f.v.a?.room) {
    const a = k.one(f, 'room', { side, at: 'crew.room', title: `The roster is full. Who makes room for the ${x.name}?`, ent: RULE, options: [...p.hirelings.map((y) => ({ id: y.id, label: `Dismiss ${y.name}`, ent: y.entry })), { id: 'none', label: `Do without the ${x.name}` }] });
    if (!a) return WAIT;
    if (a === 'none') return;
    const y = p.hirelings.find((z) => z.id === a)!;
    p.hirelings = p.hirelings.filter((z) => z !== y);
    k.log(side, { k: 'hire', n: -1, name: y.name, e: y.entry, why: 'Dismissed', ent: RULE });
  }
  enrol(k, side, x.id, `Given: ${k.name(f.v.ent)}`, 'rule.11-2-6');
};

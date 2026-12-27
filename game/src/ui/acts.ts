// What an action that is neither an attack nor a Power does, said before it is done.
import type { ActionButton, Preview } from '../engine/api.ts';
import type { Obj, State, Uid, Unit } from '../engine/types.ts';
import { brings } from '../game/tasks.ts';
import { C } from '../engine/content.ts';
import { isGoal } from '../engine/object.ts';
import { speedOf } from '../engine/move.ts';
import { hideDistance } from '../engine/unit.ts';
import { nameOf } from './book.ts';
import { crowd, list, squareName } from './log.ts';
import { castCtx } from '../engine/cast.ts';
import { bloodPrice } from '../engine/preview.ts';
import { pct } from './reckon.ts';

/** 'lies', or 'lie' for Throwing Knives. */
const lies = (name: string): string => (/[^s']s$/.test(name) ? 'lie' : 'lies');
/** What a plain action is for, in the list of actions: Move, Shift, and their like have no words of their own on a button. */
export function gist(s: State, u: Unit, b: Pick<ActionButton, 'id' | 'ent'>): string | null {
  const [k, mode] = b.id.split(':'), far = (m: 'walk' | 'fly' | 'swim' | 'shift'): string => `${speedOf(s, u, m) / 2}"`;
  switch (k) {
    case 'move': return `Up to ${far(mode === 'fly' || mode === 'swim' ? mode : 'walk')}. An enemy whose melee distance ${u.name} leaves may answer with a Reflex Attack.`;
    case 'cling': return `Up the wall beside ${u.name}, to hang there. ${u.name} falls when the effect that lets them cling ends.`;
    case 'shift': return `Only ${far('shift')}, but no enemy can answer it with a Reflex Attack. The safe way out of a melee.`;
    case 'wait': return `Do nothing for 1 AP. That is the least a Hero has to spend, and the AP that are left stay ready for Reactions.`;
    case 'gear': return 'Take other weapons, a shield, or a Torch in hand, or put them away.';
    case 'push': return 'STR Check with Disadvantage: on a success, somebody adjacent is Pushed up to 2" away.';
    case 'trip': return 'Check with Disadvantage: on a success, the target becomes Prone.';
    case 'hide': return 'Nobody who needs Line of Sight can target a Hidden Hero, and their first attack has Advantage.';
    default: return b.ent === 'gear.lantern' && k === 'item' ? `Sets it on the ground, where ${u.name} stands. There it keeps giving Light 4".` : null;
  }
}
/** Where something comes to lie that a Hero puts down: in their own square, unless something lies there already. */
const spot = (s: State, u: Unit): string => { const q = `${squareName(s.map.w, u.sq)}, where ${u.name} stands`; return s.objs.some((o) => !o.gone && o.held < 0 && o.sq === u.sq) ? `the nearest free square to ${q}` : q; };
/** What the Check of a Sorcery decides: not whether it works, but its Blood Price, a Critical Cast, and Sorcerous Backlash (5309, D-1133). */
export function bloodSays(u: Unit, x: NonNullable<Preview['blood']>): string {
  const price = x.n > 0 ? `${x.p >= 1 ? 'Its' : `**${pct(x.p)}** that ${u.name} pays the`} **Blood Price**${x.p >= 1 ? ` costs ${u.name} ${x.n} HP` : `, and loses ${x.n} HP`}${x.n >= u.hp + u.thp ? ', which would Knock them Out' : u.thp > 0 ? ', which comes off Temporary HP first' : ''}.` : '';
  return `${price} **${pct(x.back)}** that a natural 1 brings **Sorcerous Backlash**${price ? ' too' : ''}, and **${pct(x.crit)}** for a **Critical Cast**.`.trim();
}
/** The same in the list of Powers, before anything is chosen. */
export function bloodNote(s: State, u: Unit, id: string | undefined): string | null {
  const P = id ? C.powers.get(id) : undefined;
  if (!P) return null;
  const n = bloodPrice(s, u, P.id, castCtx(P.id, u, -1));
  return n > 0 ? `Always takes effect. ${P.spec.blood?.always ? 'Costs' : 'A failed Casting Check costs'} ${n} HP.` : null;
}
/** Whom the effect takes hold of: a chance for each Hero, and one sentence for the Monsters, who make no such Check (5277). */
export function testsSay(s: State, l: NonNullable<Preview['tests']>, cast: boolean): string[] {
  const out: string[] = [], open = l.filter((x) => !x.immune), mon = open.filter((x) => s.units[x.u].kind === 'monster'), ab = (x: { ab: string }): string => (x.ab ? `**${x.ab} Check**` : 'Check'), who = (x: typeof l): string => (x.length === 1 ? s.units[x[0].u].name : crowd(x.map((y) => s.units[y.u].name)));
  if (mon.length) out.push(`${who(mon)} ${mon.length > 1 ? 'fail' : 'fails'} the ${ab(mon[0])} without a roll, as every Monster does.`);
  for (const x of open.filter((y) => !mon.includes(y))) out.push(`**${pct(x.fail)}** that ${s.units[x.u].name} fails the ${ab(x)}.`);
  const safe = l.filter((x) => x.immune);
  if (safe.length) out.push(`${who(safe)} ${safe.length > 1 ? 'are' : 'is'} Immune to it.`);
  return cast && out.length ? [`Once it is cast: ${out[0]}`, ...out.slice(1)] : out;
}
/** What the face-down token under a treasure may do (17667 to 17671). `known`: what this party has seen of it. */
function token(o: Obj, u: Unit, then: string): string {
  const seen = (o.secret as { trap?: number } | null | undefined)?.trap;
  return seen === 0 ? 'Your party knows that the token under it is blank.' : `${seen ? 'Your party knows that the token under it is a **Trap**:' : 'A face-down token lies under it. If that is a **Trap**,'} ${u.name} becomes **Prone** and **Poisoned** (d8)${then}.`;
}
/** The effect of a button in a sentence or two, for `u`, with `who` chosen. Null when the button says it all, or the book has to. */
export function purpose(s: State, u: Unit, b: Pick<ActionButton, 'id'> & { ent?: string }, who?: Uid, thing?: string): string | null {
  const id = b.id, t = who === undefined ? undefined : s.units[who], T = t?.name ?? 'the target';
  if (id === 'push') return `On a success, ${T} is Pushed up to 2" directly away from ${u.name}. On a failure, nothing happens.`;
  if (/^trip\b/.test(id)) return `On a success, ${T} becomes Prone: melee attacks against them have Advantage${t?.kind === 'hero' ? ', they can neither Block nor Parry, and to Stand costs 1 AP' : ''}. On a failure, nothing happens.`;
  if (id === 'hide') { // The distance may depend on who looks, so each enemy is asked about, and the farthest counts.
    const n = Math.max(0, ...s.units.filter((x) => x.at === 'in' && x.sq >= 0 && x.hp > 0 && x.side !== u.side).map((x) => hideDistance(s, u, x))); return `${u.name} becomes Hidden: nobody who needs Line of Sight can target them, and their first attack or harmful Power has Advantage. That ends it, and so do damage, the loss of their Cover, ${n > 0 ? `an enemy who comes within ${n}", ` : ''}and being Engaged.`; }
  if (id === 'wait') return `${u.name} does nothing, for 1 AP. That is the least that has to be spent in an activation. ${u.ap > 1 ? `The ${u.ap - 1} AP that ${u.ap === 2 ? 'is' : 'are'} left can pay for Reactions` : 'No AP would be left for Reactions'} until the end of the round.`;
  if (/^item:/.test(id) && b.ent === 'gear.lantern') return `The Lantern is placed at ${squareName(s.map.w, u.sq)}, where ${u.name} stands, and is no longer carried. Its Light reaches 4" from there.`;
  if (id === 'drop') { const it = thing === undefined ? undefined : u.items[Number(thing)], name = it ? it.name ?? nameOf(it.e) : ''; return `${it ? `The ${name}` : 'It'} then ${lies(name)} at ${squareName(s.map.w, u.sq)}, where ${u.name} stands. This costs nothing. To pick ${lies(name) === 'lie' ? 'them' : 'it'} up again is an Interact [1 AP] for anyone beside it.`; }
  if (/core\.bearer.*place/.test(id)) { const l = held(s, u); return `${l.length > 1 ? `One of these, ${list(l, 'or')},` : `The ${l[0] ?? 'load'}`} then ${l.length > 1 ? 'lies' : lies(l[0] ?? '')} at ${spot(s, u)}. Anyone beside it who is not Engaged can pick it up.`; }
  if (/core\.bearer.*give/.test(id)) { const l = held(s, u); return `${T === 'the target' ? 'The ally' : T} then carries ${l.length > 1 ? `one of these, whichever you choose next: ${list(l, 'or')}` : `the ${l[0] ?? 'load'}`}. Nothing is rolled.${l.length < 2 && s.objs.some((o) => u.carry.includes(o.id) && o.x?.strongbox) ? ' Whoever carries it has -2" Speed, to a minimum of 1".' : ''}`; }
  if (/core\.take-item/.test(id)) { const it = s.objs[Number(id.split(':')[1])]; return it ? `${u.name} has the ${it.name} again, as part of what they carry.` : null; }
  const trap = /^interact:(\d+):variant\.traps#act\.(look|remove)$/.exec(id), under = trap ? s.objs[Number(trap[1])] : undefined;
  if (trap && under) return trap[2] === 'look' ? `On a success, only your party learns whether the token under the ${under.name} is a **Trap**, and the token stays there. On a failure, nothing is revealed, and nothing else happens.` : `On a success, the token under the ${under.name} is gone, and nobody sees what it was. On a failure, it is turned over. ${token(under, u, '').replace(/^A face-down token lies under it\. /, '')}`;
  if (/^interact:\d+:scn\.learn-1\..*treasure-chest#act\.open$/.test(id)) return 'Your party has 1c at once, and the Chest is gone. Nothing is rolled, and it holds no Trap.';
  const deed = brings(s, u, id);
  if (deed) return deed;
  const take = /^interact:(\d+):.*#act\.take$/.exec(id), o = take ? s.objs[Number(take[1])] : undefined;
  if (!o) return null;
  const box = !!o.x?.strongbox, worth = o.cv ? `The ${o.name} is worth ${o.cv}c to the party that carries it off the battlefield.` : '';
  return [o.x?.token ? token(o, u, `, and does not get the ${o.name}`) : '', worth, box ? `Whoever carries it has -2" Speed, to a minimum of 1", and can carry only one.` : ''].filter(Boolean).join(' ') || null;
}
/** What Mage Hand would do to the thing that is chosen, or null for another Power. A Hero stands too far off to see it on a button. */
export function handled(s: State, ent: string | undefined, thing: number | undefined): string | null {
  const o = thing === undefined || !/mage-hand$/.test(ent ?? '') ? undefined : s.objs.find((x) => x.id === thing);
  if (!o) return null;
  if (isGoal(o) && !o.x?.hand) return `Nothing would happen: the ${o.name} is an objective, and Mage Hand cannot complete one.`;
  if (o.x?.carry && !isGoal(o)) return `Interact lifts the ${o.name}, and sets it down on the square that you choose next.`;
  const l = (o.acts ?? []).map((x) => C.acts.get(x)?.name).filter((x): x is string => !!x);
  return l.length ? `Interact with the ${o.name} from afar: ${list(l, 'or')}.` : null;
}
const held = (s: State, u: Unit): string[] => u.carry.map((i) => s.objs[i]).filter((o) => o && !o.x?.stuck).map((o) => o.name);

const VERBS = 'gain|deal|take|move|regain|lose|choose|roll|heal|spend|make|suffer|cast|attack|hit|use';
/** The words of a card, which speak to whoever plays it, for somebody whom it is played against: 'any ally other than Hearthbell'. */
export function thirdPerson(text: string, name: string): string {
  const own = /s$/.test(name) ? `${name}'` : `${name}'s`;
  return text.replace(/\b(other than|except|besides) you\b/gi, `$1 ${name}`).replace(/\byourself\b/gi, 'themselves').replace(/\byou are\b/gi, `${name} is`).replace(/\byou have\b/gi, `${name} has`).replace(new RegExp(`\\byou (${VERBS})\\b`, 'gi'), (_, v: string) => `${name} ${v}s`).replace(/\byour\b/gi, own).replace(/\byou\b/gi, name);
}

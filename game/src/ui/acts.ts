// What an action that is neither an attack nor a Power does, said before it is done.
import type { ActionButton } from '../engine/api.ts';
import type { State, Uid, Unit } from '../engine/types.ts';
import { brings } from '../game/tasks.ts';
import { C } from '../engine/content.ts';
import { isGoal } from '../engine/object.ts';
import { hideDistance } from '../engine/unit.ts';
import { nameOf } from './book.ts';
import { list, squareName } from './log.ts';

/** Where something comes to lie that a Hero puts down: in their own square, unless something lies there already. */
const spot = (s: State, u: Unit): string => { const q = `${squareName(s.map.w, u.sq)}, where ${u.name} stands`; return s.objs.some((o) => !o.gone && o.held < 0 && o.sq === u.sq) ? `the nearest free square to ${q}` : q; };
/** The effect of a button in a sentence or two, for `u`, with `who` chosen. Null when the button says it all, or the book has to. */
export function purpose(s: State, u: Unit, b: Pick<ActionButton, 'id'>, who?: Uid, thing?: string): string | null {
  const id = b.id, t = who === undefined ? undefined : s.units[who], T = t?.name ?? 'the target';
  if (id === 'push') return `On a success, ${T} is Pushed 2" directly away from ${u.name}. On a failure, nothing happens.`;
  if (/^trip\b/.test(id)) return `On a success, ${T} becomes Prone: melee attacks against them have Advantage${t?.kind === 'hero' ? ', they can neither Block nor Parry, and to Stand costs 1 AP' : ''}. On a failure, nothing happens.`;
  if (id === 'hide') { // The distance may depend on who looks, so each enemy is asked about, and the farthest counts.
    const n = Math.max(0, ...s.units.filter((x) => x.at === 'in' && x.sq >= 0 && x.hp > 0 && x.side !== u.side).map((x) => hideDistance(s, u, x))); return `${u.name} becomes Hidden: nobody who needs Line of Sight can target them, and their first attack or harmful Power has Advantage. That ends it, and so do damage, the loss of their Cover, ${n > 0 ? `an enemy who comes within ${n}", ` : ''}and being Engaged.`; }
  if (id === 'drop') { const it = thing === undefined ? undefined : u.items[Number(thing)]; return `${it ? `The ${it.name ?? nameOf(it.e)}` : 'It'} then lies at ${squareName(s.map.w, u.sq)}, where ${u.name} stands. This costs nothing. To pick it up again is an Interact [1 AP] for anyone beside it.`; }
  if (/core\.bearer.*place/.test(id)) { const l = held(s, u); return `${l.length > 1 ? `One of these, ${list(l, 'or')},` : `The ${l[0] ?? 'load'}`} then lies at ${spot(s, u)}. Anyone beside it who is not Engaged can pick it up.`; }
  if (/core\.bearer.*give/.test(id)) { const l = held(s, u); return `${T === 'the target' ? 'The ally' : T} then carries ${l.length > 1 ? `one of these, whichever you choose next: ${list(l, 'or')}` : `the ${l[0] ?? 'load'}`}. Nothing is rolled.${l.length < 2 && s.objs.some((o) => u.carry.includes(o.id) && o.x?.strongbox) ? ' Whoever carries it has -2" Speed, to a minimum of 1".' : ''}`; }
  if (/core\.take-item/.test(id)) { const it = s.objs[Number(id.split(':')[1])]; return it ? `${u.name} has the ${it.name} again, as part of what they carry.` : null; }
  const deed = brings(s, u, id);
  if (deed) return deed;
  const take = /^interact:(\d+):.*#act\.take$/.exec(id), o = take ? s.objs[Number(take[1])] : undefined;
  if (!o) return null;
  const box = !!o.x?.strongbox, worth = o.cv ? `The ${o.name} is worth ${o.cv}c to the party that carries it off the battlefield.` : '';
  return [worth, box ? `Whoever carries it has -2" Speed, to a minimum of 1", and can carry only one.` : ''].filter(Boolean).join(' ') || null;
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

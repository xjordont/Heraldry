// Learn to Play: what the book says about each thing, one idea at a time, in the order in which a round brings them up. Every word that is
// quoted stands in Appendix A, sentence by sentence. The `tap` line is ours: it says what to press.
import type { Db } from '../data/load.ts';
import type { ActionButton } from '../engine/api.ts';
import type { Ask, Ev, State } from '../engine/types.ts';
import { maxHp } from '../engine/query.ts';
import { printedOf } from './brief.ts';

export interface Moment { ask: Ask | null; s: State; /** What the one who acts may do. */ buttons: readonly ActionButton[] }
export interface Lesson {
  id: string;
  title: string;
  /** A rule entry, or a labelled part of the scenario, and how each sentence that is quoted begins. */
  from: [source: string, ...starts: string[]][];
  tap?: string;
  /** It speaks of the portraits, or of what stands under them: on a phone it leaves them in sight. */
  party?: true;
  /** It explains the very question that waits, so it comes even when another lesson has just spoken there. */
  also?: true;
  /** Shown before the player answers. */
  when?: (m: Moment) => boolean;
  /** One of these events is what it speaks of: it is shown as soon as that event has been, and before all that follow. */
  before?: (evs: readonly Ev[]) => boolean;
  /** The player has just done it, so that nobody needs to explain it any more. */
  past?: (evs: readonly Ev[], s: State) => boolean;
}
const act = (m: Moment): boolean => m.ask?.point === 'act', can = (m: Moment, id: RegExp): boolean => m.buttons.some((b) => id.test(b.id) && !b.no);
const ours = (m: Moment): State['units'] => m.s.units.filter((u) => u.side === 0 && u.kind === 'hero');
const reacts = (m: Moment, id: string): boolean => m.ask?.point === 'react' && m.ask.options.some((o) => !o.no && (o.id === id || o.id.startsWith(`${id}:`) || o.id.startsWith(`${id}.`)));
const near = (m: Moment): boolean => { const u = m.ask && m.ask.u >= 0 ? m.s.units[m.ask.u] : undefined, w = m.s.map.w; return !!u && m.s.units.some((x) => x.at === 'in' && x.hp > 0 && x.side !== u.side && Math.max(Math.abs((x.sq % w) - (u.sq % w)), Math.abs(Math.floor(x.sq / w) - Math.floor(u.sq / w))) === 1); };
/** The one who acts has the prize, and stands on a square at the edge of the map. */
const atEdge = (m: Moment): boolean => { const u = m.s.units[m.ask!.u], { w, h } = m.s.map, x = u.sq % w, y = Math.floor(u.sq / w); return u.carry.some((i) => m.s.objs[i]?.x?.primary) && (x === 0 || y === 0 || x === w - 1 || y === h - 1); };
export const LESSONS: readonly Lesson[] = [
  { id: 'goal', title: 'What you fight for', from: [['#Primary Objective', ''], ['rule.a-5', 'The **Dispatch Satchel** usually', 'The **Treasure Chest** is a useful']], tap: 'You can stop the lessons whenever you like. The Menu turns them on again.', when: (m) => !!m.ask },
  { id: 'edge', title: 'Your edge', from: [['#Deployment', 'The winning party chooses', 'The other party deploys']], tap: 'This map is square, so its edges are alike. Your Heroes start at the edge you choose, and the rivals at the opposite one.', also: true, when: (m) => m.ask?.point === 'setup' && Array.isArray(m.ask.ctx.zones) },
  { id: 'deploy', title: 'Your Heroes take the field', from: [['#Extraction', 'A Hero carrying'], ['rule.a-10', 'Positioning and objective']], tap: 'Your start is the grey area with the thick border. Tap a square in it, and tap it again to place the Hero. When the squares are small, the first tap brings the map closer.', when: (m) => m.ask?.point === 'deploy' },
  { id: 'hands', title: 'What they hold', from: [['rule.a-3', 'Choose active Hands']], tap: 'That means the weapons, or the weapon and the shield, that the Hero has in hand when the battle starts. The first choice is a good one, and you can change it later.', also: true, when: (m) => m.ask?.ctx.k === 'hands' },
  { id: 'first', title: 'Who acts first', from: [['rule.a-6', 'The higher total wins', 'The winning side chooses', 'Acting first helps', 'Acting second can']], when: (m) => m.ask?.point === 'initiative.order' },
  { id: 'party', title: 'The Party Phase', from: [['rule.a-6.the-party-phase', 'During the **Party Phase**', 'Players alternate']], tap: 'Tap one of your Heroes on the map, or a portrait, and press Activate.', party: true, when: (m) => m.ask?.point === 'activate' },
  { id: 'ap', title: 'Three Action Points', from: [['rule.a-6', 'During the **Initiative Phase**'], ['rule.a-6.the-party-phase', 'When you activate'], ['rule.a-7.move', '**Move']], tap: 'AP are Action Points. Each filled diamond by a portrait is 1 AP that the Hero has left. Tap a marked square to see the way, and tap it again to go there.', party: true, when: act },
  { id: 'react', title: 'An attack is coming', from: [['rule.a-8', 'Armour applies on its own'], ['rule.a-8', 'Each combatant may declare only one']], tap: 'Each button says what it costs, and how likely it is to help. This battle asks about every Reaction. Later battles ask only when much is at stake, and Standing orders in Settings say when.', when: (m) => m.ask?.point === 'react' },
  { id: 'dodge', title: 'Dodge', from: [['rule.a-8.dodge', '**Dodge', 'On success, the source']], when: (m) => reacts(m, 'dodge') },
  { id: 'block', title: 'Block', from: [['rule.a-8.block', '**Block']], when: (m) => reacts(m, 'block') },
  { id: 'parry', title: 'Parry', from: [['rule.a-8.parry', 'If the parry total is lower', 'If it equals or exceeds']], when: (m) => reacts(m, 'parry') },
  { id: 'reflex', title: 'Reflex Attack', from: [['rule.a-8.reflex-attack', '**Reflex Attack']], when: (m) => reacts(m, 'reflex') },
  { id: 'interact', title: 'Interact', from: [['rule.a-7.interact', '**Interact'], ['#Dispatch Satchel', 'A Hero adjacent']], tap: 'It stands under Other. An enemy beside the Hero prevents it.', when: (m) => act(m) && m.buttons.some((b) => /^interact/.test(b.id)) },
  { id: 'attack', title: 'Attack', from: [['rule.a-7.attack', '**Attack', 'Weapon attacks roll']], tap: 'Tap an enemy to see the odds, and tap it again to attack.', when: (m) => act(m) && can(m, /^(attack|nat)/) && !m.s.units[m.ask!.u].chain, past: (evs, s) => evs.some((e) => e.t === 'attack' && !e.reflex && s.units[e.u as number]?.side === 0) },
  { id: 'shift', title: 'Leaving a melee', from: [['rule.a-7.shift', '**Shift', '**Shift** does not trigger']], tap: 'It stands under Move.', when: (m) => act(m) && near(m) && can(m, /^shift$/) },
  { id: 'keep', title: 'Keep something back', from: [['rule.a-7', 'A Hero may also save'], ['rule.a-8', 'A Hero that spends all']], tap: 'End keeps the AP that is left.', also: true, when: (m) => act(m) && m.s.units[m.ask!.u].ap === 1 },
  { id: 'wolves', title: 'The Monster Phase', from: [['rule.a-9', 'Monsters do not choose', 'They follow AI', 'In practice, this means']], tap: 'Watch them, or press Skip.', before: (evs) => evs.some((e) => e.t === 'phase' && e.k === 'monster') },
  { id: 'armour', title: 'Armour', from: [['rule.a-8.armour', '**Armour', 'The total is your AV', 'This is automatic']], when: (m) => !!m.ask && ours(m).some((u) => u.hp < maxHp(m.s, u)) },
  { id: 'prone', title: 'Prone', from: [['rule.a-8.prone-reminder', '**Prone', 'A **Prone** combatant cannot', 'A combatant may spend']], when: (m) => act(m) && ours(m).some((u) => u.cond.some((c) => c.c === 'prone')) },
  { id: 'again', title: 'A second attack', from: [['rule.a-8', 'A Hero may make more than one', 'The second and each later']], when: (m) => act(m) && m.s.units[m.ask!.u].chain === 1 && can(m, /^(attack|nat)/) },
  { id: 'swap', title: 'Change what they hold', from: [['rule.a-3', 'For this appendix only']], tap: 'It stands under Items.', when: (m) => act(m) && m.s.round >= 2 && can(m, /^gear$/) },
  { id: 'end', title: 'The end of a round', from: [['rule.a-6.end-of-round', 'Resolve end-of-round', 'Begin the next round']], tap: 'The game does all of this for you. The Reactions of this round are over, and a new round brings every Hero 3 AP again.', before: (evs) => evs.some((e) => e.t === 'phase' && e.k === 'end') },
  { id: 'carry', title: 'The one who carries it', from: [['rule.a-10', 'The **Dispatch Satchel** must', 'If your satchel carrier']], when: (m) => !!m.ask && m.s.objs.some((o) => o.x?.primary && o.held >= 0 && m.s.units[o.held].side === 0) },
  { id: 'leave', title: 'Leave with it', from: [['#Extraction', 'A Hero carrying'], ['#Victory Conditions', 'If one side extracts']], tap: 'This Hero stands at the edge. Tap them on the map, or press Move and then Leave the battlefield.', also: true, when: (m) => act(m) && can(m, /^leave\b/) && atEdge(m) },
  { id: 'habits', title: 'Good habits', from: [['rule.a-12', 'Keep **1 AP** available']], when: (m) => !!m.ask && m.s.round >= 3 },
];
/** The place of the event that a lesson speaks of. */
export const placeOf = (evs: readonly Ev[], l: Lesson): number => evs.findIndex((e) => l.before!([e]));
/** The lesson that waits among these events. None does once the battle is over: the report stands where it would, and nobody could go on. */
export const lessonBefore = (evs: readonly Ev[], done: readonly string[], over: boolean): Lesson | undefined => (over ? undefined : LESSONS.find((l) => !done.includes(l.id) && l.before?.(evs)));
/** What this first game leaves out (16132) and the next one asks for, in the words of the glossary: each entry, and how many of its sentences. */
const NEW: readonly [term: string, sentences: number][] = [['NRG', 1], ['Casting Check', 1], ['Luck (Luck Points)', 2]];
export const LATER = 'This battle left out **Powers** and **Luck**. The other battles have both. Some Heroes cast Powers, which stand under Powers in the action bar, and each Hero may have Luck Points. Beside the portraits stand the NRG and the Luck that they have left.';
export function later(db: Db): { name: string; text: string }[] {
  return NEW.map(([name, n]) => { const def = db.raw.glossary.terms.find((x) => x.term === name)?.def; if (!def) throw new Error(`The glossary has no ${name}.`); return { name, text: (def.match(/.+?[.!?](?=\s|$)/g) ?? []).slice(0, n).join('').trim() }; });
}
/** The sentences of a lesson, exactly as they are printed, in Markdown. Throws when the book has no such sentence. */
export function quote(db: Db, l: Lesson): string {
  return l.from.map(([src, ...starts]) => {
    const e = src.startsWith('#') ? null : (db.raw as unknown as { rules: { id: string }[] }).rules.find((x) => x.id === src), t = src.startsWith('#') ? printedOf(db, 'scn.learn-1')?.blocks.find((b) => b.label === src.slice(1))?.text : e ? db.textOf(e as never) : undefined;
    if (!t) throw new Error(`Appendix A has no ${src}.`);
    return starts.map((s) => { const at = t.indexOf(s); if (at < 0) throw new Error(`${src} does not say: ${s}`); const end = /[.!?](?=\s|$)/g; end.lastIndex = at; const m = end.exec(t); return t.slice(at, m ? m.index + 1 : undefined).replace(/^- /, ''); }).join(' ');
  }).join(' ');
}

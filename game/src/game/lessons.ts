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
  /** It explains the very question that waits, so it comes even when another lesson has just spoken there. */
  also?: true;
  /** Shown before the player answers. */
  when?: (m: Moment) => boolean;
  /** Shown before these events are played. */
  before?: (evs: readonly Ev[]) => boolean;
  /** The player has just done it, so that nobody needs to explain it any more. */
  past?: (evs: readonly Ev[], s: State) => boolean;
}
const act = (m: Moment): boolean => m.ask?.point === 'act', can = (m: Moment, id: RegExp): boolean => m.buttons.some((b) => id.test(b.id) && !b.no);
const ours = (m: Moment): State['units'] => m.s.units.filter((u) => u.side === 0 && u.kind === 'hero');
const reacts = (m: Moment, id: string): boolean => m.ask?.point === 'react' && m.ask.options.some((o) => !o.no && (o.id === id || o.id.startsWith(`${id}:`) || o.id.startsWith(`${id}.`)));
const near = (m: Moment): boolean => { const u = m.ask && m.ask.u >= 0 ? m.s.units[m.ask.u] : undefined, w = m.s.map.w; return !!u && m.s.units.some((x) => x.at === 'in' && x.hp > 0 && x.side !== u.side && Math.max(Math.abs((x.sq % w) - (u.sq % w)), Math.abs(Math.floor(x.sq / w) - Math.floor(u.sq / w))) === 1); };
export const LESSONS: readonly Lesson[] = [
  { id: 'goal', title: 'What you fight for', from: [['#Primary Objective', ''], ['rule.a-5', 'The **Dispatch Satchel** usually', 'The **Treasure Chest** is a useful']], when: (m) => !!m.ask },
  { id: 'edge', title: 'Your edge', from: [['#Deployment', 'The winning party chooses', 'The other party deploys']], tap: 'Choose an edge here, or let the game choose it.', when: (m) => m.ask?.point === 'setup' && Array.isArray(m.ask.ctx.zones) },
  { id: 'deploy', title: 'Your Heroes take the field', from: [['#Extraction', 'A Hero carrying'], ['rule.a-10', 'Positioning and objective']], tap: 'Tap a marked square, and tap it again to place the Hero.', when: (m) => m.ask?.point === 'deploy' },
  { id: 'hands', title: 'What they hold', from: [['rule.a-3', 'Use only the damage', 'Choose active Hands', 'For this appendix only']], tap: 'Each choice says what it does. The first is a good one.', also: true, when: (m) => m.ask?.ctx.k === 'hands' },
  { id: 'first', title: 'Who acts first', from: [['rule.a-6', 'During the **Initiative Phase**', 'Acting first helps', 'Acting second can']], when: (m) => m.ask?.point === 'initiative.order' },
  { id: 'party', title: 'The Party Phase', from: [['rule.a-6.the-party-phase', 'During the **Party Phase**', 'Players alternate']], tap: 'Tap one of your Heroes on the map, or a portrait.', when: (m) => m.ask?.point === 'activate' },
  { id: 'ap', title: 'Three Action Points', from: [['rule.a-6.the-party-phase', 'When you activate'], ['rule.a-7.move', '**Move']], tap: 'Tap a marked square to see the way, and tap it again to go there.', when: act },
  { id: 'react', title: 'An attack is coming', from: [['rule.a-8', 'Armour applies on its own'], ['rule.a-8', 'Each combatant may declare only one']], tap: 'Each button says what it costs, and how likely it is to help.', when: (m) => m.ask?.point === 'react' },
  { id: 'dodge', title: 'Dodge', from: [['rule.a-8.dodge', '**Dodge', 'On success, the source']], when: (m) => reacts(m, 'dodge') },
  { id: 'block', title: 'Block', from: [['rule.a-8.block', '**Block']], when: (m) => reacts(m, 'block') },
  { id: 'parry', title: 'Parry', from: [['rule.a-8.parry', 'If the parry total is lower', 'If it equals or exceeds']], when: (m) => reacts(m, 'parry') },
  { id: 'reflex', title: 'Reflex Attack', from: [['rule.a-8.reflex-attack', '**Reflex Attack']], when: (m) => reacts(m, 'reflex') },
  { id: 'interact', title: 'Interact', from: [['rule.a-7.interact', '**Interact'], ['#Dispatch Satchel', 'A Hero adjacent']], tap: 'It stands under Other. An enemy beside the Hero prevents it.', when: (m) => act(m) && m.buttons.some((b) => /^interact/.test(b.id)) },
  { id: 'attack', title: 'Attack', from: [['rule.a-7.attack', '**Attack', 'Weapon attacks roll']], tap: 'Tap an enemy to see the odds, and tap it again to attack.', when: (m) => act(m) && can(m, /^(attack|nat)/) && !m.s.units[m.ask!.u].chain, past: (evs, s) => evs.some((e) => e.t === 'attack' && !e.reflex && s.units[e.u as number]?.side === 0) },
  { id: 'shift', title: 'Leaving a melee', from: [['rule.a-7.shift', '**Shift', '**Shift** does not trigger']], tap: 'It stands under Move.', when: (m) => act(m) && near(m) },
  { id: 'keep', title: 'Keep something back', from: [['rule.a-7', 'A Hero may also save'], ['rule.a-8', 'A Hero that spends all']], tap: 'End keeps the AP that is left.', when: (m) => act(m) && m.s.units[m.ask!.u].ap === 1 },
  { id: 'wolves', title: 'The Monster Phase', from: [['rule.a-9', 'Monsters do not choose', 'They follow AI', 'In practice, this means']], tap: 'Watch them, or press Skip.', before: (evs) => evs.some((e) => e.t === 'phase' && e.k === 'monster') },
  { id: 'armour', title: 'Armour', from: [['rule.a-8.armour', '**Armour', 'The total is your AV', 'This is automatic']], when: (m) => !!m.ask && ours(m).some((u) => u.hp < maxHp(m.s, u)) },
  { id: 'prone', title: 'Prone', from: [['rule.a-8.prone-reminder', '**Prone', 'A **Prone** combatant cannot', 'A combatant may spend']], when: (m) => act(m) && ours(m).some((u) => u.cond.some((c) => c.c === 'prone')) },
  { id: 'again', title: 'A second attack', from: [['rule.a-8', 'A Hero may make more than one', 'The second and each later']], when: (m) => act(m) && m.s.units[m.ask!.u].chain === 1 && can(m, /^(attack|nat)/) },
  { id: 'end', title: 'The end of a round', from: [['rule.a-6.end-of-round', 'Resolve end-of-round', 'Begin the next round']], before: (evs) => evs.some((e) => e.t === 'phase' && e.k === 'end') },
  { id: 'carry', title: 'The one who carries it', from: [['rule.a-10', 'The **Dispatch Satchel** must', 'If your satchel carrier']], when: (m) => !!m.ask && m.s.objs.some((o) => o.x?.primary && o.held >= 0 && m.s.units[o.held].side === 0) },
  { id: 'habits', title: 'Good habits', from: [['rule.a-12', 'Keep **1 AP** available']], when: (m) => !!m.ask && m.s.round >= 3 },
];
/** The lesson that waits in front of these events. None does once the battle is over: the report stands where it would, and nobody could go on. */
export const lessonBefore = (evs: readonly Ev[], done: readonly string[], over: boolean): Lesson | undefined => (over ? undefined : LESSONS.find((l) => !done.includes(l.id) && l.before?.(evs)));
/** The sentences of a lesson, exactly as they are printed, in Markdown. Throws when the book has no such sentence. */
export function quote(db: Db, l: Lesson): string {
  return l.from.map(([src, ...starts]) => {
    const e = src.startsWith('#') ? null : (db.raw as unknown as { rules: { id: string }[] }).rules.find((x) => x.id === src), t = src.startsWith('#') ? printedOf(db, 'scn.learn-1')?.blocks.find((b) => b.label === src.slice(1))?.text : e ? db.textOf(e as never) : undefined;
    if (!t) throw new Error(`Appendix A has no ${src}.`);
    return starts.map((s) => { const at = t.indexOf(s); if (at < 0) throw new Error(`${src} does not say: ${s}`); const end = /[.!?](?=\s|$)/g; end.lastIndex = at; const m = end.exec(t); return t.slice(at, m ? m.index + 1 : undefined).replace(/^- /, ''); }).join(' ');
  }).join(' ');
}

// What a Power, an ability, or an item does, in the words of the book, and what a choice gives back: said before it is done.
import type { ActionButton, Preview } from '../engine/api.ts';
import type { State, Uid, Unit } from '../engine/types.ts';
import { C } from '../engine/content.ts';
import { compile } from '../engine/expr.ts';
import { ownCheck, triggerCheck } from '../engine/preview.ts';
import { ability } from '../engine/query.ts';
import { entry, textOf } from './book.ts';
import { list } from './log.ts';
import { pct } from './reckon.ts';
import { condName } from './stage.ts';

const num = (n: number): string => (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '');
const bare = (x: string): string => x.replace(/\*\*/g, '');
/** What is added by ability has its number beside it, dice that no card names go, and what looks like a sum reads as a sentence. */
const plainly = (x: string, s?: State, u?: Unit): string => x.replace(/ \[dX\]/g, '').replace(/\*\*Temporary HP\*\* = (\d+)/g, '**$1 Temporary HP**')
  .replace(/(\d ?\+ )(STR|DEX|INT|SPI)\b(?! Check)/g, (_, a: string, ab: 'STR') => { if (!s || !u) return a + ab; const n = ability(s, u, ab); return `${a}${ab} (${n < 0 ? n : `+${n}`})`; });
/** As many whole sentences as have room, and always the first. */
function fit(x: string, most: number): string {
  let out = '';
  for (const y of x.replace(/\s*\n\s*(?:- )?/g, ' ').trim().split(/(?<=[.!?](?:\*\*)?)\s+(?=[*A-Z])/)) { if (out && bare(`${out} ${y}`).length > most) break; out += `${out ? ' ' : ''}${y}`; }
  return out;
}
/** The words about one ability in its entry: its own line, where an entry has several, without its name and its cost. */
function wordsOf(ent: string, name: string): string {
  const e = entry(ent)?.e, whole = textOf(e), text = (typeof e?.effect === 'string' && e.effect ? e.effect : whole).replace(/^\|.*$/gm, '').trim(), at = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // A scroll of a ready-made Hero says first how it is read, which is the same for every scroll. What it does stands after 'Effect:'.
  const effect = /\*\*Effect:\*\*\s*([\s\S]+)/.exec(text)?.[1];
  if (effect && /\*\*Read Scroll/.test(text)) return effect.replace(/\s*One use\.\s*$/, '').trim();
  const own = new RegExp(`\\*\\*${at}(?: (?:\\([^)]*\\)|\\[[^\\]]*\\]))*:\\*\\*\\s*(.+)`).exec(whole)?.[1];
  return (own ?? text).replace(/^(?:- )?(?:\*\*[^*]+:\*\*\s*)?/, '').trim();
}
/** What the rules say of somebody. */
const tell = (s: State, u: Unit, x: string): unknown => compile(x)({ s, self: u.id, own: u.id, by: u.id, tgt: u.id, it: -1, src: null, v: undefined });
/** What says too little in its first sentences, or says it on the card of a whole Hero: in fewer words, for a row, and for the preview. */
const BRIEFLY: Record<string, readonly [row: string, all?: string]> = {
  'tal.ranger.hunters-mark#act.mark': ['Choose one visible enemy within **12"**. In each of your activations, your first attack or damaging Power against it deals **2 more damage**.'],
  'hero.basic.gnawthought#act.give': ['An adjacent ally drinks it, and regains **1d6 HP**.', 'An adjacent ally drinks one, and regains **1d6 HP**. The potion is used up.'],
  'scr.arcane.basic.scroll-of-minor-illusion': ['Range 6". The first enemy who makes a **Spot Check** or a ranged attack within **3"** of the point this round has **Disadvantage** on it.'],
};
const FORM = /tal\.druid\.wild-shape#act\.([a-z-]+)/, /** Traits whose one sentence is too long for a row, in fewer words. The preview has all of them. */
  AFTER: Record<string, string> = { boar: 'After a straight Move of 3" or more toward the target, damage also **Pushes** it 1".', stag: 'After a straight Move of 4" or more toward the target: 1 more damage die, and damage also **Pushes** it 2".' }, SIZE = ['Small', 'Medium', 'Large', 'Huge'];
/** One Wild Shape Form (3214 to 3236): what a Druid would have as that beast. */
function formOf(s: State, u: Unit, id: string, short: boolean): string | null {
  const k = FORM.exec(id)?.[1];
  if (!k) return null;
  if (k === 'end') return `${u.name} takes their own shape again, and can use weapons, items, and Powers.`;
  const f = entry(`tal.druid.wild-shape.${k}`)?.e;
  if (!f?.attack || f.id !== `tal.druid.wild-shape.${k}`) return null;
  const plus = Math.max(ability(s, u, 'STR'), ability(s, u, 'SPI')), base = u.lvl >= 4 ? 2 : 1, d = f.attack.dmg[0] as { dice: [number, number][]; type: string }, great = tell(s, u, "has(self, 'tal.druid.great-shape')") ? 1 : 0;
  const hit = `${f.attack.name} ${base}d${d.dice[0][1]}${plus ? ` ${plus < 0 ? '-' : '+'} ${Math.abs(plus)}` : ''} ${d.type}`, speed = `Speed ${f.spd}"${f.fly ? `, Fly ${f.fly}"` : ''}`, av = `AV ${f.av + great}`, trait = String(f.trait ?? '').trim();
  return short ? `${speed}. ${av}. ${hit}. ${AFTER[k] ?? fit(trait, 90)}` : `As a ${f.name}, ${SIZE[f.sz]}: **${speed}**, **${av}**, and **${hit}** damage. ${trait} No Powers, scrolls, potions, **Block**, or **Parry** in this form. It lasts until the end of ${u.name}'s next activation, and ends at 0 HP.`;
}
/** A breath weapon hangs on the Check of its user, and its type on a choice of long ago. */
function breathOf(s: State, u: Unit, id: string): string | null {
  const act = /anc\.drakeblood\.breath-weapon#act\.[a-z]+/.exec(id)?.[0], k = act && C.acts.has(act) ? ownCheck(s, u, act) : null, half = Math.floor(u.lvl / 2);
  if (!k) return null;
  const type = String(tell(s, u, "self.x('pick:anc.drakeblood.draconic-resistance')") ?? '');
  return `**${pct(k.p)}** to pass a **${k.ab} Check**. On a success, each enemy in it suffers **1d6${half ? ` + ${half}` : ''}${/^[a-z]+$/.test(type) ? ` ${type}` : ''} damage**. On a failure, nothing happens. Once per round.`;
}
/** What an ability, an item, or a Power does, before it is used. `most`: how many characters there is room for. */
export function deed(s: State, u: Unit, b: Pick<ActionButton, 'id' | 'ent' | 'label'>, most: number): string | null {
  const own = formOf(s, u, b.id, most < 210) ?? breathOf(s, u, b.id);
  if (own) return own;
  const few = BRIEFLY[b.id.replace(/^ability:/, '').replace(/@.*$/, '')] ?? (/^(item|scroll):/.test(b.id) ? BRIEFLY[b.ent ?? ''] : undefined), said = few && (most < 210 ? few[0] : few[1]);
  if (said) return plainly(said, s, u);
  // The entry of a whole Hero has their numbers, and not what one button does.
  if (!b.ent || !entry(b.ent) || b.ent.startsWith('hero.')) return null;
  const x = fit(wordsOf(b.ent, b.label.split(':')[0]), most).replace(/^Once during each activation, (.)/, (_, c: string) => c.toUpperCase());
  return x ? plainly(x, s, u) : null;
}
/** A Power in a line or two: how far it reaches, and as much of its effect as has room. */
export function inBrief(s: State | undefined, u: Unit | undefined, id: string | undefined): string | null {
  const e = id ? (entry(id)?.e as { effect?: string; range?: string; target?: string } | undefined) : undefined, far = e?.range ? (/^\d/.test(e.range) ? `Range ${e.range}` : e.range) : '';
  if (!e?.effect) return null;
  const x = plainly(fit(e.effect, 130), s, u);
  return bare(x).length <= 150 ? `${far ? `${far}. ` : ''}${x}` : [far, e.target].filter(Boolean).join(', ') || null;
}

const either = (l: readonly string[], or = 'and'): string => list(l.map((c) => `**${condName(c)}**`), or);
/** What it gives back to each: HP on average and usually, Temporary HP, and the conditions that end. And whoever has nothing of it. */
export function gainsSay(s: State, p: Pick<Preview, 'gains' | 'lifts' | 'waste'>, cast: boolean): string[] {
  const out: string[] = [];
  for (const g of p.gains ?? []) {
    const v = s.units[g.u], N = v.name;
    if (g.k === 'thp') out.push(g.avg > 0 ? `${N} gains **${g.lo} Temporary HP**${g.room ? `, in place of the ${g.room} they have` : ''}.` : v.hp <= 0 ? `${N} cannot gain Temporary HP at 0 HP.` : `${N} has ${g.room} Temporary HP already, so ${g.lo} more would add nothing.`);
    else if (g.no) out.push(`${N} ${g.no}, so this would restore nothing.`);
    else if (g.room <= 0) out.push(`${N} has all of their ${v.hp} HP already, so this would restore nothing.`);
    else out.push(`${N} regains ${g.lo === g.hi ? `**${g.lo} HP**` : `**${num(g.avg)} HP** on average, usually ${g.lo} to ${g.hi}`}. They have ${v.hp} of ${v.hp + g.room} HP${v.hp <= 0 ? ', and would no longer be **Knocked Out**' : ''}.`);
  }
  for (const l of p.lifts ?? []) {
    const N = s.units[l.u].name;
    if (l.had.length) out.push(`${N} is no longer ${l.one && l.had.length > 1 ? `${either(l.had, 'or')}, whichever you choose` : either(l.had)}.`);
    else { const none = !l.c.length ? 'has no condition that it could end' : l.c.length === 1 ? `is not ${either(l.c)}` : l.c.length === 2 ? `is neither **${condName(l.c[0])}** nor **${condName(l.c[1])}**` : `is not ${either(l.c, 'or')}`; out.push(`${N} ${none}, so ${p.waste && !p.gains?.length ? 'this would change nothing' : 'there is nothing to end'}.`); }
  }
  return cast && out.length && !p.waste ? [`Once it is cast: ${out[0]}`, ...out.slice(1)] : out;
}
/** What raises or lowers the damage of an attack without a word on the map. */
export const addsSay = (p: Pick<Preview, 'adds'>): string | null => (p.adds?.length ? `Counted in: ${list(p.adds.map((x) => `${x.why} (${x.n})`))}.` : null);
/** What the Luck Point of Determined Resolve buys (2226): a chance, and not a way back to one's feet. */
export function resolveSays(s: State, u: Uid): string | null {
  const x = s.units[u], k = x && triggerCheck(s, x, 'anc.human.determined-resolve');
  return !k ? null : `It buys a **${k.ab} Check**: **${pct(k.p)}** to pass. On a success, ${x.name} gains no **Wound**${s.rules.injuries ? ', and makes no **Injuries Roll**' : ''}. On a failure, ${s.rules.injuries ? 'both follow' : 'it follows'}. Either way they stay at 0 HP, **Knocked Out**, and **Prone**. ${x.luck - 1} Luck would be left.`;
}

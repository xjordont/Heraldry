// The ten Stronghold Components (11.3): what each adds to the steps of a campaign, and its rule in a battle. Their price and their building are in town.ts.
import { hasRule, touch } from '../engine/query.ts';
import type { Side, State } from '../engine/types.ts';
import { itemName } from '../setup/create.ts';
import { DB, defOps, K, WAIT } from './core.ts';
import { isMundane } from './outcomes.ts';
import { PERKS, vetOn, type Perk } from './perks.ts';
import { bring } from './rules.ts';
import type { Gear, NextIn, Option } from './types.ts';

/** A battle rule for every Hero of the Active Party, with a number that a Veteran improves. */
const rule = (id: string, n?: [own: number, vet: number]): Perk['battle'] => (k, side): NextIn[] => [{ k: 'rule', r: id, all: true, ...(n ? { v: { n: n[vetOn(k, side, id) ? 1 : 0] } } : {}) }];
const once = (k: K, side: Side, id: string): boolean => !k.party(side).town?.used[id];

Object.assign(PERKS, {
  'comp.the-vault': { n: { reserve: 20 } },
  'comp.the-barracks': {
    // 15684, 15777: once in each Town Phase, whichever of the two amounts it is.
    cuts: (k, side, act, coins) => (act === 'town.train' && once(k, side, 'comp.the-barracks') ? [{ label: vetOn(k, side, 'comp.the-barracks') ? 'Drillmaster of the Old Guard' : 'The Barracks', coins: coins - (vetOn(k, side, 'comp.the-barracks') ? 20 : 10), use: 'comp.the-barracks' }] : []),
  },
  // The step `armoury` below asks for it.
  'comp.the-armoury': {},
  'comp.the-apothecary': { battle: rule('comp.the-apothecary') },
  'comp.the-outer-walls': { n: { journeys: 2 } },
  'comp.the-arcanum': { battle: rule('comp.the-arcanum') },
  'comp.the-stronghold-chapel': {
    cuts: (k, side, act) => (act !== 'town.chirurgeons-care' ? [] : vetOn(k, side, 'comp.the-stronghold-chapel') ? [{ label: 'Saint of the Hearth', coins: 0, sure: true }] : once(k, side, 'comp.the-stronghold-chapel') ? [{ label: 'The Stronghold Chapel', coins: 0, use: 'comp.the-stronghold-chapel' }] : []),
  },
  'comp.the-war-room': { battle: rule('comp.the-war-room', [2, 4]) },
  'comp.the-expedition-hall': { battle: rule('comp.the-expedition-hall', [1, 2]) },
  'comp.the-undercroft': { battle: rule('comp.the-undercroft', [3, 8]) },
} satisfies Record<string, Perk>);

/** 15888: is this Hero's own first Wound of the adventure still to be ignored? */
const physician = (s: State, u: number): boolean => hasRule(s, u, 'vet.physician-of-last-resort') && !s.units[u].x?.physician;
const spare = (s: State, u: number): boolean => s.units[u].wounds > 0 && (physician(s, u) || !s.parties[s.units[u].side as Side]?.x.apothecary);
const HELD = ['main', 'off', 'both'];
/** What the Armoury can work on (15694): a mundane weapon or shield in the hands, or mundane Chest armour that is worn. */
const fit = (it: Gear): boolean => isMundane(it) && (it.slot === 'chest' ? it.e.startsWith('arm.') : HELD.includes(it.slot ?? '') && /^(wpn|shd)\./.test(it.e));
defOps({
  /** 15694 and 15778: at the start of each adventure, one item of one Hero, or of two Heroes. report() takes it off again. */
  armoury(k, f) {
    const side = f.v.side as Side, p = k.party(side), ent = 'comp.the-armoury', got: string[] = [];
    if (!p.comps.includes(ent)) return;
    for (let i = 0; i < (vetOn(k, side, ent) ? 2 : 1); i++) {
      const l = k.crew(side).filter((m) => !got.some((x) => x.startsWith(`${m.hero.id}:`))).flatMap((m) => m.hero.items.flatMap((it, n): Option[] => (fit(it) ? [{ id: `${m.hero.id}:${n}`, label: `${m.hero.name}: ${itemName(DB, it)}`, note: it.e.startsWith('shd.') ? 'Masterwork' : 'Enchanted +1', ent: it.e }] : [])));
      if (!l.length) break;
      const a = k.one(f, `it${i}`, { side, at: 'armoury', title: i ? 'The Armoury: an item of a second Hero?' : 'The Armoury: whose equipment for this adventure?', ent, options: [...l, { id: 'none', label: 'Nothing' }] });
      if (!a) return WAIT;
      if (a === 'none') break;
      got.push(a);
    }
    for (const a of got) {
      const [id, n] = a.split(':'), it = k.member(side, id).hero.items[Number(n)] as Gear;
      it.was = { ...(it.qual ? { qual: it.qual } : {}), ...(it.plus ? { plus: it.plus } : {}) };
      if (it.e.startsWith('shd.')) it.qual = ['qual.a.masterwork']; else it.plus = 1;
      k.log(side, { k: 'mark', hero: id, name: itemName(DB, it), e: it.e, why: 'From the Armoury, for this adventure', ent });
    }
  },
});

bring({
  batch: 'camp-stronghold', source: '15694 to 15785',
  rules: {
    // A Wound is taken back in the moment in which it is marked, wherever it comes from. The third is never `wounded` but death, which no such rule can prevent (1783).
    'comp.the-apothecary': { name: 'The Apothecary', on: [{ at: 'wounded', if: "fn('camp.apothecary', self)", may: 'Ignore this Wound', do: [{ op: 'custom', fn: 'camp.apothecary' }] }] },
    'vet.physician-of-last-resort': { name: 'Physician of Last Resort' },
    'comp.the-arcanum': { name: 'The Arcanum', on: [{ at: 'checkRolled', if: "kind == 'cast' && !e('r') && fn('camp.arcanum', self)", may: 'Use the Arcanum: roll this Casting Check again', do: [{ op: 'custom', fn: 'camp.arcanum' }, { op: 'reroll' }] }] },
    'vet.archmage-of-the-arcanum': { name: 'Archmage of the Arcanum' },
    'comp.the-war-room': { name: 'The War Room', mods: [{ q: 'custom', if: "e('k') == 'init'", v: "v('n', 2)" }] },
    'comp.the-expedition-hall': { name: 'The Expedition Hall', mods: [{ q: 'speed', v: "v('n', 1)" }] },
    'comp.the-undercroft': {
      name: 'The Undercroft',
      on: [{ at: 'battleStart', who: 'any', once: 'party', do: [
        { op: 'pickUnits', from: { t: 'unit', who: 'allyOrSelf', range: 'global', los: false, if: 'tgt.hero' }, as: 'scout', title: 'The Undercroft: who slips ahead?' },
        { op: 'shift', who: '$scout', d: "v('n', 3)", may: true },
        { op: 'hide', who: '$scout' },
      ] }],
    },
  },
}, {
  'x:camp.apothecary'(g, f) {
    const u = g.s.units[(f.v.c as { self: number }).self], p = g.s.parties[u.side as Side]!, own = physician(g.s, u.id);
    g.pop();
    if (!spare(g.s, u.id)) return;
    // The first Wound of each Hero is the Physician's, and the Component's own use stays for another.
    if (own) (u.x ??= {}).physician = 1; else p.x.apothecary = 1;
    u.wounds--;
    touch(g.s);
    g.emit('wound', { u: u.id, n: u.wounds });
    g.emit('note', { k: 'text', u: u.id, text: `${u.name} ignores the Wound.`, ent: own ? 'vet.physician-of-last-resort' : 'comp.the-apothecary' });
  },
  'x:camp.arcanum'(g, f) { const u = g.s.units[(f.v.c as { self: number }).self]; g.pop(); g.s.parties[u.side as Side]!.x.arcanum = g.s.round; },
}, {
  /** 15813, 15888: "you may ignore that Wound", once for the party, or the first of each Hero with the Physician. */
  'camp.apothecary': (c: { s: State }, u: number) => spare(c.s, u),
  /** Is the Arcanum still to be had: once in the adventure for the whole party, or once a round with the Archmage? */
  'camp.arcanum': (c: { s: State }, u: number) => { const x = c.s.units[u], was = c.s.parties[x.side as Side]?.x.arcanum; return was === undefined || (hasRule(c.s, u, 'vet.archmage-of-the-arcanum') && Number(was) < c.s.round); },
});

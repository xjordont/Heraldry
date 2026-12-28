// The Reliquary of Broken Saints (12751) and The Iron-Vein Vault (12825), with their Monsters. Every number is a line of the manuscript.
import type { G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import type { Ctx } from '../engine/flow.ts';
import { canPlace, distHalf, nearestPlaces, terrKeyOf } from '../engine/geom.ts';
import { embody } from '../engine/object.ts';
import { placeAt } from '../engine/place.ts';
import { moved, touch } from '../engine/query.ts';
import { stand } from '../engine/setup.ts';
import { G2, occ } from '../engine/space.ts';
import type { Frame, Obj, Side, Sq, State, Uid } from '../engine/types.ts';
import { removeObj } from './objects.ts';
import type { J } from './judge.ts';
import type { Setup } from './setup.ts';
import type { Goal, ObjDef, ScenarioFile } from './types.ts';

const R = 'scn.ashlands-5', V = 'scn.ashlands-6', SAINT = 'mon.broken-saint-revenant', PRES = 'mon.vault-presence', FX = 'fx.scn-ashlands-3';
const RITUAL = `${R}.ritual-of-quiet`, TAKE = `${R}.picking-up-kests-reliquary`;
const STATES = `${V}.binding-point-states`, POINTS = `${V}.the-binding-points`, SEAL = `${V}.sealing-a-binding-point`, RESEAL = `${V}.re-sealing-a-broken-binding-point`, BREAK = `${V}.breaking-a-binding-point`, OPENS = `${V}.the-vault-opens`, RECORD = `${V}.the-vault-record`;
const OPEN_DOOR = 'Iron door, open';

const feature = (s: State, id: string): Sq[] => s.map.features.find((f) => f.id === id)?.cells ?? [];
const footprint = (s: State, u: Uid): Sq[] => { const x = s.units[u], n = Math.max(1, x.sz); return Array.from({ length: n * n }, (_, i) => x.sq + (i % n) + ((i / n) | 0) * s.map.w); };
const inFeature = (s: State, u: Uid, id: string): boolean => u >= 0 && s.units[u].at === 'in' && footprint(s, u).some((q) => feature(s, id).includes(q));
/** 12850: the tokens are fixed to the iron door, a wall: each lies on the Chamber's square against its part of the door. */
const atDoor = (s: State, mark: string): Sq => { const q = s.map.marks[mark][0], w = s.map.w; return [q + w, q - w, q + 1, q - 1].find((x) => feature(s, 'cham').includes(x))!; };
const handy = (g: G, c: Ctx): Obj => g.s.objs[Number(c.names?.obj)];
/** 12861: every Binding Point that was placed after scaling. */
const points = (s: State): Obj[] => s.objs.filter((o) => o.kind === 'seal' && !o.gone);
const all = (s: State, state: number): boolean => points(s).length > 0 && points(s).every((o) => o.x?.state === state);
const named = (o: Obj, state: number): void => { (o.x ??= {}).state = state; o.name = `${o.name.replace(/ \(.*\)$/, '')} (${['Unsealed', 'Sealed', 'Broken'][state]})`; };
const patched = (s: State): void => { s.terrKey = terrKeyOf(s); moved(s); touch(s); };
/** 12803, 12804, and 12889 to 12891: a Group stands in the aisle, hall, corridor, or Chamber that the text names, and none of it behind a wall. */
const within = (a: Setup): void => {
  const s = a.s, lay = (s.stack.at(-1)?.v.lay ?? []) as { at: Sq; x?: { area?: string } }[];
  for (const gr of s.groups) {
    if (typeof gr.x?.area !== 'string') continue;
    const area = gr.x.area, [mark, ...ids] = area.split(' ');
    // 15265: a Group that Scout's Vantage has repositioned belongs where the party has put it, and to no area when that is outside its own.
    const at = lay.find((y) => y.x?.area === area)?.at ?? a.mark(mark), id = ids.find((x) => feature(s, x).includes(at));
    if (id === undefined) continue;
    const room = new Set(feature(s, id)), w = s.map.w;
    for (const i of gr.units) {
      const u = s.units[i], n = Math.max(1, u.sz);
      if (u.at !== 'in' || footprint(s, i).every((q) => room.has(q))) continue;
      const q = nearestPlaces(G2(s), occ(s), u.sz, { sq: at, sz: 1 }, { u: i, ok: (c) => Array.from({ length: n * n }, (_, k) => c + (k % n) + ((k / n) | 0) * w).every((x) => room.has(x)) })[0];
      if (q === undefined) continue;
      stand(s, u, q); moved(s); touch(s);
      a.g.emit('place', { u: u.id, sq: q, z: u.z, how: 'setup' });
    }
  }
};
/** 12901: "The action may be reattempted on a later activation." */
const attempt = (s: State, u: Uid): string => `${u}:${s.units[u].acts}`;
/** The party of this role, or -1. */
const sideOf = (s: State, role: string): Side | -1 => { const i = ((s.scen.roles ?? []) as string[]).indexOf(role); return i < 0 ? -1 : (i as Side); };
/** 12821: what was carried out or looted. Monster CV is the Tiebreaker. */
const extracted = (j: J, side: Side): number => j.worth(side, 'objective', 'loot');
/** 12917: every Binding Point is Sealed through the end of the round. */
const sealedAtEnd = (j: J): boolean => j.roundOver && all(j.s, 1);
const opened = (j: J): boolean => j.took('rec') >= 0 && j.took('rec') === sideOf(j.s, 'Openers');

export default {
  batch: 'scn-ashlands-3',
  source: '12855-13026',
  scenarios: [{
    id: R,
    rounds: 8,
    rules: [`${FX}.touch`],
    // 12755: "Either party may choose either role." 12772: solo and cooperative play uses Sanctification.
    roles: { how: 'secret', names: ['Theft', 'Sanctification'], pve: 'Sanctification' },
    // 12806.
    deploy: { zones: ['A', 'B'], word: 'long edge' },
    // 12772 and 12814: any edge. In competitive play only what is carried out ends here (12780, 12781, 12821).
    exits: (s) => s.map.zones.x /* 11023, X1: whoever leaves by the way of the carriers may do so empty-handed */,
    objects: (a) => [
      // The altar platform: whoever is beside any part of it is adjacent to the altar.
      { at: feature(a.s, 'alt')[0], key: 'altar', kind: 'altar', name: 'Altar', primary: true, acts: [`${RITUAL}#act.quiet`, `${TAKE}#act.take`], x: { pass: true } },
      // 12780, 12781, 12782.
      { at: 'rel', kind: 'relic', name: "Kest's Reliquary", carry: true, cv: '6 * coin', primary: true, bear: `${FX}.burden` },
      ...['bf1', 'bf2'].map((at) => ({ at, kind: 'relic', name: 'Saintly Bone Fragment', carry: true, cv: '2 * coin' })),
      ...['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
    ],
    lays: (s) => feature(s, 'alt'),
    prepare: (a) => { const o = a.s.objs.find((x) => x.key === 'altar')!; o.cells = [...feature(a.s, 'alt')]; touch(a.s); },
    // 12799: two Revenants beside the altar, one Group, Resting.
    groups: () => [{ name: 'Broken Saint Revenants', awake: false, x: { saints: 1 }, units: [{ m: SAINT, at: 'rv1' }, { m: SAINT, at: 'rv2' }] }],
    random: [{ at: 'g1', x: { area: 'g1 ai1 ai2' } }, { at: 'g2', x: { area: 'g2 ai1 ai2' } }],
    ready: within,
    clock: 'clock.swarm',
    judge: {
      out: 'half',
      // 12772: two Ritual Steps, and then the way out.
      done: (j) => !!j.s.scen.sanctified && j.sides().some((side) => j.tally('step', side) >= 2),
      ends: (j) => (j.took('rel') >= 0 ? "Kest's Reliquary has been carried off the battlefield." : j.s.scen.sanctified ? 'The altar is sanctified.' : null),
      winner: (j) => (j.s.scen.sanctified ? ((j.n('sanctified') - 1) as Side) : j.took('rel') >= 0 ? (j.took('rel') as Side) : null),
      // 12818 and 12820: the Ritual's own prize, unless the same party gains the Reliquary, which is worth no less.
      prize: (j, w) => { if (w >= 0 && j.n('sanctified') - 1 === w && j.took('rel') !== w) j.pay(w as Side, 2 * j.coin, 'The Ritual of Quiet'); },
      // 12821: "the most total extracted Coin Value". A Ritual Step is gained at the altar, and not extracted, so its Coins are kept but not compared.
      total: extracted,
      met: (j, side) => (j.role(side) === 'Theft' ? j.took('rel') === side : j.n('sanctified') - 1 === side),
      tie: (j, side) => j.worth(side, 'cv'),
      progress: (j) => [
        ...j.sides().map((side) => ({ label: 'Ritual Steps', n: j.tally('step', side), of: 2, side })),
        ...(j.pve ? [{ label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...(j.pve ? [] : j.sides().map((side) => ({ label: 'Extracted Coin Value', n: extracted(j, side), side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const theft = !j.pve && j.role(side) === 'Theft', altar = j.obj('altar')!, done = !!j.s.scen.sanctified;
      return [
        ...(done && j.pve ? j.heroes(side).filter((h) => h.at === 'in').map((h): Goal => ({ k: 'exit', who: h.id, worth: 6 * j.coin })) : []),
        ...(!done && !theft ? [{ k: 'use' as const, obj: altar.id, worth: 4 * j.coin }] : []),
        ...['rel', 'bf1', 'bf2'].flatMap((k): Goal[] => {
          const o = j.obj(k), b = j.bearer(k), worth = (k === 'rel' ? (theft ? 6 : 3) : 2) * j.coin;
          if (!o || o.gone) return [];
          return b?.side === side ? [{ k: 'exit', who: b.id, worth }] : [{ k: b ? 'deny' : 'carry', obj: o.id, ...(b ? { u: b.id } : {}), worth }];
        }),
        ...j.objs('chest').filter((o) => !o.gone).map((o): Goal => ({ k: 'use', obj: o.id, worth: j.coin })),
      ];
    },
  }, {
    id: V,
    rounds: 8,
    rules: [`${PRES}.vault-pressure`, `${FX}.hall`],
    // 12829: 1d2.
    roles: { how: 'd2', names: ['Sealers', 'Openers'], pve: 'Openers' },
    deploy: { zones: ['A', 'B'], word: 'long edge' },
    // 12846 and 12913: in competitive play only the Openers, with the Vault Record.
    exits: (s) => s.map.zones.x /* 11023, X1: whoever leaves by the way of the carriers may do so empty-handed */,
    objects: (a): ObjDef[] => {
      // 12854 to 12856: the centre lock first, then one hinge at random, then both.
      const n = a.scaled(3), at = n === 1 ? ['bp2'] : n === 2 ? ['bp2', a.rd(['bp1', 'bp3'], 'Which hinge', (m) => (m === 'bp1' ? 'First hinge' : 'Second hinge'))] : ['bp1', 'bp2', 'bp3'];
      return [
        { at: feature(a.s, 'door')[0], key: 'door', kind: 'marker', name: 'Iron door', x: { pass: true, guard: 0 } },
        ...at.map((m) => ({ at: a.mark(m), key: m, kind: 'seal', name: `${m === 'bp2' ? 'Binding Point: centre lock' : 'Binding Point: hinge'} (Unsealed)`, primary: true, hp: '12 + 2 * apl', av: 1, broken: true, rule: STATES, acts: [`${SEAL}#act.seal`, `${RESEAL}#act.reseal`, `${BREAK}#act.force`], x: { pass: true, state: 0, inWall: 1 } })),
        // 12858.
        { at: 'rec', kind: 'objective', name: 'Vault Record', carry: `${RECORD}#act.take`, cv: '8 * coin', primary: true },
        ...['c1', 'c2'].map((m) => ({ at: m, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
      ];
    },
    lays: (s) => feature(s, 'door'),
    prepare: (a) => {
      a.s.objs.find((x) => x.key === 'door')!.cells = [...feature(a.s, 'door')];
      // 12891: "at a Binding Point": the map marks a hinge, and without a Point there (12854, 12855) it is the centre lock.
      if (!points(a.s).some((o) => distHalf(a.s.map.w, a.mark('g3'), 1, o.sq, 1) <= 3)) a.s.map = { ...a.s.map, marks: { ...a.s.map.marks, g3: [atDoor(a.s, 'bp2')] } };
      moved(a.s); touch(a.s);
    },
    // 12889 to 12891.
    random: [{ at: 'g1', x: { hall: 1, area: 'g1 hall' } }, { at: 'g2', x: { area: 'g2 fc1 fc2' } }, { at: 'g3', awake: true, x: { area: 'g3 cham' } }],
    ready: within,
    // The Vault Presence comes later and keeps its room under the six.
    reserve: 1,
    clock: 'clock.ritual',
    judge: {
      out: 'half',
      done: (j) => j.took('rec') === 0,
      lost: (j) => (j.lostObj('rec') ? 'The Vault Record is lost.' : null),
      ends: (j) => (opened(j) ? 'The Vault Record has left the battlefield.' : sealedAtEnd(j) ? 'Every Binding Point is Sealed at the end of the round.' : null),
      winner: (j) => (opened(j) ? (j.took('rec') as Side) : sealedAtEnd(j) && sideOf(j.s, 'Sealers') >= 0 ? (sideOf(j.s, 'Sealers') as Side) : null),
      // 12919: a killing blow against the Vault Presence, when neither party has its Primary Objective.
      pay: (j) => { const k = j.killer(PRES); if (!j.pve && k >= 0 && !opened(j) && !sealedAtEnd(j)) j.pay(k as Side, 4 * j.coin, 'The Vault Presence is defeated'); },
      // 12917.
      prize: (j, w) => { if (w >= 0 && w === sideOf(j.s, 'Sealers') && sealedAtEnd(j)) j.pay(w as Side, 8 * j.coin, 'The vault is sealed'); },
      tie: (j, side) => (j.foes(PRES).length ? j.dealt(side, PRES) : j.worth(side, 'cv')),
      progress: (j) => [
        { label: 'Binding Points Sealed', n: points(j.s).filter((o) => o.x?.state === 1).length, of: points(j.s).length },
        { label: 'Binding Points Broken', n: points(j.s).filter((o) => o.x?.state === 2).length, of: points(j.s).length },
        { label: 'The Vault Record is extracted', n: j.took('rec') >= 0 ? 1 : 0, of: 1 },
        ...(j.pve ? [{ label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const sealer = side === sideOf(j.s, 'Sealers'), o = j.obj('rec'), b = j.bearer('rec'), foe = j.foes(PRES).find((u) => u.at === 'in'), open = !!j.s.scen.vaultOpen;
      const points1 = points(j.s).filter((p) => (sealer ? p.x?.state !== 1 : p.x?.state !== 2));
      return [
        ...points1.map((p): Goal => ({ k: 'use', obj: p.id, worth: (sealer || !j.s.scen.everOpen ? 4 : 1) * j.coin })),
        ...(o && !o.gone && !sealer && (open || b) ? [b?.side === side ? { k: 'exit' as const, who: b.id, worth: 8 * j.coin } : { k: b ? 'deny' as const : 'carry' as const, obj: o.id, ...(b ? { u: b.id } : {}), worth: 8 * j.coin }] : []),
        ...(sealer && b && b.side !== side ? [{ k: 'deny' as const, u: b.id, worth: 8 * j.coin }] : []),
        ...(foe ? [{ k: 'kill' as const, u: foe.id, worth: 4 * j.coin }] : []),
        ...j.objs('chest').filter((c) => !c.gone).map((c): Goal => ({ k: 'use', obj: c.id, worth: j.coin })),
      ];
    },
  }],
  ops: {
    /** 12810: the altar is sanctified, for the party of `self`. */
    ashlands5Sanctify(g: G, f: Frame) {
      const u = g.s.units[(f.v.c as Ctx).self];
      g.s.scen.sanctified = u.side + 1;
      touch(g.s);
      g.emit('note', { u: u.id, k: 'text', text: 'The altar is sanctified, and the Broken Saint Revenants fall.' });
      return g.pop();
    },
    /** 12899 to 12905: Karnessa's Blood. `close`: the open vault is shut for good (12909). */
    ashlands6Seal(g: G, f: Frame) {
      const s = g.s, c = f.v.c as Ctx, o = handy(g, c), printed = 12 + 2 * s.apl;
      if (o.x?.state === 2) {
        delete o.x.broken;
        embody(g, o, printed + 3, 1 + 1);
        for (const i of o.body!) s.units[i].hp = Math.floor(printed / 2) + 3;
      } else for (const i of o.body!) { const u = s.units[i]; u.hpMax += 3; u.hp += 3; u.av += 1; }
      named(o, 1);
      touch(s);
      g.emit('note', { u: c.self, k: 'object', o: o.id, why: 'sealed' });
      if (!s.scen.vaultOpen || !all(s, 1)) return g.pop({ names: { close: 0 } });
      s.scen.vaultOpen = 0; s.scen.shut = 1;
      s.patches = s.patches.filter((p) => p.name !== OPEN_DOOR);
      patched(s);
      const rec = s.objs.find((x) => x.key === 'rec');
      // "A Vault Record still inside": on the lectern, on the ground, or in the hands of a Hero in there.
      if (rec && !rec.gone && (rec.held < 0 ? feature(s, 'vault').includes(rec.sq) : inFeature(s, rec.held, 'vault'))) removeObj(g, rec, 'sealed in the vault');
      g.emit('note', { u: c.self, k: 'text', text: 'The iron door closes for good.' });
      g.then('ground', { cells: feature(s, 'door') });
      return g.pop({ names: { close: 1 } });
    },
    /** 12901 and 12905: the Point resists this Hero until a later activation. */
    ashlands6Resist(g: G, f: Frame) {
      const c = f.v.c as Ctx;
      (handy(g, c).x ??= {}).resists = attempt(g.s, c.self);
      touch(g.s);
      return g.pop();
    },
    /** 12907: forced to 0 HP. */
    ashlands6Force(g: G, f: Frame) {
      const s = g.s, c = f.v.c as Ctx, o = handy(g, c), body = o.body![0];
      g.drop();
      for (const i of o.body!) s.units[i].hp = 0;
      touch(s);
      g.push('ruin', { u: body, by: c.self, sid: -1, type: '' });
    },
    /** 12861 and 12909: a Point is Broken, and when all are, the door swings open, the first time only. `at`: beside it, in the central Chamber. */
    ashlands6Broke(g: G, f: Frame) {
      const s = g.s, c = f.v.c as Ctx, o = handy(g, c);
      named(o, 2);
      touch(s);
      if (s.scen.everOpen || !all(s, 2)) return g.pop({ names: { first: 0 } });
      s.scen.everOpen = 1; s.scen.vaultOpen = 1;
      const door = feature(s, 'door');
      s.patches.push({ id: g.id(), cells: door, name: OPEN_DOOR, type: 0 });
      patched(s);
      const w = s.map.w, lock = s.map.marks.bp2[0], far = (q: Sq): number => Math.abs((q % w) - (lock % w)) + Math.abs(((q / w) | 0) - ((lock / w) | 0));
      // 12885: adjacent to the iron door, also when others crowd there: in the Chamber if a square is free, and else on the other side.
      const beside = (id: string): Sq[] => feature(s, id).filter((q) => door.some((d) => distHalf(w, q, 1, d, 1) <= 3) && canPlace(G2(s), occ(s), q, 1, -1)).sort((a, b) => far(a) - far(b));
      const at = beside('cham')[0] ?? beside('vault')[0] ?? [...feature(s, 'cham')].sort((a, b) => far(a) - far(b))[0];
      g.emit('note', { u: c.self, k: 'text', text: 'The iron door swings open.' });
      return g.pop({ names: { first: 1, beside: placeAt(at) } });
    },
  },
  fns: {
    relOnAltar: (c: ECtx) => { const o = c.s.objs.find((x) => x.key === 'rel'), a = c.s.objs.find((x) => x.key === 'altar'); return o && a && !o.gone && o.held < 0 && a.cells!.includes(o.sq) ? 1 : 0; },
    sealer: (c: ECtx, u: Uid) => (u >= 0 && c.s.units[u].side === sideOf(c.s, 'Sealers') ? 1 : 0),
    opener: (c: ECtx, u: Uid) => (u >= 0 && c.s.units[u].side === sideOf(c.s, 'Openers') ? 1 : 0),
    resisted: (c: ECtx, u: Uid) => (u >= 0 && c.s.objs[Number(c.names?.obj)]?.x?.resists === attempt(c.s, u) ? 1 : 0),
    anySealed: (c: ECtx) => (points(c.s).some((o) => o.x?.state === 1) ? 1 : 0),
    inChamber: (c: ECtx, u: Uid) => (inFeature(c.s, u, 'cham') ? 1 : 0),
    inHall: (c: ECtx, u: Uid) => (inFeature(c.s, u, 'hall') ? 1 : 0),
  },
  specs: {
    /* ---- 12751 ---- */
    // 12799: "when any Hero touches the altar, Kest's Reliquary, or any Bone Fragment": uses Interact on it or carries it (R-25).
    [`${FX}.touch`]: { name: 'The Saints Stir', on: (['interacted', 'pickedUp'] as const).map((at) => ({ at, who: 'any' as const, if: "self.hero && (e('kind') == 'altar' || e('kind') == 'relic')", do: [{ op: 'wake' as const, who: 'group:saints' }] })) },
    [`${FX}.burden`]: { name: "Kest's Reliquary", mods: [{ q: 'speed', v: -1 }] },
    [RITUAL]: {
      name: 'Ritual of Quiet',
      acts: [{ id: 'quiet', name: 'Ritual of Quiet', cost: { ap: 2 }, interact: true, harmful: false, if: "self.hero && self.contests && !scen('sanctified')", needs: [["!scen('sanctified')", "The altar is sanctified already."]], do: [
        { op: 'check', who: 'self', ab: 'SPI', pass: [
          { op: 'tally', key: 'step' },
          { op: 'coins', n: '2 * coin', why: 'Ritual Step', kind: 'primary' },
          { op: 'if', if: "tally('step', 'party') >= 2", then: [{ op: 'remove', who: 'monsters()', if: `tgt.key == '${SAINT}'`, how: 'defeated' }, { op: 'custom', fn: 'ashlands5Sanctify' }] },
        ] },
      ] }],
    },
    [TAKE]: {
      name: "Picking Up Kest's Reliquary",
      acts: [{ id: 'take', name: "Take Kest's Reliquary", cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && fn('relOnAltar')", needs: [["fn('relOnAltar')", "Kest's Reliquary is no longer on the altar."]], do: [{ op: 'object', how: 'take', of: 'obj:rel', to: 'self' }, { op: 'wake', who: 'group:saints' }] }],
    },
    // 12796.
    [`${SAINT}.bound-to-altar`]: { name: 'Bound to Altar', mods: [{ q: 'av', v: 1, if: "nearObj(self, 'altar', 6)" }] },
    // 12797.
    [`${SAINT}.condemning-gaze`]: {
      name: 'Condemning Gaze',
      on: [{ at: 'actStart', do: [{ op: 'each', of: 'nearest(enemies(self, 6, los, sees(self, it)))', do: [{ op: 'check', who: 'tgt', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'frightened' }] }] }] }],
    },

    /* ---- 12825 ---- */
    [STATES]: { name: 'Binding Point States', on: [{ at: 'destroyed', do: [
      { op: 'custom', fn: 'ashlands6Broke' },
      { op: 'if', if: "n('first')", then: [
        // 12885.
        { op: 'arrive', key: 'presence', units: [{ m: PRES }], at: '$beside', awake: true, hostile: 'all', cv: true, total: 1 },
        // "Each Hero on the battlefield", whoever is Knocked Out included.
        { op: 'check', who: 'heroes()', ab: 'SPI', terrain: false, fail: [{ op: 'cond', to: 'tgt', c: 'frightened', until: 'roundEnd' }] },
      ] },
    ] }] },
    [POINTS]: { name: 'The Binding Points' },
    [SEAL]: {
      name: 'Sealing a Binding Point',
      acts: [{ id: 'seal', name: 'Seal the Binding Point', cost: { ap: 2 }, interact: true, harmful: false, if: "self.hero && self.contests && fn('sealer', self) && o('state') == 0 && !fn('resisted', self)", needs: [["fn('sealer', self)", "Only the Sealers do this."], ["o('state') == 0", "It is not Unsealed."], ["!fn('resisted', self)", "The Point resisted this Hero. They can try again in a later activation."]], do: [
        { op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'custom', fn: 'ashlands6Seal' }], fail: [{ op: 'custom', fn: 'ashlands6Resist' }, { op: 'damage', to: 'self', roll: '1d4', type: 'necrotic', noDodge: true }] },
      ] }],
    },
    [RESEAL]: {
      name: 'Re-Sealing a Broken Binding Point',
      acts: [{ id: 'reseal', name: 'Re-Seal the Binding Point', cost: { ap: 3 }, interact: true, harmful: false, if: "self.hero && self.contests && fn('sealer', self) && o('state') == 2 && !fn('resisted', self)", needs: [["fn('sealer', self)", "Only the Sealers do this."], ["o('state') == 2", "It is not Broken."], ["!fn('resisted', self)", "The Point resisted this Hero. They can try again in a later activation."]], do: [
        { op: 'check', who: 'self', ab: 'SPI', dis: '1', pass: [
          { op: 'custom', fn: 'ashlands6Seal' },
          { op: 'if', if: "n('close')", then: [{ op: 'remove', who: 'monsters()', if: `tgt.key == '${PRES}'`, how: 'gone' }] },
        ], fail: [{ op: 'custom', fn: 'ashlands6Resist' }, { op: 'damage', to: 'self', roll: '1d4', type: 'necrotic', noDodge: true }] },
      ] }],
    },
    [BREAK]: {
      name: 'Breaking a Binding Point',
      acts: [{ id: 'force', name: 'Force the Binding Point', cost: { ap: 2 }, interact: true, harmful: false, if: "self.hero && self.contests && fn('opener', self) && o('state') != 2", needs: [["fn('opener', self)", "Only the Openers do this."], ["o('state') != 2", "It is Broken already."]], do: [
        { op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'custom', fn: 'ashlands6Force' }] },
      ] }],
    },
    // What the door does is in the rule of the Points, and in the Sealing.
    [OPENS]: { name: 'The Vault Opens' },
    [RECORD]: {
      name: 'The Vault Record',
      acts: [{ id: 'take', name: 'Pick up the Vault Record', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && scen('everOpen')", needs: [["scen('everOpen')", "The vault is not open yet."]], do: [{ op: 'object', how: 'take', of: 'obj', to: 'self' }] }],
    },
    // 12889: Group 1 "Becomes Awake when combat occurs in the entrance hall."
    [`${FX}.hall`]: {
      name: 'Combat in the Entrance Hall',
      on: [
        { at: 'attackDeclared', who: 'any', if: "tgt >= 0 && enemy(self, tgt) && !tgt.thing && (fn('inHall', self) || fn('inHall', tgt))", do: [{ op: 'wake', who: 'group:hall' }] },
        // 11114: "resolves a harmful Power against an enemy": a Power (or a scroll) that reaches an enemy, from inside or outside, and not one that fails its Casting Check or reaches nobody. `aimed` comes once for each target of an attack too.
        { at: 'aimed', who: 'any', if: "by >= 0 && (e('kind') == 'attack' || (e('kind') == 'power' || e('kind') == 'scroll') && atk.harmful) && enemy(self, by) && !self.thing && (fn('inHall', self) || fn('inHall', by))", do: [{ op: 'wake', who: 'group:hall' }] },
        { at: 'damaged', who: 'any', if: "by >= 0 && enemy(self, by) && !self.thing && (fn('inHall', self) || fn('inHall', by))", do: [{ op: 'wake', who: 'group:hall' }] },
      ],
    },
    // 12873. "Then end this activation" is the step's own.
    [`${PRES}.pressure-wave`]: { acts: [{ id: 'step', cost: {}, target: [{ t: 'area', shape: { cone: 6 }, hits: 'enemy' }], do: [
      { op: 'check', who: 'area', if: 'enemy(self, tgt)', ab: 'STR', fail: [{ op: 'push', to: 'tgt', d: 3 }, { op: 'cond', to: 'tgt', c: 'prone' }] },
    ] }] },
    // 12876.
    [`${PRES}.leaking-touch`]: {
      name: 'Leaking Touch',
      on: [{ at: 'attackDamaged', if: `atk.ent == '${PRES}.leaking-touch'`, do: [{ op: 'check', who: 'tgt', ab: 'SPI', fail: [{ op: 'grant', to: 'tgt', until: 'adventure', rule: { name: 'Leaking Touch', mods: [{ q: 'spi', v: -1 }] } }] }] }],
    },
    // 12882.
    [`${PRES}.bound-to-the-door`]: { name: 'Bound to the Door', mods: [{ q: 'leash', v: 6, type: 'obj:door', if: "fn('anySealed')" }] },
    // 12883: it speaks before the Vault Presence is placed, so the scenario holds it.
    [`${PRES}.vault-pressure`]: {
      name: 'Vault Pressure',
      on: [{ at: 'roundEnd', do: [{ op: 'check', who: 'heroes()', if: "!scen('everOpen') && fn('inChamber', tgt)", ab: 'SPI', fail: [{ op: 'damage', to: 'tgt', roll: '1d4', type: 'psychic', noDodge: true }] }] }],
    },
  },
  numbers: { [RESEAL]: '1d4 and 4: "the same failure effect as Sealing a Binding Point".' },
} satisfies ScenarioFile;

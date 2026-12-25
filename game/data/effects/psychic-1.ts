// Psychic Powers, Tier 0 and Tier 1 (7162-7299).
import type { EffectFile, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const P = 'pow.psychic.';
type Printed = Omit<PowerSpec, 'id'>;
const one = (range: number, who: 'any' | 'ally' | 'allyOrSelf' = 'any'): TargetSpec[] => [{ t: 'unit', who, range }];
const hit = (roll: string): Op => ({ op: 'damage', to: 't0', roll, type: 'psychic' });
/** A rule on somebody until the end of the round, or until what is given. */
const give = (to: 't0' | 'self' | 'tgt', rule: RuleSpec, x: Partial<Extract<Op, { op: 'grant' }>> = {}): Op => ({ op: 'grant', to, until: 'roundEnd', rule, ...x });
const bolt = (range: number, roll: string, ...then: Op[]): Printed => ({ target: one(range), do: [hit(roll), ...then] });
/** A Monster's AI Steps, before the end of its next activation. */
const noSteps = (name: string): Op => give('t0', { name, mods: [{ q: 'noAiSteps' }] }, { until: 'nextActEnd' });
const save = (range: number, ab: 'SPI' | 'INT', ...fail: Op[]): Printed => ({ target: one(range), do: [{ op: 'check', who: 't0', ab, fail }] });
const after = (roll: string): Printed => ({
  // Committed at the declaration, paid and cast only if it damaged the caster (R-205).
  react: { on: ['declare', 'cast', 'use'], if: '(trig.attack || trig.harmful) && in(trig.aff, self) && dist(self, by) <= 12 && los(self, by)', commit: 'damaged', after: true },
  do: [{ op: 'damage', to: 'by', roll, type: 'psychic' }],
});

/** "A small interactable element": the kinds of object that are one. */
const SMALL = "o('kind') == 'lever' || o('kind') == 'latch' || o('kind') == 'door' || o('kind') == 'item' || o('kind') == 'satchel' || o('kind') == 'light' || o('kind') == 'bell'";
/** Unsecured, no objective, unlocked, not carried, and no Interact Check. A door closes on nobody. */
const FREE = "!o('goal') && !o('cv') && !o('locked') && !o('sealed') && !o('held') && fn('tkNoCheck') && fn('tkClear')";

const specs: Record<string, Printed> = {
  [`${P}mind-needle`]: bolt(10, '1d6'),
  [`${P}telekinetic-hand`]: {
    target: [{ t: 'object', range: 6, if: `(${SMALL}) && ${FREE}` }],
    do: [{
      op: 'choose', title: 'Telekinetic Hand',
      opts: [
        { label: 'Open', if: "o('open') == 0 && o('kind') == 'door'", do: [{ op: 'object', how: 'set', of: 't0', x: { open: 1 }, pass: true, terrain: { type: 0 } }] },
        { label: 'Close', if: "o('open') == 1 && o('kind') == 'door'", do: [{ op: 'object', how: 'set', of: 't0', x: { open: 0 }, pass: false, terrain: { type: 3 } }] },
        {
          label: 'Move it up to 2"', if: "o('kind') != 'door'",
          do: [{ op: 'pickSquare', as: 'to', title: 'Move it where?', from: { t: 'square', range: 'global', los: false, if: "dist($sq, at('obj')) <= 2 && fn('tkWay', $sq)" } }, { op: 'object', how: 'move', of: 't0', at: '$to' }],
        },
        {
          // "Unattended" items are those that lie there, and the space is one adjacent to the caster.
          label: 'Place it beside you', if: "o('kind') == 'item' || o('kind') == 'satchel'",
          do: [{ op: 'pickSquare', as: 'to', title: 'Place it where?', from: { t: 'square', range: 'global', los: false, if: 'adj(self, $sq)' } }, { op: 'object', how: 'move', of: 't0', at: '$to' }],
        },
      ],
    }],
  },
  [`${P}thought-barrier`]: { target: one(6, 'allyOrSelf'), do: [give('t0', { name: 'Thought Barrier', mods: [{ q: 'check', v: 2, once: 'next', if: "(ab == 'SPI' || ab == 'INT') && resists('power')" }] })] },
  [`${P}mind-spike`]: bolt(18, '1d10 + INT'),
  [`${P}telekinetic-push`]: { target: one(12), do: [{ op: 'push', to: 't0', d: 4, collide: [{ op: 'damage', to: 'tgt', roll: '1d8 + INT', type: 'psychic' }] }] },
  [`${P}telekinetic-pull`]: { target: one(12), do: [{ op: 'pull', to: 't0', d: 3 }] },
  [`${P}neural-jolt`]: bolt(18, '1d6 + INT', {
    op: 'if', if: 'tgt.monster',
    then: [noSteps('Neural Jolt')],
    else: [{ op: 'check', who: 't0', ab: 'INT', fail: [{ op: 'ap', to: 'tgt', n: -1 }] }],
  }),
  // The next Check, without a choice to save it (R-209).
  [`${P}precognition`]: { do: [give('self', { name: 'Precognition', mods: [{ q: 'check', v: 1, once: 'next' }] })] },
  // It moves with the caster and covers whoever is inside (R-210).
  [`${P}psychic-veil`]: { do: [give('self', { name: 'Psychic Veil', aura: [{ r: 4, who: 'allyOrSelf', mods: [{ q: 'cover' }] }] })] },
  [`${P}thought-snare`]: save(14, 'SPI', { op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }),
  [`${P}mind-link`]: {
    target: one(12, 'ally'),
    do: [give('t0', {
      name: 'Mind Link',
      mods: [
        { q: 'check', v: 1 },
        // 'dark' names the Cover of Darkness (R-219).
        { q: 'ignoreCover', v: 'all dark', if: 'atk.attack' },
        { q: 'seeHidden', if: 'atk.attack' },
        { q: 'seeInvisible', if: 'atk.attack' },
        { q: 'noDis', v: 'hidden invisible', if: 'atk.attack' },
      ],
    })],
  },
  [`${P}focus-transfer`]: { target: one(12, 'ally'), do: [{ op: 'ap', to: 't0', n: 1 }] },
  [`${P}psychic-static`]: {
    target: [{ t: 'area', shape: { rect: [4, 4] }, range: 12, hits: 'enemy' }],
    do: [{ op: 'check', who: 'area', ab: 'SPI', fail: [{ op: 'ap', to: 'tgt', n: -1 }, give('tgt', { name: 'Psychic Static', mods: [{ q: 'noReact' }] })] }],
  },
  [`${P}deflection`]: {
    react: {
      on: 'declare', if: 'trig.attack && in(trig.tg, self)',
      effect: { k: 'reduce', roll: '1d8 + INT' },
      do: [{ op: 'if', if: "amount > 0 && e('left') == 0", then: [{ op: 'later', do: [{ op: 'shift', who: 'self', d: 3, may: true }] }] }],
    },
    do: [],
  },
  [`${P}synaptic-backlash`]: after('1d6 + INT'),
  [`${P}astral-step`]: { do: [{ op: 'teleport', who: 'self', d: 6, los: true, clear: true }] },
  [`${P}mental-scramble`]: save(18, 'INT', give('tgt', { name: 'Mental Scramble', mods: [{ q: 'dmgDis', if: 'atk.attack' }] })),
  [`${P}empathic-mend`]: { target: one(12, 'allyOrSelf'), do: [{ op: 'heal', to: 't0', roll: '1d10 + INT' }] },
  [`${P}reality-pin`]: save(12, 'SPI', give('tgt', { name: 'Reality Pin', mods: [{ q: 'noTeleport' }, { q: 'noForced' }] })),
  [`${P}threat-sense`]: { do: [give('self', { name: 'Threat Sense', mods: [{ q: 'reduce', v: '2d6 + INT', once: 'next' }] })] },
  [`${P}lapse`]: {
    target: one(12),
    do: [{
      op: 'if', if: 'tgt.monster',
      // Two grants: the Disadvantage is used up by one roll, and the AI Steps stay lost.
      then: [noSteps('Lapse'), give('t0', { name: 'Lapse (attack)', mods: [{ q: 'dmgDis', once: 'next', if: 'atk.attack' }] }, { until: 'nextActEnd' })],
      else: [{ op: 'check', who: 't0', ab: 'SPI', fail: [give('tgt', { name: 'Lapse', mods: [{ q: 'noUse', v: 'attack reflex' }] })] }],
    }],
  },
  [`${P}mind-rend`]: bolt(18, '1d4 + INT', { op: 'if', if: 'tgt.monster', then: [noSteps('Mind Rend')] }),
  [`${P}anchor-thought`]: { target: one(12, 'ally'), do: [give('t0', { name: 'Anchor Thought', mods: [{ q: 'condImmune', v: 'frightened' }, { q: 'noLose', v: 'ap' }] })] },
};
const powers = Object.fromEntries(Object.entries(specs).map(([id, p]) => [id, { id, ...p }]));

const numbers = { [`${P}telekinetic-hand`]: 'A closed door is Blocking Terrain again, type 3.' };

export default { batch: 'psychic-1', source: '7162-7299', powers, numbers } satisfies EffectFile;

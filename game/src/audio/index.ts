// Every sound is made here, from noise and a few partials: dice on wood, steel, footsteps, and a bell for the round. No audio files.
// Sound never carries information alone. It starts inside the player's first tap, and does nothing at all where Web Audio is missing.
import type { Sound } from '../board/index.ts';

/** Sounds of the board, and a few of the pages. */
export type Cue = Sound | 'tap' | 'page' | 'coin' | 'win' | 'lose' | 'bells';
export interface SoundBox {
  /** Call this inside a tap: browsers let audio start only there. Safe to call again and again. */
  wake(): void;
  play(cue: Cue): void;
  set(o: { volume?: number; mute?: boolean }): void;
  close(): void;
  readonly on: boolean;
}

/** One layer of a sound. Times in seconds, frequencies in Hz. */
export interface Layer {
  /** 'n' is noise through a band filter, the others are oscillators. */
  k: 'n' | 'sine' | 'triangle' | 'square';
  at: number; len: number; f: number; to?: number; gain: number;
  /** Width of the band filter, for noise. */
  q?: number;
  /** Attack. Default 2 ms. */
  up?: number;
}
const n = (at: number, len: number, f: number, gain: number, q = 1, to?: number, up?: number): Layer => ({ k: 'n', at, len, f, gain, q, ...(to ? { to } : {}), ...(up ? { up } : {}) });
const o = (k: 'sine' | 'triangle' | 'square', at: number, len: number, f: number, gain: number, to?: number, up?: number): Layer => ({ k, at, len, f, gain, ...(to ? { to } : {}), ...(up ? { up } : {}) });
/** A struck bell: its partials are not whole multiples, and the high ones die first. */
const bell = (at: number, f: number, gain: number, len: number): Layer[] => [[0.5, 0.5, 1], [1, 1, 0.9], [1.19, 0.45, 0.7], [1.56, 0.3, 0.55], [2, 0.35, 0.45], [2.74, 0.18, 0.3], [4.1, 0.08, 0.16]].map(([r, g, l]) => o('sine', at, len * l, f * r, gain * g));
/** One die that knocks on a table and settles. `v` runs from 0 to 1 and makes two casts differ. */
const die = (at: number, v: number): Layer[] => [0, 0.07 + v * 0.02, 0.125 + v * 0.03, 0.165 + v * 0.03].flatMap((d, i) => [n(at + d, 0.035, 1900 + v * 700 - i * 180, 0.5 / (1 + i * 0.6), 3), o('sine', at + d, 0.05, 330 + v * 90 - i * 22, 0.3 / (1 + i * 0.7), 180)]);

/** The recipe of each sound. `v` (0 to 1) varies it a little, so that a row of blows is not a machine. Pure, so that it can be tested. */
export function recipe(cue: Cue, v = 0.5): Layer[] {
  const p = 0.94 + v * 0.12;
  switch (cue) {
    case 'step': return [n(0, 0.06, 260 * p, 0.32, 0.8), n(0.012, 0.045, 1500 * p, 0.06, 0.7)];
    case 'slide': return [n(0, 0.22, 700 * p, 0.2, 0.8, 320, 0.03)];
    case 'swing': return [n(0, 0.17, 900 * p, 0.24, 1.4, 2600, 0.05)];
    case 'shot': return [o('triangle', 0, 0.12, 210 * p, 0.3, 90), n(0.01, 0.2, 2400 * p, 0.16, 1.6, 900)];
    case 'spell': return [n(0, 0.5, 500 * p, 0.12, 5, 2400, 0.16), o('sine', 0.02, 0.5, 392 * p, 0.09, 588 * p, 0.12), o('sine', 0.1, 0.5, 588 * p, 0.06, 784 * p, 0.14)];
    case 'hit': return [n(0, 0.09, 420 * p, 0.5, 0.8, 160), o('sine', 0, 0.12, 140 * p, 0.45, 60)];
    case 'crit': return [n(0, 0.14, 520 * p, 0.6, 0.7, 140), o('sine', 0, 0.2, 120 * p, 0.6, 45), n(0.01, 0.3, 3400 * p, 0.14, 6), o('triangle', 0.01, 0.34, 1240 * p, 0.09, 1180 * p)];
    case 'block': return [n(0, 0.05, 2900 * p, 0.35, 2), ...[1, 1.47, 2.09, 2.56].map((r, i) => o('triangle', 0, 0.26 - i * 0.04, 860 * p * r, 0.12 / (i + 1)))];
    case 'dice': return [...die(0, v), ...die(0.035 + v * 0.02, 1 - v)];
    case 'ko': return [o('sine', 0, 0.36, 170 * p, 0.55, 48), n(0.02, 0.24, 220, 0.35, 0.7, 90)];
    case 'death': return [o('sine', 0, 0.6, 130 * p, 0.5, 38), n(0.03, 0.5, 300, 0.24, 0.6, 80), ...bell(0.04, 98, 0.12, 1.1)];
    case 'wake': return [n(0, 0.34, 240 * p, 0.3, 2.4, 620, 0.12), o('triangle', 0.04, 0.32, 92 * p, 0.24, 132 * p, 0.1)];
    case 'heal': return [523, 659, 784].map((f, i) => o('sine', i * 0.07, 0.4, f * p, 0.12, undefined, 0.03));
    case 'summon': return [n(0, 0.44, 300, 0.2, 3, 1500, 0.2), ...bell(0.2, 330 * p, 0.12, 0.7)];
    case 'round': return bell(0, 294, 0.34, 1.9);
    case 'tap': return [n(0, 0.018, 2100 * p, 0.12, 2)];
    case 'page': return [n(0, 0.16, 3100 * p, 0.1, 0.7, 1500, 0.04)];
    case 'coin': return [0, 0.06].flatMap((d, i) => [1, 1.51, 2.32].map((r, j) => o('sine', d, 0.24 - j * 0.05, (2350 + i * 380) * p * r, 0.09 / (j + 1))));
    case 'win': return [...bell(0, 294, 0.26, 2), ...bell(0.28, 370, 0.24, 2), ...bell(0.56, 440, 0.26, 2.4)];
    case 'lose': return [...bell(0, 196, 0.3, 2.4), ...bell(0.6, 147, 0.32, 2.8)];
    case 'bells': return [...bell(0, 262, 0.2, 2.6), ...bell(0.7, 220, 0.2, 2.6), ...bell(1.4, 262, 0.18, 2.6)];
  }
}
/** The same sound twice within this many milliseconds is one sound: a dozen Goblins may walk at once. */
const GAP: Partial<Record<Cue, number>> = { step: 70, hit: 60, dice: 110, wake: 160, death: 120 };
/** Never more than this many layers at once: a phone has other work. */
const MOST = 48;

type Win = { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
export function createSound(start: { volume?: number; mute?: boolean } = {}, now: () => number = () => performance.now()): SoundBox {
  let ac: AudioContext | null = null, out: GainNode | null = null, noise: AudioBuffer | null = null, volume = start.volume ?? 0.6, mute = !!start.mute, live = 0, turn = 0, dead = false;
  const last = new Map<Cue, number>();
  // A volume control feels even when it is squared.
  const level = (): number => (mute ? 0 : volume * volume);
  const fail = (): void => { dead = true; ac = null; };
  function open(): void {
    if (ac || dead) return;
    const A = (globalThis as unknown as Win).AudioContext ?? (globalThis as unknown as Win).webkitAudioContext;
    if (!A) { dead = true; return; }
    try {
      ac = new A({ latencyHint: 'interactive' });
      const squash = ac.createDynamicsCompressor();
      out = ac.createGain(); out.gain.value = level(); out.connect(squash); squash.connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noise.getChannelData(0);
      // Any noise will do, but the same every time: no chance outside the engine.
      let x = 22222; for (let i = 0; i < d.length; i++) { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; d[i] = x / 0x3fffffff - 1; }
    } catch { fail(); }
  }
  function lay(l: Layer, t: number): void {
    const a = ac!, g = a.createGain(), at = t + l.at, end = at + l.len, up = Math.min(l.up ?? 0.002, l.len / 2);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, l.gain), at + up); g.gain.exponentialRampToValueAtTime(0.0001, end);
    let src: AudioScheduledSourceNode;
    if (l.k === 'n') {
      const s = a.createBufferSource(), b = a.createBiquadFilter(); s.buffer = noise; s.loop = true;
      b.type = 'bandpass'; b.Q.value = l.q ?? 1; b.frequency.setValueAtTime(l.f, at); if (l.to) b.frequency.exponentialRampToValueAtTime(l.to, end);
      s.connect(b); b.connect(g); s.start(at, ((turn++ * 7919) % 900) / 1000); src = s;
    } else {
      const s = a.createOscillator(); s.type = l.k; s.frequency.setValueAtTime(l.f, at); if (l.to) s.frequency.exponentialRampToValueAtTime(l.to, end);
      s.connect(g); s.start(at); src = s;
    }
    src.stop(end + 0.02); live++;
    src.onended = () => { live--; src.disconnect(); g.disconnect(); };
    g.connect(out!);
  }
  return {
    get on() { return !!ac && ac.state === 'running' && !mute && volume > 0; },
    wake() { if (mute || dead) return; open(); if (ac && ac.state !== 'running') void ac.resume().catch(() => { /* The next tap tries again. */ }); },
    play(cue) {
      if (!ac || mute || !volume || ac.state !== 'running') return;
      const t = now(), was = last.get(cue);
      if (was !== undefined && t - was < (GAP[cue] ?? 25)) return;
      last.set(cue, t);
      const l = recipe(cue, ((turn * 37) % 101) / 100);
      if (live + l.length > MOST) return;
      try { for (const x of l) lay(x, ac.currentTime + 0.005); } catch { fail(); }
    },
    set(x) { if (x.volume !== undefined) volume = Math.min(1, Math.max(0, x.volume)); if (x.mute !== undefined) mute = x.mute; if (ac && out) out.gain.setTargetAtTime(level(), ac.currentTime, 0.02); },
    close() { const a = ac; ac = null; dead = true; if (a) void a.close().catch(() => { /* It is closed already. */ }); },
  };
}

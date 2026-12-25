import { describe, expect, test } from 'vitest';
import { createSound, recipe, type Cue } from '../../src/audio/index.ts';

const ALL: Cue[] = ['step', 'slide', 'swing', 'shot', 'spell', 'hit', 'crit', 'block', 'dice', 'ko', 'death', 'wake', 'heal', 'summon', 'round', 'tap', 'page', 'coin', 'win', 'lose', 'bells'];

/** As much of Web Audio as the sound box touches. */
class Param { value = 0; sets: [string, number, number][] = []; #s(k: string) { return (v: number, t: number): void => { if (!(v > 0) && k !== 'target') throw new Error(`${k} to ${v}`); this.sets.push([k, v, t]); }; } setValueAtTime = this.#s('set'); exponentialRampToValueAtTime = this.#s('ramp'); setTargetAtTime = (v: number, t: number): void => { this.value = v; this.sets.push(['target', v, t]); }; }
class Node_ { gain = new Param(); frequency = new Param(); Q = new Param(); type = ''; buffer: unknown = null; loop = false; onended: (() => void) | null = null; connect(): void {} disconnect(): void {} start(): void { Ctx_.started++; } stop(): void {} }
class Ctx_ { static made = 0; static started = 0; static last: Ctx_; state = 'suspended'; sampleRate = 8000; currentTime = 1; destination = {}; gains: Node_[] = [];
  constructor() { Ctx_.made++; Ctx_.last = this; }
  createGain(): Node_ { const n = new Node_(); this.gains.push(n); return n; } createDynamicsCompressor = (): Node_ => new Node_(); createBufferSource = (): Node_ => new Node_(); createBiquadFilter = (): Node_ => new Node_(); createOscillator = (): Node_ => new Node_();
  createBuffer(_: number, n: number): { getChannelData(): Float32Array } { const d = new Float32Array(n); return { getChannelData: () => d }; }
  async resume(): Promise<void> { this.state = 'running'; } async close(): Promise<void> { this.state = 'closed'; } }
function within<T>(A: unknown, f: () => T): T { const g = globalThis as Record<string, unknown>, was = g.AudioContext; g.AudioContext = A; Ctx_.made = Ctx_.started = 0; try { return f(); } finally { g.AudioContext = was; } }

describe('sound', () => {
  test('every cue has a recipe that Web Audio accepts, short enough for the pace of play', () => {
    for (const c of ALL) for (const v of [0, 0.5, 1]) {
      const l = recipe(c, v);
      expect(l.length, c).toBeGreaterThan(0); expect(l.length, c).toBeLessThanOrEqual(24);
      for (const x of l) { expect(x.f).toBeGreaterThan(0); if (x.to !== undefined) expect(x.to).toBeGreaterThan(0); expect(x.gain).toBeGreaterThan(0); expect(x.gain).toBeLessThanOrEqual(0.6); expect(x.len).toBeGreaterThan(0); expect(x.at).toBeGreaterThanOrEqual(0); }
      const end = Math.max(...l.map((x) => x.at + x.len));
      if (['step', 'slide', 'swing', 'shot', 'hit', 'crit', 'block', 'dice', 'ko'].includes(c)) expect(end, c).toBeLessThan(0.4);
      expect(end, c).toBeLessThan(4.1);
    }
  });
  test('it makes nothing before the first tap, and nothing while muted', () => within(Ctx_, () => {
    const s = createSound(); s.play('hit'); expect(Ctx_.made).toBe(0);
    const q = createSound({ mute: true }); q.wake(); expect(Ctx_.made).toBe(0);
    s.wake(); expect(Ctx_.made).toBe(1); s.wake(); expect(Ctx_.made).toBe(1); expect(s.on).toBe(true);
    s.play('hit'); expect(Ctx_.started).toBe(recipe('hit').length);
    s.set({ mute: true }); s.play('crit'); expect(Ctx_.started).toBe(recipe('hit').length); expect(s.on).toBe(false);
    expect(Ctx_.last.gains[0].gain.value).toBe(0);
  }));
  test('the same sound twice at once is one sound, and a crowd never drowns the phone', () => within(Ctx_, () => {
    let t = 0; const s = createSound({}, () => t); s.wake();
    s.play('step'); s.play('step'); expect(Ctx_.started).toBe(recipe('step').length);
    t = 200; s.play('step'); expect(Ctx_.started).toBe(2 * recipe('step').length);
    for (let i = 0; i < 100; i++) { t += 200; s.play('block'); }
    expect(Ctx_.started).toBeLessThanOrEqual(48);
  }));
  test('a browser without Web Audio, or one that throws, plays on in silence', () => {
    within(undefined, () => { const s = createSound(); s.wake(); s.play('round'); expect(s.on).toBe(false); });
    within(class { constructor() { throw new Error('no'); } }, () => { const s = createSound(); s.wake(); s.play('round'); expect(s.on).toBe(false); s.set({ volume: 1 }); s.close(); });
  });
});

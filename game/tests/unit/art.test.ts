import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CROPS from '../../data/art/crops.json' with { type: 'json' };
import FURNITURE from '../../data/art/furniture.json' with { type: 'json' };
import INDEX from '../../data/art/index.json' with { type: 'json' };
import { slug, titleSlug } from '../../extract/lib/slug.ts';
import { artFor, artMeta, crop, openArt, ornament, type ArtMeta } from '../../src/ui/assets.ts';
import { learn, pack, type Ink } from '../../tools/art/ink.ts';
import { inkIds, joinPayload, quantize } from '../../tools/art/lib.ts';
import { charsOf } from '../../tools/fonts.ts';

const root = join(import.meta.dirname, '../..');
const headings = (JSON.parse(readFileSync(join(root, 'data/generated/codex.json'), 'utf8')) as { t: string; l: number; n: number; x: string; id: string }[]).filter((b) => b.t === 'h');
/** Headings at one level under the heading that starts with `from`. */
function under(from: string, level: number): string[] {
  const i = headings.findIndex((h) => h.x.startsWith(from)), top = headings[i].l, out: string[] = [];
  for (const h of headings.slice(i + 1)) { if (h.l <= top) break; if (h.l === level) out.push(h.x); }
  return out;
}
const pics = INDEX.pictures;
const ofKind = (k: string) => pics.filter((p) => p.kind === k);

describe('art index', () => {
  it('has a row for each of the 346 approved pictures, and no other ink picture', () => {
    const ids = pics.map((p) => p.id).filter((id) => id.startsWith('ART-'));
    expect(ids).toHaveLength(346);
    expect([...ids].sort()).toEqual(inkIds());
    expect(INDEX.unclaimed).toEqual(pics.filter((p) => !p.entries.length && p.kind !== 'portrait').map((p) => p.id));
  });
  it('gives every Monster, class, ancestry, background, Hero, and Stronghold Component in the book its own picture', () => {
    const monsters = under('9.7 ', 5).filter((x) => /\[[^\]]+\]$/.test(x)).map(titleSlug);
    expect(monsters).toHaveLength(135);
    for (const m of monsters) expect(artMeta(artFor(`mon.${m}`) ?? '')?.kind, m).toBe('monster');
    for (const [kind, prefix, names, count] of [
      ['class', 'cls', under('6.13 ', 4), 12], ['ancestry', 'anc', [...under('6.9 ', 4), ...under('6.9 ', 5)], 11],
      ['background', 'bg', [...under('6.10 ', 4), ...under('6.10 ', 5)], 20], ['hero', 'hero.basic', under('B.4 ', 4), 24], ['stronghold', 'comp', under('11.3 ', 4), 10],
    ] as const) {
      const found = names.map((n) => artFor(`${prefix}.${titleSlug(n)}`)).filter((id) => id && artMeta(id)!.kind === kind);
      expect(new Set(found).size, kind).toBe(count);
    }
  });
  it('gives every Core Scenario its picture, by Climate and number, and the quickstart scenario its own', () => {
    const climates = ['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire'];
    const names = headings.filter((h) => /^Scenario \d: /.test(h.x)).map((h) => slug(h.x.replace(/^Scenario \d: /, '').replace(/ \[.*/, '')));
    expect(names).toHaveLength(36);
    names.forEach((n, i) => expect(slug(artMeta(artFor(`scn.${climates[Math.floor(i / 6)]}-${(i % 6) + 1}`)!)!.name)).toBe(n));
    expect(artMeta(artFor('scn.learn-1')!)!.name).toBe('The Broken Courier');
    for (const c of climates) expect(artMeta(artFor(`cli.${c}`)!)!.kind).toBe('climate');
  });
  it('points only at headings that the codex has, and never gives two pictures one entry', () => {
    const anchors = new Set(headings.map((h) => `#${h.id}`)), entries = pics.flatMap((p) => p.entries);
    expect(entries.filter((e) => e.startsWith('#') && !anchors.has(e))).toEqual([]);
    expect(new Set(entries).size).toBe(entries.length);
    for (const l of INDEX.loans) { expect(artMeta(l.art), l.entry).toBeDefined(); expect(entries).not.toContain(l.entry); }
  });
  it('uses the ids of the extracted data, and lists every creature, person, and page that has no picture', () => {
    const data = (f: string): string[] => (JSON.parse(readFileSync(join(root, `data/generated/${f}.json`), 'utf8')) as { id: string }[]).map((e) => e.id);
    for (const f of ['monsters', 'classes', 'ancestries', 'backgrounds', 'components', 'scenarios']) expect(data(f).filter((id) => !pics.some((p) => p.entries.includes(id))), f).toEqual([]);
    const missing: Record<string, string[]> = INDEX.missing;
    for (const f of ['scenario-monsters', 'summons', 'companions', 'hirelings', 'wild-shape', 'heroes', 'quickplay', 'profiles']) expect(data(f).filter((id) => !artFor(id)), f).toEqual(missing[f] ?? []);
    // The owner, 2026-12-26: a combatant is never a blank token.
    expect(Object.keys(missing).filter((f) => f !== 'quickplay')).toEqual([]);
    for (const l of INDEX.loans) expect(artMeta(l.art)!.kind, `${l.entry}: a person's belongings are no face`).not.toBe('background');
    const all = new Set(['monsters', 'classes', 'ancestries', 'backgrounds', 'components', 'scenarios', 'scenario-monsters', 'summons', 'companions', 'hirelings', 'wild-shape', 'heroes', 'quickplay', 'profiles'].flatMap(data));
    const mine = [...pics.flatMap((p) => p.entries), ...INDEX.loans.map((l) => l.entry)].filter((e) => /^(mon|cls|anc|bg|comp|scn|hero|pet|hire|tal)\./.test(e));
    // The others of a kind, `mon.goblin.2` and so on, are numbered without a gap, and only what the data knows has others.
    const more = mine.map((e) => /^(.+)\.(\d+)$/.exec(e)).filter((m) => !!m && !all.has(m[0])).map((m) => m!);
    for (const [e, kind, n] of more) { expect(all.has(kind) && artFor(kind), e).toBeTruthy(); expect(Number(n), e).toBeGreaterThan(1); if (n !== '2') expect(mine, e).toContain(`${kind}.${Number(n) - 1}`); }
    expect(mine.filter((e) => !all.has(e) && !more.some((m) => m[0] === e))).toEqual([]);
  });
  it('writes names and descriptions in the house style', () => {
    for (const p of pics) for (const s of [p.name, p.alt]) { expect(s, p.id).toMatch(/^[ -~]+$/); expect(s, p.id).not.toMatch(/\.\.\.|--/); }
  });
  it('finds a picture from a path inside an entry, and none for an unknown one', () => {
    expect(artFor('mon.dire-wolf')).toBe('ART-MON-DIRE-WOLF');
    expect(artFor('mon.dire-wolf.takedown#on.0.do')).toBe('ART-MON-DIRE-WOLF');
    expect(artFor('#the-mire')).toBe('ART-CLI-THE-MIRE');
    expect(artFor('pet.dire-wolf')).toBe('TOK-DIRE-WOLF');
    expect(artFor('mon.no-such-beast')).toBeUndefined();
    expect(artFor('mon.summon.sprite')).toBe('TOK-SPRITE');
    expect(artFor('')).toBeUndefined();
  });
});

describe('crops', () => {
  it('frame every creature and person, inside the picture', () => {
    const need = [...['monster', 'hero', 'class', 'ancestry'].flatMap(ofKind).map((p) => p.id), ...INDEX.loans.map((l) => l.art).filter((id) => !id.startsWith('TOK-'))];
    for (const id of need) expect(Object.keys(CROPS), id).toContain(id);
    for (const id of Object.keys(CROPS)) {
      const m = artMeta(id)!, c = crop(id);
      expect(c.r).toBeGreaterThan(0.05);
      expect(c.r).toBeLessThan(0.5);
      expect(c.cx * m.w, id).toBeLessThan(m.w);
      expect(c.cy * m.h, id).toBeLessThan(m.h);
      const whole = c.art === id;
      expect(c.x + c.s / 2).toBeCloseTo(whole ? c.cx * m.w : c.s / 2);
      expect(c.s).toBeCloseTo(whole ? 2 * c.r * Math.max(m.w, m.h) : artMeta(c.art)!.w);
      expect(c.s, `${id} has the pixels for a large piece`).toBeGreaterThan(150);
    }
  });
  it('take a token out of its picture, or the whole of a picture that was drawn as one', () => {
    for (const m of ofKind('token') as ArtMeta[]) {
      const c = crop(m.id);
      expect(m.entries.length, m.id).toBeGreaterThan(0);
      expect(c.art, m.id).toBe(m.of ?? m.id);
      if (!m.of) { expect(m.w, m.id).toBe(m.h); expect([c.x, c.y, c.s], m.id).toEqual([0, 0, m.w].map((x) => expect.closeTo(x))); expect(m.w, m.id).toBeGreaterThanOrEqual(336); continue; }
      const p = artMeta(m.of)!;
      expect([m.w, m.h], m.id).toEqual([p.w, p.h]);
      expect(c.s, `${m.id} has the pixels for a large piece`).toBeGreaterThan(150);
      expect(c.x + c.s / 2, m.id).toBeGreaterThan(0); expect(c.x + c.s / 2, m.id).toBeLessThan(p.w);
      expect(c.y + c.s / 2, m.id).toBeGreaterThan(0); expect(c.y + c.s / 2, m.id).toBeLessThan(p.h);
    }
  });
  it('fall back to the middle of a picture that has none', () => {
    const m = artMeta('ART-CLI-THE-MIRE')!, c = crop(m.id);
    expect([c.x, c.y, c.s]).toEqual([(m.w - Math.min(m.w, m.h)) / 2, (m.h - Math.min(m.w, m.h)) / 2, Math.min(m.w, m.h)].map((x) => expect.closeTo(x)));
    expect(() => crop('ART-NONE')).toThrow();
  });
});

describe('payload', () => {
  /** Blobs, noise, and a picture in four steps, in odd sizes: nothing that the coder could know beforehand. */
  const list: (Ink & { id: string })[] = [[1, 1, 1], [7, 5, 1], [64, 33, 1], [129, 250, 1], [90, 61, 2], [300, 288, 1]].map(([w, h, planes], i) => ({
    id: `P${i}`, w, h, planes, a: Uint8Array.from({ length: w * h }, (_, j) => { const x = j % w, y = (j / w) | 0; return planes > 1 ? ((x >> 3) + (y >> 4)) & 3 : i === 3 ? (Math.imul(j + 7, 0x9e3779b1) >>> 29) & 1 : Number(Math.hypot(x - w / 2, y - h / 2) < h / 3 !== (x + y) % 9 < 2); }),
  }));
  const dots = async (png: Uint8Array): Promise<{ a: number[]; w: number; h: number }> => { const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); const a: number[] = []; for (let i = 0; i < data.length; i += 4) { if (data[i] + data[i + 1] + data[i + 2]) throw new Error('the ink is not black'); a.push(data[i + 3]); } return { a, w: info.width, h: info.height }; };
  it('gives back each picture point for point, as a PNG of black ink', async () => {
    const lore = learn(list), get = openArt(joinPayload(list.map((m) => ({ ...m, data: pack(m, lore) })), lore).toString('base64'));
    for (const m of list) expect(await dots(get(m.id)!), m.id).toEqual({ a: [...m.a].map((v) => (v * 255) / (2 ** m.planes - 1)), w: m.w, h: m.h });
    expect(get('P9')).toBeUndefined();
    expect(() => openArt(Buffer.from('not a payload').toString('base64'))).toThrow();
  });
  it.skipIf(!existsSync(join(root, '.cache/art.b64')))('as built, holds every picture in the index at its size, within the limit, and as the packer reduced it', async () => {
    const text = readFileSync(join(root, '.cache/art.b64'), 'utf8'), get = openArt(text);
    expect(text.length).toBeLessThan(13.3e6); // the whole page stays below the 16.5 MB of tools/build.ts
    let i = 0;
    for (const p of pics as ArtMeta[]) {
      if (p.of) { expect(get(p.id), `${p.id} is a part of ${p.of}`).toBeUndefined(); expect(get(p.of), p.of).toBeDefined(); continue; }
      const b = Buffer.from(get(p.id)!);
      expect(b.toString('latin1', 1, 4) + b.toString('latin1', 12, 16), p.id).toBe('PNGIHDR');
      expect([b.readUInt32BE(16), b.readUInt32BE(20)], p.id).toEqual([p.w, p.h]);
      const was = join(root, `.cache/art/${p.id}.webp`);
      if (i++ % 23 === 0 && existsSync(was)) expect((await dots(b)).a, p.id).toEqual((await dots(readFileSync(was))).a);
    }
  }, 120_000);
  it('keeps the tone of hatching finer than a pixel', async () => {
    const w = 60, h = 60;
    for (const [tone, near] of [[20, 0], [60, 85], [110, 85], [215, 255]]) { // one row in three can print, or all, or none
      const a = Buffer.from(Array.from({ length: w * h }, (_, i) => tone + (Math.floor(i / w) % 3 === 0 ? 30 : -15)));
      const out = (await quantize({ a, w, h }, 2)).a;
      let sum = 0;
      for (let y = 10; y < 50; y++) for (let x = 10; x < 50; x++) sum += out[y * w + x];
      expect(out.every((v) => v === 0 || v === 255)).toBe(true);
      expect(Math.abs(sum / 1600 - near), `tone ${tone}`).toBeLessThan(12);
    }
  });
});

describe('cache', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  /** A page with a payload of `n` big pictures from the index, on a stubbed browser. */
  async function page() {
    vi.resetModules();
    const size = { w: 500, h: 480, planes: 1 }, blank = learn([]), sheet = pack({ a: new Uint8Array(size.w * size.h), ...size }, blank); // 31 kB each as a PNG, and hardly anything packed
    const text = joinPayload(pics.map((p) => ({ id: p.id, ...size, data: sheet })), blank).toString('base64');
    const node = { textContent: text, remove: vi.fn() }, log = { open: 0, most: 0, revoked: [] as string[], made: 0 };
    vi.stubGlobal('document', { readyState: 'complete', getElementById: (id: string) => (id === 'hs-art' ? node : null) });
    vi.stubGlobal('createImageBitmap', async () => { log.open++; log.most = Math.max(log.most, log.open); return { close: () => { log.open--; } }; });
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${log.made++}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u) => { log.revoked.push(u); });
    return { m: await import('../../src/ui/assets.ts'), log, node };
  }
  const big = pics.filter((p) => p.w * p.h * 4 > 1.4e6);
  const mb = (ids: { w: number; h: number }[]) => ids.reduce((s, p) => s + p.w * p.h * 4, 0) / 1e6;

  it('decodes a picture once, and reads the payload once', async () => {
    const { m, log, node } = await page();
    const [a, b] = await Promise.all([m.art('ART-MON-DIRE-WOLF'), m.art('ART-MON-DIRE-WOLF')]);
    expect(a).toBe(b);
    expect(log.open).toBe(1);
    expect(node.remove).toHaveBeenCalledTimes(1);
    await expect(m.art('ART-NONE')).rejects.toThrow('no picture');
  });
  it('closes the oldest pictures to stay near 64 MB, and never lets those just drawn go below 96 MB', async () => {
    const { m, log } = await page();
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const used = big.slice(0, 80);
    expect(mb(used)).toBeGreaterThan(110);
    for (const p of used) await m.art(p.id); // all in one moment
    expect(mb(used.slice(-log.open))).toBeLessThanOrEqual(96);
    expect(mb(used.slice(-log.open - 1))).toBeGreaterThan(93);
    now = 10_000;
    await m.art(big[80].id);
    expect(mb(big.slice(81 - log.open, 81))).toBeLessThanOrEqual(64);
    const before = log.open;
    await m.art(big[80].id);
    expect(log.open).toBe(before);
  });
  it('decodes a burst four at a time, and goes back to its target after it without another request', async () => {
    const { m, log } = await page();
    let running = 0, most = 0;
    vi.stubGlobal('createImageBitmap', async () => {
      most = Math.max(most, ++running);
      await new Promise((done) => setTimeout(done, 1));
      running--; log.open++;
      return { close: () => { log.open--; } };
    });
    vi.useFakeTimers();
    try {
      const all = Promise.all([...big.slice(0, 60).map((p) => m.art(p.id))]);
      await vi.advanceTimersByTimeAsync(100);
      await all;
      expect(most).toBe(4);
      await vi.advanceTimersByTimeAsync(5000);
      expect(mb(big.slice(60 - log.open, 60))).toBeLessThanOrEqual(64);
      expect(log.open).toBeGreaterThan(20);
    } finally { vi.useRealTimers(); }
  });
  it('gives an empty address until the payload is read, then a stable one, and revokes the oldest', async () => {
    const { m, log } = await page();
    expect(m.artUrl('ART-MON-DIRE-WOLF')).toBe('');
    await vi.waitFor(() => expect(m.artReady.value).toBe(true));
    const url = m.artUrl('ART-MON-DIRE-WOLF');
    expect(url).toBe('blob:0');
    expect(m.artUrl('ART-MON-DIRE-WOLF')).toBe(url);
    expect(m.artUrl('ART-NONE')).toBe('');
    const others = pics.filter((p) => p.id !== 'ART-MON-DIRE-WOLF');
    for (const p of others.slice(0, 380)) m.artUrl(p.id); // 12 MB holds 390 of these, a longer page than the Bestiary
    expect(log.revoked).toEqual([]);
    for (const p of others.slice(380, 395)) m.artUrl(p.id);
    expect(log.revoked[0]).toBe(url);
    expect(m.artUrl('ART-MON-DIRE-WOLF')).not.toBe(url);
  });
  it('says so when the page has no payload', async () => {
    vi.resetModules();
    vi.stubGlobal('document', { readyState: 'complete', getElementById: () => null });
    const m = await import('../../src/ui/assets.ts');
    expect(m.artUrl('ART-MON-DIRE-WOLF')).toBe('');
    await expect(m.art('ART-MON-DIRE-WOLF')).rejects.toThrow('holds no picture');
    expect(m.artReady.value).toBe(false);
  });
});

describe('furniture and fonts', () => {
  it('has the book ornaments as closed shapes inside their boxes', () => {
    for (const name of Object.keys(FURNITURE) as (keyof typeof FURNITURE)[]) {
      const o = ornament(name), [x, y, w, h] = o.box, n = o.ink.match(/-?[\d.]+/g)!.map(Number);
      expect(o.ink.endsWith('Z'), name).toBe(true);
      expect(n.length % 2).toBe(0);
      n.forEach((v, i) => { expect(v, name).toBeGreaterThanOrEqual((i % 2 ? y : x) - 0.01); expect(v, name).toBeLessThanOrEqual((i % 2 ? y + h : x + w) + 0.01); });
    }
  });
  it('can read which characters a font has', () => {
    const sans = charsOf(readFileSync(join(root, '../fonts/variable/SourceSans3[wght].ttf'))), gotisch = charsOf(readFileSync(join(root, '../fonts/static/GrenzeGotisch[wght].ttf')));
    for (const c of '09Az\u00d7\u00bd\u2192\u2713') expect(sans.has(c.codePointAt(0)!), c).toBe(true);
    expect(gotisch.has(0x2192)).toBe(false);
    expect(gotisch.has(0x48)).toBe(true);
  });
});

// The lessons of Learn to Play, on a phone and on a wide screen: whoever does what a lesson says goes on, and a second tap in one place means what the first one meant.
// node tests/e2e/learn.ts [--file=path] [--shots=folder] [--size=390x844]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from 'playwright';
import { launch } from '../../tools/browsers.ts';
import { audit } from './audit.ts';

const args = process.argv.slice(2), opt = (k: string): string | undefined => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3), shots = opt('shots');
const url = pathToFileURL(opt('file') ?? join(import.meta.dirname, '../../dist/heraldry.html')).href;
if (shots) mkdirSync(shots, { recursive: true });
let bad = 0, good = 0, where = '';
const check = (ok: unknown, what: string, more: unknown = ''): void => { if (ok) good++; else { bad++; console.log(`  FAIL ${where}: ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`); } };
type Now = { ask: string | null; n: number; playing: boolean; phase: string; round: number; over: boolean; lesson: string | null };
declare const __hs: any;
interface At { x: number; y: number; seen: boolean }

const b = await launch('chromium');
for (const [width, height] of opt('size') ? [opt('size')!.split('x').map(Number)] : [[390, 844], [1440, 900]]) {
  where = `${width}x${height}`;
  const phone = width < 900, p: Page = await (await b.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 2 : 1, ...(phone ? { hasTouch: true } : {}) })).newPage();
  p.on('pageerror', (e) => check(false, 'an error', `${e.message} ${e.stack?.split('\n').slice(1, 4).join(' ')}`)); p.on('console', (m) => { if (m.type() === 'error') check(false, 'a message in the console', m.text()); });
  p.setDefaultTimeout(15_000); await p.goto(url); await p.waitForSelector('h1');
  let k = 0;
  const shot = async (n: string): Promise<void> => { if (shots) await p.screenshot({ path: join(shots, `${width}-${String(++k).padStart(2, '0')}-${n}.png`) }); };
  const now = (): Promise<Now> => p.evaluate(() => __hs.now()), at = (sq: number): Promise<At> => p.evaluate((q) => __hs.where(q), sq);
  const press = async (x: number, y: number): Promise<void> => { if (phone) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y); await p.waitForTimeout(380); };
  const rest = async (sq: number): Promise<At> => { let a = await at(sq); for (let i = 0, same = 0; i < 60 && same < 4; i++) { await p.waitForTimeout(40); const c = await at(sq); same = c.x === a.x && c.y === a.y ? same + 1 : 0; a = c; } return a; };
  /** Is the map itself, and no panel, at this place? */
  const free = (a: At): Promise<boolean> => p.evaluate(({ x, y, seen }) => seen && document.elementFromPoint(x, y)?.tagName === 'CANVAS', a);
  const reach = (): Promise<{ sq: number; id?: string }[]> => p.evaluate(() => { const a = __hs.asks(); return a.options.filter((o: any) => o.sq !== undefined && !o.no).map((o: any) => ({ sq: o.sq, id: o.id })); });
  const told: Record<string, number> = {}, done = new Set<string>(), tried = new Set<string>();
  await p.locator('.toc', { hasText: 'Learn to Play' }).click(); await p.locator('.btn.main', { hasText: 'Begin' }).click(); await p.waitForSelector('canvas');
  let last = '';
  try {
    for (let i = 0; i < 3000; i++) {
      const n = await now();
      if (n?.over || (n && n.round >= 4)) break;
      if (!n?.lesson && (!n?.ask || n.playing)) { await p.waitForTimeout(50); continue; }
      const l = n.lesson;
      if (l && l !== last) {
        told[l] = (told[l] ?? 0) + 1; last = l; await p.waitForTimeout(350); await shot(`lesson-${l}`);
        check(!done.has(l), 'a lesson that has been followed does not come back', l);
        const fit = await p.locator('.coach').evaluate((e) => ({ is: e.scrollHeight, has: e.clientHeight })); check(!phone || height < 800 || fit.is <= fit.has + 1, `the lesson ${l} stands there whole`, fit);
        if (phone) { const a = await audit(p); check(!a.cut.length && a.wide <= 0, `nothing sticks out under ${l}`, a.cut); }
        const bar = p.locator('.bar'), who = p.locator('.whos .who').first(), seen = async (q: typeof bar): Promise<boolean> => q.evaluate((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && !!document.elementFromPoint(r.x + 20, r.y + r.height / 2)?.closest('.bar, .who'); });
        if (l === 'party' || l === 'ap') check(await seen(who), `the portraits are in sight under ${l}`);
        if (['attack', 'interact', 'shift', 'keep'].includes(l)) check(await seen(bar), `the action bar is in sight under ${l}`);
        if (l === 'end') { const w = await p.evaluate(() => __hs.now().phase); check(w === 'end', 'the end of a round is told once the Monsters have acted', w); }
        if (l === 'ap') { const u = await p.evaluate(() => { const v = __hs.state(), a = __hs.asks(); return { sq: v.units[a.u].sq, row: Math.floor(v.units[a.u].sq / v.map.w) + 1 }; }), a = await rest(u.sq); check(await free(a), 'whoever acts is in view under the lesson about AP', { ...u, a }); }
        if (l === 'wolves') check(n.phase === 'monster', 'the Monster Phase is told when it begins', n.phase);
      }
      if (!l) last = '';
      if (l === 'goal') {
        // The first finding: a tap on the map in the first lesson, and the view never followed again.
        if (phone) {
          await press(105, 392); const back = p.locator('.dock .btn', { hasText: 'Back' });
          // Where the squares are large enough, the tap has chosen an edge.
          if (await back.count()) await back.click(); check((await now()).lesson === 'goal', 'a tap that answers nothing leaves the lesson');
        }
        await p.locator('.coach .btn.main').click(); continue;
      }
      if (n.ask === 'deploy' && !tried.has(`d${n.n}`)) {
        tried.add(`d${n.n}`); const all = await reach(), mid = all[all.length >> 1].sq; await rest(mid); const seen = await Promise.all(all.map((q) => at(q.sq))); check(seen.every((q) => q.seen), 'every square for a Hero is in view', seen.filter((q) => !q.seen).length);
        const off = await at(await p.evaluate(() => { const s = __hs.state(); return s.map.w * (s.map.h >> 1) + 3; })), a0 = await at(mid);
        if (!phone) { await press(off.x, off.y); check(/You cannot place anybody there/.test(await p.locator('.dock').innerText()), 'a square that is not legal says so, under a lesson too'); }
        await press(a0.x, a0.y);
        const picked = (): Promise<string> => p.locator('.dock .prompt .ask').first().innerText().catch(() => ''); if (!/^Square /.test(await picked())) await press(a0.x, a0.y);
        const word = await picked(); check(/^Square /.test(word), 'the square is chosen by the second tap at the latest', word); await shot('placing');
        const was = await p.evaluate(() => __hs.now().n); const c0 = await rest(mid), under = await free(a0); if (under) check((await free(c0)) && Math.hypot(c0.x - a0.x, c0.y - a0.y) < Math.max(14, (await at(mid + (mid % 2 ? -1 : 1))).x - c0.x), 'the square stays under the finger', { a0, c0 }); else check(await free(c0), 'a square that the panel would cover is brought into view', { a0, c0 });
        await press(under ? a0.x : c0.x, under ? a0.y : c0.y); await p.waitForTimeout(300);
        const s = await p.evaluate(({ w }) => { const a = __hs.state(); return { n: __hs.asks()?.n, on: a.units.filter((u: any) => u.side === 0 && u.at === 'in').map((u: any) => u.sq), w, names: a.map.w }; }, { w: was }); check(s.on.includes(mid) && s.n !== was, 'a tap in the same place puts the Hero on the square that was chosen', { ...s, mid });
        if (l) done.add(l); continue;
      }
      if (l === 'party') { await p.locator('.whos .who.legal').first().click(); await p.locator('.dock .btn.main', { hasText: 'Activate' }).click(); done.add(l); continue; }
      if (n.ask === 'act' && (l === 'ap' || (!l && !tried.has(`r${n.round}`) && phone))) {
        tried.add(`r${n.round}`); const w = await p.evaluate(() => { const s = __hs.state(), a = __hs.asks(), u = s.units[a.u]; return { u: u.id, sq: u.sq, w: s.map.w, h: s.map.h, r: u.spd / 2 }; }); await rest(w.sq);
        // Every corner of the reach: the map keeps still under the finger, wherever the panel leaves it.
        let to: number | null = null, spot: At | null = null;
        for (const [dx, dy] of [[-3, -3], [3, -3], [0, -3], [3, 0], [-3, 0], [3, 3], [-3, 3], [0, 3]]) {
          const x = (w.sq % w.w) + dx, y = Math.floor(w.sq / w.w) + dy; if (x < 0 || y < 0 || x >= w.w || y >= w.h) continue;
          const sq = y * w.w + x, a = await rest(sq); if (!(await free(a))) continue;
          await press(a.x, a.y); const go = p.locator('.dock .btn.main', { hasText: /^Go$/ }); if (!(await go.count())) { const e = p.locator('.dock .btn', { hasText: 'Back' }); if (await e.count()) await e.click(); const c = p.locator('dialog[open] button').first(); if (await c.count()) await p.keyboard.press('Escape'); continue; }
          const c = await rest(sq), under = await free(a);
          if (under) check(Math.hypot(c.x - a.x, c.y - a.y) < 2, 'the map keeps still when the panel opens', { sq, a, c }); else check(c.seen, 'a square that the panel would cover is brought into view', { sq, c });
          if (to === null && under) { to = sq; spot = a; }
          await p.locator('.dock .btn', { hasText: 'Back' }).click(); await p.waitForTimeout(350);
        }
        const a = to === null ? null : await rest(to); if (a && (await free(a))) { await press(a.x, a.y); await shot('way'); await press(a.x, a.y); await p.waitForTimeout(500); const is = await p.evaluate((u) => { const x = __hs.state().units[u]; return { sq: x.sq, lost: x.hp }; }, w.u); check(is.sq === to, 'two taps in one place go to that place', { to, is, spot, a }); if (is.sq !== to) { await p.evaluate(() => __hs.auto(1)); continue; } if (l) done.add(l); } else if (l) await p.locator('.coach .btn.main').click();
        continue;
      }
      if (l === 'attack') {
        const foe = await p.evaluate(() => { const o = JSON.parse(__hs.options()).answers.find((a: any) => a.answer.act?.k === 'attack'); const u: number = o?.answer.act.t[0] ?? -1; return u >= 0 ? { u, sq: __hs.state().units[u].sq } : null; });
        if (foe) { const a = await rest(foe.sq); if (await free(a)) { const m = n.n; await press(a.x, a.y); await shot('odds'); const c = await rest(foe.sq); check(Math.hypot(c.x - a.x, c.y - a.y) < 2, 'the enemy stays under the finger', { a, c }); await press(a.x, a.y); await p.waitForTimeout(300); check((await p.evaluate(() => __hs.state().turnNo)) > 0 && (await now()).n !== m, 'a second tap on the enemy attacks', await now()); done.add(l); continue; } }
      }
      if (l === 'shift') { await p.locator('.bar .grp', { hasText: 'Move' }).click(); check(!(await now()).lesson, 'a group of actions opens from under a lesson'); done.add(l); await shot('group'); await p.evaluate(() => __hs.auto(1)); continue; }
      if (l === 'react' || l === 'first') { done.add(l); await p.evaluate(() => __hs.auto(1)); continue; }
      if (l === 'keep') {
        // Off, and on again, from the menu.
        await p.locator('.coach .btn', { hasText: 'Stop the lessons' }).click(); check(!(await now()).lesson, 'the lessons stop');
        const menu = p.locator('.status .btn', { hasText: 'Menu' }); await menu.click(); await shot('menu'); await p.locator('.menu button', { hasText: 'Show the lessons' }).click(); await p.waitForTimeout(400); check((await now()).lesson === 'keep', 'the lessons go on where they stopped', (await now()).lesson ?? 'none');
      }
      if (l) { await p.locator('.coach .btn.main').click(); await p.waitForTimeout(80); continue; }
      if (n.ask === 'setup') {
        await p.waitForTimeout(300); await shot(`ask-${n.ask}`);
        // From the south edge the lessons stand nearest to those who start.
        if (await p.evaluate(() => { const a = __hs.asks(); return a.options.some((o: any) => o.id === 'S') && __hs.decide(JSON.stringify({ n: a.n, pick: ['S'] })) === null; })) { await p.waitForTimeout(60); continue; }
      }
      await p.evaluate(() => __hs.auto(1)); await p.waitForTimeout(60);
    }
  } catch (e) { check(false, 'the story stops', `${(e as Error).message.slice(0, 400)} ${JSON.stringify(await now())}`); await shot('stopped'); }
  { const n = await now(); check(n.over || n.round >= 4, 'the battle goes on to its last round', n); }
  // The robot may walk both Heroes off the map in Round 1. Then nothing more is taught, for the battle runs to its end in one piece.
  const left = await p.evaluate(() => { const s = __hs.state(); return !!s.over && !s.units.some((u: any) => u.side === 0 && u.at === 'in' && u.hp > 0); });
  for (const l of ['goal', 'deploy', 'party', 'ap', ...(left && !told.wolves ? [] : ['wolves']), ...(left && !told.end ? [] : ['end'])]) check(told[l] === 1, `the lesson ${l} came once`, told);
  const o = await p.evaluate(async () => { while (!__hs.now().over && (await __hs.auto(50))); return __hs.state().over?.why; }); await p.waitForTimeout(900); check(/asked you about every Reaction/.test(await p.locator('dialog[open]').innerText().catch(() => '')), 'the report says when later battles ask about Reactions', o); const said = await p.locator('dialog[open]').innerText().catch(() => ''); check(/Casting Check/.test(said) && /Energy used to cast Powers/.test(said) && /Luck Point/.test(said), 'the report names what the next battle adds', said.slice(0, 600)); await p.locator('dialog[open] .arms').last().scrollIntoViewIfNeeded(); await shot('report');
  // The end of the battle: whoever stands at the edge with the satchel hears how to leave, the names on the map hide nobody and no square that may be chosen, and one tap on the Hero is enough.
  try {
    let left = false;
    for (let game = 0; game < 10 && !left; game++) {
      await p.evaluate(() => { location.hash = ''; }); await p.reload(); await p.waitForSelector('h1'); await p.locator('main.title .toc', { hasText: 'Learn to Play' }).click(); await p.locator('.btn.main', { hasText: 'Begin' }).click(); await p.waitForSelector('canvas'); await p.waitForTimeout(400);
      let seen = false;
      for (let i = 0; i < 900 && !left; i++) {
        const n = await now(); if (n?.over) break;
        const c = await p.evaluate(() => {
          const s = __hs.state(), a = __hs.asks(); if (a?.point !== 'act') return null;
          const u = s.units[a.u], w = s.map.w, x = u.sq % w, y = Math.floor(u.sq / w), o = s.objs.find((q: any) => q.x?.primary), has = u.carry.includes(o?.id), rim = Math.min(x, y, w - 1 - x, s.map.h - 1 - y), l = JSON.parse(__hs.options()).answers.map((q: any) => q.answer), end = (q: any): number => q.act.path.at(-1)[0];
          const goal = (sq: number): number => { const X = sq % w, Y = Math.floor(sq / w); return has ? Math.min(X, Y, w - 1 - X, s.map.h - 1 - Y) : Math.max(Math.abs(X - (o.sq % w)), Math.abs(Y - Math.floor(o.sq / w))); };
          const take = !has && o?.held < 0 && l.find((q: any) => q.act?.k === 'interact' && q.act.o === o.id), go = o && (has || o.held < 0) ? l.filter((q: any) => q.act?.k === 'move' && q.act.path.length && !q.act.exit && goal(end(q)) < goal(u.sq)).sort((q: any, r: any) => goal(end(q)) - goal(end(r)))[0] : null;
          return { u: a.u, sq: u.sq, has, rim, ap: u.ap, act: take || go ? JSON.stringify(take || go) : null };
        });
        const edge = !!c?.has && c.rim === 0 && c.ap > 0;
        if (n?.lesson === 'leave' && !n.playing) {
          await p.waitForTimeout(500); await shot('lesson-leave'); check(edge, 'the lesson about leaving comes at the edge', c); seen = true;
          await p.locator('.coach .btn.main').click(); await p.waitForTimeout(400); await shot('way-out');
          if (phone) { check(/stands at the way out/.test(await p.locator('.foot').innerText()), 'after the lesson a line still says how to leave'); }
          const a = await rest(c!.sq); await press(a.x, a.y); await shot('leave-here'); const go = p.locator('.dock .btn.main', { hasText: /^Leave$/ }); check((await go.count()) === 1, 'a tap on the Hero offers to leave');
          await go.click(); await p.waitForFunction(() => __hs.now().over, null, { timeout: 20_000 }).catch(() => {}); left = true; check((await now()).over, 'the battle ends when the satchel is off the map', await now()); break;
        }
        if (n?.lesson) { await p.locator('.coach .btn.main').click(); await p.waitForTimeout(50); continue; }
        if (!n?.ask || n.playing) { const x = p.locator('.dock .btn.main', { hasText: 'Skip' }); if (await x.count()) await x.click({ timeout: 300 }).catch(() => {}); await p.waitForTimeout(30); continue; }
        if (edge && n.ask === 'act') check(seen, 'nobody stands at the edge with the satchel without a word', c);
        if (c?.has && n.ask === 'act' && !seen) { await p.waitForTimeout(300); await shot('carrier'); }
        const no = c?.act && n.ask === 'act' ? await p.evaluate((d) => __hs.decide(d), c.act) : 'none'; if (no) await p.evaluate(() => __hs.auto(1)); await p.waitForTimeout(30);
      }
    }
    check(left, 'the satchel was carried off the map in one of the games');
  } catch (e) { check(false, 'the end of the lesson battle stops', (e as Error).message.slice(0, 400)); await shot('leave-stopped'); }
  // A second game, with every Hero in the thick of it: an enemy is attacked by two taps in one place, and the lesson about Reactions comes.
  let struck = 0, reacted = false, opened = 0;
  for (let game = 0; game < 4 && (struck < 3 || !reacted); game++) {
    await p.evaluate(() => { location.hash = ''; }); await p.reload(); await p.waitForSelector('h1'); await p.locator('main.title .toc', { hasText: 'Learn to Play' }).click(); await p.locator('.btn.main', { hasText: 'Begin' }).click(); await p.waitForSelector('canvas'); await p.waitForTimeout(500);
    for (let i = 0; i < 1500 && (struck < 3 || !reacted); i++) {
      const n = await now(); if (n?.over) break;
      if (n?.lesson) {
        if (n.lesson === 'react' && !reacted) { reacted = true; await p.waitForTimeout(350); await shot('lesson-react'); const fit = await p.locator('.coach').evaluate((e) => ({ is: e.scrollHeight, has: e.clientHeight })); check(!phone || height < 800 || fit.is <= fit.has + 1, 'the lesson react stands there whole', fit); }
        await p.locator('.coach .btn.main').click(); await p.waitForTimeout(60); continue;
      }
      if (!n?.ask || n.playing) { const x = p.locator('.dock .btn.main', { hasText: 'Skip' }); if (await x.count()) await x.click({ timeout: 300 }).catch(() => {}); await p.waitForTimeout(40); continue; }
      if (n.ask !== 'act') { await p.evaluate(() => __hs.auto(1)); await p.waitForTimeout(40); continue; }
      const c = await p.evaluate(() => {
        const s = __hs.state(), a = __hs.asks(), w = s.map.w, me = s.units[a.u], foes = s.units.filter((u: any) => u.at === 'in' && u.hp > 0 && u.side !== 0), far = (q: number): number => Math.min(...foes.map((f: any) => Math.max(Math.abs((q % w) - (f.sq % w)), Math.abs(Math.floor(q / w) - Math.floor(f.sq / w))))), l = JSON.parse(__hs.options()).answers.map((x: any) => x.answer).filter((x: any) => x.act), hit = l.find((x: any) => x.act.k === 'attack' && s.units[x.act.t[0]].hp > 0), foe = hit && s.units.find((f: any) => hit.act.t.includes(f.id));
        const go = l.filter((x: any) => x.act.k === 'move' && far(x.act.path.at(-1)[0]) < far(me.sq)).sort((x: any, y: any) => far(x.act.path.at(-1)[0]) - far(y.act.path.at(-1)[0]))[0];
        return { hit: hit ? JSON.stringify(hit) : null, foe: foe ? { u: foe.id, sq: foe.sq } : null, go: go ? JSON.stringify(go) : null };
      });
      if (c.hit && !c.foe) { check(false, 'the target of an attack is found', c.hit); break; }
      if (c.foe) {
        // On a phone the group that was opened for this attack is closed again when the next choice comes, whoever makes it.
        const lists = phone && !opened; if (lists) { await p.locator('.bar .grp', { hasText: 'Fight' }).click(); await p.waitForTimeout(250); }
        const a = await rest(c.foe.sq); if (await free(a)) {
          await press(a.x, a.y); const cover = !(await free(a)), z = await rest(c.foe.sq); if (!struck) await shot('odds');
          if (cover) { check(z.seen, 'an enemy that the panel would cover is brought into view', z); } else check(Math.hypot(z.x - a.x, z.y - a.y) < 2, 'the enemy stays under the finger', { a, z });
          await press(z.x, z.y); await p.waitForTimeout(200); check((await now())?.n !== n.n, 'a second tap on the enemy attacks', await p.locator('.foot').innerText()); struck++;
          if (lists) { opened++; for (let j = 0; j < 80; j++) { const m = await now(); if (!m || m.over || m.lesson || (m.ask && m.ask !== 'act')) break; if (m.ask === 'act' && m.n !== n.n && !m.playing) { await p.waitForTimeout(80); check(!(await p.locator('.dock.group').count()), 'no group stands open when the next choice comes'); await shot('next-choice'); break; } await p.waitForTimeout(60); } }
          continue;
        }
      }
      const no = await p.evaluate((d) => (d ? __hs.decide(d) : __hs.auto(1, 0).then(() => null)), c.hit ?? c.go); if (no) await p.evaluate(() => __hs.auto(1)); await p.waitForTimeout(40);
    }
  }
  check(struck > 0, 'an enemy was attacked by taps', struck); check(reacted, 'the lesson about Reactions came');
  // The next battle: a Power with three damage instances says after each tap how far it is, and the points of INT are shared out in a few words.
  try {
    const begin = async (seed: number): Promise<void> => { await p.evaluate((seed) => __hs.start({ scenario: 'scn.basic-1', size: 3, seed, variants: ['auto-setup'], parties: [{ ids: ['hero.basic.graveglass', 'hero.basic.ironscar', 'hero.basic.oathscale'] }] }), seed); await p.waitForSelector('canvas'); };
    // Whether they ever have a target depends on how the rivals play, so another battle is dealt when one ends without.
    await begin(7);
    let power = false, seed = 7; const spell = p.locator('.action:not(.no)', { hasText: 'Arcane Salvo' });
    for (let i = 0; i < 1600 && !power; i++) {
      const his = await p.evaluate(async () => { const a = __hs.asks(), s = __hs.state(); if (a?.point === 'act' && a.side === 0 && s.units[a.u].name === 'Graveglass' && s.units[a.u].ap >= 2) return true; await __hs.auto(1); return false; });
      if (his) { await p.waitForFunction(() => { const n = __hs.now(); return n.ask === 'act' && !n.playing; }); await p.waitForTimeout(200); if (phone || !(await spell.count())) await p.locator('.bar .grp', { hasText: 'Powers' }).click(); await p.waitForTimeout(150); if (await spell.count()) power = true; else await p.evaluate(() => __hs.auto(1)); }
      if ((await now())?.over) { if (++seed > 12) break; await begin(seed); }
    }
    if (!power) check(false, 'Graveglass can cast Arcane Salvo');
    else {
      await spell.click(); await p.waitForTimeout(300); await shot('salvo-0');
      const line = (): Promise<string> => p.locator('.so-far').innerText(), foes = p.locator('.choosing .target:not(.no)'), many = await foes.count(), go = p.locator('.dock .btn.main');
      const name = async (k: number): Promise<void> => { if (many) await foes.nth(k % many).click(); else if (k < 2) await go.click(); await p.waitForTimeout(150); };
      const l0 = await line(); await name(0); const l1 = await line(); await shot('salvo-1'); await name(1); const l2 = await line(); await shot('salvo-2'); check(await p.locator('.so-far').evaluate((e) => e.getBoundingClientRect().left >= 0 && [...document.querySelectorAll('.give')].every((d) => d.scrollLeft === 0)), 'the words are not drawn aside by the row of targets'); await name(0); if (many) await p.waitForTimeout(100); const l3 = await line(); await shot('salvo-3');
      check(/1 of 3/.test(l0) && new Set([l0, l1, l2, l3]).size === 4 && /^3 of 3: /.test(l3), 'each tap of three says how many are named, and whom', [l0, l1, l2, l3]);
      await p.locator('.dock .btn', { hasText: 'Back' }).click(); check(/^2 of 3: /.test(await line()), 'Back takes one of them away', await line()); await name(0);
      await go.click(); let title = '';
      for (let j = 0; j < 400 && !title; j++) { const n = await now(); if (!n || n.over) break; title = await p.evaluate(() => (/: share out/.test(__hs.asks()?.title ?? '') ? __hs.asks().title : '')); if (title && (n.playing || !n.ask)) title = ''; if (!title) { if (n.ask && !n.playing) { if (n.ask === 'act') break; await p.evaluate(() => { const a = __hs.asks(); if (a && __hs.decide(JSON.stringify({ n: a.n, pick: ['no'] }))) void __hs.auto(1); }); } await p.waitForTimeout(50); } }
      if (title) { await p.waitForTimeout(350); await shot('share'); const t = await p.locator('.dock').innerText(), all = await p.locator('.dock .option').count(); check(/damage instances/.test(t) && /Choose for me/.test(t) && all <= 4, 'the points are shared out in a few answers, with a word about them', { t, all }); const more = p.locator('.dock .btn', { hasText: 'more ways' }); if (await more.count()) { await more.click(); check((await p.locator('.dock .option').count()) > 4, 'every way is one tap away'); } const m = (await now()).n; await p.locator('.dock .btn', { hasText: 'Choose for me' }).click(); await p.waitForTimeout(400); check((await now()).n !== m, 'Choose for me shares them out'); } else console.log(`  ${where}: the Casting Check failed, and nothing was shared out`);
    }
  } catch (e) { check(false, 'the Power with three damage instances stops', (e as Error).message.slice(0, 400)); await shot('salvo-stopped'); }
  console.log(`  ${where}: ${JSON.stringify(told)}, ${struck} attacks by taps`); await p.context().close();
}
await b.close();
console.log(bad ? `${bad} of ${good + bad} checks failed.` : `All ${good} checks passed.`);
process.exit(bad ? 1 : 0);

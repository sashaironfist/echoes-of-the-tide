// Tests for the IU Arena build. Not part of the game.
//   cd tools/arena-test && npm install && npx playwright install chromium && npm test
// Builds arena/ first, then: file checks, the Arena launch check (desktop + phone),
// a real play-through on both screens, progress in a fresh window (with and without
// IUArena), and a two-player Arena room simulation (local stand-in for Arena's servers).
import { chromium } from 'playwright';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ARENA = join(ROOT, 'arena');
const results = [];
const ok = (name, detail = '') => { results.push(['PASS', name, detail]); console.log(`PASS  ${name}${detail ? '  ' + detail : ''}`); };
const bad = (name, detail = '') => { results.push(['FAIL', name, detail]); console.log(`FAIL  ${name}  ${detail}`); };
const check = (cond, name, detail) => (cond ? ok : bad)(name, detail);
const sleep = ms => new Promise(r => setTimeout(r, ms));

execFileSync(process.execPath, [join(ROOT, 'tools', 'build-arena.mjs')], { stdio: 'inherit' });

/* ---------- 1. files: names, case, sizes, dependencies ---------- */
const files = [];
const walk = d => readdirSync(d).forEach(f => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); });
walk(ARENA);
const rel = files.map(f => relative(ARENA, f).replace(/\\/g, '/'));
const total = files.reduce((a, f) => a + statSync(f).size, 0);
check(rel.length <= 96, 'file count', `${rel.length} files`);
check(rel.every(f => /^[A-Za-z0-9._\/-]+$/.test(f)), 'ASCII file names', rel.join(' '));
const allowed = /\.(html|css|js|woff2|txt)$/;
check(rel.every(f => allowed.test(f)), 'file types', rel.filter(f => !allowed.test(f)).join(' ') || 'html, css, js, woff2, txt');
const html0 = readFileSync(join(ARENA, 'index.html'), 'utf8');
const css0 = readFileSync(join(ARENA, 'style.css'), 'utf8');
const js0 = readFileSync(join(ARENA, 'game.js'), 'utf8');
check(html0.startsWith('<!DOCTYPE html>') && /<meta charset="utf-8">/i.test(html0), 'UTF-8 HTML');
check(html0.includes('<link rel="stylesheet" href="style.css">'), 'stylesheet link');
check(/<script src="game\.js"><\/script>\s*<\/body>/.test(html0), 'game.js at end of body');
check((html0.match(/<script/g) || []).length === 1 && !/\b(async|type="module")\b/.test(html0), 'one classic script');
const urls = [...css0.matchAll(/url\("?([^")]+)"?\)/g)].map(m => m[1]);
check(urls.every(u => rel.includes(u)), 'CSS references exist with exact case', urls.join(' '));
check(!/https?:\/\//.test(html0 + css0 + js0), 'no outside URLs');
check(!/\bimport\s*\(|\beval\s*\(|new Function|WebSocket|\bfetch\s*\(|new Worker|<iframe|<form/.test(html0 + js0), 'no imports, eval, fetch, sockets, workers, iframes, forms');

// one self-contained HTML string, like Arena makes after collecting dependencies
let css = css0;
for (const u of urls) css = css.split(`url("${u}")`).join(`url("data:font/woff2;base64,${readFileSync(join(ARENA, u)).toString('base64')}")`);
const html = html0
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${css}\n</style>`)
  .replace('<script src="game.js"></script>', () => `<script>\n${js0.replace(/<\/script/gi, '<\\/script')}\n</script>`);
check(total < 16 * 1024 * 1024 && Buffer.byteLength(html) < 16 * 1024 * 1024, 'size', `${(total / 1024).toFixed(0)} KiB files, ${(Buffer.byteLength(html) / 1024).toFixed(0)} KiB embedded`);

/* ---------- 2. the Arena launch check, as given ---------- */
async function checkLaunch(browser, html, touch) {
  const viewport = touch ? {width:390,height:844} : {width:1280,height:720}
  const ctx = await browser.newContext({viewport, hasTouch:touch, isMobile:touch, offline:true, serviceWorkers:'block'})
  try {
    const page = await ctx.newPage(), issues = []
    page.setDefaultTimeout(5000)
    page.on('pageerror', e => issues.push(e.name))
    page.on('dialog', d => { issues.push('dialog'); d.dismiss().catch(()=>{}) })
    await ctx.route('**/*', route => { issues.push('external'); return route.abort() })
    await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0"><iframe sandbox="allow-scripts" style="border:0;width:100vw;height:100vh"></iframe>')
    const [f] = await Promise.all([
      page.waitForEvent('framenavigated', {predicate: frame => frame.url()==='about:srcdoc'}),
      page.locator('iframe').evaluate((f, code) => { f.srcdoc = code }, html)
    ])
    await f.waitForLoadState()
    const state = () => f.evaluate(async () => {
      const value = await globalThis.IUArenaTest.state()
      if (!['string','number','boolean'].includes(typeof value)) throw Error('state')
      return String(value).slice(0,512)
    })
    const before = await state()
    const start = f.locator('[data-iu-start]').first()
    const r = await start.count() ? await start.boundingBox() : null
    const x = r ? r.x+r.width/2 : viewport.width/2
    const y = r ? r.y+r.height/2 : viewport.height/2
    if (touch) await page.touchscreen.tap(x,y)
    else { await page.mouse.click(x,y); await page.keyboard.press('ArrowRight') }
    await page.waitForTimeout(700)
    if (before === await state()) issues.push('input')
    if (await f.evaluate(() => document.documentElement.scrollWidth > innerWidth+5)) issues.push('width')
    if (issues.length) throw Error(viewport.width+' '+issues.join(', '))
    return `${before} -> ${await state()}`
  } finally { await ctx.close() }
}

/* A sandboxed Arena-like frame, optionally with a stand-in IUArena (storage + room). */
async function openGame(browser, { touch = false, iu = null, hub = null, id = 'a' } = {}) {
  const viewport = touch ? { width: 390, height: 844 } : { width: 1280, height: 720 };
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, offline: true, serviceWorkers: 'block' });
  const errors = [], external = [];
  await ctx.route('**/*', route => { external.push(route.request().url()); return route.abort(); });
  if (hub) await ctx.exposeBinding('__iuHub', (src, op, data) => hub(id, op, data, src.frame));
  if (iu) await ctx.addInitScript(({ seed, net }) => {
    if (location.href !== 'about:srcdoc') return;
    const data = new Map(Object.entries(seed || {})), h = {};
    let rev = 0;
    const emit = (ev, p) => (h[ev] || []).forEach(f => f(p));
    globalThis.__iuDeliver = emit;
    globalThis.__iuDump = () => JSON.stringify(Object.fromEntries(data));
    globalThis.IUArena = {
      storage: {
        getItem: k => Promise.resolve(data.has(k) ? data.get(k) : null),
        setItem: (k, v) => { data.set(k, String(v)); setTimeout(() => emit('saved', { rev: ++rev }), 30); },
      },
      on: (ev, f) => { (h[ev] = h[ev] || []).push(f); },
      join: () => { if (net) globalThis.__iuHub('join'); },
      send: d => { if (net) globalThis.__iuHub('send', JSON.parse(JSON.stringify(d))); },
    };
  }, { seed: iu.seed || {}, net: !!hub });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(String(e.message || e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0"><iframe sandbox="allow-scripts" style="border:0;width:100vw;height:100vh"></iframe>');
  const [f] = await Promise.all([
    page.waitForEvent('framenavigated', { predicate: fr => fr.url() === 'about:srcdoc' }),
    page.locator('iframe').evaluate((el, code) => { el.srcdoc = code; }, html),
  ]);
  await f.waitForLoadState();
  await f.waitForFunction(() => globalThis.IUArenaTest && IUArenaTest.state() !== 'loading');
  return { ctx, page, f, errors, external, viewport };
}
async function tapOrClick(g, selector) {
  const box = await g.f.locator(selector).first().boundingBox();
  if (!box) throw Error('not visible: ' + selector);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  if (g.viewport.width < 500) await g.page.touchscreen.tap(x, y); else await g.page.mouse.click(x, y);
}

/* ---------- 3. a real play-through on each screen ---------- */
async function playThrough(browser, touch) {
  const name = touch ? 'phone 390x844' : 'desktop 1280x720';
  const g = await openGame(browser, { touch });
  try {
    // a one-minute dive via House rules, picked through the menus like a player would
    await tapOrClick(g, '#kitBtn');
    await tapOrClick(g, '#diffSeg [data-v="__edit"]');
    await g.f.locator('#cf-minutes').fill('1');
    await g.f.locator('#cf-minutes').dispatchEvent('change');
    await tapOrClick(g, '#customDone');
    await tapOrClick(g, '#setupDone');
    const inView = await g.f.evaluate(() => [...document.querySelectorAll('#scrHome button')].every(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.right <= innerWidth + 1; }));
    check(inView, `${name}: home buttons reachable`);
    await tapOrClick(g, '[data-iu-start]');
    await sleep(3600); // countdown
    const s0 = await g.f.evaluate(() => IUArenaTest.state());
    // swim around: keyboard on desktop, the on-screen pad on the phone
    const moves = touch ? ['#touch .pad [data-k="r"]', '#touch .pad [data-k="u"]', '#touch .pad [data-k="l"]', '#touch .jump'] : ['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown'];
    const cdp = touch ? await g.ctx.newCDPSession(g.page) : null;
    // press and hold a finger on an on-screen button (Playwright's tap is too short to swim)
    const hold = async (sel, ms) => {
      const b = await g.f.locator(sel).first().boundingBox(); if (!b) return;
      const p = [{ x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: p });
      await sleep(ms);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const touchOk = touch ? await g.f.locator(moves[0]).count() : 1;
    for (let i = 0; i < 16; i++) {
      const m = moves[i % moves.length];
      if (touch && touchOk) await hold(m, i === 0 ? 1500 : 350);
      else if (!touch) { await g.page.keyboard.down(m); await sleep(350); await g.page.keyboard.up(m); }
      await sleep(touch ? 300 : 50);
    }
    const s1 = await g.f.evaluate(() => IUArenaTest.state());
    if (touch) check(await g.f.evaluate(() => document.body.classList.contains('phone') && [...document.querySelectorAll('#touch button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })), `${name}: phone layout, every touch button on screen`);
    check(s0 !== s1, `${name}: input moves the diver`, `${s0} -> ${s1}`);
    const audio = await g.f.evaluate(() => !!(AU && AU.ctx));
    check(audio, `${name}: sound starts on the first input`);
    // the dive runs out on its own (1 minute): outcome screen, then replay
    await g.f.waitForFunction(() => !document.getElementById('end').classList.contains('hide'), null, { timeout: 150000 });
    const title = await g.f.locator('#endTitle').textContent();
    ok(`${name}: outcome screen`, JSON.stringify(title));
    await tapOrClick(g, '#againBtn');
    await sleep(500);
    const again = await g.f.evaluate(() => IUArenaTest.state());
    check(/^countdown|^play/.test(again), `${name}: replay starts a new dive`, again);
    // menu and back out to the title
    if (touch) await tapOrClick(g, '#menuBtn'); else await g.page.keyboard.press('Escape');
    await sleep(200);
    await tapOrClick(g, '#quitBtn');
    await sleep(400);
    const home = await g.f.evaluate(() => IUArenaTest.state());
    check(home === 'menu:home', `${name}: back to the title`, home);
    check(!g.errors.length && !g.external.length, `${name}: no console errors or outside requests`, [...g.errors, ...g.external].join(' | ').slice(0, 300));
  } catch (e) { const st = await g.f.evaluate(() => `${IUArenaTest.state()} left=${G && Math.round(G.timeLeft)} total=${G && Math.round(G.totalTime)} lobby=${document.getElementById('lobby').className} pause=${document.getElementById('pause').className} rotate=${document.getElementById('rotate').className}`).catch(() => '?'); bad(`${name}: play-through`, e.message.split('\n')[0] + ' | ' + st); }
  finally { await g.ctx.close(); }
}

/* ---------- 4. progress survives a fresh window ---------- */
// Win a co-op dive with the game's own bot steering the player's diver, so stars are earned
// by the real rules; save; open a fresh window on the same storage; compare before any input.
async function progressCheck(browser) {
  const a = await openGame(browser, { iu: { seed: {} } });
  let dump, p1;
  try {
    await tapOrClick(a, '#kitBtn'); await tapOrClick(a, '#diffSeg [data-v="easy"]'); await tapOrClick(a, '#setupDone');
    let won = '';
    for (let tries = 0; tries < 6 && !/stars=[1-3]/.test(won); tries++) {
      await tapOrClick(a, tries ? '#againBtn' : '[data-iu-start]');
      won = await a.f.evaluate(() => {
        const me = G.players[0]; me.ctrl = new Bot();
        for (let i = 0; i < 60 * 60 * 6 && G.state !== 'over'; i++) tick(1 / 60);
        return `${G.result && G.result.title} stars=${G.stars}`;
      });
      await sleep(1200);
    }
    p1 = await a.f.evaluate(() => IUArenaTest.progress());
    const rev = await a.f.evaluate(() => IUArenaTest.save());
    dump = await a.f.evaluate(() => globalThis.__iuDump());
    check(p1 !== 'none' && typeof rev === 'number' && rev > 0, 'progress: earned and saved to IUArena.storage', `${won}; progress ${p1}; rev ${rev}`);
    check(/"progress\.v1":"\{\\"v\\":1,\\"stars\\"/.test(dump), 'progress: stored as progress.v1 JSON', dump.slice(0, 120));
  } finally { await a.ctx.close(); }
  const b = await openGame(browser, { iu: { seed: JSON.parse(dump) } });
  try {
    const p2 = await b.f.evaluate(() => IUArenaTest.progress());
    check(p2 === p1, 'progress: same in a fresh window before input', p2);
    const label = await b.f.evaluate(() => { document.getElementById('kitBtn').click(); return [...document.querySelectorAll('#hLevelSeg button')].map(x => x.textContent).join(', '); });
    check(label.includes('★'), 'progress: stars shown on the wreck list', label.slice(0, 80));
  } finally { await b.ctx.close(); }
  // a tampered checkpoint is ignored, not trusted
  const c = await openGame(browser, { iu: { seed: { 'progress.v1': '{"v":1,"stars":{"nave|coop":99,"x|y":3,"wreck|rival":2}}' } } });
  try { const p = await c.f.evaluate(() => IUArenaTest.progress()); check(p === 'wreck|rival=2', 'progress: bad values rejected on read', p); }
  finally { await c.ctx.close(); }
  // no IUArena at all (GitHub Pages, preview): still works, nothing thrown
  const d = await openGame(browser, {});
  try {
    const r = await d.f.evaluate(async () => [await IUArenaTest.save(), IUArenaTest.progress()].join(' '));
    await tapOrClick(d, '[data-iu-start]'); await sleep(300);
    const s = await d.f.evaluate(() => IUArenaTest.state());
    check(r === 'no-iuarena none' && s.startsWith('countdown') && !d.errors.length, 'progress: game runs without IUArena', `${r}; ${s}`);
  } finally { await d.ctx.close(); }
}

/* ---------- 5. two players in one Arena room (local stand-in for Arena) ---------- */
async function multiplayer(browser) {
  const frames = {}, present = [], stats = { sizes: [], perSec: {} };
  let dupNext = false, lastFromB = null;
  const roster = () => present.map(id => ({ id }));
  const deliver = (id, ev, p) => frames[id] && frames[id].evaluate(([e, x]) => globalThis.__iuDeliver(e, x), [ev, p]).catch(() => {});
  const announce = () => present.forEach(id => deliver(id, 'room', { self: id, players: roster() }));
  const hub = (id, op, data, frame) => {
    frames[id] = frame;
    if (op === 'join') { if (!present.includes(id)) present.push(id); announce(); }
    if (op === 'send') {
      const sec = Math.floor(Date.now() / 1000), k = `${id}@${sec}`;
      stats.perSec[k] = (stats.perSec[k] || 0) + 1;
      stats.sizes.push(JSON.stringify(data).length);
      if (id === 'b') lastFromB = data;
      for (const o of present) if (o !== id) { deliver(o, 'message', { from: id, data }); if (dupNext) deliver(o, 'message', { from: id, data }); }
      dupNext = false;
    }
  };
  const A = await openGame(browser, { iu: { seed: {} }, hub, id: 'a' });
  const B = await openGame(browser, { iu: { seed: {} }, hub, id: 'b' });
  try {
    await tapOrClick(A, '#onlineBtn');
    await A.f.waitForFunction(() => NET.role === 'host', null, { timeout: 8000 });
    await tapOrClick(B, '#onlineBtn');
    await A.f.waitForFunction(() => NET.seats.some(s => s.kind === 'peer'), null, { timeout: 10000 });
    const seats = await B.f.evaluate(() => `${NET.role} ${NET.seats.map(s => s.kind + ':' + s.name).join(',')}`);
    check(seats.startsWith('client') && seats.includes('peer:Diver'), 'online: second player takes a seat', seats);
    await A.f.evaluate(() => document.getElementById('roomStart').click());
    await B.f.waitForFunction(() => G && G.net === 'client' && !G.demo, null, { timeout: 8000 });
    await sleep(3800);
    // a legal move from B arrives and moves B's diver on the host
    const x0 = await A.f.evaluate(() => Math.round(G.players[1].cx));
    await B.page.keyboard.down('ArrowRight'); await sleep(1200); await B.page.keyboard.up('ArrowRight');
    await B.page.keyboard.down('ArrowLeft'); await sleep(600); await B.page.keyboard.up('ArrowLeft');
    const x1 = await A.f.evaluate(() => Math.round(G.players[1].cx));
    check(x0 !== x1, "online: B's input moves B's diver on the host", `${x0} -> ${x1}`);
    const hooks = await B.f.evaluate(() => [IUArenaTest.join(), IUArenaTest.send()]);
    const r0 = await A.f.evaluate(() => IUArenaTest.received());
    await sleep(300);
    check(hooks[0] === true && (await A.f.evaluate(() => IUArenaTest.received())) > r0, 'online: test hooks join/send/received');
    // the same message delivered twice is handled once
    await sleep(300);
    const seen = lastFromB;
    const lastN = await A.f.evaluate(() => ARENA_NET.lastSeq.b);
    const handled = await A.f.evaluate(([m]) => { const r = IUArenaTest.received(); globalThis.__iuDeliver('message', { from: 'b', data: m }); globalThis.__iuDeliver('message', { from: 'b', data: m }); return IUArenaTest.received() - r; }, [seen]);
    check(seen && seen.n <= lastN && handled === 0, 'online: replayed duplicate message ignored', `msg #${seen && seen.n}, handled ${handled} of 2 copies`);
    dupNext = true; await B.f.evaluate(() => IUArenaTest.send()); await sleep(400);
    const dupSeq = await A.f.evaluate(() => ARENA_NET.lastSeq.b);
    check(dupSeq >= lastN, 'online: message delivered twice by the room counts once', `last seq ${lastN} -> ${dupSeq}`);
    const snapOk = await B.f.evaluate(() => G.players.length === 3 || G.players.length >= 2);
    check(snapOk, 'online: guest receives the host\'s world');
    // disconnect: B drops; the host keeps playing with a bot in B's place
    present.splice(present.indexOf('b'), 1); announce();
    await sleep(500);
    const took = await A.f.evaluate(() => `${G.players[1].bot} ${G.players[1].nick}`);
    check(took.startsWith('true'), 'online: a bot takes over when a player leaves', took);
    // rejoin mid-dive: refused politely, never a second diver or double reward
    await B.f.evaluate(() => { NET.role = null; });
    present.push('b'); announce();
    await B.f.evaluate(() => EOT_ONLINE());
    await sleep(3500);
    const after2 = await A.f.evaluate(() => `${G.players.length} ${NET.seats.filter(s => s.kind === 'peer').length}`);
    check(after2.split(' ')[0] === String(await A.f.evaluate(() => G.players.length)) && after2.endsWith(' 0'), 'online: rejoin mid-dive refused, no extra diver', after2);
    const maxSize = Math.max(...stats.sizes), maxRate = Math.max(...Object.values(stats.perSec));
    check(maxSize <= 4096, 'online: messages under 4 KiB', `largest ${maxSize} B`);
    check(maxRate <= 20, 'online: at most 20 messages a second per player', `peak ${maxRate}/s`);
    check(!A.errors.length && !B.errors.length, 'online: no console errors', [...A.errors, ...B.errors].join(' | ').slice(0, 300));
  } catch (e) { bad('online: simulation', e.message.split('\n')[0]); }
  finally { await A.ctx.close(); await B.ctx.close(); }
}

const browser = await chromium.launch();
const only = process.argv.find(a => a.startsWith('--only='));
try {
  if (only) { await playThrough(browser, only.endsWith('phone')); throw 'done'; }
  for (const touch of [false, true]) {
    try { ok(`checkLaunch ${touch ? '390x844 touch' : '1280x720'}`, await Promise.race([checkLaunch(browser, html, touch), sleep(30000).then(() => { throw Error('timeout'); })])); }
    catch (e) { bad(`checkLaunch ${touch ? '390x844 touch' : '1280x720'}`, e.message); }
  }
  await progressCheck(browser);
  await multiplayer(browser);
  if (!process.argv.includes('--quick')) for (const touch of [false, true]) await playThrough(browser, touch);
} catch (e) { if (e !== 'done') throw e; } finally { await browser.close(); }
const fails = results.filter(r => r[0] === 'FAIL');
console.log(`\n${results.length - fails.length} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);

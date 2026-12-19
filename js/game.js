/* Echoes of the Tide — world simulation: tide, water, divers, pearls, gadgets. */
'use strict';

let G = null; // the running match (or the attract-mode demo behind the lobby)

/* ---------- grid queries ---------- */
function tAt(c, r) {
  const lv = G.lv;
  if (c < 0 || c >= lv.W || r < 0 || r >= lv.H) return TILE.ROCK;
  return lv.tile[r * lv.W + c];
}
function solidAt(c, r) {
  const t = tAt(c, r);
  if (t === TILE.ROCK) return true;
  if (t === TILE.GATE) return !G.chan[G.lv.gateCh[r * G.lv.W + c]];
  return false;
}
// Ledges, and the top rung of a ladder, hold you up from above only.
function isOneway(c, r) {
  const t = tAt(c, r);
  return t === TILE.LEDGE || (t === TILE.LADDER && tAt(c, r - 1) !== TILE.LADDER);
}
function colAt(x) { return clamp(fl(x / T), 0, G.lv.W - 1); }
function levelY(L) { return (G.lv.H - L * CFG.tierRows) * T; }
function clearLine(g, x0, y0, x1, y1) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 8);
  for (let i = 1; i < n; i++) {
    const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n;
    if (solidAt(fl(x / T), fl(y / T))) return false;
  }
  return true;
}

/* Axis-separated tile collision for any box {x,y,w,h}. */
function moveBody(b, dx, dy, oneway) {
  let hx = false, hy = false, ground = false;
  if (dx) {
    b.x += dx;
    const r0 = fl(b.y / T), r1 = fl((b.y + b.h - 0.01) / T);
    if (dx > 0) {
      const c = fl((b.x + b.w - 0.01) / T);
      for (let r = r0; r <= r1; r++) if (solidAt(c, r)) { b.x = c * T - b.w; hx = true; break; }
    } else {
      const c = fl(b.x / T);
      for (let r = r0; r <= r1; r++) if (solidAt(c, r)) { b.x = (c + 1) * T; hx = true; break; }
    }
  }
  if (dy) {
    const prevBot = b.y + b.h;
    b.y += dy;
    const c0 = fl(b.x / T), c1 = fl((b.x + b.w - 0.01) / T);
    if (dy > 0) {
      const r = fl((b.y + b.h - 0.01) / T);
      for (let c = c0; c <= c1; c++) {
        if (solidAt(c, r) || (oneway && isOneway(c, r) && prevBot <= r * T + 0.5)) { b.y = r * T - b.h; hy = true; ground = true; break; }
      }
    } else {
      const r = fl(b.y / T);
      for (let c = c0; c <= c1; c++) if (solidAt(c, r)) { b.y = (r + 1) * T; hy = true; break; }
    }
  }
  return { hx, hy, ground };
}
const overlap = (a, b, m = 0) => a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.h + m && a.y + a.h + m > b.y;

/* ---------- match setup ---------- */
class Diver {
  constructor(i, slot, spawn) {
    this.i = i; this.name = `P${i + 1}`; this.color = COLORS[i];
    this.roleId = slot.role; this.role = ROLES[slot.role] || Object.values(ROLES)[0];
    this.src = slot.src; this.ctrl = makeCtrl(slot.src);
    this.bot = slot.src === 'bot' || slot.kind === 'bot';
    this.local = !this.bot && slot.src !== 'view' && !slot.src.startsWith('remote:'); // a human on this device
    this.nick = slot.name || ''; this.peer = slot.peer || null;
    this.w = 14; this.h = 20;
    this.spawn = { x: spawn.c * T + (T - this.w) / 2, y: (spawn.r + 1) * T - this.h };
    this.banked = 0; this.grabbed = 0; this.rescues = 0;
    this.uses = CFG.gadgetUses > 0 ? CFG.gadgetUses : -1; // -1 = unlimited
    this.reset();
  }
  reset() {
    Object.assign(this, {
      x: this.spawn.x, y: this.spawn.y, vx: 0, vy: 0, face: this.spawn.x < G.lv.W * T / 2 ? 1 : -1,
      onGround: false, inWater: false, headUnder: false, climbing: false, coyote: 0,
      o2: CFG.o2Max, carry: 0, stranded: false, strandT: 0, cd: 0, bumpCd: 0, stun: 0, dropT: 0,
      tug: null, jet: 0, jdx: 0, jdy: 0, actPrev: false, anim: Math.random() * 9, bubbleT: 0, lowT: 0,
      ctx: { k: 'gadget' }, inp: { x: 0, y: 0, act: false }, goalKind: null,
      power: null, boots: false, fallV: 0, lowSec: 0, downPrev: false,
    });
  }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
}

/* opts.net: 'host' | 'client' for online matches (see net.js). */
function newMatch(settings, demo, opts = {}) {
  applyDifficulty(settings.diff); // presets/custom rules for this match (see config.js)
  const def = LEVELS.find(l => l.id === settings.level) || LEVELS[0];
  const lv = buildLevel(def);
  const g = G = {
    lv, settings, demo, mode: MODES[settings.mode] || MODES.coop,
    time: 0, timeLeft: ((settings.diff && settings.diff.minutes) || settings.minutes) * 60,
    level: lv.startLevel, tideDir: 1, tideT: CFG.tideInterval,
    chan: { ...(def.channels || {}) },
    surf: new Float32Array(lv.W), zones: [], hooks: [], pearls: [], parts: [], texts: [], bells: [],
    players: [], teamBank: 0, state: 'countdown', countdown: demo ? 0.01 : 3.2, lastCount: 4,
    result: null, banner: null, restartT: 0,
    net: opts.net || null, netEv: opts.net === 'host' ? [] : null, me: null,
  };
  g.surf.fill(levelY(g.level));
  const mode = g.mode, size = mode.teams ? clamp(settings.teamSize | 0, 1, 3) : 0;
  const slots = size ? fillTeams(settings.slots, size) : settings.slots.filter(s => s.src !== 'off');
  // Spawns are mirrored: the left half's go to team 0 (and P1), the right half's to team 1.
  const half = lv.W / 2, left = lv.spawns.filter(s => s.c < half), right = lv.spawns.filter(s => s.c >= half);
  slots.forEach((s, i) => {
    const team = size ? i % 2 : -1, k = size ? fl(i / 2) : i;
    const spawn = size ? (team ? right : left)[k % 2] : lv.spawns[i % lv.spawns.length];
    const p = new Diver(i, demo ? { ...s, src: 'bot' } : s, spawn);
    p.team = team; if (size) p.color = COLORS[team ? [2, 4, 1][k] : [0, 5, 3][k]];
    g.players.push(p);
  });
  g.teamSize = size; g.teamScore = [0, 0];
  g.totalTime = g.timeLeft; g.strands = 0;
  g.chests = []; g.chestT = 18; g.airBubbles = []; g.bubbleT = 4; g.event = null; g.eventT = rnd(30, 40);
  g.pearlMax = CFG.pearlMax(g.players.length); g.pearlT = CFG.pearlInterval;
  if (g.net !== 'client') for (let i = 0; i < Math.ceil(g.pearlMax / 2); i++) spawnRandomPearl(g); // start sparse, fill over time
  g.mode.setup(g);
  // Rising flood (optional): the water creeps up on top of the tide, reaching the
  // top of the dungeon at time-up when floodScale is 1.
  g.flood = 0;
  g.floodRate = settings.flood ? (levelY(lv.startLevel) - T) / Math.max(30, g.timeLeft) * CFG.floodScale : 0;
  placeCreatures(g);
  placeFloats(g);
  renderStatic(lv);
  return g;
}

/* ---------- pearls ---------- */
function spawnPearl(g, s) {
  const e = { x: s.c * T + T / 2, y: s.r * T + T / 2, hy: s.r * T + T / 2, vx: 0, vy: 0, spot: s, loose: false, reel: null, ph: Math.random() };
  s.pearl = e; g.pearls.push(e);
}
/* New pearls favour deeper spots: the deeper the dive, the likelier the echo. */
function spawnRandomPearl(g) {
  const free = g.lv.spots.filter(s => !s.pearl);
  if (!free.length) return;
  let sum = 0; for (const s of free) sum += s.r;
  let k = Math.random() * sum;
  for (const s of free) if ((k -= s.r) <= 0) { spawnPearl(g, s); return; }
  spawnPearl(g, free[free.length - 1]);
}
function loosePearl(g, x, y, vx, vy) {
  g.pearls.push({ x, y, hy: y, vx, vy, spot: null, loose: true, reel: null, ph: Math.random() });
}
function removePearl(g, e) {
  const i = g.pearls.indexOf(e); if (i >= 0) g.pearls.splice(i, 1);
  if (e.spot) e.spot.pearl = null;
}
function grab(g, p, e) {
  removePearl(g, e); p.carry++; p.grabbed++;
  sfx('grab'); floatText(g, p.cx, p.y - 12, `+1 pearl`, '#e9f3ff');
  spawnPart(g, 'ring', e.x, e.y, 0, 0, '#d9c9ff');
}

/* ---------- effects ---------- */
function spawnPart(g, type, x, y, vx, vy, color) {
  if (g.parts.length > 400) return;
  if (g.netEv && type !== 'bubble') g.netEv.push(['p', type, x | 0, y | 0, vx | 0, vy | 0, color]);
  const life = type === 'ring' ? 0.7 : type === 'spark' ? 0.5 : rnd(1.2, 2.6);
  g.parts.push({ type, x, y, vx, vy, life, max: life, color, r: rnd(1.2, 3) });
}
function floatText(g, x, y, txt, color) {
  if (g.netEv) g.netEv.push(['t', x | 0, y | 0, txt, color]);
  g.texts.push({ x, y, txt, color, t: 1.4 });
}
function banner(g, txt, sub) {
  if (g.netEv) g.netEv.push(['b', txt, sub || '']);
  g.banner = { txt, sub, t: 2.2 };
}

/* ---------- actions ---------- */
function context(g, p) {
  for (const lv of g.lv.levers) {
    if (Math.abs(lv.c * T + T / 2 - p.cx) < 20 && Math.abs(lv.r * T + T / 2 - p.cy) < 22) return { k: 'lever', t: lv };
  }
  let best = null, bd = 26;
  for (const e of g.pearls) {
    if (e.reel) continue;
    const d = Math.hypot(e.x - p.cx, e.y - p.cy);
    if (d < bd) { bd = d; best = e; }
  }
  if (best) return { k: 'grab', t: best };
  if (g.mode.canBump && p.bumpCd <= 0) {
    for (const q of g.players) {
      if (rivals(g, p, q) && !q.stranded && Math.abs(q.cx - p.cx) < 26 && Math.abs(q.cy - p.cy) < 24) return { k: 'bump', t: q };
    }
  }
  return { k: 'gadget' };
}

function doAction(g, p) {
  const c = p.ctx;
  if (c.k === 'lever') flipLever(g, c.t, p);
  else if (c.k === 'grab') grab(g, p, c.t);
  else if (c.k === 'bump') bump(g, p, c.t);
  else if (p.cd > 0) sfx('deny');
  else if (p.uses === 0) { sfx('deny'); floatText(g, p.cx, p.y - 14, 'No charges left', '#ffb3a1'); }
  else if (p.role.use(g, p)) { p.cd = p.role.cd * CFG.cdScale; if (p.uses > 0) p.uses--; }
}

function flipLever(g, lever, p) {
  const ch = lever.ch, open = !g.chan[ch];
  if (!open) { // closing: refuse if a gate tile is occupied
    for (const gt of g.lv.gates) {
      if (gt.ch !== ch) continue;
      const box = { x: gt.c * T, y: gt.r * T, w: T, h: T };
      if (g.players.some(q => overlap(q, box)) || g.pearls.some(e => overlap({ x: e.x - 4, y: e.y - 4, w: 8, h: 8 }, box))) {
        sfx('deny'); floatText(g, lever.c * T + 12, lever.r * T - 6, 'Jammed', '#ffb3a1'); return;
      }
    }
  }
  g.chan[ch] = open; lever.anim = 1;
  sfx('lever');
  floatText(g, lever.c * T + 12, lever.r * T - 6, open ? 'Gate open' : 'Gate shut', CHANNEL_COLORS[ch]);
}

function bump(g, p, q) {
  const d = sgn(q.cx - p.cx) || p.face;
  if (hasPower(q, 'shield')) { p.bumpCd = CFG.bumpCd; sfx('deny'); floatText(g, q.cx, q.y - 14, 'Blocked!', '#bfe6ff'); return; }
  Object.assign(q, { vx: d * CFG.bumpForce, vy: -200, stun: CFG.stunTime, climbing: false, tug: null });
  p.bumpCd = CFG.bumpCd;
  if (q.carry > 0) { q.carry--; loosePearl(g, q.cx, q.cy - 6, d * 120, -160); }
  sfx('bump');
  for (let i = 0; i < 8; i++) spawnPart(g, 'spark', (p.cx + q.cx) / 2, (p.cy + q.cy) / 2, rnd(-120, 120), rnd(-120, 60), '#fff2c4');
}

function doBank(g, p) {
  const n = p.carry; p.carry = 0; p.banked += n;
  if (p.team >= 0) g.teamScore[p.team] += n;
  g.mode.onBank(g, p, n);
  sfx('bank');
  floatText(g, p.cx, p.y - 14, `+${n} banked`, p.color);
  spawnPart(g, 'ring', p.cx, p.cy, 0, 0, '#ffffff');
  spawnPart(g, 'ring', p.cx, p.cy, 0, 0, p.color);
}

function strand(g, p) {
  p.stranded = true; p.strandT = 0; p.o2 = 0; p.climbing = false; p.tug = null; p.power = null; p.boots = false;
  g.strands++;
  for (let i = 0; i < p.carry; i++) loosePearl(g, p.cx, p.cy, rnd(-90, 90), rnd(-120, -30));
  p.carry = 0;
  sfx('strand');
  floatText(g, p.cx, p.y - 12, 'Out of air!', '#ffb3a1');
}
function revive(g, p, by) {
  p.stranded = false; p.o2 = CFG.reviveO2; p.vy = -150; p.stun = 0;
  if (by) by.rescues++;
  sfx('revive');
  floatText(g, p.cx, p.y - 12, 'Rescued!', '#9ff5d2');
}

/* ---------- areas ---------- */
const ventActive = (g, v) => surgeOn(g) || (g.time + v.phase) % (CFG.ventOn + CFG.ventOff) < CFG.ventOn;
function ventAt(g, x, y) {
  for (const v of g.lv.vents) {
    if (x > v.c * T - 4 && x < v.c * T + T + 4 && y > v.top * T && y < (v.r + 1) * T && y > g.surf[v.c] - 4 && ventActive(g, v)) return v;
  }
  return null;
}
function inBell(g, p) { return g.bells.some(b => Math.hypot(b.x - p.cx, b.y - p.cy) < b.r); }
function atBank(g, p) {
  for (const b of g.lv.banks) if (overlap(p, { x: b.c * T - 8, y: b.r * T - T, w: T + 16, h: 2 * T })) return b;
  return null;
}

/* ---------- per-tick simulation ---------- */
function tick(dt) {
  const g = G;
  g.time += dt;
  updateEffects(g, dt);
  if (g.state === 'over') {
    if (g.demo && (g.restartT -= dt) <= 0) newMatch(g.settings, true);
    return;
  }
  updateWater(g, dt);
  updateFloats(g, dt);
  updatePearls(g, dt);
  if (g.state === 'countdown') {
    g.countdown -= dt;
    const n = Math.ceil(g.countdown);
    if (n < g.lastCount && n > 0) { g.lastCount = n; sfx('count'); }
    if (g.countdown <= 0) { g.state = 'play'; if (!g.demo) { banner(g, 'Go go go!'); sfx('go'); } }
    return;
  }

  g.timeLeft -= dt;
  g.flood += g.floodRate * dt;
  // Tide: every interval the global level shifts one tier. The next direction is forecast in the HUD.
  g.tideT -= dt;
  if (g.tideT <= 0) {
    g.level = clamp(g.level + g.tideDir, g.lv.minLevel, g.lv.maxLevel);
    g.tideT = CFG.tideInterval;
    banner(g, g.tideDir > 0 ? 'The tide rises' : 'The tide falls', `Water at tier ${g.level}`);
    sfx('tide');
    if (g.level >= g.lv.maxLevel) g.tideDir = -1;
    else if (g.level <= g.lv.minLevel) g.tideDir = 1;
    else if (Math.random() < 0.3) g.tideDir *= -1;
  }
  for (const b of g.bells) b.t -= dt;
  g.bells = g.bells.filter(b => b.t > 0);
  for (const z of g.zones) z.t -= dt;
  g.zones = g.zones.filter(z => z.t > 0);
  for (const lv of g.lv.levers) lv.anim = Math.max(0, lv.anim - dt * 3);

  for (const p of g.players) {
    const raw = p.ctrl.read(g, p, dt) || { x: 0, y: 0, act: false };
    p.inp = { x: raw.x, y: raw.y, act: raw.act };
    updateDiver(g, p, dt);
  }
  updateHooks(g, dt);
  updateCreatures(g, dt);
  updateChests(g, dt);
  updateBubbles(g, dt);
  updateEvents(g, dt);
  if (g.pearls.length < g.pearlMax && (g.pearlT -= dt) <= 0) { g.pearlT = CFG.pearlInterval; spawnRandomPearl(g); }

  const res = g.mode.check(g) || (g.timeLeft <= 0 ? g.mode.timeUp(g) : null);
  if (res) endMatch(g, res);
}

function endMatch(g, res) {
  g.state = 'over'; g.result = res; g.restartT = 3;
  if (!g.demo) { g.stars = starsFor(g); g.newBest = g.stars > 0 && saveStars(g, g.stars); }
  if (!g.demo) { sfx(res.win || res.winner || res.winTeam !== undefined ? 'win' : 'lose'); onMatchOver(g); }
}

function updateWater(g, dt) {
  const base = Math.max(T, levelY(g.level) - (g.flood || 0)), maxY = g.lv.H * T;
  for (let c = 0; c < g.lv.W; c++) {
    let t = base;
    for (const z of g.zones) if (z.type === 'pump' && c >= z.c0 && c <= z.c1) t = Math.min(maxY, t + CFG.tierRows * T);
    for (const z of g.zones) if (z.type === 'anchor' && c >= z.c0 && c <= z.c1) t = z.lockY;
    g.surf[c] = appr(g.surf[c], t, CFG.waterSpeed * dt);
  }
}

function updatePearls(g, dt) {
  for (const e of g.pearls) {
    if (e.reel) continue;
    if (e.pull) { // Magnet gadget: glide straight to the diver
      const p = e.pull.by, dx = p.cx - e.x, dy = p.cy - e.y, d = Math.hypot(dx, dy) || 1, s = Math.min(d, 300 * dt);
      e.x += dx / d * s; e.y += dy / d * s;
      if ((e.pull.t -= dt) <= 0 || p.stranded) { e.pull = null; e.vx = 0; e.vy = 0; }
      continue;
    }
    if (!e.loose) { e.y = e.hy + Math.sin(g.time * 2 + e.ph * 6) * 3; continue; }
    const inW = e.y > g.surf[colAt(e.x)];
    if (inW) { e.vy = appr(e.vy, 30, 300 * dt); e.vx *= Math.pow(0.15, dt); }
    else { e.vy = Math.min(e.vy + CFG.gravity * dt, 600); e.vx *= Math.pow(0.5, dt); }
    const b = { x: e.x - 4, y: e.y - 4, w: 8, h: 8 };
    const r = moveBody(b, e.vx * dt, e.vy * dt, true);
    if (r.hx) e.vx *= -0.4;
    if (r.hy) { e.vy = 0; e.vx *= 0.8; }
    e.x = b.x + 4; e.y = b.y + 4;
  }
}

function updateHooks(g, dt) {
  const range = 280;
  for (const h of g.hooks) {
    const o = h.owner;
    if (h.out) {
      const sx = h.vx * dt, sy = h.vy * dt;
      h.x += sx; h.y += sy; h.dist += Math.hypot(sx, sy);
      if (solidAt(fl(h.x / T), fl(h.y / T)) || h.dist > range) { h.out = false; continue; }
      for (const e of g.pearls) {
        if (!e.reel && Math.hypot(e.x - h.x, e.y - h.y) < 14) { e.reel = h; h.pearl = e; h.out = false; break; }
      }
      if (!h.out) continue;
      for (const q of g.players) {
        if (q === o || Math.hypot(q.cx - h.x, q.cy - h.y) > 14) continue;
        if (q.stranded) { if (!g.mode.respawn) revive(g, q, o); else continue; }
        q.tug = { t: 0.5, by: o }; q.climbing = false;
        floatText(g, q.cx, q.y - 10, 'Tugged', '#ff9ab8');
        h.out = false; break;
      }
    } else {
      const dx = o.cx - h.x, dy = o.cy - h.y, d = Math.hypot(dx, dy);
      if (d < 14 || o.stranded) {
        h.done = true;
        if (h.pearl) {
          if (o.stranded) { h.pearl.reel = null; h.pearl.loose = true; h.pearl.spot && removeSpotLink(h.pearl); }
          else grab(g, o, h.pearl);
        }
        continue;
      }
      const s = Math.min(d, 820 * dt);
      h.x += dx / d * s; h.y += dy / d * s;
      if (h.pearl) { h.pearl.x = h.x; h.pearl.y = h.y; }
    }
  }
  g.hooks = g.hooks.filter(h => !h.done);
}
function freePearl(e) { if (e.spot) { e.spot.pearl = null; e.spot = null; } e.loose = true; }
function removeSpotLink(e) { e.spot.pearl = null; e.spot = null; }

function updateEffects(g, dt) {
  for (const q of g.parts) {
    q.life -= dt;
    if (q.type === 'bubble') {
      q.vy = appr(q.vy, -60, 120 * dt); q.vx *= Math.pow(0.5, dt);
      if (q.y < g.surf[colAt(q.x)]) q.life = 0;
    } else if (q.type === 'spark') q.vy += 400 * dt;
    q.x += q.vx * dt; q.y += q.vy * dt;
  }
  g.parts = g.parts.filter(q => q.life > 0);
  for (const t of g.texts) { t.t -= dt; t.y -= 22 * dt; }
  g.texts = g.texts.filter(t => t.t > 0);
  if (g.banner && (g.banner.t -= dt) <= 0) g.banner = null;
  // vent bubbles
  for (const v of g.lv.vents) {
    if (ventActive(g, v) && Math.random() < dt * 22) spawnPart(g, 'bubble', v.c * T + rnd(4, 20), (v.r + 1) * T - 4, rnd(-10, 10), rnd(-140, -80));
  }
}

function updateDiver(g, p, dt) {
  const s = g.surf[colAt(p.cx)];
  p.inWater = p.cy > s;
  p.headUnder = p.y + 6 > s;
  p.anim += dt;
  p.cd = Math.max(0, p.cd - dt);
  p.bumpCd = Math.max(0, p.bumpCd - dt);
  p.dropT = Math.max(0, p.dropT - dt);

  if (p.stranded) {
    p.strandT += dt;
    if (p.inWater) p.vy = appr(p.vy, p.cy - s < 4 ? 0 : -55, 300 * dt);
    else p.vy = Math.min(p.vy + CFG.gravity * dt, CFG.maxFall);
    p.vx *= Math.pow(0.2, dt);
    if (p.tug) tugStep(p, dt);
    const r = moveBody(p, p.vx * dt, p.vy * dt, true);
    if (r.hy) p.vy = 0;
    if (g.mode.respawn) {
      if (p.strandT > CFG.strandRespawn) { p.reset(); floatText(g, p.cx, p.y - 10, 'Back in!', p.color); }
    } else {
      for (const q of g.players) if (q !== p && !q.stranded && overlap(p, q, 4)) { revive(g, p, q); break; }
    }
    return;
  }

  const vent = moveDiver(g, p, dt);
  const inp = p.inp;

  // oxygen
  const bank = atBank(g, p);
  if (p.headUnder) p.o2 -= CFG.o2Drain * dt; else p.o2 += CFG.o2Air * dt;
  if (vent) p.o2 += CFG.o2Vent * (surgeOn(g) ? 2 : 1) * dt;
  if (bank) p.o2 += CFG.o2Bank * dt;
  if (inBell(g, p)) p.o2 += CFG.o2Vent * dt;
  p.o2 = Math.min(p.o2, CFG.o2Max);
  if (p.headUnder && p.o2 < 25 && p.local) { const sec = Math.ceil(p.o2 / CFG.o2Drain); if (sec !== p.lowSec) { p.lowSec = sec; sfx('low'); } } else p.lowSec = 0;
  updatePowers(g, p, dt);
  checkStomp(g, p, p.fallV || 0);
  if (p.o2 <= 0) { strand(g, p); return; }
  if (p.carry && (bank || vent)) doBank(g, p);

  if (p.headUnder && (p.bubbleT -= dt) <= 0) {
    p.bubbleT = rnd(0.25, 0.7);
    spawnPart(g, 'bubble', p.cx + p.face * 4, p.y + 2, rnd(-10, 10), -40);
  }

  // touching a pearl collects it; the action button still grabs from a little further away
  for (const e of g.pearls) {
    if (!e.reel && Math.abs(e.x - p.cx) < 13 && Math.abs(e.y - p.cy) < 15) { grab(g, p, e); break; }
  }

  p.ctx = context(g, p);
  if (inp.act && !p.actPrev) doAction(g, p);
  p.actPrev = inp.act;
}

/* Movement only: input, ladders, swimming, jumping and collision. Online clients run
   this for their own diver to predict it ahead of the host. Returns the active vent, if any. */
function moveDiver(g, p, dt) {
  const s = g.surf[colAt(p.cx)];
  const inp = p.inp;
  bootsInput(g, p);
  const fast = hasPower(p, 'turbo') ? 1.4 : 1;
  if (p.stun > 0) { p.stun -= dt; inp.x = 0; inp.y = 0; inp.act = false; }
  if (inp.x) p.face = sgn(inp.x);

  // ladders
  const lc = fl(p.cx / T), onLad = tAt(lc, fl(p.cy / T)) === TILE.LADDER;
  const ladBelow = tAt(lc, fl((p.y + p.h + 2) / T)) === TILE.LADDER;
  if (!p.climbing && !p.inWater && !p.tug) {
    if ((onLad && inp.y < -0.5) || (ladBelow && inp.y > 0.5 && p.onGround)) {
      p.climbing = true; p.x = lc * T + (T - p.w) / 2; p.vx = 0;
    }
  }
  if (p.climbing && ((!onLad && !ladBelow) || p.inWater)) p.climbing = false;

  const vent = ventAt(g, p.cx, p.cy);

  if (p.tug) tugStep(p, dt);
  else if (p.jet > 0) { // Jet gadget: a short straight burst
    p.jet -= dt; p.climbing = false;
    p.vx = p.jdx * CFG.jetSpeed; p.vy = p.jdy * CFG.jetSpeed;
    if (p.jet <= 0) { p.vx *= 0.35; p.vy *= 0.35; }
  } else if (p.climbing) {
    p.vx = 0; p.vy = inp.y * CFG.climb;
    if (inp.x && Math.abs(inp.y) < 0.5) { p.climbing = false; p.vx = inp.x * CFG.walk * 0.8; }
  } else if (p.inWater && p.boots) { // heavy boots: walk the bottom like dry land, just slower
    p.vy = Math.min(p.vy + CFG.gravity * 0.45 * dt, 170);
    p.vx = appr(p.vx, inp.x * CFG.walk * 0.75 * fast, CFG.accel * 0.6 * dt);
    if (inp.y < -0.5 && p.onGround) { p.vy = -CFG.jumpV * 0.55; p.onGround = false; }
  } else if (p.inWater) {
    const m = (1 - CFG.carrySlow * Math.min(p.carry, 5)) * fast;
    const tx = inp.x * CFG.swim * m;
    let ty = inp.y * CFG.swim * m;
    if (!inp.y) ty = p.cy - s < 8 ? -(p.cy - s - 2) * 8 : CFG.sink; // float at the surface, sink below it
    p.vx = appr(p.vx, tx, CFG.swimAccel * dt);
    p.vy = appr(p.vy, ty, CFG.swimAccel * dt);
    if (inp.y < -0.5 && p.cy - s < 9) p.vy = -CFG.breachV; // leap out onto ledges
    if (vent) p.vy -= CFG.ventLift * dt;
  } else {
    p.vy = Math.min(p.vy + CFG.gravity * dt, CFG.maxFall);
    p.vx = appr(p.vx, inp.x * CFG.walk * fast * (p.boots ? 0.8 : 1), (p.onGround ? CFG.accel : CFG.airAccel) * dt);
    if (inp.y < -0.5 && (p.onGround || p.coyote > 0)) {
      p.vy = -CFG.jumpV; p.onGround = false; p.coyote = 0;
      if (p.local) sfx('jump');
    }
    if (inp.y >= -0.5 && p.vy < 0) p.vy += CFG.gravity * dt * 1.2; // short hop on release
  }

  // drop through ledges
  if (p.onGround && inp.y > 0.5 && !p.climbing) {
    const fr = fl((p.y + p.h + 1) / T), c0 = fl(p.x / T), c1 = fl((p.x + p.w - 0.01) / T);
    let ow = true;
    for (let c = c0; c <= c1; c++) if (solidAt(c, fr)) ow = false;
    if (ow) p.dropT = 0.22;
  }
  p.fallV = p.vy;
  const prevBottom = p.y + p.h;
  const r = moveBody(p, (p.vx + (p.climbing ? 0 : eventPush(g, p))) * dt, p.vy * dt, !p.climbing && p.dropT <= 0);
  if (r.hx && p.tug) p.tug.t = Math.min(p.tug.t, 0.05);
  if (r.hy) p.vy = 0;
  p.onGround = r.ground;
  floatCollide(g, p, prevBottom);
  if (p.onGround) p.coyote = 0.08; else p.coyote -= dt;
  return vent;
}

function tugStep(p, dt) {
  const o = p.tug.by, dx = o.cx - p.cx, dy = o.cy - p.cy, d = Math.hypot(dx, dy) || 1;
  if (d < 22 || (p.tug.t -= dt) <= 0) { p.tug = null; p.vx *= 0.3; p.vy *= 0.3; return; }
  p.vx = dx / d * 420; p.vy = dy / d * 420;
}

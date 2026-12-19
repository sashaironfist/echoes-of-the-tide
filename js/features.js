/* Echoes of the Tide — extra systems layered on the core simulation:
     teams + head-stomp, treasure chests and power-ups, catchable air bubbles,
     floating platforms, heavy boots, map events and end-of-dive stars.
   Optional ones are switched by match settings (chests, boots, events). */
'use strict';

/* ---------- teams ---------- */
const TEAM_NAMES = ['Team Coral', 'Team Kelp'];
const TEAM_COLORS = ['#ff7a59', '#3ddc97'];
// Are p and q opponents? (Free-for-all: everyone; teams: the other side; co-op: nobody.)
function rivals(g, p, q) {
  if (p === q || !g.mode.canBump) return false;
  return !g.mode.teams || p.team !== q.team;
}

/* Team modes need exactly 2 × size divers: humans first, then bots to fill. */
function fillTeams(slots, size) {
  const roles = Object.keys(ROLES), act = slots.filter(s => s.src !== 'off').slice(0, size * 2);
  while (act.length < size * 2) act.push({ src: 'bot', role: roles[act.length % roles.length], name: '' });
  return act;
}

/* ---------- head-stomp (any rival mode) ---------- */
function checkStomp(g, p, fallV) {
  if (!g.mode.canBump || fallV < 140 || p.inWater) return;
  for (const q of g.players) {
    if (!rivals(g, p, q) || q.stranded || q.stun > 0) continue;
    const feet = p.y + p.h;
    if (p.x + p.w > q.x + 2 && p.x < q.x + q.w - 2 && feet >= q.y - 2 && feet <= q.y + 10) {
      p.y = q.y - p.h; p.vy = -CFG.jumpV * 0.75; p.onGround = false;
      if (hasPower(q, 'shield')) { floatText(g, q.cx, q.y - 14, 'Blocked!', '#bfe6ff'); sfx('deny'); return; }
      Object.assign(q, { stun: 1, vx: 0, climbing: false, tug: null });
      if (q.carry > 0) { q.carry--; p.carry++; floatText(g, p.cx, p.y - 14, 'Stomp! +1', p.color); }
      else floatText(g, q.cx, q.y - 14, 'Stomp!', '#ffe08a');
      sfx('bump');
      for (let i = 0; i < 10; i++) spawnPart(g, 'spark', q.cx, q.y, rnd(-140, 140), rnd(-160, -20), '#fff2c4');
      return;
    }
  }
}

/* ---------- power-ups from treasure chests ---------- */
const POWERS = {
  lungs: { name: 'Iron lungs', tint: '#9fe3ff', desc: 'No air loss' },
  turbo: { name: 'Turbo fins', tint: '#ffe08a', desc: 'Faster' },
  magnet: { name: 'Pearl magnet', tint: '#b4f05a', desc: 'Pearls fly to you' },
  shield: { name: 'Bubble shield', tint: '#bfe6ff', desc: 'Can’t be knocked about' },
  jackpot: { name: 'Jackpot', tint: '#fff2c4', desc: '+2 pearls' },
};
const POWER_IDS = Object.keys(POWERS);
const hasPower = (p, k) => p.power && p.power.k === k && p.power.t > 0;

function updateChests(g, dt) {
  if (!g.settings.chests || g.state !== 'play') return;
  if ((g.chestT -= dt) <= 0 && g.chests.length < 1) {
    g.chestT = 26;
    const spots = g.lv.spots.filter(s => !s.pearl);
    const s = spots[fl(Math.random() * spots.length)];
    if (s) { g.chests.push({ x: s.c * T + T / 2, y: (s.r + 1) * T - 2, t: 0 }); banner(g, 'A chest washed in!', 'First to touch it gets the loot'); sfx('tide'); }
  }
  for (const c of g.chests) {
    c.t += dt;
    for (const p of g.players) {
      if (p.stranded || Math.abs(p.cx - c.x) > 14 || Math.abs(p.cy - (c.y - 7)) > 16) continue;
      const k = POWER_IDS[fl(Math.random() * POWER_IDS.length)];
      if (k === 'jackpot') p.carry += 2; else p.power = { k, t: 10 };
      if (k === 'lungs') p.o2 = CFG.o2Max;
      c.open = true;
      sfx('bank'); floatText(g, p.cx, p.y - 16, POWERS[k].name + '!', POWERS[k].tint);
      for (let i = 0; i < 14; i++) spawnPart(g, 'spark', c.x, c.y - 8, rnd(-120, 120), rnd(-200, -40), '#ffd23f');
      break;
    }
  }
  g.chests = g.chests.filter(c => !c.open);
}

function updatePowers(g, p, dt) {
  if (!p.power) return;
  if ((p.power.t -= dt) <= 0) { p.power = null; return; }
  if (p.power.k === 'lungs') p.o2 = Math.max(p.o2, CFG.o2Max * 0.98);
  if (p.power.k === 'magnet') for (const e of g.pearls) {
    if (!e.reel && !e.pull && Math.hypot(e.x - p.cx, e.y - p.cy) < 130) { freePearl(e); e.pull = { by: p, t: 0.6 }; }
  }
}

/* ---------- catchable air bubbles ---------- */
function updateBubbles(g, dt) {
  if (g.state === 'play' && (g.bubbleT -= dt) <= 0) {
    g.bubbleT = rnd(3, 5);
    const lv = g.lv, src = Math.random() < 0.5 && lv.vents.length
      ? lv.vents[fl(Math.random() * lv.vents.length)]
      : lv.spots[fl(Math.random() * lv.spots.length)];
    if (src) {
      const x = src.c * T + T / 2, y = (src.r + 1) * T - 6;
      if (y > g.surf[src.c] + 20) g.airBubbles.push({ x, y, ph: Math.random() * 6, r: 9 });
    }
  }
  for (const b of g.airBubbles) {
    b.y -= 42 * dt; b.ph += dt * 3; b.x += Math.sin(b.ph) * 12 * dt;
    if (b.y < g.surf[colAt(b.x)] + 4) b.gone = true;
    if (solidAt(colAt(b.x), fl((b.y - 8) / T))) b.gone = true;
    for (const p of g.players) {
      if (b.gone || p.stranded || Math.hypot(p.cx - b.x, p.cy - b.y) > 16) continue;
      p.o2 = Math.min(CFG.o2Max, p.o2 + 35); b.gone = true;
      sfx('grab'); floatText(g, p.cx, p.y - 14, '+air', '#bff6ff');
      spawnPart(g, 'ring', b.x, b.y, 0, 0, '#bff6ff');
    }
  }
  g.airBubbles = g.airBubbles.filter(b => !b.gone);
}

/* ---------- floating platforms: crates that ride the water surface ---------- */
function placeFloats(g) {
  g.floats = [];
  const lv = g.lv, half = lv.W / 2;
  const open = (c, r) => tAt(c, r) === TILE.EMPTY && !lv.outside[r * lv.W + c];
  const cands = [];
  for (let c = 3; c < half - 3; c++) {
    // find the longest open vertical run for columns c and c+1
    let best = null, run = 0, start = 0;
    for (let r = 5; r < lv.H - 1; r++) {
      if (open(c, r) && open(c + 1, r)) { if (!run) start = r; run++; if (run >= 7 && (!best || run > best.run)) best = { c, top: start, bottom: r, run }; }
      else run = 0;
    }
    if (best && (tAt(c, best.bottom + 1) !== TILE.EMPTY || tAt(c + 1, best.bottom + 1) !== TILE.EMPTY)) cands.push(best);
  }
  cands.sort((a, b) => b.run - a.run);
  const pick = cands.find(k => lv.spawns.every(s => Math.abs(s.c - k.c) > 2)) || cands[0];
  if (!pick) return;
  for (const c of [pick.c, lv.W - 2 - pick.c]) {
    g.floats.push({ x: c * T, w: 2 * T, minY: (pick.top + 1) * T + 4, maxY: (pick.bottom + 1) * T - 8, y: (pick.bottom + 1) * T - 8, dy: 0 });
  }
}
function updateFloats(g, dt) {
  for (const f of g.floats) {
    const c = clamp(fl((f.x + f.w / 2) / T), 0, g.lv.W - 1);
    const target = clamp(g.surf[c] - 5, f.minY, f.maxY);
    const ny = appr(f.y, target, CFG.waterSpeed * 1.3 * dt);
    f.dy = ny - f.y; f.y = ny;
  }
}
/* Called after a diver moves: land on (and ride) a platform from above. */
function floatCollide(g, p, prevBottom) {
  if (!g.floats || p.climbing || p.dropT > 0 || p.vy < -1) return;
  for (const f of g.floats) {
    if (p.x + p.w <= f.x + 2 || p.x >= f.x + f.w - 2) continue;
    const bottom = p.y + p.h;
    if (prevBottom <= f.y - f.dy + 3 && bottom >= f.y - 1 && bottom <= f.y + 14) {
      p.y = f.y - p.h; p.vy = 0; p.onGround = true; p.coyote = 0.08;
      return;
    }
  }
}

/* ---------- heavy boots: double-tap down to stomp along the bottom underwater ---------- */
function bootsInput(g, p) {
  if (!g.settings.boots) { p.boots = false; return; }
  if (p.src && p.src.startsWith('remote:')) { // an online guest toggles on their side and tells us
    const s = typeof NET !== 'undefined' && NET.inputs[p.src.slice(7)];
    if (s) p.boots = !!s.boots;
    return;
  }
  const down = p.inp.y > 0.5;
  if (down && !p.downPrev) {
    if (g.time - (p.lastDown || -9) < 0.32) { p.boots = !p.boots; floatText(g, p.cx, p.y - 14, p.boots ? 'Boots on' : 'Boots off', '#ffe08a'); sfx('lever'); p.lastDown = -9; }
    else p.lastDown = g.time;
  }
  p.downPrev = down;
}

/* ---------- map events ---------- */
const MAP_EVENTS = {
  surge: { title: 'Vent surge!', sub: 'Every vent is blowing air', time: 10 },
  rain: { title: 'Pearl shower!', sub: 'Pearls are falling from above', time: 0 },
  slip: { title: 'The tide slips!', sub: 'The water drops a tier', time: 0 },
  current: { title: 'Riptide!', sub: 'Swimmers get dragged sideways', time: 8 },
  lurch: { title: 'The ship lurches!', sub: 'Everything slides, and the sea pours in', time: 8 },
  quake: { title: 'Rumble!', sub: 'The volcano shakes pearls loose', time: 0 },
};
const EVENT_SETS = { wreck: ['lurch', 'rain', 'surge', 'current'], shafts: ['quake', 'surge', 'slip', 'current'] };

function updateEvents(g, dt) {
  if (g.event) { g.event.t -= dt; if (g.event.t <= 0) g.event = null; }
  if (!g.settings.events || g.state !== 'play' || (g.eventT -= dt) > 0) return;
  g.eventT = rnd(35, 45);
  const set = EVENT_SETS[g.lv.def.theme] || ['surge', 'rain', 'slip', 'current'];
  const k = set[fl(Math.random() * set.length)], ev = MAP_EVENTS[k];
  banner(g, ev.title, ev.sub); sfx('tide');
  if (ev.time) g.event = { k, t: ev.time, dir: Math.random() < 0.5 ? -1 : 1 };
  if (k === 'rain' || k === 'quake') {
    for (let i = 0; i < 4; i++) loosePearl(g, rnd(3, g.lv.W - 3) * T, 1.5 * T, rnd(-40, 40), 0);
    if (k === 'quake') for (const p of g.players) if (p.onGround && !p.stranded) p.stun = Math.max(p.stun, 0.4);
  }
  if (k === 'slip') g.level = Math.max(g.lv.minLevel, g.level - 1);
  if (k === 'lurch') g.level = Math.min(g.lv.maxLevel, g.level + 1);
}
// Sideways drag from a current or a lurching ship (also used by client prediction).
function eventPush(g, p) {
  const e = g.event; if (!e) return 0;
  if (e.k === 'current' && p.inWater) return e.dir * 90;
  if (e.k === 'lurch') return e.dir * 60;
  return 0;
}
const surgeOn = g => g.event && g.event.k === 'surge';

/* ---------- stars ---------- */
const STAR_KEY = 'echoes-of-the-tide-stars';
function loadStars() { try { return JSON.parse(localStorage.getItem(STAR_KEY)) || {}; } catch (e) { return {}; } }
/* 0-3 stars for the people on this device. Co-op: win, fast, nobody ran dry.
   Rival modes: your side won, by a margin, with time to spare. */
function starsFor(g) {
  const r = g.result; if (!r) return 0;
  const fast = g.timeLeft >= g.totalTime * 0.3;
  const mine = g.players.filter(p => p === g.me || (!g.net && p.local));
  if (!mine.length) return 0; // bots only: nothing to earn
  if (!g.mode.canBump) return r.win ? 1 + (fast ? 1 : 0) + (g.strands === 0 ? 1 : 0) : 0;
  let won = false, margin = 0;
  if (g.mode.teams) {
    won = r.winTeam !== undefined && mine.some(p => p.team === r.winTeam);
    if (won) margin = g.teamScore[r.winTeam] - g.teamScore[1 - r.winTeam];
  } else if (r.winner && mine.includes(r.winner)) {
    won = true; margin = r.winner.banked - Math.max(0, ...g.players.filter(q => q !== r.winner).map(q => q.banked));
  }
  return won ? 1 + (margin >= 2 ? 1 : 0) + (fast ? 1 : 0) : 0;
}
function saveStars(g, n) {
  const key = `${g.lv.def.id}|${g.mode.canBump ? 'rival' : 'coop'}`, all = loadStars();
  if (n > (all[key] || 0)) { all[key] = n; try { localStorage.setItem(STAR_KEY, JSON.stringify(all)); } catch (e) {} return true; }
  return false;
}

/* ---------- drawing ---------- */
function drawFeatures(g) {
  for (const f of g.floats || []) {
    const th = g.lv.theme || {}, wood = (th.ledge || ['#7a5a35', '#a07a4a', '#4b3720']);
    ctx.fillStyle = wood[0]; ctx.fillRect(f.x + 2, f.y, f.w - 4, 9);
    ctx.fillStyle = wood[1]; ctx.fillRect(f.x + 2, f.y, f.w - 4, 2);
    ctx.fillStyle = wood[2]; for (let i = 1; i < 4; i++) ctx.fillRect(f.x + 2 + i * (f.w - 4) / 4, f.y + 2, 1.5, 7);
    ctx.strokeStyle = '#2b1d10'; ctx.lineWidth = 1.5; ctx.strokeRect(f.x + 2, f.y, f.w - 4, 9);
    ctx.fillStyle = 'rgba(255,240,200,0.6)'; ctx.fillRect(f.x + 6, f.y + 11, 3, 3); ctx.fillRect(f.x + f.w - 9, f.y + 11, 3, 3); // floats
  }
  for (const c of g.chests || []) {
    const bob = Math.sin(c.t * 4) * 1.5, x = c.x, y = c.y + bob;
    const gl = ctx.createRadialGradient(x, y - 8, 2, x, y - 8, 26);
    gl.addColorStop(0, 'rgba(255,210,63,0.5)'); gl.addColorStop(1, 'rgba(255,210,63,0)');
    ctx.fillStyle = gl; ctx.fillRect(x - 26, y - 34, 52, 52);
    ctx.fillStyle = '#7a4f17'; ctx.fillRect(x - 10, y - 12, 20, 12);
    ctx.fillStyle = '#9c6a2a'; ctx.beginPath(); ctx.moveTo(x - 10, y - 12); ctx.quadraticCurveTo(x, y - 21, x + 10, y - 12); ctx.fill();
    ctx.strokeStyle = '#2b1d10'; ctx.lineWidth = 1.5; ctx.strokeRect(x - 10, y - 12, 20, 12);
    ctx.fillStyle = '#ffd23f'; ctx.fillRect(x - 11, y - 9, 22, 2.5); ctx.fillRect(x - 2, y - 11, 4, 6);
  }
  for (const b of g.airBubbles || []) {
    const r = b.r + Math.sin(b.ph * 2) * 1.2;
    ctx.fillStyle = 'rgba(200,245,255,0.18)'; ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(230,252,255,0.85)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(b.x - r * 0.35, b.y - r * 0.35, 2, 0, 7); ctx.fill();
  }
  if (g.event && (g.event.k === 'current' || g.event.k === 'lurch')) {
    ctx.strokeStyle = 'rgba(220,250,255,0.25)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 18; i++) {
      const y = 60 + (i * 97) % (g.lv.H * T - 80), x = ((g.time * 160 * g.event.dir + i * 131) % (g.lv.W * T) + g.lv.W * T) % (g.lv.W * T);
      if (y < g.surf[colAt(x)] && g.event.k === 'current') continue;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - g.event.dir * 26, y); ctx.stroke();
    }
  }
}

/* Over a diver: power-up halo, boots, team ring, and the low-air countdown. */
function drawDiverExtras(g, p) {
  if (p.stranded) return;
  if (g.mode.teams) { ctx.strokeStyle = TEAM_COLORS[p.team]; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(p.cx, p.y + p.h + 1, 9, 3, 0, 0, 7); ctx.stroke(); }
  if (p.power && p.power.t > 0) {
    const P = POWERS[p.power.k];
    ctx.strokeStyle = P.tint; ctx.globalAlpha = 0.5 + Math.sin(g.time * 8) * 0.2; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.cx, p.cy, 15, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
  }
  if (p.boots) { ctx.fillStyle = '#5a4a3a'; ctx.fillRect(p.cx - 6, p.y + p.h - 2, 5, 3); ctx.fillRect(p.cx + 1, p.y + p.h - 2, 5, 3); }
  // Low-air countdown: whole seconds of air left, big and pulsing, for human divers
  if (!p.bot && p.headUnder && p.o2 < 25 && !hasPower(p, 'lungs')) {
    const secs = Math.ceil(p.o2 / CFG.o2Drain), f = (p.o2 / CFG.o2Drain) % 1;
    ctx.save(); ctx.translate(p.cx, p.y - 30); ctx.scale(1 + f * 0.35, 1 + f * 0.35);
    ctx.font = '26px "Lilita One", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 5; ctx.strokeStyle = '#2b1d10'; ctx.strokeText(String(secs), 0, 0);
    ctx.fillStyle = secs <= 2 ? '#ff5d5d' : '#ffe08a'; ctx.fillText(String(secs), 0, 0);
    ctx.restore();
  }
}

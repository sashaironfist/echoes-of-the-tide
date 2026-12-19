/* Echoes of the Tide — optional creatures (turned on with the Creatures toggle).

   Each dungeon theme has its own cast (CREATURE_SETS). A creature type has:
     move: 'walk' (patrols floors), 'drift' (bobs underwater), 'swim' (cruises underwater)
     hit: how much air a touch costs, speed, size, and optional extras (lunge, gun)
     draw(e, g): how it looks
   Creatures are placed in mirrored pairs so versus stays fair. Touching one stuns
   you, costs air and knocks a carried pearl loose. Only the host simulates them. */
'use strict';

const CREATURES = {
  crab: { name: 'Crab', move: 'walk', speed: 32, hw: 9, hh: 7, air: 10, draw: drawCrab },
  magmacrab: { name: 'Magma crab', move: 'walk', speed: 46, hw: 9, hh: 7, air: 14, draw: drawCrab, hot: true },
  jelly: { name: 'Jellyfish', move: 'drift', speed: 0, hw: 8, hh: 9, air: 14, draw: drawJelly },
  eel: { name: 'Eel', move: 'swim', speed: 70, hw: 14, hh: 5, air: 12, draw: drawEel },
  sword: { name: 'Pirate', move: 'walk', speed: 38, hw: 7, hh: 12, air: 12, lunge: true, draw: drawPirate },
  gunner: { name: 'Pirate gunner', move: 'walk', speed: 14, hw: 7, hh: 12, air: 8, gun: true, draw: drawPirate },
};

/* Who lives where: [type, pairs on Normal]. Hard adds a pair of the first type, Easy removes one. */
const CREATURE_SETS = {
  nave: [['crab', 1], ['jelly', 2]],
  cistern: [['eel', 2], ['jelly', 1]],
  spiral: [['jelly', 2], ['crab', 1]],
  gallery: [['eel', 1], ['crab', 1], ['jelly', 1]],
  shafts: [['magmacrab', 2], ['jelly', 1]],
  wreck: [['sword', 2], ['gunner', 1]],
};

function placeCreatures(g) {
  g.foes = []; g.shots = [];
  if (!g.settings.creatures) return;
  const lv = g.lv, half = lv.W / 2, R = seeded(lv.def.id.length * 977 + lv.def.id.charCodeAt(0));
  const empty = (c, r) => tAt(c, r) === TILE.EMPTY && !lv.outside[r * lv.W + c];
  const floorAt = (c, r) => tAt(c, r + 1) === TILE.ROCK || tAt(c, r + 1) === TILE.LEDGE;
  const floor = [], water = [];
  for (let r = 5; r < lv.H - 1; r++) for (let c = 1; c < half - 3; c++) { // stay off the centre so mirrored pairs are apart
    if (!empty(c, r)) continue;
    if (floorAt(c, r)) {
      let run = 1; for (let k = c - 1; k > 0 && empty(k, r) && floorAt(k, r); k--) run++;
      for (let k = c + 1; k < lv.W - 1 && empty(k, r) && floorAt(k, r); k++) run++;
      if (run >= 4) floor.push({ c, r });
    }
    if (r >= lv.H - 12 && empty(c - 1, r) && empty(c + 1, r) && empty(c, r - 1)) water.push({ c, r });
  }
  const used = [];
  const pick = pool => {
    for (let tries = 0; tries < 40 && pool.length; tries++) {
      const s = pool[fl(R() * pool.length)];
      if (used.every(u => Math.abs(u.c - s.c) + Math.abs(u.r - s.r) > 4)) { used.push(s); return s; }
    }
    return null;
  };
  const skill = CFG.botSkill;
  const set = CREATURE_SETS[lv.def.theme] || CREATURE_SETS.nave;
  set.forEach(([type, n], i) => {
    if (skill === 0 && set.length > 2 && i === set.length - 1) return; // Easy: maps with 3+ kinds lose the last kind
    const def = CREATURES[type];
    // Easy trims the crowd; Hard adds a pair of every kind, and one more of the first kind.
    const pairs = Math.max(0, n + (skill === 2 ? 1 + (i === 0 ? 1 : 0) : 0) - (skill === 0 && n > 1 ? 1 : 0));
    for (let k = 0; k < pairs; k++) {
      const s = pick(def.move === 'walk' ? floor : water); if (!s) break;
      for (const c of [s.c, lv.W - 1 - s.c]) {
        const x = c * T + T / 2, y = def.move === 'walk' ? (s.r + 1) * T : s.r * T + T / 2;
        let floorY = y; while (floorY < lv.H * T && !solidAt(fl(x / T), fl(floorY / T))) floorY += T / 2;
        g.foes.push({ type, x, y, hx: x, hy: y, floorY, dir: c < half ? 1 : -1, t: R() * 6, cd: 1 + R() * 2, lunge: 0, aim: 0, dry: false });
      }
    }
  });
}

function hurt(g, p, dir, air, why) {
  if (p.hurtCd > 0 || p.stranded) return;
  p.hurtCd = 1.4;
  Object.assign(p, { stun: 0.7, vx: dir * 260, vy: -180, climbing: false, tug: null, jet: 0 });
  p.o2 = Math.max(0, p.o2 - air);
  if (p.carry > 0) { p.carry--; loosePearl(g, p.cx, p.cy - 6, dir * 120, -150); }
  sfx('bump');
  floatText(g, p.cx, p.y - 14, why, '#ffb3a1');
  for (let i = 0; i < 8; i++) spawnPart(g, 'spark', p.cx, p.cy, rnd(-120, 120), rnd(-120, 60), '#ffb3a1');
}

function updateCreatures(g, dt) {
  for (const p of g.players) p.hurtCd = Math.max(0, (p.hurtCd || 0) - dt);
  if (!g.foes || !g.foes.length) return;
  const skill = CFG.botSkill, pace = [0.8, 1, 1.25][skill];
  for (const e of g.foes) {
    const d = CREATURES[e.type]; e.t += dt; e.cd -= dt;
    const surf = g.surf[colAt(e.x)];
    if (d.move === 'walk') {
      let speed = d.speed * pace;
      const target = nearestDiver(g, e, d.gun ? 260 : 90, d.gun ? 30 : 22);
      if (d.lunge) {
        if (target && e.cd <= 0 && e.lunge <= 0) { e.dir = sgn(target.cx - e.x) || e.dir; e.lunge = 0.55; e.cd = 2.2 / pace; }
        if (e.lunge > 0) { e.lunge -= dt; speed = 150 * pace; }
      }
      if (d.gun) {
        if (target) { e.dir = sgn(target.cx - e.x) || e.dir; speed = 0; }
        if (target && e.cd <= 0 && clearLine(g, e.x, e.y - 14, target.cx, target.cy)) { e.aim = 0.5; e.cd = [3.6, 2.6, 1.8][skill]; }
        if (e.aim > 0 && (e.aim -= dt) <= 0) {
          const sp = 150 * pace;
          g.shots.push({ x: e.x + e.dir * 10, y: e.y - 15, vx: e.dir * sp, vy: 0, t: 3 });
          sfx('pump'); spawnPart(g, 'spark', e.x + e.dir * 12, e.y - 15, e.dir * 80, rnd(-30, 30), '#ffe2a0');
        }
        if (e.aim > 0) speed = 0;
      }
      const ahead = colAt(e.x + e.dir * (d.hw + 2)), row = fl((e.y - 1) / T);
      if (solidAt(ahead, row) || !(solidAt(ahead, row + 1) || isOneway(ahead, row + 1))) { e.dir *= -1; e.lunge = 0; }
      else e.x += e.dir * speed * dt;
    } else {
      // Swimmers stay underwater: they sink with the tide and lie stranded on dry ground.
      const low = e.floorY - 10, wantY = d.move === 'drift' ? e.hy + Math.sin(e.t * 1.3) * 10 : e.hy;
      const y = clamp(Math.max(wantY, surf + 14), 0, low);
      e.dry = surf + 14 > low;
      e.y = appr(e.y, y, 60 * dt);
      if (d.move === 'drift') e.x = e.hx + Math.sin(e.t * 0.5) * 26;
      else if (!e.dry) {
        const ahead = colAt(e.x + e.dir * (d.hw + 4)), row = fl(e.y / T);
        if (solidAt(ahead, row) || Math.abs(e.x - e.hx) > 7 * T) e.dir *= -1;
        e.x += e.dir * d.speed * pace * dt;
      }
    }
    if (e.dry) continue; // a beached swimmer is harmless
    const cy = d.move === 'walk' ? e.y - d.hh : e.y;
    for (const p of g.players) {
      if (Math.abs(p.cx - e.x) < d.hw + 6 && Math.abs(p.cy - cy) < d.hh + 10) hurt(g, p, sgn(p.cx - e.x) || -e.dir, d.air, d.name);
    }
  }
  for (const s of g.shots) {
    s.x += s.vx * dt; s.y += s.vy * dt; s.t -= dt;
    if (solidAt(colAt(s.x), fl(s.y / T))) s.t = 0;
    for (const p of g.players) if (s.t > 0 && Math.abs(p.cx - s.x) < 8 && Math.abs(p.cy - s.y) < 12) { hurt(g, p, sgn(s.vx), 10, 'Shot!'); s.t = 0; }
  }
  g.shots = g.shots.filter(s => s.t > 0);
}

function nearestDiver(g, e, rx, ry) {
  let best = null, bd = 1e9;
  for (const p of g.players) {
    if (p.stranded) continue;
    const dx = Math.abs(p.cx - e.x), dy = Math.abs(p.cy - (e.y - 12));
    if (dx < rx && dy < ry && dx < bd) { bd = dx; best = p; }
  }
  return best;
}

/* ---------- drawing ---------- */
function drawCreatures(g) {
  if (!g.foes) return;
  for (const e of g.foes) { ctx.save(); ctx.globalAlpha = e.dry ? 0.55 : 1; CREATURES[e.type].draw(e, g); ctx.restore(); }
  ctx.fillStyle = '#ffe2a0';
  for (const s of g.shots) { ctx.beginPath(); ctx.arc(s.x, s.y, 3, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(255,226,160,0.35)'; ctx.fillRect(s.x - sgn(s.vx) * 12, s.y - 1, 10, 2); ctx.fillStyle = '#ffe2a0'; }
}

function drawCrab(e, g) {
  const hot = CREATURES[e.type].hot, x = e.x, y = e.y, legs = Math.sin(e.t * 16) * 1.5;
  ctx.strokeStyle = hot ? '#ff9a4a' : '#d9573a'; ctx.lineWidth = 1.5;
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x + s * 4, y - 5); ctx.lineTo(x + s * (9 + i * 2), y - (i % 2 ? legs : -legs)); ctx.stroke(); }
  ctx.fillStyle = hot ? '#3a2a28' : '#e2643f'; ctx.beginPath(); ctx.ellipse(x, y - 6, 9, 5.5, 0, 0, 7); ctx.fill();
  if (hot) { ctx.strokeStyle = '#ff7b3a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - 6, y - 7); ctx.lineTo(x, y - 4); ctx.lineTo(x + 5, y - 8); ctx.stroke(); }
  ctx.fillStyle = hot ? '#ff9a4a' : '#ff8a5c';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(x + s * 11, y - 10 + Math.sin(e.t * 5 + s) * 1.5, 3, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#111'; ctx.fillRect(x - 3, y - 13, 1.6, 3); ctx.fillRect(x + 1.5, y - 13, 1.6, 3);
}

function drawJelly(e, g) {
  const x = e.x, y = e.y, pulse = Math.sin(e.t * 3) * 1.5;
  const gl = ctx.createRadialGradient(x, y - 2, 1, x, y - 2, 16);
  gl.addColorStop(0, 'rgba(255,160,230,0.45)'); gl.addColorStop(1, 'rgba(255,160,230,0)');
  ctx.fillStyle = gl; ctx.fillRect(x - 16, y - 18, 32, 32);
  ctx.fillStyle = 'rgba(255,170,235,0.85)'; ctx.beginPath(); ctx.arc(x, y - 2, 8 + pulse * 0.4, Math.PI, 0); ctx.quadraticCurveTo(x, y + 2, x - 8 - pulse * 0.4, y - 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,240,0.7)'; ctx.lineWidth = 1;
  for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(x + i * 3, y); ctx.quadraticCurveTo(x + i * 3 + Math.sin(e.t * 4 + i) * 3, y + 7, x + i * 3, y + 12); ctx.stroke(); }
}

function drawEel(e, g) {
  const x = e.x, y = e.y, d = e.dir;
  ctx.strokeStyle = '#4f7f3a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x + d * 12, y);
  for (let i = 1; i <= 5; i++) ctx.lineTo(x + d * 12 - d * i * 6, y + Math.sin(e.t * 8 - i) * 3);
  ctx.stroke(); ctx.lineCap = 'butt';
  ctx.fillStyle = '#8fc26a'; ctx.beginPath(); ctx.arc(x + d * 12, y, 4, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffe14d'; ctx.beginPath(); ctx.arc(x + d * 13.5, y - 1.5, 1.3, 0, 7); ctx.fill();
}

function drawPirate(e, g) {
  const gun = CREATURES[e.type].gun, x = e.x, y = e.y, d = e.dir;
  const step = Math.abs(Math.sin(e.t * (e.lunge > 0 ? 18 : 8))) * 2;
  ctx.fillStyle = '#2a2420'; ctx.fillRect(x - 4, y - 7, 3, 7 - step); ctx.fillRect(x + 1, y - 7, 3, 7 - (2 - step)); // legs
  ctx.fillStyle = gun ? '#2f4f8a' : '#8a2f2f'; ctx.fillRect(x - 5, y - 18, 10, 11);                            // coat
  ctx.fillStyle = '#f0f0f0'; ctx.fillRect(x - 5, y - 15, 10, 2);                                                  // stripe
  ctx.fillStyle = '#d9b08c'; ctx.beginPath(); ctx.arc(x, y - 22, 4.5, 0, 7); ctx.fill();                          // head
  ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.moveTo(x - 7, y - 24); ctx.lineTo(x + 7, y - 24); ctx.lineTo(x, y - 31); ctx.fill(); // hat
  ctx.fillRect(x + d * 1, y - 23.5, d * 3, 2);                                                                   // eye patch
  if (gun) {
    ctx.fillStyle = '#5a4a3a'; ctx.fillRect(x + (d > 0 ? 3 : -15), y - 16, 12, 3);
    if (e.aim > 0 && Math.sin(g.time * 30) > 0) { ctx.fillStyle = '#ffe2a0'; ctx.beginPath(); ctx.arc(x + d * 16, y - 15, 3, 0, 7); ctx.fill(); }
  } else {
    ctx.strokeStyle = '#dfe6ea'; ctx.lineWidth = 2; ctx.beginPath();
    const a = e.lunge > 0 ? -0.2 : -0.9;
    ctx.moveTo(x + d * 5, y - 14); ctx.lineTo(x + d * (5 + Math.cos(a) * 13), y - 14 + Math.sin(a) * 13); ctx.stroke();
  }
}

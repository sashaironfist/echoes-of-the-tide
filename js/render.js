/* Echoes of the Tide — canvas drawing. All shapes are drawn in code; no image files. */
'use strict';

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
let VIEW = 1; // canvas pixels per world pixel

/* Canvas resolution follows its on-screen size, capped so big or high-DPI screens
   don't make every frame fill millions of extra pixels. */
function fitCanvas() {
  const r = cv.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const w = Math.min(Math.round(r.width * dpr), 1920);
  const h = Math.round(w * r.height / Math.max(1, r.width));
  if (w < 2 || (w === cv.width && h === cv.height)) return;
  cv.width = w; cv.height = h;
  if (G) renderStatic(G.lv);
}

/* ---------- static layers (background + tiles), rendered once per level ---------- */
function seeded(n) { let s = n; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

function renderStatic(lv) {
  const WW = lv.W * T, HH = lv.H * T, S = Math.max(0.5, cv.width / WW);
  const layer = document.createElement('canvas');
  layer.width = Math.max(1, cv.width); layer.height = Math.max(1, Math.round(HH * S));
  const b = layer.getContext('2d'); b.scale(S, S);
  const t = b;
  const R = seeded(7);
  const grd = b.createLinearGradient(0, 0, 0, HH);
  grd.addColorStop(0, '#12434b'); grd.addColorStop(0.5, '#0a2c34'); grd.addColorStop(1, '#03151a');
  b.fillStyle = grd; b.fillRect(0, 0, WW, HH);
  // ruined arches
  b.fillStyle = 'rgba(120,190,180,0.06)';
  for (let i = 0; i < 6; i++) {
    const x = 40 + i * 160, w = 110, top = 70 + (i % 2) * 40;
    b.fillRect(x, top + 50, 16, HH); b.fillRect(x + w - 16, top + 50, 16, HH);
    b.beginPath(); b.arc(x + w / 2, top + 55, w / 2, Math.PI, 0); b.arc(x + w / 2, top + 55, w / 2 - 16, 0, Math.PI, true); b.fill();
  }
  // light shafts
  for (let i = 0; i < 5; i++) {
    const x = 80 + i * 200 + R() * 60;
    const sg = b.createLinearGradient(0, 0, 0, HH * 0.8);
    sg.addColorStop(0, 'rgba(190,255,240,0.10)'); sg.addColorStop(1, 'rgba(190,255,240,0)');
    b.fillStyle = sg; b.beginPath(); b.moveTo(x, 0); b.lineTo(x + 50, 0); b.lineTo(x + 150, HH * 0.8); b.lineTo(x + 60, HH * 0.8); b.fill();
  }
  for (let i = 0; i < 140; i++) { b.fillStyle = `rgba(200,255,245,${0.05 + R() * 0.12})`; b.fillRect(R() * WW, R() * HH, 1.5, 1.5); }

  for (let r = 0; r < lv.H; r++) for (let c = 0; c < lv.W; c++) {
    const k = lv.tile[r * lv.W + c], x = c * T, y = r * T;
    const at = (cc, rr) => (cc < 0 || rr < 0 || cc >= lv.W || rr >= lv.H ? TILE.ROCK : lv.tile[rr * lv.W + cc]);
    if (k === TILE.ROCK) {
      t.fillStyle = '#28403f'; t.fillRect(x, y, T, T);
      t.fillStyle = '#1b2d2e';
      const off = r % 2 ? 0 : T / 2;
      t.fillRect(x, y + T / 2 - 1, T, 2);
      t.fillRect(x + ((off + 6) % T), y, 2, T / 2); t.fillRect(x + ((off + 18) % T), y + T / 2, 2, T / 2);
      t.fillStyle = 'rgba(255,255,255,0.04)'; t.fillRect(x + 2, y + 2, T - 4, 3);
      if (at(c, r - 1) !== TILE.ROCK) { // mossy, coral-flecked top edge
        t.fillStyle = '#4f7d63'; t.fillRect(x, y, T, 4);
        t.fillStyle = '#6aa57d'; t.fillRect(x, y, T, 2);
        if (R() < 0.35) { t.fillStyle = R() < 0.5 ? '#ff8a6b' : '#f4c56a'; t.beginPath(); t.arc(x + 4 + R() * 16, y - 1, 2 + R() * 1.5, 0, 7); t.fill(); }
      }
      if (at(c, r + 1) !== TILE.ROCK) { t.fillStyle = '#132223'; t.fillRect(x, y + T - 3, T, 3); }
    } else if (k === TILE.LEDGE) {
      t.fillStyle = '#7a5a35'; t.fillRect(x, y, T, 7);
      t.fillStyle = '#a07a4a'; t.fillRect(x, y, T, 2);
      t.fillStyle = '#4b3720'; t.fillRect(x, y + 6, T, 1.5); t.fillRect(x + (c % 2 ? 4 : 16), y + 7, 3, 6);
    } else if (k === TILE.LADDER) {
      t.fillStyle = '#9c7b4b'; t.fillRect(x + 5, y, 2.5, T); t.fillRect(x + T - 7.5, y, 2.5, T);
      t.fillStyle = '#c29a5e'; for (let i = 3; i < T; i += 7) t.fillRect(x + 5, y + i, T - 10, 2);
    }
  }
  lv.layer = layer;
  lv.waterGrad = null;
}

/* Pearl glow, drawn once and stamped for every pearl. */
const PEARL_SPRITE = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), m = 32;
  const gl = x.createRadialGradient(m, m, 2, m, m, 30);
  gl.addColorStop(0, 'rgba(235,225,255,0.75)'); gl.addColorStop(1, 'rgba(200,180,255,0)');
  x.fillStyle = gl; x.beginPath(); x.arc(m, m, 30, 0, 7); x.fill();
  const cg = x.createRadialGradient(m - 3, m - 3, 1, m, m, 11);
  cg.addColorStop(0, '#ffffff'); cg.addColorStop(1, '#b9c8ff');
  x.fillStyle = cg; x.beginPath(); x.arc(m, m, 10, 0, 7); x.fill();
  return c;
})();

/* ---------- per-frame drawing ---------- */
function render() {
  const g = G; if (!g) return;
  const lv = g.lv, WW = lv.W * T, HH = lv.H * T;
  if (!lv.layer || lv.layer.width !== cv.width) renderStatic(lv);
  VIEW = cv.width / WW;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(lv.layer, 0, 0); // 1:1 copy, no scaling
  ctx.setTransform(VIEW, 0, 0, VIEW, 0, 0);
  drawZones(g);
  drawTierMarks(g);
  for (const v of lv.vents) drawVent(g, v);
  for (const b of lv.banks) drawBank(g, b);
  for (const gt of lv.gates) drawGate(g, gt);
  for (const l of lv.levers) drawLever(g, l);
  for (const e of g.pearls) drawPearl(g, e);
  for (const h of g.hooks) drawHook(h);
  for (const b of g.bells) drawBell(g, b);
  for (const p of g.players) { if (p.jet > 0 || p.netJet) drawJet(p); drawDiver(g, p); }
  drawParts(g);
  // one water pass: tint everything below the surface, then the shining edge
  if (!lv.waterGrad) {
    lv.waterGrad = ctx.createLinearGradient(0, 0, 0, HH);
    lv.waterGrad.addColorStop(0, 'rgba(30,150,165,0.30)'); lv.waterGrad.addColorStop(1, 'rgba(2,30,50,0.55)');
  }
  const pts = surfacePoints(g);
  ctx.beginPath(); ctx.moveTo(0, HH);
  for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.lineTo(WW, HH); ctx.closePath();
  ctx.fillStyle = lv.waterGrad; ctx.fill();
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) i ? ctx.lineTo(pts[i], pts[i + 1]) : ctx.moveTo(pts[i], pts[i + 1]);
  ctx.strokeStyle = 'rgba(190,255,248,0.7)'; ctx.lineWidth = 1.5; ctx.stroke();
  for (const p of g.players) drawTag(g, p);
  drawTexts(g);
  drawBanner(g);
}

let SURF_PTS = null;
function surfacePoints(g) {
  const W = g.lv.W, WW = W * T, t = g.time, step = 12, n = Math.floor(WW / step) + 1;
  if (!SURF_PTS || SURF_PTS.length !== n * 2) SURF_PTS = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = i * step, f = x / T - 0.5, c0 = clamp(fl(f), 0, W - 1), c1 = clamp(c0 + 1, 0, W - 1), k = clamp(f - fl(f), 0, 1);
    SURF_PTS[i * 2] = x;
    SURF_PTS[i * 2 + 1] = g.surf[c0] * (1 - k) + g.surf[c1] * k + Math.sin(x * 0.045 + t * 2.2) * 2.2 + Math.sin(x * 0.11 - t * 1.3) * 1.1;
  }
  return SURF_PTS;
}

function drawTierMarks(g) {
  const lv = g.lv;
  ctx.font = '600 10px "Chakra Petch", sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  for (let L = lv.minLevel; L <= lv.maxLevel; L++) {
    const y = levelY(L), on = L === g.level, next = L === g.level + g.tideDir;
    ctx.fillStyle = on ? '#bffcf2' : next ? 'rgba(255,210,63,0.9)' : 'rgba(190,255,248,0.35)';
    ctx.fillRect(0, y - 1, on ? 18 : 10, 2);
    ctx.fillText(`${L}`, 2, y - 7);
  }
  // forecast arrow on the left wall during the last 3 s
  if (g.state === 'play' && g.tideT < 3 && Math.sin(g.time * 12) > 0) {
    const y = levelY(g.level) - 22;
    ctx.fillStyle = '#ffd23f'; ctx.beginPath();
    if (g.tideDir > 0) { ctx.moveTo(4, y + 6); ctx.lineTo(12, y - 4); ctx.lineTo(20, y + 6); }
    else { ctx.moveTo(4, y - 4); ctx.lineTo(12, y + 6); ctx.lineTo(20, y - 4); }
    ctx.fill();
  }
}

function drawZones(g) {
  for (const z of g.zones) {
    const x0 = Math.max(0, z.c0) * T, x1 = (Math.min(g.lv.W - 1, z.c1) + 1) * T, a = Math.min(1, z.t / 0.6);
    const col = z.type === 'pump' ? '79,209,255' : '255,179,71';
    ctx.fillStyle = `rgba(${col},${0.07 * a})`; ctx.fillRect(x0, 0, x1 - x0, g.lv.H * T);
    ctx.strokeStyle = `rgba(${col},${0.55 * a})`; ctx.setLineDash(z.type === 'pump' ? [4, 6] : [10, 4]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x0, g.lv.H * T); ctx.moveTo(x1, 0); ctx.lineTo(x1, g.lv.H * T); ctx.stroke(); ctx.setLineDash([]);
    // timer pip at the surface
    const y = z.type === 'anchor' ? z.lockY : g.surf[clamp(fl((z.c0 + z.c1) / 2), 0, g.lv.W - 1)];
    ctx.fillStyle = `rgba(${col},${0.9 * a})`; ctx.fillRect((x0 + x1) / 2 - 24, y - 10, 48 * (z.t / z.max), 3);
    if (z.type === 'anchor') {
      const cx = (x0 + x1) / 2; ctx.strokeStyle = `rgba(${col},${a})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, y - 20, 5, Math.PI * 0.15, Math.PI * 0.85); ctx.moveTo(cx, y - 30); ctx.lineTo(cx, y - 15); ctx.moveTo(cx - 4, y - 27); ctx.lineTo(cx + 4, y - 27); ctx.stroke();
    }
  }
}

function label(txt, x, y, col = 'rgba(230,250,245,0.75)') {
  ctx.font = '600 10px "Chakra Petch", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = col; ctx.fillText(txt, x, y);
}

function drawBank(g, b) {
  const x = b.c * T + T / 2, y = (b.r + 1) * T, pulse = 0.5 + Math.sin(g.time * 3) * 0.5;
  const gl = ctx.createRadialGradient(x, y - 12, 2, x, y - 12, 30);
  gl.addColorStop(0, `rgba(255,236,200,${0.35 + pulse * 0.2})`); gl.addColorStop(1, 'rgba(255,236,200,0)');
  ctx.fillStyle = gl; ctx.fillRect(x - 30, y - 42, 60, 42);
  ctx.fillStyle = '#6b5a44'; ctx.fillRect(x - 9, y - 6, 18, 6);
  ctx.fillStyle = '#f3c6a0'; ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.arc(x, y - 6, 13, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#c98f6a'; ctx.lineWidth = 1.2;
  for (let i = 1; i < 6; i++) { const a = Math.PI + i * Math.PI / 6; ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + Math.cos(a) * 13, y - 6 + Math.sin(a) * 13); ctx.stroke(); }
  label('Bank', x, y - 24, '#ffe9cf');
}

function drawVent(g, v) {
  const x = v.c * T, y = (v.r + 1) * T, on = ventActive(g, v);
  if (on) {
    const top = Math.max(v.top * T, g.surf[v.c]);
    ctx.fillStyle = 'rgba(200,255,250,0.09)'; ctx.fillRect(x + 2, top, T - 4, y - top);
  }
  ctx.fillStyle = '#3a4a4c'; ctx.fillRect(x - 2, y - 6, T + 4, 6);
  ctx.fillStyle = on ? '#9ff5e8' : '#22383a';
  for (let i = 0; i < 4; i++) ctx.fillRect(x + 1 + i * 6, y - 5, 3, 4);
  label(on ? 'Air vent' : 'Vent (recharging)', x + T / 2, y - 10, on ? '#d4fff8' : 'rgba(200,230,225,0.5)');
}

function drawGate(g, gt) {
  const x = gt.c * T, y = gt.r * T, open = g.chan[gt.ch], col = CHANNEL_COLORS[gt.ch];
  if (open) {
    ctx.strokeStyle = col; ctx.globalAlpha = 0.3; ctx.setLineDash([3, 3]); ctx.strokeRect(x + 1, y + 1, T - 2, T - 2); ctx.setLineDash([]); ctx.globalAlpha = 1;
    return;
  }
  ctx.fillStyle = '#2b3236'; ctx.fillRect(x, y, T, T);
  ctx.fillStyle = '#56626a';
  for (let i = 2; i < T; i += 6) { ctx.fillRect(x + i, y, 2.5, T); ctx.fillRect(x, y + i, T, 2.5); }
  ctx.fillStyle = col; ctx.fillRect(x + T / 2 - 2, y + T / 2 - 2, 4, 4);
}

function drawLever(g, l) {
  const x = l.c * T + T / 2, y = (l.r + 1) * T, open = g.chan[l.ch], col = CHANNEL_COLORS[l.ch];
  const a = (open ? -0.7 : 0.7) * (1 - l.anim * 0.6);
  ctx.fillStyle = '#4a5558'; ctx.fillRect(x - 7, y - 5, 14, 5);
  ctx.strokeStyle = '#c9d4d6'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + Math.sin(a) * 13, y - 4 - Math.cos(a) * 13); ctx.stroke();
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + Math.sin(a) * 13, y - 4 - Math.cos(a) * 13, 3.5, 0, 7); ctx.fill();
  label('Lever', x, y - 22, col);
}

function drawPearl(g, e) {
  const pulse = (g.time * 0.42 + e.ph) % 1;
  ctx.strokeStyle = `rgba(217,201,255,${(1 - pulse) * 0.5})`; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(e.x, e.y, 6 + pulse * 26, 0, 7); ctx.stroke();
  ctx.drawImage(PEARL_SPRITE, e.x - 16, e.y - 16, 32, 32);
}

function drawBell(g, b) {
  const a = Math.min(1, b.t / 0.8), wob = Math.sin(g.time * 3) * 1.5;
  ctx.fillStyle = `rgba(200,240,255,${0.16 * a})`;
  ctx.strokeStyle = `rgba(200,240,255,${0.75 * a})`; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(b.x, b.y + 6, b.r + wob, Math.PI, 0); ctx.lineTo(b.x + b.r + wob, b.y + 14); ctx.lineTo(b.x - b.r - wob, b.y + 14); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = `rgba(200,240,255,${0.9 * a})`; ctx.fillRect(b.x - 18, b.y + 18, 36 * (b.t / b.max), 3);
}

function drawJet(p) {
  const dx = p.vx, dy = p.vy, d = Math.hypot(dx, dy) || 1;
  const g2 = ctx.createLinearGradient(p.cx, p.cy, p.cx - dx / d * 40, p.cy - dy / d * 40);
  g2.addColorStop(0, 'rgba(126,232,255,0.7)'); g2.addColorStop(1, 'rgba(126,232,255,0)');
  ctx.strokeStyle = g2; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(p.cx, p.cy); ctx.lineTo(p.cx - dx / d * 40, p.cy - dy / d * 40); ctx.stroke(); ctx.lineCap = 'butt';
}

function drawHook(h) {
  const o = h.owner;
  ctx.strokeStyle = 'rgba(240,230,210,0.85)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(o.cx, o.cy); ctx.lineTo(h.x, h.y); ctx.stroke();
  ctx.fillStyle = '#ff5d8f'; ctx.beginPath(); ctx.arc(h.x, h.y, 3.5, 0, 7); ctx.fill();
}

function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); ctx.fill(); }

function drawDiver(g, p) {
  ctx.save();
  ctx.translate(p.cx, p.y + p.h / 2);
  if (p.stranded) { ctx.rotate(Math.PI * 0.85 + Math.sin(g.time * 2) * 0.12); ctx.globalAlpha = 0.7; }
  else if (p.inWater && !p.onGround) ctx.rotate(clamp(p.vx / 420, -0.3, 0.3) * p.face);
  ctx.scale(p.face, 1);
  if (p.stun > 0) ctx.rotate(Math.sin(g.time * 40) * 0.15);
  const walk = p.onGround && Math.abs(p.vx) > 10 ? Math.sin(p.anim * 14) * 2.5 : p.inWater ? Math.sin(p.anim * 9) * 2 : 0;
  // legs
  ctx.fillStyle = '#3b4248'; rr(-5, 5, 4, 5 + walk * 0.4, 1.5); rr(1, 5, 4, 5 - walk * 0.4, 1.5);
  // fins when swimming
  if (p.inWater && !p.onGround) { ctx.fillStyle = p.role.tint; ctx.globalAlpha *= 0.8; rr(-8 + walk, 9, 6, 2, 1); rr(2 - walk, 9, 6, 2, 1); ctx.globalAlpha = p.stranded ? 0.7 : 1; }
  // tank in role colour
  ctx.fillStyle = p.role.tint; rr(-10, -4, 5, 10, 2);
  // body
  ctx.fillStyle = '#c79a46'; rr(-6, -3, 12, 10, 3);
  ctx.fillStyle = '#8a6526'; ctx.fillRect(-6, 2, 12, 1.5);
  // helmet
  ctx.fillStyle = '#e0b85c'; ctx.beginPath(); ctx.arc(0, -6, 7.5, 0, 7); ctx.fill();
  ctx.strokeStyle = '#7a5a22'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = '#7a5a22'; for (const a of [-2.4, -0.7, 1.6]) { ctx.beginPath(); ctx.arc(Math.cos(a) * 6.2, -6 + Math.sin(a) * 6.2, 0.9, 0, 7); ctx.fill(); }
  // visor in player colour
  ctx.fillStyle = p.stranded ? '#555d63' : p.color; ctx.beginPath(); ctx.arc(2.5, -6, 4.3, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.beginPath(); ctx.arc(3.8, -7.6, 1.4, 0, 7); ctx.fill();
  if (p.stranded) { ctx.strokeStyle = '#ffb3a1'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(0.5, -8); ctx.lineTo(4.5, -4); ctx.moveTo(4.5, -8); ctx.lineTo(0.5, -4); ctx.stroke(); }
  ctx.restore();
  // carried pearls in a net bag
  for (let i = 0; i < Math.min(p.carry, 6); i++) {
    ctx.fillStyle = '#eef0ff';
    ctx.beginPath(); ctx.arc(p.cx - p.face * (9 + (i % 3) * 3.5), p.y + 15 - fl(i / 3) * 3.5, 2, 0, 7); ctx.fill();
  }
}

function drawTag(g, p) {
  const x = p.cx, y = p.y - 7;
  ctx.font = '700 10px "Chakra Petch", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = p.color; ctx.fillText(p.name, x, y - 5);
  if (p.o2 < CFG.o2Max && !p.stranded) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x - 12, y - 2, 24, 3.5);
    ctx.fillStyle = p.o2 < 25 ? (Math.sin(g.time * 14) > 0 ? '#ff5d5d' : '#ffb3a1') : p.o2 < 50 ? '#ffd23f' : '#7cf0de';
    ctx.fillRect(x - 12, y - 2, 24 * p.o2 / CFG.o2Max, 3.5);
  }
  if (!p.bot && !p.stranded && p.ctx.k !== 'gadget') {
    const t = { lever: 'Flip', grab: 'Grab', bump: 'Bump' }[p.ctx.k];
    ctx.font = '600 9px "Chakra Petch", sans-serif'; ctx.fillStyle = '#ffffff'; ctx.fillText(t, x, y - 16);
  }
}

function drawParts(g) {
  for (const q of g.parts) {
    const a = q.life / q.max;
    if (q.type === 'bubble') { ctx.strokeStyle = `rgba(210,255,250,${0.6 * a})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 7); ctx.stroke(); }
    else if (q.type === 'ring') { ctx.strokeStyle = q.color; ctx.globalAlpha = a; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q.x, q.y, 6 + (1 - a) * 40, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
    else { ctx.fillStyle = q.color; ctx.globalAlpha = a; ctx.fillRect(q.x - 1, q.y - 1, 2.5, 2.5); ctx.globalAlpha = 1; }
  }
}

function drawTexts(g) {
  ctx.font = '700 11px "Chakra Petch", sans-serif'; ctx.textAlign = 'center';
  for (const t of g.texts) {
    ctx.globalAlpha = Math.min(1, t.t * 1.5);
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillText(t.txt, t.x + 1, t.y + 1);
    ctx.fillStyle = t.color; ctx.fillText(t.txt, t.x, t.y);
  }
  ctx.globalAlpha = 1;
}

function drawBanner(g) {
  if (g.demo) return;
  const cx = g.lv.W * T / 2, cy = g.lv.H * T * 0.42;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (g.state === 'countdown') {
    const n = Math.ceil(g.countdown), f = g.countdown % 1;
    ctx.font = '700 72px "Chakra Petch", sans-serif';
    ctx.globalAlpha = 0.4 + f * 0.6; ctx.fillStyle = '#f2fbf8'; ctx.fillText(String(n), cx, cy); ctx.globalAlpha = 1;
    return;
  }
  const b = g.banner; if (!b) return;
  ctx.globalAlpha = Math.min(1, b.t * 2);
  ctx.font = '700 38px "Chakra Petch", sans-serif'; ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillText(b.txt, cx + 2, cy + 2);
  ctx.fillStyle = '#f2fbf8'; ctx.fillText(b.txt, cx, cy);
  if (b.sub) { ctx.font = '600 15px "Chakra Petch", sans-serif'; ctx.fillStyle = '#bffcf2'; ctx.fillText(b.sub, cx, cy + 32); }
  ctx.globalAlpha = 1;
}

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

/* ---------- themes: each dungeon's look. Add one here and name it in a level's theme. ---------- */
const THEMES = {
  nave: { // ruined stone church
    bg: ['#12434b', '#0a2c34', '#03151a'], tile: 'brick', rock: ['#28403f', '#1b2d2e'], top: ['#4f7d63', '#6aa57d'], deco: 'arches',
    ledge: ['#7a5a35', '#a07a4a', '#4b3720'], ladder: ['#9c7b4b', '#c29a5e'], water: ['rgba(30,150,165,0.30)', 'rgba(2,30,50,0.55)'], edge: 'rgba(190,255,248,0.7)',
  },
  cistern: { // tiled Roman reservoir
    bg: ['#1a3b57', '#0f2740', '#06121f'], tile: 'tiles', rock: ['#4b6a86', '#2c445c'], top: ['#7fa7c6', '#a9cbe3'], deco: 'pipes',
    ledge: ['#5d6d7a', '#8fa3b3', '#36424c'], ladder: ['#8b98a3', '#b7c4ce'], water: ['rgba(60,130,210,0.30)', 'rgba(5,20,60,0.58)'], edge: 'rgba(200,230,255,0.75)',
  },
  spiral: { // living coral cave
    bg: ['#2a3f4e', '#1a2c3a', '#0b141c'], tile: 'coral', outside: ['#4a2636', '#5c3044'], rock: ['#7a4a5a', '#5a3042'], top: ['#ff8fa3', '#ffc2cc'], deco: 'kelp',
    ledge: ['#a85a6e', '#e08aa0', '#6a3040'], ladder: ['#4f8f6f', '#7cc39b'], water: ['rgba(40,170,150,0.28)', 'rgba(5,40,45,0.55)'], edge: 'rgba(200,255,235,0.7)',
  },
  gallery: { // drowned marble palace
    bg: ['#2b4f55', '#173338', '#081a1d'], tile: 'marble', outside: ['#0b2228', '#0f2b33'], rock: ['#c9cfc8', '#9aa39b'], top: ['#e9ede6', '#ffffff'], deco: 'columns',
    ledge: ['#b8a27a', '#e0cfa4', '#7a6a4a'], ladder: ['#c8b07a', '#efdcaa'], water: ['rgba(40,200,200,0.26)', 'rgba(5,50,60,0.52)'], edge: 'rgba(220,255,255,0.8)',
  },
  shafts: { // volcanic vents
    bg: ['#2c2324', '#1a1416', '#0a0708'], tile: 'basalt', outside: ['#2a201e', '#3a2b26'], rock: ['#2f2b2e', '#1c191b'], top: ['#ff7b3a', '#ffb066'], deco: 'embers',
    ledge: ['#4a3b33', '#6d5649', '#2a201b'], ladder: ['#6a6a6a', '#9a9a9a'], water: ['rgba(90,120,140,0.30)', 'rgba(10,10,25,0.6)'], edge: 'rgba(255,210,170,0.7)',
  },
  wreck: { // sinking pirate galleon
    bg: ['#0f3a4a', '#08242f', '#02101a'], tile: 'planks', rock: ['#6b4a2b', '#4a311b'], top: ['#8a6538', '#a77d48'], deco: 'ship',
    ledge: ['#7d5a32', '#a47a46', '#4a3420'], ladder: ['#c9b48a', '#e6d3a6'], rope: true, water: ['rgba(40,120,110,0.34)', 'rgba(5,25,30,0.62)'], edge: 'rgba(200,250,235,0.7)',
  },
};

/* Backdrops: drawn once behind the tiles. */
const BACKDROPS = {
  arches(b, WW, HH) {
    b.fillStyle = 'rgba(120,190,180,0.06)';
    for (let i = 0; i < 6; i++) {
      const x = 40 + i * 160, w = 110, top = 70 + (i % 2) * 40;
      b.fillRect(x, top + 50, 16, HH); b.fillRect(x + w - 16, top + 50, 16, HH);
      b.beginPath(); b.arc(x + w / 2, top + 55, w / 2, Math.PI, 0); b.arc(x + w / 2, top + 55, w / 2 - 16, 0, Math.PI, true); b.fill();
    }
  },
  pipes(b, WW, HH, R) {
    b.strokeStyle = 'rgba(150,190,230,0.08)'; b.lineWidth = 14;
    for (let i = 0; i < 5; i++) { const y = 90 + i * 110; b.beginPath(); b.moveTo(0, y); b.lineTo(WW, y + (R() - 0.5) * 30); b.stroke(); }
    b.lineWidth = 10;
    for (let i = 0; i < 7; i++) { const x = 60 + i * 140; b.beginPath(); b.moveTo(x, 0); b.lineTo(x, HH); b.stroke(); }
    b.fillStyle = 'rgba(150,190,230,0.1)';
    for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) { b.beginPath(); b.arc(60 + i * 140, 90 + j * 110, 10, 0, 7); b.fill(); }
  },
  kelp(b, WW, HH, R) {
    for (let i = 0; i < 26; i++) {
      const x = R() * WW, h = 120 + R() * 260; b.strokeStyle = `rgba(90,190,120,${0.07 + R() * 0.07})`; b.lineWidth = 4 + R() * 4;
      b.beginPath(); b.moveTo(x, HH);
      for (let y = 0; y < h; y += 20) b.lineTo(x + Math.sin(y * 0.05 + i) * 10, HH - y);
      b.stroke();
    }
    for (let i = 0; i < 30; i++) { b.fillStyle = `rgba(255,140,170,${0.05 + R() * 0.06})`; b.beginPath(); b.arc(R() * WW, HH - R() * 160, 6 + R() * 14, 0, 7); b.fill(); }
  },
  columns(b, WW, HH) {
    b.fillStyle = 'rgba(230,240,235,0.07)';
    for (let i = 0; i < 9; i++) {
      const x = 30 + i * 110; b.fillRect(x, 40, 26, HH);
      b.fillRect(x - 8, 34, 42, 10);
      for (let k = 0; k < 3; k++) b.fillRect(x + 4 + k * 8, 50, 2, HH);
    }
    b.fillRect(0, 26, WW, 10);
  },
  embers(b, WW, HH, R) {
    for (let i = 0; i < 9; i++) {
      const x = R() * WW, y = HH * (0.3 + R() * 0.7);
      const gl = b.createRadialGradient(x, y, 2, x, y, 70 + R() * 60);
      gl.addColorStop(0, 'rgba(255,110,40,0.16)'); gl.addColorStop(1, 'rgba(255,110,40,0)');
      b.fillStyle = gl; b.fillRect(x - 140, y - 140, 280, 280);
    }
    b.strokeStyle = 'rgba(255,140,60,0.08)'; b.lineWidth = 2;
    for (let i = 0; i < 14; i++) { let x = R() * WW, y = R() * HH; b.beginPath(); b.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (R() - 0.5) * 60; y += R() * 40; b.lineTo(x, y); } b.stroke(); }
  },
  ship(b, WW, HH, R) {
    // sea beyond the hull, a far-off reef, and masts rising from the deck
    b.fillStyle = 'rgba(160,220,230,0.05)';
    for (let i = 0; i < 8; i++) { b.beginPath(); b.ellipse(R() * WW, HH - 10, 60 + R() * 90, 30 + R() * 40, 0, Math.PI, 0); b.fill(); }
    b.fillStyle = 'rgba(70,45,25,0.55)';
    for (const x of [WW * 0.3, WW * 0.7]) {
      b.fillRect(x - 5, 0, 10, 4.5 * T);
      b.fillRect(x - 70, 1.2 * T, 140, 5);
      b.fillStyle = 'rgba(220,210,180,0.12)'; b.beginPath(); b.moveTo(x - 64, 1.2 * T + 5); b.quadraticCurveTo(x, 3.2 * T, x + 64, 1.2 * T + 5); b.lineTo(x + 58, 3.5 * T); b.lineTo(x - 58, 3.5 * T); b.fill();
      b.fillStyle = 'rgba(70,45,25,0.55)';
    }
    // inside the hull: ribs
    b.fillStyle = 'rgba(90,60,30,0.18)';
    for (let i = 0; i < 12; i++) b.fillRect(110 + i * 70, 4 * T, 10, HH);
  },
};

/* Tile textures for solid rock. */
const TILE_STYLES = {
  brick(t, x, y, c, r, th) {
    t.fillStyle = th.rock[0]; t.fillRect(x, y, T, T);
    t.fillStyle = th.rock[1];
    const off = r % 2 ? 0 : T / 2;
    t.fillRect(x, y + T / 2 - 1, T, 2);
    t.fillRect(x + ((off + 6) % T), y, 2, T / 2); t.fillRect(x + ((off + 18) % T), y + T / 2, 2, T / 2);
    t.fillStyle = 'rgba(255,255,255,0.04)'; t.fillRect(x + 2, y + 2, T - 4, 3);
  },
  tiles(t, x, y, c, r, th) {
    t.fillStyle = th.rock[1]; t.fillRect(x, y, T, T);
    t.fillStyle = (c + r) % 2 ? th.rock[0] : '#55789a';
    t.fillRect(x + 1, y + 1, T / 2 - 2, T / 2 - 2); t.fillRect(x + T / 2 + 1, y + T / 2 + 1, T / 2 - 2, T / 2 - 2);
    t.fillStyle = (c + r) % 2 ? '#55789a' : th.rock[0];
    t.fillRect(x + T / 2 + 1, y + 1, T / 2 - 2, T / 2 - 2); t.fillRect(x + 1, y + T / 2 + 1, T / 2 - 2, T / 2 - 2);
    t.fillStyle = 'rgba(255,255,255,0.08)'; t.fillRect(x + 2, y + 2, 4, 2);
  },
  coral(t, x, y, c, r, th, R) {
    t.fillStyle = th.rock[0]; t.fillRect(x, y, T, T);
    for (let i = 0; i < 5; i++) { t.fillStyle = R() < 0.5 ? th.rock[1] : '#8f5a6c'; t.beginPath(); t.arc(x + R() * T, y + R() * T, 2 + R() * 4, 0, 7); t.fill(); }
    t.fillStyle = 'rgba(255,220,230,0.08)'; for (let i = 0; i < 4; i++) t.fillRect(x + R() * T, y + R() * T, 1.5, 1.5);
  },
  marble(t, x, y, c, r, th, R) {
    t.fillStyle = th.rock[0]; t.fillRect(x, y, T, T);
    t.strokeStyle = 'rgba(120,130,125,0.35)'; t.lineWidth = 0.8;
    t.beginPath(); let px = x + R() * T, py = y; t.moveTo(px, py); for (let k = 0; k < 3; k++) { px += (R() - 0.5) * 12; py += T / 3; t.lineTo(px, py); } t.stroke();
    t.fillStyle = th.rock[1]; if (c % 2 === 0) t.fillRect(x, y, 1, T); t.fillRect(x, y + T - 1, T, 1);
  },
  basalt(t, x, y, c, r, th, R) {
    t.fillStyle = th.rock[0]; t.fillRect(x, y, T, T);
    t.fillStyle = th.rock[1]; t.beginPath(); t.moveTo(x + T / 2, y + 1); t.lineTo(x + T - 1, y + T / 3); t.lineTo(x + T - 1, y + T - 1); t.lineTo(x + 1, y + T - 1); t.lineTo(x + 1, y + T / 3); t.closePath(); t.fill();
    if (R() < 0.25) { t.strokeStyle = 'rgba(255,120,40,0.55)'; t.lineWidth = 1; t.beginPath(); t.moveTo(x + R() * T, y + 3); t.lineTo(x + R() * T, y + T / 2); t.lineTo(x + R() * T, y + T - 3); t.stroke(); }
  },
  planks(t, x, y, c, r, th, R) {
    t.fillStyle = th.rock[0]; t.fillRect(x, y, T, T);
    t.fillStyle = th.rock[1];
    for (let k = 0; k < 3; k++) t.fillRect(x, y + k * 8 + 7, T, 1.2); // plank seams
    t.fillRect(x + ((r * 7 + c * 13) % T), y, 1.2, T);                 // butt joint
    t.fillStyle = 'rgba(255,220,170,0.07)'; for (let k = 0; k < 3; k++) t.fillRect(x, y + k * 8 + 1, T, 1);
    t.fillStyle = '#2a1a0c'; if (R() < 0.3) { t.beginPath(); t.arc(x + 4 + R() * 16, y + 4 + fl(R() * 3) * 8, 0.9, 0, 7); t.fill(); } // nail heads
  },
};

function renderStatic(lv) {
  const WW = lv.W * T, HH = lv.H * T, S = Math.max(0.5, cv.width / WW);
  const th = THEMES[lv.def.theme] || THEMES.nave;
  const layer = document.createElement('canvas');
  layer.width = Math.max(1, cv.width); layer.height = Math.max(1, Math.round(HH * S));
  const b = layer.getContext('2d'); b.scale(S, S);
  const t = b;
  const R = seeded(7);
  const grd = b.createLinearGradient(0, 0, 0, HH);
  grd.addColorStop(0, th.bg[0]); grd.addColorStop(0.5, th.bg[1]); grd.addColorStop(1, th.bg[2]);
  b.fillStyle = grd; b.fillRect(0, 0, WW, HH);
  (BACKDROPS[th.deco] || BACKDROPS.arches)(b, WW, HH, R);
  // light shafts
  for (let i = 0; i < 5; i++) {
    const x = 80 + i * 200 + R() * 60;
    const sg = b.createLinearGradient(0, 0, 0, HH * 0.8);
    sg.addColorStop(0, 'rgba(190,255,240,0.10)'); sg.addColorStop(1, 'rgba(190,255,240,0)');
    b.fillStyle = sg; b.beginPath(); b.moveTo(x, 0); b.lineTo(x + 50, 0); b.lineTo(x + 150, HH * 0.8); b.lineTo(x + 60, HH * 0.8); b.fill();
  }
  for (let i = 0; i < 140; i++) { b.fillStyle = `rgba(200,255,245,${0.05 + R() * 0.12})`; b.fillRect(R() * WW, R() * HH, 1.5, 1.5); }

  const style = TILE_STYLES[th.tile] || TILE_STYLES.brick;
  const solid = (cc, rr) => cc < 0 || rr < 0 || cc >= lv.W || rr >= lv.H || (lv.tile[rr * lv.W + cc] === TILE.ROCK && !lv.outside[rr * lv.W + cc]);
  for (let r = 0; r < lv.H; r++) for (let c = 0; c < lv.W; c++) {
    const i = r * lv.W + c, k = lv.tile[i], x = c * T, y = r * T;
    if (lv.outside[i]) {
      if (th.outside) { // solid bedrock beyond the walls (caves, volcanoes)
        t.fillStyle = th.outside[0]; t.fillRect(x, y, T, T);
        t.fillStyle = th.outside[1]; for (let s = 0; s < 3; s++) { t.beginPath(); t.arc(x + R() * T, y + R() * T, 2 + R() * 5, 0, 7); t.fill(); }
        // lit rim where the bedrock meets open cave
        const open = (cc, rr) => cc >= 0 && rr >= 0 && cc < lv.W && rr < lv.H && !lv.outside[rr * lv.W + cc] && lv.tile[rr * lv.W + cc] !== TILE.ROCK;
        t.fillStyle = th.top[0];
        if (open(c + 1, r)) t.fillRect(x + T - 3, y, 3, T);
        if (open(c - 1, r)) t.fillRect(x, y, 3, T);
        if (open(c, r + 1)) t.fillRect(x, y + T - 3, T, 3);
        if (open(c, r - 1)) t.fillRect(x, y, T, 3);
      }
      continue; // otherwise open sea: the backdrop shows through
    }
    if (k === TILE.ROCK) {
      style(t, x, y, c, r, th, R);
      if (!solid(c, r - 1) && !(r > 0 && lv.outside[i - lv.W])) { // lit top edge with growth
        t.fillStyle = th.top[0]; t.fillRect(x, y, T, 4);
        t.fillStyle = th.top[1]; t.fillRect(x, y, T, 2);
        if (th.tile !== 'planks' && R() < 0.35) { t.fillStyle = R() < 0.5 ? '#ff8a6b' : '#f4c56a'; t.beginPath(); t.arc(x + 4 + R() * 16, y - 1, 2 + R() * 1.5, 0, 7); t.fill(); }
      }
      if (!solid(c, r + 1)) { t.fillStyle = 'rgba(0,0,0,0.35)'; t.fillRect(x, y + T - 3, T, 3); }
      // outer hull edge: dark tarred outline facing the sea
      for (const [dc, dr, fx, fy, fw, fh] of [[-1, 0, 0, 0, 3, T], [1, 0, T - 3, 0, 3, T], [0, 1, 0, T - 3, T, 3]]) {
        const cc = c + dc, rr = r + dr;
        if (cc >= 0 && rr >= 0 && cc < lv.W && rr < lv.H && lv.outside[rr * lv.W + cc]) { t.fillStyle = th.outside ? 'rgba(0,0,0,0.45)' : '#1e140b'; t.fillRect(x + fx, y + fy, fw, fh); }
      }
    } else if (k === TILE.LEDGE) {
      t.fillStyle = th.ledge[0]; t.fillRect(x, y, T, 7);
      t.fillStyle = th.ledge[1]; t.fillRect(x, y, T, 2);
      t.fillStyle = th.ledge[2]; t.fillRect(x, y + 6, T, 1.5); t.fillRect(x + (c % 2 ? 4 : 16), y + 7, 3, 6);
    } else if (k === TILE.LADDER) {
      if (th.rope) { // rope ladder
        t.strokeStyle = th.ladder[1]; t.lineWidth = 1.5;
        t.beginPath(); t.moveTo(x + 6, y); t.quadraticCurveTo(x + 5, y + T / 2, x + 6, y + T); t.moveTo(x + T - 6, y); t.quadraticCurveTo(x + T - 5, y + T / 2, x + T - 6, y + T); t.stroke();
        t.fillStyle = th.ladder[0]; for (let j = 4; j < T; j += 8) t.fillRect(x + 6, y + j, T - 12, 2.5);
      } else {
        t.fillStyle = th.ladder[0]; t.fillRect(x + 5, y, 2.5, T); t.fillRect(x + T - 7.5, y, 2.5, T);
        t.fillStyle = th.ladder[1]; for (let j = 3; j < T; j += 7) t.fillRect(x + 5, y + j, T - 10, 2);
      }
    }
  }
  // hull breaches: jagged broken planks around the hole
  for (const h of lv.breaches) {
    const x = h.c * T, y = h.r * T;
    t.fillStyle = 'rgba(0,0,0,0.5)'; t.fillRect(x, y, T, T);
    t.fillStyle = th.rock[0];
    for (let j = 0; j < 4; j++) { t.beginPath(); t.moveTo(x, y + j * 6); t.lineTo(x + 6 + R() * 8, y + j * 6 + 3); t.lineTo(x, y + j * 6 + 6); t.fill(); }
  }
  lv.layer = layer;
  lv.waterGrad = null;
  lv.theme = th;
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
  drawCreatures(g);
  drawFeatures(g);
  for (const h of lv.breaches) drawBreach(g, h);
  for (const p of g.players) { if (p.jet > 0 || p.netJet) drawJet(p); drawDiver(g, p); }
  drawParts(g);
  // one water pass: tint everything below the surface, then the shining edge
  if (!lv.waterGrad) {
    lv.waterGrad = ctx.createLinearGradient(0, 0, 0, HH);
    lv.waterGrad.addColorStop(0, lv.theme.water[0]); lv.waterGrad.addColorStop(1, lv.theme.water[1]);
  }
  const pts = surfacePoints(g);
  ctx.beginPath(); ctx.moveTo(0, HH);
  for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.lineTo(WW, HH); ctx.closePath();
  ctx.fillStyle = lv.waterGrad; ctx.fill();
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) i ? ctx.lineTo(pts[i], pts[i + 1]) : ctx.moveTo(pts[i], pts[i + 1]);
  ctx.strokeStyle = lv.theme.edge; ctx.lineWidth = 1.5; ctx.stroke();
  for (const p of g.players) drawTag(g, p);
  for (const p of g.players) drawDiverExtras(g, p);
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
  ctx.font = '600 10px "Lilita One", sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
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

/* Text with a thick ink outline, like it was lettered with a marker. */
function inkText(txt, x, y, size, fill, ink = '#1c130a', w = 3) {
  ctx.font = `${size}px "Lilita One", sans-serif`;
  ctx.lineJoin = 'round'; ctx.lineWidth = w; ctx.strokeStyle = ink; ctx.strokeText(txt, x, y);
  ctx.fillStyle = fill; ctx.fillText(txt, x, y);
}
/* Map labels: a scrap of paper tag, slightly crooked (each one leans its own way). */
function label(txt, x, y, col) {
  ctx.font = '10px "Lilita One", sans-serif';
  const w = ctx.measureText(txt).width + 8, tilt = ((x * 7 + y * 3) % 5 - 2) * 0.02;
  ctx.save(); ctx.translate(x, y - 4); ctx.rotate(tilt);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(-w / 2 + 1.5, -6.5, w, 12);
  ctx.fillStyle = '#f3e5c4'; ctx.fillRect(-w / 2, -8, w, 12);
  ctx.strokeStyle = '#2b1d10'; ctx.lineWidth = 1; ctx.strokeRect(-w / 2, -8, w, 12);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = col && !col.startsWith('rgba(230') ? shade(col) : '#2b1d10'; ctx.fillText(txt, 0, -1.5);
  ctx.restore(); ctx.textBaseline = 'alphabetic';
}
// Dark enough to read on cream paper.
function shade(col) {
  const m = /^#([0-9a-f]{6})$/i.exec(col); if (!m) return '#2b1d10';
  const n = parseInt(m[1], 16), k = 0.55;
  return `rgb(${((n >> 16) & 255) * k | 0},${((n >> 8) & 255) * k | 0},${(n & 255) * k | 0})`;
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

/* Sea pours in through a hull breach while it is above the waterline; bubbles once it is under. */
function drawBreach(g, h) {
  const x = h.c * T + (h.c < g.lv.W / 2 ? 2 : T - 2), y = h.r * T + T / 2, d = h.c < g.lv.W / 2 ? 1 : -1, surf = g.surf[h.c];
  if (y < surf) {
    ctx.strokeStyle = 'rgba(170,230,240,0.55)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x, y);
    const fall = surf - y, wob = Math.sin(g.time * 9) * 1.5;
    ctx.quadraticCurveTo(x + d * 30, y + 4 + wob, x + d * 44, Math.min(y + fall, y + 400)); ctx.stroke();
    ctx.strokeStyle = 'rgba(230,255,255,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
  } else if (Math.random() < 0.3) spawnPart(g, 'bubble', x + d * 4, y, d * 20, -30);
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
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  inkText(p.name, x, y - 5, 11, p.color, '#1c130a', 2.5);
  if (p.o2 < CFG.o2Max && !p.stranded) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x - 12, y - 2, 24, 3.5);
    ctx.fillStyle = p.o2 < 25 ? (Math.sin(g.time * 14) > 0 ? '#ff5d5d' : '#ffb3a1') : p.o2 < 50 ? '#ffd23f' : '#7cf0de';
    ctx.fillRect(x - 12, y - 2, 24 * p.o2 / CFG.o2Max, 3.5);
  }
  if (!p.bot && !p.stranded && p.ctx.k !== 'gadget') {
    const t = { lever: 'Flip', grab: 'Grab', bump: 'Bump' }[p.ctx.k];
    inkText(t, x, y - 17, 10, '#ffffff', '#1c130a', 2.5);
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
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  for (const t of g.texts) {
    ctx.globalAlpha = Math.min(1, t.t * 1.5);
    inkText(t.txt, t.x, t.y, 12, t.color, '#1c130a', 3);
  }
  ctx.globalAlpha = 1;
}

function drawBanner(g) {
  if (g.demo) return;
  const cx = g.lv.W * T / 2, cy = g.lv.H * T * 0.42;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (g.state === 'countdown') {
    const n = Math.ceil(g.countdown), f = g.countdown % 1;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate((n % 2 ? -1 : 1) * 0.06); ctx.scale(1 + f * 0.25, 1 + f * 0.25);
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.font = '84px "Lilita One", sans-serif'; ctx.fillText(String(n), 6, 7);
    inkText(String(n), 0, 0, 84, ['#ff6b4a', '#ffd23f', '#3ddc97'][n - 1] || '#f3e5c4', '#1c130a', 8);
    ctx.restore();
    return;
  }
  const b = g.banner; if (!b) return;
  // a paper banner slapped across the screen, crooked, with a hard shadow
  const pop = Math.min(1, (2.2 - b.t) * 8), a = Math.min(1, b.t * 2);
  ctx.save(); ctx.globalAlpha = a; ctx.translate(cx, cy); ctx.rotate(-0.035); ctx.scale(0.7 + pop * 0.3, 0.7 + pop * 0.3);
  ctx.font = '36px "Lilita One", sans-serif';
  let w = ctx.measureText(b.txt).width;
  if (b.sub) { ctx.font = '15px Nunito, sans-serif'; w = Math.max(w, ctx.measureText(b.sub).width); }
  const bw = w + 48, bh = b.sub ? 74 : 52;
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(-bw / 2 + 7, -30 + 7, bw, bh);
  ctx.fillStyle = '#f3e5c4'; ctx.fillRect(-bw / 2, -30, bw, bh);
  ctx.strokeStyle = '#2b1d10'; ctx.lineWidth = 3; ctx.strokeRect(-bw / 2, -30, bw, bh);
  ctx.fillStyle = '#ff6b4a'; ctx.fillRect(-bw / 2 + 3, -27, 8, bh - 6);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '36px "Lilita One", sans-serif'; ctx.fillStyle = '#2b1d10'; ctx.fillText(b.txt, 4, -5);
  if (b.sub) { ctx.font = '800 15px Nunito, sans-serif'; ctx.fillStyle = '#6a4a22'; ctx.fillText(b.sub, 4, 24); }
  ctx.restore();
}

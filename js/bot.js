/* Echoes of the Tide — bot divers that fill empty seats.
   Bots plan on the tile grid with a breadth-first search that understands
   swimming, ladders, ledges and jump height, then steer along the path. */
'use strict';

const cellWater = (g, c, r) => (r + 0.5) * T > g.surf[c];
const passable = (g, c, r) => c >= 0 && r >= 0 && c < g.lv.W && r < g.lv.H && !solidAt(c, r);

function navNeighbors(g, c, r, out) {
  out.length = 0;
  const W = g.lv.W;
  const add = (cc, rr) => { if (passable(g, cc, rr)) out.push(rr * W + cc); };
  const w = cellWater(g, c, r), lad = tAt(c, r) === TILE.LADDER;
  if (w || lad) {
    add(c - 1, r); add(c + 1, r); add(c, r - 1); add(c, r + 1);
    if (w && passable(g, c, r - 1) && !cellWater(g, c, r - 1)) { // breach out of the surface
      add(c, r - 2); add(c - 1, r - 1); add(c + 1, r - 1);
      if (passable(g, c, r - 2)) { add(c - 1, r - 2); add(c + 1, r - 2); }
    }
    return out;
  }
  const supported = solidAt(c, r + 1) || isOneway(c, r + 1);
  if (supported) {
    add(c - 1, r); add(c + 1, r);
    if (isOneway(c, r + 1)) add(c, r + 1);
    for (let h = 1; h <= 3; h++) {
      if (!passable(g, c, r - h)) break;
      add(c, r - h); add(c - 1, r - h); add(c + 1, r - h);
    }
  } else {
    add(c, r + 1);
    if (passable(g, c - 1, r)) { add(c - 1, r); add(c - 1, r + 1); }
    if (passable(g, c + 1, r)) { add(c + 1, r); add(c + 1, r + 1); }
  }
  return out;
}

function bfs(g, sc, sr) {
  const W = g.lv.W, N = W * g.lv.H;
  const dist = new Int16Array(N).fill(-1), prev = new Int32Array(N).fill(-1);
  const order = [], nb = [];
  const s = sr * W + sc;
  dist[s] = 0; order.push(s);
  for (let qi = 0; qi < order.length; qi++) {
    const i = order[qi];
    navNeighbors(g, i % W, fl(i / W), nb);
    for (const j of nb) if (dist[j] < 0) { dist[j] = dist[i] + 1; prev[j] = i; order.push(j); }
  }
  return { dist, prev, order };
}

class Bot {
  constructor() {
    this.path = null; this.plan = Math.random() * 0.3; this.stuckT = 0; this.lx = 0; this.ly = 0;
    this.jig = 0; this.jx = 1; this.held = false; this.goal = null;
    this.quirk = Math.random() * 1000; // each bot has its own taste in pearls
  }
  /* Small per-bot preference (0-3 tiles) so bots spread out instead of moving as a pack,
     and a pull toward the pearl it already picked so it doesn't flip-flop. */
  bias(e) {
    const taste = (Math.sin(this.quirk + e.x * 0.13 + e.y * 0.07) + 1) * 1.5;
    return taste - (this.goal && this.goal.ref === e ? 3 : 0);
  }

  read(g, p, dt) {
    const inp = { x: 0, y: 0, act: false };
    if (p.stranded) return inp;
    // Skill: how often the bot re-plans and how sharply it moves (CFG.botSkill 0-2).
    const skill = CFG.botSkill;
    if ((this.plan -= dt) <= 0) { this.plan = [0.8, 0.3, 0.16][skill] + Math.random() * 0.15; this.think(g, p); }

    if ((this.stuckT += dt) > 1) {
      if (Math.hypot(p.x - this.lx, p.y - this.ly) < 6 && this.path && this.path.length > 1) {
        this.jig = 0.45; this.jx = Math.random() < 0.5 ? -1 : 1; this.plan = 0.45;
      }
      this.stuckT = 0; this.lx = p.x; this.ly = p.y;
    }

    if (this.jig > 0) { this.jig -= dt; inp.x = this.jx; inp.y = -1; }
    else if (this.path) { this.steer(g, p, inp); if (skill === 0) inp.x *= 0.75; }

    const c = p.ctx;
    const want = c.k === 'grab'
      || (c.k === 'lever' && this.goal && this.goal.kind === 'lever')
      || (c.k === 'bump' && c.t.carry > 0)
      || (c.k === 'gadget' && p.cd <= 0 && p.uses !== 0 && Math.random() < [0.02, 0.2, 1][skill] && p.role.bot(g, p, inp));
    if (want && !this.held) { inp.act = true; this.held = true; if (c.k === 'lever') this.plan = 0; }
    else this.held = false;
    return inp;
  }

  think(g, p) {
    const { W, H } = g.lv;
    const sc = colAt(p.cx);
    let sr = clamp(fl((p.y + p.h - 2) / T), 0, H - 1);
    if (solidAt(sc, sr)) sr = clamp(fl(p.cy / T), 0, H - 1);
    const { dist, prev, order } = bfs(g, sc, sr);
    const D = (c, r) => (c < 0 || r < 0 || c >= W || r >= H ? -1 : dist[r * W + c]);
    let goal = null;
    const consider = (c, r, kind, score, ref) => {
      if (D(c, r) < 0) return;
      if (!goal || score < goal.score) goal = { c, r, kind, score, ref };
    };

    // 1. Air, if the swim to it would use most of what is left in the tank.
    if (p.headUnder) {
      let air = -1;
      for (const i of order) {
        const c = i % W, r = fl(i / W);
        if (!cellWater(g, c, r) || g.lv.vents.some(v => v.c === c && r >= v.top && ventActive(g, v))) { air = i; break; }
      }
      if (air >= 0) {
        const need = dist[air] * T / CFG.swim * CFG.o2Drain * 1.35 + 12;
        if (p.o2 < need * [0.8, 1, 1.25][CFG.botSkill]) consider(air % W, fl(air / W), 'air', 0);
      }
    }

    // 2. Pearls, rescues, banking, rivals.
    if (!goal) {
      let nearestPearl = 999;
      const others = g.players.filter(q => q !== p && q.bot).map(q => q.ctrl.goal && q.ctrl.goal.ref);
      for (const e of g.pearls) {
        if (e.reel) continue;
        const d = D(colAt(e.x), clamp(fl(e.y / T), 0, H - 1));
        if (d < 0) continue;
        nearestPearl = Math.min(nearestPearl, d);
        consider(colAt(e.x), fl(e.y / T), 'pearl', d + (others.includes(e) ? 8 : 0) + claimedBy(g, p, e) + (p.ctrl.bias ? p.ctrl.bias(e) : 0)
          + (cellWater(g, colAt(e.x), fl(e.y / T)) && p.o2 < 50 ? 10 : 0), e);
      }
      const carried = g.players.reduce((a, q) => a + q.carry, 0);
      const wantBank = p.carry >= 3
        || (p.carry >= 1 && (g.timeLeft < 25 || nearestPearl > 20))
        || (p.carry >= 2 && nearestPearl > 12)
        || (p.carry >= 1 && g.mode.respawn && p.banked + p.carry >= g.target)
        || (p.carry >= 1 && !g.mode.respawn && g.teamBank + carried >= g.quota);
      if (wantBank) {
        goal = null;
        for (const b of g.lv.banks) consider(b.c, b.r, 'bank', D(b.c, b.r) - 4, b);
        for (const v of g.lv.vents) for (let r = v.top; r <= v.r; r++) if (cellWater(g, v.c, r)) consider(v.c, r, 'bank', D(v.c, r), v);
      }
      if (!g.mode.respawn) {
        for (const q of g.players) if (q !== p && q.stranded) consider(colAt(q.cx), clamp(fl(q.cy / T), 0, H - 1), 'rescue', D(colAt(q.cx), clamp(fl(q.cy / T), 0, H - 1)) - 15, q);
      } else {
        for (const q of g.players) {
          if (!rivals(g, p, q) || q.stranded || !q.carry) continue;
          const d = D(colAt(q.cx), clamp(fl(q.cy / T), 0, H - 1));
          if (d >= 0 && d < 8) consider(colAt(q.cx), fl(q.cy / T), 'rival', d - 3, q);
        }
      }
    }

    // 3. Nothing reachable: try a lever, else wander.
    if (!goal) for (const lv of g.lv.levers) consider(lv.c, lv.r, 'lever', D(lv.c, lv.r), lv);
    if (!goal && order.length > 1) {
      const i = order[fl(Math.random() * order.length)];
      goal = { c: i % W, r: fl(i / W), kind: 'wander', score: 0 };
    }
    this.goal = goal; p.goalKind = goal && goal.kind;
    if (!goal) { this.path = null; return; }
    const path = [];
    for (let i = goal.r * W + goal.c; i >= 0; i = prev[i]) { path.push([i % W, fl(i / W)]); if (path.length > 400) break; }
    this.path = path.reverse();
  }

  steer(g, p, inp) {
    const cc = colAt(p.cx), cr = clamp(fl((p.y + p.h - 2) / T), 0, g.lv.H - 1);
    const path = this.path;
    let k = -1;
    for (let i = path.length - 1; i >= 0; i--) if (path[i][0] === cc && path[i][1] === cr) { k = i; break; }
    if (k > 0) path.splice(0, k);
    else if (k < 0) this.plan = Math.min(this.plan, 0.12);

    const g2 = this.goal;
    const ref = g2 && g2.ref && (g2.kind === 'pearl' || g2.kind === 'rescue' || g2.kind === 'rival') ? g2.ref : null;
    let tx, ty, up = false, down = false;
    if (path.length <= 2 && ref) {
      tx = ref.cx ?? ref.x; ty = ref.cy ?? ref.y;
      up = ty < p.cy - 14; down = ty > p.cy + 14;
    } else {
      const n = path[Math.min(1, path.length - 1)];
      tx = (n[0] + 0.5) * T; ty = (n[1] + 0.5) * T;
      up = n[1] < cr; down = n[1] > cr;
    }
    const dx = tx - p.cx;
    if (Math.abs(dx) > 3) inp.x = sgn(dx) * (Math.abs(dx) > 10 ? 1 : 0.6);
    if (up) inp.y = -1;
    else if (down) inp.y = 1;
    else if (p.inWater) { const dy = ty - p.cy; if (Math.abs(dy) > 4) inp.y = sgn(dy) * 0.7; }
    if (p.headUnder && p.o2 < 15) inp.y = -1;
  }
}

/* Is someone else clearly going for this pearl? A diver who is closer and heading
   toward it (or right on top of it) "owns" it, so a sensible bot picks another one.
   Co-op bots never fight a teammate for a pearl; in versus they only back off when
   they would lose the race anyway. Returns extra path cost, in tiles. */
function claimedBy(g, p, e) {
  const dp = Math.hypot(e.x - p.cx, e.y - p.cy);
  let cost = 0;
  for (const q of g.players) {
    if (q === p || q.stranded) continue;
    const dx = e.x - q.cx, dy = e.y - q.cy, dq = Math.hypot(dx, dy) || 1;
    if (dq > 260) continue;
    const heading = (q.vx * dx + q.vy * dy) / dq; // speed toward the pearl
    const going = dq < 40 || heading > 40;
    if (!going) continue;
    const friend = !rivals(g, p, q);
    if (friend) cost = Math.max(cost, dq < dp + 60 ? 14 : 5);
    else if (dq < dp - 20) cost = Math.max(cost, 9); // they'll get there first: not worth the race
  }
  return cost;
}
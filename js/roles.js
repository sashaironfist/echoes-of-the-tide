/* Echoes of the Tide — player roles and their gadgets.

   To add a role, add an entry here. The lobby lists every entry automatically.
     name, tint, cd (cooldown s), blurb  – shown in the UI
     use(g, p)        – fire the gadget; return true if it was used (starts cooldown)
     bot(g, p, inp)   – return true when a bot should fire it now (may adjust inp/p.face) */
'use strict';

const ROLES = {
  pump: {
    name: 'Pump', tint: '#4fd1ff', cd: 12,
    blurb: 'Lowers the water by one tier around you for 6 s, clearing a path or an air pocket.',
    use(g, p) {
      const c = fl(p.cx / T);
      g.zones.push({ type: 'pump', c0: c - 5, c1: c + 5, t: 6, max: 6, owner: p });
      sfx('pump');
      for (let i = 0; i < 14; i++) spawnPart(g, 'bubble', p.cx + rnd(-60, 60), p.cy + rnd(-20, 20), rnd(-20, 20), rnd(-80, -20));
      floatText(g, p.cx, p.y - 14, 'Pump!', this.tint);
      return true;
    },
    bot(g, p) {
      if (!p.headUnder || p.o2 > 55) return false;
      const s = g.surf[clamp(fl(p.cx / T), 0, g.lv.W - 1)];
      return p.cy - s < CFG.tierRows * T * 0.9;
    },
  },

  anchor: {
    name: 'Anchor', tint: '#ffb347', cd: 14,
    blurb: 'Locks the water level around you for 5 s: a bridge to swim across or a dry pocket.',
    use(g, p) {
      const c = clamp(fl(p.cx / T), 0, g.lv.W - 1);
      g.zones.push({ type: 'anchor', c0: c - 6, c1: c + 6, t: 5, max: 5, lockY: g.surf[c], owner: p });
      sfx('anchor');
      floatText(g, p.cx, p.y - 14, 'Anchored', this.tint);
      return true;
    },
    bot(g, p) {
      const s = g.surf[clamp(fl(p.cx / T), 0, g.lv.W - 1)];
      if (g.tideT < 1.6 && g.tideDir > 0 && !p.inWater && s - (p.y + p.h) < T * 2.5) return true;
      if (g.tideT < 1.6 && g.tideDir < 0 && p.inWater && p.o2 > 60 && p.goalKind === 'pearl') return true;
      return false;
    },
  },

  harpoon: {
    name: 'Harpoon', tint: '#ff5d8f', cd: 4,
    blurb: 'Fires a line that reels in a pearl or tugs a diver to you. Hold up or down to aim.',
    use(g, p) {
      const dy = p.inp.y < -0.5 ? -1 : p.inp.y > 0.5 ? 1 : 0;
      const dx = p.inp.x ? sgn(p.inp.x) : dy ? 0 : p.face;
      const L = Math.hypot(dx, dy) || 1;
      g.hooks.push({ x: p.cx, y: p.cy, vx: dx / L * 640, vy: dy / L * 640, owner: p, dist: 0, out: true, pearl: null });
      sfx('harpoon');
      return true;
    },
    bot(g, p, inp) {
      const tryAt = (x, y) => {
        const dx = x - p.cx, dy = y - p.cy;
        if (Math.abs(dy) < 12 && Math.abs(dx) > 30 && Math.abs(dx) < 250 && clearLine(g, p.cx, p.cy, x, y)) {
          p.face = sgn(dx); inp.x = 0; inp.y = 0; return true;
        }
        return false;
      };
      for (const e of g.pearls) if (!e.reel && tryAt(e.x, e.y)) return true;
      if (!g.mode.respawn) for (const q of g.players) if (q !== p && q.stranded && tryAt(q.cx, q.cy)) return true;
      return false;
    },
  },

  magnet: {
    name: 'Magnet', tint: '#b4f05a', cd: 10,
    blurb: 'Pulls every pearl within reach straight to you, even through walls.',
    radius: 150,
    use(g, p) {
      let n = 0;
      for (const e of g.pearls) {
        if (e.reel || e.pull || Math.hypot(e.x - p.cx, e.y - p.cy) > this.radius) continue;
        freePearl(e); e.pull = { by: p, t: 1.2 }; n++;
      }
      sfx('anchor');
      spawnPart(g, 'ring', p.cx, p.cy, 0, 0, this.tint);
      floatText(g, p.cx, p.y - 14, n ? `Magnet ×${n}` : 'Magnet', this.tint);
      return true;
    },
    bot(g, p) {
      let n = 0;
      for (const e of g.pearls) {
        const d = Math.hypot(e.x - p.cx, e.y - p.cy);
        if (!e.reel && d > 40 && d < this.radius) n++;
      }
      return n >= 1;
    },
  },

  jet: {
    name: 'Jet', tint: '#7ee8ff', cd: 5,
    blurb: 'A burst of speed in the direction you hold: dart across gaps or out of deep water.',
    use(g, p) {
      let dx = p.inp.x, dy = p.inp.y;
      if (!dx && !dy) dx = p.face;
      const L = Math.hypot(dx, dy) || 1;
      Object.assign(p, { jet: CFG.jetTime, jdx: dx / L, jdy: dy / L, climbing: false });
      sfx('pump');
      for (let i = 0; i < 8; i++) spawnPart(g, 'spark', p.cx, p.cy, -dx / L * rnd(60, 160) + rnd(-30, 30), -dy / L * rnd(60, 160) + rnd(-30, 30), this.tint);
      return true;
    },
    bot(g, p, inp) {
      if (p.headUnder && p.o2 < 40) { inp.x = 0; inp.y = -1; return true; } // rocket up for air
      return p.goalKind === 'bank' && Math.abs(inp.x) > 0.5 && !p.climbing;
    },
  },

  bell: {
    name: 'Air Bell', tint: '#9fd8ff', cd: 16,
    blurb: 'Drops a diving bell that fills with air for 8 s. Anyone inside refills their tank.',
    use(g, p) {
      g.bells.push({ x: p.cx, y: p.cy, r: 34, t: 8, max: 8 });
      sfx('revive');
      floatText(g, p.cx, p.y - 14, 'Air bell', this.tint);
      return true;
    },
    bot(g, p) {
      if (!p.headUnder || p.o2 > 45) return false;
      return !g.bells.some(b => Math.hypot(b.x - p.cx, b.y - p.cy) < 80);
    },
  },

  shock: {
    name: 'Shock', tint: '#ffe45e', cd: 12,
    blurb: 'An electric pulse around you. Versus: stuns rivals and knocks pearls loose. Co-op: jolts downed teammates back to life.',
    radius: 90,
    use(g, p) {
      let hit = 0;
      for (const q of g.players) {
        if (q === p || Math.hypot(q.cx - p.cx, q.cy - p.cy) > this.radius) continue;
        if (!g.mode.respawn) { if (q.stranded) { revive(g, q, p); hit++; } continue; }
        if (q.stranded) continue;
        const d = sgn(q.cx - p.cx) || p.face;
        Object.assign(q, { stun: 1.1, vx: d * 220, vy: -160, climbing: false, tug: null, jet: 0 });
        if (q.carry > 0) { q.carry--; loosePearl(g, q.cx, q.cy - 6, d * 140, -170); }
        hit++;
      }
      sfx('bump');
      spawnPart(g, 'ring', p.cx, p.cy, 0, 0, this.tint);
      for (let i = 0; i < 14; i++) { const a = rnd(0, 6.28); spawnPart(g, 'spark', p.cx, p.cy, Math.cos(a) * 200, Math.sin(a) * 200, this.tint); }
      floatText(g, p.cx, p.y - 14, hit ? `Shock ×${hit}` : 'Shock', this.tint);
      return true;
    },
    bot(g, p) {
      return g.players.some(q => q !== p && Math.hypot(q.cx - p.cx, q.cy - p.cy) < this.radius * 0.85
        && (g.mode.respawn ? !q.stranded && q.carry > 0 : q.stranded));
    },
  },
};

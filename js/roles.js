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
};

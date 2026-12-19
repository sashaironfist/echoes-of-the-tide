/* Echoes of the Tide — tuning values and small helpers.
   Every number that shapes the feel of a match lives here, so balance
   changes never need to touch game logic. */
'use strict';

const T = 24; // tile size in world pixels

const CFG = {
  // Tide
  tideInterval: 15,     // seconds between tide shifts
  tierRows: 5,          // rows per dungeon tier
  waterSpeed: 55,       // px/s the surface eases toward its target

  // Movement
  gravity: 1350, jumpV: 450, walk: 140, accel: 1500, airAccel: 950, maxFall: 640,
  swim: 118, swimAccel: 700, sink: 22, breachV: 380, climb: 115,
  carrySlow: 0.07,      // swim slowdown per carried pearl

  // Oxygen
  o2Max: 100, o2Drain: 7.5, o2Air: 38, o2Vent: 80, o2Bank: 120,
  reviveO2: 40, strandRespawn: 3,

  // Versus
  versusTarget: 5, bumpCd: 0.9, bumpForce: 360, stunTime: 0.6,

  // Pearls and vents
  pearlInterval: 7.5,   // seconds between new pearls appearing
  pearlMax: n => 3 + n, // pearls in play at once (spawned + loose), by crew size
  ventOn: 6, ventOff: 4, ventLift: 900,

  // Co-op quota scales with crew size
  coopQuota: n => 6 + 4 * n,
};

const COLORS = ['#ff7a59', '#ffd23f', '#3ddc97', '#c77dff'];
const CHANNEL_COLORS = { 1: '#f6c945', 2: '#5fd3f3', 3: '#ff8fb1' };

const fl = Math.floor;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sgn = v => (v > 0 ? 1 : v < 0 ? -1 : 0);
const rnd = (a, b) => a + Math.random() * (b - a);
const appr = (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t));
const fmtTime = s => { s = Math.max(0, Math.ceil(s)); return `${fl(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

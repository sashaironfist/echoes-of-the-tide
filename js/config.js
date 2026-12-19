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
  pearlExtra: 0,        // added to the number of pearls in play at once
  pearlMax: n => Math.max(1, 3 + n + CFG.pearlExtra), // spawned + loose pearls, by crew size
  ventOn: 6, ventOff: 4, ventLift: 900,

  // Co-op quota scales with crew size
  quotaScale: 1,
  coopQuota: n => Math.max(1, Math.round((6 + 4 * n) * CFG.quotaScale)),

  // Gadgets and bots (difficulty-controlled)
  cdScale: 1,           // multiplies every gadget cooldown
  gadgetUses: 0,        // uses per match per diver, 0 = unlimited
  botSkill: 1,          // 0 easy, 1 normal, 2 hard
  jetSpeed: 470, jetTime: 0.32,
  floodScale: 0.85,     // Rising flood: 1 = the water reaches the top just as time runs out
};
const CFG_BASE = { ...CFG };

/* Difficulty presets. Each one only lists what it changes from CFG_BASE.
   To add a preset, add an entry; every menu picks it up. */
const DIFFICULTIES = {
  easy: {
    name: 'Easy', blurb: 'Air lasts longer, the tide turns slowly, pearls are plentiful, quotas are smaller and bots are gentle.',
    o2Drain: 5, tideInterval: 20, pearlInterval: 5.5, pearlExtra: 1, quotaScale: 0.75, versusTarget: 4, cdScale: 0.75, botSkill: 0, floodScale: 0.6,
  },
  normal: { name: 'Normal', blurb: 'The standard dive.' },
  hard: {
    name: 'Hard', blurb: 'Air runs out fast, the tide turns quickly, pearls are scarce, quotas are bigger and bots are sharp.',
    o2Drain: 10.5, tideInterval: 10, pearlInterval: 9.5, pearlExtra: -1, quotaScale: 1.25, versusTarget: 6, cdScale: 1.25, botSkill: 2, floodScale: 1.15,
  },
  custom: { name: 'Custom', blurb: 'Your own rules: set them with Edit custom rules.' },
};

/* Fields the custom-difficulty editor shows, with their allowed ranges. */
const CUSTOM_FIELDS = [
  { k: 'minutes', label: 'Time limit', unit: 'min', min: 1, max: 15, step: 1, def: 4 },
  { k: 'pearlInterval', label: 'A new pearl appears every', unit: 's', min: 2, max: 30, step: 0.5 },
  { k: 'pearlExtra', label: 'Extra pearls in play at once', unit: '', min: -2, max: 8, step: 1 },
  { k: 'tideInterval', label: 'The tide shifts every', unit: 's', min: 5, max: 45, step: 1 },
  { k: 'o2Drain', label: 'Oxygen lost per second underwater', unit: '%', min: 1, max: 25, step: 0.5 },
  { k: 'cdScale', label: 'Gadget cooldown multiplier', unit: '×', min: 0.25, max: 3, step: 0.25 },
  { k: 'gadgetUses', label: 'Gadget uses per diver (0 = unlimited)', unit: '', min: 0, max: 30, step: 1 },
  { k: 'quotaScale', label: 'Co-op quota multiplier', unit: '×', min: 0.25, max: 4, step: 0.25 },
  { k: 'versusTarget', label: 'Versus: pearls needed to win', unit: '', min: 1, max: 20, step: 1 },
  { k: 'botSkill', label: 'Bot and creature skill (0 easy, 1 normal, 2 hard)', unit: '', min: 0, max: 2, step: 1 },
  { k: 'floodScale', label: 'Rising flood speed (1 = top by time-up)', unit: '×', min: 0.1, max: 3, step: 0.05 },
];
const customDefaults = () => Object.fromEntries(CUSTOM_FIELDS.map(f => [f.k, f.def ?? CFG_BASE[f.k]]));

/* Turn a difficulty name (+ custom values) into clamped CFG overrides.
   Also used on values received from an online host, so everything is clamped. */
function resolveDifficulty(name, custom) {
  if (name !== 'custom') { const { name: _n, blurb: _b, ...over } = DIFFICULTIES[name] || {}; return over; }
  const src = { ...customDefaults(), ...(custom || {}) }, over = {};
  for (const f of CUSTOM_FIELDS) {
    const v = Number(src[f.k]);
    over[f.k] = clamp(Number.isFinite(v) ? Math.round(v / f.step) * f.step : (f.def ?? CFG_BASE[f.k]), f.min, f.max);
  }
  return over;
}
function applyDifficulty(over) { Object.assign(CFG, CFG_BASE, over || {}); }

const COLORS = ['#ff7a59', '#ffd23f', '#3ddc97', '#c77dff'];
const CHANNEL_COLORS = { 1: '#f6c945', 2: '#5fd3f3', 3: '#ff8fb1' };

const fl = Math.floor;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sgn = v => (v > 0 ? 1 : v < 0 ? -1 : 0);
const rnd = (a, b) => a + Math.random() * (b - a);
const appr = (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t));
const fmtTime = s => { s = Math.max(0, Math.ceil(s)); return `${fl(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/* Echoes of the Tide — synthesized sound effects (no audio files needed).
   Add a sound by adding a function to SFX and calling sfx('name'). */
'use strict';

const AU = { ctx: null, master: null, on: true };

function audioInit() {
  if (AU.ctx) { AU.ctx.resume && AU.ctx.resume(); return; }
  try {
    AU.ctx = new (window.AudioContext || window.webkitAudioContext)();
    AU.master = AU.ctx.createGain();
    AU.master.gain.value = 0.35;
    AU.master.connect(AU.ctx.destination);
  } catch (e) { AU.ctx = null; }
}

function tone(f, d, { type = 'sine', vol = 0.3, slide = 0, delay = 0 } = {}) {
  const a = AU.ctx; if (!a || !AU.on) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f + slide), t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + d + 0.03);
}

function noise(d, { vol = 0.2, f = 800, q = 1, delay = 0, sweep = 0 } = {}) {
  const a = AU.ctx; if (!a || !AU.on) return;
  const t = a.currentTime + delay, n = fl(a.sampleRate * d);
  const buf = a.createBuffer(1, n, a.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource(), bp = a.createBiquadFilter(), g = a.createGain();
  src.buffer = buf; bp.type = 'bandpass'; bp.Q.value = q;
  bp.frequency.setValueAtTime(f, t);
  if (sweep) bp.frequency.exponentialRampToValueAtTime(Math.max(40, f + sweep), t + d);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(bp); bp.connect(g); g.connect(AU.master); src.start(t);
}

const SFX = {
  grab: () => { tone(880, 0.12, { type: 'triangle', slide: 500 }); tone(1320, 0.18, { delay: 0.06, vol: 0.2 }); },
  bank: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, { type: 'triangle', delay: i * 0.07, vol: 0.22 })),
  tide: () => { noise(1.4, { f: 260, q: 0.7, vol: 0.35, sweep: -150 }); tone(70, 1.2, { vol: 0.3, slide: -25 }); },
  lever: () => { tone(200, 0.06, { type: 'square', vol: 0.12 }); tone(140, 0.08, { type: 'square', delay: 0.05, vol: 0.12 }); },
  deny: () => tone(150, 0.1, { type: 'square', vol: 0.08 }),
  bump: () => { tone(110, 0.15, { vol: 0.4, slide: -60 }); noise(0.1, { f: 400, vol: 0.2 }); },
  pump: () => noise(0.7, { f: 700, q: 2, vol: 0.3, sweep: -500 }),
  anchor: () => { tone(300, 0.35, { type: 'triangle', vol: 0.25 }); tone(452, 0.45, { type: 'triangle', vol: 0.15, delay: 0.02 }); },
  harpoon: () => tone(1200, 0.15, { type: 'sawtooth', vol: 0.1, slide: -900 }),
  strand: () => tone(420, 0.6, { type: 'triangle', slide: -320, vol: 0.25 }),
  revive: () => [392, 523, 659].forEach((f, i) => tone(f, 0.18, { type: 'triangle', delay: i * 0.06, vol: 0.2 })),
  low: () => tone(1000, 0.07, { type: 'square', vol: 0.06 }),
  jump: () => tone(330, 0.07, { type: 'square', vol: 0.04, slide: 200 }),
  count: () => tone(660, 0.12, { vol: 0.25 }),
  go: () => tone(990, 0.35, { type: 'triangle', vol: 0.3 }),
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.3, { type: 'triangle', delay: i * 0.09, vol: 0.22 })),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.35, { type: 'triangle', delay: i * 0.12, vol: 0.2 })),
};

function sfx(name) {
  if (G && G.demo) return;
  if (G && G.netEv && name !== 'jump' && name !== 'low') G.netEv.push(['s', name]); // replay on online clients
  const f = SFX[name]; if (f) f();
}

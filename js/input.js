/* Echoes of the Tide — input sources.
   Every controller returns { x, y, act } each tick: x/y in -1..1 (y<0 is up),
   act = the single context action button. Up doubles as jump / swim up / climb.
   To add a source (e.g. online play), add it to SOURCES and makeCtrl. */
'use strict';

const KEYS = Object.create(null);

const SCHEMES = {
  kb1: { label: 'Keys: WASD + F', u: ['KeyW'], d: ['KeyS'], l: ['KeyA'], r: ['KeyD'], a: ['KeyF', 'Space'] },
  kb2: { label: 'Keys: arrows + Enter', u: ['ArrowUp'], d: ['ArrowDown'], l: ['ArrowLeft'], r: ['ArrowRight'], a: ['Enter', 'ShiftRight', 'Slash'] },
  kb3: { label: 'Keys: IJKL + U', u: ['KeyI'], d: ['KeyK'], l: ['KeyJ'], r: ['KeyL'], a: ['KeyU', 'KeyO'] },
  kb4: { label: 'Keys: numpad 8456 + 0', u: ['Numpad8'], d: ['Numpad5', 'Numpad2'], l: ['Numpad4'], r: ['Numpad6'], a: ['Numpad0', 'NumpadEnter'] },
};
const GAME_KEYS = new Set(Object.values(SCHEMES).flatMap(s => [...s.u, ...s.d, ...s.l, ...s.r, ...s.a]));

const SOURCES = [
  { v: 'any', t: 'Keys (WASD or arrows), pad 1, touch' },
  ...Object.entries(SCHEMES).map(([v, s]) => ({ v, t: s.label })),
  { v: 'pad1', t: 'Gamepad 1' }, { v: 'pad2', t: 'Gamepad 2' }, { v: 'pad3', t: 'Gamepad 3' }, { v: 'pad4', t: 'Gamepad 4' },
  { v: 'touch', t: 'Touch buttons' },
  { v: 'bot', t: 'Bot' },
  { v: 'off', t: 'Empty' },
];

const anyKey = list => list.some(k => KEYS[k]);

function keyCtrl(id) {
  const m = SCHEMES[id];
  return { read: () => ({ x: (anyKey(m.r) ? 1 : 0) - (anyKey(m.l) ? 1 : 0), y: (anyKey(m.d) ? 1 : 0) - (anyKey(m.u) ? 1 : 0), act: anyKey(m.a) }) };
}

function padCtrl(i) {
  return {
    read() {
      const gp = (navigator.getGamepads ? navigator.getGamepads() : [])[i];
      if (!gp) return { x: 0, y: 0, act: false };
      const b = k => gp.buttons[k] && gp.buttons[k].pressed;
      let x = gp.axes[0] || 0, y = gp.axes[1] || 0;
      if (Math.abs(x) < 0.3) x = 0;
      if (Math.abs(y) < 0.3) y = 0;
      if (b(14)) x = -1; if (b(15)) x = 1;
      if (b(12) || b(0)) y = -1; if (b(13)) y = 1;
      return { x: clamp(x * 1.4, -1, 1), y: clamp(y * 1.4, -1, 1), act: !!(b(1) || b(2) || b(5) || b(7)) };
    },
  };
}

const TOUCH = { l: 0, r: 0, u: 0, d: 0, a: 0 };
const touchCtrl = () => ({ read: () => ({ x: TOUCH.r - TOUCH.l, y: TOUCH.d - TOUCH.u, act: !!TOUCH.a }) });

/* One player on this device: either key set, gamepad 1 or the touch buttons. */
function anyCtrl() {
  const parts = [keyCtrl('kb1'), keyCtrl('kb2'), padCtrl(0), touchCtrl()];
  return {
    read() {
      let x = 0, y = 0, act = false;
      for (const c of parts) { const r = c.read(); x += r.x; y += r.y; act = act || r.act; }
      return { x: clamp(x, -1, 1), y: clamp(y, -1, 1), act };
    },
  };
}

/* A diver steered by another player over the network (host side). Action presses
   arrive as a running count so a quick tap is never lost between packets. */
function remoteCtrl(peerId) {
  let seen = 0, pulse = false;
  return {
    read() {
      const s = (typeof NET !== 'undefined' && NET.inputs[peerId]) || { x: 0, y: 0, ap: 0 };
      if (pulse) { pulse = false; return { x: s.x, y: s.y, act: false }; }
      if ((s.ap | 0) - seen > 2) seen = (s.ap | 0) - 1; // never replay a backlog of presses
      if ((s.ap | 0) > seen) { seen++; pulse = true; return { x: s.x, y: s.y, act: true }; }
      return { x: s.x, y: s.y, act: false };
    },
  };
}
const idleCtrl = () => ({ read: () => ({ x: 0, y: 0, act: false }) });

function makeCtrl(src) {
  if (src === 'any') return anyCtrl();
  if (src === 'view') return idleCtrl();
  if (src.startsWith('remote:')) return remoteCtrl(src.slice(7));
  if (SCHEMES[src]) return keyCtrl(src);
  if (src.startsWith('pad')) return padCtrl(+src.slice(3) - 1);
  if (src === 'touch') return touchCtrl();
  return new Bot();
}

addEventListener('keyup', e => { KEYS[e.code] = false; });
addEventListener('blur', () => { for (const k in KEYS) KEYS[k] = false; });

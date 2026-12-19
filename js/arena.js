/* Echoes of the Tide — IU Arena adapter. Only the Arena build (arena/) includes this file;
   tools/build-arena.mjs places it after store.js and before ui.js.

   1. Saves: settings and stars go to IUArena.storage instead of localStorage.
        progress.v1  {"v":1,"stars":{"<wreck>|coop|rival": 0-3}}   (validated on read)
        settings.v1  the menu settings (validated by ui.js like any saved settings)
      Without IUArena (GitHub Pages, preview) they live in memory for the session.
   2. Online: Arena's room replaces Trystero (nothing loaded from outside). The same host-runs-
      the-match code in net.js talks through a small room object with the API it expects.
   3. IUArenaTest: hooks the Arena checker calls. They observe the real game; nothing is faked. */
'use strict';

const IU = globalThis.IUArena || null;

/* ---------- 1. saves ---------- */
const ARENA_KEYS = { 'echoes-of-the-tide-stars': 'progress.v1', 'echoes-of-the-tide-settings': 'settings.v1' };
const ARENA_SAVE = { cache: new Map(), rev: 0, pending: 0, ready: !IU };
const STAR_RE = /^[a-z]{1,20}\|(coop|rival)$/;

// Returns a clean stars object, or null when the checkpoint isn't one we wrote.
function readProgress(text) {
  try {
    const o = JSON.parse(text);
    if (!o || o.v !== 1 || typeof o.stars !== 'object' || Array.isArray(o.stars)) return null;
    const stars = {};
    for (const [k, n] of Object.entries(o.stars).slice(0, 64)) {
      if (STAR_RE.test(k) && Number.isInteger(n) && n >= 1 && n <= 3) stars[k] = n;
    }
    return stars;
  } catch (e) { return null; }
}

STORE.get = k => {
  const key = ARENA_KEYS[k]; if (!key) return null;
  const v = ARENA_SAVE.cache.get(key);
  if (v == null) return null;
  if (key === 'progress.v1') { const s = readProgress(v); return s ? JSON.stringify(s) : null; }
  return v;
};
STORE.set = (k, v) => {
  const key = ARENA_KEYS[k]; if (!key) return;
  let text = String(v);
  if (key === 'progress.v1') {
    let stars = null; try { stars = JSON.parse(text); } catch (e) { return; }
    text = JSON.stringify({ v: 1, stars });
    if (!readProgress(text)) return;
  }
  if (text.length > 64 * 1024) return;
  ARENA_SAVE.cache.set(key, text);
  if (IU) { ARENA_SAVE.pending++; try { IU.storage.setItem(key, text); } catch (e) { ARENA_SAVE.pending--; } }
};
if (IU && IU.on) IU.on('saved', e => { ARENA_SAVE.rev = (e && e.rev) || ARENA_SAVE.rev + 1; ARENA_SAVE.pending = Math.max(0, ARENA_SAVE.pending - 1); });

// ui.js waits for this before its first draw, so saved settings and stars show at once.
function EOT_ARENA_READY(boot) {
  if (!IU) { boot(); return; }
  const keys = Object.values(ARENA_KEYS);
  const load = Promise.all(keys.map(k => Promise.resolve().then(() => IU.storage.getItem(k))
    .then(v => { if (typeof v === 'string') ARENA_SAVE.cache.set(k, v); }, () => {})));
  let done = false;
  const go = () => { if (!done) { done = true; ARENA_SAVE.ready = true; boot(); } };
  load.then(go, go);
  setTimeout(go, 2000); // never hang the game on storage
}

/* ---------- 2. online through Arena's room ---------- */
const ARENA_ACTIONS = ['lobby', 'hello', 'pick', 'inp', 'snap', 'start', 'deny'];
const ARENA_NET = {
  joined: false, self: null, players: [], rooms: new Set(), seq: 0, lastSeq: {}, sent: [], queue: [],
  received: 0, sentCount: 0, waiters: [], selfWaiters: [], offline: false,
};

function arenaSelfId(e) { const s = e && e.self; return s == null ? null : String(typeof s === 'object' ? s.id : s); }

function arenaJoin() {
  if (!IU || ARENA_NET.joined) return;
  ARENA_NET.joined = true;
  IU.on('room', e => {
    const self = arenaSelfId(e);
    if (self) ARENA_NET.self = self;
    const now = (Array.isArray(e && e.players) ? e.players : []).map(p => String(p && typeof p === 'object' ? p.id : p)).slice(0, 8);
    const before = ARENA_NET.players;
    ARENA_NET.players = now;
    ARENA_NET.offline = false;
    for (const id of now) if (id !== ARENA_NET.self && !before.includes(id)) arenaPeerEvent('join', id);
    for (const id of before) if (!now.includes(id)) arenaPeerEvent('leave', id);
    if (ARENA_NET.self) ARENA_NET.selfWaiters.splice(0).forEach(f => f(ARENA_NET.self));
  });
  IU.on('message', e => arenaReceive(e));
  IU.on('offline', () => {
    ARENA_NET.offline = true;
    if (NET.role) { NET.onLeft('Lost the connection to the Arena room.'); netLeave(); }
  });
  IU.join();
}
const arenaSelf = () => ARENA_NET.self ? Promise.resolve(ARENA_NET.self) : new Promise(r => ARENA_NET.selfWaiters.push(r));
const arenaOthers = () => ARENA_NET.players.filter(id => id !== ARENA_NET.self);

function arenaPeerEvent(kind, id) {
  for (const room of ARENA_NET.rooms) { const f = room[kind === 'join' ? '_join' : '_leave']; if (f) f({ peerId: id }); }
}

/* Arena allows ~20 messages a second and 4 KiB each. Snapshots and inputs repeat, so when
   we're at the limit they are skipped; everything else waits in a short queue. */
function arenaSend(a, d, to) {
  const msg = { k: 'eot', a, d, to: to || null, n: ++ARENA_NET.seq };
  let text; try { text = JSON.stringify(msg); } catch (e) { return; }
  if (text.length > 4000) return; // over Arena's message size: drop rather than break the room
  const now = performance.now(), s = ARENA_NET.sent;
  while (s.length && now - s[0] > 1000) s.shift();
  if (s.length >= 18) {
    if (a === 'snap' || a === 'inp') return;
    ARENA_NET.queue.push(msg); setTimeout(arenaFlush, 120); return;
  }
  s.push(now); ARENA_NET.sentCount++;
  try { IU.send(msg); } catch (e) { /* offline */ }
}
function arenaFlush() {
  const q = ARENA_NET.queue.splice(0);
  for (const m of q) arenaSend(m.a, m.d, m.to);
}

function arenaReceive(e) {
  if (!e) return;
  const from = String(e.from && typeof e.from === 'object' ? e.from.id : e.from);
  const m = e.data;
  if (!m || m.k !== 'eot' || from === ARENA_NET.self || !ARENA_ACTIONS.includes(m.a)) return;
  if (!ARENA_NET.players.includes(from)) return;                    // only people in this room
  if (m.to != null && String(m.to) !== ARENA_NET.self) return;      // addressed to someone else
  const n = Number(m.n);
  if (!Number.isInteger(n) || n <= (ARENA_NET.lastSeq[from] || 0)) return; // duplicate or replay
  ARENA_NET.lastSeq[from] = n;
  if (m.a === 'lobby') ARENA_NET.waiters.splice(0).forEach(f => f(from));
  let handled = false;
  for (const room of ARENA_NET.rooms) {
    const act = room._acts[m.a];
    if (act) for (const f of act.fns) { f(m.d, { peerId: from }); handled = true; }
  }
  if (handled) ARENA_NET.received++;
}

// The room object net.js expects (the part of Trystero's API it uses).
const EOT_NET_LIB = {
  joinRoom() {
    arenaJoin();
    const room = {
      _acts: {}, _join: null, _leave: null,
      getSelf: async () => ({ peerId: await arenaSelf() }),
      makeAction(name) {
        const act = { fns: [], send: (d, opt) => { arenaSend(name, d, opt && opt.target); return Promise.resolve(); }, onMessage: f => act.fns.push(f) };
        room._acts[name] = act; return act;
      },
      // like Trystero, people already in the room count as joining
      onPeerJoin(f) { room._join = f; setTimeout(() => arenaOthers().forEach(id => room._join && room._join({ peerId: id })), 50); },
      onPeerLeave(f) { room._leave = f; },
      leave: async () => { ARENA_NET.rooms.delete(room); },
    };
    ARENA_NET.rooms.add(room);
    return room;
  },
};

/* Online button in Arena: join the Arena room. If someone there is already hosting a dive,
   take a seat; otherwise host. Two people arriving together: the lower id hosts. */
async function EOT_ONLINE() {
  const ui = globalThis.EOT_UI;
  if (!IU) { ui.toast('Online play works inside IU Arena. Try Dive alone, Race the bots or Couch dive.'); ui.backToMenu('home'); return; }
  arenaJoin();
  const timeout = new Promise(r => setTimeout(() => r(null), 15000));
  const me = await Promise.race([arenaSelf(), timeout]);
  if (!me) { ui.toast("Couldn't reach the Arena room. Try again in a moment."); ui.backToMenu('home'); return; }
  if (NET.role) return;
  if (!arenaOthers().length) { ui.host(false); return; }
  const host = await Promise.race([new Promise(r => ARENA_NET.waiters.push(r)), new Promise(r => setTimeout(() => r(null), 2500))]);
  if (host || [me, ...arenaOthers()].sort()[0] !== me) ui.joinCode('ARENA');
  else ui.host(false);
}

/* ---------- 3. hooks for the Arena checker ---------- */
globalThis.IUArenaTest = {
  // Which screen is up and what the match is doing: stable on the menu, changes on input.
  state() {
    const ui = globalThis.EOT_UI;
    if (!ui || !G) return 'loading';
    const menu = !document.getElementById('lobby').classList.contains('hide');
    if (G.demo) return `menu:${menu ? ui.screen() : 'none'}`;
    const me = G.me || G.players.find(p => p.local) || G.players[0];
    return `${G.state}:${G.mode.name}:${me ? `${me.carry}/${me.banked}/${Math.round(me.cx / 30)},${Math.round(me.cy / 30)}` : '-'}`;
  },
  // Write the current checkpoint (stars, plus settings) through IUArena.storage.
  async save() {
    if (!IU) return 'no-iuarena';
    const rev = ARENA_SAVE.rev;
    STORE.set('echoes-of-the-tide-stars', JSON.stringify(loadStars()));
    const settings = STORE.get('echoes-of-the-tide-settings');
    if (settings) STORE.set('echoes-of-the-tide-settings', settings);
    for (let i = 0; i < 50 && ARENA_SAVE.rev === rev; i++) await new Promise(r => setTimeout(r, 100));
    return ARENA_SAVE.rev;
  },
  // What the game currently holds as progress: stars per wreck.
  progress() {
    const s = loadStars();
    return Object.keys(s).sort().map(k => `${k}=${s[k]}`).join(',') || 'none';
  },
  join() { arenaJoin(); return ARENA_NET.joined; },
  // A legal move: this player's current input, the same message a guest sends every tick.
  send() { arenaSend('inp', [0, 0, 0, 0], null); return ARENA_NET.sentCount; },
  received() { return ARENA_NET.received; },
};

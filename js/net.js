/* Echoes of the Tide — online play.

   No game server: browsers connect directly over WebRTC using Trystero, which
   finds peers through public relays, so this works from a static GitHub Pages site.

   Model: the host runs the real simulation. Guests send their inputs; the host
   sends snapshots ~20 times a second. Each guest predicts its own diver's
   movement locally so controls feel immediate, and smooths everyone else.

   Rooms:  'room-<CODE>'  one match, up to 4 people (empty seats can be bots).
   Public rooms are also advertised in the shared 'public-lobby' room, which the
   room browser listens to. Private rooms are never advertised: join by code/link. */
'use strict';

const NET_LIB = 'https://esm.run/trystero@0.27.0';
const APP_ID = 'sashaironfist/echoes-of-the-tide/v1';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SNAP_RATE = 1 / 20;
const CTX_KINDS = ['gadget', 'lever', 'grab', 'bump'];

const NET = {
  lib: null, room: null, lobby: null, act: {}, lobbyAct: null,
  role: null, code: null, isPublic: false, selfId: null, hostId: null,
  seats: [], settings: null, started: false, inputs: {},
  ads: {}, timers: [], snapT: 0, sendT: 0, ap: 0, lastIn: '', actPrev: false,
  onChange: () => {}, onStart: () => {}, onLeft: () => {}, onRooms: () => {},
};

async function netLib() {
  if (!NET.lib) NET.lib = await import(NET_LIB);
  return NET.lib;
}
function genCode() {
  const a = new Uint32Array(5); crypto.getRandomValues(a);
  return [...a].map(v => CODE_CHARS[v % CODE_CHARS.length]).join('');
}
const cleanName = s => String(s || '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 14) || 'Diver';
const cleanRole = r => (ROLES[r] ? r : Object.keys(ROLES)[0]);
const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

function joinNetRoom(lib, name, opts = {}) {
  return lib.joinRoom({ appId: APP_ID, identity: 'none', ...opts }, name);
}

async function netLeave() {
  NET.timers.forEach(clearInterval); NET.timers = [];
  const rooms = [NET.room, NET.lobby].filter(Boolean);
  Object.assign(NET, { room: null, lobby: null, act: {}, lobbyAct: null, role: null, code: null, started: false, inputs: {}, seats: [], hostId: null, ads: {} });
  await Promise.all(rooms.map(r => r.leave().catch(() => {})));
}

function makeActions(room) {
  const A = n => room.makeAction(n);
  return { lobby: A('lobby'), hello: A('hello'), pick: A('pick'), inp: A('inp'), snap: A('snap'), start: A('start'), deny: A('deny') };
}

/* ---------- hosting ---------- */
async function netHost(isPublic, me, settings) {
  await netLeave();
  const lib = await netLib();
  const code = genCode();
  const room = joinNetRoom(lib, `room-${code}`, { maxUsers: 4 });
  const self = await room.getSelf();
  Object.assign(NET, {
    room, role: 'host', code, isPublic, selfId: self.peerId, hostId: self.peerId, started: false, inputs: {},
    settings: { mode: settings.mode, minutes: settings.minutes, level: settings.level, diff: settings.diff || 'normal', custom: settings.custom || null, flood: !!settings.flood, creatures: !!settings.creatures, chests: !!settings.chests, boots: !!settings.boots, events: !!settings.events },
    seats: [
      { kind: 'host', peer: self.peerId, name: cleanName(me.name), role: cleanRole(me.role) },
      { kind: 'off', role: 'anchor' }, { kind: 'off', role: 'harpoon' }, { kind: 'off', role: 'pump' },
    ],
  });
  const act = NET.act = makeActions(room);

  act.hello.onMessage((d, { peerId }) => {
    if (NET.seats.some(s => s.peer === peerId)) return hostBroadcast();
    if (NET.started) return act.deny.send('That room is already mid-dive. Try again when it finishes.', { target: peerId });
    const seat = NET.seats.find(s => s.kind === 'off') || NET.seats.find(s => s.kind === 'bot');
    if (!seat) return act.deny.send('That room is full.', { target: peerId });
    Object.assign(seat, { kind: 'peer', peer: peerId, name: cleanName(d && d.name), role: cleanRole(d && d.role) });
    hostBroadcast();
  });
  act.pick.onMessage((d, { peerId }) => {
    const seat = NET.seats.find(s => s.peer === peerId);
    if (seat && !NET.started) { seat.role = cleanRole(d && d.role); if (d && d.name) seat.name = cleanName(d.name); hostBroadcast(); }
  });
  act.inp.onMessage((d, { peerId }) => {
    if (!Array.isArray(d)) return;
    NET.inputs[peerId] = { x: clamp(+d[0] || 0, -1, 1), y: clamp(+d[1] || 0, -1, 1), ap: d[2] | 0, boots: !!d[3] };
  });
  room.onPeerJoin(() => hostBroadcast());
  room.onPeerLeave(({ peerId }) => {
    const seat = NET.seats.find(s => s.peer === peerId);
    if (!seat) return;
    if (NET.started && G && G.net === 'host') { // keep the match going: a bot takes over
      const p = G.players.find(q => q.peer === peerId);
      if (p) { p.ctrl = new Bot(); p.bot = true; p.nick += ' (left)'; floatText(G, p.cx, p.y - 12, `${seat.name} left`, '#ffb3a1'); }
      Object.assign(seat, { kind: 'bot', peer: null, name: '' });
    } else Object.assign(seat, { kind: 'off', peer: null, name: '' });
    hostBroadcast();
  });
  if (isPublic) await startAdvertising(lib);
  NET.onChange();
}

function hostBroadcast() {
  if (NET.role !== 'host') return;
  NET.act.lobby.send({ code: NET.code, pub: NET.isPublic, settings: NET.settings, seats: NET.seats, started: NET.started }).catch(() => {});
  sendAd();
  NET.onChange();
}
function hostSetSeat(i, kind) {
  const s = NET.seats[i];
  if (!s || s.kind === 'host' || s.kind === 'peer' || NET.started) return;
  s.kind = kind; hostBroadcast();
}
function hostSetting(k, v) { if (NET.role === 'host' && !NET.started) { NET.settings[k] = v; hostBroadcast(); } }
function netPickRole(role, name) {
  const seat = NET.seats.find(s => s.peer === NET.selfId);
  if (seat) { seat.role = cleanRole(role); seat.name = cleanName(name); }
  if (NET.role === 'host') hostBroadcast();
  else if (NET.act.pick) { NET.act.pick.send({ role, name }, { target: NET.hostId }).catch(() => {}); NET.onChange(); }
}

function hostStart() {
  if (NET.role !== 'host' || NET.started) return;
  const humans = NET.seats.filter(s => s.kind !== 'off');
  if (humans.length < (NET.settings.mode === 'versus' ? 2 : 1)) return;
  NET.started = true;
  const payload = { settings: NET.settings, seats: NET.seats };
  NET.act.start.send(payload).catch(() => {});
  hostBroadcast();
  NET.onStart(payload);
}
function hostBackToRoom() {
  if (NET.role !== 'host') return;
  NET.started = false; hostBroadcast();
}

/* ---------- public room list ---------- */
async function startAdvertising(lib) {
  NET.lobby = joinNetRoom(lib, 'public-lobby');
  NET.lobbyAct = NET.lobby.makeAction('ad');
  NET.lobby.onPeerJoin(({ peerId }) => sendAd(peerId));
  NET.timers.push(setInterval(() => sendAd(), 3000));
}
function sendAd(target) {
  if (NET.role !== 'host' || !NET.isPublic || !NET.lobbyAct) return;
  const host = NET.seats[0];
  const ad = {
    code: NET.code, name: `${host.name}'s room`, mode: NET.settings.mode, diff: NET.settings.diff, level: NET.settings.level, minutes: NET.settings.minutes,
    people: NET.seats.filter(s => s.kind === 'host' || s.kind === 'peer').length,
    open: NET.seats.filter(s => s.kind === 'off' || s.kind === 'bot').length, started: NET.started,
  };
  NET.lobbyAct.send(ad, target ? { target } : undefined).catch(() => {});
}
async function netBrowse() {
  await netLeave();
  const lib = await netLib();
  NET.lobby = joinNetRoom(lib, 'public-lobby');
  NET.lobbyAct = NET.lobby.makeAction('ad');
  NET.lobbyAct.onMessage((d, { peerId }) => {
    if (!d || !d.code) return;
    NET.ads[cleanCode(d.code)] = {
      code: cleanCode(d.code), name: cleanName(String(d.name || '').replace(/'s room$/, '')) + "'s room",
      mode: FORMATS[d.mode] ? d.mode : 'coop', diff: DIFFICULTIES[d.diff] ? d.diff : 'normal', level: d.level, minutes: d.minutes | 0,
      people: d.people | 0, open: d.open | 0, started: !!d.started, peer: peerId, seen: Date.now(),
    };
    NET.onRooms();
  });
  NET.lobby.onPeerLeave(({ peerId }) => {
    for (const k in NET.ads) if (NET.ads[k].peer === peerId) delete NET.ads[k];
    NET.onRooms();
  });
  NET.timers.push(setInterval(() => {
    const now = Date.now();
    for (const k in NET.ads) if (now - NET.ads[k].seen > 9000) delete NET.ads[k];
    NET.onRooms();
  }, 2000));
}

/* ---------- joining ---------- */
async function netJoin(code, me) {
  code = cleanCode(code);
  await netLeave();
  const lib = await netLib();
  const room = joinNetRoom(lib, `room-${code}`, { maxUsers: 4 });
  const self = await room.getSelf();
  Object.assign(NET, { room, role: 'client', code, isPublic: false, selfId: self.peerId, hostId: null, started: false, seats: [] });
  const act = NET.act = makeActions(room);
  const hello = target => act.hello.send({ name: cleanName(me.name), role: cleanRole(me.role) }, target ? { target } : undefined).catch(() => {});

  act.lobby.onMessage((d, { peerId }) => {
    if (!d || !Array.isArray(d.seats)) return;
    NET.hostId = peerId; NET.isPublic = !!d.pub;
    NET.settings = {
      mode: FORMATS[d.settings.mode] ? d.settings.mode : 'coop', minutes: clamp(d.settings.minutes | 0, 1, 15), level: d.settings.level,
      diff: DIFFICULTIES[d.settings.diff] ? d.settings.diff : 'normal', custom: d.settings.custom && typeof d.settings.custom === 'object' ? d.settings.custom : null,
      flood: !!d.settings.flood, creatures: !!d.settings.creatures, chests: !!d.settings.chests, boots: !!d.settings.boots, events: !!d.settings.events,
    };
    NET.seats = d.seats.slice(0, 4).map(s => ({ kind: ['host', 'peer', 'bot', 'off'].includes(s.kind) ? s.kind : 'off', peer: s.peer || null, name: cleanName(s.name), role: cleanRole(s.role) }));
    const wasStarted = NET.started;
    NET.started = !!d.started;
    if (!NET.seats.some(s => s.peer === NET.selfId) && !NET.started) hello(peerId); // not seated yet
    if (wasStarted && !NET.started) NET.onStart(null); // host went back to the room
    NET.onChange();
  });
  act.start.onMessage(d => { if (d && d.seats) { NET.started = true; NET.onStart(d); } });
  act.snap.onMessage(d => applySnap(d));
  act.deny.onMessage(msg => { NET.onLeft(String(msg).slice(0, 120)); netLeave(); });
  room.onPeerJoin(({ peerId }) => hello(peerId));
  room.onPeerLeave(({ peerId }) => {
    if (peerId === NET.hostId) { NET.onLeft('The host left the room.'); netLeave(); }
  });
  room.onError && room.onError(err => {
    if (err && err.code === 'room-full') { NET.onLeft('That room is full.'); netLeave(); }
  });
  NET.timers.push(setTimeout(() => {
    if (NET.role === 'client' && !NET.hostId) { NET.onLeft(`Couldn't find room ${code}. Check the code, or ask the host to keep their tab open.`); netLeave(); }
  }, 20000));
  NET.onChange();
}

/* ---------- match: building the same world on every machine ---------- */
function onlineSlots(seats) {
  return seats.map(s => {
    if (s.kind === 'off') return { src: 'off', role: s.role };
    let src;
    if (NET.role === 'host') src = s.kind === 'host' ? 'any' : s.kind === 'peer' ? `remote:${s.peer}` : 'bot';
    else src = s.peer && s.peer === NET.selfId ? 'any' : 'view';
    return { src, role: s.role, name: s.kind === 'bot' ? 'Bot' : s.name, peer: s.peer, kind: s.kind };
  });
}
function startOnlineMatch(payload) {
  const st = payload.settings || {};
  const diff = resolveDifficulty(DIFFICULTIES[st.diff] ? st.diff : 'normal', st.custom); // clamped, safe from either side
  const fmt = formatOf(st.mode);
  const g = newMatch({ mode: fmt.mode, teamSize: fmt.size || 0, minutes: clamp(st.minutes | 0, 1, 15) || 4, level: st.level, diff, flood: !!st.flood, creatures: !!st.creatures, chests: !!st.chests, boots: !!st.boots, events: !!st.events, slots: onlineSlots(payload.seats) }, false, { net: NET.role });
  g.me = g.players.find(p => p.peer && p.peer === NET.selfId) || null;
  NET.inputs = {}; NET.ap = 0; NET.actPrev = false; NET.snapT = 0; NET.lastIn = '';
  return g;
}

/* ---------- host: snapshots ---------- */
const r1 = v => Math.round(v * 10) / 10;
function hostSnapshot(g, dt) {
  if (g.net !== 'host' || !NET.act.snap) return;
  NET.snapT -= dt;
  if (NET.snapT > 0) return;
  NET.snapT = g.state === 'over' ? 0.5 : SNAP_RATE;
  const d = {
    st: g.state, cd: r1(g.countdown), tl: r1(g.timeLeft), tm: r1(g.time), lv: g.level, td: g.tideDir, tt: r1(g.tideT), ch: g.chan, tb: g.teamBank,
    P: g.players.map(p => [r1(p.x), r1(p.y), Math.round(p.vx), Math.round(p.vy), p.face, Math.round(p.o2), p.carry, p.banked,
      (p.stranded ? 1 : 0) | (p.climbing ? 2 : 0) | (p.onGround ? 4 : 0) | (p.stun > 0 ? 8 : 0) | (p.tug ? 16 : 0) | (p.bot ? 32 : 0) | (p.jet > 0 ? 64 : 0) | (p.boots ? 128 : 0),
      r1(p.cd), p.grabbed, p.rescues, CTX_KINDS.indexOf(p.ctx.k), p.uses, p.power ? POWER_IDS.indexOf(p.power.k) : -1, p.power ? r1(p.power.t) : 0]),
    fd: r1(g.flood), ts: g.teamScore, sd: g.strands,
    C: g.chests.map(c => [r1(c.x), r1(c.y)]),
    A: g.airBubbles.map(b => [r1(b.x), r1(b.y)]),
    V: g.event ? [Object.keys(MAP_EVENTS).indexOf(g.event.k), r1(g.event.t), g.event.dir] : null,
    F: g.foes.map(e => [r1(e.x), r1(e.y), e.dir, r1(e.lunge), r1(e.aim), e.dry ? 1 : 0]),
    Q: g.shots.map(s => [r1(s.x), r1(s.y), Math.round(s.vx)]),
    B: g.bells.map(b => [Math.round(b.x), Math.round(b.y), b.r, r1(b.t), b.max]),
    E: g.pearls.map(e => [r1(e.x), r1(e.y), Math.round(e.ph * 100) / 100]),
    H: g.hooks.map(h => [r1(h.x), r1(h.y), g.players.indexOf(h.owner)]),
    Z: g.zones.map(z => [z.type === 'pump' ? 0 : 1, z.c0, z.c1, r1(z.t), z.max, Math.round(z.lockY || 0)]),
    L: g.lv.levers.map(l => r1(l.anim)),
    R: g.result ? { title: g.result.title, sub: g.result.sub, win: !!g.result.win, w: g.players.indexOf(g.result.winner), wt: g.result.winTeam ?? -1 } : null,
    X: g.netEv.splice(0, 60),
  };
  NET.act.snap.send(d).catch(() => {});
}

/* ---------- client: apply snapshots, predict own diver ---------- */
function applySnap(d) {
  const g = G;
  if (!g || g.net !== 'client' || !d || !Array.isArray(d.P)) return;
  if (g.state !== 'over') g.state = d.st === 'over' ? 'play' : d.st;
  g.countdown = +d.cd || 0; g.timeLeft = +d.tl || 0; g.level = d.lv | 0; g.tideDir = d.td < 0 ? -1 : 1; g.tideT = +d.tt || 0;
  g.chan = d.ch || g.chan; g.teamBank = d.tb | 0; g.flood = +d.fd || 0; g.strands = d.sd | 0;
  if (Array.isArray(d.ts)) g.teamScore = [d.ts[0] | 0, d.ts[1] | 0];
  g.chests = (d.C || []).slice(0, 4).map(a => ({ x: +a[0], y: +a[1], t: g.time }));
  g.airBubbles = (d.A || []).slice(0, 30).map((a, i) => ({ x: +a[0], y: +a[1], ph: i, r: 9 }));
  const ek = Array.isArray(d.V) && Object.keys(MAP_EVENTS)[d.V[0]];
  g.event = ek ? { k: ek, t: +d.V[1] || 0, dir: d.V[2] < 0 ? -1 : 1 } : null;
  if (Array.isArray(d.F)) d.F.forEach((a, i) => { const e = g.foes[i]; if (e && Array.isArray(a)) Object.assign(e, { x: +a[0], y: +a[1], dir: a[2] < 0 ? -1 : 1, lunge: +a[3] || 0, aim: +a[4] || 0, dry: !!a[5] }); });
  if (Array.isArray(d.Q)) g.shots = d.Q.slice(0, 40).map(a => ({ x: +a[0], y: +a[1], vx: +a[2] || 0, vy: 0, t: 1 }));
  if (Math.abs(g.time - d.tm) > 0.5) g.time = +d.tm || g.time;
  d.P.forEach((a, i) => {
    const p = g.players[i]; if (!p || !Array.isArray(a)) return;
    const [x, y, vx, vy, face, o2, carry, banked, f, cd, gr, rs, ck, uses, pw, pt] = a;
    Object.assign(p, { o2, carry, banked, cd, grabbed: gr, rescues: rs, uses: uses | 0, stranded: !!(f & 1), netStun: !!(f & 8), netTug: !!(f & 16), bot: !!(f & 32), netJet: !!(f & 64) });
    p.power = POWER_IDS[pw] ? { k: POWER_IDS[pw], t: +pt || 0 } : null;
    if (p !== g.me) p.boots = !!(f & 128);
    p.ctx = { k: CTX_KINDS[ck] || 'gadget' };
    p.snapAge = 0;
    const predicted = p === g.me && !p.stranded && !p.netStun && !p.netTug && !p.netJet;
    if (predicted) {
      const ex = x - p.x, ey = y - p.y, e2 = ex * ex + ey * ey;
      if (e2 > 96 * 96) { p.x = x; p.y = y; p.vx = vx; p.vy = vy; }
      else if (e2 > 36 * 36) { p.x += ex * 0.3; p.y += ey * 0.3; }
      p.tx = undefined;
    } else {
      p.tx = x; p.ty = y; p.vx = vx; p.vy = vy; p.face = face;
      p.climbing = !!(f & 2); p.onGround = !!(f & 4);
      if (p.x === undefined || Math.abs(p.x - x) > 120 || Math.abs(p.y - y) > 120) { p.x = x; p.y = y; }
    }
  });
  g.pearls = (d.E || []).map((a, i) => {
    const o = g.pearls[i], far = !o || Math.hypot(o.x - a[0], o.y - a[1]) > 30;
    return { x: far ? a[0] : o.x, y: far ? a[1] : o.y, tx: a[0], ty: a[1], ph: +a[2] || 0, reel: null };
  });
  g.hooks = (d.H || []).map(a => ({ x: a[0], y: a[1], owner: g.players[a[2]] })).filter(h => h.owner);
  g.bells = (d.B || []).map(a => ({ x: +a[0], y: +a[1], r: clamp(+a[2] || 30, 10, 60), t: +a[3] || 0, max: +a[4] || 8 }));
  g.zones = (d.Z || []).map(a => ({ type: a[0] ? 'anchor' : 'pump', c0: a[1], c1: a[2], t: a[3], max: a[4], lockY: a[5] }));
  (d.L || []).forEach((v, i) => { if (g.lv.levers[i]) g.lv.levers[i].anim = +v || 0; });
  for (const e of d.X || []) {
    if (!Array.isArray(e)) continue;
    if (e[0] === 's') { const f = SFX[e[1]]; if (f) f(); }
    else if (e[0] === 't') g.texts.push({ x: +e[1], y: +e[2], txt: String(e[3]).slice(0, 40), color: String(e[4]).slice(0, 20), t: 1.4 });
    else if (e[0] === 'b') g.banner = { txt: String(e[1]).slice(0, 40), sub: String(e[2] || '').slice(0, 60), t: 2.2 };
    else if (e[0] === 'p') spawnPart(g, e[1] === 'spark' ? 'spark' : 'ring', +e[2], +e[3], +e[4], +e[5], String(e[6]).slice(0, 20));
  }
  if (d.R && g.state !== 'over') {
    g.state = 'over';
    g.result = { title: String(d.R.title).slice(0, 60), sub: String(d.R.sub).slice(0, 120), win: !!d.R.win, winner: g.players[d.R.w] || null };
    if (d.R.wt === 0 || d.R.wt === 1) g.result.winTeam = d.R.wt;
    const mine = g.result.win || (g.result.winner && g.result.winner === g.me) || (g.me && g.result.winTeam === g.me.team);
    g.stars = starsFor(g); g.newBest = g.stars > 0 && saveStars(g, g.stars);
    const f = SFX[mine ? 'win' : 'lose']; if (f) f();
    onMatchOver(g);
  }
}

function clientTick(g, dt) {
  g.time += dt;
  updateEffects(g, dt);
  updateWater(g, dt);
  updateFloats(g, dt);
  g.tideT = Math.max(0, g.tideT - dt);
  if (g.state === 'play') g.timeLeft = Math.max(0, g.timeLeft - dt);
  if (g.state === 'countdown') {
    g.countdown -= dt;
    const n = Math.ceil(g.countdown);
    if (n < g.lastCount && n > 0) { g.lastCount = n; sfx('count'); }
  }
  for (const z of g.zones) z.t = Math.max(0, z.t - dt);
  for (const b of g.bells) b.t = Math.max(0, b.t - dt);
  for (const e of g.foes) e.t += dt; // animation only; the host moves them
  for (const p of g.players) {
    const s = g.surf[colAt(p.cx)];
    p.inWater = p.cy > s; p.headUnder = p.y + 6 > s; p.anim += dt;
    p.snapAge = (p.snapAge || 0) + dt;
    if (p === g.me && g.state === 'play' && !p.stranded && !p.netStun && !p.netTug && !p.netJet) {
      const raw = p.ctrl.read(g, p, dt);
      p.inp = { x: raw.x, y: raw.y, act: false };
      p.dropT = Math.max(0, p.dropT - dt);
      moveDiver(g, p, dt);
      if (p.headUnder && p.o2 < 25) { const sec = Math.ceil(p.o2 / CFG.o2Drain); if (sec !== p.lowSec) { p.lowSec = sec; sfx('low'); } } else p.lowSec = 0;
    } else if (p.tx !== undefined) {
      if (p.snapAge < 0.12) { p.tx += p.vx * dt; p.ty += p.vy * dt; }
      const k = Math.min(1, dt * 16);
      p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k;
    }
    if (p.headUnder && !p.stranded && (p.bubbleT -= dt) <= 0) { p.bubbleT = rnd(0.25, 0.7); spawnPart(g, 'bubble', p.cx + p.face * 4, p.y + 2, rnd(-10, 10), -40); }
  }
  for (const e of g.pearls) { const k = Math.min(1, dt * 14); e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k; }
  for (const l of g.lv.levers) l.anim = Math.max(0, l.anim - dt * 3);
  sendInput(g, dt);
}

function sendInput(g, dt) {
  if (!g.me || !NET.act.inp || !NET.hostId) return;
  const r = g.me.ctrl.read(g, g.me, 0);
  if (r.act && !NET.actPrev) NET.ap++;
  NET.actPrev = r.act;
  const msg = [Math.round(r.x * 100) / 100, Math.round(r.y * 100) / 100, NET.ap, g.me.boots ? 1 : 0];
  const key = msg.join();
  NET.sendT -= dt;
  if (key !== NET.lastIn || NET.sendT <= 0) {
    NET.lastIn = key; NET.sendT = 0.1;
    NET.act.inp.send(msg, { target: NET.hostId }).catch(() => {});
  }
}

/* Echoes of the Tide — menus, HUD, overlays and the main loop. */
'use strict';
{
  const $ = id => document.getElementById(id);
  const SETTINGS_KEY = 'echoes-of-the-tide-settings';
  const roleIds = Object.keys(ROLES);
  const coarse = matchMedia('(pointer: coarse)').matches;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- settings ---------- */
  const DEFAULTS = {
    name: '', role: 'pump', mode: 'coop', minutes: 4, level: LEVELS[0].id, diff: 'normal', custom: customDefaults(), flood: false, creatures: false,
    chests: true, boots: false, events: false, botFormat: 'versus', dark: false,
    slots: [
      { src: coarse ? 'touch' : 'kb1', role: 'pump' }, { src: 'kb2', role: 'anchor' },
      { src: 'bot', role: 'harpoon' }, { src: 'off', role: 'pump' },
    ],
  };
  let S = load();
  function load() {
    try {
      const s = JSON.parse(STORE.get(SETTINGS_KEY));
      if (s && Array.isArray(s.slots) && s.slots.length === 4) {
        const out = { ...DEFAULTS, ...s, custom: { ...customDefaults(), ...(s.custom || {}) } };
        if (!DIFFICULTIES[out.diff]) out.diff = 'normal';
        if (!ROLES[out.role]) out.role = 'pump';
        if (!FORMATS[out.mode]) out.mode = 'coop';
        if (!FORMATS[out.botFormat] || out.botFormat === 'coop') out.botFormat = 'versus';
        out.slots.forEach(sl => { if (!ROLES[sl.role]) sl.role = 'pump'; });
        return out;
      }
    } catch (e) { /* storage unavailable */ }
    return structuredClone(DEFAULTS);
  }
  function save() { STORE.set(SETTINGS_KEY, JSON.stringify(S)); }
  const me = () => ({ name: S.name || 'Diver', role: S.role });

  let paused = false;
  let screen = 'home', customReturn = 'home';
  const diffNow = () => resolveDifficulty(S.diff, S.custom);
  /* ---------- hover / focus tips ---------- */
  function roleTip(id) {
    const r = ROLES[id];
    return `${r.name}: ${r.blurb}\nCooldown: ${r.cd} s on Normal (cooldowns scale with difficulty).`;
  }
  // A preset written out as the Custom rules that recreate it, field by field.
  function diffTip(id) {
    if (id === '__edit') return 'Open the Custom rules editor to set your own time limit, pearl spawn rate, tide speed, oxygen drain, gadget cooldowns and gadget limits.';
    if (id === 'custom') return `Your Custom rules:\n${customLines(S.custom)}`;
    const vals = { ...CFG_BASE, minutes: S.minutes, ...resolveDifficulty(id) };
    return `${DIFFICULTIES[id].name}: ${DIFFICULTIES[id].blurb}\n\nTo recreate it in Custom, enter:\n${customLines(vals)}`;
  }
  function customLines(v) {
    const r = { ...resolveDifficulty('custom', v) };
    return CUSTOM_FIELDS.map(f => `• ${f.label}: ${r[f.k]}${f.unit && f.unit !== '×' ? ' ' + f.unit : f.unit}`).join('\n');
  }
  /* Extras: independent on/off switches. */
  const EXTRAS = [
    { k: 'creatures', t: 'Creatures', tip: 'Each dungeon gets its own creatures: crabs, jellyfish, eels, magma crabs, and pirates with swords and guns on the galleon. A touch stuns you, costs air and knocks a pearl loose. Difficulty sets how many and how fast.' },
    { k: 'flood', t: 'Rising flood', tip: 'The water never stops creeping up, on top of the tide. Slow on Easy, faster on Hard (Custom: Rising flood speed). Banks drown too, so air gets scarce late in the dive.' },
    { k: 'chests', t: 'Treasure chests', tip: 'Every so often a chest washes in. First to touch it gets 10 seconds of something good: no air loss, turbo fins, a pearl magnet, a bubble shield, or two free pearls.' },
    { k: 'boots', t: 'Heavy boots', tip: 'Tap down twice to strap on heavy boots: you sink and walk along the bottom instead of floating. Slower, but you can reach the deep pearls fast. Tap down twice again to take them off.' },
    { k: 'events', t: 'Map events', tip: 'About every 40 seconds something happens: a vent surge, a pearl shower, a riptide, the tide slipping. The galleon lurches and the volcano rumbles.' },
  ];
  function extras(el, cur, on, disabled) {
    el.innerHTML = EXTRAS.map(x => `<button type="button" data-k="${x.k}" aria-pressed="${!!cur[x.k]}" data-tip="${esc(x.tip)}"${disabled ? ' disabled' : ''}>${cur[x.k] ? '✓ ' : ''}${esc(x.t)}</button>`).join('');
    el.onclick = e => { const b = e.target.closest('button'); if (b && !b.disabled) on(b.dataset.k, !cur[b.dataset.k]); };
  }
  const toggleExtra = (k, v) => { S[k] = v; save(); draw(); };
  const DIFF_OPTS = () => Object.entries(DIFFICULTIES).map(([v, d]) => ({ v, t: d.name, tip: diffTip(v) })).concat([{ v: '__edit', t: 'Edit custom rules…', tip: diffTip('__edit') }]);
  function pickDiff(v, from) {
    if (v === '__edit') { customReturn = from; go('custom'); return; }
    S.diff = v; save();
    if (from === 'room') hostSetting('diff', v);
    draw();
  }
  function customSummary(c) {
    const r = resolveDifficulty('custom', c);
    return `Custom: ${r.minutes} min, a pearl every ${r.pearlInterval} s, tide every ${r.tideInterval} s, oxygen −${r.o2Drain}/s, cooldowns ×${r.cdScale}, ${r.gadgetUses ? r.gadgetUses + ' gadget uses' : 'unlimited gadgets'}, quota ×${r.quotaScale}, versus to ${r.versusTarget}.`;
  }

  /* ---------- small UI helpers ---------- */
  function seg(el, opts, cur, on, disabled) {
    el.innerHTML = opts.map(o => `<button type="button" data-v="${esc(o.v)}" aria-pressed="${String(o.v) === String(cur)}"${o.tip ? ` data-tip="${esc(o.tip)}"` : ''}${disabled ? ' disabled' : ''}>${esc(o.t)}</button>`).join('');
    el.onclick = e => { const b = e.target.closest('button'); if (b && !b.disabled) on(b.dataset.v); };
  }
  const MODE_OPTS = () => Object.entries(FORMATS).map(([v, f]) => ({ v, t: f.t, tip: MODES[f.mode].blurb }));
  const BOT_OPTS = () => Object.entries(FORMATS).filter(([v]) => v !== 'coop').map(([v, f]) => ({ v, t: f.t }));
  const fmtSettings = f => { const x = formatOf(f); return { mode: x.mode, teamSize: x.size || 0 }; };
  const fmtBlurb = f => f === '1v1' ? 'Just you and one rival. Stomp them, shove them, out-bank them.'
    : f === '2v2' || f === '3v3' ? `Two teams of ${f[0]}. Empty spots get bots. ${MODES.teams.blurb}` : MODES[formatOf(f).mode].blurb;
  const LEN_OPTS = [3, 4, 5].map(v => ({ v, t: `${v} min` }));
  const LEVEL_OPTS = () => LEVELS.map(l => ({ v: l.id, t: l.name }));
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.remove('hide');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hide'), 5000);
  }
  function show(id, on) {
    $(id).classList.toggle('hide', !on);
    // Lock page scrolling while a full-window overlay is up.
    document.body.classList.toggle('ovopen', ['lobby', 'pause', 'end'].some(o => !$(o).classList.contains('hide')));
  }
  function go(name) {
    screen = name;
    for (const s of ['Home', 'Setup', 'Local', 'Online', 'Room', 'Custom', 'Help']) show(`scr${s}`, s.toLowerCase() === name);
    $('lobby').scrollTop = 0;
    show('lobby', true);
    draw();
  }

  /* ---------- screens ---------- */
  const levelName = id => (LEVELS.find(l => l.id === id) || LEVELS[0]).name;
  function starStr(id) {
    const st = loadStars(), c = st[`${id}|coop`] || 0, v = st[`${id}|rival`] || 0;
    return c || v ? ` ${'★'.repeat(Math.max(c, v))}` : '';
  }
  function drawHome() {
    $('nameIn').value = S.name;
    const on = EXTRAS.filter(x => S[x.k]).map(x => x.t.toLowerCase());
    $('kitSum').textContent = `${ROLES[S.role].name} · ${DIFFICULTIES[S.diff].name} · ${levelName(S.level)}`;
    $('kitSub').textContent = on.length ? on.join(', ') : 'no switches on';
    $('botsSub').textContent = S.botFormat === 'versus' ? 'Three greedy robots want your pearls' : `${FORMATS[S.botFormat].t} with bots`;
    previewLevel(S.level);
  }
  function drawSetup() {
    seg($('roleSeg'), roleIds.map(r => ({ v: r, t: ROLES[r].name, tip: roleTip(r) })), S.role, v => { S.role = v; save(); drawSetup(); });
    seg($('diffSeg'), DIFF_OPTS(), S.diff, v => pickDiff(v, 'setup'));
    seg($('hLevelSeg'), LEVELS.map(l => ({ v: l.id, t: l.name + starStr(l.id) })), S.level, v => { S.level = v; save(); drawSetup(); });
    seg($('botFmtSeg'), BOT_OPTS(), S.botFormat, v => { S.botFormat = v; save(); drawSetup(); });
    extras($('hExtras'), S, toggleExtra);
    previewLevel(S.level);
    $('diffBlurb').textContent = S.diff === 'custom' ? customSummary(S.custom) : DIFFICULTIES[S.diff].blurb;
  }
  $('kitBtn').onclick = () => go('setup');
  $('setupDone').onclick = () => go('home');
  function setDark(on) {
    S.dark = on; save();
    document.body.classList.toggle('dark', on);
    $('darkBtn').setAttribute('aria-pressed', String(on));
    $('darkBtn').textContent = on ? 'Lights on' : 'Lights off';
  }
  $('darkBtn').onclick = () => setDark(!S.dark);
  setDark(!!S.dark);
  function drawCustom() {
    const r = resolveDifficulty('custom', S.custom);
    $('customFields').innerHTML = CUSTOM_FIELDS.map(f => `
      <label class="field"><span>${esc(f.label)}${f.unit ? ` (${esc(f.unit)})` : ''}</span>
        <input type="number" id="cf-${f.k}" data-k="${f.k}" min="${f.min}" max="${f.max}" step="${f.step}" value="${r[f.k]}" inputmode="decimal"></label>`).join('');
  }
  $('customFields').addEventListener('change', e => {
    const k = e.target.dataset.k; if (!k) return;
    S.custom[k] = Number(e.target.value);
    S.custom = resolveDifficulty('custom', S.custom); // clamp to the allowed range
    e.target.value = S.custom[k];
    S.diff = 'custom'; save();
  });
  $('customDone').onclick = () => {
    if (customReturn === 'room' && NET.role === 'host') { hostSetting('custom', S.custom); hostSetting('diff', 'custom'); }
    go(customReturn);
  };
  $('customReset').onclick = () => { S.custom = customDefaults(); save(); drawCustom(); };
  function drawLocal() {
    seg($('modeSeg'), MODE_OPTS(), S.mode, v => { S.mode = v; save(); drawLocal(); });
    seg($('lenSeg'), LEN_OPTS, S.minutes, v => { S.minutes = +v; save(); drawLocal(); });
    seg($('levelSeg'), LEVEL_OPTS(), S.level, v => { S.level = v; save(); drawLocal(); });
    previewLevel(S.level);
    seg($('lDiffSeg'), DIFF_OPTS(), S.diff, v => pickDiff(v, 'local'));
    extras($('lExtras'), S, toggleExtra);
    $('modeBlurb').textContent = fmtBlurb(S.mode);
    $('slots').innerHTML = S.slots.map((s, i) => `
      <div class="slot${s.src === 'off' ? ' off' : ''}" style="--pc:${COLORS[i]}">
        <b>P${i + 1}</b>
        <label><span class="sr">Player ${i + 1} controls</span>
          <select id="src${i}" data-i="${i}" data-k="src">${SOURCES.map(o => `<option value="${o.v}"${o.v === s.src ? ' selected' : ''}>${esc(o.t)}</option>`).join('')}</select></label>
        <label><span class="sr">Player ${i + 1} role</span>
          <select id="role${i}" data-i="${i}" data-k="role"${s.src === 'off' ? ' disabled' : ''}>${roleIds.map(r => `<option value="${r}"${r === s.role ? ' selected' : ''}>${esc(ROLES[r].name)}</option>`).join('')}</select></label>
      </div>`).join('');
    const n = S.slots.filter(s => s.src !== 'off').length;
    const keys = S.slots.filter(s => !['off', 'bot'].includes(s.src)).map(s => s.src);
    const dup = keys.find((k, i) => keys.indexOf(k) !== i);
    const needTwo = S.mode === 'versus' && n < 2;
    const teamN = FORMATS[S.mode].size ? FORMATS[S.mode].size * 2 : 0;
    $('startBtn').disabled = n < 1 || needTwo;
    $('lobbyNote').textContent = n < 1 ? 'Fill at least one seat.'
      : needTwo ? 'Versus needs two divers: set a seat to Bot.'
      : dup ? 'Two players share one control scheme: they will move together.'
      : teamN && n > teamN ? `${FORMATS[S.mode].t} uses ${teamN} divers: the first ${teamN} seats play.`
      : teamN && n < teamN ? `${n} of you, plus ${teamN - n} bot${teamN - n > 1 ? 's' : ''} to even it out.`
      : `${n} diver${n > 1 ? 's' : ''} ready.`;
  }
  $('slots').addEventListener('change', e => {
    const t = e.target; if (!t.dataset.k) return;
    S.slots[+t.dataset.i][t.dataset.k] = t.value; save(); drawLocal();
  });

  function drawRooms() {
    const list = Object.values(NET.ads).sort((a, b) => a.started - b.started || b.people - a.people);
    $('roomList').innerHTML = !NET.lobby ? '<p class="note">Connecting to the room list…</p>'
      : list.length ? list.map(r => `
        <div class="roomrow">
          <div><b>${esc(r.name)}</b><small>${esc(formatOf(r.mode).t)} · ${esc(DIFFICULTIES[r.diff].name)} · ${esc((LEVELS.find(l => l.id === r.level) || LEVELS[0]).name)} · ${r.minutes} min</small></div>
          <span>${r.people} in · ${r.started ? 'mid-dive' : `${r.open} open`}</span>
          <button class="btn" type="button" data-code="${esc(r.code)}"${r.started || !r.open ? ' disabled' : ''}>Join</button>
        </div>`).join('')
      : '<p class="note">No public rooms right now. Host one, and it will show up here for everyone.</p>';
  }
  $('roomList').addEventListener('click', e => { const b = e.target.closest('[data-code]'); if (b) joinCode(b.dataset.code); });

  function drawRoom() {
    const host = NET.role === 'host';
    $('roomCode').textContent = NET.code || '·····';
    $('roomKind').textContent = NET.role === 'host' ? (NET.isPublic ? 'Public, listed for everyone' : 'Private, invite only') : (NET.hostId ? 'Connected' : 'Connecting…');
    const link = `${location.origin}${location.pathname}?room=${NET.code || ''}`;
    $('shareLink').value = link;
    const st = NET.settings || { mode: 'coop', minutes: 4, level: LEVELS[0].id };
    seg($('rModeSeg'), MODE_OPTS(), st.mode, v => hostSetting('mode', v), !host);
    seg($('rLenSeg'), LEN_OPTS, st.minutes, v => hostSetting('minutes', +v), !host);
    seg($('rLevelSeg'), LEVEL_OPTS(), st.level, v => hostSetting('level', v), !host);
    extras($('rExtras'), st, (k, v) => { S[k] = v; save(); hostSetting(k, v); }, !host);
    previewLevel(st.level); // everyone in the room sees the host's dungeon behind the menu
    const dOpts = host ? DIFF_OPTS() : Object.entries(DIFFICULTIES).map(([v, d]) => ({ v, t: d.name, tip: v === 'custom' && st.custom ? `The host's Custom rules:\n${customLines(st.custom)}` : diffTip(v) }));
    seg($('rDiffSeg'), dOpts, st.diff || 'normal', v => pickDiff(v, 'room'), !host);
    $('rDiffNote').textContent = st.diff === 'custom' ? customSummary(st.custom) : (DIFFICULTIES[st.diff] || DIFFICULTIES.normal).blurb;
    $('roomSeats').innerHTML = (NET.seats.length ? NET.seats : [{ kind: 'off' }, { kind: 'off' }, { kind: 'off' }, { kind: 'off' }]).map((s, i) => {
      const mine = s.peer && s.peer === NET.selfId;
      const who = s.kind === 'host' || s.kind === 'peer' ? `${esc(s.name)}${mine ? ' (you)' : ''}${s.kind === 'host' ? ' · host' : ''}`
        : s.kind === 'bot' ? 'Bot' : 'Open seat';
      const roleCtl = mine
        ? `<select data-myrole aria-label="Your role">${roleIds.map(r => `<option value="${r}"${r === s.role ? ' selected' : ''}>${esc(ROLES[r].name)}</option>`).join('')}</select>`
        : s.kind === 'off' ? '' : `<span class="rolename">${esc(ROLES[s.role] ? ROLES[s.role].name : '')}</span>`;
      const seatCtl = host && (s.kind === 'off' || s.kind === 'bot')
        ? `<select data-seat="${i}" aria-label="Seat ${i + 1}"><option value="off"${s.kind === 'off' ? ' selected' : ''}>Open for a player</option><option value="bot"${s.kind === 'bot' ? ' selected' : ''}>Bot</option></select>` : '';
      return `<div class="slot${s.kind === 'off' ? ' off' : ''}" style="--pc:${COLORS[i]}"><b>P${i + 1}</b><span class="who">${who}</span>${roleCtl}${seatCtl}</div>`;
    }).join('');
    const filled = NET.seats.filter(s => s.kind !== 'off').length;
    const canStart = host && !NET.started && filled >= (st.mode === 'versus' ? 2 : 1);
    $('rModeBlurb') && ($('rModeBlurb').textContent = fmtBlurb(st.mode));
    $('roomStart').classList.toggle('hide', !host);
    $('roomStart').disabled = !canStart;
    $('roomNote').textContent = !NET.room ? 'Connecting…'
      : host ? (filled < 2 && st.mode === 'versus' ? 'Versus needs two divers: wait for a friend or add a bot.' : 'Share the code or link. Start when everyone is in.')
      : NET.hostId ? 'Waiting for the host to start the dive.' : 'Looking for the room…';
  }
  $('roomSeats').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.seat !== undefined) hostSetSeat(+t.dataset.seat, t.value);
    else if (t.hasAttribute('data-myrole')) { S.role = t.value; save(); netPickRole(t.value, S.name || 'Diver'); }
  });

  function draw() {
    if (screen === 'home') drawHome();
    else if (screen === 'local') drawLocal();
    else if (screen === 'online') drawRooms();
    else if (screen === 'room') drawRoom();
    else if (screen === 'custom') drawCustom();
    else if (screen === 'setup') drawSetup();
  }
  // The animated menu background shows the dungeon currently picked.
  function previewLevel(id) {
    if (!G || !G.demo || !LEVELS.some(l => l.id === id) || G.lv.def.id === id) return;
    startDemo(id);
  }
  NET.onChange = () => { if (screen === 'room') drawRoom(); };
  NET.onRooms = () => { if (screen === 'online') drawRooms(); };
  NET.onLeft = msg => { toast(msg); backToMenu('online'); };
  NET.onStart = payload => {
    if (!payload) { // host went back to the room after a match
      document.body.classList.add('demo'); startDemo(); go('room'); return;
    }
    beginMatch(() => startOnlineMatch(payload));
  };

  /* ---------- HUD ---------- */
  let cardEls = [];
  function buildHud(g) {
    $('cards').innerHTML = g.players.map(p => `
      <div class="card${p === g.me || (!g.net && p.local) ? ' mine' : ''}" style="--pc:${p.color}">
        <div class="ct"><b>${p.name}</b><span>${esc(p.nick && !p.bot ? p.nick : p.role.name)}</span>${p.bot ? '<em>Bot</em>' : ''}</div>
        <div class="bar" title="Oxygen"><i></i></div>
        <div class="cs"><span class="info"></span><span class="gad"></span></div>
      </div>`).join('');
    cardEls = [...$('cards').children].map(el => ({ el, o2: el.querySelector('.bar i'), info: el.querySelector('.info'), gad: el.querySelector('.gad'), last: {} }));
  }
  const setText = (el, cache, k, v) => { if (cache[k] !== v) { cache[k] = v; el.textContent = v; } };
  const hudCache = {};
  function updHud(g) {
    if (g.demo) return;
    setText($('clock'), hudCache, 'c', fmtTime(g.timeLeft));
    const st = g.mode.status(g);
    setText($('goalLabel'), hudCache, 'gl', st.label);
    setText($('goalVal'), hudCache, 'gv', st.value);
    $('goalBar').style.width = `${Math.round(clamp(st.pct, 0, 1) * 100)}%`;
    setText($('tideVal'), hudCache, 'tv', `Tier ${g.level} of ${g.lv.maxLevel}`);
    setText($('tideNext'), hudCache, 'tn', `${g.tideDir > 0 ? 'Rises' : 'Falls'} in ${Math.ceil(g.tideT)} s${g.floodRate || g.flood ? ' · flooding' : ''}`);
    $('tideNext').classList.toggle('warn', g.tideT < 3);
    g.players.forEach((p, i) => {
      const c = cardEls[i]; if (!c) return;
      const o2 = Math.round(p.o2);
      if (c.last.o2 !== o2) {
        c.last.o2 = o2;
        c.o2.style.width = `${o2}%`;
        c.o2.style.background = o2 < 25 ? '#ff5d5d' : o2 < 50 ? '#ffd23f' : '#5fe0cf';
      }
      c.el.classList.toggle('out', p.stranded);
      setText(c.info, c.last, 'i', p.stranded ? 'Out of air' : `${p.carry} carried · ${p.banked} banked`);
      const left = p.uses >= 0 ? ` · ${p.uses} left` : '';
      setText(c.gad, c.last, 'g', p.uses === 0 ? `${p.role.name} spent` : p.cd > 0 ? `${p.role.name} ${Math.ceil(p.cd)}s${left}` : `${p.role.name} ready${left}`);
    });
  }

  /* ---------- flow ---------- */
  function startDemo(level = S.level) {
    newMatch({ mode: 'coop', minutes: 5, level, slots: [0, 1, 2, 3].map(i => ({ src: 'bot', role: roleIds[i % roleIds.length] })) }, true);
    paused = false;
    document.body.classList.add('demo');
    show('end', false); show('pause', false);
    $('touch').classList.add('hide');
    updateRotate();
    layout();
  }
  function backToMenu(where = 'home') {
    if (NET.role) netLeave();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    startDemo();
    go(where);
    if (where === 'online') browse();
  }
  function beginMatch(build) {
    audioInit();
    if (document.activeElement) document.activeElement.blur();
    const g = build();
    buildHud(g);
    paused = false;
    document.body.classList.remove('demo');
    show('lobby', false); show('end', false); show('pause', false);
    const usesTouch = g.players.some(p => p.local && (p.src === 'touch' || (p.src === 'any' && coarse)));
    $('touch').classList.toggle('hide', !usesTouch);
    if (phone) { // a dive on a phone goes full screen and, where allowed, locks sideways
      const el = $('play');
      // only where the page may go full screen (an embedding frame can forbid it)
      if (!document.fullscreenElement && document.fullscreenEnabled && el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).then(() => window.screen.orientation && window.screen.orientation.lock && window.screen.orientation.lock('landscape').catch(() => {})).catch(() => {});
    }
    updateRotate();
    layout();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  let lastLocal = null;
  function playLocal(settings) {
    Object.assign(settings, fmtSettings(settings.mode));
    settings.diff = diffNow();
    for (const x of EXTRAS) settings[x.k] = !!S[x.k];
    lastLocal = settings; beginMatch(() => newMatch(settings, false));
  }
  const solo = () => playLocal({ mode: 'coop', minutes: S.minutes, level: S.level, slots: [{ src: 'any', role: S.role }, { src: 'off', role: 'pump' }, { src: 'off', role: 'pump' }, { src: 'off', role: 'pump' }] });
  // Bot races: free-for-all gets three bots; team formats are filled with bots by the game.
  const soloBots = () => playLocal({ mode: S.botFormat, minutes: S.minutes, level: S.level, slots: [{ src: 'any', role: S.role }, ...(S.botFormat === 'versus' ? roleIds.concat(roleIds).filter(r => r !== S.role).slice(0, 3).map(r => ({ src: 'bot', role: r })) : [])] });

  async function browse() {
    $('onlineNote').textContent = '';
    drawRooms();
    try { await netBrowse(); drawRooms(); }
    catch (e) { $('onlineNote').textContent = "Couldn't load online play. Check your connection and try again."; }
  }
  async function host(pub) {
    go('room');
    try { await netHost(pub, me(), S); drawRoom(); }
    catch (e) { toast("Couldn't open a room. Check your connection and try again."); backToMenu('online'); }
  }
  async function joinCode(code) {
    code = cleanCode(code);
    if (code.length !== 5) { $('onlineNote').textContent = 'Room codes are 5 letters or numbers.'; return; }
    go('room');
    try { await netJoin(code, me()); drawRoom(); }
    catch (e) { toast("Couldn't reach that room. Check your connection and try again."); backToMenu('online'); }
  }

  window.onMatchOver = g => {
    const r = g.result;
    $('endTitle').textContent = r.title;
    $('endSub').textContent = r.sub;
    const n = g.stars || 0;
    $('endStars').innerHTML = [0, 1, 2].map(i => `<i class="${i < n ? 'on' : ''}" style="--d:${i * 0.18}s">★</i>`).join('') + (g.newBest ? '<span>new best!</span>' : '');
    const rows = [...g.players].sort((a, b) => (g.mode.teams ? a.team - b.team : 0) || b.banked - a.banked);
    $('endRows').innerHTML = rows.map(p => `<tr style="--pc:${p.color}"><td><b>${p.name}</b> ${esc(p.nick && !p.bot ? p.nick : p.role.name)}${p.bot ? ' (bot)' : ''}${g.mode.teams && g.teamSize > 1 ? ` <small class="tm" style="--tc:${TEAM_COLORS[p.team]}">${TEAM_NAMES[p.team].replace('Team ', '')}</small>` : ''}</td><td>${p.banked}</td><td>${p.grabbed}</td><td>${p.rescues}</td></tr>`).join('');
    const online = !!g.net, isHost = g.net === 'host';
    $('againBtn').textContent = online ? 'Back to room' : 'Dive again';
    $('againBtn').classList.toggle('hide', online && !isHost);
    $('lobbyBtn').textContent = online ? 'Leave room' : 'Main menu';
    $('endNote').textContent = online && !isHost ? 'Waiting for the host to pick the next dive.' : '';
    setTimeout(() => { if (G === g) { show('end', true); $(online && !isHost ? 'lobbyBtn' : 'againBtn').focus(); } }, 900);
  };
  function setPause(on) {
    if (!G || G.demo || G.state === 'over') return;
    const online = !!G.net;
    paused = on && !online; // online matches never stop for one player
    show('pause', on);
    $('pauseTitle').textContent = online ? 'Menu' : 'Paused';
    show('pauseNote', online);
    $('quitBtn').textContent = online ? 'Leave room' : 'Quit to menu';
    if (on) $('resumeBtn').focus(); else if (document.activeElement) document.activeElement.blur();
  }

  /* ---------- wiring ---------- */
  $('nameIn').addEventListener('input', e => { S.name = e.target.value.slice(0, 14); save(); });
  $('soloBtn').onclick = solo;
  $('soloBotsBtn').onclick = soloBots;
  $('localBtn').onclick = () => go('local');
  // The Arena build replaces room codes and the public list with Arena's own rooms.
  $('onlineBtn').onclick = () => { if (globalThis.EOT_ONLINE) { go('room'); globalThis.EOT_ONLINE(); return; } go('online'); browse(); };
  $('startBtn').onclick = () => playLocal({ mode: S.mode, minutes: S.minutes, level: S.level, slots: S.slots.map(s => ({ ...s })) });
  $('hostPubBtn').onclick = () => host(true);
  $('hostPrivBtn').onclick = () => host(false);
  $('joinForm').addEventListener('submit', e => { e.preventDefault(); joinCode($('codeIn').value); });
  $('codeIn').addEventListener('input', e => { e.target.value = cleanCode(e.target.value); });
  for (const b of document.querySelectorAll('.back')) b.onclick = () => backToMenu('home');
  $('roomStart').onclick = hostStart;
  $('leaveBtn').onclick = () => backToMenu('online');
  $('copyBtn').onclick = async () => {
    try { await navigator.clipboard.writeText($('shareLink').value); $('copyBtn').textContent = 'Copied'; }
    catch (e) { $('shareLink').select(); $('copyBtn').textContent = 'Press Ctrl+C'; }
    setTimeout(() => { $('copyBtn').textContent = 'Copy invite link'; }, 2000);
  };
  $('againBtn').onclick = () => {
    if (G && G.net === 'host') { hostBackToRoom(); startDemo(); go('room'); }
    else if (lastLocal) playLocal(lastLocal);
  };
  $('lobbyBtn').onclick = () => backToMenu(G && G.net ? 'online' : 'home');
  $('resumeBtn').onclick = () => setPause(false);
  $('quitBtn').onclick = () => backToMenu(G && G.net ? 'online' : 'home');
  $('menuBtn').onclick = () => setPause(true);
  $('soundBtn').onclick = () => { audioInit(); AU.on = !AU.on; $('soundBtn').textContent = AU.on ? 'Sound on' : 'Sound off'; $('soundBtn').setAttribute('aria-pressed', AU.on); };
  $('fsBtn').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else (document.fullscreenEnabled && $('play').requestFullscreen ? $('play').requestFullscreen() : Promise.reject()).catch(() => toast('Full screen is not available in this browser.'));
  };
  document.addEventListener('fullscreenchange', () => { $('fsBtn').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });

  addEventListener('keydown', e => {
    KEYS[e.code] = true;
    const typing = /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
    const playing = G && !G.demo && G.state !== 'over' && $('pause').classList.contains('hide');
    if (playing && GAME_KEYS.has(e.code) && !typing) e.preventDefault();
    if (e.code === 'Escape' || (e.code === 'KeyP' && playing)) setPause($('pause').classList.contains('hide'));
    if (e.code === 'KeyM' && !typing) $('soundBtn').click();
  });

  /* Touch controls. Every finger is tracked on its own, so you can hold a direction
     and press Action together. The pad works like a thumbstick: slide your thumb
     around it, diagonals included. */
  {
    const touch = $('touch'), pad = touch.querySelector('.pad'), fingers = new Map();
    const read = (x, y) => {
      const r = pad.getBoundingClientRect(), m = 24;
      if (x > r.left - m && x < r.right + m && y > r.top - m && y < r.bottom + m) {
        const dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height * 0.62), dead = r.width * 0.12;
        return { x: Math.abs(dx) > dead ? sgn(dx) : 0, y: Math.abs(dy) > dead ? sgn(dy) : 0 };
      }
      const el = document.elementFromPoint(x, y);
      const b = el && el.closest && el.closest('#touch .btns [data-k]');
      return b ? { k: b.dataset.k } : null;
    };
    const sync = () => {
      for (const k of ['l', 'r', 'u', 'd', 'a']) TOUCH[k] = 0;
      for (const v of fingers.values()) {
        if (!v) continue;
        if (v.k) TOUCH[v.k] = 1;
        else { if (v.x < 0) TOUCH.l = 1; if (v.x > 0) TOUCH.r = 1; if (v.y < 0) TOUCH.u = 1; if (v.y > 0) TOUCH.d = 1; }
      }
      for (const b of touch.querySelectorAll('[data-k]')) b.classList.toggle('on', !!TOUCH[b.dataset.k]);
    };
    touch.addEventListener('pointerdown', e => {
      if (!e.target.closest('[data-k], .pad')) return;
      e.preventDefault(); try { touch.setPointerCapture(e.pointerId); } catch (_) {}
      fingers.set(e.pointerId, read(e.clientX, e.clientY)); sync();
    });
    touch.addEventListener('pointermove', e => { if (fingers.has(e.pointerId)) { fingers.set(e.pointerId, read(e.clientX, e.clientY)); sync(); } });
    const lift = e => { if (fingers.delete(e.pointerId)) sync(); };
    touch.addEventListener('pointerup', lift); touch.addEventListener('pointercancel', lift);
    touch.addEventListener('contextmenu', e => e.preventDefault());
  }

  /* Phone layout: a touch screen that is small in its shortest direction. */
  var phone = false; // var: used by startDemo at boot
  const checkPhone = () => {
    phone = coarse && (Math.min(window.screen.width, window.screen.height) < 820 || Math.min(innerWidth, innerHeight) < 600);
    document.body.classList.toggle('phone', phone);
  };
  checkPhone();
  addEventListener('resize', checkPhone);
  var uprightOk = false;
  function updateRotate() { show('rotate', !!phone && !uprightOk && !document.body.classList.contains('demo') && innerHeight > innerWidth); }
  $('rotateOk').onclick = () => { uprightOk = true; updateRotate(); };
  addEventListener('resize', updateRotate);

  { // Move the page's guide into the How to play screen, so it is reachable from the menu.
    const guide = document.querySelector('.guide');
    if (guide) { $('helpBody').append(...guide.querySelector('.wrap').children); guide.remove(); }
  }
  {
    const tip = document.createElement('div'); tip.id = 'tip'; tip.setAttribute('role', 'tooltip'); tip.className = 'hide';
    document.body.append(tip);
    let cur = null;
    const place = el => {
      cur = el; tip.textContent = el.dataset.tip; tip.classList.remove('hide');
      const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
      let y = r.bottom + 8; if (y + t.height > innerHeight - 6) y = Math.max(6, r.top - t.height - 8);
      tip.style.left = `${clamp(r.left + r.width / 2 - t.width / 2, 6, innerWidth - t.width - 6)}px`; tip.style.top = `${y}px`;
    };
    const hide = () => { cur = null; tip.classList.add('hide'); };
    document.addEventListener('pointerover', e => { const el = e.target.closest?.('[data-tip]'); if (el && e.pointerType !== 'touch') place(el); else if (!el && cur) hide(); });
    document.addEventListener('focusin', e => { const el = e.target.closest?.('[data-tip]'); if (el && el.matches(':focus-visible')) place(el); else hide(); });
    document.addEventListener('pointerdown', hide);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
    document.addEventListener('scroll', hide, true);
  }
  $('helpBtn').onclick = () => go('help');
  $('helpBack').onclick = () => go('home');
  $('roleCards').innerHTML = roleIds.map(r => `<article style="--rc:${ROLES[r].tint}"><h3>${esc(ROLES[r].name)}</h3><p>${esc(ROLES[r].blurb)}</p><small>Cooldown ${ROLES[r].cd} s</small></article>`).join('');

  /* Size the playfield to the largest 8:5 box that fits under the HUD. */
  function layout() {
    const play = $('play'), demo = document.body.classList.contains('demo');
    const availW = play.clientWidth - 24;
    let w;
    if (demo) w = Math.min(availW, 1240);
    else {
      const touchFloats = getComputedStyle($('touch')).position === 'fixed';
      const used = $('hud').offsetHeight + ($('touch').classList.contains('hide') || touchFloats ? 0 : $('touch').offsetHeight + 8) + (phone ? 12 : 28);
      const availH = (document.fullscreenElement ? window.innerHeight : document.documentElement.clientHeight) - used;
      w = Math.max(320, Math.min(availW, (availH - 16) * 1.6 + 16));
    }
    play.style.setProperty('--fw', `${Math.floor(w)}px`);
  }
  addEventListener('resize', layout);
  document.addEventListener('fullscreenchange', () => setTimeout(layout, 50));
  new ResizeObserver(layout).observe($('hud'));
  new ResizeObserver(fitCanvas).observe(cv);
  layout();
  fitCanvas();

  /* ---------- main loop: 60 Hz fixed-step simulation, HUD at 10 Hz ---------- */
  const STEP = 1 / 60;
  let last = performance.now(), acc = 0, hudT = 0;
  function advance(dt) {
    if (!G) return;
    if (!paused) {
      acc = Math.min(acc + dt, 0.25);
      while (acc >= STEP) {
        if (G.net === 'client') clientTick(G, STEP); else tick(STEP);
        acc -= STEP;
      }
    }
    if (G.net === 'host') hostSnapshot(G, dt);
    if ((hudT -= dt) <= 0) { hudT = 0.1; updHud(G); }
  }
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.1); last = now;
    advance(dt);
    render();
    requestAnimationFrame(frame);
  }
  // Background or throttled tabs get few animation frames. In online matches keep the
  // simulation (and the host's snapshots) on real time anyway, so nobody is held back.
  setInterval(() => {
    const now = performance.now();
    if (G && G.net && now - last > 100) { advance(Math.min((now - last) / 1000, 0.25)); last = now; }
  }, 50);

  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ settings: S }));
  const boot = d => {
    if (d && d.settings) S = { ...DEFAULTS, ...d.settings };
    startDemo();
    const code = cleanCode(new URLSearchParams(location.search).get('room'));
    if (code.length === 5) joinCode(code); else go('home');
    requestAnimationFrame(frame);
  };
  if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data || {});
  globalThis.EOT_UI = { screen: () => screen, redraw: () => draw(), toast, host, joinCode, backToMenu };
}

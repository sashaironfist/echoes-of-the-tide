/* Echoes of the Tide — lobby, HUD, overlays and the main loop. */
'use strict';
{
  const $ = id => document.getElementById(id);
  const STORE = 'echoes-of-the-tide-settings';
  const roleIds = Object.keys(ROLES);
  const coarse = matchMedia('(pointer: coarse)').matches;

  const DEFAULTS = {
    mode: 'coop', minutes: 4, level: LEVELS[0].id,
    slots: [
      { src: coarse ? 'touch' : 'kb1', role: 'pump' },
      { src: 'bot', role: 'anchor' },
      { src: 'bot', role: 'harpoon' },
      { src: 'off', role: 'pump' },
    ],
  };
  let S = load();
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE));
      if (s && s.slots && s.slots.length === 4) return { ...DEFAULTS, ...s };
    } catch (e) { /* storage unavailable */ }
    return structuredClone(DEFAULTS);
  }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* ignore */ } }

  let paused = false;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- lobby ---------- */
  function seg(el, opts, cur, on) {
    el.innerHTML = opts.map(o => `<button type="button" data-v="${o.v}" aria-pressed="${String(o.v) === String(cur)}">${esc(o.t)}</button>`).join('');
    el.onclick = e => { const b = e.target.closest('button'); if (b) { on(b.dataset.v); drawLobby(); } };
  }
  function drawLobby() {
    seg($('modeSeg'), Object.entries(MODES).map(([v, m]) => ({ v, t: m.name })), S.mode, v => { S.mode = v; save(); });
    seg($('lenSeg'), [3, 4, 5].map(v => ({ v, t: `${v} min` })), S.minutes, v => { S.minutes = +v; save(); });
    seg($('levelSeg'), LEVELS.map(l => ({ v: l.id, t: l.name })), S.level, v => { S.level = v; save(); });
    $('modeBlurb').textContent = MODES[S.mode].blurb;
    $('slots').innerHTML = S.slots.map((s, i) => `
      <div class="slot${s.src === 'off' ? ' off' : ''}" style="--pc:${COLORS[i]}">
        <b>P${i + 1}</b>
        <label><span class="sr">Player ${i + 1} controls</span>
          <select id="src${i}" data-i="${i}" data-k="src">${SOURCES.map(o => `<option value="${o.v}"${o.v === s.src ? ' selected' : ''}>${esc(o.t)}</option>`).join('')}</select></label>
        <label><span class="sr">Player ${i + 1} role</span>
          <select id="role${i}" data-i="${i}" data-k="role"${s.src === 'off' ? ' disabled' : ''}>${roleIds.map(r => `<option value="${r}"${r === s.role ? ' selected' : ''}>${esc(ROLES[r].name)}</option>`).join('')}</select></label>
      </div>`).join('');
    const n = S.slots.filter(s => s.src !== 'off').length;
    const keys = S.slots.filter(s => s.src !== 'off' && s.src !== 'bot').map(s => s.src);
    const dup = keys.find((k, i) => keys.indexOf(k) !== i);
    $('startBtn').disabled = n < 2;
    $('lobbyNote').textContent = n < 2 ? 'Fill at least two seats (bots count).'
      : dup ? 'Two players share one control scheme: they will move together.'
      : `${n} divers ready. Esc pauses, M mutes.`;
    $('touch').classList.toggle('hide', !S.slots.some(s => s.src === 'touch'));
  }
  $('slots').addEventListener('change', e => {
    const t = e.target; if (!t.dataset.k) return;
    S.slots[+t.dataset.i][t.dataset.k] = t.value; save(); drawLobby();
  });

  /* ---------- HUD ---------- */
  let cardEls = [];
  function buildHud(g) {
    $('cards').innerHTML = g.players.map(p => `
      <div class="card" style="--pc:${p.color}">
        <div class="ct"><b>${p.name}</b><span>${esc(p.role.name)}</span><em>${p.bot ? 'Bot' : esc((SOURCES.find(s => s.v === p.src) || {}).t || '')}</em></div>
        <div class="bar" title="Oxygen"><i></i></div>
        <div class="cs"><span class="carry"></span><span class="bank"></span><span class="gad"></span></div>
      </div>`).join('');
    cardEls = [...$('cards').children].map(el => ({ el, o2: el.querySelector('.bar i'), carry: el.querySelector('.carry'), bank: el.querySelector('.bank'), gad: el.querySelector('.gad'), last: {} }));
  }
  const setText = (el, cache, k, v) => { if (cache[k] !== v) { cache[k] = v; el.textContent = v; } };
  function updHud(g) {
    if (g.demo) return;
    setText($('clock'), updHud, 'c', fmtTime(g.timeLeft));
    const st = g.mode.status(g);
    setText($('goalLabel'), updHud, 'gl', st.label);
    setText($('goalVal'), updHud, 'gv', st.value);
    $('goalBar').style.width = `${clamp(st.pct, 0, 1) * 100}%`;
    setText($('tideVal'), updHud, 'tv', `Tier ${g.level} of ${g.lv.maxLevel}`);
    setText($('tideNext'), updHud, 'tn', `${g.tideDir > 0 ? 'Rises' : 'Falls'} in ${Math.ceil(g.tideT)} s`);
    $('tideNext').classList.toggle('warn', g.tideT < 3);
    g.players.forEach((p, i) => {
      const c = cardEls[i]; if (!c) return;
      c.o2.style.width = `${p.o2}%`;
      c.o2.style.background = p.o2 < 25 ? '#ff5d5d' : p.o2 < 50 ? '#ffd23f' : '#5fe0cf';
      c.el.classList.toggle('out', p.stranded);
      setText(c.carry, c.last, 'c', p.stranded ? 'Out of air' : `Carrying ${p.carry}`);
      setText(c.bank, c.last, 'b', `Banked ${p.banked}`);
      setText(c.gad, c.last, 'g', p.cd > 0 ? `${p.role.name} ${Math.ceil(p.cd)} s` : `${p.role.name} ready`);
    });
  }

  /* ---------- flow ---------- */
  function show(id, on) { $(id).classList.toggle('hide', !on); }
  function startDemo() {
    newMatch({ ...S, mode: 'coop', minutes: 5, slots: [0, 1, 2, 3].map(i => ({ src: 'bot', role: roleIds[i % roleIds.length] })) }, true);
    paused = false;
    document.body.classList.add('demo');
    show('lobby', true); show('end', false); show('pause', false);
    drawLobby();
  }
  function startMatch() {
    audioInit();
    if (document.activeElement) document.activeElement.blur();
    newMatch(S, false);
    buildHud(G);
    paused = false;
    document.body.classList.remove('demo');
    show('lobby', false); show('end', false); show('pause', false);
  }
  window.onMatchOver = g => {
    const r = g.result;
    $('endTitle').textContent = r.title;
    $('endSub').textContent = r.sub;
    const rows = [...g.players].sort((a, b) => b.banked - a.banked);
    $('endRows').innerHTML = rows.map(p => `<tr style="--pc:${p.color}"><td><b>${p.name}</b> ${esc(p.role.name)}${p.bot ? ' (bot)' : ''}</td><td>${p.banked}</td><td>${p.grabbed}</td><td>${p.rescues}</td></tr>`).join('');
    setTimeout(() => { show('end', true); $('againBtn').focus(); }, 900);
  };
  function setPause(on) {
    if (!G || G.demo || G.state === 'over') return;
    paused = on; show('pause', on);
    if (on) $('resumeBtn').focus(); else if (document.activeElement) document.activeElement.blur();
  }

  $('startBtn').onclick = startMatch;
  $('againBtn').onclick = startMatch;
  $('lobbyBtn').onclick = startDemo;
  $('resumeBtn').onclick = () => setPause(false);
  $('quitBtn').onclick = startDemo;
  $('soundBtn').onclick = () => { audioInit(); AU.on = !AU.on; $('soundBtn').textContent = AU.on ? 'Sound on' : 'Sound off'; $('soundBtn').setAttribute('aria-pressed', AU.on); };

  addEventListener('keydown', e => {
    KEYS[e.code] = true;
    const playing = G && !G.demo && G.state !== 'over' && !paused;
    if (playing && GAME_KEYS.has(e.code)) e.preventDefault();
    if (e.code === 'Escape' || (e.code === 'KeyP' && playing)) setPause(!paused);
    if (e.code === 'KeyM' && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) $('soundBtn').click();
  });

  // touch pad
  for (const b of document.querySelectorAll('#touch [data-k]')) {
    const k = b.dataset.k;
    const on = e => { e.preventDefault(); TOUCH[k] = 1; b.classList.add('on'); };
    const off = e => { e.preventDefault(); TOUCH[k] = 0; b.classList.remove('on'); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off);
    b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
  }

  // role cards in the guide below the game
  $('roleCards').innerHTML = roleIds.map(r => `<article style="--rc:${ROLES[r].tint}"><h3>${esc(ROLES[r].name)}</h3><p>${esc(ROLES[r].blurb)}</p><small>Cooldown ${ROLES[r].cd} s</small></article>`).join('');

  new ResizeObserver(fitCanvas).observe(cv);
  fitCanvas();

  /* ---------- main loop (fixed 120 Hz simulation) ---------- */
  const STEP = 1 / 120;
  let last = performance.now(), acc = 0;
  function frame(now) {
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.1) dt = 0.1;
    if (G && !paused) {
      acc += dt;
      while (acc >= STEP) { tick(STEP); acc -= STEP; }
      updHud(G);
    }
    render();
    requestAnimationFrame(frame);
  }

  // Keep lobby choices across live reloads of the page.
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ settings: S }));
  const boot = d => { if (d && d.settings) S = d.settings; startDemo(); requestAnimationFrame(frame); };
  if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data || {});
}

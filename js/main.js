/* =====================================================================
   main.js — boot, input, camera rig, game state machine, UI, multiplayer
   glue, loop.
   States: menu (incl. the multiplayer lobby) → intro → playing (⇄ paused, solo)
           playing → jumpscare → blackout → hospital (solo) | graveyard (MP) → lose
           playing → skinwalker → treeloss → lose
           playing → tvdefeat → lose      playing → winning → win
           school (Clone Wars: School Escape — js/school.js runs the round) → win | lose
   Console power: on | booting | off   (F toggles; SHARED in multiplayer)
   View: 'tv' (playing the game) | 'away' (looking at the console & door)
   Multiplayer is host-authoritative: the host runs the market director,
   the mouse and the Skinwalker rules, and streams ~15 Hz snapshots; each
   client simulates its own walking/aiming and sends its pose at ~20 Hz.
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, A = LA.Audio, Net = LA.Net, Look = LA.Look;
  const $ = (id) => document.getElementById(id);
  let renderer, canvas, room, market, hands, mouse, hospital, skin, grave, treeLoss, school;

  const V3 = () => new THREE.Vector3();
  const G = {
    state: 'loading', mode: 'escape', view: 'tv', power: 'on', bootT: -1,
    lookToggle: false, rightHeld: false, fireHeld: false, keys: new Set(), interactPressed: false, reloadPressed: false,
    dx: 0, dy: 0, look: { yaw: 0, pitch: 0 }, zoom: 46, smDx: 0,
    introT: 0, endT: 0, time: 0, playTime: 0, offT: 0, tickT: 1, btnPressT: 0,
    locked: false, lockFails: 0, lockUnavailable: false, awaitingLock: false,
    hints: {}, panelReturn: null, flash: 0, shake: 0,
    // multiplayer / new rules
    mpPaused: false, pressPending: null, falseAlarms: 0, offQuiet: 0, skinWarn: 0, outro: null, lastCause: '',
  };
  // multiplayer session (Net holds the connection; this is the game-side view)
  const MP = { inGame: false, snapT: 0, poseT: 0, mode: 'classic', killer: 'random' };
  const isMP = () => Net.on;
  const isHost = () => Net.role === 'host';
  const isClient = () => Net.role === 'client';
  const SCREEN_POS = new THREE.Vector3(0, 1.2, -1.75);
  const r2 = (v) => Math.round(v * 100) / 100;
  let cam; // {pos, yaw, pitch, fov}
  let POSE, seatX = 0;

  /* ======================= BOOT ======================= */
  LA.boot = async function (progress) {
    const tick = () => new Promise((r) => requestAnimationFrame(() => r()));
    canvas = $('game');
    const q = U.q();
    renderer = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dpr));
    renderer.setSize(innerWidth, innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.shadowMap.enabled = q.shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    progress(0.1, 'Building the Christmas market…'); await tick();
    market = new LA.Market(); market.build(renderer);
    progress(0.4, 'Furnishing His Lordship\'s chamber…'); await tick();
    room = new LA.Room(); room.build(market);
    hands = new LA.Hands(room.camera); hands.setVisible(false);
    mouse = new LA.MouseThreat(room); mouse.build();
    skin = new LA.Skinwalker(room); skin.build();
    hospital = new LA.Hospital(); hospital.build();
    grave = new LA.Cutscenes.Graveyard();
    treeLoss = new LA.Cutscenes.TreeLoss();
    school = new LA.School();             // Clone Wars: built lazily, the first time it's needed
    applyLook(Look.current, false);
    progress(0.7, 'Compiling shaders…'); await tick();

    cam = { pos: new THREE.Vector3(0, 1.2, -0.25), yaw: 0, pitch: -0.045, fov: 46 };
    buildPoses(0);

    // warm up every shader now, not mid-jumpscare
    try {
      renderer.setRenderTarget(market.target); renderer.compile(market.scene, market.camera);
      renderer.setRenderTarget(null);
      skin.group.visible = true;
      renderer.compile(room.scene, room.camera);
      skin.group.visible = false;
      renderer.compile(hospital.scene, hospital.camera);
      grave.build(); renderer.compile(grave.scene, grave.camera);
    } catch (e) { console.warn('precompile failed', e); skin.group.visible = false; }

    setupUI();
    setupInput();
    setupNet();
    window.addEventListener('resize', onResize); onResize();
    resetToMenu();
    // render a couple of frames before revealing
    for (let i = 0; i < 2; i++) { update(0.016); render(); await tick(); }
    progress(1, 'Ready.');
    $('loading').classList.remove('show');
    showScreen('menu');
    last = performance.now();
    requestAnimationFrame(loop);
    // a shared link like ?room=ABCD opens the lobby with the code filled in
    const qs = new URLSearchParams(location.search).get('room');
    if (qs) { $('joinCode').value = qs.toUpperCase().slice(0, 4); openLobby(); }
    // debug / testing hooks
    LA.debug = { G, MP, room, market, mouse, hands, hospital, skin, grave, treeLoss, Net, startGame, lose, winGame, togglePower, setQuality, renderer, school, startCloneSolo, mpStart,
      skipMouse: (s) => { mouse.timer = s; },
      give: (n) => { for (let i = 0; i < n; i++) { const g = market.ginger.find((x) => x.active); if (g) { g.x = market.player.x; g.z = market.player.z; market.update(0.016, Object.assign({}, ZERO, { interact: true }), true); } } },
      triggerSkin, setFalseAlarms: (n) => { G.falseAlarms = n; room.frostLevel = Math.min(1, n / 3); },
      graveyard: (players) => { resetWorld(); G.state = 'blackout'; G.endT = 0.85; G.forceGrave = players || [{ look: Look.current, local: true }]; },
    };
  };

  function buildPoses(x) {
    seatX = x;
    const tvPos = new THREE.Vector3(x, 1.2, -0.25);
    const CONSOLE_CAM = new THREE.Vector3(U.lerp(x, 0.95, 0.55), 1.04, -0.66);
    const ct = room.consoleLook.clone().sub(CONSOLE_CAM);
    POSE = {
      tv: { pos: tvPos, yaw: Math.atan2(-x, 1.53), pitch: -0.045, fov: 46 },
      away: { pos: new THREE.Vector3(x + 0.1, 1.17, -0.05), yaw: 0.98, pitch: -0.22, fov: 64 },
      // His Lordship leans toward the console so it's within arm's reach
      console: { pos: CONSOLE_CAM, yaw: Math.atan2(ct.x, -ct.z), pitch: Math.atan2(ct.y, Math.hypot(ct.x, ct.z)), fov: 60 },
    };
    room.setSeat(x);
  }

  /* ======================= UI ======================= */
  const SCREENS = ['menu', 'tutorial', 'settings', 'pause', 'lose', 'win', 'lobby', 'custom', 'cwsolo'];
  let curScreen = null;
  function showScreen(id) {
    curScreen = id;
    SCREENS.forEach((s) => $(s).classList.toggle('show', s === id));
    if (id === 'lobby') renderLobby();
    if (id === 'lobby' || id === 'cwsolo') { syncSkinChips(); prebuildSchool(); }
  }
  function hideScreens() { curScreen = null; SCREENS.forEach((s) => $(s).classList.remove('show')); }
  const homeScreen = () => (isMP() ? 'lobby' : 'menu');

  function setupUI() {
    document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      A.init();
      const act = b.dataset.act;
      if (b.disabled) return;
      if (act === 'escape' || act === 'endless') {
        if (isMP()) { if (isHost()) mpStart(act); }
        else { resetWorld(); startGame(act); }
      } else if (act === 'clone') {
        if (isMP()) { if (isHost()) mpStart('clone'); }
        else startCloneSolo();
      } else if (act === 'cwsolo') showScreen('cwsolo'); else if (act === 'tutorial') { G.panelReturn = curScreen === 'pause' ? 'pause' : curScreen || 'menu'; showScreen('tutorial'); }
      else if (act === 'settings') { G.panelReturn = curScreen === 'pause' ? 'pause' : curScreen || 'menu'; syncSettings(); showScreen('settings'); }
      else if (act === 'custom') { G.panelReturn = curScreen || 'menu'; showScreen('custom'); LA.Customizer.show(); }
      else if (act === 'back') showScreen(G.panelReturn || homeScreen());
      else if (act === 'resume') resume();
      else if (act === 'quit') { if (isMP()) leaveRoom(); else resetToMenu(); }
      else if (act === 'menu') {
        if (isMP()) { if (isHost()) { Net.broadcast({ t: 'lobby' }); } resetToMenu(); }
        else resetToMenu();
      } else if (act === 'retry') {
        if (isMP()) { if (isHost()) mpStart(G.mode); }
        else if (G.mode === 'clone') startCloneSolo();
        else { resetWorld(); startGame(G.mode); }
      } else if (act === 'multi') openLobby();
      else if (act === 'host') hostRoom();
      else if (act === 'join') joinRoom();
      else if (act === 'leave') { if (isMP()) leaveRoom(); else showScreen('menu'); }
      else if (act === 'copy') copyCode();
      b.blur();
    }));
    document.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      U.settings.qualityChosen = true; // the player's choice beats auto-tuning
      setQuality(b.dataset.q);
    }));
    // Clone Wars: lobby mode selector, killer pick, skins, school graphics
    document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); b.blur();
      if (!isHost()) return;
      MP.mode = b.dataset.mode === 'clone' ? 'clone' : 'classic';
      pushLobbyCfg(); renderLobby();
    }));
    $('killerPick').addEventListener('change', (e) => {
      if (!isHost()) return;
      const v = e.target.value; MP.killer = v === 'random' || v === 'ai' ? v : Number(v);
      pushLobbyCfg(); renderLobby();
    });
    $('killerPick').addEventListener('keydown', (e) => e.stopPropagation());
    document.querySelectorAll('[data-sg]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); b.blur();
      school.setGfx(b.dataset.sg); syncSettings();
    }));
    buildSkinChips();
    $('setVol').addEventListener('input', (e) => { U.settings.volume = e.target.value / 100; A.setVolume(U.settings.volume); U.saveSettings(); });
    $('setSens').addEventListener('input', (e) => { U.settings.sensitivity = e.target.value / 100; U.saveSettings(); });
    $('setSubs').addEventListener('change', (e) => { setSubtitles(e.target.checked, false); });
    $('setTTS').addEventListener('change', (e) => { U.settings.treeTTS = e.target.checked; U.saveSettings(); });
    $('setFps').addEventListener('change', (e) => { U.settings.showFps = e.target.checked; $('fps').style.display = e.target.checked ? 'block' : 'none'; U.saveSettings(); });
    $('clickToPlay').addEventListener('click', (e) => { e.stopPropagation(); A.init(); lockPointer(); if (G.lockUnavailable) { G.awaitingLock = false; $('clickToPlay').classList.remove('show'); } });
    $('joinCode').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') joinRoom(); });
    $('joinCode').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); });
    $('fps').style.display = U.settings.showFps ? 'block' : 'none';
    $('grain').style.backgroundImage = `url(${LA.Tex.grainDataURL()})`;
    syncSettings();
    updateBest();
    setupTouch();
    // game events
    LA.on('market:shoot', () => { room.flash = 1; hands.fire(); });
    LA.on('market:hit', () => { room.flash = Math.max(room.flash, 0.5); });
    LA.on('market:kill', () => { room.flash = 1.3; });
    LA.on('market:pickup', () => { hands.press('A'); room.flash = 1; });
    LA.on('market:reload', () => hands.press('X'));
    LA.on('market:defeat', () => { if (isHost()) Net.broadcast({ t: 'ev', k: 'defeat' }); tvDefeat(); });
    LA.on('market:win', (e) => {
      const who = e && e.who && e.who.name ? e.who.name : '';
      if (isHost()) Net.broadcast({ t: 'ev', k: 'win', who });
      winGame(who);
    });
    LA.on('mouse:cue', (e) => subtitle(e.text, e.kind === 'handle' ? 2.4 : 4));
    LA.on('sub', (e) => subtitle(e.text, e.dur || 3));
    LA.on('hint', () => {
      if (G.hints.first) return; G.hints.first = true;
      hint('<i>“That laugh… THE MOUSE!”</i> — <b>Q</b> / <b>Right-click</b> to watch the door · <b>F</b> to switch the console OFF', 7);
    });
    LA.on('mouse:retreat', () => {
      if (!G.hints.safe) { G.hints.safe = true; hint('<i>“…It\'s gone. Phew.”</i> — <b>now</b> press <b>F</b> to switch the console back on (don\'t wait too long…)', 5.5); }
    });
    LA.on('mouse:cue', (e) => {
      if (e.kind === 'turn') hint('<b>IT HEARD THE TELLY!</b>', 2);
      if (e.kind === 'handle' && !G.hints.handle) { G.hints.handle = true; hint('<b>THE HANDLE! — F, NOW!</b>', 1.8); }
    });
    LA.on('mouse:burst', startJumpscare);
    LA.on('mouse:squeal', () => { G.flash = 0.75; G.shake = 1; });
    LA.on('mouse:spit', () => Spit.start());
    LA.on('mouse:caught', toBlackout);
    LA.on('hospital:caption', (c) => caption(c.text, c.kind));
    LA.on('hospital:done', () => { fade(1, 1.2); G.outro = { t: 1.3, cause: 'plague' }; });
    // Skinwalker
    LA.on('skin:screech', () => { G.flash = 0.35; subtitle('[A bark-cracking SCREECH fills the room]', 2.6); });
    LA.on('skin:grab', (e) => { const m = room.mates.get(e.slot); if (m) m.grabbed = true; G.flash = 0.4; subtitle('[' + Net.nameOf(e.slot) + ' is dragged into the telly!]', 2.4); });
    LA.on('skin:grabLocal', () => { G.flash = 0.9; hands.setVisible(false); subtitle('[Twisted branches seize you]', 2.4); });
    LA.on('skin:done', startTreeLoss);
    // customizer
    LA.on('look:changed', (look) => applyLook(look, true));
    LA.on('custom:close', () => showScreen(G.panelReturn && G.panelReturn !== 'custom' ? G.panelReturn : homeScreen()));
  }

  function applyLook(look, announce) {
    room.setLocalLook(look);
    hands.applyLook(look);
    market.applyLook(look);
    if (announce && isMP()) Net.setLook(look);
    $('menuName').textContent = look.name;
  }

  function syncSettings() {
    const s = U.settings;
    $('setVol').value = Math.round(s.volume * 100);
    $('setSens').value = Math.round(s.sensitivity * 100);
    $('setSubs').checked = s.subtitles; $('setTTS').checked = s.treeTTS; $('setFps').checked = s.showFps;
    document.querySelectorAll('[data-q]').forEach((b) => b.classList.toggle('on', b.dataset.q === s.quality));
    document.querySelectorAll('[data-sg]').forEach((b) => b.classList.toggle('on', b.dataset.sg === (s.schoolGfx === 'balanced' ? 'balanced' : 'high')));
  }

  /* ---------- Clone Wars skins (stored on the look, so they sync through the roster) ---------- */
  function buildSkinChips() {
    document.querySelectorAll('[data-skin]').forEach((box) => {
      const key = box.dataset.skin, list = key === 'surv' ? Look.SURVS : Look.KILLS;
      box.innerHTML = '';
      for (const o of list) {
        const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.dataset.id = o.id; b.textContent = o.name;
        b.addEventListener('click', (e) => {
          e.stopPropagation(); b.blur();
          const look = Object.assign({}, Look.current, { [key]: o.id });
          Look.current = Look.sanitize(look); Look.save(Look.current);
          applyLook(Look.current, true); syncSkinChips();
        });
        box.appendChild(b);
      }
    });
    syncSkinChips();
  }
  function syncSkinChips() {
    document.querySelectorAll('[data-skin]').forEach((box) => {
      const cur = Look.current[box.dataset.skin];
      for (const b of box.children) b.classList.toggle('on', b.dataset.id === cur);
    });
  }
  /** Build the school in an idle moment once someone shows interest, so Start is instant. */
  function prebuildSchool() {
    if (school.built || G.prebuildQueued) return;
    G.prebuildQueued = true;
    setTimeout(() => { try { if (!school.built) school.build(renderer); } catch (e) { console.error(e); } }, 400);
  }

  function setQuality(qn) {
    if (!U.QUALITY[qn]) return;
    U.settings.quality = qn; U.saveSettings();
    const q = U.q();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dpr));
    renderer.shadowMap.enabled = q.shadows;
    renderer.setSize(innerWidth, innerHeight, false);
    market.setQuality(q);
    room.setQuality(q);
    syncSettings();
  }

  function updateBest() {
    const s = U.settings, parts = [];
    if (s.bestEscape) parts.push('Best escape: ' + U.fmtTime(s.bestEscape));
    if (s.bestWave) parts.push('Best endless: wave ' + s.bestWave + ' (' + s.bestFelled + ' trees felled)');
    $('best').textContent = parts.join(' · ');
  }

  /* ---------- subtitles: a bracketed strip at the bottom, up to 3 lines ---------- */
  let hintTimer = 0, capTimer = 0, alertTimer = 0;
  const subLines = [];
  function subtitle(text, dur = 3.6) {
    if (!U.settings.subtitles || !text) return;
    const box = $('subs');
    // the same line twice in a row just refreshes its timer
    const dup = subLines.find((l) => l.text === text);
    if (dup) { clearTimeout(dup.timer); dup.timer = setTimeout(() => dropSub(dup), dur * 1000); return; }
    const el = document.createElement('div'); el.className = 'line'; el.textContent = text;
    box.appendChild(el);
    const line = { text, el, timer: 0 };
    line.timer = setTimeout(() => dropSub(line), dur * 1000);
    subLines.push(line);
    while (subLines.length > 3) dropSub(subLines[0], true);
    requestAnimationFrame(() => el.classList.add('show'));
  }
  function dropSub(line, now) {
    const i = subLines.indexOf(line); if (i < 0) return;
    subLines.splice(i, 1); clearTimeout(line.timer);
    line.el.classList.remove('show');
    if (now) line.el.remove(); else setTimeout(() => line.el.remove(), 400);
  }
  function clearSubs() { while (subLines.length) dropSub(subLines[0], true); }
  function setSubtitles(on, announce) {
    U.settings.subtitles = on; U.saveSettings(); syncSettings();
    if (!on) clearSubs();
    if (announce) hint('Subtitles <b>' + (on ? 'ON' : 'OFF') + '</b> — press <b>C</b> to toggle', 2);
  }
  function hint(html, dur = 5) {
    const el = $('hint'); el.innerHTML = html; el.classList.add('show');
    clearTimeout(hintTimer); hintTimer = setTimeout(() => el.classList.remove('show'), dur * 1000);
  }
  /** Big room-wide alert (plain text only: it carries player names). */
  function alertMsg(text, dur = 2.6) {
    const el = $('alert'); el.textContent = text; el.classList.add('show');
    clearTimeout(alertTimer); alertTimer = setTimeout(() => el.classList.remove('show'), dur * 1000);
    A.alert();
  }
  function caption(text, kind) {
    const el = $('caption'); el.textContent = text; el.className = 'show ' + (kind || '');
    clearTimeout(capTimer); capTimer = setTimeout(() => el.classList.remove('show'), kind === 'title' ? 2400 : 3000);
  }
  function fade(to, secs) {
    const el = $('fade'); void el.offsetWidth; // flush a previous instant change so this one animates
    el.style.transition = secs > 0 ? `opacity ${secs}s ease` : 'none'; el.style.opacity = to;
  }
  /** Screen flash (Clone Wars): hold = stays at that level until changed. */
  function setFlash(v, color, hold) {
    $('flash').style.background = color || '';
    $('flash').style.mixBlendMode = color === '#fff' ? 'normal' : '';
    if (hold) G.flashHold = v; else G.flash = Math.max(G.flash, v);
  }
  function clearText() {
    ['hint', 'caption', 'strip', 'alert'].forEach((id) => $(id).classList.remove('show'));
    clearSubs();
  }

  /* ======================= MULTIPLAYER: LOBBY ======================= */
  function openLobby() { showScreen('lobby'); }
  function lobbyStatus(text, bad) { const el = $('lobbyStatus'); el.textContent = text || ''; el.classList.toggle('bad', !!bad); }
  function setLobbyBusy(b) { $('lobby').classList.toggle('busy', b); document.querySelectorAll('#lobbyPick button').forEach((x) => { x.disabled = b; }); }

  async function hostRoom() {
    setLobbyBusy(true); lobbyStatus('Opening a room…');
    try {
      const code = await Net.host(Look.current);
      lobbyStatus('Room open! Share the code with up to 3 friends.');
      onSessionStart();
      void code;
    } catch (e) { lobbyStatus(e.message, true); }
    setLobbyBusy(false); renderLobby();
  }
  async function joinRoom() {
    const code = $('joinCode').value.trim().toUpperCase();
    if (code.length !== 4) { lobbyStatus('Enter the 4-character room code.', true); return; }
    setLobbyBusy(true); lobbyStatus('Knocking on room ' + code + '…');
    try {
      await Net.join(code, Look.current);
      lobbyStatus('Joined room ' + code + '!');
      onSessionStart();
    } catch (e) { lobbyStatus(e.message, true); }
    setLobbyBusy(false); renderLobby();
  }
  function leaveRoom() {
    Net.leave(true);
    endSession();
    resetToMenu();
    lobbyStatus('');
  }
  function onSessionStart() {
    MP.inGame = false;
    buildPoses(LA.Room.seatOf(Net.slot));
    syncRoster(Net.players);
  }
  function endSession() {
    MP.inGame = false;
    room.clearMates(); market.clearOthers();
    buildPoses(0);
    renderLobby();
  }
  function syncRoster(list) {
    const others = list.filter((p) => p.slot !== Net.slot);
    room.syncMates(others);
    market.setOthers(others);
    renderLobby();
  }
  function renderLobby() {
    const on = isMP();
    $('lobbyPick').style.display = on ? 'none' : '';
    $('lobbyRoom').style.display = on ? '' : 'none';
    $('lobbyLeave').textContent = on ? 'Leave Room' : 'Back';
    if (!on) return;
    $('roomCode').textContent = Net.code;
    const ul = $('roster'); ul.innerHTML = '';
    for (let s = 0; s < 4; s++) {
      const p = Net.players.find((q) => q.slot === s);
      const li = document.createElement('li');
      if (p) {
        const sw = document.createElement('i'); sw.style.background = Look.robeHex(p.look); li.appendChild(sw);
        const nm = document.createElement('span'); nm.textContent = p.look.name; li.appendChild(nm);
        const tag = document.createElement('small');
        tag.textContent = [s === 0 ? 'Host' : '', s === Net.slot ? 'You' : ''].filter(Boolean).join(' · ');
        li.appendChild(tag);
      } else { li.className = 'empty'; li.textContent = 'Empty seat on the sofa'; }
      ul.appendChild(li);
    }
    $('playerCount').textContent = Net.players.length + ' / 4';
    $('hostCtl').style.display = isHost() ? '' : 'none';
    $('waitHost').style.display = isClient() ? '' : 'none';
    // mode selector (host picks; clients see the choice)
    const clone = MP.mode === 'clone';
    document.querySelectorAll('[data-mode]').forEach((b) => { b.classList.toggle('on', b.dataset.mode === MP.mode); b.disabled = !isHost(); });
    $('cwLobby').style.display = clone ? '' : 'none';
    $('classicStart').style.display = clone ? 'none' : '';
    $('cloneStart').style.display = clone ? '' : 'none';
    $('lobby').classList.toggle('clone', clone);
    const sel = $('killerPick'); sel.disabled = !isHost();
    const opts = [['random', 'Random player'], ...Net.players.map((p) => [String(p.slot), p.look.name]), ['ai', 'AI Bot (everyone survives together)']];
    const want = String(MP.killer);
    if (sel.options.length !== opts.length || [...sel.options].some((o, i) => o.value !== opts[i][0] || o.textContent !== opts[i][1])) {
      sel.innerHTML = '';
      for (const [v, t] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); }
    }
    sel.value = opts.some((o) => o[0] === want) ? want : 'random';
    $('waitHost').textContent = clone ? 'Waiting for the host to start Clone Wars…' : 'Waiting for the host to start the game…';
  }
  /** Host → clients: which mode / killer is selected in the lobby. */
  function pushLobbyCfg() { if (isHost()) Net.broadcast({ t: 'cfg', mode: MP.mode, kp: MP.killer }); }
  function copyCode() {
    const code = Net.code; if (!code) return;
    const done = () => { $('copyBtn').textContent = 'Copied!'; setTimeout(() => { $('copyBtn').textContent = 'Copy'; }, 1500); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, fallback);
      else fallback();
    } catch (e) { fallback(); }
    function fallback() {
      const r = document.createRange(); r.selectNodeContents($('roomCode'));
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
      try { document.execCommand('copy'); done(); } catch (e) { lobbyStatus('Select the code and copy it manually.'); }
    }
  }

  /* ======================= MULTIPLAYER: NETWORK ======================= */
  function setupNet() {
    LA.on('net:roster', (list) => { if (isMP()) { syncRoster(list); pushLobbyCfg(); } });
    LA.on('net:left', (e) => {
      if (!isMP()) return;
      alertMsg(e.name + ' left the room');
      if (school.active) school.playerLeft(e.slot);
      if (isHost() && school.active) Net.broadcast({ t: 'cw', k: 'left', s: e.slot });
    });
    LA.on('net:closed', (e) => {
      const wasPlaying = G.state !== 'menu';
      endSession();
      if (wasPlaying || curScreen !== 'lobby') resetToMenu();
      showScreen('lobby');
      lobbyStatus(e.reason || 'Disconnected.', true);
      alertMsg(e.reason || 'Disconnected.', 3.5);
    });
    LA.on('net:msg', ({ slot, msg }) => (isHost() ? hostMsg(slot, msg) : clientMsg(msg)));
  }

  /** Host: kick off a round for everyone. */
  function mpStart(mode) {
    if (!isHost()) return;
    if (mode === 'clone') {
      if (!school.built) school.build(renderer);
      const cfg = LA.School.makeConfig(school.map, Net.players, MP.killer, Look.current.kill);
      Net.locked = true;
      Net.broadcast({ t: 'start', mode: 'clone', cfg });
      if (LA.Customizer.open) LA.Customizer.close();
      startSchool(cfg, true);
      return;
    }
    Net.locked = true;
    Net.broadcast({ t: 'start', mode });
    beginMpRound(mode, true);
  }
  function beginMpRound(mode, gesture) {
    if (LA.Customizer.open) LA.Customizer.close();
    resetWorld();
    startGame(mode, gesture);
  }

  /** Point the market & mouse at the network (or back to solo). */
  function configureSession() {
    if (isMP()) {
      MP.inGame = true;
      market.role = Net.role; market.localSlot = Net.slot;
      market.netOut = isHost() ? (ev) => Net.broadcast(Object.assign({ t: 'ev' }, ev)) : null;
      market.netSend = isClient() ? (m) => Net.send(m) : null;
      mouse.puppet = isClient();
      mouse.netOut = isHost() ? (ev) => Net.broadcast(Object.assign({ t: 'ev' }, ev)) : null;
      buildPoses(LA.Room.seatOf(Net.slot));
      syncRoster(Net.players);
    } else {
      MP.inGame = false;
      market.role = null; market.localSlot = null; market.netOut = null; market.netSend = null;
      mouse.puppet = false; mouse.netOut = null;
      market.clearOthers(); room.clearMates();
      buildPoses(0);
    }
  }

  const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);

  /** Host ← client. Everything is validated: it came over the wire. */
  function hostMsg(slot, m) {
    const playing = G.state === 'playing';
    switch (m.t) {
      case 'p': {
        market.setOtherPose(slot, U.clamp(num(m.x), -90, 90), U.clamp(num(m.z), -90, 90), num(m.yaw), U.clamp(num(m.pitch), -1.5, 1.5));
        const mate = room.mates.get(slot);
        if (mate) { mate.view = m.v ? 'away' : 'tv'; mate.yaw = U.clamp(num(m.ly), -2, 2); mate.pitch = U.clamp(num(m.lp), -1, 1); }
        break;
      }
      case 'hit': {
        if (!playing || G.power !== 'on') break;
        const t = market.trees[m.i | 0];
        if (t && t.alive && Array.isArray(m.d)) market.damageTree(t, new THREE.Vector3(num(m.d[0]), 0, num(m.d[1])).normalize());
        break;
      }
      case 'pick': {
        if (!playing || G.power !== 'on') break;
        const g = market.ginger[m.i | 0], o = market.others.get(slot);
        if (g && o && g.active && Math.hypot(g.x - o.x, g.z - o.z) < 3.2) market.collectGinger(g, o);
        break;
      }
      case 'shot':
        if (Array.isArray(m.a) && Array.isArray(m.b) && G.power === 'on') {
          const a = m.a.slice(0, 3).map((v) => num(v)), b = m.b.slice(0, 3).map((v) => num(v));
          market.tracer(a[0], a[1], a[2], b[0], b[1], b[2]);
          Net.broadcast({ t: 'ev', k: 'shot', s: slot, a, b }, slot);
        }
        break;
      case 'power': hostTogglePower(slot); break;
      case 'cw': if (G.state === 'school' || G.state === 'paused') school.hostReq(slot, m); break;
    }
  }

  /** Client ← host. */
  function clientMsg(m) {
    switch (m.t) {
      case 'start':
        if (m.mode === 'escape' || m.mode === 'endless') beginMpRound(m.mode, false);
        else if (m.mode === 'clone') { const cfg = LA.School.sanitize(m.cfg); if (cfg) { if (LA.Customizer.open) LA.Customizer.close(); startSchool(cfg, false); } }
        break;
      case 'cfg': MP.mode = m.mode === 'clone' ? 'clone' : 'classic'; MP.killer = m.kp === 'ai' || typeof m.kp === 'number' ? m.kp : 'random'; renderLobby(); break;
      case 'cw':
        if (m.k === 'left') { if (school.active) school.playerLeft(m.s | 0); break; }
        if (school.active) school.clientMsg(m);
        break;
      case 'lobby': if (G.state !== 'menu' || curScreen !== 'lobby') { resetToMenu(); } break;
      case 's': applySnapshot(m); break;
      case 'ev': clientEvent(m); break;
    }
  }

  function clientEvent(ev) {
    switch (ev.k) {
      case 'say': case 'kill': case 'hit': case 'msg': case 'gate': case 'gong': case 'pick':
        if (G.state !== 'menu') market.netEvent(ev);
        break;
      case 'shot': if (ev.s !== Net.slot && G.power !== 'off') market.netEvent(ev); break;
      case 'sfx': if (G.state === 'playing' || G.state === 'intro') mouse.netSfx(ev.n, ev.a); break;
      case 'cue': {
        const text = LA.MouseThreat.cueText(ev.kind);
        if (!text || (G.state !== 'playing' && G.state !== 'intro')) break;
        LA.emit('mouse:cue', { kind: ev.kind, text });
        if (ev.kind === 'laugh') LA.emit('hint', 'first');
        if (ev.kind === 'retreat') { mouse.hidden++; LA.emit('mouse:retreat', {}); }
        break;
      }
      case 'burst': if (G.state === 'playing' || G.state === 'intro') mouse.startBurst(); break;
      case 'power': setPower(ev.s === 0, ev.by | 0); break;
      case 'frost': falseAlarmFx(ev.n | 0); break;
      case 'swarn': skinWarning(ev.n | 0); break;
      case 'skin': if (G.state === 'playing' || G.state === 'intro') startSkinwalker(); break;
      case 'defeat': tvDefeat(); break;
      case 'win': winGame(typeof ev.who === 'string' ? Look.cleanName(ev.who) : ''); break;
    }
  }

  /** Host → clients ~15 Hz: world + everyone's state. */
  function sendSnapshot() {
    const s = market.netSnapshot();
    s.t = 's';
    const p = market.player;
    s.p = [[Net.slot, r2(p.x), r2(p.z), r2(p.yaw), r2(p.pitch), Math.round(p.patience), p.trapped ? 1 : 0, p.drainT > 0 ? 1 : 0, G.view === 'away' ? 1 : 0, r2(cam.yaw - POSE.tv.yaw), r2(cam.pitch)]];
    for (const o of market.others.values()) {
      const mate = room.mates.get(o.slot) || {};
      s.p.push([o.slot, r2(o.x), r2(o.z), r2(o.yaw), r2(o.pitch), Math.round(o.patience), o.trapped ? 1 : 0, o.drainT > 0 ? 1 : 0, mate.view === 'away' ? 1 : 0, r2(mate.yaw || 0), r2(mate.pitch || 0)]);
    }
    s.pw = G.power === 'off' ? 0 : 1;
    s.m = mouse.netState();
    s.fr = r2(room.frostLevel);
    Net.broadcast(s);
  }

  function applySnapshot(s) {
    if (G.state === 'menu' || !MP.inGame) return;
    if (G.state === 'playing' || G.state === 'intro' || G.state === 'tvdefeat' || G.state === 'winning') market.applyNet(s);
    if (Array.isArray(s.p)) {
      for (const e of s.p) {
        if (!Array.isArray(e)) continue;
        const slot = e[0] | 0;
        if (slot === Net.slot) {
          const p = market.player;
          const was = p.trapped;
          p.patience = U.clamp(num(e[5], 100), 0, 100); p.trapped = !!e[6];
          if (e[7]) p.drainT = Math.max(p.drainT, 0.3);
          if (was !== p.trapped || e[7]) market.hudDirty = true;
          continue;
        }
        market.setOtherPose(slot, num(e[1]), num(e[2]), num(e[3]), num(e[4]));
        const o = market.others.get(slot);
        if (o) { o.patience = num(e[5], 100); o.trapped = !!e[6]; o.drainT = e[7] ? 0.3 : 0; }
        const mate = room.mates.get(slot);
        if (mate) { mate.view = e[8] ? 'away' : 'tv'; mate.yaw = U.clamp(num(e[9]), -2, 2); mate.pitch = U.clamp(num(e[10]), -1, 1); }
      }
    }
    if (G.state === 'playing') mouse.applyNet(s.m);
    room.frostLevel = U.clamp(num(s.fr), 0, 1);
    // power is event-driven; this just heals a missed transition
    if (G.state === 'playing' && !hands.busy) {
      if (s.pw === 0 && G.power !== 'off') setPower(true, -1, true);
      else if (s.pw === 1 && G.power === 'off') setPower(false, -1, true);
    }
  }

  /** Client → host ~20 Hz: my market pose + where I'm looking on the sofa. */
  function sendPose() {
    const p = market.player;
    Net.send({ t: 'p', x: r2(p.x), z: r2(p.z), yaw: r2(p.yaw), pitch: r2(p.pitch), v: G.view === 'away' ? 1 : 0, ly: r2(cam.yaw - POSE.tv.yaw), lp: r2(cam.pitch) });
  }

  /* ======================= INPUT ======================= */
  function setupInput() {
    const block = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyF', 'KeyQ']);
    window.addEventListener('keydown', (e) => {
      A.init();
      if (G.state === 'menu' || G.state === 'lose' || G.state === 'win') { if (A.ready && G.state === 'menu') A.setTvPower(true); return; }
      if (block.has(e.code) && (G.state === 'playing' || G.state === 'intro' || G.state === 'school')) e.preventDefault();
      if (e.repeat) { G.keys.add(e.code); return; }
      G.keys.add(e.code);
      if (e.code === 'KeyC' && G.state !== 'paused') { setSubtitles(!U.settings.subtitles, true); return; }
      if (G.state === 'school' && !G.mpPaused) {
        if (e.code === 'KeyP' || (e.code === 'Escape' && !G.locked)) pause();
        else school.keyDown(e.code);
        return;
      }
      if (G.state !== 'playing' || G.mpPaused) { if (e.code === 'Escape' && (G.state === 'paused' || G.mpPaused) && !G.locked) resume(); return; }
      switch (e.code) {
        case 'KeyE': case 'Space': G.interactPressed = true; if (G.view === 'tv' && G.power === 'on') hands.press('A'); break;
        case 'KeyR': G.reloadPressed = true; break;
        case 'KeyQ': case 'Tab': G.lookToggle = !G.lookToggle; break;
        case 'KeyF': togglePower(); break;
        case 'KeyP': pause(); break;
        case 'Escape': if (!G.locked) pause(); break;
      }
    });
    window.addEventListener('keyup', (e) => G.keys.delete(e.code));
    const live = () => G.state === 'playing' || G.state === 'school';
    window.addEventListener('blur', () => { G.keys.clear(); G.fireHeld = false; G.rightHeld = false; if (live()) pause(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && live()) pause(); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('contextmenu', (e) => { if (live()) e.preventDefault(); });
    canvas.addEventListener('mousedown', (e) => {
      A.init();
      if (G.state === 'menu') { if (A.ready) A.setTvPower(true); return; }
      if (G.state === 'school') {
        if (G.mpPaused) return;
        if (!G.locked && !G.lockUnavailable) { lockPointer(); return; }
        school.mouseDown(e.button);
        return;
      }
      if (G.state !== 'playing' || G.mpPaused) return;
      if (!G.locked && !G.lockUnavailable) lockPointer();
      if (e.button === 0) G.fireHeld = true;
      if (e.button === 2) G.rightHeld = true;
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) G.fireHeld = false; if (e.button === 2) G.rightHeld = false; });
    window.addEventListener('mousemove', (e) => {
      if (!live() || G.mpPaused) return;
      if (!G.locked && !G.lockUnavailable) return;
      const mx = e.movementX || 0, my = e.movementY || 0;
      // Chrome sometimes reports one huge bogus delta right after pointer lock engages
      // (or when the cursor warps): drop those spikes instead of whipping the view around
      if (performance.now() - (G.lockedAt || 0) < 120 || Math.abs(mx) > 300 || Math.abs(my) > 300) return;
      G.dx += mx; G.dy += my;
    });
    window.addEventListener('wheel', (e) => { if (G.state === 'playing' && !G.mpPaused) G.zoom = U.clamp(G.zoom + Math.sign(e.deltaY) * 2.5, 34, 56); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      G.locked = document.pointerLockElement === canvas;
      if (G.locked) { G.lockedAt = performance.now(); G.lockFails = 0; G.awaitingLock = false; $('clickToPlay').classList.remove('show'); }
      else if (live() && !touchPlay()) pause();
    });
    document.addEventListener('pointerlockerror', onLockFail);
  }

  /* ---------- touch controls (phones / tablets) — Clone Wars only ---------- */
  const touchPlay = () => !!(LA.Touch && LA.Touch.on) && G.mode === 'clone';
  function setupTouch() {
    const T = LA.Touch; if (!T) return;
    T.init({
      act(k) {
        if (G.state !== 'school' || G.mpPaused) return;
        A.init();
        if (k === 'pause') pause();
        else if (k === 'use') school.keyDown('KeyE');
        else if (k === 'flash') school.keyDown('KeyF');
        else if (k === 'abil') school.keyDown('KeyQ');
        else if (k === 'grab') school.mouseDown(0);
        else if (k === 'skip') school.keyDown('Space');
        else if (k === 'prev') school.specStep(-1);
        else if (k === 'next') school.specStep(1);
      },
      changed(on) {
        // switched mid-round: drop / ask for pointer lock to match
        if (G.state !== 'school') return;
        if (on) { G.awaitingLock = false; $('clickToPlay').classList.remove('show'); if (document.pointerLockElement) document.exitPointerLock(); }
        else if (!G.locked && !G.lockUnavailable && !G.mpPaused) { G.awaitingLock = true; $('clickToPlay').classList.add('show'); }
      },
    });
    // phones: go full screen (and landscape where the browser allows) on the first tap of a round
    document.addEventListener('touchend', () => {
      if (G.fsTried || G.state !== 'school' || !touchPlay()) return;
      G.fsTried = true;
      const de = document.documentElement;
      try {
        const p = de.requestFullscreen ? de.requestFullscreen({ navigationUI: 'hide' }) : null;
        const lock = () => { try { const o = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); if (o && o.catch) o.catch(() => {}); } catch (e) { /* ignore */ } };
        if (p && p.then) p.then(lock, () => {}); else lock();
      } catch (e) { /* not supported (iPhone Safari) — fine */ }
    }, { passive: true });
  }

  function lockPointer() {
    if (G.lockUnavailable || G.locked || touchPlay()) return;
    try {
      const p = canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(onLockFail);
    } catch (e) { onLockFail(); }
  }
  function onLockFail() {
    G.lockFails++;
    if (G.lockFails >= 3) {
      // pointer lock refused by this browser/frame: fall back to plain mouse movement
      G.lockUnavailable = true; G.awaitingLock = false; $('clickToPlay').classList.remove('show');
    } else if (G.state === 'playing' || G.state === 'school') { G.awaitingLock = true; $('clickToPlay').classList.add('show'); }
  }
  function releasePointer() {
    if (document.pointerLockElement) document.exitPointerLock();
    G.awaitingLock = false; $('clickToPlay').classList.remove('show');
  }

  /* ======================= STATE CHANGES ======================= */
  function resetWorld() {
    fade(0, 0);
    if (G.sceneMode === 'school') {
      school.stop();
      G.sceneMode = 'room';
      document.body.classList.remove('school');
      const q = U.q();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dpr)); renderer.setSize(innerWidth, innerHeight, false);
    }
    G.flashHold = 0; $('flash').style.background = ''; $('flash').style.mixBlendMode = '';
    Spit.clear(); clearText();
    A.stopHospital(); A.setCorridorBuzz(false);
    mouse.reset(999);
    skin.reset();
    for (const m of room.mates.values()) { m.grabbed = false; m.fear = 0; }
    room.skin = 0; room.frostLevel = 0;
    room.door.angle = 0; room.doorBurst = 0; room.corridor = 0;
    room.lordAl.upper.visible = true; room.lordAl.group.visible = true;
    hands.setVisible(false); hands.reach = null;
    G.flash = 0; G.shake = 0; G.outro = null; G.mpPaused = false; G.pressPending = null;
    G.falseAlarms = 0; G.offQuiet = 0; G.skinWarn = 0;
    if (G.cutscene) { G.cutscene.finish(); G.cutscene = null; }
    menuCamera(0);
  }

  function resetToMenu() {
    resetWorld();
    releasePointer();
    document.body.classList.remove('playing');
    G.state = 'menu'; G.pausedFrom = null;
    G.power = 'on'; market.bootT = -1;
    MP.inGame = false;
    if (isMP()) { Net.locked = false; } else configureSession();
    market.role = null; market.netOut = null; market.netSend = null; mouse.puppet = false; mouse.netOut = null;
    market.reset('attract');
    room.setTvInstant(true); room.tv.static = 0;
    if (A.ready) A.setTvPower(true);
    updateBest();
    showScreen(homeScreen());
  }

  /** gesture: true when a click/key of this player started it (pointer lock needs one). */
  function startGame(mode, gesture = true) {
    A.init();
    G.mode = mode;
    configureSession();
    hideScreens(); clearText();
    G.state = 'intro'; G.introT = 0;
    room.camera.updateMatrixWorld();
    G.introFrom = { pos: room.camera.position.clone(), quat: room.camera.quaternion.clone(), fov: room.camera.fov };
    const tmp = new THREE.PerspectiveCamera(); tmp.position.copy(POSE.tv.pos); // camera-style lookAt (-Z forward)
    const d = dirYP(POSE.tv.yaw, POSE.tv.pitch, V3());
    tmp.lookAt(tmp.position.clone().add(d));
    G.introTo = tmp.quaternion.clone();
    G.introVia = new THREE.Vector3(seatX - 0.85, 1.62, -0.3);
    mouse.reset(mode === 'escape' ? 34 : 28);
    G.view = 'tv'; G.lookToggle = false; G.rightHeld = false; G.fireHeld = false; G.zoom = 46;
    G.hints = {}; G.playTime = 0; G.offT = 0;
    G.power = 'on'; room.setTvInstant(true);
    A.setTvPower(true);
    document.body.classList.add('playing');
    if (gesture) lockPointer();
    else if (!G.locked && !G.lockUnavailable) { G.awaitingLock = true; $('clickToPlay').classList.add('show'); }
  }

  /* ======================= CLONE WARS: SCHOOL ESCAPE ======================= */
  /** Solo: you (a Survivor) vs the AI killer. Must run inside the click (pointer lock). */
  function startCloneSolo() {
    A.init();
    G.mode = 'clone';
    lockPointer();
    if (!school.built) school.build(renderer);
    const cfg = LA.School.makeConfig(school.map, [{ slot: 0, look: Look.current }], 'ai', Look.current.kill);
    startSchool(cfg, true);
  }
  function startSchool(cfg, gesture) {
    A.init();
    resetWorld();
    if (!school.built) school.build(renderer);
    G.mode = 'clone'; G.sceneMode = 'school'; G.state = 'school'; G.pausedFrom = null;
    G.mpPaused = false; G.keys.clear(); G.fireHeld = false; G.rightHeld = false;
    MP.inGame = isMP();
    hideScreens(); clearText();
    const names = {};
    for (const p of isMP() ? Net.players : [{ slot: 0, look: Look.current }]) names[p.slot] = p.look;
    school.start(cfg, {
      me: isMP() ? Net.slot : 0, net: Net.role || null, names,
      send: (m) => Net.send(m), broadcast: (m) => Net.broadcast(m),
      onEnd: schoolEnd, sub: subtitle, hint, alert: alertMsg, fade, flash: setFlash,
    });
    document.body.classList.add('playing', 'school');
    if (gesture) lockPointer();
    else if (!G.locked && !G.lockUnavailable && !touchPlay()) { G.awaitingLock = true; $('clickToPlay').classList.add('show'); }
  }
  /** The round is over: win / lose screen from this player's point of view. */
  function schoolEnd(res) {
    const killerWon = res.winner === 'k';
    const iWon = res.localRole === 'killer' ? killerWon : !killerWon;
    G.state = iWon ? 'win' : 'lose'; G.outro = null; G.flashHold = 0;
    releasePointer();
    document.body.classList.remove('playing');
    if (isHost()) Net.locked = false;
    clearText();
    const roster = res.survivors.map((p) => p.name + (p.state === 'escaped' ? ' — escaped' : p.state === 'caught' ? ' — caught (head bitten off)' : ' — trapped inside')).join('  ·  ');
    const stats = 'Killer: ' + res.killer + '  ·  Round time ' + U.fmtTime(res.time);
    if (iWon) {
      $('winTitle').textContent = killerWon ? 'NOBODY ESCAPED' : 'YOU ESCAPED';
      $('winCause').textContent = killerWon
        ? 'You hunted down every Survivor. The school is yours.'
        : (res.escaper ? res.escaper + ' unlocked the EXIT and led the escape!' : 'The Survivors escaped the school!');
      $('winStats').textContent = roster + '\n' + stats;
      endButtons('win'); $('winEndless').style.display = 'none';
      showScreen('win');
    } else {
      $('loseTitle').textContent = killerWon ? 'NOBODY ESCAPED' : 'THEY ESCAPED';
      $('cause').textContent = killerWon
        ? (res.localRole === 'surv' ? 'The Killer caught everyone — or the clock ran out.' : 'Nobody escaped.')
        : (res.escaper ? res.escaper + ' slipped out through the EXIT. The hunt failed.' : 'The Survivors got away.');
      $('loseNote').textContent = roster;
      $('loseStats').textContent = stats;
      endButtons('lose');
      showScreen('lose');
    }
  }

  function beginPlay() {
    G.state = 'playing';
    cam.pos.copy(POSE.tv.pos); cam.yaw = POSE.tv.yaw; cam.pitch = POSE.tv.pitch; cam.fov = POSE.tv.fov;
    market.reset(G.mode);
    G.power = 'booting'; G.bootT = 0; market.bootT = 0;
    room.tv.wobble = 1; A.crtOn();
    $('strip').classList.add('show'); setTimeout(() => $('strip').classList.remove('show'), 11000);
    setTimeout(() => {
      if (G.state !== 'playing') return;
      if (isMP()) hint('<i>“Christmas Eve on the royal sofa. Whoever hears the mouse first — hit <b>F</b>.”</i>', 5);
      else hint('<i>“Christmas Eve. Just me, my Royal Entertainment System… and absolutely no mice.”</i>', 5);
    }, 600);
  }

  function pause() {
    if ((G.state !== 'playing' && G.state !== 'school') || G.mpPaused) return;
    G.keys.clear(); G.fireHeld = false; G.rightHeld = false;
    document.body.classList.remove('playing');
    const cw = G.state === 'school';
    $('pauseNote').textContent = isMP() ? (cw ? 'The hunt keeps going — nobody else is paused!' : 'The game keeps running — your friends (and the mouse) don\'t pause!') : cw ? 'Clone Evan is also paused. Probably.' : 'The mouse is also paused. Probably.';
    $('pauseGfx').style.display = cw ? '' : 'none';
    $('pauseCtl').style.display = cw ? '' : 'none';
    $('quitBtn').textContent = isMP() ? 'Leave Room' : 'Quit to Main Menu';
    // free the cursor so the pause menu can be clicked (P doesn't release pointer lock by itself)
    const unlock = () => { if (document.pointerLockElement) document.exitPointerLock(); };
    if (isMP()) { G.mpPaused = true; showScreen('pause'); unlock(); return; }
    G.pausedFrom = G.state;
    G.state = 'paused';
    showScreen('pause');
    unlock();
    A.suspend();
  }
  function resume() {
    if (G.mpPaused) {
      G.mpPaused = false; hideScreens(); document.body.classList.add('playing'); lockPointer(); return;
    }
    if (G.state !== 'paused') return;
    hideScreens();
    G.state = G.pausedFrom === 'school' ? 'school' : 'playing';
    document.body.classList.add('playing');
    A.resume();
    last = performance.now();
    lockPointer();
  }
  /** Leaving 'playing' (jumpscare, Skinwalker, defeat, win): close the MP pause overlay
      and the "click to take the controller" prompt. */
  function closeMpPause() {
    if (G.mpPaused) { G.mpPaused = false; hideScreens(); }
    G.awaitingLock = false; $('clickToPlay').classList.remove('show');
  }

  /* ---------- the console power switch (shared in multiplayer) ---------- */
  function togglePower() {
    if (G.state !== 'playing' || hands.busy || G.pressPending || G.mpPaused) return;
    const press = () => {
      A.click(room.powerBtnWorld); G.btnPressT = 0.22;
      if (isClient()) Net.send({ t: 'power' });
      else hostTogglePower(Net.on ? Net.slot : -1);
    };
    if (seatX < -0.6) {
      // too far from the console: thumb the remote on the controller instead
      hands.press('B'); G.pressPending = { t: 0.28, cb: press };
    } else hands.startReach(room.powerBtnWorld, press);
  }

  /** Host / solo: decide the new power state. */
  function hostTogglePower(bySlot) {
    if (G.state !== 'playing') return;
    const off = G.power !== 'off';
    setPower(off, bySlot);
    if (isHost()) Net.broadcast({ t: 'ev', k: 'power', s: off ? 0 : 1, by: bySlot });
    if (off) {
      // anti-spam: cutting the power when NOTHING is coming angers the telly
      if (mouse.quiet) {
        G.falseAlarms++;
        falseAlarmFx(G.falseAlarms);
        if (isHost()) Net.broadcast({ t: 'ev', k: 'frost', n: G.falseAlarms });
        if (G.falseAlarms > 3) triggerSkin();
      }
    }
  }

  function setPower(off, bySlot, silent) {
    if (off && G.power === 'off') return;
    if (!off && G.power !== 'off') return;
    if (off) {
      G.power = 'off'; G.offT = 0; market.bootT = -1;
      room.powerOff(); A.crtOff(); A.setTvPower(false);
    } else {
      G.power = 'booting'; G.bootT = 0; market.bootT = 0;
      room.powerOn(); A.crtOn(); A.setTvPower(true);
      if (bySlot === (isMP() ? Net.slot : -1)) G.lookToggle = false;
    }
    if (isMP() && !silent && bySlot >= 0) {
      const name = Net.nameOf(bySlot);
      alertMsg(off ? name + ' killed the power!' : name + ' switched the console back on');
      const mate = room.mates.get(bySlot); if (mate) mate.jump = 1;
    }
  }

  function falseAlarmFx(n) {
    G.falseAlarms = n;
    room.frostLevel = Math.min(1, n / 3);
    subtitle(n >= 3 ? '[The frost on the telly cracks... something inside is waiting]' : '[Frost and pine needles creep across the telly]', 3.2);
    A.rustle(SCREEN_POS);
    if (!G.hints.frost) { G.hints.frost = true; hint('<i>“…Nothing there?”</i> Frost creeps over the telly. <b>Don\'t cut the power when nothing is coming.</b>', 5); }
  }

  /** Host / solo: the console has been dark too long since the mouse left. */
  function updateSkinRules(dt) {
    if (isClient() || G.state !== 'playing') return;
    const calm = mouse.quiet || (mouse.state === 'retreat' && mouse.safe);
    if (G.power === 'off' && calm) {
      G.offQuiet += dt;
      if (G.offQuiet > 4 && G.skinWarn < 1) { G.skinWarn = 1; skinWarning(1); if (isHost()) Net.broadcast({ t: 'ev', k: 'swarn', n: 1 }); }
      if (G.offQuiet > 7.5 && G.skinWarn < 2) { G.skinWarn = 2; skinWarning(2); if (isHost()) Net.broadcast({ t: 'ev', k: 'swarn', n: 2 }); }
      if (G.offQuiet > 11) triggerSkin();
    } else { G.offQuiet = 0; G.skinWarn = 0; }
  }
  function skinWarning(n) {
    if (n === 1) { subtitle('[Something rustles inside the TV screen...]', 3.4); A.rustle(SCREEN_POS); }
    else { subtitle('[Distorted tree-bark cracking]', 3.4); A.barkCrack(SCREEN_POS, 0.55); room.frostLevel = Math.max(room.frostLevel, 0.5); }
  }

  function triggerSkin() {
    if (G.state !== 'playing') return;
    if (isHost()) Net.broadcast({ t: 'ev', k: 'skin' });
    startSkinwalker();
  }

  function startSkinwalker() {
    closeMpPause();
    G.state = 'skinwalker'; G.endT = 0; G.skinFade = false;
    G.fireHeld = false; hands.reach = null; G.pressPending = null;
    clearText();
    const hid = mouse.hidden; mouse.reset(999); mouse.hidden = hid; A.setCorridorBuzz(false);
    room.frostLevel = 1;
    // everyone else first, the local Lord Al last
    const victims = [];
    for (const m of [...room.mates.values()].sort((a, b) => a.slot - b.slot)) { m.fear = 1; victims.push({ x: LA.Room.seatOf(m.slot), parts: m.parts, local: false, slot: m.slot }); }
    victims.push({ x: seatX, parts: room.lordAl, local: true, slot: Net.slot });
    skin.start(victims);
    subtitle('[Something is climbing OUT of the TV...]', 3);
  }

  function startTreeLoss() {
    if (G.state !== 'skinwalker') return;
    G.state = 'treeloss'; G.endT = 0;
    skin.reset();
    const players = isMP() ? Net.players.map((p) => ({ look: p.look, local: p.slot === Net.slot })) : [{ look: Look.current, local: true }];
    treeLoss.start(market, players);
    G.cutscene = treeLoss;
    fade(0, 1.0);
  }

  function startJumpscare() {
    closeMpPause();
    G.state = 'jumpscare'; G.endT = 0;
    G.fireHeld = false;
    clearText();
    hands.setVisible(false); // he drops the controller
    if (G.view === 'tv') G.shake = 0.3;
  }

  function toBlackout() {
    G.state = 'blackout'; G.endT = 0;
    fade(1, 0);
    A.setTvPower(false); A.setCorridorBuzz(false);
    room.setTvInstant(false);
  }

  function tvDefeat() {
    if (G.state !== 'playing') return;
    closeMpPause();
    G.state = 'tvdefeat'; G.endT = 0;
    market.msg(isMP() ? 'THE WHOLE COURT WAS TALKED TO DEATH' : 'TALKED TO DEATH', 6, '#ff4d5e', false);
    market.msg('"...and THAT is why tinsel matters."', 6, '#ffffff', false);
    A.sadTrombone();
    subtitle(isMP() ? '[The royal sofa slumps, defeated by small talk]' : '[Lord Al slumps on his sofa, defeated by small talk]', 4);
  }

  function winGame(who) {
    if (G.state !== 'playing') return;
    closeMpPause();
    G.state = 'winning'; G.endT = 0; G.winner = who || '';
    market.msg('YOU ESCAPED!', 8, '#7dff9a', false);
    market.msg('TIME ' + U.fmtTime(market.stats.time), 8, '#ffffff', false);
    A.fanfare();
    hands.cheer = 1;
    for (const m of room.mates.values()) m.jump = 1;
    setTimeout(() => { if (G.state === 'winning') subtitle('[Somewhere down the corridor, a mouse sighs.]', 4); }, 2200);
    const t = Math.round(market.stats.time);
    if (!isMP() && (!U.settings.bestEscape || t < U.settings.bestEscape)) { U.settings.bestEscape = t; U.saveSettings(); }
  }

  function statsLine() {
    const s = market.stats;
    const obj = G.mode === 'escape' ? `Gingerbread ${s.collected} / ${s.total}` : `Reached wave ${Math.max(1, s.wave)}`;
    return `${obj} · Trees felled ${s.felled} · Survived ${U.fmtTime(G.playTime)} · Hid from the mouse ${mouse.hidden}×`;
  }

  function endButtons(screen) {
    const mp = isMP();
    const retry = $(screen + 'Retry'), menu = $(screen + 'Menu');
    retry.disabled = mp && !isHost();
    retry.innerHTML = mp ? (isHost() ? (screen === 'win' ? 'Play Again' : 'Try Again') + ' <small>(Host)</small>' : 'Waiting for the host…') : (screen === 'win' ? 'Play Again' : 'Try Again');
    menu.textContent = mp ? 'Back to Lobby' : 'Main Menu';
    const endless = $('winEndless'); if (endless) endless.style.display = mp && !isHost() ? 'none' : '';
  }

  function lose(cause) {
    G.state = 'lose'; G.lastCause = cause; G.outro = null;
    hands.setVisible(false);
    releasePointer();
    document.body.classList.remove('playing');
    A.stopHospital(); A.setTvPower(false);
    if (G.cutscene) { G.cutscene.finish(); G.cutscene = null; }
    skin.reset();
    if (isHost()) Net.locked = false;
    const all = isMP();
    $('loseTitle').textContent = all ? 'YOU ALL LOSE' : 'YOU LOSE';
    $('cause').innerHTML = cause === 'plague' ? 'Cause of Death: <b>Black Plague (Mouse Spit)</b>'
      : cause === 'skin' ? '<b>Replaced by new players.</b>'
        : 'Cause of Death: <b>Terminal Small Talk (Christmas Trees)</b>';
    $('loseNote').textContent = cause === 'skin'
      ? 'The Skinwalker Tree dragged ' + (all ? 'the whole court' : 'His Lordship') + ' into the telly. Never leave the console off too long — and never cut the power when nothing is coming.'
      : cause === 'plague' && all ? 'The whole royal court now rests in the Christmas graveyard.' : '';
    if (cause === 'skin') $('loseTitle').textContent = 'YOU LOSE';
    $('loseStats').textContent = statsLine();
    if (G.mode === 'endless' && !all) saveEndless();
    clearText(); Spit.clear();
    endButtons('lose');
    showScreen('lose');
  }
  function showWin() {
    G.state = 'win';
    hands.cheer = 0;
    releasePointer();
    document.body.classList.remove('playing');
    if (isHost()) Net.locked = false;
    $('winCause').textContent = isMP()
      ? (G.winner ? G.winner + ' led the royal court out of the Christmas Market!' : 'The royal court escaped the Christmas Market!') + ' The mouse remains at large.'
      : 'Lord Al has escaped the Christmas Market. The mouse remains at large.';
    $('winStats').textContent = `Escape time ${U.fmtTime(market.stats.time)} · Trees felled ${market.stats.felled} · Hid from the mouse ${mouse.hidden}×` + (U.settings.bestEscape ? ` · Best ${U.fmtTime(U.settings.bestEscape)}` : '');
    clearText();
    endButtons('win');
    showScreen('win');
  }
  function saveEndless() {
    const s = market.stats;
    if (s.wave > U.settings.bestWave || (s.wave === U.settings.bestWave && s.felled > U.settings.bestFelled)) {
      U.settings.bestWave = s.wave; U.settings.bestFelled = s.felled; U.saveSettings();
    }
  }

  /* ======================= CAMERA ======================= */
  function dirYP(yaw, pitch, out) { return out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); }
  const _d = new THREE.Vector3(), _t = new THREE.Vector3();

  // Menu: a slow over-the-shoulder drift behind the sofa, the telly glowing
  // right of centre (the menu column sits over the dark left side)
  function menuCamera(t) {
    const c = room.camera;
    c.position.set(-1.25 + Math.sin(t * 0.11) * 0.1, 1.85 + Math.sin(t * 0.17) * 0.03, 2.4);
    c.lookAt(-0.78 + Math.sin(t * 0.07) * 0.06, 1.12, -1.8);
    c.fov = 44; c.updateProjectionMatrix();
  }

  function applyCam(extraYaw = 0, extraPitch = 0) {
    const c = room.camera;
    c.position.copy(cam.pos);
    dirYP(cam.yaw + extraYaw, cam.pitch + extraPitch, _d);
    c.lookAt(_t.copy(cam.pos).add(_d));
    if (Math.abs(c.fov - cam.fov) > 0.01) { c.fov = cam.fov; c.updateProjectionMatrix(); }
  }

  function updatePlayCamera(dt) {
    let P;
    if (hands.busy) P = POSE.console;
    else if (G.view === 'away') P = POSE.away;
    else P = POSE.tv;
    const away = G.view === 'away' && !hands.busy;
    if (away) {
      const sens = 0.0022 * U.settings.sensitivity;
      G.look.yaw = U.clamp(G.look.yaw + G.dx * sens, -1.9 - seatX * 0.3, 0.9);
      G.look.pitch = U.clamp(G.look.pitch - G.dy * sens, -0.75, 0.7);
    } else { G.look.yaw = U.damp(G.look.yaw, 0, 6, dt); G.look.pitch = U.damp(G.look.pitch, 0, 6, dt); }
    const lam = hands.busy ? 6 : 8;
    cam.pos.x = U.damp(cam.pos.x, P.pos.x, lam, dt); cam.pos.y = U.damp(cam.pos.y, P.pos.y, lam, dt); cam.pos.z = U.damp(cam.pos.z, P.pos.z, lam, dt);
    G.smDx = U.damp(G.smDx, G.view === 'tv' ? G.dx : 0, 8, dt);
    const ty = P.yaw + (away ? G.look.yaw : 0) + (G.view === 'tv' ? U.clamp(G.smDx * 0.0006, -0.02, 0.02) : 0);
    const tp = P.pitch + (away ? G.look.pitch : 0);
    cam.yaw = U.dampAngle(cam.yaw, ty, lam + 1, dt);
    cam.pitch = U.damp(cam.pitch, tp, lam + 1, dt);
    cam.fov = U.damp(cam.fov, G.view === 'tv' && !hands.busy ? G.zoom : P.fov, 6, dt);
    // breathing bob + fear tremble
    const f = mouse.fear;
    const by = Math.sin(G.time * (1.3 + f * 2.5)) * (0.003 + f * 0.004);
    const sh = f > 0.55 ? (f - 0.55) * 0.012 : 0;
    cam.pos.y += by * dt * 60 * 0.05;
    applyCam(U.rand(-sh, sh), U.rand(-sh, sh) + by);
  }

  /** Staring up at the Skinwalker; when it grabs YOU, you're yanked into the screen. */
  function updateSkinCamera(dt) {
    const hp = skin.headWorld(_t);
    if (skin.localGrabbed) {
      const k = U.easeIn(U.clamp(skin.localT / 1.3, 0, 1));
      cam.pos.lerp(SCREEN_POS, k * 0.12);
      hp.copy(SCREEN_POS);
      cam.fov = U.damp(cam.fov, 90, 3, dt);
      if (skin.localT > 0.9 && !G.skinFade) { G.skinFade = true; fade(1, 0.5); }
    } else {
      cam.pos.x = U.damp(cam.pos.x, POSE.tv.pos.x, 4, dt); cam.pos.y = U.damp(cam.pos.y, 1.12, 4, dt); cam.pos.z = U.damp(cam.pos.z, -0.05, 4, dt);
      cam.fov = U.damp(cam.fov, 66, 3, dt);
    }
    const v = hp.sub(cam.pos);
    const ty = Math.atan2(v.x, -v.z), tp = Math.atan2(v.y, Math.hypot(v.x, v.z));
    cam.yaw = U.dampAngle(cam.yaw, ty, 7, dt); cam.pitch = U.damp(cam.pitch, tp, 7, dt);
    const s = skin.shake * 0.04;
    applyCam(U.rand(-s, s), U.rand(-s, s));
  }

  /* ======================= UPDATE ======================= */
  const ZERO = { mx: 0, mz: 0, dx: 0, dy: 0, fire: false, interact: false, reload: false, sprint: false };
  const EMPTY_KEYS = new Set();
  function gameInput() {
    const k = G.keys;
    const playable = G.state === 'playing' && G.power === 'on' && G.view === 'tv' && !hands.busy && !G.awaitingLock && !G.mpPaused;
    if (!playable) return ZERO;
    return {
      mx: (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0),
      mz: (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0),
      dx: G.dx, dy: G.dy, fire: G.fireHeld, interact: G.interactPressed, reload: G.reloadPressed,
      sprint: k.has('ShiftLeft') || k.has('ShiftRight'),
    };
  }

  function update(dt) {
    G.time += dt;
    LA.Customizer.update(dt);
    const st = G.state;
    const T = LA.Touch;
    if (T) T.sync(G.sceneMode === 'school' && st === 'school' && !G.mpPaused && school.active ? school.touchInfo() : null);
    if (st === 'paused' || st === 'loading' || G.freeze) { G.dx = G.dy = 0; if (T) T.takeLook(); return; } // freeze: test hook
    if (G.sceneMode === 'school') {
      // Clone Wars runs its own world; main only feeds input and screen effects
      const live = st === 'school' && !G.mpPaused && !G.awaitingLock;
      const tl = T ? T.takeLook() : null, tOn = !!(T && T.on);
      if (school.active) school.update(dt, {
        keys: live ? G.keys : EMPTY_KEYS, dx: live ? G.dx + (tl ? tl.dx : 0) : 0, dy: live ? G.dy + (tl ? tl.dy : 0) : 0,
        touch: tOn ? { x: live ? T.move.x : 0, y: live ? T.move.y : 0, sprint: live && T.sprint } : null,
      });
      G.flash = Math.max(0, G.flash - dt * 1.6);
      $('flash').style.opacity = Math.max(G.flash, G.flashHold || 0).toFixed(3);
      G.dx = 0; G.dy = 0;
      return;
    }
    const mp = isMP() && MP.inGame;

    // ---- views
    G.view = (G.power === 'off' || G.lookToggle || G.rightHeld) ? 'away' : 'tv';

    // ---- market (the game in the telly)
    const inp = gameInput();
    if (st === 'menu') market.update(dt, ZERO, true);
    else if (st === 'playing' || st === 'tvdefeat' || st === 'winning' || st === 'intro' || st === 'jumpscare') {
      if (G.power !== 'off') {
        // multiplayer: the world never waits for one player's pointer lock / pause overlay
        const active = (st === 'playing' && G.power === 'on' && (mp || !G.awaitingLock)) || st === 'tvdefeat';
        market.update(dt, active ? inp : ZERO, active);
      }
    }
    if (G.power === 'booting' && st === 'playing') {
      G.bootT += dt; market.bootT = G.bootT;
      if (G.bootT > 1.5) { G.power = 'on'; market.bootT = -1; market.hudDirty = true; }
    }
    G.interactPressed = false; G.reloadPressed = false;
    // remote-press for the far end of the sofa
    if (G.pressPending) { G.pressPending.t -= dt; if (G.pressPending.t <= 0) { const cb = G.pressPending.cb; G.pressPending = null; if (G.state === 'playing') cb(); } }

    // ---- room camera
    if (st === 'menu') menuCamera(G.time);
    else if (st === 'intro') {
      G.introT += dt;
      const k = U.easeInOut(U.clamp(G.introT / 1.9, 0, 1));
      const c = room.camera;
      // quadratic Bézier that swings out to the left of the seat and round
      // in front of His Lordship's face, instead of flying through his robes
      const a = G.introFrom.pos, b = G.introVia, e = POSE.tv.pos, ik = 1 - k;
      c.position.set(
        ik * ik * a.x + 2 * ik * k * b.x + k * k * e.x,
        ik * ik * a.y + 2 * ik * k * b.y + k * k * e.y,
        ik * ik * a.z + 2 * ik * k * b.z + k * k * e.z);
      c.quaternion.slerpQuaternions(G.introFrom.quat, G.introTo, k);
      c.fov = U.lerp(G.introFrom.fov, POSE.tv.fov, k); c.updateProjectionMatrix();
      // "become" Lord Al: hide his upper body as the camera slips into his head
      if (G.introT > 1.1 || c.position.distanceTo(room.lordAl.head.getWorldPosition(_t)) < 0.62) room.lordAl.upper.visible = false;
      if (G.introT > 1.3) hands.setVisible(true);
      if (G.introT >= 1.9) beginPlay();
    } else if (st === 'playing') {
      G.playTime += dt;
      updatePlayCamera(dt);
      updateSkinRules(dt);
    } else if (st === 'jumpscare') {
      G.endT += dt;
      const hp = mouse.headWorld(_t);
      const v = hp.sub(cam.pos);
      const ty = Math.atan2(v.x, -v.z), tp = Math.atan2(v.y, Math.hypot(v.x, v.z));
      cam.yaw = U.dampAngle(cam.yaw, ty, 24, dt); cam.pitch = U.damp(cam.pitch, tp, 24, dt);
      cam.fov = U.damp(cam.fov, 72, 10, dt);
      G.shake = Math.max(0, G.shake - dt * 0.8);
      const s = G.shake * 0.05;
      applyCam(U.rand(-s, s), U.rand(-s, s));
    } else if (st === 'skinwalker') {
      G.endT += dt;
      skin.update(dt);
      updateSkinCamera(dt);
      if (G.endT > 30) startTreeLoss(); // safety net
    } else if (st === 'treeloss') {
      G.endT += dt;
      if (treeLoss.update(dt) && !G.outro) { fade(1, 1.1); G.outro = { t: 1.2, cause: 'skin' }; }
    } else if (st === 'tvdefeat') {
      G.endT += dt;
      cam.pitch = U.damp(cam.pitch, -0.12, 1.5, dt); cam.pos.y = U.damp(cam.pos.y, 1.1, 1.5, dt); cam.pos.z = U.damp(cam.pos.z, -0.05, 1.5, dt);
      applyCam();
      if (G.endT > 3.6) lose('smalltalk');
    } else if (st === 'winning') {
      G.endT += dt;
      applyCam();
      if (G.endT > 4.6) showWin();
    } else if (st === 'blackout') {
      G.endT += dt;
      if (G.endT > 0.9) {
        Spit.clear();
        if (isMP() || G.forceGrave) {
          // multiplayer: the whole court ends up in the Christmas graveyard
          const players = G.forceGrave || Net.players.map((p) => ({ look: p.look, local: p.slot === Net.slot }));
          G.forceGrave = null;
          G.state = 'graveyard'; grave.start(players); grave.resize(innerWidth / innerHeight); G.cutscene = grave;
        } else { G.state = 'hospital'; hospital.start(); }
        fade(0, 1.6);
      }
    } else if (st === 'hospital') {
      hospital.update(dt);
    } else if (st === 'graveyard') {
      if (grave.update(dt) && !G.outro) { fade(1, 1.2); G.outro = { t: 1.3, cause: 'plague' }; }
    }
    if (G.outro) { G.outro.t -= dt; if (G.outro.t <= 0) { const c = G.outro.cause; G.outro = null; lose(c); } }

    // ---- hands
    if (hands.visible) {
      const tvPlay = st === 'playing' && G.view === 'tv' && G.power === 'on';
      hands.glow = Math.max(room.tvBright * room.tv.flicker, room.corridor * 0.25, room.doorBurst, (room.skin || 0) * 0.6);
      hands.update(dt, tvPlay ? { mx: inp.mx, mz: inp.mz, dx: G.dx, dy: G.dy } : ZERO);
    }

    // ---- the mouse (the host's mouse is the real one; clients run a puppet)
    const mouseActive = (st === 'playing' && (mp || !G.awaitingLock)) || st === 'jumpscare';
    if (st !== 'menu') {
      if (G.mode === 'escape') mouse.difficulty = U.clamp(market.stats.time / 360 + market.stats.collected / 16, 0, 1);
      else mouse.difficulty = U.clamp((market.stats.wave - 1) / 8, 0, 1);
      mouse.update(dt, { tvLit: G.power !== 'off', active: mouseActive });
    }
    room.tv.static = mouse.staticAmount;
    A.setStatic(room.tv.static); A.setWobble(room.tv.static * 1.4);
    A.updateBody(dt, mouse.fear, st === 'playing');
    if (G.power === 'off' && st === 'playing') G.offT += dt;
    // power button press animation
    G.btnPressT = Math.max(0, G.btnPressT - dt);
    room.powerBtn.position.y = 0.1 - (G.btnPressT > 0 ? 0.007 : 0);

    room.updateMates(dt, mouse.fear, st === 'playing' || st === 'intro');
    room.update(dt);

    // ---- network ticks
    if (mp && (st === 'playing' || st === 'intro' || st === 'tvdefeat' || st === 'winning')) {
      if (isHost()) { MP.snapT -= dt; if (MP.snapT <= 0) { MP.snapT = 1 / 15; sendSnapshot(); } }
      else if (st === 'playing') { MP.poseT -= dt; if (MP.poseT <= 0) { MP.poseT = 1 / 20; sendPose(); } }
    }

    // grandfather clock ticks (louder in the dark)
    G.tickT -= dt;
    if (G.tickT <= 0 && A.ready && (st === 'playing' || st === 'menu')) { A.tick(room.clockPos); G.tickT = 1; }

    // listener follows Lord Al's head
    if (A.ready && st !== 'hospital' && st !== 'graveyard' && st !== 'treeloss') {
      const c = room.camera;
      A.setListener(c.getWorldPosition(_t), c.getWorldDirection(_d), c.up);
    }
    A.update(dt);

    // screen fx
    G.flash = Math.max(0, G.flash - dt * 1.6);
    $('flash').style.opacity = G.flash.toFixed(3);
    const vg = st === 'playing' || st === 'jumpscare' ? mouse.fear : st === 'skinwalker' ? 0.8 : 0;
    if (Math.abs(vg - (G.lastVg || 0)) > 0.04) {
      G.lastVg = vg;
      $('vignette').style.background = `radial-gradient(ellipse at center, rgba(0,0,0,0) ${50 - vg * 22}%, rgba(${Math.round(vg * 30)},0,0,${0.72 + vg * 0.2}) 100%)`;
    }
    Spit.update(dt);
    G.dx = 0; G.dy = 0;
  }

  /* ======================= RENDER ======================= */
  function render() {
    if (G.sceneMode === 'school') { school.render(renderer); return; }
    if (G.state === 'hospital') { hospital.render(renderer); return; }
    if (G.state === 'graveyard') { grave.render(renderer); return; }
    if (G.state === 'treeloss') { treeLoss.render(renderer); return; }
    if (G.state === 'blackout') { renderer.setClearColor(0x000000); renderer.clear(); return; }
    if (G.power !== 'off' || room.tv.state === 'turningOff') market.render(renderer);
    renderer.render(room.scene, room.camera);
  }

  let last = 0, fpsAcc = 0, fpsN = 0, grainT = 0;

  /* Auto-tune: if the player hasn't picked a quality, measure the real frame rate on
     the menu / early play and step down a level (at most twice) when it's poor.
     Aimed at low-end integrated GPUs (e.g. budget Chromebooks). */
  const tune = { t: 0, n: 0, warm: 2.5, steps: 0, done: false };
  function autoTune(rawDt) {
    if (tune.done || U.settings.qualityChosen) return;
    if (G.state !== 'menu' && G.state !== 'playing') return;
    if (LA.Customizer.open) return;
    if (rawDt > 0.25 || document.hidden) return;           // tab switch / hitch: ignore
    if (tune.warm > 0) { tune.warm -= rawDt; return; }     // let shaders & caches settle
    tune.t += rawDt; tune.n++;
    if (tune.t < 4) return;
    const fps = tune.n / tune.t;
    const order = ['high', 'medium', 'low'], i = order.indexOf(U.settings.quality);
    if (fps < 38 && i >= 0 && i < 2 && tune.steps < 2) {
      setQuality(order[i + 1]); tune.steps++;
      U.settings.qualityChosen = false; U.saveSettings();
      hint('Graphics set to <b>' + order[i + 1] + '</b> for a smoother frame rate — change it any time in Settings', 4.5);
      Object.assign(tune, { t: 0, n: 0, warm: 1.5 });       // measure again at the new level
    } else tune.done = true;
  }

  function loop(now) {
    requestAnimationFrame(loop);
    const rawDt = Math.max(0, (now - last) / 1000);
    const dt = Math.min(0.05, rawDt);
    last = now;
    if (rawDt < 1) autoTune(rawDt);
    update(dt);
    render();
    // film grain jitter
    grainT += dt;
    if (grainT > 0.04) { grainT = 0; $('grain').style.backgroundPosition = `${(Math.random() * 256) | 0}px ${(Math.random() * 256) | 0}px`; }
    if (U.settings.showFps) {
      fpsAcc += dt; fpsN++;
      if (fpsAcc > 0.5) { $('fps').textContent = Math.round(fpsN / fpsAcc) + ' fps · ' + U.settings.quality; fpsAcc = 0; fpsN = 0; }
    }
  }

  function onResize() {
    const q = U.q();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dpr));
    renderer.setSize(innerWidth, innerHeight, false);
    room.camera.aspect = innerWidth / innerHeight; room.camera.updateProjectionMatrix();
    hospital.resize(innerWidth / innerHeight);
    if (grave.camera) grave.resize(innerWidth / innerHeight);
    if (G.state === 'treeloss') treeLoss.resize(innerWidth / innerHeight);
    LA.Customizer.resize();
    if (G.sceneMode === 'school') school.applyGfx();
    school.resize();
    Spit.resize();
  }

  /* ======================= SPIT OVERLAY ======================= */
  const Spit = {
    drops: [], active: false,
    resize() {
      const c = $('spit');
      c.width = Math.round(innerWidth * 0.75); c.height = Math.round(innerHeight * 0.75);
      this.g = c.getContext('2d');
    },
    start() {
      if (!this.g) this.resize();
      const W = this.g.canvas.width, H = this.g.canvas.height;
      this.drops = [];
      for (let i = 0; i < 22; i++) {
        const big = i < 4;
        this.drops.push({
          x: W / 2 + U.rand(-0.42, 0.42) * W, y: H * 0.45 + U.rand(-0.35, 0.35) * H,
          r: (big ? U.rand(50, 95) : U.rand(8, 40)) * (W / 1200), t: -i * 0.012, drip: 0, v: U.rand(4, 18), len: 0,
        });
      }
      this.active = true;
    },
    clear() { this.active = false; if (this.g) this.g.clearRect(0, 0, this.g.canvas.width, this.g.canvas.height); },
    update(dt) {
      if (!this.active) return;
      const g = this.g, W = g.canvas.width, H = g.canvas.height;
      g.clearRect(0, 0, W, H);
      for (const d of this.drops) {
        d.t += dt;
        if (d.t < 0) continue;
        const s = Math.min(1, d.t / 0.07);
        if (d.t > 0.3) { d.v += dt * 9; d.len = Math.min(d.r * 3.5, d.len + d.v * dt * 3); d.y += d.v * dt * 0.6; }
        const r = d.r * U.easeOutBack(s);
        // drip trail
        if (d.len > 1) {
          const tg = g.createLinearGradient(d.x, d.y - d.len, d.x, d.y);
          tg.addColorStop(0, 'rgba(210,225,200,0)'); tg.addColorStop(1, 'rgba(205,222,195,0.35)');
          g.fillStyle = tg; g.beginPath(); g.ellipse(d.x, d.y - d.len / 2, r * 0.28, d.len / 2, 0, 0, 7); g.fill();
        }
        const grd = g.createRadialGradient(d.x - r * 0.25, d.y - r * 0.25, r * 0.1, d.x, d.y, r);
        grd.addColorStop(0, 'rgba(240,248,230,0.55)'); grd.addColorStop(0.7, 'rgba(190,210,175,0.38)'); grd.addColorStop(1, 'rgba(120,140,100,0.55)');
        g.fillStyle = grd;
        g.beginPath();
        for (let k = 0; k <= 14; k++) {
          const a = (k / 14) * Math.PI * 2, rr = r * (1 + Math.sin(a * 5 + d.x) * 0.08);
          const px = d.x + Math.cos(a) * rr, py = d.y + Math.sin(a) * rr * (1 + d.len / (r * 8));
          if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
        }
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.75)';
        g.beginPath(); g.ellipse(d.x - r * 0.35, d.y - r * 0.4, r * 0.18, r * 0.1, -0.6, 0, 7); g.fill();
      }
    },
  };
})(window.LA);

/* =====================================================================
   main.js — boot, input, camera rig, game state machine, UI, loop.
   States: menu → intro → playing ⇄ paused
           playing → jumpscare → blackout → hospital → lose
           playing → tvdefeat → lose      playing → winning → win
   Console power: on | booting | off   (F toggles via the reach animation)
   View: 'tv' (playing the game) | 'away' (looking at the console & door)
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, A = LA.Audio;
  const $ = (id) => document.getElementById(id);
  let renderer, canvas, room, market, hands, mouse, hospital;

  const V3 = () => new THREE.Vector3();
  const G = {
    state: 'loading', mode: 'escape', view: 'tv', power: 'on', bootT: -1,
    lookToggle: false, rightHeld: false, fireHeld: false, keys: new Set(), interactPressed: false, reloadPressed: false,
    dx: 0, dy: 0, look: { yaw: 0, pitch: 0 }, zoom: 46, smDx: 0,
    introT: 0, endT: 0, time: 0, playTime: 0, offT: 0, tickT: 1, btnPressT: 0,
    locked: false, lockFails: 0, lockUnavailable: false, awaitingLock: false,
    hints: {}, panelReturn: null, flash: 0, shake: 0,
  };
  let cam; // {pos, yaw, pitch, fov}
  let POSE;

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
    hospital = new LA.Hospital(); hospital.build();
    progress(0.7, 'Compiling shaders…'); await tick();

    cam = { pos: new THREE.Vector3(0, 1.2, -0.25), yaw: 0, pitch: -0.045, fov: 46 };
    const CONSOLE_CAM = new THREE.Vector3(0.52, 1.04, -0.66);
    const ct = room.consoleLook.clone().sub(CONSOLE_CAM);
    POSE = {
      tv: { pos: new THREE.Vector3(0, 1.2, -0.25), yaw: 0, pitch: -0.045, fov: 46 },
      away: { pos: new THREE.Vector3(0.1, 1.17, -0.05), yaw: 0.98, pitch: -0.22, fov: 64 },
      // His Lordship leans forward and right so the console is within arm's reach
      console: { pos: CONSOLE_CAM, yaw: Math.atan2(ct.x, -ct.z), pitch: Math.atan2(ct.y, Math.hypot(ct.x, ct.z)), fov: 60 },
    };

    // warm up every shader now, not mid-jumpscare
    try {
      renderer.setRenderTarget(market.target); renderer.compile(market.scene, market.camera);
      renderer.setRenderTarget(null);
      renderer.compile(room.scene, room.camera);
      renderer.compile(hospital.scene, hospital.camera);
    } catch (e) { console.warn('precompile failed', e); }

    setupUI();
    setupInput();
    window.addEventListener('resize', onResize); onResize();
    resetToMenu();
    // render a couple of frames before revealing
    for (let i = 0; i < 2; i++) { update(0.016); render(); await tick(); }
    progress(1, 'Ready.');
    $('loading').classList.remove('show');
    showScreen('menu');
    last = performance.now();
    requestAnimationFrame(loop);
    // debug / testing hooks
    LA.debug = { G, room, market, mouse, hands, hospital, startGame, lose, winGame, togglePower, setQuality, renderer,
      skipMouse: (s) => { mouse.timer = s; }, give: (n) => { for (let i = 0; i < n; i++) { const g = market.ginger.find((x) => x.active); if (g) { g.x = market.player.x; g.z = market.player.z; market.update(0.016, Object.assign({}, ZERO, { interact: true }), true); } } } };
  };

  /* ======================= UI ======================= */
  const SCREENS = ['menu', 'tutorial', 'settings', 'pause', 'lose', 'win'];
  function showScreen(id) {
    SCREENS.forEach((s) => $(s).classList.toggle('show', s === id));
  }
  function hideScreens() { SCREENS.forEach((s) => $(s).classList.remove('show')); }

  function setupUI() {
    document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      A.init();
      const act = b.dataset.act;
      if (act === 'escape' || act === 'endless') { resetWorld(); startGame(act); }
      else if (act === 'tutorial') { G.panelReturn = G.state === 'paused' ? 'pause' : 'menu'; showScreen('tutorial'); }
      else if (act === 'settings') { G.panelReturn = G.state === 'paused' ? 'pause' : 'menu'; syncSettings(); showScreen('settings'); }
      else if (act === 'back') showScreen(G.panelReturn || 'menu');
      else if (act === 'resume') resume();
      else if (act === 'quit' || act === 'menu') { resetToMenu(); }
      else if (act === 'retry') { resetWorld(); startGame(G.mode); }
      b.blur();
    }));
    document.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      U.settings.qualityChosen = true; // the player's choice beats auto-tuning
      setQuality(b.dataset.q);
    }));
    $('setVol').addEventListener('input', (e) => { U.settings.volume = e.target.value / 100; A.setVolume(U.settings.volume); U.saveSettings(); });
    $('setSens').addEventListener('input', (e) => { U.settings.sensitivity = e.target.value / 100; U.saveSettings(); });
    $('setSubs').addEventListener('change', (e) => { U.settings.subtitles = e.target.checked; U.saveSettings(); });
    $('setTTS').addEventListener('change', (e) => { U.settings.treeTTS = e.target.checked; U.saveSettings(); });
    $('setFps').addEventListener('change', (e) => { U.settings.showFps = e.target.checked; $('fps').style.display = e.target.checked ? 'block' : 'none'; U.saveSettings(); });
    $('clickToPlay').addEventListener('click', (e) => { e.stopPropagation(); A.init(); lockPointer(); if (G.lockUnavailable) { G.awaitingLock = false; $('clickToPlay').classList.remove('show'); } });
    $('fps').style.display = U.settings.showFps ? 'block' : 'none';
    $('grain').style.backgroundImage = `url(${LA.Tex.grainDataURL()})`;
    syncSettings();
    updateBest();
    // game events
    LA.on('market:shoot', () => { room.flash = 1; hands.fire(); });
    LA.on('market:hit', () => { room.flash = Math.max(room.flash, 0.5); });
    LA.on('market:kill', () => { room.flash = 1.3; });
    LA.on('market:pickup', () => { hands.press('A'); room.flash = 1; });
    LA.on('market:reload', () => hands.press('X'));
    LA.on('market:defeat', tvDefeat);
    LA.on('market:win', winGame);
    LA.on('mouse:cue', (e) => subtitle(e.text, e.kind === 'handle' ? 3 : 4));
    LA.on('hint', () => {
      if (G.hints.first) return; G.hints.first = true;
      hint('<i>“That laugh… THE MOUSE!”</i> — <b>Q</b> / <b>Right-click</b> to watch the door · <b>F</b> to switch the console OFF', 7);
    });
    LA.on('mouse:retreat', () => {
      if (!G.hints.safe) { G.hints.safe = true; hint('<i>“…It\'s gone. Phew.”</i> — press <b>F</b> to switch the console back on', 5.5); }
    });
    LA.on('mouse:cue', (e) => { if (e.kind === 'aggro') hint('<b>IT HEARD YOU — F! SWITCH IT OFF!</b>', 2); });
    LA.on('mouse:burst', startJumpscare);
    LA.on('mouse:squeal', () => { G.flash = 0.75; G.shake = 1; });
    LA.on('mouse:spit', () => Spit.start());
    LA.on('mouse:caught', toBlackout);
    LA.on('hospital:caption', (c) => caption(c.text, c.kind));
    LA.on('hospital:done', () => { fade(1, 1.2); setTimeout(() => lose('plague'), 1300); });
  }

  function syncSettings() {
    const s = U.settings;
    $('setVol').value = Math.round(s.volume * 100);
    $('setSens').value = Math.round(s.sensitivity * 100);
    $('setSubs').checked = s.subtitles; $('setTTS').checked = s.treeTTS; $('setFps').checked = s.showFps;
    document.querySelectorAll('[data-q]').forEach((b) => b.classList.toggle('on', b.dataset.q === s.quality));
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

  let subTimer = 0, hintTimer = 0, capTimer = 0;
  function subtitle(text, dur = 3.6) {
    if (!U.settings.subtitles) return;
    const el = $('subs'); el.textContent = text; el.classList.add('show');
    clearTimeout(subTimer); subTimer = setTimeout(() => el.classList.remove('show'), dur * 1000);
  }
  function hint(html, dur = 5) {
    const el = $('hint'); el.innerHTML = html; el.classList.add('show');
    clearTimeout(hintTimer); hintTimer = setTimeout(() => el.classList.remove('show'), dur * 1000);
  }
  function caption(text, kind) {
    const el = $('caption'); el.textContent = text; el.className = 'show ' + (kind || '');
    clearTimeout(capTimer); capTimer = setTimeout(() => el.classList.remove('show'), kind === 'title' ? 2400 : 3000);
  }
  function fade(to, secs) {
    const el = $('fade'); el.style.transition = secs > 0 ? `opacity ${secs}s ease` : 'none'; el.style.opacity = to;
  }
  function clearText() {
    ['subs', 'hint', 'caption', 'strip'].forEach((id) => $(id).classList.remove('show'));
  }

  /* ======================= INPUT ======================= */
  function setupInput() {
    const block = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyF', 'KeyQ']);
    window.addEventListener('keydown', (e) => {
      A.init();
      if (G.state === 'menu' || G.state === 'lose' || G.state === 'win') { if (A.ready && G.state === 'menu') A.setTvPower(true); return; }
      if (block.has(e.code) && (G.state === 'playing' || G.state === 'intro')) e.preventDefault();
      if (e.repeat) { G.keys.add(e.code); return; }
      G.keys.add(e.code);
      if (G.state !== 'playing') { if (e.code === 'Escape' && G.state === 'paused' && !G.locked) resume(); return; }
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
    window.addEventListener('blur', () => { G.keys.clear(); G.fireHeld = false; G.rightHeld = false; if (G.state === 'playing') pause(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'playing') pause(); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('contextmenu', (e) => { if (G.state === 'playing') e.preventDefault(); });
    canvas.addEventListener('mousedown', (e) => {
      A.init();
      if (G.state === 'menu') { if (A.ready) A.setTvPower(true); return; }
      if (G.state !== 'playing') return;
      if (!G.locked && !G.lockUnavailable) lockPointer();
      if (e.button === 0) G.fireHeld = true;
      if (e.button === 2) G.rightHeld = true;
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) G.fireHeld = false; if (e.button === 2) G.rightHeld = false; });
    window.addEventListener('mousemove', (e) => {
      if (G.state !== 'playing') return;
      if (!G.locked && !G.lockUnavailable) return;
      const mx = e.movementX || 0, my = e.movementY || 0;
      // Chrome sometimes reports one huge bogus delta right after pointer lock engages
      // (or when the cursor warps): drop those spikes instead of whipping the view around
      if (performance.now() - (G.lockedAt || 0) < 120 || Math.abs(mx) > 300 || Math.abs(my) > 300) return;
      G.dx += mx; G.dy += my;
    });
    window.addEventListener('wheel', (e) => { if (G.state === 'playing') G.zoom = U.clamp(G.zoom + Math.sign(e.deltaY) * 2.5, 34, 56); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      G.locked = document.pointerLockElement === canvas;
      if (G.locked) { G.lockedAt = performance.now(); G.lockFails = 0; G.awaitingLock = false; $('clickToPlay').classList.remove('show'); }
      else if (G.state === 'playing') pause();
    });
    document.addEventListener('pointerlockerror', onLockFail);
  }

  function lockPointer() {
    if (G.lockUnavailable || G.locked) return;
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
    } else if (G.state === 'playing') { G.awaitingLock = true; $('clickToPlay').classList.add('show'); }
  }

  /* ======================= STATE CHANGES ======================= */
  function resetWorld() {
    fade(0, 0);
    Spit.clear(); clearText();
    A.stopHospital(); A.setCorridorBuzz(false);
    mouse.reset(999);
    room.door.angle = 0; room.doorBurst = 0; room.corridor = 0;
    room.lordAl.upper.visible = true;
    hands.setVisible(false); hands.reach = null;
    G.flash = 0; G.shake = 0;
    menuCamera(0);
  }

  function resetToMenu() {
    resetWorld();
    if (document.pointerLockElement) document.exitPointerLock();
    document.body.classList.remove('playing');
    G.state = 'menu';
    G.power = 'on'; market.bootT = -1;
    market.reset('attract');
    room.setTvInstant(true); room.tv.static = 0;
    if (A.ready) A.setTvPower(true);
    updateBest();
    showScreen('menu');
  }

  function startGame(mode) {
    A.init();
    G.mode = mode;
    hideScreens(); clearText();
    G.state = 'intro'; G.introT = 0;
    room.camera.updateMatrixWorld();
    G.introFrom = { pos: room.camera.position.clone(), quat: room.camera.quaternion.clone(), fov: room.camera.fov };
    const tmp = new THREE.PerspectiveCamera(); tmp.position.copy(POSE.tv.pos); // camera-style lookAt (-Z forward)
    const d = dirYP(POSE.tv.yaw, POSE.tv.pitch, V3());
    tmp.lookAt(tmp.position.clone().add(d));
    G.introTo = tmp.quaternion.clone();
    mouse.reset(mode === 'escape' ? 34 : 28);
    G.view = 'tv'; G.lookToggle = false; G.rightHeld = false; G.fireHeld = false; G.zoom = 46;
    G.hints = {}; G.playTime = 0; G.offT = 0;
    G.power = 'on'; room.setTvInstant(true);
    A.setTvPower(true);
    document.body.classList.add('playing');
    lockPointer();
  }

  function beginPlay() {
    G.state = 'playing';
    cam.pos.copy(POSE.tv.pos); cam.yaw = POSE.tv.yaw; cam.pitch = POSE.tv.pitch; cam.fov = POSE.tv.fov;
    market.reset(G.mode);
    G.power = 'booting'; G.bootT = 0; market.bootT = 0;
    room.tv.wobble = 1; A.crtOn();
    $('strip').classList.add('show'); setTimeout(() => $('strip').classList.remove('show'), 11000);
    setTimeout(() => { if (G.state === 'playing') hint('<i>“Christmas Eve. Just me, my Royal Entertainment System… and absolutely no mice.”</i>', 5); }, 600);
  }

  function pause() {
    if (G.state !== 'playing') return;
    G.state = 'paused';
    G.keys.clear(); G.fireHeld = false; G.rightHeld = false;
    document.body.classList.remove('playing');
    showScreen('pause');
    A.suspend();
  }
  function resume() {
    if (G.state !== 'paused') return;
    hideScreens();
    G.state = 'playing';
    document.body.classList.add('playing');
    A.resume();
    last = performance.now();
    lockPointer();
  }

  function togglePower() {
    if (G.state !== 'playing' || hands.busy) return;
    const off = G.power !== 'off';
    hands.startReach(room.powerBtnWorld, () => {
      A.click(room.powerBtnWorld); G.btnPressT = 0.22;
      if (off) {
        G.power = 'off'; G.offT = 0; market.bootT = -1;
        room.powerOff(); A.crtOff(); A.setTvPower(false);
      } else {
        G.power = 'booting'; G.bootT = 0; market.bootT = 0;
        room.powerOn(); A.crtOn(); A.setTvPower(true);
        G.lookToggle = false;
      }
    });
  }

  function startJumpscare() {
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
    G.state = 'tvdefeat'; G.endT = 0;
    market.msg('TALKED TO DEATH', 6, '#ff4d5e');
    market.msg('"...and THAT is why tinsel matters."', 6, '#ffffff');
    A.sadTrombone();
    subtitle('[Lord Al slumps in his throne, defeated by small talk]', 4);
  }

  function winGame() {
    if (G.state !== 'playing') return;
    G.state = 'winning'; G.endT = 0;
    market.msg('YOU ESCAPED!', 8, '#7dff9a');
    market.msg('TIME ' + U.fmtTime(market.stats.time), 8, '#ffffff');
    A.fanfare();
    hands.cheer = 1;
    setTimeout(() => subtitle('[Somewhere down the corridor, a mouse sighs.]', 4), 2200);
    const t = Math.round(market.stats.time);
    if (!U.settings.bestEscape || t < U.settings.bestEscape) { U.settings.bestEscape = t; U.saveSettings(); }
  }

  function statsLine() {
    const s = market.stats;
    const obj = G.mode === 'escape' ? `Gingerbread ${s.collected} / ${s.total}` : `Reached wave ${Math.max(1, s.wave)}`;
    return `${obj} · Trees felled ${s.felled} · Survived ${U.fmtTime(G.playTime)} · Hid from the mouse ${mouse.hidden}×`;
  }

  function lose(cause) {
    G.state = 'lose';
    hands.setVisible(false);
    if (document.pointerLockElement) document.exitPointerLock();
    document.body.classList.remove('playing');
    A.stopHospital();
    $('cause').innerHTML = cause === 'plague'
      ? 'Cause of Death: <b>Black Plague (Mouse Spit)</b>'
      : 'Cause of Death: <b>Terminal Small Talk (Christmas Trees)</b>';
    $('loseStats').textContent = statsLine();
    if (G.mode === 'endless') saveEndless();
    clearText(); Spit.clear();
    showScreen('lose');
  }
  function showWin() {
    G.state = 'win';
    hands.cheer = 0;
    if (document.pointerLockElement) document.exitPointerLock();
    document.body.classList.remove('playing');
    $('winStats').textContent = `Escape time ${U.fmtTime(market.stats.time)} · Trees felled ${market.stats.felled} · Hid from the mouse ${mouse.hidden}× · Best ${U.fmtTime(U.settings.bestEscape)}`;
    clearText();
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

  // Menu: a slow over-the-shoulder drift behind the throne, the telly glowing
  // right of centre (the menu column sits over the dark left side)
  const INTRO_VIA = new THREE.Vector3(-0.85, 1.62, -0.3);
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
      G.look.yaw = U.clamp(G.look.yaw + G.dx * sens, -1.9, 0.9);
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

  /* ======================= UPDATE ======================= */
  const ZERO = { mx: 0, mz: 0, dx: 0, dy: 0, fire: false, interact: false, reload: false, sprint: false };
  function gameInput() {
    const k = G.keys;
    const playable = G.state === 'playing' && G.power === 'on' && G.view === 'tv' && !hands.busy && !G.awaitingLock;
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
    const st = G.state;
    if (st === 'paused' || st === 'loading') { G.dx = G.dy = 0; return; }

    // ---- views
    G.view = (G.power === 'off' || G.lookToggle || G.rightHeld) ? 'away' : 'tv';

    // ---- market (the game in the telly)
    const inp = gameInput();
    if (st === 'menu') market.update(dt, ZERO, true);
    else if (st === 'playing' || st === 'tvdefeat' || st === 'winning' || st === 'intro' || st === 'jumpscare') {
      if (G.power !== 'off') {
        const active = (st === 'playing' && G.power === 'on' && !G.awaitingLock) || st === 'tvdefeat';
        market.update(dt, active ? inp : ZERO, active);
      }
    }
    if (G.power === 'booting' && st === 'playing') {
      G.bootT += dt; market.bootT = G.bootT;
      if (G.bootT > 1.5) { G.power = 'on'; market.bootT = -1; market.hudDirty = true; }
    }
    G.interactPressed = false; G.reloadPressed = false;

    // ---- room camera
    if (st === 'menu') menuCamera(G.time);
    else if (st === 'intro') {
      G.introT += dt;
      const k = U.easeInOut(U.clamp(G.introT / 1.9, 0, 1));
      const c = room.camera;
      // quadratic Bézier that swings out to the left of the throne and round
      // in front of His Lordship's face, instead of flying through his robes
      const a = G.introFrom.pos, b = INTRO_VIA, e = POSE.tv.pos, ik = 1 - k;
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
        G.state = 'hospital'; hospital.start(); Spit.clear();
        fade(0, 1.6);
      }
    } else if (st === 'hospital') {
      hospital.update(dt);
    }

    // ---- hands
    if (hands.visible) {
      const tvPlay = st === 'playing' && G.view === 'tv' && G.power === 'on';
      hands.glow = Math.max(room.tvBright * room.tv.flicker, room.corridor * 0.25, room.doorBurst);
      hands.update(dt, tvPlay ? { mx: inp.mx, mz: inp.mz, dx: G.dx, dy: G.dy } : ZERO);
    }

    // ---- the mouse
    const mouseActive = (st === 'playing' && !G.awaitingLock) || st === 'jumpscare';
    if (st !== 'menu') {
      if (G.mode === 'escape') mouse.difficulty = U.clamp(market.stats.time / 360 + market.stats.collected / 16, 0, 1);
      else mouse.difficulty = U.clamp((market.stats.wave - 1) / 8, 0, 1);
      mouse.update(dt, { tvLit: G.power !== 'off', active: mouseActive });
    }
    room.tv.static = mouse.staticAmount;
    A.setStatic(room.tv.static); A.setWobble(room.tv.static * 1.4);
    A.updateBody(dt, mouse.fear, st === 'playing');
    if (G.power === 'off' && st === 'playing') {
      G.offT += dt;
      if (G.offT > 10 && mouse.state === 'idle' && !G.hints.quiet) { G.hints.quiet = true; hint('<i>“It\'s quiet now…”</i> — press <b>F</b> to switch the telly back on', 5); }
    }
    // power button press animation
    G.btnPressT = Math.max(0, G.btnPressT - dt);
    room.powerBtn.position.y = 0.1 - (G.btnPressT > 0 ? 0.007 : 0);

    room.update(dt);

    // grandfather clock ticks (louder in the dark)
    G.tickT -= dt;
    if (G.tickT <= 0 && A.ready && (st === 'playing' || st === 'menu')) { A.tick(room.clockPos); G.tickT = 1; }

    // listener follows Lord Al's head
    if (A.ready && st !== 'hospital') {
      const c = room.camera;
      A.setListener(c.getWorldPosition(_t), c.getWorldDirection(_d), c.up);
    }
    A.update(dt);

    // screen fx
    G.flash = Math.max(0, G.flash - dt * 1.6);
    $('flash').style.opacity = G.flash.toFixed(3);
    const vg = st === 'playing' || st === 'jumpscare' ? mouse.fear : 0;
    if (Math.abs(vg - (G.lastVg || 0)) > 0.04) {
      G.lastVg = vg;
      $('vignette').style.background = `radial-gradient(ellipse at center, rgba(0,0,0,0) ${50 - vg * 22}%, rgba(${Math.round(vg * 30)},0,0,${0.72 + vg * 0.2}) 100%)`;
    }
    Spit.update(dt);
    G.dx = 0; G.dy = 0;
  }

  /* ======================= RENDER ======================= */
  function render() {
    if (G.state === 'hospital') { hospital.render(renderer); return; }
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

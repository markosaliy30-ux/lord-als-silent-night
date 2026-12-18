/* =====================================================================
   touch.js — phone / tablet controls for Clone Wars: School Escape.

   A semi-transparent landscape overlay:
     • left thumb   — floating virtual joystick (360° movement, analogue)
     • right thumb  — drag anywhere on the open right side to look around
     • thumb arc    — Interact (E), Sprint (hold or tap-to-toggle), Torch
                      (Survivors) / Grab (Killer), Ability (Q) with its
                      30 s cooldown ring
     • spectating   — ◀ / ▶ to switch who you watch; intro — Skip (host)
     • top-right    — pause
   Every finger is tracked on its own by Touch.identifier, so walking,
   looking and tapping a button all work at the same time.

   Controls setting (U.settings.controls): 'auto' | 'touch' | 'keys'.
   Auto uses touch when the device's main pointer is a finger, and also
   flips live: a real touch switches to touch, WASD switches back
   (so touchscreen laptops / Chromebooks keep mouse + pointer lock).
   main.js reads Touch.on / move / sprint / takeLook() and drives the
   buttons' state each frame with Touch.sync(info) from School.touchInfo().
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U;
  const $ = (id) => document.getElementById(id);

  const capable = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
  const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const fine = !!(window.matchMedia && window.matchMedia('(any-pointer: fine)').matches);

  const STICK_R = 56;          // joystick travel radius (px)
  const DEAD = 0.12;           // joystick dead zone
  const LOOK_K = 1.7;          // touch px → the same units as mouse movement

  if (U.settings.controls !== 'touch' && U.settings.controls !== 'keys') U.settings.controls = 'auto';
  if (U.settings.touchLook == null) U.settings.touchLook = 1.0;
  if (U.settings.sprintMode !== 'toggle') U.settings.sprintMode = 'hold';
  // phones & tablets start on the lighter school graphics unless the player picked
  if (capable && coarse && !U.settings.schoolGfx) U.settings.schoolGfx = 'balanced';

  const T = {
    capable,
    on: false,
    move: { x: 0, y: 0 },     // x = strafe right, y = forward (−1..1)
    sprint: false,
    lastTouch: !fine && capable,   // auto mode: was the last real input a finger?
    h: null,                  // handlers from main.js
    info: null,
  };
  let look = { dx: 0, dy: 0 };
  let stick = null;           // { id, ox, oy }
  let lookId = null, lookX = 0, lookY = 0;
  let sprintHeld = null, sprintLatch = false;
  let root, stickEl, knobEl, btns = {};
  let shown = false;

  /** which mode is live right now */
  function decide() {
    const m = U.settings.controls;
    const on = m === 'touch' ? true : m === 'keys' ? false : T.lastTouch;
    if (on !== T.on) {
      T.on = on;
      document.body.classList.toggle('touch', on);
      if (!on) release();
      if (T.h && T.h.changed) T.h.changed(on);
      if (T.h) syncButtons();
    }
  }
  T.setMode = (m) => {
    U.settings.controls = m === 'touch' || m === 'keys' ? m : 'auto';
    U.saveSettings();
    if (U.settings.controls === 'auto') T.lastTouch = !fine && capable || T.lastTouch && capable;
    decide(); syncButtons();
  };
  T.takeLook = () => { const o = look; look = { dx: 0, dy: 0 }; return o; };

  function release() {
    stick = null; lookId = null; sprintHeld = null; sprintLatch = false;
    T.move.x = T.move.y = 0; T.sprint = false; look.dx = look.dy = 0;
    if (knobEl) { knobEl.style.transform = ''; stickEl.classList.remove('live'); stickEl.style.left = ''; stickEl.style.top = ''; }
    if (btns.sprint) btns.sprint.classList.remove('down', 'latched');
  }

  /* ---------------- DOM ---------------- */
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; }
  function build() {
    root = el('div', ''); root.id = 'touchUI';
    root.setAttribute('aria-hidden', 'true');
    stickEl = el('div', 'tc-stick'); knobEl = el('div', 'tc-knob'); stickEl.appendChild(knobEl);
    root.appendChild(stickEl);
    const add = (key, cls, html, label) => { const b = el('button', 'tc-btn ' + cls, html); b.type = 'button'; b.setAttribute('aria-label', label); b.dataset.k = key; root.appendChild(b); btns[key] = b; return b; };
    add('use', 'tc-use', '<b>E</b><span>USE</span>', 'Interact');
    add('sprint', 'tc-sprint', '<b>»</b><span>SPRINT</span>', 'Sprint');
    add('flash', 'tc-flash', '<b>◐</b><span>TORCH</span>', 'Torch on/off');
    add('grab', 'tc-grab', '<b>✊</b><span>GRAB</span>', 'Grab');
    add('abil', 'tc-abil', '<b>Q</b><span class="nm">ABILITY</span><i>READY</i>', 'Ability');
    add('pause', 'tc-pause', '<span></span><span></span>', 'Pause');
    add('prev', 'tc-spec tc-prev', '◀', 'Watch the previous player');
    add('next', 'tc-spec tc-next', '▶', 'Watch the next player');
    add('skip', 'tc-skip', 'SKIP INTRO ▸', 'Skip the intro');
    document.body.appendChild(root);

    // the rotate-your-phone prompt
    const rot = el('div', ''); rot.id = 'rotateMsg';
    rot.innerHTML = '<div class="rot-in"><div class="rot-phone"></div><p>Rotate your phone to <b>landscape</b></p><p class="small">Clone Wars is played sideways: left thumb walks, right thumb looks.</p><button type="button" class="rot-ok">Continue anyway</button></div>';
    rot.querySelector('.rot-ok').addEventListener('click', () => document.body.classList.add('portraitOK'));
    document.body.appendChild(rot);

    // ---- buttons: each finger on a button belongs to that button
    for (const k in btns) {
      const b = btns[k];
      const down = (id) => press(k, true, id);
      const up = (id) => press(k, false, id);
      b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); noteTouch(); for (const t of e.changedTouches) down(t.identifier); }, { passive: false });
      b.addEventListener('touchend', (e) => { e.preventDefault(); e.stopPropagation(); for (const t of e.changedTouches) up(t.identifier); }, { passive: false });
      b.addEventListener('touchcancel', (e) => { for (const t of e.changedTouches) up(t.identifier); });
      b.addEventListener('touchmove', (e) => { e.preventDefault(); e.stopPropagation(); }, { passive: false });
      // a mouse works too (Touch mode forced on a laptop)
      b.addEventListener('mousedown', (e) => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); down('m'); });
      b.addEventListener('mouseup', (e) => { e.stopPropagation(); up('m'); });
      b.addEventListener('mouseleave', () => { if (k === 'sprint' && sprintHeld === 'm') up('m'); });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    // ---- the open screen: left = joystick, right = look
    root.addEventListener('touchstart', (e) => {
      e.preventDefault(); noteTouch();
      for (const t of e.changedTouches) startPad(t.identifier, t.clientX, t.clientY);
    }, { passive: false });
    root.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) movePad(t.identifier, t.clientX, t.clientY);
    }, { passive: false });
    const end = (e) => { for (const t of e.changedTouches) endPad(t.identifier); };
    root.addEventListener('touchend', (e) => { e.preventDefault(); end(e); }, { passive: false });
    root.addEventListener('touchcancel', end);
    root.addEventListener('mousedown', (e) => { if (e.button === 0) { e.preventDefault(); startPad('m', e.clientX, e.clientY); } });
    window.addEventListener('mousemove', (e) => { if (stick && stick.id === 'm' || lookId === 'm') movePad('m', e.clientX, e.clientY); });
    window.addEventListener('mouseup', () => endPad('m'));
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  function noteTouch() {
    if (!T.lastTouch) { T.lastTouch = true; decide(); }
  }

  function startPad(id, x, y) {
    if (!shown) return;
    const w = innerWidth, h = innerHeight;
    if (x < w * 0.42 && y > h * 0.22 && !stick && T.info && T.info.mode === 'play') {
      // floating stick: it appears under the thumb (kept clear of the screen edges)
      const ox = U.clamp(x, STICK_R + 14, w * 0.42), oy = U.clamp(y, STICK_R + 14, h - STICK_R - 14);
      stick = { id, ox, oy };
      stickEl.classList.add('live');
      stickEl.style.left = ox + 'px'; stickEl.style.top = oy + 'px';
      movePad(id, x, y);
    } else if (lookId === null && x >= w * 0.42) {
      lookId = id; lookX = x; lookY = y;
    } else if (lookId === null && stick) {
      // a second finger on the left while walking: let it look as well
      lookId = id; lookX = x; lookY = y;
    }
  }
  function movePad(id, x, y) {
    if (stick && stick.id === id) {
      let dx = x - stick.ox, dy = y - stick.oy;
      const l = Math.hypot(dx, dy);
      if (l > STICK_R) { dx *= STICK_R / l; dy *= STICK_R / l; }
      knobEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
      let mx = dx / STICK_R, my = -dy / STICK_R;
      const m = Math.hypot(mx, my);
      if (m < DEAD) { mx = my = 0; } else { const k = (m - DEAD) / (1 - DEAD) / m; mx *= k; my *= k; }
      T.move.x = mx; T.move.y = my;
    } else if (lookId === id) {
      const k = LOOK_K * (U.settings.touchLook || 1);
      look.dx += (x - lookX) * k; look.dy += (y - lookY) * k;
      lookX = x; lookY = y;
    }
  }
  function endPad(id) {
    if (stick && stick.id === id) {
      stick = null; T.move.x = T.move.y = 0;
      knobEl.style.transform = ''; stickEl.classList.remove('live'); stickEl.style.left = ''; stickEl.style.top = '';
      if (sprintLatch) { sprintLatch = false; btns.sprint.classList.remove('latched'); }   // toggle-sprint ends when you stop
    }
    if (lookId === id) lookId = null;
  }

  function press(k, down, id) {
    if (!T.h) return;
    if (k === 'sprint') {
      if (U.settings.sprintMode === 'toggle') {
        if (down) { sprintLatch = !sprintLatch; btns.sprint.classList.toggle('latched', sprintLatch); }
      } else if (down) { sprintHeld = id; btns.sprint.classList.add('down'); }
      else if (sprintHeld === id) { sprintHeld = null; btns.sprint.classList.remove('down'); }
      return;
    }
    if (!down) { btns[k].classList.remove('down'); return; }
    btns[k].classList.add('down');
    if (navigator.vibrate && k !== 'pause') { try { navigator.vibrate(12); } catch (e) { /* ignore */ } }
    T.h.act(k);
  }

  /** Per frame from main.js. info = School.touchInfo() or null when the overlay shouldn't show. */
  T.sync = (info) => {
    T.info = info;
    const show = T.on && !!info;
    if (show !== shown) {
      shown = show;
      root.classList.toggle('on', show);
      if (!show) release();
    }
    if (!show) return;
    if (info.mode !== 'play' && (stick || T.sprint)) { const l = lookId; release(); lookId = l; }
    root.dataset.mode = info.mode;
    root.dataset.role = info.role;
    T.sprint = info.mode === 'play' && (sprintHeld !== null || sprintLatch);
    btns.use.classList.toggle('ready', !!info.ready);
    btns.flash.classList.toggle('lit', !!info.flash);
    btns.skip.classList.toggle('hide', !info.skip);
    const a = btns.abil;
    const cd = info.abilMax > 0 ? U.clamp(info.abilT / info.abilMax, 0, 1) : 0;
    a.style.setProperty('--cd', cd.toFixed(3));
    a.classList.toggle('cool', info.abilT > 0);
    const nm = a.querySelector('.nm'), t = a.querySelector('i');
    if (nm.textContent !== info.abilName) nm.textContent = info.abilName;
    const tt = info.abilT > 0 ? Math.ceil(info.abilT) + 's' : 'READY';
    if (t.textContent !== tt) t.textContent = tt;
    btns.sprint.classList.toggle('tired', !!info.exhausted);
  };

  /* keep the Controls / sprint buttons in every menu in step */
  function syncButtons() {
    document.querySelectorAll('[data-ctl]').forEach((b) => b.classList.toggle('on', b.dataset.ctl === U.settings.controls));
    document.querySelectorAll('[data-spm]').forEach((b) => b.classList.toggle('on', b.dataset.spm === U.settings.sprintMode));
    const s = $('setTouchLook'); if (s) s.value = Math.round((U.settings.touchLook || 1) * 100);
    const n = $('ctlNow'); if (n) n.textContent = T.on ? 'touch controls on' : 'keyboard & mouse';
  }
  T.syncButtons = syncButtons;

  /** main.js calls this once the DOM is ready. h = { act(name), changed(on) } */
  T.init = (h) => {
    T.h = h;
    build();
    document.documentElement.classList.toggle('touchdev', capable);
    document.querySelectorAll('[data-ctl]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); b.blur(); T.setMode(b.dataset.ctl); }));
    document.querySelectorAll('[data-spm]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); b.blur();
      U.settings.sprintMode = b.dataset.spm === 'toggle' ? 'toggle' : 'hold'; U.saveSettings(); release(); syncButtons();
    }));
    const s = $('setTouchLook');
    if (s) s.addEventListener('input', (e) => { U.settings.touchLook = e.target.value / 100; U.saveSettings(); });
    // auto mode follows the hardware actually in use
    window.addEventListener('touchstart', () => { if (capable) noteTouch(); }, { passive: true, capture: true });
    window.addEventListener('keydown', (e) => {
      if (T.lastTouch && /^(Key[WASD]|Arrow)/.test(e.code)) { T.lastTouch = false; decide(); syncButtons(); }
    }, true);
    decide(); syncButtons();
    document.body.classList.toggle('touch', T.on);
  };

  LA.Touch = T;
})(window.LA);

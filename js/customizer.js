/* =====================================================================
   customizer.js — the "Customize Lord Al" panel.
   Name, robe colour, crown/hat, trim, signet ring/accessory and 4 quick
   presets, with a live rotating 3D preview (drag to spin). The preview
   uses its own small WebGL canvas that only renders while the panel is
   open. Saving stores the look in localStorage and emits 'look:changed'
   (main.js applies it to the sofa avatar, first-person sleeves, the in-TV
   hands and — in multiplayer — everyone else's view of you).
   ===================================================================== */
(function (LA) {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const Look = LA.Look;

  const C = (LA.Customizer = {
    open: false, draft: null,

    init() {
      if (this.ready) return; this.ready = true;
      const chips = (el, list, key, swatch) => {
        el.innerHTML = '';
        for (const o of list) {
          const b = document.createElement('button');
          b.type = 'button'; b.dataset.id = o.id; b.title = o.name;
          if (swatch) { b.className = 'swatch'; b.style.background = o.hex; b.setAttribute('aria-label', o.name); }
          else { b.className = 'chip'; b.textContent = o.name; if (o.hex) { const d = document.createElement('i'); d.style.background = o.hex; b.prepend(d); } }
          b.addEventListener('click', (e) => { e.stopPropagation(); this.draft[key] = o.id; this.refresh(); });
          el.appendChild(b);
        }
      };
      chips($('custRobe'), Look.ROBES, 'robe', true);
      chips($('custCrown'), Look.CROWNS, 'crown');
      chips($('custTrim'), Look.TRIMS, 'trim');
      chips($('custRing'), Look.RINGS, 'ring');
      const pre = $('custPresets'); pre.innerHTML = '';
      for (const p of Look.PRESETS) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'chip preset'; b.textContent = p.name;
        const d = document.createElement('i'); d.style.background = Look.robeHex(p); b.prepend(d);
        b.addEventListener('click', (e) => { e.stopPropagation(); Object.assign(this.draft, { robe: p.robe, crown: p.crown, trim: p.trim, ring: p.ring }); this.refresh(); });
        pre.appendChild(b);
      }
      $('custName').addEventListener('input', (e) => { this.draft.name = e.target.value; this.refresh(true); });
      $('custName').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') this.save(); });
      $('custSave').addEventListener('click', (e) => { e.stopPropagation(); this.save(); });
      $('custCancel').addEventListener('click', (e) => { e.stopPropagation(); this.close(); });
      // drag to spin the preview
      const cv = $('custCanvas');
      cv.addEventListener('pointerdown', (e) => { this.drag = e.clientX; this.spin = 0; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', (e) => { if (this.drag == null) return; this.yaw += (e.clientX - this.drag) * 0.012; this.drag = e.clientX; });
      cv.addEventListener('pointerup', () => { this.drag = null; this.spin = 0.6; });
      cv.addEventListener('pointercancel', () => { this.drag = null; this.spin = 0.6; });
      this.yaw = 0.5; this.spin = 0.6;
    },

    buildPreview() {
      if (this.renderer || this.failed) return;
      try {
        const cv = $('custCanvas');
        this.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.2;
        const s = (this.scene = new THREE.Scene());
        this.camera = new THREE.PerspectiveCamera(32, 0.8, 0.1, 20);
        this.camera.position.set(0, 1.35, 4.3); this.camera.lookAt(0, 1.02, 0);
        s.add(new THREE.HemisphereLight(0xffe8d0, 0x302030, 1.1));
        const key = new THREE.DirectionalLight(0xffd8a8, 2.2); key.position.set(2, 3, 3); s.add(key);
        const rim = new THREE.DirectionalLight(0x8090ff, 1.4); rim.position.set(-2.5, 2, -2.5); s.add(rim);
        const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.12, 32), new THREE.MeshStandardMaterial({ map: LA.Tex.velvet('#3a0a12'), roughness: 0.9 }));
        plinth.position.y = -0.06; s.add(plinth);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.02, 6, 48), new THREE.MeshStandardMaterial({ color: 0xd9b04a, metalness: 0.9, roughness: 0.3 }));
        ring.rotation.x = Math.PI / 2; ring.position.y = 0.005; s.add(ring);
        this.turn = new THREE.Group(); s.add(this.turn);
      } catch (e) {
        console.warn('Customizer preview unavailable', e);
        this.failed = true; this.renderer = null;
        $('custCanvas').classList.add('off');
      }
    },

    show() {
      this.init();
      this.draft = Object.assign({}, Look.current);
      $('custName').value = this.draft.name;
      this.open = true;
      this.buildPreview();
      this.resize();
      this.lastLook = null;
      this.refresh();
      setTimeout(() => { try { $('custName').focus(); } catch (e) { /* */ } }, 60);
    },

    refresh(nameOnly) {
      const d = this.draft;
      const mark = (id, val) => { for (const b of $(id).children) b.classList.toggle('on', b.dataset.id === val); };
      mark('custRobe', d.robe); mark('custCrown', d.crown); mark('custTrim', d.trim); mark('custRing', d.ring);
      for (const b of $('custPresets').children) {
        const p = Look.PRESETS.find((q) => q.name === b.textContent);
        b.classList.toggle('on', !!p && p.robe === d.robe && p.crown === d.crown && p.trim === d.trim && p.ring === d.ring);
      }
      $('custLabel').textContent = Look.cleanName(d.name);
      if (nameOnly || !this.renderer) return;
      const key = [d.robe, d.crown, d.trim, d.ring].join('|');
      if (key === this.lastLook) return;
      this.lastLook = key;
      if (this.parts) LA.Avatar.dispose(this.parts);
      this.parts = LA.Avatar.build(d, { pose: 'stand' });
      this.parts.arms[0].rotation.z = -0.18; this.parts.arms[1].rotation.z = 0.18;
      this.turn.add(this.parts.group);
    },

    resize() {
      if (!this.renderer) return;
      const cv = $('custCanvas'), w = cv.clientWidth || 300, h = cv.clientHeight || 380;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    },

    update(dt) {
      if (!this.open || !this.renderer) return;
      this.yaw += this.spin * dt;
      this.turn.rotation.y = this.yaw + Math.PI;
      if (this.parts) this.parts.head.rotation.y = Math.sin(performance.now() / 900) * 0.25;
      const cv = $('custCanvas');
      if (cv.clientWidth && Math.abs(cv.clientWidth * (this.renderer.getPixelRatio()) - cv.width) > 2) this.resize();
      this.renderer.render(this.scene, this.camera);
    },

    save() {
      const look = Look.sanitize(this.draft);
      Look.current = look; Look.save(look);
      this.open = false;
      LA.emit('look:changed', look);
      LA.emit('custom:close');
    },
    close() { this.open = false; LA.emit('custom:close'); },
  });
  void C;
})(window.LA);

/* =====================================================================
   hands.js — Lord Al's first-person hands holding a jewelled controller.
   Everything here is parented to the room camera. The controller tilts,
   the sticks follow WASD/mouse, the thumbs move between stick and gems,
   the index finger pulls R2 when firing, and the right hand can leave the
   controller to reach out and press the console's power button.
   Regal details: crimson velvet sleeves, ermine cuffs, a gold thumb-ring
   (a ruby signet) and a sapphire ring on the left hand.
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, T = LA.Tex;
  const Z = new THREE.Vector3(0, 0, -1), Y = new THREE.Vector3(0, 1, 0);
  const tv1 = new THREE.Vector3(), tv2 = new THREE.Vector3(), tv3 = new THREE.Vector3(), tq = new THREE.Quaternion();
  const tm = new THREE.Matrix4(), ORIGIN = new THREE.Vector3();
  // the extended index fingertip, in hand-local units (used to land it on the power button)
  const FINGERTIP = new THREE.Vector3(0.017, -0.002, -0.078);

  class Hands {
    constructor(camera) {
      this.camera = camera;
      this.root = new THREE.Group();
      camera.add(this.root);
      this.mats = {
        skin: new THREE.MeshStandardMaterial({ color: 0xe6b89c, roughness: 0.7 }),
        sleeve: new THREE.MeshStandardMaterial({ map: T.velvet('#7a0f1e'), roughness: 0.9 }),
        ermine: new THREE.MeshStandardMaterial({ map: T.ermine(), roughness: 1 }),
        gold: new THREE.MeshStandardMaterial({ color: 0xd8b04a, roughness: 0.25, metalness: 1 }),
        body: new THREE.MeshStandardMaterial({ color: 0x5a2380, roughness: 0.35, metalness: 0.1 }), // royal purple
        black: new THREE.MeshStandardMaterial({ color: 0x111014, roughness: 0.5 }),
      };
      this.gem = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.15, metalness: 0.2, emissive: c, emissiveIntensity: 0.25 });
      this.buildController();
      this.left = this.buildHand(-1);
      this.right = this.buildHand(1);
      this.state = {
        lx: 0, ly: 0, rx: 0, ry: 0, trig: 0, press: 0, pressBtn: 'A', pressT: 0,
        tiltX: 0, tiltZ: 0, tiltY: 0, shake: 0, lower: 0,
      };
      this.reach = null; // {t, target, onPress, pressed}
      this.visible = true;
      this.glow = 1; // how much telly light falls on the hands (0 = pitch dark)
      this.glowMats = [this.mats.skin, this.mats.sleeve, this.mats.ermine, this.mats.body];
      // fake screen bounce light: each material glows faintly in its own colour, cooled by the CRT
      const cool = new THREE.Color(0.8, 0.88, 1.0);
      for (const mm of this.glowMats) {
        if (mm.map) { mm.emissiveMap = mm.map; mm.emissive = cool.clone().multiplyScalar(0.8); }
        else mm.emissive = mm.color.clone().multiply(cool);
      }
    }

    /* ---------- the controller ---------- */
    buildController() {
      const c = new THREE.Group();
      const m = this.mats;
      const parts = [];
      const box = new THREE.BoxGeometry(1, 1, 1);
      const P = (geo, mat, col) => parts.push({ geo, matrix: mat, color: new THREE.Color(col) });
      P(box, U.mat(0, 0, 0, 0, 0, 0, 0.15, 0.03, 0.07), 0x3b1452);
      P(new THREE.CapsuleGeometry(0.024, 0.05, 4, 10), U.mat(0.058, -0.008, 0.034, Math.PI / 2 + 0.25, 0, -0.25), 0x3b1452);
      P(new THREE.CapsuleGeometry(0.024, 0.05, 4, 10), U.mat(-0.058, -0.008, 0.034, Math.PI / 2 + 0.25, 0, 0.25), 0x3b1452);
      P(box, U.mat(0, 0.0155, 0, 0, 0, 0, 0.152, 0.004, 0.072), 0xd8b04a);
      P(new THREE.ConeGeometry(0.008, 0.012, 4), U.mat(0, 0.022, 0.0), 0xd8b04a);
      P(box, U.mat(-0.026, 0.018, 0.018, 0, 0, 0, 0.026, 0.006, 0.008), 0xd8b04a);
      P(box, U.mat(-0.026, 0.018, 0.018, 0, 0, 0, 0.008, 0.006, 0.026), 0xd8b04a);
      const geo = U.mergeGeos(parts, true);
      const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.15 }));
      c.add(body);
      // sticks
      const stick = (x, z) => {
        const g = new THREE.Group(); g.position.set(x, 0.016, z);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.006, 0.012, 8), m.gold); post.position.y = 0.006; g.add(post);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0105, 0.006, 14), m.black); cap.position.y = 0.014; g.add(cap);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0112, 0.0015, 4, 14), m.gold); rim.rotation.x = Math.PI / 2; rim.position.y = 0.017; g.add(rim);
        c.add(g); return { g, cap };
      };
      this.lStick = stick(-0.05, -0.01);
      this.rStick = stick(0.026, 0.018);
      // face buttons — four royal gems
      this.btn = {};
      const gems = { A: [0.05, 0.012, 0x10a040], B: [0.062, 0, 0xc0101e], X: [0.038, 0, 0x1040d0], Y: [0.05, -0.012, 0xe0b020] };
      for (const k in gems) {
        const [x, z, col] = gems[k];
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 10, 6), this.gem(col));
        b.scale.y = 0.6; b.position.set(x, 0.018, z - 0.008); c.add(b);
        this.btn[k] = { mesh: b, y: 0.018 };
      }
      // triggers
      const trig = (sx) => {
        const piv = new THREE.Group(); piv.position.set(sx * 0.05, 0.008, -0.035);
        const t = new THREE.Mesh(box, m.gold); t.scale.set(0.034, 0.014, 0.024); t.position.set(0, -0.004, -0.01); piv.add(t);
        c.add(piv); return piv;
      };
      this.L2 = trig(-1); this.R2 = trig(1);
      // cord dangling to the console
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.004, -0.036), new THREE.Vector3(0, -0.01, -0.08), new THREE.Vector3(0.02, -0.08, -0.1), new THREE.Vector3(0.05, -0.3, -0.04)]);
      c.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.0035, 5), m.black));
      c.scale.setScalar(1.3);
      this.controller = c;
      this.root.add(c);
      this.restPos = new THREE.Vector3(0, -0.215, -0.43);
      this.restRot = new THREE.Euler(0.95, 0, 0);
      c.position.copy(this.restPos); c.rotation.copy(this.restRot);
    }

    /* ---------- a royal hand ---------- */
    buildHand(side) {
      const m = this.mats;
      const h = { side, group: new THREE.Group() };
      const g = h.group;
      // palm (blobby mitten)
      const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 9), m.skin);
      palm.scale.set(0.03, 0.019, 0.04); g.add(palm);
      // fingers
      h.fingers = [];
      const xs = [-0.017, -0.0055, 0.006, 0.0175];
      xs.forEach((x, i) => {
        const piv = new THREE.Group(); piv.position.set(x * -side, -0.002, -0.032);
        const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, i === 0 ? 0.034 : 0.03, 3, 8), m.skin);
        f.rotation.x = -Math.PI / 2; f.position.z = -0.02; piv.add(f);
        g.add(piv); h.fingers.push(piv);
      });
      h.index = h.fingers[0];
      // sapphire ring on the left index finger
      if (side < 0) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0085, 0.0022, 6, 12), m.gold);
        ring.position.z = -0.012; h.index.add(ring);
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.004), this.gem(0x1040d0)); gem.position.set(0, 0.009, -0.012); h.index.add(gem);
      }
      // thumb (aimed at its target every frame)
      h.thumbPiv = new THREE.Group(); h.thumbPiv.position.set(0.02 * -side, 0.008, 0.012); g.add(h.thumbPiv);
      h.thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.03, 3, 8), m.skin);
      h.thumb.rotation.x = -Math.PI / 2; h.thumb.position.z = -0.022; h.thumbPiv.add(h.thumb);
      if (side > 0) {
        // the signet thumb-ring
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0108, 0.0028, 6, 14), m.gold);
        ring.position.z = -0.012; h.thumbPiv.add(ring);
        const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.003, 8), this.gem(0xc0101e));
        seal.position.set(0, 0.012, -0.012); h.thumbPiv.add(seal);
        this.seal = seal;
      }
      // ermine cuff + gold trim at the wrist
      h.cuff = new THREE.Group(); h.cuff.position.set(0.004 * side, -0.004, 0.045); g.add(h.cuff);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.034, 0.032, 14), m.ermine); cuff.rotation.x = Math.PI / 2; h.cuff.add(cuff);
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.0035, 5, 16), m.gold); trim.position.z = -0.017; h.cuff.add(trim);
      // the velvet sleeve runs from the wrist to the shoulder (updated per frame)
      const sg = new THREE.CylinderGeometry(0.046, 0.028, 1, 12, 1, true); sg.translate(0, 0.5, 0);
      h.sleeve = new THREE.Mesh(sg, m.sleeve);
      h.sleeve.material.side = THREE.DoubleSide;
      this.root.add(h.sleeve);
      h.shoulder = new THREE.Vector3(0.38 * side, -0.5, 0.06); // camera space, just out of frame
      // rest pose on the grip (controller-local)
      h.restPos = new THREE.Vector3(0.076 * side, -0.006, 0.05);
      h.restQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, 0.25 * -side, -0.55 * side));
      g.position.copy(h.restPos); g.quaternion.copy(h.restQuat);
      this.controller.add(g);
      g.traverse((o) => { o.castShadow = false; });
      return h;
    }

    /* ---------- reaching for the console ---------- */
    startReach(targetWorld, onPress) {
      this.reach = { t: 0, target: targetWorld.clone(), onPress, pressed: false };
    }
    get busy() { return !!this.reach; }

    press(btn = 'A') { const s = this.state; s.pressBtn = btn; s.pressT = 0.18; LA.Audio.padClick(); }
    fire() { this.state.trig = 1; this.state.shake = 1; }

    /**
     * inp: {mx, mz, dx, dy, playing}
     */
    update(dt, inp) {
      const s = this.state, c = this.controller;
      // sticks follow input
      s.lx = U.damp(s.lx, inp.mx || 0, 14, dt); s.ly = U.damp(s.ly, inp.mz || 0, 14, dt);
      s.rx = U.damp(s.rx, U.clamp((inp.dx || 0) * 0.08, -1, 1), 10, dt);
      s.ry = U.damp(s.ry, U.clamp((inp.dy || 0) * 0.08, -1, 1), 10, dt);
      this.lStick.g.rotation.set(-s.ly * 0.38, 0, -s.lx * 0.38);
      this.rStick.g.rotation.set(s.ry * 0.38, 0, -s.rx * 0.38);
      // triggers
      s.trig = Math.max(0, s.trig - dt * 7);
      this.R2.rotation.x = s.trig * 0.45;
      this.L2.rotation.x = (inp.aim ? 0.4 : 0);
      // gem press
      if (s.pressT > 0) s.pressT -= dt;
      for (const k in this.btn) this.btn[k].mesh.position.y = this.btn[k].y - (k === s.pressBtn && s.pressT > 0.04 ? 0.003 : 0);
      // whole controller sways with play
      s.shake = Math.max(0, s.shake - dt * 9);
      s.tiltZ = U.damp(s.tiltZ, -s.lx * 0.1 - s.rx * 0.12, 6, dt);
      s.tiltX = U.damp(s.tiltX, s.ly * 0.05 + s.ry * 0.06, 6, dt);
      s.tiltY = U.damp(s.tiltY, -s.rx * 0.08, 6, dt);
      s.lower = U.damp(s.lower, this.reach ? 1 : 0, 5, dt);
      const breathe = Math.sin(performance.now() / 1000 * 1.4) * 0.003;
      // keep the controller in the lower part of the frame whatever the FOV
      // (zoomed-in telly view vs. wide look-around view)
      this.restPos.y = -Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) * -this.restPos.z * 0.8;
      c.position.set(this.restPos.x - s.lower * 0.03, this.restPos.y + breathe - s.lower * 0.06 + (U.rand(-1, 1) * s.shake * 0.002), this.restPos.z + s.shake * 0.006 + s.lower * 0.03);
      c.rotation.set(this.restRot.x + s.tiltX + s.lower * 0.25, s.tiltY - s.lower * 0.35, s.tiltZ + s.lower * 0.3);
      if (this.cheer) { // victory! controller raised and shaken triumphantly
        const k = Math.abs(Math.sin(performance.now() / 1000 * 9));
        c.position.y += 0.09 + k * 0.025; c.position.z -= 0.04; c.rotation.z += Math.sin(performance.now() / 1000 * 9) * 0.15;
      }
      c.updateMatrixWorld(true);
      // the screen's glow falls on the hands (a cheap emissive tint, so they read in the dark)
      for (const mm of this.glowMats) mm.emissiveIntensity = 0.26 * this.glow;
      for (const k in this.btn) this.btn[k].mesh.material.emissiveIntensity = 0.06 + 0.22 * this.glow;

      // thumbs: left on its stick; right on its stick or a pressed gem
      this.aimThumb(this.left, this.lStick.cap.getWorldPosition(tv1).add(tv2.set(0, 0.0, 0)), 0);
      const rTarget = s.pressT > 0 ? this.btn[s.pressBtn].mesh.getWorldPosition(tv1) : this.rStick.cap.getWorldPosition(tv1);
      if (!this.reach) this.aimThumb(this.right, rTarget, s.pressT > 0.04 ? -0.004 : 0.002);
      // fingers curl around the grips; index rests on the trigger (pulls when firing)
      for (const h of [this.left, this.right]) {
        h.fingers.forEach((f, i) => { f.rotation.x = i === 0 ? -0.5 - (h.side > 0 ? s.trig * 0.5 : 0) : -1.45; });
      }
      this.updateReach(dt);
      for (const h of [this.left, this.right]) this.updateSleeve(h);
    }

    aimThumb(h, targetWorld, lift) {
      h.group.updateMatrixWorld(true);
      const local = h.group.worldToLocal(tv2.copy(targetWorld));
      local.y += lift; // hover above / press into the target
      const dir = local.sub(h.thumbPiv.position);
      const len = dir.length();
      dir.normalize();
      h.thumbPiv.quaternion.setFromUnitVectors(Z, dir);
      h.thumbPiv.scale.set(1, 1, U.clamp(len / 0.042, 0.6, 1.5));
    }

    updateReach(dt) {
      const r = this.reach, h = this.right, c = this.controller;
      if (!r) {
        h.group.position.lerp(h.restPos, 1 - Math.exp(-18 * dt));
        h.group.quaternion.slerp(h.restQuat, 1 - Math.exp(-18 * dt));
        return;
      }
      r.t += dt;
      const t = r.t;
      // timeline (seconds): lift 0–.15, travel .15–.6, press .6–.72, hold .72–.85, return .85–1.3
      const target = c.worldToLocal(tv1.copy(r.target));
      const above = target.clone(); above.y += 0.05 / c.scale.x;
      // Pointing pose, built in world space: the index finger follows the arm
      // (shoulder → button) tipped downward, with the back of the hand facing up,
      // so from Lord Al's eyes you see the hand and finger, not just the cuff.
      const shoulderW = this.root.localToWorld(tv2.copy(h.shoulder));
      const aimW = tv3.copy(r.target).sub(shoulderW).normalize();
      aimW.y -= 0.85; aimW.normalize();
      tm.lookAt(ORIGIN, aimW, Y);
      const pointQ = new THREE.Quaternion().setFromRotationMatrix(tm);
      pointQ.premultiply(c.getWorldQuaternion(tq).invert()); // → controller-local
      const fingertipOffset = FINGERTIP.clone().applyQuaternion(pointQ);
      let pos, quat, ext = 0;
      if (t < 0.15) {
        const k = U.easeOut(t / 0.15);
        pos = h.restPos.clone().add(new THREE.Vector3(0, 0.03 * k, 0.02 * k)); quat = h.restQuat.clone();
      } else if (t < 0.6) {
        const k = U.easeInOut((t - 0.15) / 0.45);
        const from = h.restPos.clone().add(new THREE.Vector3(0, 0.03, 0.02));
        const to = above.clone().sub(fingertipOffset);
        pos = from.lerp(to, k); pos.y += Math.sin(k * Math.PI) * 0.06;
        quat = h.restQuat.clone().slerp(pointQ, k); ext = k;
      } else if (t < 0.85) {
        const k = t < 0.72 ? U.easeIn((t - 0.6) / 0.12) : 1 - U.easeOut((t - 0.72) / 0.13);
        pos = above.clone().lerp(target, k).sub(fingertipOffset); quat = pointQ.clone(); ext = 1;
        if (t >= 0.69 && !r.pressed) { r.pressed = true; if (r.onPress) r.onPress(); }
      } else if (t < 1.3) {
        const k = U.easeInOut((t - 0.85) / 0.45);
        pos = above.clone().sub(fingertipOffset).lerp(h.restPos, k); quat = pointQ.clone().slerp(h.restQuat, k); ext = 1 - k;
      } else {
        this.reach = null; return;
      }
      h.group.position.copy(pos); h.group.quaternion.copy(quat);
      // index extends to point, the other fingers stay curled, thumb tucks in
      h.index.rotation.x = U.lerp(-0.5, 0.05, ext);
      h.thumbPiv.quaternion.setFromEuler(new THREE.Euler(0.3, 0.6 * -h.side, 0));
      h.thumbPiv.scale.set(1, 1, 1);
    }

    /** Velvet sleeve: cylinder from the wrist cuff back to the (off-screen) shoulder. */
    updateSleeve(h) {
      const wrist = h.cuff.getWorldPosition(tv1);
      this.root.worldToLocal(wrist);
      const sh = h.shoulder;
      const dir = tv2.copy(sh).sub(wrist);
      const len = dir.length();
      h.sleeve.position.copy(wrist);
      h.sleeve.quaternion.setFromUnitVectors(Y, dir.normalize());
      h.sleeve.scale.set(1, len, 1);
    }

    setVisible(v) { this.root.visible = v; this.visible = v; }

    /** Dress the first-person sleeves, cuffs and signet in the player's custom look. */
    applyLook(look) {
      const cool = new THREE.Color(0.8, 0.88, 1.0);
      const sl = this.mats.sleeve, tex = T.velvet(LA.Look.robeHex(look));
      sl.map = tex; sl.emissiveMap = tex; sl.needsUpdate = true;
      const cm = this.mats.ermine;
      const tmap = look.trim === 'ermine' ? T.ermine() : look.trim === 'candy' ? T.candy() : null;
      if (tmap) { cm.map = tmap; cm.emissiveMap = tmap; cm.color.setHex(0xffffff); cm.emissive.copy(cool).multiplyScalar(0.8); cm.metalness = 0; cm.roughness = 1; }
      else {
        cm.map = null; cm.emissiveMap = null; cm.color.set(LA.Look.trimHex(look));
        cm.emissive.copy(cm.color).multiply(cool); cm.metalness = look.trim === 'gold' ? 0.9 : 0; cm.roughness = look.trim === 'gold' ? 0.3 : 1;
      }
      cm.needsUpdate = true;
      if (this.seal) { const c = new THREE.Color(LA.Look.ringHex(look)); this.seal.material.color.copy(c); this.seal.material.emissive.copy(c); }
    }
  }

  LA.Hands = Hands;
})(window.LA);

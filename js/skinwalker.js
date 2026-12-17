/* =====================================================================
   skinwalker.js — the SECOND monster: the Skinwalker Christmas Tree.
   Anti-spam penalty. It comes if the console stays OFF for ~11 s after the
   mouse has gone, or if the power is cut more than 3 times when nothing was
   coming (frost & pine needles creep over the bezel after each false alarm).
   A tall, lanky, distorted Christmas tree with twisted wooden limbs and
   glowing eyes climbs OUT OF THE TELLY into the dark room and grabs every
   seated Lord Al one by one (bark-cracking screeches, screen shake), then
   drags them into the TV → they become tree NPCs (cutscenes.js).
   Everything here lives in the room scene; main.js aims the camera.
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U;
  const R = Math.random;
  const SCREEN = new THREE.Vector3(0, 1.2, -1.78);

  class Skinwalker {
    constructor(room) {
      this.room = room;
      this.active = false;
      this.t = 0;
    }

    build() {
      const g = new THREE.Group();
      const bark = new THREE.MeshStandardMaterial({ color: 0x3a2516, roughness: 0.95 });
      const needles = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xd8ff6a });
      const gash = new THREE.MeshBasicMaterial({ color: 0x050302 });
      const tooth = new THREE.MeshStandardMaterial({ color: 0xcdbb8a, roughness: 0.6, emissive: 0x201a08 });
      // ---- ragged, lopsided tiers of needles (vertices jittered so nothing is symmetrical)
      const parts = [];
      const tiers = [[0.85, 1.0, 1.55], [0.68, 0.85, 2.05], [0.46, 0.7, 2.5], [0.26, 0.5, 2.85]];
      tiers.forEach(([r, h, y], i) => {
        const geo = new THREE.ConeGeometry(r, h, 9, 2, true);
        const p = geo.attributes.position;
        for (let k = 0; k < p.count; k++) { const yy = p.getY(k); if (yy < h / 2 - 0.01) { p.setX(k, p.getX(k) * U.rand(0.7, 1.35)); p.setZ(k, p.getZ(k) * U.rand(0.7, 1.35)); p.setY(k, yy + U.rand(-0.12, 0.05)); } }
        geo.computeVertexNormals();
        parts.push({ geo, matrix: U.mat(U.rand(-0.06, 0.06), y, 0, U.rand(-0.12, 0.12), i * 0.7, U.rand(-0.15, 0.15)), color: new THREE.Color([0x0c2414, 0x0e2a17, 0x0a2012, 0x0d2615][i]) });
      });
      // dull broken baubles + a few strands of tarnished tinsel
      const orn = new THREE.SphereGeometry(0.06, 6, 5);
      for (let i = 0; i < 12; i++) {
        const [r, h, y] = tiers[i % 3], a = R() * Math.PI * 2, yy = y - h * 0.3 + R() * h * 0.4, rr = r * (0.55 + R() * 0.3);
        if (Math.cos(a) > 0.5 && i % 3 === 2) continue;
        parts.push({ geo: orn, matrix: U.mat(Math.sin(a) * rr, yy, Math.cos(a) * rr), color: new THREE.Color(U.pick([0x5a1010, 0x3a3a10, 0x10203a, 0x4a4a4a])) });
      }
      g.add(new THREE.Mesh(U.mergeGeos(parts, true), needles));
      // trunk
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.7, 7), bark); trunk.position.y = 1.75; g.add(trunk);
      // ---- the face: two glowing eyes and a jagged split in the bark
      this.eyes = [];
      for (const sx of [-1, 1]) {
        const e = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), eyeMat); e.position.set(sx * 0.15, 2.38, 0.42); e.scale.set(1, 0.6, 0.5); g.add(e);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: LA.Tex.softDot(), color: 0xb8ff40, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
        glow.scale.set(0.5, 0.5, 1); glow.position.copy(e.position); g.add(glow);
        this.eyes.push({ e, glow });
      }
      const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.12), gash); mouth.position.set(0, 2.16, 0.47); mouth.rotation.x = -0.35; g.add(mouth);
      this.mouth = mouth;
      for (let i = 0; i < 7; i++) { const tt = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.06, 4), tooth); tt.position.set(-0.14 + i * 0.047, 2.2 - (i % 2) * 0.1, 0.475); tt.rotation.z = i % 2 ? 0 : Math.PI; g.add(tt); }
      // a crooked, dead star on top
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), new THREE.MeshStandardMaterial({ color: 0x6a5a20, roughness: 0.6 }));
      star.position.set(0.08, 3.12, 0); star.rotation.z = 0.7; star.scale.set(1, 1.3, 0.4); g.add(star);
      // ---- long twisted legs (hip → knee → ankle)
      this.legs = [];
      const limb = (len, r0, r1) => {
        // a knobbly branch pointing along +Z, length 1 (scaled at runtime)
        const ps = [];
        const n = 5;
        for (let k = 0; k < n; k++) {
          const z0 = k / n, l = 1 / n;
          const c = new THREE.CylinderGeometry(U.lerp(r0, r1, (k + 1) / n), U.lerp(r0, r1, k / n), l * 1.08, 6);
          c.rotateX(Math.PI / 2);
          ps.push({ geo: c, matrix: U.mat(U.rand(-0.012, 0.012), U.rand(-0.012, 0.012), z0 + l / 2, U.rand(-0.08, 0.08), U.rand(-0.08, 0.08), 0) });
          if (k % 2) ps.push({ geo: new THREE.SphereGeometry(U.lerp(r0, r1, k / n) * 1.4, 6, 4), matrix: U.mat(0, 0, z0) });
        }
        void len;
        return U.mergeGeos(ps);
      };
      const legGeo = limb(1, 0.06, 0.035);
      for (const sx of [-1, 1]) {
        const hip = new THREE.Group(); hip.position.set(sx * 0.2, 1.15, 0); g.add(hip);
        const thigh = new THREE.Mesh(legGeo, bark); thigh.scale.set(1, 1, 0.7); hip.add(thigh);
        const knee = new THREE.Group(); knee.position.z = 0.7; hip.add(knee);
        const shin = new THREE.Mesh(legGeo, bark); shin.scale.set(0.9, 0.9, 0.72); knee.add(shin);
        // root-like toes
        for (let k = 0; k < 3; k++) { const toe = new THREE.Mesh(legGeo, bark); toe.scale.set(0.5, 0.5, 0.22); toe.position.z = 0.7; toe.rotation.set(-0.3, (k - 1) * 0.5, 0); knee.add(toe); }
        this.legs.push({ hip, knee, sx });
      }
      // ---- arms: shoulder groups aimed with lookAt (+Z), separate claw hands
      this.armGeo = limb(1, 0.055, 0.025);
      this.arms = [];
      for (const sx of [-1, 1]) {
        const sh = new THREE.Group(); sh.position.set(sx * 0.42, 2.05, 0.05); g.add(sh);
        const a = new THREE.Mesh(this.armGeo, bark); sh.add(a);
        const hand = new THREE.Group(); g.add(hand);
        for (let k = 0; k < 4; k++) {
          const f = new THREE.Mesh(this.armGeo, bark); f.scale.set(0.45, 0.45, 0.32);
          f.rotation.set(U.lerp(-0.5, 0.5, k / 3) + 0.4, U.lerp(-0.6, 0.6, k / 3), 0); hand.add(f);
        }
        this.arms.push({ sh, mesh: a, hand, sx, len: 1.3, dir: new THREE.Vector3(), target: new THREE.Vector3(), cur: new THREE.Vector3() });
      }
      g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      g.visible = false;
      this.group = g;
      this.room.scene.add(g);
    }

    /**
     * victims: [{x, parts (seated avatar), local}] — grabbed in that order.
     */
    start(victims) {
      this.active = true; this.t = 0; this.done = false;
      this.victims = victims.map((v, i) => Object.assign({ at: 3.7 + i * 1.75, grabbed: false, gone: false, home: v.parts ? v.parts.group.position.clone() : null }, v));
      this.end = 3.7 + victims.length * 1.75 + 0.9;
      this.group.visible = true;
      this.group.position.set(0, 0.55, -2.15); this.group.scale.setScalar(0.45); this.group.rotation.set(0.6, 0, 0);
      for (const a of this.arms) { a.cur.set(a.sx * 0.5, 1.2, -1.9); a.target.copy(a.cur); }
      this.fired = {};
      this.shake = 0;
      this.localGrabbed = false; this.localT = 0;
      LA.Audio.rustle(SCREEN);
    }

    reset() {
      this.active = false; this.group.visible = false; this.room.skin = 0;
      if (this.victims) for (const v of this.victims) if (v.parts) { v.parts.group.visible = true; v.parts.group.scale.setScalar(1); v.parts.group.rotation.set(0, 0, 0); if (v.home) v.parts.group.position.copy(v.home); }
      this.victims = null;
    }

    headWorld(v) { return this.group.localToWorld((v || new THREE.Vector3()).set(0, 2.35, 0.3)); }

    update(dt) {
      if (!this.active) return;
      const t = (this.t += dt), g = this.group, room = this.room;
      // the telly glows a sickly green the whole time
      room.skin = Math.min(1, t / 0.6) * (0.8 + Math.sin(t * 23) * 0.1 + (R() < 0.08 ? 0.3 : 0));
      // ---- climb out (0 → 2.6 s)
      const kOut = U.easeInOut(U.seg(t, 1.0, 2.6));
      g.position.set(Math.sin(t * 3) * 0.04 * (1 - kOut), U.lerp(0.55, 0, kOut), U.lerp(-2.15, -0.95, kOut));
      g.scale.setScalar(U.lerp(0.45, 1, kOut));
      g.rotation.x = U.lerp(0.6, -0.06, U.easeOut(U.seg(t, 1.6, 2.9)));
      g.rotation.z = Math.sin(t * 1.7) * 0.05;
      for (const L of this.legs) {
        const unfold = U.seg(t, 1.8, 2.9);
        L.hip.rotation.x = U.lerp(-0.2, 0.55 + Math.sin(t * 2 + L.sx) * 0.04, unfold) + Math.PI / 2 - 0.25;
        L.knee.rotation.x = U.lerp(0.2, -1.05, unfold);
      }
      if (t > 1.0 && !this.fired.crack) { this.fired.crack = true; LA.Audio.barkCrack(SCREEN, 1.2); this.shake = 0.5; }
      if (t > 2.6 && !this.fired.screech) { this.fired.screech = true; LA.Audio.treeScreech(1); this.shake = 1.2; LA.emit('skin:screech'); }
      // eyes flare when it screams
      const flare = 1 + (t > 2.6 && t < 3.6 ? 1.2 : 0) + Math.sin(t * 9) * 0.15;
      for (const e of this.eyes) e.glow.scale.setScalar(0.45 * flare);
      this.mouth.scale.y = t > 2.6 && t < 3.6 ? 2.2 : 1 + Math.sin(t * 5) * 0.2;
      // ---- arms: rest/reach targets
      const rest = (a) => a.target.set(a.sx * 0.55 + g.position.x, 0.9 + Math.sin(t * 2 + a.sx) * 0.08, g.position.z + 0.35);
      if (t < 1.1) {
        // hands burst out of the screen and grip the bezel
        for (const a of this.arms) a.target.set(a.sx * U.lerp(0.25, 0.62, U.seg(t, 0.25, 0.9)), 1.2 + a.sx * 0.05, U.lerp(-1.95, -1.72, U.seg(t, 0.25, 0.8)));
        if (t > 0.3 && !this.fired.glass) { this.fired.glass = true; LA.Audio.barkCrack(SCREEN, 0.7); }
      } else if (t < 3.6) {
        for (const a of this.arms) { if (t < 2.4) a.target.set(a.sx * 0.62, 1.2, -1.72); else a.target.set(a.sx * 1.1, 2.2, g.position.z + 0.3); }
      } else for (const a of this.arms) rest(a);
      // ---- grabs, one Lord Al at a time
      for (let i = 0; i < this.victims.length; i++) {
        const v = this.victims[i], lt = t - v.at;
        if (lt < 0 || v.gone) continue;
        const a = v.x < 0 ? this.arms[0] : this.arms[1];
        const seat = new THREE.Vector3(v.x, 1.25, 0.25);
        if (lt < 0.45) a.target.lerpVectors(a.cur, seat, U.easeIn(lt / 0.45));
        else {
          if (!v.grabbed) {
            v.grabbed = true; LA.Audio.grab(); LA.Audio.barkCrack(seat, 0.8); LA.Audio.treeScreech(0.55); this.shake = 1;
            if (v.local) { this.localGrabbed = true; LA.emit('skin:grabLocal'); }
            else LA.emit('skin:grab', { slot: v.slot });
          }
          // drag them into the telly
          const k = U.easeIn(U.seg(lt, 0.55, 1.45));
          a.target.lerpVectors(seat, SCREEN, k);
          if (v.parts) {
            const pg = v.parts.group;
            pg.position.set(a.cur.x, a.cur.y - 1.0 - k * 0.2, a.cur.z + 0.15);
            pg.rotation.set(-0.6 * (1 - k) + Math.sin(lt * 30) * 0.15, Math.sin(lt * 17) * 0.3, Math.sin(lt * 23) * 0.25);
            pg.scale.setScalar(U.lerp(1, 0.12, k));
            if (k >= 0.98) { pg.visible = false; v.gone = true; }
          } else if (k >= 0.98) v.gone = true;
        }
      }
      // ---- move arms toward their targets and aim the branches
      for (const a of this.arms) {
        a.cur.lerp(a.target, 1 - Math.exp(-14 * dt));
        const shW = a.sh.getWorldPosition(new THREE.Vector3());
        const dist = shW.distanceTo(a.cur);
        a.sh.lookAt(a.cur);
        a.mesh.scale.set(1, 1, dist / g.scale.x);
        a.hand.position.copy(g.worldToLocal(a.cur.clone()));
        a.hand.quaternion.copy(a.sh.quaternion);
      }
      this.shake = Math.max(0, this.shake - dt * 1.5);
      if (this.localGrabbed) this.localT += dt;
      if (t > this.end && !this.done) { this.done = true; LA.emit('skin:done'); }
    }
  }

  LA.Skinwalker = Skinwalker;
})(window.LA);

/* =====================================================================
   cutscenes.js — the two new ways to lose.
   Graveyard  — multiplayer Mouse loss: a foggy graveyard pans out over the
                whole team in their custom outfits. Everyone vomits (green
                particle arcs), topples stiffly backwards into an open grave,
                and a gravestone pops up carved with their exact name.
   TreeLoss   — Skinwalker loss: inside the TV market, the captured players
                are now goofy blinking Christmas-tree NPCs (crowns + names on
                their branches). Brand-new generic Lord Als walk in and blast
                them into pine needles and confetti.
   Both are self-contained: start(), update(dt) → true when done, render().
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, T = LA.Tex, A = LA.Audio;
  const R = Math.random;
  const sub = (text, dur = 3) => LA.emit('sub', { text, dur });

  /* ======================= GRAVEYARD ======================= */
  const G_VOMIT = 2.5, G_TOPPLE = 5.2, G_STONE = 7.0, G_END = 10.8;

  function dirtTex() {
    const c = T.canvas(256, 256), g = c.getContext('2d');
    g.fillStyle = '#26281f'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1400; i++) {
      const v = 20 + R() * 40;
      g.fillStyle = `rgba(${v + 10},${v + 14},${v},${0.25 + R() * 0.4})`;
      g.fillRect(R() * 256, R() * 256, 1 + R() * 3, 1 + R() * 3);
    }
    for (let i = 0; i < 90; i++) { // dead grass tufts
      g.strokeStyle = `rgba(${90 + R() * 40},${100 + R() * 40},70,0.5)`; g.lineWidth = 1;
      const x = R() * 256, y = R() * 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 6, y - 4 - R() * 6); g.stroke();
    }
    return T.toTex(c, { repeat: [14, 10] });
  }

  /** Carved stone face: "R.I.P. [Name] — Black Plague (Mouse Spit)". */
  function stoneTex(name) {
    const c = T.canvas(256, 320), g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 320); grd.addColorStop(0, '#9a9ca2'); grd.addColorStop(1, '#6d6f76');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 320);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${R() < 0.5 ? 40 : 200},${R() < 0.5 ? 40 : 200},${R() < 0.5 ? 50 : 210},0.08)`; g.fillRect(R() * 256, R() * 320, 2, 2); }
    for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(70,110,60,${0.15 + R() * 0.25})`; g.beginPath(); g.arc(R() * 256, 250 + R() * 70, 6 + R() * 18, 0, 7); g.fill(); } // moss
    const carve = (text, y, font, max) => {
      g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(230,232,236,0.55)'; g.fillText(text, 129, y + 2, max);
      g.fillStyle = '#2a2b30'; g.fillText(text, 128, y, max);
    };
    carve('R.I.P.', 62, 'bold 54px Georgia, serif', 220);
    carve(name, 132, 'bold 36px Georgia, serif', 226);
    carve('— Black Plague —', 196, 'italic 24px Georgia, serif', 226);
    carve('(Mouse Spit)', 236, 'italic 24px Georgia, serif', 226);
    g.strokeStyle = 'rgba(40,40,46,0.6)'; g.lineWidth = 3; g.strokeRect(14, 14, 228, 292);
    return T.toTex(c, { noMip: true });
  }

  class Graveyard {
    build() {
      const s = (this.scene = new THREE.Scene());
      s.background = new THREE.Color(0x0b100d);
      s.fog = new THREE.FogExp2(0x1c2822, 0.048);
      this.camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 80);
      s.add(new THREE.HemisphereLight(0x9ab4b8, 0x2a2618, 1.7));
      const moon = new THREE.DirectionalLight(0xc8dcff, 2.6); moon.position.set(-5, 10, 9); s.add(moon);
      // a cold shaft of moonlight on the open graves
      const spot = new THREE.SpotLight(0xd8e8ff, 40, 22, 0.6, 0.6, 1.2); spot.position.set(1.5, 9, 5); spot.target.position.set(0, 0, -1.2); s.add(spot, spot.target);
      this.lamp = new THREE.PointLight(0xffb060, 14, 12, 1.6); this.lamp.position.set(-4.2, 2.2, 1.5); s.add(this.lamp);
      this.mats = {
        dirt: new THREE.MeshLambertMaterial({ map: dirtTex() }),
        pit: new THREE.MeshLambertMaterial({ color: 0x1a140e, side: THREE.BackSide }),
        mound: new THREE.MeshLambertMaterial({ color: 0x3a2c1e }),
        stone: new THREE.MeshLambertMaterial({ color: 0x8a8c94 }),
        oldStone: new THREE.MeshLambertMaterial({ color: 0x5c5e66 }),
        iron: new THREE.MeshLambertMaterial({ color: 0x15151a }),
        wood: new THREE.MeshLambertMaterial({ color: 0x2a1e16 }),
      };
      // background clutter: old gravestones, crosses, dead trees, an iron fence, a lantern
      const B = new U.Batcher(), box = new THREE.BoxGeometry(1, 1, 1);
      for (let i = 0; i < 34; i++) {
        const x = U.rand(-14, 14), z = U.rand(-14, -4.2);
        if (Math.abs(x) < 4 && z > -5) continue;
        const h = U.rand(0.6, 1.3);
        if (R() < 0.3) { B.add('oldStone', box, U.mat(x, 0.6, z, 0, 0, U.rand(-0.2, 0.2), 0.12, 1.2, 0.12)); B.add('oldStone', box, U.mat(x, 0.85, z, 0, 0, 0, 0.6, 0.12, 0.12)); }
        else B.add('oldStone', box, U.mat(x, h / 2 - 0.1, z, U.rand(-0.15, 0.1), U.rand(-0.3, 0.3), U.rand(-0.15, 0.15), U.rand(0.5, 0.8), h, 0.14));
      }
      for (let x = -16; x <= 16; x += 0.5) B.add('iron', box, U.mat(x, 0.7, -15, 0, 0, 0, 0.04, 1.4, 0.04));
      B.add('iron', box, U.mat(0, 1.3, -15, 0, 0, 0, 32, 0.05, 0.05)); B.add('iron', box, U.mat(0, 0.3, -15, 0, 0, 0, 32, 0.05, 0.05));
      for (const [x, z] of [[-9, -9], [10, -11], [-12, -2]]) {
        B.add('wood', box, U.mat(x, 2, z, 0, 0, 0.05, 0.25, 4, 0.25));
        for (let k = 0; k < 4; k++) B.add('wood', box, U.mat(x + (k % 2 ? 0.7 : -0.7), 2.6 + k * 0.35, z, 0, k, (k % 2 ? -1 : 1) * 0.9, 0.08, 1.6, 0.08));
      }
      B.add('iron', box, U.mat(-4.2, 1, 1.5, 0, 0, 0, 0.06, 2, 0.06));
      s.add(B.build(this.mats));
      const lampGlow = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc070 })); lampGlow.position.set(-4.2, 2.1, 1.5); s.add(lampGlow);
      // ground fog wisps
      this.fog = [];
      const fogMat = new THREE.SpriteMaterial({ map: T.softDot(), color: 0x9fb8a8, transparent: true, opacity: 0.09, depthWrite: false });
      for (let i = 0; i < 18; i++) {
        const sp = new THREE.Sprite(fogMat); sp.scale.set(U.rand(4, 7), U.rand(0.8, 1.4), 1);
        sp.position.set(U.rand(-10, 10), U.rand(0.15, 0.45), U.rand(-12, -3)); sp.userData.v = U.rand(0.15, 0.4) * (R() < 0.5 ? -1 : 1);
        s.add(sp); this.fog.push(sp);
      }
      // vomit particles
      const N = 1400;
      this.vN = N; this.vPos = new Float32Array(N * 3).fill(-99); this.vVel = new Float32Array(N * 3); this.vLife = new Float32Array(N); this.vI = 0;
      const vg = new THREE.BufferGeometry();
      vg.setAttribute('position', new THREE.BufferAttribute(this.vPos, 3).setUsage(THREE.DynamicDrawUsage));
      this.vPts = new THREE.Points(vg, new THREE.PointsMaterial({ size: 0.075, map: T.softDot(), color: 0x7fd02a, transparent: true, depthWrite: false, alphaTest: 0.2 }));
      this.vPts.frustumCulled = false; s.add(this.vPts);
      this.dyn = new THREE.Group(); s.add(this.dyn);
    }

    /** players: [{look, local}] in seat order. */
    start(players) {
      if (!this.scene) this.build();
      this.clear();
      this.t = 0; this.done = false; this.subI = 0;
      this.vPos.fill(-99); this.vLife.fill(0);
      const n = Math.max(1, players.length), s = this.dyn;
      this.spread = 1.7;
      // ground with one hole per grave (a Shape with holes → the pits are really open)
      const half = 30, shape = new THREE.Shape([new THREE.Vector2(-half, -half), new THREE.Vector2(half, -half), new THREE.Vector2(half, half), new THREE.Vector2(-half, half)]);
      this.ppl = players.map((pl, i) => {
        const x = (i - (n - 1) / 2) * this.spread;
        const hole = new THREE.Path([new THREE.Vector2(x - 0.45, 0.3), new THREE.Vector2(x - 0.45, 2.25), new THREE.Vector2(x + 0.45, 2.25), new THREE.Vector2(x + 0.45, 0.3)]);
        shape.holes.push(hole);
        // open pit (back faces only = walls + floor seen from above)
        const pit = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.4, 1.95), this.mats.pit); pit.position.set(x, -0.7, -1.275); s.add(pit);
        const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), this.mats.mound);
        mound.scale.set(0.32, 0.38, 0.9); mound.position.set(x + (i % 2 ? -0.72 : 0.72), 0, -1.3); s.add(mound);
        // the Lord Al, facing the camera (+Z), on a pivot at the heels so he can topple
        const pivot = new THREE.Group(); pivot.position.set(x, 0, -0.18); s.add(pivot);
        const parts = LA.Avatar.build(pl.look, { pose: 'stand' });
        parts.group.rotation.y = Math.PI; parts.group.position.z = 0.18; pivot.add(parts.group);
        const tag = LA.Avatar.nameTag(LA.Look.cleanName(pl.look.name), pl.local ? '#9fffb0' : '#ffe9b0', 0.9);
        tag.position.set(x, 2.3, 0); s.add(tag);
        // gravestone (starts buried)
        const stone = new THREE.Group(); stone.position.set(x, -1.4, -2.5); s.add(stone);
        const slab = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.95, 0.16), this.mats.stone); slab.position.y = 0.475; stone.add(slab);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.16, 16, 1, false, Math.PI / 2, Math.PI), this.mats.stone); top.rotation.x = Math.PI / 2; top.position.y = 0.95; stone.add(top);
        const tex = stoneTex(LA.Look.cleanName(pl.look.name));
        const face = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.925), new THREE.MeshLambertMaterial({ map: tex })); face.position.set(0, 0.62, 0.082); stone.add(face);
        stone.visible = false;
        return { x, pivot, parts, tag, stone, tex, face, look: pl.look, pan: U.clamp(x / 4, -0.9, 0.9), gag: false, vom: false, thud: false, popped: false };
      });
      this.ground = new THREE.Mesh(new THREE.ShapeGeometry(shape), this.mats.dirt);
      this.ground.rotation.x = -Math.PI / 2; s.add(this.ground);
      // UVs for the repeated dirt texture (ShapeGeometry UVs are in world units already)
      const uv = this.ground.geometry.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 60, uv.getY(k) / 60);
      this.width = (n - 1) * this.spread;
      A.windHowl(true);
      sub('[Wind howls through a foggy graveyard...]', 3);
    }

    clear() {
      if (!this.ppl) return;
      for (const p of this.ppl) {
        LA.Avatar.dispose(p.parts);
        p.tag.material.map.dispose(); p.tag.material.dispose(); p.tex.dispose(); p.face.material.dispose();
      }
      while (this.dyn.children.length) {
        const o = this.dyn.children.pop();
        o.traverse((c) => { if (c.isMesh && c.geometry && c !== this.vPts) c.geometry.dispose(); });
      }
      this.ppl = null;
    }

    spew(p, dt) {
      // a green arc from the mouth, forward (toward the camera) and down
      const head = p.parts.head; head.updateWorldMatrix(true, false);
      const v = new THREE.Vector3(0, -0.09, -0.14).applyMatrix4(head.matrixWorld);
      const k = Math.ceil(dt * 260);
      for (let j = 0; j < k; j++) {
        const i = this.vI; this.vI = (this.vI + 1) % this.vN;
        this.vPos[i * 3] = v.x + U.rand(-0.03, 0.03); this.vPos[i * 3 + 1] = v.y; this.vPos[i * 3 + 2] = v.z;
        this.vVel[i * 3] = U.rand(-0.35, 0.35); this.vVel[i * 3 + 1] = U.rand(0.6, 1.6); this.vVel[i * 3 + 2] = U.rand(1.6, 2.6);
        this.vLife[i] = 3;
      }
    }

    update(dt) {
      this.t += dt; const t = this.t;
      // subtitles
      const SUBS = [[G_VOMIT, '[Violent retching and gagging]'], [G_TOPPLE + 0.2, '[Bodies thud into the frozen earth]'], [G_STONE, '[Gravestones grind up out of the ground]']];
      while (this.subI < SUBS.length && t >= SUBS[this.subI][0]) sub(SUBS[this.subI++][1], 2.6);
      this.ppl.forEach((p, i) => {
        const P = p.parts;
        const tv = G_VOMIT + i * 0.35, tt = G_TOPPLE + i * 0.3, ts = G_STONE + i * 0.3;
        // idle sway, then hunch and heave
        const heave = U.seg(t, tv - 0.4, tv + 0.1) * (1 - U.seg(t, tv + 1.9, tv + 2.3));
        P.upper.rotation.x = -heave * (0.32 + Math.sin(t * 18) * 0.05);
        P.head.rotation.x = -heave * 0.35;
        P.arms[0].rotation.x = P.arms[1].rotation.x = -heave * 0.7;
        P.arms[0].rotation.z = 0.2 * heave; P.arms[1].rotation.z = -0.2 * heave;
        if (t > tv - 0.45 && !p.gag) { p.gag = true; A.gag(p.pan); }
        if (t > tv && !p.vom) { p.vom = true; A.vomit(p.pan); }
        if (t > tv && t < tv + 1.7) this.spew(p, dt);
        // stiff as a board, backwards into the grave
        const k = U.easeIn(U.clamp((t - tt) / 0.9, 0, 1));
        p.pivot.rotation.x = -k * 1.5;
        p.pivot.position.y = -U.smooth(U.seg(t, tt + 0.7, tt + 1.3)) * 0.85;
        p.pivot.position.z = -0.18 - U.smooth(U.seg(t, tt + 0.6, tt + 1.2)) * 0.12;
        P.arms[0].rotation.z += k * 0.1; P.arms[1].rotation.z -= k * 0.1;
        if (t > tt + 0.85 && !p.thud) { p.thud = true; A.thud(p.pan); }
        p.tag.material.opacity = 1 - U.seg(t, tt, tt + 0.5);
        // gravestone pops up (overshoot), with a grind
        if (t > ts) {
          p.stone.visible = true;
          if (!p.popped) { p.popped = true; A.stone(p.pan); }
          p.stone.position.y = -1.4 + U.easeOutBack(U.clamp((t - ts) / 0.55, 0, 1)) * 1.4;
          p.stone.rotation.z = Math.sin((t - ts) * 30) * 0.03 * Math.max(0, 1 - (t - ts) * 2);
        }
      });
      // vomit physics
      const pos = this.vPos, vel = this.vVel, life = this.vLife;
      for (let i = 0; i < this.vN; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        if (pos[i * 3 + 1] <= 0.02) { if (life[i] <= 0) pos[i * 3 + 1] = -99; continue; } // splat & stay
        vel[i * 3 + 1] -= 9 * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (pos[i * 3 + 1] < 0.02) pos[i * 3 + 1] = 0.02;
        if (life[i] <= 0) pos[i * 3 + 1] = -99;
      }
      this.vPts.geometry.attributes.position.needsUpdate = true;
      for (const f of this.fog) { f.position.x += f.userData.v * dt; if (f.position.x > 12) f.position.x = -12; if (f.position.x < -12) f.position.x = 12; }
      this.lamp.intensity = 14 * (R() < 0.04 ? 0.5 : 1);
      // camera: tight on the team's faces → slow pan out over the whole graveyard
      // …then, once the stones are up, drift in so the carved names can be read
      const c = this.camera, k = U.smooth(U.seg(t, 0, 6.5)), k2 = U.smooth(U.seg(t, G_STONE + 0.4, G_END)), w = this.width;
      const drift = Math.sin(t * 0.25) * 0.4 * (1 - k2);
      c.position.set(U.lerp(U.lerp(-0.6, 0.7, k) + drift, 0, k2), U.lerp(U.lerp(1.65, 2.9 + w * 0.2, k), 1.55, k2), U.lerp(U.lerp(1.6 + w * 0.35, 5.6 + w * 0.75, k), 0.4 + w * 0.42, k2));
      c.lookAt(0, U.lerp(U.lerp(1.45, 0.6, k), 0.62, k2), U.lerp(U.lerp(0, -1.5, k), -2.5, k2));
      if (t >= G_END && !this.done) { this.done = true; A.windHowl(false); }
      return this.done;
    }

    finish() { this.clear(); A.windHowl(false); }
    render(renderer) { renderer.render(this.scene, this.camera); }
    resize(a) { this.camera.aspect = a; this.camera.updateProjectionMatrix(); }
  }

  /* ======================= SKINWALKER: TURNED INTO TREES ======================= */
  const PANIC = ["Wait, no, don't shoot!", "I'm a PLAYER! I swear!", 'Not the face!', 'This is a mistake!!', 'I have a CROWN!', 'Respawn me! RESPAWN ME!', 'Guys? GUYS?!', "I'm not an NPC!"];
  const GG = ['lol npc', 'free XP!', 'gg ez', 'nice tree', 'pew pew', '+10 points'];
  const ROW_Z = 10, TL_END = 12.2;

  class TreeLoss {
    /** players: [{look, local}] — every captured player becomes a tree. */
    start(market, players) {
      this.m = market; this.t = 0; this.done = false; this.subI = 0;
      const m = market;
      this.savedNetOut = m.netOut; m.netOut = null;
      this.savedAspect = m.camera.aspect;
      m.camera.aspect = innerWidth / innerHeight; m.camera.updateProjectionMatrix();
      m.reset('cutscene');
      A.setTvPower(true);
      const n = Math.max(1, players.length), gap = 2.4;
      this.trees = players.map((pl, i) => {
        const x = (i - (n - 1) / 2) * gap;
        const t = m.spawnTree(x, ROW_Z, { variant: (i * 2 + 1) % 6, scale: 1 });
        t.scale = 1; t.y = 0; t.spawnT = 0; t.yaw = 0; t.goofy = true;
        // their crown replaces the star; their name hangs on the branches
        const extra = new THREE.Group();
        const crown = LA.Avatar.buildCrown(pl.look.crown, true); crown.scale.setScalar(2.2); crown.position.y = 2.62; extra.add(crown);
        const tag = LA.Avatar.nameTag(LA.Look.cleanName(pl.look.name), pl.local ? '#9fffb0' : '#ffe9b0', 1.15);
        tag.position.set(0, 1.9, 0.8); tag.material.depthTest = false; extra.add(tag);
        t.star.visible = false; t.extra = extra; t.group.add(extra);
        return { t, x, tag, hits: 0, dead: false, nextSay: 0.4 + i * 0.55, sayI: i * 3 };
      });
      // the replacements: generic default players with Candy Cane Shooters
      this.newbies = [0, 1, 2].map((i) => {
        const look = LA.Look.generic(i + n);
        const parts = LA.Avatar.build(look, { pose: 'stand', lambert: true, gun: true });
        const tag = LA.Avatar.nameTag(look.name, '#c8d8ff', 1); tag.position.set(0, 2.32, 0); parts.group.add(tag);
        m.scene.add(parts.group);
        const x = (i - 1) * 2.2;
        return { parts, tag, x, z: 30 + i * 1.2, tz: 17.5 + Math.abs(i - 1) * 0.6, walk: 0, fireT: 0, look };
      });
      sub('[Distorted tree-bark cracking]', 2.5);
    }

    explode(o) {
      const m = this.m, t = o.t, x = t.x, z = t.z;
      o.dead = true; t.alive = false; t.group.visible = false;
      let k = 0;
      for (const d of m.debris) {
        if (d.life > 0) continue;
        d.m.visible = true; d.life = 1.6; d.s = [1.1, 0.85, 0.6][k];
        d.m.position.set(x, [1.15, 1.85, 2.35][k], z); d.m.rotation.set(0, 0, 0);
        d.v.set(U.rand(-3, 3), U.rand(4, 8), U.rand(-5, -2)); d.av.set(U.rand(-8, 8), 0, U.rand(-8, 8));
        if (++k >= 3) break;
      }
      m.debrisMat.color.setHex(t.V.body);
      m.burst(m.bits, x, 1.4, z, 120, 7, [0x1f6b35, 0x2a8a45, 0x154a26, 0x3aa050], 2.2, 3);          // pine needles
      m.burst(m.bits, x, 1.8, z, 90, 6, [0xff3050, 0xffd040, 0x40d0ff, 0xff70e0, 0x70ff70, 0xffffff], 2.6, 5); // confetti
      m.burst(m.sparks, x, 1.5, z, 50, 6, [0xffffff, 0xffd040, 0xff4060], 0.8, 2);
      const q = m.quips.find((qq) => qq.life <= 0);
      if (q) {
        const b = T.bubble(U.pick(GG), 'quip');
        q.s.material.map = b.tex; q.s.material.needsUpdate = true; q.s.material.opacity = 1;
        q.s.scale.set(0.55 * b.aspect, 0.55, 1); q.s.position.set(x, 2.8, z); q.s.visible = true; q.life = 1.8;
      }
      A.treeBreak();
      if (o.tag.material.map) { o.tag.material.map.dispose(); }
    }

    update(dt) {
      const m = this.m; this.t += dt; const t = this.t;
      const SUBS = [[0.6, '[Panicked tree screaming]'], [3.6, '[Cheerful footsteps crunch through the snow]'], [6.0, '[Candy Cane Shooters open fire]']];
      while (this.subI < SUBS.length && t >= SUBS[this.subI][0]) sub(SUBS[this.subI++][1], 2.4);
      // keep the market alive (snow, fx, faces, bubbles) with the trees frozen in their row
      m.player.x = 0; m.player.z = 22;
      m.update(dt, null, false);
      for (const o of this.trees) {
        const tr = o.t;
        if (o.dead) continue;
        tr.x = o.x; tr.z = ROW_Z; tr.yaw = 0;
        // panicked hopping + wild blinking
        tr.y = Math.abs(Math.sin(t * 7 + o.x)) * 0.12;
        tr.group.position.set(tr.x, tr.y, tr.z);
        tr.group.rotation.set(0, 0, Math.sin(t * 11 + o.x) * 0.07);
        o.nextSay -= dt;
        if (o.nextSay <= 0) {
          const line = PANIC[o.sayI++ % PANIC.length];
          m.say(tr, line, 1.9); A.voice(line, tr.V.pitch * 1.25, 0.9);
          o.nextSay = U.rand(2.1, 2.8);
        }
      }
      // the new players walk in…
      const cam = m.camera;
      this.newbies.forEach((nb, i) => {
        const P = nb.parts;
        const go = t > 3.2 + i * 0.25 && nb.z > nb.tz;
        if (go) { nb.z = Math.max(nb.tz, nb.z - dt * 3.4); nb.walk += dt * 9; }
        const sw = go ? 1 : 0;
        P.group.position.set(nb.x, Math.abs(Math.sin(nb.walk)) * 0.05 * sw, nb.z);
        P.group.rotation.y = 0; // facing -Z: toward the trees
        P.legs[0].rotation.x = Math.sin(nb.walk) * 0.6 * sw; P.legs[1].rotation.x = -Math.sin(nb.walk) * 0.6 * sw;
        // …and open fire on whatever tree is still standing
        const target = this.trees.find((o) => !o.dead);
        if (t > 6.0 && target && !go) {
          nb.fireT -= dt;
          const yaw = Math.atan2(-(target.t.x - nb.x), -(target.t.z - nb.z));
          P.group.rotation.y = yaw;
          if (nb.fireT <= 0) {
            nb.fireT = U.rand(0.22, 0.36);
            P.gun.updateWorldMatrix(true, false);
            const mz = new THREE.Vector3(0, 0, -0.56).applyMatrix4(P.gun.matrixWorld);
            m.tracer(mz.x, mz.y, mz.z, target.t.x + U.rand(-0.3, 0.3), U.rand(1, 2), target.t.z + 0.3);
            A.shoot();
            target.t.flashT = 0.08; target.hits++;
            m.burst(m.bits, target.t.x, 1.5, target.t.z + 0.4, 10, 3, [0x1f6b35, 0x2a8a45, 0xd9b04a], 1, 2);
            if (target.hits >= 4) this.explode(target);
            else if (target.hits === 1) A.hit();
          }
        }
      });
      // camera: in front of the trees (their goofy faces) → over the shoulders of the newbies
      const k = U.smooth(U.seg(t, 3.0, 5.4));
      const w = (this.trees.length - 1) * 2.4;
      cam.position.set(U.lerp(0.6, 2.4 + w * 0.15, k), U.lerp(2.0, 2.5, k), U.lerp(ROW_Z + 4.6 + w * 0.5, 21.5 + w * 0.2, k));
      cam.lookAt(U.lerp(0, -0.3, k), U.lerp(1.6, 1.5, k), U.lerp(ROW_Z, ROW_Z + 1, k));
      const allDead = this.trees.every((o) => o.dead);
      if (allDead && this.endAt == null) this.endAt = t + 2.6;
      if ((t >= TL_END + this.trees.length * 0.75 || (this.endAt != null && t >= this.endAt)) && !this.done) this.done = true;
      return this.done;
    }

    finish() {
      const m = this.m; if (!m) return;
      for (const nb of this.newbies || []) LA.Avatar.dispose(nb.parts);
      for (const o of this.trees || []) { o.t.alive = false; o.t.group.visible = false; if (o.tag.material.map) o.tag.material.map.dispose(); o.tag.material.dispose(); }
      this.newbies = null; this.trees = null;
      m.netOut = this.savedNetOut;
      m.camera.aspect = this.savedAspect || 4 / 3; m.camera.updateProjectionMatrix();
      m.reset('attract');
      this.m = null;
    }

    render(renderer) {
      renderer.setRenderTarget(null);
      renderer.render(this.m.scene, this.m.camera);
    }
    resize(a) { if (this.m) { this.m.camera.aspect = a; this.m.camera.updateProjectionMatrix(); } }
  }

  LA.Cutscenes = { Graveyard, TreeLoss };
})(window.LA);

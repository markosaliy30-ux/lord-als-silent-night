/* =====================================================================
   hospital.js — the darkly comic death cutscene.
   Lord Al lies in a grim (vaguely 14th-century) hospital bed, crown askew,
   attended by a Plague Doctor. Heart monitor beeps slow… then flatline.
   The "GET WELL SOON" balloon deflates. Fade to black → YOU LOSE.
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, T = LA.Tex;

  const SCRIPT = [
    [0.4, 'Three days later...', 'title'],
    [3.0, 'The Royal Physician has been summoned.', 'narr'],
    [5.6, 'PHYSICIAN: "Hmm. Mouse spit. Very bad. Very... medieval."', 'doc'],
    [9.0, 'LORD AL: "*cough* ...tell the gingerbread men... I tried..."', 'al'],
    [12.2, 'PHYSICIAN: "Prescription: leeches, a posy, and NO MORE VIDEO GAMES."', 'doc'],
    [15.4, 'Lord Al has succumbed to the Black Plague.', 'narr'],
  ];
  const FLATLINE_AT = 15.0, END_AT = 19.0;

  class Hospital {
    build() {
      const s = (this.scene = new THREE.Scene());
      s.background = new THREE.Color(0x000000);
      s.fog = new THREE.Fog(0x0a120c, 4, 11);
      this.camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.05, 40);
      const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.8 }, o));
      const M = {
        floor: std({ map: T.tiles() }), wall: std({ map: T.hospitalWall() }),
        metal: std({ color: 0x8a9290, metalness: 0.7, roughness: 0.4 }),
        sheet: std({ color: 0xd8dccf }), blanket: std({ color: 0x5a6a5a }),
        skin: std({ color: 0xb8c4a0 }), // plague-green complexion
        gold: std({ color: 0xc9a040, metalness: 0.9, roughness: 0.3 }),
        black: std({ color: 0x0e0d0f, roughness: 0.9 }), bone: std({ color: 0xd8ccb0, roughness: 0.6 }),
        leather: std({ color: 0x2a1c14 }), velvet: std({ map: T.velvet('#6a0c18') }),
      };
      const box = new THREE.BoxGeometry(1, 1, 1), sph = new THREE.SphereGeometry(1, 16, 12), cyl = new THREE.CylinderGeometry(1, 1, 1, 12);
      const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, parent = s) => {
        const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); parent.add(m); return m;
      };
      // room
      const fl = add(new THREE.PlaneGeometry(7, 7), M.floor, 0, 0, 0, 1, 1, 1, -Math.PI / 2);
      void fl;
      add(new THREE.PlaneGeometry(7, 3.2), M.wall, 0, 1.6, -1.6);
      add(new THREE.PlaneGeometry(7, 3.2), M.wall, -2.4, 1.6, 0, 1, 1, 1, 0, Math.PI / 2);
      add(new THREE.PlaneGeometry(7, 3.2), M.wall, 2.4, 1.6, 0, 1, 1, 1, 0, -Math.PI / 2);
      add(new THREE.PlaneGeometry(7, 7), M.black, 0, 3.2, 0, 1, 1, 1, Math.PI / 2);
      // window (and something small watching through it at the very end...)
      add(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: T.windowView(), color: 0x445066 }), 1.2, 1.9, -1.59);
      for (const [x, y, w, h] of [[1.2, 2.37, 1.0, 0.06], [1.2, 1.43, 1.0, 0.06], [0.73, 1.9, 0.06, 1.0], [1.67, 1.9, 0.06, 1.0], [1.2, 1.9, 0.03, 0.9]]) add(box, M.metal, x, y, -1.58, w, h, 0.04);
      this.windowMouse = new THREE.Group(); this.windowMouse.position.set(1.32, 1.5, -1.62);
      add(sph, M.black, 0, 0.1, 0, 0.12, 0.1, 0.05, 0, 0, 0, this.windowMouse);
      add(sph, M.black, -0.1, 0.2, 0, 0.06, 0.06, 0.02, 0, 0, 0, this.windowMouse);
      add(sph, M.black, 0.1, 0.2, 0, 0.06, 0.06, 0.02, 0, 0, 0, this.windowMouse);
      for (const sx of [-1, 1]) add(sph, new THREE.MeshBasicMaterial({ color: 0xff2020 }), sx * 0.04, 0.12, 0.04, 0.012, 0.012, 0.01, 0, 0, 0, this.windowMouse);
      this.windowMouse.visible = false; s.add(this.windowMouse);
      // bed
      add(box, M.metal, 0, 0.45, 0, 1.0, 0.08, 2.1);
      for (const [x, z] of [[-0.47, -1], [0.47, -1], [-0.47, 1], [0.47, 1]]) add(cyl, M.metal, x, 0.25, z, 0.03, 0.5, 0.03);
      add(box, M.metal, 0, 0.8, -1.05, 1.0, 0.7, 0.05);
      add(box, M.metal, 0, 0.65, 1.05, 1.0, 0.4, 0.05);
      add(box, M.sheet, 0, 0.55, 0, 0.94, 0.14, 2.0);
      add(sph, M.sheet, 0, 0.7, -0.78, 0.3, 0.08, 0.17);
      // Lord Al, gravely ill
      const al = new THREE.Group(); s.add(al); this.al = al;
      add(box, M.blanket, 0, 0.68, 0.22, 0.86, 0.16, 1.45, 0, 0, 0, al);
      add(sph, M.blanket, 0, 0.72, -0.15, 0.36, 0.14, 0.4, 0, 0, 0, al);
      add(sph, M.ermine || M.sheet, 0, 0.73, -0.5, 0.3, 0.07, 0.1, 0, 0, 0, al);
      this.alHead = add(sph, M.skin, 0, 0.82, -0.72, 0.13, 0.12, 0.14, 0, 0, 0, al);
      add(sph, M.skin, 0, 0.88, -0.6, 0.035, 0.05, 0.04, 0, 0, 0, al);
      add(box, new THREE.MeshStandardMaterial({ color: 0x4a2a14 }), 0, 0.84, -0.6, 0.15, 0.025, 0.03, -0.3, 0, 0, al);
      for (const sx of [-1, 1]) {
        add(sph, new THREE.MeshStandardMaterial({ color: 0x3a1a14 }), sx * 0.05, 0.86, -0.62, 0.025, 0.006, 0.02, 0, 0, 0, al); // closed eyes
        add(sph, new THREE.MeshStandardMaterial({ color: 0x3a2818 }), sx * 0.08, 0.78, -0.66, 0.03, 0.03, 0.03, 0, 0, 0, al);   // plague spots
      }
      const crown = new THREE.Group(); crown.position.set(0.08, 0.95, -0.78); crown.rotation.set(0.5, 0, -0.6); al.add(crown);
      add(new THREE.CylinderGeometry(0.1, 0.105, 0.07, 10, 1, true), M.gold, 0, 0, 0, 1, 1, 1, 0, 0, 0, crown);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; add(new THREE.ConeGeometry(0.022, 0.07, 4), M.gold, Math.sin(a) * 0.1, 0.06, Math.cos(a) * 0.1, 1, 1, 1, 0, 0, 0, crown); }
      this.alArm = add(cyl, M.velvet, 0.42, 0.66, -0.05, 0.05, 0.5, 0.05, Math.PI / 2 - 0.2, 0, 0.2, al);
      // IV stand
      add(cyl, M.metal, -0.75, 1.0, -0.4, 0.015, 2.0, 0.015);
      add(box, new THREE.MeshStandardMaterial({ color: 0xa0c8a0, transparent: true, opacity: 0.7 }), -0.75, 1.85, -0.4, 0.12, 0.2, 0.05);
      const tube = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.75, 1.75, -0.4), new THREE.Vector3(-0.6, 1.1, -0.3), new THREE.Vector3(-0.3, 0.75, -0.1)]);
      s.add(new THREE.Mesh(new THREE.TubeGeometry(tube, 12, 0.004, 4), M.sheet));
      // heart monitor with live ECG canvas
      this.ecg = T.canvas(256, 160); this.ecgG = this.ecg.getContext('2d');
      this.ecgTex = T.toTex(this.ecg); this.ecgTex.generateMipmaps = false; this.ecgTex.minFilter = THREE.LinearFilter;
      add(cyl, M.metal, -0.95, 0.6, -0.95, 0.03, 1.2, 0.03);
      add(box, M.black, -0.95, 1.38, -0.95, 0.5, 0.36, 0.22, 0, 0.5, 0);
      // screen sits just proud of the monitor's front face (0.5 rad yaw → normal (0.48, 0, 0.88))
      add(new THREE.PlaneGeometry(0.44, 0.28), new THREE.MeshBasicMaterial({ map: this.ecgTex }), -0.95 + 0.118 * 0.479, 1.38, -0.95 + 0.118 * 0.878, 1, 1, 1, 0, 0.5, 0);
      // GET WELL SOON balloon (it will deflate)
      this.balloon = new THREE.Group(); this.balloon.position.set(-0.4, 1.56, -1.15); s.add(this.balloon);
      const bm = new THREE.MeshStandardMaterial({ map: T.balloon(), roughness: 0.3, metalness: 0.2 });
      add(sph, bm, 0, 0, 0, 0.2, 0.24, 0.2, 0, -0.4, 0, this.balloon);
      this.balloonStr = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.4, 1.32, -1.15), new THREE.Vector3(-0.42, 1.22, -1.12), new THREE.Vector3(-0.44, 1.15, -1.07)]);
      const str = this.balloonStr;
      this.stringMesh = new THREE.Mesh(new THREE.TubeGeometry(str, 8, 0.003, 3), M.sheet); s.add(this.stringMesh);
      // THE PLAGUE DOCTOR
      const doc = new THREE.Group(); doc.position.set(0.85, 0, -0.75); doc.rotation.y = -Math.PI / 2 - 0.3; doc.scale.setScalar(0.92); s.add(doc); this.doc = doc;
      add(new THREE.ConeGeometry(0.42, 1.6, 12), M.black, 0, 0.8, 0, 1, 1, 1, 0, 0, 0, doc);
      add(cyl, M.black, 0, 1.55, 0, 0.17, 0.3, 0.17, 0, 0, 0, doc);
      const dh = new THREE.Group(); dh.position.set(0, 1.78, 0); doc.add(dh); this.docHead = dh;
      add(sph, M.leather, 0, 0, 0, 0.14, 0.15, 0.14, 0, 0, 0, dh);
      add(new THREE.ConeGeometry(0.06, 0.38, 10), M.bone, 0, -0.06, 0.25, 1, 1, 1, Math.PI / 2 + 0.35, 0, 0, dh);
      for (const sx of [-1, 1]) add(sph, new THREE.MeshStandardMaterial({ color: 0x401010, roughness: 0.05, metalness: 0.6, emissive: 0x200000 }), sx * 0.06, 0.03, 0.12, 0.035, 0.035, 0.02, 0, 0, 0, dh);
      add(cyl, M.black, 0, 0.13, 0, 0.32, 0.02, 0.32, 0, 0, 0, dh);
      add(new THREE.CylinderGeometry(0.13, 0.15, 0.24, 12), M.black, 0, 0.26, 0, 1, 1, 1, 0, 0, 0, dh);
      add(cyl, M.leather, 0.28, 0.75, 0.1, 0.012, 1.5, 0.012, 0, 0, 0.05, doc); // cane
      for (const sx of [-1, 1]) add(sph, M.black, sx * 0.22, 1.05, 0.14, 0.05, 0.05, 0.05, 0, 0, 0, doc);
      // lights: flickering fluorescent + monitor glow
      s.add(new THREE.HemisphereLight(0x8fb39a, 0x1a1410, 0.5));
      this.tube = new THREE.PointLight(0xd8ffe0, 7, 9, 1.4); this.tube.position.set(0.2, 2.9, 0.2); s.add(this.tube);
      add(box, new THREE.MeshBasicMaterial({ color: 0xe0ffe8 }), 0.2, 3.15, 0.2, 1.2, 0.05, 0.12);
      this.tubeMesh = s.children[s.children.length - 1];
      this.monLight = new THREE.PointLight(0x40ff70, 1.2, 2.5, 2); this.monLight.position.set(-0.7, 1.3, -0.5); s.add(this.monLight);
      this.ecgData = new Float32Array(256);
    }

    start() {
      this.t = 0; this.idx = -1; this.flat = false; this.beatT = 0.3; this.beatPhase = 1; this.coughed = false; this.done = false;
      this.balloon.scale.setScalar(1); this.balloon.position.y = 1.56;
      this.windowMouse.visible = false;
      this.ecgData.fill(0); this.ecgX = 0;
      LA.Audio.organ(true);
    }

    update(dt) {
      this.t += dt;
      const t = this.t;
      // captions
      while (this.idx + 1 < SCRIPT.length && t >= SCRIPT[this.idx + 1][0]) {
        this.idx++; LA.emit('hospital:caption', { text: SCRIPT[this.idx][1], kind: SCRIPT[this.idx][2] });
      }
      if (t > 9.0 && !this.coughed) { this.coughed = true; LA.Audio.cough(); }
      // heartbeat slows to nothing
      if (!this.flat) {
        this.beatT -= dt;
        if (this.beatT <= 0) {
          LA.Audio.beep(t > 13 ? 880 : 1000);
          this.beatPhase = 0;
          this.beatT = U.lerp(0.75, 1.9, U.clamp(t / FLATLINE_AT, 0, 1));
        }
        if (t >= FLATLINE_AT) { this.flat = true; LA.Audio.flatline(true); LA.Audio.deflate(); LA.Audio.organ(false); }
      }
      if (t > END_AT - 1.2) LA.Audio.flatline(false);
      // ECG trace
      this.beatPhase += dt;
      const p = this.beatPhase;
      let v = 0;
      if (!this.flat) {
        if (p < 0.04) v = p / 0.04 * 0.15; else if (p < 0.08) v = -0.2; else if (p < 0.12) v = 1; else if (p < 0.16) v = -0.4; else if (p < 0.3) v = 0.12 * Math.sin((p - 0.16) / 0.14 * Math.PI);
      }
      const adv = Math.max(1, Math.round(dt * 110));
      for (let i = 0; i < adv; i++) { this.ecgData[this.ecgX] = v + (Math.random() - 0.5) * 0.03; this.ecgX = (this.ecgX + 1) % 256; }
      this.drawEcg();
      // fluorescent flicker
      const fl = Math.random() < 0.06 ? 0.2 : 1;
      this.tube.intensity = 7 * fl; this.tubeMesh.material.color.setScalar(0.3 + fl * 0.6);
      this.monLight.color.setHex(this.flat ? 0xff3030 : 0x40ff70);
      // plague doctor leans in, tilting his beak (birds do that)
      const lean = U.smooth(U.seg(t, 5, 7)) - U.smooth(U.seg(t, 14, 15.5)) * 0.5;
      this.doc.position.x = 0.85 - lean * 0.2;
      this.docHead.rotation.set(lean * 0.35, 0, Math.sin(t * 0.9) * 0.15 + (t > 12 ? 0.3 : 0));
      // balloon droops after the flatline
      const df = U.seg(t, FLATLINE_AT, FLATLINE_AT + 1.6);
      this.balloon.scale.set(1 - df * 0.6, 1 - df * 0.75, 1 - df * 0.6);
      this.balloon.position.y = 1.56 - df * 0.45 + Math.sin(t * 1.2) * 0.02 * (1 - df);
      this.balloon.rotation.z = df * 1.2;
      this.stringMesh.visible = df < 0.25; // the string "lets go" as it sags
      this.alArm.rotation.z = 0.2 + U.smooth(U.seg(t, FLATLINE_AT, FLATLINE_AT + 0.6)) * 0.6;
      this.windowMouse.visible = t > FLATLINE_AT + 1.4;
      // camera: slow dolly toward the bed, then pull up and away
      const c = this.camera;
      const k = U.smooth(U.seg(t, 0, FLATLINE_AT));
      const k2 = U.smooth(U.seg(t, FLATLINE_AT, END_AT));
      c.position.set(U.lerp(-0.4, 0.15, k) + k2 * 0.2, U.lerp(1.7, 1.38, k) + k2 * 0.9, U.lerp(2.6, 0.95, k) + k2 * 0.9);
      c.lookAt(U.lerp(0.2, 0.05, k), U.lerp(1.05, 0.98, k) - k2 * 0.15, U.lerp(-0.4, -0.7, k));
      if (t >= END_AT && !this.done) { this.done = true; LA.Audio.stopHospital(); LA.emit('hospital:done'); }
      return this.done;
    }

    drawEcg() {
      const g = this.ecgG, W = 256, H = 160;
      g.fillStyle = '#020a04'; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(40,120,60,0.25)'; g.lineWidth = 1;
      for (let x = 0; x < W; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
      for (let y = 0; y < H; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      g.strokeStyle = this.flat ? '#ff4040' : '#50ff80'; g.lineWidth = 2.5; g.beginPath();
      for (let i = 0; i < W; i++) {
        const idx = (this.ecgX + i) % W;
        const y = 95 - this.ecgData[idx] * 60;
        if (i === 0) g.moveTo(i, y); else g.lineTo(i, y);
      }
      g.stroke();
      g.fillStyle = this.flat ? '#ff4040' : '#50ff80'; g.font = 'bold 22px monospace';
      g.fillText(this.flat ? 'BPM 0  :(' : 'BPM ' + Math.round(60 / U.lerp(0.75, 1.9, U.clamp(this.t / FLATLINE_AT, 0, 1))), 10, 26);
      g.font = '12px monospace'; g.fillText(this.flat ? 'ASYSTOLE' : 'LORD AL — VITALS', 150, 22);
      this.ecgTex.needsUpdate = true;
    }

    render(renderer) { renderer.render(this.scene, this.camera); }
    resize(a) { this.camera.aspect = a; this.camera.updateProjectionMatrix(); }
  }

  LA.Hospital = Hospital;
})(window.LA);

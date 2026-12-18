/* =====================================================================
   school-chars.js — the cast of "Clone Wars: School Escape".
     Killers:   The Clone (default) · Krampus Mouse · Skinwalker Tree
     Survivors: The Janitor (default) · Lord Al (your customised outfit)
   Every body is a small rig of pivots:
     group (feet) → body (hips, leans) → head, arms[shoulder → elbow], legs[hip → knee]
   so one animation routine drives them all: walk, sprint, idle and the
   cutscene poses (phone, horror, attack/bite, stunned, laugh, scream).
   Faces are painted on a CanvasTexture wrapped over the front of the head.
   The Clone is drawn from scratch (no photos are used) in the spirit of the
   reference: forest-green crewneck, dark curly hair, thick brows, wide
   staring eyes and a huge toothy grin, on stretched skinwalker limbs.
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, T = LA.Tex;
  const R = Math.random;

  /* ---------------- painted textures ---------------- */
  const cache = {};
  const once = (k, f) => cache[k] || (cache[k] = f());
  const SKIN = '#d6a07c', SKIN_HEX = 0xd6a07c;

  function faceCanvas(bg) {
    const c = T.canvas(512, 512), g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, 512, 512);
    return [c, g];
  }
  function eye(g, x, y, rx, ry, iris, wide) {
    g.save();
    g.fillStyle = 'rgba(90,40,30,0.25)'; g.beginPath(); g.ellipse(x, y + ry * 0.55, rx * 1.15, ry * 0.9, 0, 0, 7); g.fill(); // shadow under the eye
    g.fillStyle = '#fbf8f2'; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
    g.clip();
    if (wide) { g.strokeStyle = 'rgba(200,30,30,0.5)'; g.lineWidth = 1.4; for (let k = 0; k < 7; k++) { const a = R() * 7; g.beginPath(); g.moveTo(x + Math.cos(a) * rx, y + Math.sin(a) * ry); g.quadraticCurveTo(x + Math.cos(a) * rx * 0.6 + 4, y + Math.sin(a) * ry * 0.6, x + Math.cos(a) * rx * 0.4, y + Math.sin(a) * ry * 0.4); g.stroke(); } }
    g.fillStyle = iris; g.beginPath(); g.arc(x, y, wide ? ry * 0.42 : ry * 0.62, 0, 7); g.fill();
    g.fillStyle = '#050505'; g.beginPath(); g.arc(x, y, wide ? ry * 0.17 : ry * 0.3, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(x - ry * 0.18, y - ry * 0.2, ry * 0.1, 0, 7); g.fill();
    g.restore();
    g.strokeStyle = 'rgba(60,25,15,0.8)'; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y, rx, ry, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
  }
  /** The Clone: wide staring eyes, thick raised brows, a huge toothy grin. */
  function cloneFace(maw) {
    return once('clone' + maw, () => {
      const [c, g] = faceCanvas(SKIN);
      // cheek & nose shading
      const sh = g.createRadialGradient(256, 330, 40, 256, 330, 260); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(90,40,25,0.35)');
      g.fillStyle = sh; g.fillRect(0, 0, 512, 512);
      for (const s of [-1, 1]) { g.fillStyle = 'rgba(200,90,80,0.18)'; g.beginPath(); g.ellipse(256 + s * 120, 340, 46, 30, 0, 0, 7); g.fill(); }
      // eyes: far too wide open
      eye(g, 256 - 74, 262, maw ? 40 : 36, maw ? 34 : 28, maw ? '#5a0a0a' : '#3a2412', true);
      eye(g, 256 + 74, 262, maw ? 40 : 36, maw ? 34 : 28, maw ? '#5a0a0a' : '#3a2412', true);
      // thick, raised eyebrows
      g.strokeStyle = '#1c120c'; g.lineCap = 'round';
      for (const s of [-1, 1]) {
        g.lineWidth = 17; g.beginPath(); g.moveTo(256 + s * 30, 222); g.quadraticCurveTo(256 + s * 74, maw ? 188 : 196, 256 + s * 122, 214); g.stroke();
        g.lineWidth = 3; for (let k = 0; k < 14; k++) { const t = k / 13, x = 256 + s * (32 + t * 88); g.beginPath(); g.moveTo(x, 214 - Math.sin(t * 3.1) * 18); g.lineTo(x + s * 6, 202 - Math.sin(t * 3.1) * 18); g.stroke(); }
      }
      // nose
      g.strokeStyle = 'rgba(110,55,35,0.55)'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(246, 280); g.quadraticCurveTo(236, 320, 244, 332); g.stroke();
      g.fillStyle = 'rgba(80,35,25,0.55)'; g.beginPath(); g.ellipse(240, 334, 7, 4, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(272, 334, 7, 4, 0, 0, 7); g.fill();
      if (!maw) {
        // the grin: a wide crescent packed with big teeth
        g.fillStyle = '#3a0c0c';
        g.beginPath(); g.moveTo(140, 362); g.quadraticCurveTo(256, 352, 372, 362); g.quadraticCurveTo(256, 470, 140, 362); g.fill();
        g.save(); g.beginPath(); g.moveTo(140, 362); g.quadraticCurveTo(256, 352, 372, 362); g.quadraticCurveTo(256, 470, 140, 362); g.clip();
        g.fillStyle = '#c86a6a'; g.fillRect(130, 350, 260, 14);                      // gums
        for (let k = 0; k < 12; k++) {                                              // upper teeth
          const x = 150 + k * 18.5, w = 17; g.fillStyle = k % 2 ? '#f4f0e2' : '#fbf8ee';
          T.roundRect(g, x, 360, w, 34 - Math.abs(k - 5.5) * 1.2, 4); g.fill();
        }
        for (let k = 0; k < 10; k++) { const x = 168 + k * 18, w = 16; g.fillStyle = '#ece6d4'; T.roundRect(g, x, 400 + Math.abs(k - 4.5) * 1.5, w, 30, 4); g.fill(); }
        g.restore();
        g.strokeStyle = '#6a2a22'; g.lineWidth = 5; g.beginPath(); g.moveTo(132, 358); g.quadraticCurveTo(256, 348, 380, 358); g.stroke();
        g.beginPath(); g.moveTo(138, 364); g.quadraticCurveTo(256, 474, 374, 364); g.stroke();
        // dimples / smile lines
        g.strokeStyle = 'rgba(100,45,30,0.5)'; g.lineWidth = 4;
        for (const s of [-1, 1]) { g.beginPath(); g.arc(256 + s * 136, 372, 18, s > 0 ? -1.2 : Math.PI - 0.2, s > 0 ? 0.6 : Math.PI + 1.4); g.stroke(); }
      } else {
        // the bite: a gaping, impossibly wide maw
        g.fillStyle = '#1a0204'; g.beginPath(); g.ellipse(256, 410, 118, 96, 0, 0, 7); g.fill();
        const gr = g.createRadialGradient(256, 430, 10, 256, 420, 110); gr.addColorStop(0, '#000'); gr.addColorStop(1, 'rgba(90,10,14,0.9)');
        g.fillStyle = gr; g.beginPath(); g.ellipse(256, 410, 110, 88, 0, 0, 7); g.fill();
        g.fillStyle = '#f2ecd8';
        for (let k = 0; k < 11; k++) { const a = Math.PI + 0.25 + (k / 10) * (Math.PI - 0.5), x = 256 + Math.cos(a) * 108, y = 410 + Math.sin(a) * 82; g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.lineTo(256 + Math.cos(a) * 78, 410 + Math.sin(a) * 50); g.fill(); }
        for (let k = 0; k < 10; k++) { const a = 0.3 + (k / 9) * (Math.PI - 0.6), x = 256 + Math.cos(a) * 106, y = 410 + Math.sin(a) * 82; g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.lineTo(256 + Math.cos(a) * 80, 410 + Math.sin(a) * 52); g.fill(); }
      }
      return T.toTex(c, { aniso: 8 });
    });
  }
  function janitorFace(scared) {
    return once('jan' + scared, () => {
      const [c, g] = faceCanvas(SKIN);
      const sh = g.createRadialGradient(256, 320, 60, 256, 320, 270); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(90,40,25,0.3)');
      g.fillStyle = sh; g.fillRect(0, 0, 512, 512);
      eye(g, 256 - 70, 266, scared ? 26 : 22, scared ? 20 : 14, '#4a2c16', false);
      eye(g, 256 + 70, 266, scared ? 26 : 22, scared ? 20 : 14, '#4a2c16', false);
      g.strokeStyle = '#21150d'; g.lineCap = 'round'; g.lineWidth = 11;
      for (const s of [-1, 1]) { g.beginPath(); g.moveTo(256 + s * 38, scared ? 226 : 234); g.quadraticCurveTo(256 + s * 72, scared ? 214 : 226, 256 + s * 108, scared ? 232 : 236); g.stroke(); }
      g.strokeStyle = 'rgba(110,55,35,0.5)'; g.lineWidth = 4; g.beginPath(); g.moveTo(248, 282); g.quadraticCurveTo(238, 318, 248, 330); g.stroke();
      g.fillStyle = 'rgba(80,35,25,0.5)'; g.beginPath(); g.ellipse(242, 332, 6, 3.5, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(270, 332, 6, 3.5, 0, 0, 7); g.fill();
      g.strokeStyle = '#7a3a30'; g.lineWidth = 6;
      if (scared) { g.fillStyle = '#3a0c0c'; g.beginPath(); g.ellipse(256, 382, 22, 16, 0, 0, 7); g.fill(); }
      else { g.beginPath(); g.moveTo(222, 374); g.quadraticCurveTo(256, 392, 290, 374); g.stroke(); }
      return T.toTex(c, { aniso: 8 });
    });
  }
  function mouseFace() {
    return once('mouse', () => {
      const [c, g] = faceCanvas('#6d6670');
      for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '40,36,44' : '150,145,155'},0.45)`; g.fillRect(R() * 512, R() * 512, 1, 3 + R() * 5); }
      for (const s of [-1, 1]) {
        const gr = g.createRadialGradient(256 + s * 80, 250, 2, 256 + s * 80, 250, 40); gr.addColorStop(0, '#fff0c0'); gr.addColorStop(0.3, '#ff2010'); gr.addColorStop(1, '#300000');
        g.fillStyle = gr; g.beginPath(); g.ellipse(256 + s * 80, 250, 36, 26, s * 0.35, 0, 7); g.fill();
        g.fillStyle = '#000'; g.beginPath(); g.ellipse(256 + s * 80, 250, 5, 18, 0, 0, 7); g.fill();
      }
      g.strokeStyle = '#1a1418'; g.lineWidth = 12; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(256 + s * 30, 200); g.lineTo(256 + s * 120, 222); g.stroke(); }
      return T.toTex(c, { aniso: 8 });
    });
  }
  function treeFace() {
    return once('tree', () => {
      const [c, g] = faceCanvas('#3a2a1c');
      for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(${R() < 0.5 ? '20,12,6' : '90,66,44'},0.6)`; g.lineWidth = 2 + R() * 3; g.beginPath(); const x = R() * 512; g.moveTo(x, 0); g.bezierCurveTo(x + 20, 170, x - 20, 340, x + 10, 512); g.stroke(); }
      const hole = (x, y, rx, ry) => { const gr = g.createRadialGradient(x, y, 1, x, y, rx); gr.addColorStop(0, '#fff6a0'); gr.addColorStop(0.35, '#ffb020'); gr.addColorStop(1, '#120800'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
      hole(186, 250, 34, 24); hole(326, 250, 34, 24);
      g.fillStyle = '#0a0500'; g.beginPath(); g.moveTo(160, 360);
      for (let k = 0; k <= 12; k++) g.lineTo(160 + k * 16, 360 + (k % 2 ? 26 : 0) + Math.sin(k) * 6);
      for (let k = 12; k >= 0; k--) g.lineTo(160 + k * 16, 430 - (k % 2 ? 22 : 0));
      g.fill();
      return T.toTex(c, { aniso: 8 });
    });
  }
  function knitTex(hex) {
    return once('knit' + hex, () => {
      const c = T.canvas(128, 128), g = c.getContext('2d');
      const base = new THREE.Color(hex);
      for (let y = 0; y < 128; y += 2) for (let x = 0; x < 128; x += 4) {
        const k = 0.82 + ((x + y) % 8 < 4 ? 0.1 : 0) + R() * 0.12;
        g.fillStyle = '#' + base.clone().multiplyScalar(k).getHexString(); g.fillRect(x, y, 4, 2);
      }
      const t = T.toTex(c, { repeat: [3, 3] }); return t;
    });
  }
  function hairTex() {
    return once('hair', () => {
      const c = T.canvas(128, 128), g = c.getContext('2d');
      g.fillStyle = '#1e140e'; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(${R() < 0.5 ? '70,50,36' : '6,4,2'},0.7)`; g.lineWidth = 1.5; g.beginPath(); g.arc(R() * 128, R() * 128, 3 + R() * 5, R() * 6, R() * 6 + 3); g.stroke(); }
      return T.toTex(c, { repeat: [2, 2] });
    });
  }
  function barkTex() {
    return once('bark', () => {
      const c = T.canvas(128, 256), g = c.getContext('2d');
      g.fillStyle = '#3a2a1c'; g.fillRect(0, 0, 128, 256);
      for (let i = 0; i < 50; i++) { g.strokeStyle = `rgba(${R() < 0.5 ? '16,10,6' : '92,70,48'},0.7)`; g.lineWidth = 2 + R() * 3; g.beginPath(); const x = R() * 128; g.moveTo(x, 0); g.bezierCurveTo(x + 10, 80, x - 10, 170, x + 5, 256); g.stroke(); }
      return T.toTex(c, { repeat: [2, 1] });
    });
  }
  function furTex() {
    return once('fur', () => {
      const c = T.canvas(128, 128), g = c.getContext('2d');
      g.fillStyle = '#5c5660'; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '30,26,34' : '140,134,146'},0.5)`; g.fillRect(R() * 128, R() * 128, 1, 2 + R() * 4); }
      return T.toTex(c, { repeat: [3, 3] });
    });
  }
  function phoneTex() {
    return once('phone', () => {
      const c = T.canvas(256, 512), g = c.getContext('2d');
      const gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, '#20345c'); gr.addColorStop(1, '#0c1222');
      g.fillStyle = gr; g.fillRect(0, 0, 256, 512);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '200 64px Arial, sans-serif'; g.fillText('11:47', 128, 110);
      g.font = '18px Arial'; g.fillText('Friday 18 December', 128, 140);
      g.fillStyle = 'rgba(255,255,255,0.93)'; T.roundRect(g, 14, 190, 228, 150, 18); g.fill();
      g.fillStyle = '#d01818'; T.roundRect(g, 26, 202, 36, 36, 8); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 26px Arial'; g.fillText('!', 44, 230);
      g.fillStyle = '#d01818'; g.textAlign = 'left'; g.font = 'bold 17px Arial'; g.fillText('EMERGENCY ALERT', 72, 226);
      g.fillStyle = '#111'; g.font = 'bold 17px Arial';
      ["IT'S IN THE SCHOOL.", 'GET THE KEYS AND', 'ESCAPE THROUGH', 'THE EXIT.'].forEach((l, i) => g.fillText(l, 26, 266 + i * 20));
      return T.toTex(c, { noMip: true });
    });
  }

  /* ---------------- materials ---------------- */
  const mats = {};
  const M = (key, make) => mats[key] || (mats[key] = make());
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.8 }, o));
  const skinMat = () => M('skin', () => std({ color: SKIN_HEX, roughness: 0.7 }));
  const faceMat = (key, tex) => M('face' + key, () => std({ map: tex, roughness: 0.65 }));

  /* ---------------- the generic rig ---------------- */
  const SPH = new THREE.SphereGeometry(1, 16, 12);
  const BOXG = new THREE.BoxGeometry(1, 1, 1);
  const capsules = {};
  const cap = (r, len) => { const k = r.toFixed(3) + ':' + len.toFixed(3); return capsules[k] || (capsules[k] = new THREE.CapsuleGeometry(r, len, 4, 10)); };
  function mesh(geo, mat, parent, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); parent.add(m); return m;
  }
  /** Face patch: the front ~140° of an ellipsoid head. */
  const FACE_GEO = new THREE.SphereGeometry(1, 24, 18, Math.PI * 1.5 - 1.25, 2.5, 0.3, 2.2);

  /**
   * s: { hipY, thigh, shin, legR, hipW, torso, torsoR, shoulderW, upper, fore, armR, handR,
   *      head: [rx, ry, rz], neck, top, sleeve, pants, shoe, face (material), hair (fn) }
   */
  function humanoid(s) {
    const group = new THREE.Group();
    const body = new THREE.Group(); body.position.y = s.hipY; group.add(body);
    const rig = { group, body, arms: [], legs: [], s, phase: R() * 6, poseW: 0, pose: null, t: 0 };
    // torso
    rig.torsoMesh = mesh(cap(s.torsoR, s.torso), s.top, body, 0, s.torso / 2 + s.torsoR * 0.4, 0, 1, 1, 0.72);
    mesh(cap(s.torsoR * 0.92, 0.04), s.pants, body, 0, 0.02, 0, 1, 1, 0.72); // hips
    // neck + head
    const neckY = s.torso + s.torsoR * 1.1;
    mesh(cap(0.055, s.neck), skinMat(), body, 0, neckY + s.neck * 0.3, 0);
    const head = new THREE.Group(); head.position.set(0, neckY + s.neck + s.head[1] * 0.85, 0); body.add(head);
    rig.head = head;
    rig.skull = mesh(SPH, s.skin || skinMat(), head, 0, 0, 0, s.head[0], s.head[1], s.head[2]);
    rig.face = mesh(FACE_GEO, s.face, head, 0, 0, 0, s.head[0] * 1.012, s.head[1] * 1.012, s.head[2] * 1.012);
    if (s.hair) s.hair(head, s);
    // arms: shoulder → upper arm → elbow → forearm → hand
    for (const sx of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(sx * s.shoulderW / 2, s.torso + s.torsoR * 0.35, 0); body.add(sh);
      mesh(cap(s.armR, s.upper), s.sleeve, sh, 0, -s.upper / 2, 0);
      const el = new THREE.Group(); el.position.y = -s.upper; sh.add(el);
      mesh(cap(s.armR * 0.88, s.fore), s.sleeve, el, 0, -s.fore / 2, 0);
      if (s.cuff) mesh(cap(s.armR * 1.02, 0.02), s.cuff, el, 0, -s.fore + 0.02, 0);
      const hand = new THREE.Group(); hand.position.y = -s.fore - s.handR * 0.6; el.add(hand);
      mesh(SPH, s.hand || skinMat(), hand, 0, -s.handR * 0.4, 0, s.handR * 0.7, s.handR * 1.25, s.handR * 0.45);
      if (s.fingers) s.fingers(hand, sx);
      rig.arms.push({ sh, el, hand, sx });
    }
    // legs: hip → thigh → knee → shin → foot
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(sx * s.hipW / 2, s.hipY, 0); group.add(hip);
      mesh(cap(s.legR, s.thigh), s.pants, hip, 0, -s.thigh / 2, 0);
      const knee = new THREE.Group(); knee.position.y = -s.thigh; hip.add(knee);
      mesh(cap(s.legR * 0.85, s.shin), s.pants, knee, 0, -s.shin / 2, 0);
      mesh(BOXG, s.shoe, knee, 0, -s.shin - s.legR * 0.6, -0.05, 0.11, 0.08, 0.27);
      rig.legs.push({ hip, knee, sx });
    }
    rig.height = s.hipY + neckY + s.neck + s.head[1] * 2;
    rig.eyeY = s.hipY + neckY + s.neck + s.head[1] * 0.95;
    return rig;
  }
  /** Short, dark, curly hair: a cap of little bumpy curls. */
  function curls(head, s, volume = 1) {
    const hm = M('hair', () => std({ map: hairTex(), color: 0x2a1d14, roughness: 0.95 }));
    const [rx, ry, rz] = s.head;
    for (let k = 0; k < 46 * volume; k++) {
      const a = R() * Math.PI * 2, b = R() * 1.05;               // b = angle from the top
      if (Math.sin(a) < -0.35 && b > 0.62) continue;             // keep the forehead clear (front = -z)
      const r = 0.045 + R() * 0.03 * volume;
      mesh(SPH, hm, head, Math.cos(a) * Math.sin(b) * rx * 1.02, Math.cos(b) * ry * 1.0 + 0.01, Math.sin(a) * Math.sin(b) * rz * 1.02, r, r * 0.8, r);
    }
    mesh(SPH, hm, head, 0, ry * 0.3, rz * 0.12, rx * 1.0, ry * 0.75, rz * 0.95); // the dense cap underneath (kept off the forehead)
    // sideburns
    for (const sx of [-1, 1]) mesh(SPH, hm, head, sx * rx * 0.92, -ry * 0.05, rz * 0.12, 0.03, 0.07, 0.05);
  }

  /* ---------------- the skins ---------------- */
  const SKINS = {
    /** THE CLONE — lanky, hunched, arms hanging past its knees. */
    clone() {
      const green = M('cloneGreen', () => std({ map: knitTex('#2f5e36'), color: 0xffffff, roughness: 0.92, emissive: 0x200000, emissiveIntensity: 1 }));
      const rib = M('cloneRib', () => std({ color: 0x24492a, roughness: 0.9, emissive: 0x180000 }));
      const pants = M('clonePants', () => std({ color: 0x23252b, roughness: 0.85 }));
      const shoe = M('cloneShoe', () => std({ color: 0x141414, roughness: 0.6 }));
      const rig = humanoid({
        hipY: 1.22, thigh: 0.58, shin: 0.58, legR: 0.062, hipW: 0.22,
        torso: 0.58, torsoR: 0.18, shoulderW: 0.5, upper: 0.6, fore: 0.6, armR: 0.052, handR: 0.11,
        head: [0.125, 0.155, 0.135], neck: 0.08, top: green, sleeve: green, cuff: rib, pants, shoe,
        face: faceMat('clone', cloneFace(false)),
        hair: (h, s) => curls(h, s, 1.25),
        fingers: (hand, sx) => { for (let k = 0; k < 4; k++) mesh(cap(0.012, 0.11), skinMat(), hand, (k - 1.5) * 0.022, -0.17, 0, 1, 1, 1, 0, 0, sx * 0.05); },
      });
      // crewneck: green rib collar with a dark undershirt collar peeking out
      const neckY = rig.s.torso + rig.s.torsoR * 1.1;
      mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 18), rib, rig.body, 0, neckY - 0.04, 0, 1, 1, 0.9, Math.PI / 2);
      mesh(new THREE.TorusGeometry(0.068, 0.012, 6, 16), M('under', () => std({ color: 0x15161a })), rig.body, 0, neckY - 0.015, -0.004, 1, 1, 0.9, Math.PI / 2);
      mesh(cap(0.19, 0.03), rib, rig.body, 0, 0.1, 0, 1, 1, 0.74); // waistband
      rig.faceGrin = rig.face.material; rig.faceMaw = faceMat('cloneMaw', cloneFace(true));
      rig.kind = 'clone'; rig.lanky = 1;
      return rig;
    },
    /** KRAMPUS MOUSE — a hunched grey rat-thing with horns and a long tail. */
    mouse() {
      const fur = M('fur', () => std({ map: furTex(), roughness: 1 }));
      const dark = M('furDark', () => std({ color: 0x2a262c, roughness: 1 }));
      const rig = humanoid({
        hipY: 1.0, thigh: 0.5, shin: 0.5, legR: 0.1, hipW: 0.3,
        torso: 0.62, torsoR: 0.3, shoulderW: 0.68, upper: 0.55, fore: 0.55, armR: 0.075, handR: 0.12,
        head: [0.2, 0.19, 0.25], neck: 0.06, top: fur, sleeve: fur, pants: fur, shoe: dark, skin: fur, hand: dark,
        face: faceMat('mouse', mouseFace()),
        fingers: (hand) => { for (let k = 0; k < 4; k++) mesh(new THREE.ConeGeometry(0.014, 0.12, 6), M('claw', () => std({ color: 0xe8e0cc })), hand, (k - 1.5) * 0.028, -0.2, 0, 1, 1, 1, Math.PI); },
      });
      const h = rig.head;
      mesh(new THREE.ConeGeometry(0.11, 0.32, 12), fur, h, 0, -0.05, -0.33, 1, 1, 0.8, -Math.PI / 2);         // snout
      mesh(SPH, M('nose', () => std({ color: 0x3a1418, roughness: 0.3 })), h, 0, -0.05, -0.49, 0.04, 0.035, 0.03);
      for (const sx of [-1, 1]) {
        mesh(SPH, fur, h, sx * 0.17, 0.2, 0.04, 0.13, 0.15, 0.03, 0, sx * 0.4);                              // ears
        mesh(new THREE.ConeGeometry(0.035, 0.28, 8), M('horn', () => std({ color: 0x2a2018, roughness: 0.5 })), h, sx * 0.1, 0.24, -0.02, 1, 1, 1, -0.4, 0, -sx * 0.5); // horns
        mesh(SPH, M('mouseEye', () => new THREE.MeshBasicMaterial({ color: 0xff3018 })), h, sx * 0.075, 0.04, -0.215, 0.028, 0.02, 0.012);
      }
      const tail = new THREE.Group(); tail.position.set(0, 0.05, 0.25); rig.body.add(tail);
      for (let k = 0; k < 8; k++) mesh(cap(0.03 - k * 0.003, 0.18), M('tail', () => std({ color: 0xb08890, roughness: 0.6 })), tail, 0, -0.05 - k * 0.07, 0.12 + k * 0.15, 1, 1, 1, 1.1 + k * 0.05);
      rig.tail = tail;
      rig.body.rotation.x = -0.25;
      rig.kind = 'mouse'; rig.lanky = 0.6;
      return rig;
    },
    /** SKINWALKER TREE — bark body, twig limbs, a crown of black pine and burning eyes. */
    tree() {
      const bark = M('bark', () => std({ map: barkTex(), roughness: 1 }));
      const pine = M('pine', () => std({ color: 0x0e2214, roughness: 1 }));
      const rig = humanoid({
        hipY: 1.25, thigh: 0.62, shin: 0.62, legR: 0.07, hipW: 0.24,
        torso: 0.75, torsoR: 0.2, shoulderW: 0.56, upper: 0.66, fore: 0.66, armR: 0.045, handR: 0.08,
        head: [0.16, 0.2, 0.16], neck: 0.1, top: bark, sleeve: bark, pants: bark, shoe: bark, skin: bark, hand: bark,
        face: faceMat('tree', treeFace()),
        fingers: (hand, sx) => { for (let k = 0; k < 5; k++) mesh(cap(0.01, 0.22), bark, hand, (k - 2) * 0.03, -0.2, 0, 1, 1, 1, 0, 0, (k - 2) * 0.25 * sx); },
      });
      for (let k = 0; k < 4; k++) mesh(new THREE.ConeGeometry(0.34 - k * 0.07, 0.36, 9), pine, rig.head, 0, 0.18 + k * 0.17, 0.05, 1, 1, 1);
      for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) mesh(cap(0.012, 0.3), bark, rig.body, sx * (0.25 + k * 0.05), 0.55 + k * 0.12, 0.05, 1, 1, 1, 0, 0, sx * (1 + k * 0.3));
      rig.kind = 'tree'; rig.lanky = 0.85;
      return rig;
    },
    /** THE JANITOR — navy zip-up coveralls, grey name patch, white tee, a broom on the back. */
    janitor() {
      const suit = M('suit', () => std({ map: knitTex('#1d2638'), color: 0xffffff, roughness: 0.9 }));
      const suitDark = M('suitDark', () => std({ color: 0x141a28, roughness: 0.9 }));
      const shoe = M('jShoe', () => std({ color: 0x1a1210, roughness: 0.55 }));
      const rig = humanoid({
        hipY: 0.9, thigh: 0.43, shin: 0.43, legR: 0.07, hipW: 0.2,
        torso: 0.48, torsoR: 0.17, shoulderW: 0.42, upper: 0.3, fore: 0.28, armR: 0.055, handR: 0.07,
        head: [0.11, 0.135, 0.12], neck: 0.06, top: suit, sleeve: suit, pants: suit, shoe,
        face: faceMat('jan', janitorFace(false)),
        hair: (h, s) => curls(h, s, 0.8),
      });
      const b = rig.body, neckY = rig.s.torso + rig.s.torsoR * 1.1;
      // white t-shirt under a dark collar
      mesh(new THREE.TorusGeometry(0.07, 0.018, 8, 16), M('tee', () => std({ color: 0xf2f2ee })), b, 0, neckY - 0.03, -0.005, 1, 1, 0.9, Math.PI / 2);
      for (const sx of [-1, 1]) mesh(BOXG, suitDark, b, sx * 0.07, neckY - 0.07, -0.1, 0.08, 0.025, 0.07, 0.5, 0, sx * 0.5);
      // zip, two buttoned chest pockets, the grey name patch on the left chest
      mesh(BOXG, M('zip', () => std({ color: 0xb8bcc4, metalness: 0.7, roughness: 0.3 })), b, 0, 0.36, -0.13, 0.012, 0.48, 0.01);
      for (const sx of [-1, 1]) {
        mesh(BOXG, suitDark, b, sx * 0.085, 0.46, -0.122, 0.09, 0.1, 0.012);
        mesh(SPH, M('btn', () => std({ color: 0x3a3a40 })), b, sx * 0.085, 0.5, -0.132, 0.008, 0.008, 0.005);
      }
      mesh(BOXG, M('patch', () => std({ color: 0x8c9096, roughness: 0.8 })), b, -0.085, 0.56, -0.124, 0.09, 0.035, 0.01);
      mesh(cap(0.175, 0.03), suitDark, b, 0, 0.12, 0, 1, 1, 0.74); // belt line
      // the broom, slung across the back
      const broom = new THREE.Group(); broom.position.set(0, 0.35, 0.15); broom.rotation.set(0, 0, 0.7); b.add(broom);
      mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.45, 8), M('broomWood', () => std({ color: 0xa87444, roughness: 0.6 })), broom, 0, 0, 0);
      mesh(BOXG, M('bristle', () => std({ color: 0xc8a050, roughness: 1 })), broom, 0, -0.78, 0, 0.32, 0.12, 0.06);
      mesh(BOXG, M('broomBlock', () => std({ color: 0x6a3a20 })), broom, 0, -0.7, 0, 0.34, 0.05, 0.07);
      rig.broom = broom;
      rig.faceCalm = rig.face.material; rig.faceScared = faceMat('janScared', janitorFace(true));
      rig.kind = 'janitor'; rig.lanky = 0;
      return rig;
    },
    /** LORD AL — the player's customised royal outfit (built by LA.Avatar). */
    lordal(look) {
      const p = LA.Avatar.build(look, { pose: 'stand' });
      const rig = {
        group: p.group, body: p.upper, head: p.head, parts: p, phase: R() * 6, poseW: 0, t: 0,
        arms: p.arms.map((sh, i) => ({ sh, el: null, hand: null, sx: i ? 1 : -1 })),
        legs: p.legs.map((hip, i) => ({ hip, knee: null, sx: i ? 1 : -1 })),
        kind: 'lordal', lanky: 0, height: 1.95, eyeY: 1.72,
      };
      return rig;
    },
  };

  /** Build a character: kind = clone|mouse|tree|janitor|lordal. */
  function build(kind, look) {
    const rig = (SKINS[kind] || SKINS.janitor)(look);
    rig.group.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    return rig;
  }

  /* ---------------- animation ----------------
     o: { speed (m/s), run (bool), pose: null|'phone'|'horror'|'attack'|'stunned'|'laugh'|'scream'|'look', poseT, look: yaw offset for the head } */
  function animate(rig, dt, o) {
    rig.t += dt;
    const sp = o.speed || 0, run = !!o.run && sp > 0.5, L = rig.lanky || 0;
    const moving = sp > 0.15;
    rig.phase += dt * (moving ? (run ? 9.5 : 6.2) * (L > 0.5 ? 0.85 : 1) : 0);
    const ph = rig.phase, amp = moving ? U.clamp(sp / (run ? 6 : 4), 0.3, 1) : 0;
    rig.poseW = U.damp(rig.poseW, o.pose ? 1 : 0, o.pose === 'attack' ? 18 : 7, dt);
    const lean = U.damp(rig.lean || 0, run ? (L ? -0.5 : -0.25) : L ? -0.16 : 0, 6, dt); rig.lean = lean;
    const base = rig.kind === 'mouse' ? -0.25 : 0;
    // ---- gait
    const legA = (run ? 0.85 : 0.5) * amp;
    let bx = base + lean, bz = 0, hx = 0, hy = o.look || 0, hz = 0, gy = 0;
    const arm = [], leg = [];
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, p = ph + (i ? Math.PI : 0);
      leg.push({ hip: Math.sin(p) * legA - (run && L ? 0.25 : 0), knee: -Math.max(0, Math.sin(p + 1.3)) * (run ? 1.3 : 0.7) * amp - (run && L ? 0.35 : 0) });
      let ax, az, ex;
      if (L) {
        // the Clone's loose, uneven, swinging arms
        const uneven = 1 + 0.35 * Math.sin(ph * 0.5 + i * 2);
        ax = -Math.sin(p) * (run ? 1.5 : 0.95) * amp * uneven + (run ? 0.6 : 0.12);
        az = s * (0.12 + Math.abs(Math.sin(p)) * (run ? 0.45 : 0.22) * amp);
        ex = (run ? 0.9 + Math.sin(p * 2) * 0.5 : 0.15 + Math.max(0, Math.sin(p)) * 0.4) * (moving ? 1 : 0.4);
      } else {
        ax = -Math.sin(p) * (run ? 1.0 : 0.55) * amp + (run ? 0.3 : 0);
        az = s * 0.06;
        ex = run ? 1.3 : 0.25 + Math.max(0, -Math.sin(p)) * 0.3 * amp;
      }
      arm.push({ x: ax, z: az, e: ex });
    }
    gy = moving ? Math.abs(Math.sin(ph)) * (run ? 0.07 : 0.035) : Math.sin(rig.t * 1.6) * 0.008;
    if (run && L) gy -= 0.12;                                     // it drops low when it sprints
    if (L) {                                                      // jerky posture + head twitches
      bz = Math.sin(ph * 0.5) * 0.06 + (Math.sin(rig.t * 13.7) > 0.96 ? 0.08 : 0);
      hz = Math.sin(rig.t * 0.7) * 0.15 + (Math.sin(rig.t * 9.1) > 0.97 ? 0.3 : 0);
      hx = run ? 0.35 : 0.1;
    } else if (rig.kind !== 'lordal') { bz = moving ? Math.sin(ph) * 0.03 : 0; }
    // ---- poses (blended over the gait)
    const w = rig.poseW, pt = o.poseT || 0;
    if (w > 0.001 && (o.pose || rig.lastPose)) {
      const pose = o.pose || rig.lastPose;
      const P = posePose(pose, pt, rig);
      if (P.bx !== undefined) bx = U.lerp(bx, P.bx, w);
      if (P.bz !== undefined) bz = U.lerp(bz, P.bz, w);
      if (P.hx !== undefined) hx = U.lerp(hx, P.hx, w);
      if (P.hy !== undefined) hy = U.lerp(hy, P.hy, w);
      if (P.hz !== undefined) hz = U.lerp(hz, P.hz, w);
      if (P.gy !== undefined) gy = U.lerp(gy, P.gy, w);
      for (let i = 0; i < 2; i++) {
        const a = P.arms && P.arms[i];
        if (a) { arm[i].x = U.lerp(arm[i].x, a[0], w); arm[i].z = U.lerp(arm[i].z, a[1], w); arm[i].e = U.lerp(arm[i].e, a[2], w); }
        const l = P.legs && P.legs[i];
        if (l) { leg[i].hip = U.lerp(leg[i].hip, l[0], w); leg[i].knee = U.lerp(leg[i].knee, l[1], w); }
      }
    }
    if (o.pose) rig.lastPose = o.pose;
    // ---- apply
    if (rig.kind === 'lordal') { bx *= 0.3; bz *= 0.3; }   // his robe pivots at the floor: keep it subtle
    rig.body.rotation.x = bx; rig.body.rotation.z = bz;
    rig.head.rotation.set(hx, hy, hz);
    if (rig.kind === 'lordal') rig.group.position.y = gy; else rig.body.position.y = rig.s.hipY + gy;
    for (let i = 0; i < 2; i++) {
      const A = rig.arms[i], Lg = rig.legs[i];
      A.sh.rotation.x = arm[i].x; A.sh.rotation.z = arm[i].z;
      if (A.el) A.el.rotation.x = arm[i].e;
      Lg.hip.rotation.x = leg[i].hip;
      if (Lg.knee) Lg.knee.rotation.x = leg[i].knee;
      if (rig.kind !== 'lordal') Lg.hip.position.y = rig.s.hipY + Math.min(0, gy);
    }
    if (rig.tail) rig.tail.rotation.y = Math.sin(rig.t * 3) * 0.4;
  }
  function posePose(pose, t, rig) {
    const S = (f, a) => Math.sin(t * f) * a;
    switch (pose) {
      case 'phone': return { arms: [[0.2, -0.1, 0.3], [1.15, -0.25, 1.65]], hx: 0.45, hy: 0 };                         // holding a phone to read it
      case 'horror': return { arms: [[1.6 + S(9, 0.08), -0.35, 1.95], [1.6 + S(10, 0.08), 0.35, 1.95]], hx: -0.1, bx: 0.12, gy: -0.03 }; // hands to the face
      case 'look': return { hy: rig.lookYaw || 0, hx: -0.05 };
      case 'attack': return { arms: [[2.1, -0.25, 0.25], [2.1, 0.25, 0.25]], bx: -0.55, hx: -0.4, gy: -0.1 };              // the lunge
      case 'stunned': return { arms: [[0.1, -0.5, 0.2], [0.1, 0.5, 0.2]], hz: S(6, 0.5), hx: 0.5, bx: 0.15 + S(4, 0.1), bz: S(5, 0.15), gy: -0.15, legs: [[0.2, -0.6], [-0.1, -0.4]] };
      case 'laugh': return { arms: [[0.3 + S(14, 0.15), -0.45, 0.6], [0.3 + S(14, 0.15), 0.45, 0.6]], hx: -0.75 + S(13, 0.12), bx: 0.15 + S(13, 0.06), bz: S(7, 0.05), gy: S(13, 0.03) };
      case 'scream': return { arms: [[0.5, -1.2, 0.5], [0.5, 1.2, 0.5]], hx: -0.35 + S(30, 0.05), bx: -0.25, gy: -0.05 };
      case 'cower': return { arms: [[1.2, -0.3, 2.0], [1.2, 0.3, 2.0]], bx: 0.25, hx: 0.4, gy: -0.25, legs: [[0.7, -1.3], [0.6, -1.2]] };
      default: return {};
    }
  }

  /* ---------------- scream x-ray: everyone glows red through walls ---------------- */
  const XRAY = new THREE.MeshBasicMaterial({ color: 0xff1a1a, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false });
  function setXray(rig, on, opacity) {
    if (on && !rig.xray) {
      rig.xray = [];
      const list = [];
      rig.group.traverse((o) => { if (o.isMesh && !o.userData.noX) list.push(o); });
      for (const m of list) { const x = new THREE.Mesh(m.geometry, XRAY); x.renderOrder = 999; x.userData.noX = true; x.frustumCulled = false; m.add(x); rig.xray.push(x); }
    }
    if (rig.xray) for (const x of rig.xray) x.visible = on;
    if (on && opacity !== undefined) XRAY.opacity = opacity;
  }

  /** A headless body lying flat where its owner was caught. */
  function corpse(kind, look) {
    const rig = build(kind, look);
    rig.head.visible = false;
    if (rig.parts && rig.parts.crown) rig.parts.crown.visible = false;
    // a dark stump where the head was
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 10), M('stump', () => std({ color: 0x4a0608, roughness: 0.4 })));
    neck.position.copy(rig.head.position); neck.position.y -= (rig.kind === 'lordal' ? 0.12 : 0.1); rig.body.add(neck);
    for (const a of rig.arms) { a.sh.rotation.z = a.sx * 0.9; a.sh.rotation.x = 0.2; }
    for (const l of rig.legs) { l.hip.rotation.z = l.sx * 0.12; }
    const holder = new THREE.Group();
    rig.group.rotation.x = Math.PI / 2;           // lying on its back, feet towards +z
    rig.group.position.set(0, 0.16, -0.85);
    holder.add(rig.group);
    // a dark stain under the neck
    const stain = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), M('stain', () => new THREE.MeshStandardMaterial({ color: 0x2a0204, roughness: 0.25, transparent: true, opacity: 0.85, depthWrite: false })));
    stain.rotation.x = -Math.PI / 2; stain.position.set(0, 0.012, -2.0 + (rig.kind === 'clone' ? -0.3 : 0)); stain.scale.set(1, 0.7, 1);
    holder.add(stain);
    rig.holder = holder;
    return rig;
  }

  /** A phone with the emergency alert on its lock screen. */
  function phone() {
    const g = new THREE.Group();
    mesh(BOXG, M('phoneBody', () => std({ color: 0x101014, roughness: 0.3, metalness: 0.4 })), g, 0, 0, 0, 0.075, 0.155, 0.009);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.143), new THREE.MeshBasicMaterial({ map: phoneTex(), toneMapped: false }));
    scr.position.z = -0.0047; scr.rotation.y = Math.PI; g.add(scr);
    return g;
  }

  /** First-person view-model attached to the camera. role: 'surv' | 'killer'. */
  function viewmodel(role, kind, look) {
    const g = new THREE.Group();
    const parts = { group: g, role, kind };
    if (role === 'surv') {
      const sleeve = kind === 'lordal' ? std({ color: new THREE.Color(LA.Look.robeHex(look)), roughness: 0.6 }) : M('suit', () => std({ color: 0x1d2638 }));
      const arm = new THREE.Group(); arm.position.set(0.2, -0.2, -0.42); g.add(arm);
      mesh(cap(0.045, 0.32), sleeve, arm, 0.02, -0.02, 0.18, 1, 1, 1, Math.PI / 2 - 0.15, 0, 0.1);
      mesh(SPH, skinMat(), arm, 0, 0.0, -0.02, 0.05, 0.045, 0.06);
      const torch = new THREE.Group(); torch.position.set(0, 0.03, -0.08); arm.add(torch);
      mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 12), M('torch', () => std({ color: 0x6a707a, roughness: 0.35, metalness: 0.5 })), torch, 0, 0, 0, 1, 1, 1, Math.PI / 2);
      mesh(new THREE.CylinderGeometry(0.038, 0.024, 0.06, 14), M('torch', () => std({ color: 0x2a2c30 })), torch, 0, 0, -0.13, 1, 1, 1, Math.PI / 2);
      parts.lens = mesh(new THREE.CircleGeometry(0.033, 14), M('lens', () => new THREE.MeshBasicMaterial({ color: 0xfff6dc })), torch, 0, 0, -0.161, 1, 1, 1, 0, Math.PI);
      parts.arm = arm; parts.torch = torch;
    } else {
      const sleeveMat = kind === 'clone' ? M('cloneGreen', () => std({ color: 0x2f5e36 })) : kind === 'mouse' ? M('fur', () => std({ color: 0x5c5660 })) : M('bark', () => std({ color: 0x3a2a1c }));
      const handMat = kind === 'clone' ? skinMat() : kind === 'mouse' ? M('furDark', () => std({ color: 0x2a262c })) : sleeveMat;
      parts.arms = [];
      for (const sx of [-1, 1]) {
        const a = new THREE.Group(); a.position.set(sx * 0.3, -0.42, -0.2); g.add(a);
        mesh(cap(0.05, 0.55), sleeveMat, a, 0, 0, -0.1, 1, 1, 1, Math.PI / 2 - 0.5, 0, 0);
        const hand = new THREE.Group(); hand.position.set(0, 0.16, -0.38); hand.rotation.set(-0.35, 0, sx * 0.25); a.add(hand);
        mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.07, 12), kind === 'clone' ? M('cloneRib', () => std({ color: 0x264d2c, roughness: 0.95 })) : sleeveMat, hand, 0, 0, 0.07, 1, 1, 1, Math.PI / 2); // cuff
        mesh(SPH, handMat, hand, 0, 0, 0, 0.042, 0.022, 0.06);
        const fl = kind === 'clone' ? 0.15 : 0.1; // the Clone's fingers are too long
        for (let k = 0; k < 4; k++) {
          const f = kind === 'mouse' ? new THREE.ConeGeometry(0.012, 0.1, 6) : cap(0.0085, fl);
          mesh(f, kind === 'mouse' ? M('claw', () => std({ color: 0xe8e0cc })) : handMat, hand, (k - 1.5) * 0.019, -0.004 - Math.abs(k - 1.5) * 0.004, -0.05 - fl * 0.5, 1, 1, 1, kind === 'mouse' ? -Math.PI / 2 : Math.PI / 2 + 0.25 + k * 0.05, 0, (k - 1.5) * 0.06);
        }
        mesh(cap(0.009, fl * 0.6), handMat, hand, -sx * 0.038, 0, -0.03, 1, 1, 1, Math.PI / 2, 0, -sx * 0.7); // thumb
        parts.arms.push(a);
      }
    }
    g.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.renderOrder = 5; } });
    return parts;
  }

  LA.SchoolChars = { build, animate, setXray, corpse, phone, viewmodel, cloneFace, SKINS: Object.keys(SKINS) };
})(window.LA);

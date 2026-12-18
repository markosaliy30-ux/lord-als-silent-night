/* =====================================================================
   school-chars.js — the cast of "Clone Wars: School Escape".
     Killers:   Clone Evan (default) · Krampus Mouse · Skinwalker Tree
     Survivors: Janitor Hurreye (default) · Lord Al (your customised outfit)
   Bodies are sculpted, not stacked boxes: a lathed torso with a real chest,
   waist and shoulder line, tapered limbs with rounded sphere joints
   (shoulders, elbows, wrists, hips, knees, ankles), rounded shoes, shaped
   collars and clustered-curl hair merged into one mesh. Every body is a
   rig of pivots:
     group (feet) → body (hips, leans) → head (→ jaw), arms[shoulder → elbow → hand], legs[hip → knee]
   so one animation routine drives them all: walk, sprint, idle and the
   cutscene poses (phone, horror, attack/bite, stunned, laugh, scream).
   Faces are painted on a CanvasTexture wrapped over the front of the head;
   the lower face is a separate hinged jaw, so the mouth really opens.
   Both characters are drawn from scratch: no photos are used.
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, T = LA.Tex;
  const R = Math.random;

  /* ---------------- painted textures ---------------- */
  const cache = {};
  const once = (k, f) => cache[k] || (cache[k] = f());
  const SKIN = '#d6a07c';                       // the default (Lord Al's arms in first person)
  const EVAN_SKIN = '#c79a7e', HURREYE_SKIN = '#6e442b';

  function faceCanvas(bg) {
    const c = T.canvas(512, 512), g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, 512, 512);
    return [c, g];
  }
  function eye(g, x, y, rx, ry, iris, wide, lid = 'rgba(60,25,15,0.85)') {
    g.save();
    g.fillStyle = 'rgba(40,16,10,0.28)'; g.beginPath(); g.ellipse(x, y + ry * 0.55, rx * 1.18, ry * 0.95, 0, 0, 7); g.fill(); // socket shadow
    g.fillStyle = '#f6f2ea'; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
    g.clip();
    if (wide) { g.strokeStyle = 'rgba(200,30,30,0.55)'; g.lineWidth = 1.4; for (let k = 0; k < 9; k++) { const a = R() * 7; g.beginPath(); g.moveTo(x + Math.cos(a) * rx, y + Math.sin(a) * ry); g.quadraticCurveTo(x + Math.cos(a) * rx * 0.6 + 4, y + Math.sin(a) * ry * 0.6, x + Math.cos(a) * rx * 0.4, y + Math.sin(a) * ry * 0.4); g.stroke(); } }
    const ir = wide ? ry * 0.42 : ry * 0.66;
    const ig = g.createRadialGradient(x, y, ir * 0.2, x, y, ir); ig.addColorStop(0, iris); ig.addColorStop(1, '#120a06');
    g.fillStyle = ig; g.beginPath(); g.arc(x, y, ir, 0, 7); g.fill();
    g.fillStyle = '#050505'; g.beginPath(); g.arc(x, y, wide ? ry * 0.16 : ry * 0.3, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.92)'; g.beginPath(); g.arc(x - ry * 0.2, y - ry * 0.22, ry * 0.11, 0, 7); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x - rx, y - ry, rx * 2, ry * 0.25);          // upper-lid shadow on the white
    g.restore();
    g.strokeStyle = lid; g.lineWidth = 3.5; g.beginPath(); g.ellipse(x, y, rx, ry, 0, Math.PI * 1.04, Math.PI * 1.96); g.stroke();
  }
  /** Clone Evan: wide-open staring eyes, thick expressive brows, a huge toothy grin. */
  function cloneFace(maw) {
    return once('clone' + maw, () => {
      const [c, g] = faceCanvas(EVAN_SKIN);
      const sh = g.createRadialGradient(256, 300, 50, 256, 320, 270); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(80,40,26,0.42)');
      g.fillStyle = sh; g.fillRect(0, 0, 512, 512);
      for (const s of [-1, 1]) { g.fillStyle = 'rgba(190,90,78,0.16)'; g.beginPath(); g.ellipse(256 + s * 122, 338, 46, 30, 0, 0, 7); g.fill(); }
      // light stubble shadow round the jaw
      for (let k = 0; k < 900; k++) { const a = R() * Math.PI, r = 150 + R() * 70; g.fillStyle = 'rgba(40,30,24,0.08)'; g.fillRect(256 + Math.cos(a) * r * 0.85, 330 + Math.sin(a) * r * 0.75, 1.5, 1.5); }
      eye(g, 256 - 76, 258, maw ? 42 : 38, maw ? 36 : 31, maw ? '#6a0c0c' : '#4a2c16', true);
      eye(g, 256 + 76, 258, maw ? 42 : 38, maw ? 36 : 31, maw ? '#6a0c0c' : '#4a2c16', true);
      // thick, arched, expressive eyebrows (hair strokes over a solid base)
      g.lineCap = 'round';
      for (const s of [-1, 1]) {
        g.strokeStyle = '#1c1510'; g.lineWidth = 19; g.beginPath(); g.moveTo(256 + s * 28, 216); g.quadraticCurveTo(256 + s * 76, maw ? 176 : 186, 256 + s * 128, 208); g.stroke();
        g.strokeStyle = '#0c0806'; g.lineWidth = 2.6;
        for (let k = 0; k < 24; k++) { const t = k / 23, x = 256 + s * (30 + t * 96), y = 214 - Math.sin(t * 2.9) * (maw ? 30 : 22); g.beginPath(); g.moveTo(x, y + 7); g.lineTo(x + s * 9, y - 7); g.stroke(); }
      }
      // nose: bridge shading + nostrils
      g.strokeStyle = 'rgba(100,52,36,0.55)'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(244, 270); g.quadraticCurveTo(232, 318, 242, 332); g.stroke();
      g.fillStyle = 'rgba(70,32,22,0.6)'; g.beginPath(); g.ellipse(240, 336, 8, 4.5, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(272, 336, 8, 4.5, 0, 0, 7); g.fill();
      if (!maw) {
        // the grin: a wide crescent packed with big teeth (upper teeth sit above the jaw hinge line, lower below)
        const lip = () => { g.beginPath(); g.moveTo(134, 358); g.quadraticCurveTo(256, 346, 378, 358); g.quadraticCurveTo(256, 478, 134, 358); };
        g.fillStyle = '#2a0808'; lip(); g.fill();
        g.save(); lip(); g.clip();
        g.fillStyle = '#b85e5e'; g.fillRect(128, 346, 260, 16);                     // gums
        for (let k = 0; k < 13; k++) { const x = 142 + k * 17.6; g.fillStyle = k % 2 ? '#efeadb' : '#faf6ea'; T.roundRect(g, x, 357, 16.5, 36 - Math.abs(k - 6) * 1.3, 4); g.fill(); }
        for (let k = 0; k < 11; k++) { const x = 160 + k * 17.4; g.fillStyle = '#e6dfca'; T.roundRect(g, x, 402 + Math.abs(k - 5) * 1.4, 16, 32, 4); g.fill(); }
        g.restore();
        g.strokeStyle = '#5a241c'; g.lineWidth = 5; g.beginPath(); g.moveTo(126, 354); g.quadraticCurveTo(256, 342, 386, 354); g.stroke();
        g.beginPath(); g.moveTo(132, 360); g.quadraticCurveTo(256, 482, 380, 360); g.stroke();
        g.strokeStyle = 'rgba(90,40,28,0.55)'; g.lineWidth = 4;
        for (const s of [-1, 1]) { g.beginPath(); g.arc(256 + s * 140, 370, 20, s > 0 ? -1.2 : Math.PI - 0.2, s > 0 ? 0.6 : Math.PI + 1.4); g.stroke(); }
      } else {
        // the bite: a gaping, impossibly wide maw
        g.fillStyle = '#1a0204'; g.beginPath(); g.ellipse(256, 410, 122, 98, 0, 0, 7); g.fill();
        const gr = g.createRadialGradient(256, 430, 10, 256, 420, 112); gr.addColorStop(0, '#000'); gr.addColorStop(1, 'rgba(90,10,14,0.9)');
        g.fillStyle = gr; g.beginPath(); g.ellipse(256, 410, 112, 90, 0, 0, 7); g.fill();
        g.fillStyle = '#f2ecd8';
        for (let k = 0; k < 11; k++) { const a = Math.PI + 0.25 + (k / 10) * (Math.PI - 0.5), x = 256 + Math.cos(a) * 110, y = 410 + Math.sin(a) * 84; g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.lineTo(256 + Math.cos(a) * 78, 410 + Math.sin(a) * 50); g.fill(); }
        for (let k = 0; k < 10; k++) { const a = 0.3 + (k / 9) * (Math.PI - 0.6), x = 256 + Math.cos(a) * 108, y = 410 + Math.sin(a) * 84; g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.lineTo(256 + Math.cos(a) * 80, 410 + Math.sin(a) * 52); g.fill(); }
      }
      return T.toTex(c, { aniso: 8 });
    });
  }
  /** Janitor Hurreye: warm brown skin, calm (or terrified) eyes, full lips, a short beard shadow. */
  function janitorFace(scared) {
    return once('jan' + scared, () => {
      const [c, g] = faceCanvas(HURREYE_SKIN);
      const sh = g.createRadialGradient(256, 300, 60, 256, 320, 270); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(30,14,6,0.4)');
      g.fillStyle = sh; g.fillRect(0, 0, 512, 512);
      for (const s of [-1, 1]) { g.fillStyle = 'rgba(150,90,60,0.18)'; g.beginPath(); g.ellipse(256 + s * 104, 300, 50, 34, 0, 0, 7); g.fill(); } // cheekbone highlight
      eye(g, 256 - 72, 264, scared ? 28 : 24, scared ? 22 : 15, '#3a200e', false, 'rgba(20,8,4,0.9)');
      eye(g, 256 + 72, 264, scared ? 28 : 24, scared ? 22 : 15, '#3a200e', false, 'rgba(20,8,4,0.9)');
      g.strokeStyle = '#120a06'; g.lineCap = 'round'; g.lineWidth = 12;
      for (const s of [-1, 1]) { g.beginPath(); g.moveTo(256 + s * 38, scared ? 222 : 232); g.quadraticCurveTo(256 + s * 74, scared ? 208 : 222, 256 + s * 112, scared ? 228 : 236); g.stroke(); }
      g.strokeStyle = 'rgba(30,14,6,0.6)'; g.lineWidth = 5; g.beginPath(); g.moveTo(248, 280); g.quadraticCurveTo(232, 320, 246, 334); g.stroke();
      g.fillStyle = 'rgba(25,10,4,0.7)'; g.beginPath(); g.ellipse(238, 336, 9, 5, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(274, 336, 9, 5, 0, 0, 7); g.fill();
      // short beard shadow and moustache
      for (let k = 0; k < 2200; k++) { const a = R() * Math.PI, r = 120 + R() * 110; g.fillStyle = 'rgba(16,8,4,0.12)'; g.fillRect(256 + Math.cos(a) * r * 0.78, 360 + Math.sin(a) * r * 0.55, 2, 2); }
      g.fillStyle = 'rgba(18,9,5,0.55)'; g.beginPath(); g.ellipse(256, 362, 46, 9, 0, 0, 7); g.fill();
      if (scared) {
        g.fillStyle = '#4a2418'; g.beginPath(); g.ellipse(256, 392, 30, 22, 0, 0, 7); g.fill();
        g.fillStyle = '#1a0606'; g.beginPath(); g.ellipse(256, 394, 22, 15, 0, 0, 7); g.fill();
        g.fillStyle = '#efe8dc'; g.fillRect(240, 380, 32, 5);
      } else {
        g.fillStyle = '#4e281c'; g.beginPath(); g.moveTo(218, 384); g.quadraticCurveTo(256, 370, 294, 384); g.quadraticCurveTo(256, 410, 218, 384); g.fill();
        g.strokeStyle = '#2a120a'; g.lineWidth = 3; g.beginPath(); g.moveTo(220, 385); g.quadraticCurveTo(256, 392, 292, 385); g.stroke();
        g.fillStyle = 'rgba(160,100,80,0.25)'; g.beginPath(); g.ellipse(256, 396, 16, 4, 0, 0, 7); g.fill();
      }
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
  /** Knitted / woven fabric (sRGB colour map + a matching bump map). */
  function knitTex(hex, rib) {
    return once('knit' + hex + rib, () => {
      const S = 256, c = T.canvas(S, S), g = c.getContext('2d'), b = T.canvas(S, S), gb = b.getContext('2d');
      const base = new THREE.Color(hex);
      for (let y = 0; y < S; y += 4) for (let x = 0; x < S; x += 4) {
        const v = rib ? (x % 8 < 4 ? 1.06 : 0.86) : ((x + y) % 8 < 4 ? 1.05 : 0.9);
        const k = v + (R() - 0.5) * 0.1;
        g.fillStyle = '#' + base.clone().multiplyScalar(k).getHexString(); g.fillRect(x, y, 4, 4);
        const bv = (rib ? (x % 8 < 4 ? 190 : 70) : ((x + y) % 8 < 4 ? 180 : 90)) + (R() - 0.5) * 30;
        gb.fillStyle = `rgb(${bv | 0},${bv | 0},${bv | 0})`; gb.fillRect(x, y, 4, 4);
      }
      const t = T.toTex(c, { repeat: [4, 4] }), tb = T.toTex(b, { repeat: [4, 4], linear: true });
      return { map: t, bump: tb };
    });
  }
  /** Neutral curls (tinted by the material colour). */
  function hairTex() {
    return once('hair', () => {
      const c = T.canvas(128, 128), g = c.getContext('2d');
      g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 320; i++) { g.strokeStyle = `rgba(${R() < 0.5 ? '255,255,255' : '20,20,20'},0.6)`; g.lineWidth = 1.4; g.beginPath(); g.arc(R() * 128, R() * 128, 2 + R() * 4, R() * 6, R() * 6 + 3.5); g.stroke(); }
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

  /* ---------------- materials (matte, so a torch beam never bleaches anyone white) ---------------- */
  const mats = {};
  const M = (key, make) => mats[key] || (mats[key] = make());
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0 }, o));
  const skinMat = (hex = SKIN) => M('skin' + hex, () => std({ color: new THREE.Color(hex), roughness: 0.72 }));
  const faceMat = (key, tex) => M('face' + key, () => std({ map: tex, roughness: 0.7 }));
  const fabric = (key, hex, rough = 0.93, rib = false) => M(key, () => { const t = knitTex(hex, rib); return std({ map: t.map, bumpMap: t.bump, bumpScale: 1.2, roughness: rough }); });

  /* ---------------- the generic sculpted rig ---------------- */
  const SPH = new THREE.SphereGeometry(1, 20, 14);
  const SPH_LO = new THREE.SphereGeometry(1, 7, 5);
  const BOXG = new THREE.BoxGeometry(1, 1, 1);
  const geoCache = {};
  const cached = (k, f) => geoCache[k] || (geoCache[k] = f());
  const cap = (r, len) => cached('c' + r.toFixed(3) + ':' + len.toFixed(3), () => new THREE.CapsuleGeometry(r, len, 6, 14));
  /** A tapered limb segment, top radius a, bottom radius b, hanging down from its pivot. */
  const taper = (a, b, len) => cached('t' + a.toFixed(3) + b.toFixed(3) + len.toFixed(3), () => { const g = new THREE.CylinderGeometry(a, b, len, 16, 1, true); g.translate(0, -len / 2, 0); return g; });
  function mesh(geo, mat, parent, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); parent.add(m); return m;
  }
  /** Face shell pieces: the front ~145° of the head, split at the mouth so the jaw can hinge. */
  const FACE_T0 = 0.3, FACE_T1 = 2.5, JAW_T = 2.0;
  function facePiece(t0, t1) {
    const g = new THREE.SphereGeometry(1, 26, 12, Math.PI * 1.5 - 1.25, 2.5, t0, t1 - t0);
    const P = g.attributes.position, UV = g.attributes.uv;
    for (let i = 0; i < P.count; i++) UV.setY(i, 1 - (Math.acos(U.clamp(P.getY(i), -1, 1)) - FACE_T0) / (FACE_T1 - FACE_T0));
    return g;
  }
  const FACE_UP = facePiece(FACE_T0, JAW_T), FACE_JAW = facePiece(JAW_T, FACE_T1);
  /** A row of little teeth along the mouth line (theta), merged into one geometry. */
  function teethGeo(theta, up, n = 12) {
    const cone = new THREE.ConeGeometry(0.035, 0.15, 5), parts = [];
    for (let k = 0; k < n; k++) {
      const a = -0.62 + (1.24 * k) / (n - 1), st = Math.sin(theta), r = 0.975;
      parts.push({ geo: cone, matrix: U.mat(-Math.sin(a) * st * r, Math.cos(theta) + (up ? 0.06 : -0.06), -Math.cos(a) * st * r, up ? 0 : Math.PI, 0, 0, 1, 1 - Math.abs(k - (n - 1) / 2) * 0.03, 1) });
    }
    return U.mergeGeos(parts, false);
  }
  /** Short dark curly hair: lots of small curl-spheres merged into one mesh over a dense cap. */
  function curls(head, s, hex, volume = 1) {
    const hm = M('hair' + hex, () => std({ map: hairTex(), color: new THREE.Color(hex).multiplyScalar(3), roughness: 0.82 }));
    const [rx, ry, rz] = s.head, parts = [], n = Math.round(230 * volume);
    for (let k = 0; k < n; k++) {
      const th = Math.acos(1 - R() * 1.25), phi = R() * Math.PI * 2;   // biased toward the crown
      const dx = Math.sin(th) * Math.cos(phi), dy = Math.cos(th), dz = Math.sin(th) * Math.sin(phi);
      const front = th > 0.05 ? -dz / Math.sin(th) : 0;                 // 1 = straight ahead (-z)
      const lim = front > 0.35 ? 0.66 : front > -0.15 ? 1.22 : 1.42;   // hairline · temples · nape
      if (th > lim) continue;
      const out = 1.0 + R() * 0.035 * volume, r = 0.13 + R() * 0.08 * volume;
      parts.push({ geo: SPH_LO, matrix: U.mat(dx * rx * out, dy * ry * out, dz * rz * out, R() * 3, R() * 3, 0, r * rx, r * 0.82 * ry, r * rz) });
    }
    mesh(U.mergeGeos(parts, false), hm, head);
    mesh(SPH, hm, head, 0, ry * 0.28, rz * 0.12, rx * 1.01, ry * 0.76, rz * 0.96);   // the dense cap underneath (kept off the forehead)
    for (const sx of [-1, 1]) mesh(SPH, hm, head, sx * rx * 0.93, -ry * 0.08, rz * 0.12, rx * 0.2, ry * 0.4, rz * 0.32); // sideburns
  }

  /**
   * s: { hipY, thigh, shin, legR, hipW, hipR, torso, torsoR, waist, depth, shoulderW, upper, fore, armR, handR,
   *      head: [rx, ry, rz], neck, top, sleeve, pants, shoe, skinHex | skin (material), hand (material),
   *      face (material), teeth (bool), hair (fn), fingers (fn), cuff (material) }
   */
  function humanoid(s) {
    const group = new THREE.Group();
    const body = new THREE.Group(); body.position.y = s.hipY; group.add(body);
    const rig = { group, body, arms: [], legs: [], s, phase: R() * 6, poseW: 0, pose: null, t: 0, jawOpen: 0 };
    const skin = s.skin || skinMat(s.skinHex), depth = s.depth || 0.66;
    const tR = s.torsoR, hipR = s.hipR || tR * 0.86, waistR = tR * (s.waist || 0.8);
    const neckY = s.torso + tR * 1.1, neckR = 0.05 * (s.neckScale || 1);
    // torso: a lathed body (hips → waist → chest → sloping shoulders → neck), flattened front-to-back
    const prof = [[0.001, -0.07], [hipR * 0.78, -0.06], [hipR, 0.02], [hipR * 0.99, 0.12], [waistR, s.torso * 0.4], [tR * 0.97, s.torso * 0.64],
      [tR, s.torso * 0.8], [tR * 0.93, s.torso * 0.94], [tR * 0.72, s.torso + tR * 0.5], [neckR * 1.7, s.torso + tR * 0.92], [neckR * 1.05, neckY]];
    const lathe = cached('lathe' + JSON.stringify(prof.map((p) => p.map((v) => +v.toFixed(3)))), () => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 28));
    rig.torsoMesh = mesh(lathe, s.top, body, 0, 0, 0, 1, 1, depth);
    // shoulder yoke: a smooth bar between the shoulder joints so the outline reads as shoulders, not a peg
    const shY = s.torso + tR * 0.35;
    mesh(cap(s.armR * 1.25, Math.max(0.01, s.shoulderW - s.armR * 2.5)), s.top, body, 0, shY, 0, 1, 1, 0.9, 0, 0, Math.PI / 2);
    mesh(SPH, s.pants, body, 0, 0.0, 0, hipR * 0.98, 0.12, hipR * depth * 0.97);  // pelvis
    // neck + head (+ hinged jaw)
    mesh(taper(neckR * 1.05, neckR * 1.2, s.neck + 0.1), skin, body, 0, neckY + s.neck + 0.03, 0);
    const head = new THREE.Group(); head.position.set(0, neckY + s.neck + s.head[1] * 0.85, 0); body.add(head);
    rig.head = head;
    const [hx, hy, hz] = s.head;
    rig.skull = mesh(SPH, skin, head, 0, 0, 0, hx * 0.96, hy * 0.96, hz * 0.9);
    // the dark mouth cavity behind the lips, shown when the jaw drops
    mesh(SPH, M('mouthIn', () => std({ color: 0x1a0306, roughness: 0.5 })), head, 0, -hy * 0.45, -hz * 0.34, hx * 0.5, hy * 0.26, hz * 0.5);
    const up = mesh(FACE_UP, s.face, head, 0, 0, 0, hx * 1.012, hy * 1.012, hz * 1.012);
    const jaw = new THREE.Group(); jaw.position.set(0, -hy * 0.08, hz * 0.12); head.add(jaw);
    const low = mesh(FACE_JAW, s.face, jaw, 0, hy * 0.08, -hz * 0.12, hx * 1.012, hy * 1.012, hz * 1.012);
    rig.jaw = jaw;
    if (s.teeth) {
      const tm = M('teeth', () => std({ color: 0xf2ecd6, roughness: 0.35 }));
      mesh(teethGeo(JAW_T - 0.04, false), tm, head, 0, 0, 0, hx, hy, hz);
      mesh(teethGeo(JAW_T + 0.05, true), tm, jaw, 0, hy * 0.08, -hz * 0.12, hx, hy, hz);
    }
    // ears
    for (const sx of [-1, 1]) mesh(SPH, skin, head, sx * hx * 0.97, -hy * 0.06, hz * 0.05, hx * 0.16, hy * 0.3, hz * 0.22);
    rig.face = { up, low, get material() { return up.material; }, set material(m) { up.material = m; low.material = m; } };
    if (s.hair) s.hair(head, s);
    // arms: shoulder joint → tapered upper arm → elbow joint → tapered forearm → wrist → hand
    for (const sx of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(sx * s.shoulderW / 2, shY, 0); body.add(sh);
      const aR = s.armR;
      mesh(SPH, s.sleeve, sh, 0, -aR * 0.15, 0, aR * 1.45, aR * 1.35, aR * 1.35);        // rounded deltoid
      mesh(taper(aR * 1.12, aR * 0.86, s.upper), s.sleeve, sh, 0, 0, 0);
      const el = new THREE.Group(); el.position.y = -s.upper; sh.add(el);
      mesh(SPH, s.sleeve, el, 0, 0, 0, aR * 0.9, aR * 0.9, aR * 0.9);                       // elbow
      mesh(taper(aR * 0.88, aR * 0.66, s.fore), s.sleeve, el, 0, 0, 0);
      if (s.cuff) mesh(taper(aR * 0.74, aR * 0.72, 0.06), s.cuff, el, 0, -s.fore + 0.06, 0);
      mesh(SPH, s.hand || skin, el, 0, -s.fore, 0, aR * 0.56, aR * 0.56, aR * 0.56);       // wrist
      const hand = new THREE.Group(); hand.position.y = -s.fore - s.handR * 0.45; el.add(hand);
      mesh(SPH, s.hand || skin, hand, 0, -s.handR * 0.35, 0, s.handR * 0.62, s.handR * 1.1, s.handR * 0.36);
      if (s.fingers) s.fingers(hand, sx);
      else {
        for (let k = 0; k < 4; k++) mesh(cap(s.handR * 0.12, s.handR * 0.55), s.hand || skin, hand, (k - 1.5) * s.handR * 0.3, -s.handR * 1.25, 0, 1, 1, 1, 0.1, 0, 0);
        mesh(cap(s.handR * 0.13, s.handR * 0.4), s.hand || skin, hand, -sx * s.handR * 0.55, -s.handR * 0.6, -s.handR * 0.12, 1, 1, 1, 0, 0, sx * 0.6);
      }
      rig.arms.push({ sh, el, hand, sx });
    }
    // legs: hip joint → tapered thigh → knee joint → tapered shin → ankle → rounded shoe
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(sx * s.hipW / 2, s.hipY, 0); group.add(hip);
      const lR = s.legR;
      mesh(SPH, s.pants, hip, 0, 0, 0, lR * 1.2, lR * 1.2, lR * 1.2);
      mesh(taper(lR * 1.18, lR * 0.84, s.thigh), s.pants, hip, 0, 0, 0);
      const knee = new THREE.Group(); knee.position.y = -s.thigh; hip.add(knee);
      mesh(SPH, s.pants, knee, 0, 0, 0, lR * 0.88, lR * 0.88, lR * 0.88);
      mesh(taper(lR * 0.84, lR * 0.6, s.shin), s.pants, knee, 0, 0, 0);
      const footY = -(s.hipY - s.thigh);                                   // the floor, in knee space
      mesh(SPH, s.shoe, knee, 0, footY + 0.08, 0, lR * 0.62, 0.05, lR * 0.62);                     // ankle
      mesh(SPH, s.shoe, knee, 0, footY + 0.06, -0.06, 0.058, 0.055, 0.135);                         // shoe upper
      mesh(cap(0.05, 0.18), s.shoe, knee, 0, footY + 0.022, -0.06, 1.15, 1, 0.42, Math.PI / 2);   // rounded sole
      rig.legs.push({ hip, knee, sx });
    }
    rig.height = s.hipY + neckY + s.neck + s.head[1] * 2;
    rig.eyeY = s.hipY + neckY + s.neck + s.head[1] * 0.95;
    return rig;
  }

  /* ---------------- the skins ---------------- */
  const SKINS = {
    /** CLONE EVAN — lanky and hunched, arms hanging past his knees, a forest-green crewneck. */
    clone() {
      const green = fabric('evanGreen', '#104d2c', 0.95);
      const rib = fabric('evanRib', '#0c3d22', 0.95, true);
      const under = M('evanUnder', () => std({ color: 0x181818, roughness: 0.9 }));
      const pants = M('evanPants', () => std({ color: 0x24262d, roughness: 0.9 }));
      const shoe = M('evanShoe', () => std({ color: 0x131313, roughness: 0.6 }));
      const skin = skinMat(EVAN_SKIN);
      const rig = humanoid({
        hipY: 1.22, thigh: 0.58, shin: 0.58, legR: 0.062, hipW: 0.22, hipR: 0.15,
        torso: 0.6, torsoR: 0.175, waist: 0.74, depth: 0.62, shoulderW: 0.5, upper: 0.62, fore: 0.62, armR: 0.05, handR: 0.11,
        head: [0.125, 0.155, 0.135], neck: 0.09, top: green, sleeve: green, cuff: rib, pants, shoe, skinHex: EVAN_SKIN,
        face: faceMat('clone', cloneFace(false)), teeth: true,
        hair: (h, s) => curls(h, s, '#1c1815', 1.25),
        fingers: (hand, sx) => {
          // too-long, bony fingers
          for (let k = 0; k < 4; k++) mesh(cap(0.0105, 0.13 - Math.abs(k - 1.5) * 0.015), skin, hand, (k - 1.5) * 0.021, -0.17, 0, 1, 1, 1, 0.08, 0, sx * 0.03 * (k - 1.5));
          mesh(cap(0.012, 0.07), skin, hand, -sx * 0.055, -0.085, -0.02, 1, 1, 1, 0, 0, sx * 0.6);
        },
      });
      const b = rig.body, s = rig.s;
      // crewneck: a green rib collar with the dark undershirt collar peeking out above it
      mesh(new THREE.TorusGeometry(0.078, 0.022, 10, 28), rib, b, 0, s.torso + s.torsoR * 0.93, 0, 1, 0.75, 1, Math.PI / 2);
      mesh(new THREE.TorusGeometry(0.06, 0.012, 8, 24), under, b, 0, s.torso + s.torsoR * 1.03, -0.004, 1, 0.8, 1, Math.PI / 2);
      mesh(taper(s.hipR * 1.05, s.hipR * 1.04, 0.08), rib, b, 0, 0.17, 0, 1, 1, s.depth + 0.04);        // ribbed waistband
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
        face: faceMat('mouse', mouseFace()), neckScale: 1.6,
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
    /** JANITOR HURREYE — navy zip-up jumpsuit, buttoned chest pockets, grey name patch, white tee, a broom on his back. */
    janitor() {
      const suit = fabric('hurSuit', '#141c2b', 0.94);
      const seam = M('hurSeam', () => std({ color: 0x0b101b, roughness: 0.95 }));
      const shoe = M('hurShoe', () => std({ color: 0x15100e, roughness: 0.62 }));
      const rig = humanoid({
        hipY: 0.93, thigh: 0.44, shin: 0.43, legR: 0.076, hipW: 0.21, hipR: 0.165,
        torso: 0.5, torsoR: 0.18, waist: 0.88, depth: 0.68, shoulderW: 0.44, upper: 0.3, fore: 0.27, armR: 0.056, handR: 0.075,
        head: [0.11, 0.135, 0.12], neck: 0.06, top: suit, sleeve: suit, pants: suit, shoe, cuff: seam, skinHex: HURREYE_SKIN,
        face: faceMat('jan', janitorFace(false)),
        hair: (h, s) => curls(h, s, '#1a1412', 0.8),
      });
      const b = rig.body, s = rig.s, chestY = s.torso * 0.74;
      // white t-shirt crewneck inside the jumpsuit's open collar
      mesh(new THREE.TorusGeometry(0.062, 0.014, 8, 24), M('tee', () => std({ color: 0xe8e8e8, roughness: 0.9 })), b, 0, s.torso + s.torsoR * 1.0, -0.004, 1, 0.8, 1, Math.PI / 2);
      mesh(new THREE.TorusGeometry(0.084, 0.02, 8, 24, Math.PI * 1.5), suit, b, 0, s.torso + s.torsoR * 0.9, 0, 1, 0.8, 1, Math.PI / 2, 0, -Math.PI * 0.25);
      // zip, two buttoned chest pockets, the grey name patch on the left chest
      mesh(BOXG, M('zip', () => std({ color: 0x9a9ea6, metalness: 0.6, roughness: 0.4 })), b, 0, 0.3, -0.121, 0.011, 0.5, 0.008);
      for (const sx of [-1, 1]) {
        const pocket = new THREE.Group(); pocket.position.set(sx * 0.08, chestY - 0.03, -0.112); pocket.rotation.y = -sx * 0.42; b.add(pocket);
        mesh(BOXG, seam, pocket, 0, 0, 0, 0.082, 0.095, 0.01);
        mesh(BOXG, suit, pocket, 0, 0.04, -0.006, 0.088, 0.03, 0.01);                       // flap
        mesh(SPH, M('btn', () => std({ color: 0x2c2f36, roughness: 0.5 })), pocket, 0, 0.035, -0.013, 0.008, 0.008, 0.005);
      }
      const patch = new THREE.Group(); patch.position.set(-0.08, chestY + 0.06, -0.106); patch.rotation.y = 0.42; b.add(patch);
      mesh(BOXG, M('patch', () => std({ color: 0x6e7075, roughness: 0.85 })), patch, 0, 0, 0, 0.088, 0.034, 0.008);
      mesh(taper(s.hipR * 1.02, s.hipR * 1.02, 0.045), seam, b, 0, 0.16, 0, 1, 1, s.depth + 0.03);   // belt line
      // the long wooden-handled broom, slung across his back
      const broom = new THREE.Group(); broom.position.set(0, 0.32, 0.16); broom.rotation.set(0, 0, 0.7); b.add(broom);
      mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.5, 10), M('broomWood', () => std({ color: 0x9a6a3e, roughness: 0.6 })), broom, 0, 0, 0);
      mesh(cap(0.026, 0.24), M('broomBlock', () => std({ color: 0x5a3420, roughness: 0.7 })), broom, 0, -0.76, 0, 1, 1, 1.2, 0, 0, Math.PI / 2);
      mesh(BOXG, M('bristle', () => std({ color: 0xb08a48, roughness: 1 })), broom, 0, -0.83, 0, 0.27, 0.11, 0.05);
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
        // Clone Evan's loose, uneven, swinging arms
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
    if (rig.jaw) {
      // the hinged jaw: it gapes for the bite, chatters when laughing, drops in horror
      const pz = o.pose;
      const want = pz === 'attack' ? 0.62 : pz === 'scream' ? 0.5 : pz === 'laugh' ? 0.16 + Math.abs(Math.sin(rig.t * 13)) * 0.22 : pz === 'horror' || pz === 'cower' ? 0.16 : pz === 'stunned' ? 0.12 : 0;
      rig.jawOpen = U.damp(rig.jawOpen || 0, want, pz === 'attack' ? 14 : 8, dt);
      rig.jaw.rotation.x = -rig.jawOpen;
    }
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
      const sleeve = kind === 'lordal' ? std({ color: new THREE.Color(LA.Look.robeHex(look)), roughness: 0.6 }) : fabric('hurSuit', '#141c2b', 0.94);
      const arm = new THREE.Group(); arm.position.set(0.2, -0.2, -0.42); g.add(arm);
      mesh(cap(0.045, 0.32), sleeve, arm, 0.02, -0.02, 0.18, 1, 1, 1, Math.PI / 2 - 0.15, 0, 0.1);
      mesh(SPH, skinMat(kind === 'janitor' ? HURREYE_SKIN : SKIN), arm, 0, 0.0, -0.02, 0.05, 0.045, 0.06);
      const torch = new THREE.Group(); torch.position.set(0, 0.03, -0.08); arm.add(torch);
      mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 12), M('torch', () => std({ color: 0x6a707a, roughness: 0.35, metalness: 0.5 })), torch, 0, 0, 0, 1, 1, 1, Math.PI / 2);
      mesh(new THREE.CylinderGeometry(0.038, 0.024, 0.06, 14), M('torch', () => std({ color: 0x2a2c30 })), torch, 0, 0, -0.13, 1, 1, 1, Math.PI / 2);
      parts.lens = mesh(new THREE.CircleGeometry(0.033, 14), M('lens', () => new THREE.MeshBasicMaterial({ color: 0xfff6dc })), torch, 0, 0, -0.161, 1, 1, 1, 0, Math.PI);
      parts.arm = arm; parts.torch = torch;
    } else {
      const sleeveMat = kind === 'clone' ? fabric('evanGreen', '#104d2c', 0.95) : kind === 'mouse' ? M('fur', () => std({ color: 0x5c5660 })) : M('bark', () => std({ color: 0x3a2a1c }));
      const handMat = kind === 'clone' ? skinMat(EVAN_SKIN) : kind === 'mouse' ? M('furDark', () => std({ color: 0x2a262c })) : sleeveMat;
      parts.arms = [];
      for (const sx of [-1, 1]) {
        const a = new THREE.Group(); a.position.set(sx * 0.3, -0.42, -0.2); g.add(a);
        mesh(cap(0.05, 0.55), sleeveMat, a, 0, 0, -0.1, 1, 1, 1, Math.PI / 2 - 0.5, 0, 0);
        const hand = new THREE.Group(); hand.position.set(0, 0.16, -0.38); hand.rotation.set(-0.35, 0, sx * 0.25); a.add(hand);
        mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.07, 12), kind === 'clone' ? fabric('evanRib', '#0c3d22', 0.95, true) : sleeveMat, hand, 0, 0, 0.07, 1, 1, 1, Math.PI / 2); // cuff
        mesh(SPH, handMat, hand, 0, 0, 0, 0.042, 0.022, 0.06);
        const fl = kind === 'clone' ? 0.15 : 0.1; // Clone Evan's fingers are too long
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

/* =====================================================================
   school-map.js — "Clone Wars: School Escape": the school main floor.
   Built from the hand-drawn floor plan:
     • a long North↔South spine corridor
     • North T-junction: Sixth Form Corridor (W) · Science Corridor (E)
     • Middle cross-junction: Maths Corridor (W) · Woodwork Corridor (E)
     • South: Medical Room + Office/EXIT (W) · Food Court, Main Hall and
       Dance Room (E) · the Drama corridor with 2 Drama rooms at the far end
   Every room is enterable. A doorway ("||" on the plan) is a door rect that
   bridges the 0.5 m wall gap between a room and a corridor.

   Everything is laid out on a 0.25 m occupancy grid, which gives us, for
   free and consistently:
     • the wall geometry (one merged mesh, world-space UVs — no stretching)
     • collision (circle vs grid), line of sight (grid DDA) and A* paths
   Repeated furniture is InstancedMesh (chunked by area so it frustum-culls),
   all surfaces use painted CanvasTextures with bump maps. No image files.
   Coordinates: x = east, z = south, y = up (metres). Yaw 0 looks north (-z).
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, T = LA.Tex;
  const R = Math.random;

  const CELL = 0.25, X0 = -52, Z0 = -80, NX = 416, NZ = 640;
  const WALL_H = 3.2;
  const FURN = 1, DOOR = 2, CURT = 4;
  const NAV = 0.5, NNX = NX / 2, NNZ = NZ / 2; // A* grid (0.5 m)

  /* ======================= TEXTURES ======================= */
  function noiseFill(g, w, h, base, amp, mono) {
    const img = g.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (R() - 0.5) * amp;
      d[i] = U.clamp(d[i] + n, 0, 255); d[i + 1] = U.clamp(d[i + 1] + (mono ? n : (R() - 0.5) * amp), 0, 255); d[i + 2] = U.clamp(d[i + 2] + n, 0, 255);
    }
    g.putImageData(img, 0, 0);
    void base;
  }
  function tex(c, o = {}) { const t = T.toTex(c, Object.assign({ aniso: 8 }, o)); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }

  /** Dark grey loop-pile carpet (1 tile = 1.5 m). */
  function carpetTex() {
    const S = 256, c = T.canvas(S, S), g = c.getContext('2d');
    const b = T.canvas(S, S), gb = b.getContext('2d');
    g.fillStyle = 'rgb(56,58,62)'; g.fillRect(0, 0, S, S);
    gb.fillStyle = 'rgb(128,128,128)'; gb.fillRect(0, 0, S, S);
    // the weave: tiny alternating loops
    for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) {
      const on = ((x >> 1) + (y >> 1)) & 1;
      const v = (R() - 0.5) * 18 + (on ? 6 : -6);
      g.fillStyle = `rgb(${56 + v},${58 + v},${63 + v})`; g.fillRect(x, y, 2, 2);
      const bv = 128 + v * 4; gb.fillStyle = `rgb(${bv},${bv},${bv})`; gb.fillRect(x, y, 2, 2);
    }
    // a few lighter fibres and faint tile seams
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '120,124,132' : '30,30,34'},0.35)`; g.fillRect(R() * S, R() * S, 1, 1 + R() * 2); }
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 0, S, 1); g.fillRect(0, 0, 1, S);
    gb.fillStyle = 'rgb(70,70,70)'; gb.fillRect(0, 0, S, 1); gb.fillRect(0, 0, 1, S);
    return { map: tex(c), bump: tex(b, { linear: true }) };
  }
  /** Sprung sports-hall floorboards (1 tile = 4 m). */
  function woodTex() {
    const S = 512, c = T.canvas(S, S), g = c.getContext('2d');
    const b = T.canvas(S, S), gb = b.getContext('2d');
    gb.fillStyle = '#909090'; gb.fillRect(0, 0, S, S);
    const rows = 16, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      let x = -R() * 200;
      while (x < S) {
        const len = 120 + R() * 220;
        const k = 0.82 + R() * 0.3;
        g.fillStyle = `rgb(${(176 * k) | 0},${(122 * k) | 0},${(70 * k) | 0})`;
        g.fillRect(x, r * rh, len, rh);
        // grain
        for (let i = 0; i < 7; i++) {
          g.strokeStyle = `rgba(${R() < 0.5 ? '90,50,20' : '210,160,100'},${0.12 + R() * 0.12})`;
          g.lineWidth = 0.6 + R(); g.beginPath();
          const y0 = r * rh + R() * rh;
          g.moveTo(x, y0);
          for (let s = 0; s <= 6; s++) g.lineTo(x + (len * s) / 6, y0 + Math.sin(s * 1.3 + R()) * 1.6);
          g.stroke();
        }
        // knot
        if (R() < 0.25) { g.fillStyle = 'rgba(80,40,15,0.35)'; g.beginPath(); g.ellipse(x + R() * len, r * rh + rh / 2, 5 + R() * 4, 2.5, 0, 0, 7); g.fill(); }
        g.fillStyle = 'rgba(30,15,5,0.85)'; g.fillRect(x, r * rh, 2, rh);
        gb.fillStyle = '#202020'; gb.fillRect(x, r * rh, 2, rh);
        x += len;
      }
      g.fillStyle = 'rgba(30,15,5,0.9)'; g.fillRect(0, r * rh, S, 1.5);
      gb.fillStyle = '#202020'; gb.fillRect(0, r * rh, S, 1.5);
    }
    // sports court line + varnish sheen variation
    g.fillStyle = 'rgba(230,200,60,0.55)'; g.fillRect(0, S * 0.37, S, 5);
    const gr = g.createLinearGradient(0, 0, S, S); gr.addColorStop(0, 'rgba(255,230,180,0.06)'); gr.addColorStop(1, 'rgba(0,0,0,0.08)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    return { map: tex(c), bump: tex(b, { linear: true }) };
  }
  /** The Food Court's weird quilted black plastic padding (1 tile = 1 m, 4×4 pillows). */
  function padTex() {
    const S = 256, c = T.canvas(S, S), g = c.getContext('2d');
    const b = T.canvas(S, S), gb = b.getContext('2d');
    const n = 4, s = S / n;
    g.fillStyle = '#050506'; g.fillRect(0, 0, S, S);
    gb.fillStyle = '#000'; gb.fillRect(0, 0, S, S);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const cx = i * s + s / 2, cy = j * s + s / 2;
      const rg = g.createRadialGradient(cx - s * 0.12, cy - s * 0.12, 2, cx, cy, s * 0.62);
      rg.addColorStop(0, 'rgb(48,48,54)'); rg.addColorStop(0.55, 'rgb(24,24,28)'); rg.addColorStop(1, 'rgb(8,8,10)');
      g.fillStyle = rg; T.roundRect(g, i * s + 3, j * s + 3, s - 6, s - 6, 10); g.fill();
      const bg = gb.createRadialGradient(cx, cy, 2, cx, cy, s * 0.6);
      bg.addColorStop(0, '#fff'); bg.addColorStop(0.7, '#888'); bg.addColorStop(1, '#111');
      gb.fillStyle = bg; T.roundRect(gb, i * s + 3, j * s + 3, s - 6, s - 6, 10); gb.fill();
      // stitch dots in the seams
      g.fillStyle = 'rgba(90,90,100,0.5)';
      for (let k = 0; k < 8; k++) { g.fillRect(i * s + (k / 8) * s, j * s + 1, 2, 1); g.fillRect(i * s + 1, j * s + (k / 8) * s, 1, 2); }
    }
    noiseFill(g, S, S, 0, 6, true);
    return { map: tex(c), bump: tex(b, { linear: true }) };
  }
  /** White painted block wall: skirting, a blue-grey dado stripe, paint texture (u: 4 m, v: full height). */
  function wallTex() {
    const S = 512, c = T.canvas(S, S), g = c.getContext('2d');
    const b = T.canvas(S, S), gb = b.getContext('2d');
    g.fillStyle = 'rgb(226,226,220)'; g.fillRect(0, 0, S, S);
    gb.fillStyle = '#808080'; gb.fillRect(0, 0, S, S);
    // painted breeze-block courses (very subtle)
    const bh = S / 14;
    for (let r = 0; r < 14; r++) {
      const off = (r % 2) * 64;
      g.fillStyle = 'rgba(120,120,115,0.14)'; g.fillRect(0, r * bh, S, 1.5);
      gb.fillStyle = '#5a5a5a'; gb.fillRect(0, r * bh, S, 2);
      for (let x = off; x < S; x += 128) { g.fillRect(x, r * bh, 1.5, bh); gb.fillRect(x, r * bh, 2, bh); }
    }
    noiseFill(g, S, S, 0, 10, true);
    noiseFill(gb, S, S, 0, 40, true);
    const px = (m) => S - (m / WALL_H) * S;   // metres from floor → canvas y
    // dado stripe at ~1.05 m
    g.fillStyle = 'rgb(64,88,122)'; g.fillRect(0, px(1.1), S, (0.08 / WALL_H) * S);
    g.fillStyle = 'rgb(160,170,182)'; g.fillRect(0, px(1.12) - 2, S, 2);
    // skirting
    g.fillStyle = 'rgb(52,54,60)'; g.fillRect(0, px(0.12), S, S - px(0.12));
    g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(0, px(0.12), S, 2);
    gb.fillStyle = '#c0c0c0'; gb.fillRect(0, px(0.12), S, S - px(0.12));
    // scuffs near the floor
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(40,38,36,${0.05 + R() * 0.1})`; g.fillRect(R() * S, px(0.12 + R() * 0.5), 6 + R() * 30, 1 + R() * 3); }
    return { map: tex(c), bump: tex(b, { linear: true }) };
  }
  function ceilTex() {
    const S = 256, c = T.canvas(S, S), g = c.getContext('2d');
    g.fillStyle = 'rgb(205,204,198)'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '120,118,110' : '240,240,236'},0.5)`; g.fillRect(R() * S, R() * S, 1.2, 1.2); }
    g.fillStyle = 'rgb(150,150,148)';
    g.fillRect(0, 0, S, 3); g.fillRect(0, S / 2, S, 3); g.fillRect(0, 0, 3, S); g.fillRect(S / 2, 0, 3, S);
    return { map: tex(c) };
  }

  const POSTERS = [
    { word: 'Determination', tag: 'Never give up on the climb.', bg: ['#c2401a', '#f08a24'], icon: 'mountain' },
    { word: 'Respect', tag: 'Treat others as you wish to be treated.', bg: ['#1b4f9c', '#3ea2d8'], icon: 'hands' },
    { word: 'Equality', tag: 'Everyone belongs here.', bg: ['#5b2a86', '#b061c9'], icon: 'scales' },
    { word: 'Aspiration', tag: 'Reach for the stars.', bg: ['#0f6e64', '#2fc2a0'], icon: 'star' },
  ];
  /** 4 framed school posters in one atlas (each 256×360). */
  function posterAtlas() {
    const W = 256, H = 360, c = T.canvas(W * 4, H), g = c.getContext('2d');
    POSTERS.forEach((p, i) => {
      const x = i * W;
      g.fillStyle = '#141414'; g.fillRect(x, 0, W, H);                     // black frame
      g.fillStyle = '#f4f2ea'; g.fillRect(x + 10, 10, W - 20, H - 20);       // mount
      const gr = g.createLinearGradient(0, 22, 0, H - 22); gr.addColorStop(0, p.bg[1]); gr.addColorStop(1, p.bg[0]);
      g.fillStyle = gr; g.fillRect(x + 20, 20, W - 40, H - 40);
      g.save(); g.translate(x + W / 2, 140);
      g.fillStyle = 'rgba(255,255,255,0.9)'; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 6; g.lineJoin = 'round';
      if (p.icon === 'mountain') {
        g.beginPath(); g.moveTo(-80, 60); g.lineTo(-20, -40); g.lineTo(10, 5); g.lineTo(35, -20); g.lineTo(85, 60); g.closePath(); g.fill();
        g.fillStyle = p.bg[0]; g.beginPath(); g.moveTo(-20, -40); g.lineTo(-34, -17); g.lineTo(-6, -17); g.closePath(); g.fill();
        g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(-20, -40); g.lineTo(-20, -80); g.stroke();
        g.fillStyle = '#ffd24a'; g.beginPath(); g.moveTo(-20, -80); g.lineTo(12, -70); g.lineTo(-20, -60); g.fill();
      } else if (p.icon === 'hands') {
        for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 26, 0, 46, 30, s * 0.5, 0, 7); g.stroke(); }
        g.beginPath(); g.arc(0, -62, 18, 0, 7); g.fill();
      } else if (p.icon === 'scales') {
        g.beginPath(); g.moveTo(0, -70); g.lineTo(0, 60); g.moveTo(-40, 60); g.lineTo(40, 60); g.moveTo(-70, -40); g.lineTo(70, -40); g.stroke();
        for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 70, -40); g.lineTo(s * 50, 10); g.lineTo(s * 90, 10); g.closePath(); g.stroke(); g.beginPath(); g.arc(s * 70, 10, 22, 0, Math.PI); g.fill(); }
        g.font = 'bold 60px Georgia, serif'; g.textAlign = 'center'; g.fillText('=', 0, -48);
      } else {
        g.beginPath();
        for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 30 : 72; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        g.closePath(); g.fill();
        g.globalAlpha = 0.5; for (let k = 0; k < 12; k++) { g.beginPath(); g.arc((R() - 0.5) * 180, (R() - 0.5) * 160, 2 + R() * 3, 0, 7); g.fill(); } g.globalAlpha = 1;
      }
      g.restore();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 6;
      g.font = `bold ${p.word.length > 10 ? 30 : 38}px "Trebuchet MS", Arial, sans-serif`;
      g.fillText(p.word.toUpperCase(), x + W / 2, 262, W - 50);
      g.shadowBlur = 0;
      g.font = 'italic 15px Georgia, serif'; g.fillText(p.tag, x + W / 2, 300, W - 56);
      g.font = 'bold 11px Arial, sans-serif'; g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillText('OUR SCHOOL VALUES', x + W / 2, 326);
    });
    return T.toTex(c, { aniso: 8 });
  }
  /** 4 whiteboards (512×256 each in a 1024×512 atlas): maths, science, woodwork, drama. */
  function boardAtlas() {
    const W = 512, H = 256, c = T.canvas(W * 2, H * 2), g = c.getContext('2d');
    const boards = [
      { lines: [['#1a3fa0', 'y = mx + c'], ['#202020', 'x² + 5x + 6 = 0'], ['#b01818', '(x + 2)(x + 3) = 0']], draw: 'graph' },
      { lines: [['#1a7a30', 'Photosynthesis'], ['#202020', '6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂'], ['#1a3fa0', 'HAZARD: Bunsen burners OFF']], draw: 'hex' },
      { lines: [['#202020', 'Dovetail joint'], ['#1a3fa0', 'Measure twice, cut once!'], ['#b01818', 'GOGGLES ON']], draw: 'dove' },
      { lines: [['#202020', 'Scene 3 — Act II'], ['#b01818', 'THE CLONE ENTERS (stage left)'], ['#1a3fa0', 'Rehearsal: Thursday']], draw: 'stage' },
    ];
    boards.forEach((bd, i) => {
      const x = (i % 2) * W, y = Math.floor(i / 2) * H;
      g.fillStyle = '#9aa0a8'; g.fillRect(x, y, W, H);                       // aluminium frame
      const gr = g.createLinearGradient(x, y, x + W, y + H); gr.addColorStop(0, '#fbfbf8'); gr.addColorStop(1, '#e6e8ea');
      g.fillStyle = gr; g.fillRect(x + 8, y + 8, W - 16, H - 16);
      // ghost smudges of old marker
      for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(120,130,150,${0.04 + R() * 0.05})`; g.beginPath(); g.ellipse(x + 40 + R() * (W - 80), y + 30 + R() * (H - 60), 30 + R() * 60, 8 + R() * 14, R(), 0, 7); g.fill(); }
      g.textAlign = 'left'; g.textBaseline = 'top';
      bd.lines.forEach(([col, txt], k) => { g.fillStyle = col; g.font = `${k === 0 ? 'bold ' : ''}26px "Comic Sans MS", "Chalkboard SE", cursive`; g.fillText(txt, x + 26, y + 26 + k * 44, W - 60); });
      g.strokeStyle = '#1a3fa0'; g.lineWidth = 3;
      const cx = x + W - 110, cy = y + H - 80;
      if (bd.draw === 'graph') { g.beginPath(); g.moveTo(cx - 70, cy + 50); g.lineTo(cx + 80, cy + 50); g.moveTo(cx - 60, cy + 60); g.lineTo(cx - 60, cy - 60); g.stroke(); g.strokeStyle = '#b01818'; g.beginPath(); g.moveTo(cx - 60, cy + 40); g.lineTo(cx + 70, cy - 50); g.stroke(); }
      else if (bd.draw === 'hex') { g.beginPath(); for (let k = 0; k <= 6; k++) { const a = (k * Math.PI) / 3; g.lineTo(cx + Math.cos(a) * 46, cy + Math.sin(a) * 46); } g.stroke(); g.beginPath(); g.arc(cx, cy, 26, 0, 7); g.stroke(); }
      else if (bd.draw === 'dove') { g.strokeStyle = '#202020'; g.beginPath(); g.moveTo(cx - 70, cy - 30); g.lineTo(cx - 30, cy - 30); g.lineTo(cx - 40, cy + 10); g.lineTo(cx, cy + 10); g.lineTo(cx - 10, cy - 30); g.lineTo(cx + 30, cy - 30); g.lineTo(cx + 20, cy + 10); g.lineTo(cx + 70, cy + 10); g.stroke(); }
      else { g.strokeStyle = '#202020'; g.strokeRect(cx - 80, cy - 40, 160, 80); g.fillStyle = '#b01818'; g.beginPath(); g.arc(cx - 50, cy, 8, 0, 7); g.fill(); g.beginPath(); g.moveTo(cx - 40, cy); g.lineTo(cx + 40, cy); g.stroke(); }
      // marker tray
      g.fillStyle = '#7d838c'; g.fillRect(x, y + H - 10, W, 10);
    });
    return T.toTex(c, { aniso: 8 });
  }
  /** Room-name plates above the doors (64 slots of 256×64). */
  function signAtlas(names) {
    const W = 256, H = 64, c = T.canvas(W * 4, H * 16), g = c.getContext('2d');
    names.forEach((n, i) => {
      const x = (i % 4) * W, y = Math.floor(i / 4) * H;
      g.fillStyle = '#16264a'; g.fillRect(x, y, W, H);
      g.fillStyle = '#e9edf5'; g.fillRect(x + 4, y + 4, W - 8, H - 8);
      g.fillStyle = '#16264a'; g.fillRect(x + 8, y + 8, W - 16, H - 16);
      g.fillStyle = '#ffffff'; g.font = 'bold 26px "Trebuchet MS", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(n.toUpperCase(), x + W / 2, y + H / 2 + 1, W - 30);
    });
    return T.toTex(c, { aniso: 8 });
  }
  function exitSignTex() {
    const c = T.canvas(256, 96), g = c.getContext('2d');
    g.fillStyle = '#0a8a3a'; g.fillRect(0, 0, 256, 96);
    g.fillStyle = '#eafff0'; g.font = 'bold 54px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('EXIT', 150, 50);
    // little running man
    g.save(); g.translate(48, 48); g.strokeStyle = '#eafff0'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.arc(4, -26, 7, 0, 7); g.fillStyle = '#eafff0'; g.fill();
    g.beginPath(); g.moveTo(0, -16); g.lineTo(-6, 8); g.lineTo(-22, 26); g.moveTo(-6, 8); g.lineTo(10, 20); g.lineTo(12, 34); g.moveTo(-1, -10); g.lineTo(-20, -2); g.moveTo(-1, -10); g.lineTo(16, -4); g.stroke();
    g.restore();
    return T.toTex(c, { noMip: true });
  }
  function doorTex(kind) {
    const c = T.canvas(128, 256), g = c.getContext('2d');
    if (kind === 'exit') {
      g.fillStyle = '#2e4a3c'; g.fillRect(0, 0, 128, 256);
      g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(8, 8, 112, 240);
      g.fillStyle = '#c7ccd2'; g.fillRect(6, 122, 116, 12);                                  // push bar
      g.fillStyle = '#e8e8e8'; g.font = 'bold 15px Arial'; g.textAlign = 'center'; g.fillText('FIRE EXIT', 64, 60); g.font = '10px Arial'; g.fillText('KEEP CLEAR', 64, 78);
    } else {
      const gr = g.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, '#7a5232'); gr.addColorStop(0.5, '#8e6240'); gr.addColorStop(1, '#6c4628');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 256);
      for (let i = 0; i < 30; i++) { g.strokeStyle = `rgba(50,25,10,${0.1 + R() * 0.15})`; g.beginPath(); const x = R() * 128; g.moveTo(x, 0); g.bezierCurveTo(x + 6, 80, x - 6, 170, x + 3, 256); g.stroke(); }
      g.fillStyle = '#1b2430'; g.fillRect(40, 34, 48, 70);                                     // vision panel
      g.strokeStyle = '#c0c4c8'; g.lineWidth = 3; g.strokeRect(40, 34, 48, 70);
      g.fillStyle = 'rgba(140,170,200,0.25)'; g.beginPath(); g.moveTo(44, 100); g.lineTo(70, 38); g.lineTo(84, 38); g.lineTo(58, 100); g.fill();
      g.fillStyle = '#9ea4aa'; g.fillRect(0, 220, 128, 36);                                    // kick plate
    }
    return T.toTex(c, { aniso: 4 });
  }
  function curtainTex(hex) {
    const c = T.canvas(256, 256), g = c.getContext('2d');
    for (let x = 0; x < 256; x++) {
      const k = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin((x / 256) * Math.PI * 8), 1.5);
      const col = new THREE.Color(hex).multiplyScalar(k);
      g.fillStyle = '#' + col.getHexString(); g.fillRect(x, 0, 1, 256);
    }
    noiseFill(g, 256, 256, 0, 10, true);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 230, 256, 26);
    return T.toTex(c, { repeat: [1, 1] });
  }
  function outsideTex() {
    const c = T.canvas(256, 256), g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#0b1730'); gr.addColorStop(0.6, '#4a6488'); gr.addColorStop(0.62, '#dfe8f2'); gr.addColorStop(1, '#f6f9fc');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#fffbe8'; g.beginPath(); g.arc(190, 50, 16, 0, 7); g.fill();
    for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(R() * 256, R() * 140, 1, 1); }
    g.fillStyle = '#101820';
    for (let i = 0; i < 9; i++) { const x = i * 32 + R() * 10, h = 40 + R() * 40; g.beginPath(); g.moveTo(x - 16, 160); g.lineTo(x, 160 - h); g.lineTo(x + 16, 160); g.fill(); }
    return T.toTex(c, { noMip: true });
  }

  /* ======================= GEOMETRY HELPERS ======================= */
  /** Collects quads with explicit UVs into one BufferGeometry. */
  class QuadBuilder {
    constructor() { this.p = []; this.n = []; this.uv = []; this.i = []; }
    /** a,b,c,d: [x,y,z] corners in order around the quad; nrm: desired facing. */
    quad(a, b, c, d, nrm, uva, uvb, uvc, uvd) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      const flip = cx * nrm[0] + cy * nrm[1] + cz * nrm[2] < 0;
      const o = this.p.length / 3;
      for (const [p, t] of [[a, uva], [b, uvb], [c, uvc], [d, uvd]]) { this.p.push(p[0], p[1], p[2]); this.n.push(nrm[0], nrm[1], nrm[2]); this.uv.push(t[0], t[1]); }
      if (flip) this.i.push(o, o + 2, o + 1, o, o + 3, o + 2); else this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
      g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
      g.computeBoundingSphere();
      return g;
    }
  }

  const BOX = () => (BOX.g || (BOX.g = new THREE.BoxGeometry(1, 1, 1)));
  /** A vertex-coloured furniture model made of boxes & cylinders, merged into one geometry. */
  function Model() {
    const parts = [];
    const col = (c) => new THREE.Color(c);
    const M = {
      box(w, h, d, x, y, z, c, rx = 0, ry = 0, rz = 0) { parts.push({ geo: BOX(), matrix: U.mat(x, y, z, rx, ry, rz, w, h, d), color: col(c) }); return M; },
      cyl(rt, rb, h, x, y, z, c, seg = 10, rx = 0, ry = 0, rz = 0) { parts.push({ geo: new THREE.CylinderGeometry(rt, rb, h, seg), matrix: U.mat(x, y, z, rx, ry, rz), color: col(c) }); return M; },
      geo(g, m, c) { parts.push({ geo: g, matrix: m, color: col(c) }); return M; },
      build() { return U.mergeGeos(parts, true); },
    };
    return M;
  }
  const C = {
    blue: 0x2c5aa8, navy: 0x1d2c50, metal: 0x8d939b, dmetal: 0x45494f, wood: 0xb2834f, dwood: 0x6b4526, beech: 0xd2a874,
    white: 0xe9e7e0, lam: 0xdcd6c6, black: 0x18181b, grey: 0x5c6068, lgrey: 0x9ca1a8, red: 0xa42424, green: 0x2a7a42,
    orange: 0xd06a20, teal: 0x1f7f80, plum: 0x6c2a5c, steel: 0xb8bec6, mint: 0x9fd6c8, sky: 0x7aa8d0,
  };

  /* ---- furniture models (origin on the floor, "front" = -Z) ---- */
  function chairParts(M, x, z, ry, seat = C.blue, y = 0) {
    const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    const sub = Model();
    sub.box(0.42, 0.04, 0.4, 0, 0.45, 0, seat).box(0.42, 0.34, 0.035, 0, 0.72, 0.19, seat, -0.12);
    for (const [lx, lz] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]]) sub.box(0.025, 0.45, 0.025, lx, 0.225, lz, C.dmetal);
    M.geo(sub.build(), m, 0xffffff);
  }
  function stoolParts(M, x, z, top = C.wood) {
    M.cyl(0.17, 0.17, 0.04, x, 0.64, z, top, 12);
    for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2 + Math.PI / 4; M.box(0.025, 0.64, 0.025, x + Math.cos(a) * 0.12, 0.32, z + Math.sin(a) * 0.12, C.dmetal); }
    M.cyl(0.13, 0.13, 0.02, x, 0.22, z, C.dmetal, 10);
  }
  const MODELS = {
    chair: () => { const M = Model(); chairParts(M, 0, 0, 0); return M.build(); },
    // hexagonal science bench: black epoxy top, gas tap in the middle, 6 stools around
    hexTable: () => {
      const M = Model();
      M.cyl(0.82, 0.82, 0.06, 0, 0.9, 0, C.black, 6).cyl(0.84, 0.84, 0.02, 0, 0.86, 0, C.grey, 6);
      M.cyl(0.42, 0.5, 0.84, 0, 0.42, 0, C.lam, 6);
      M.cyl(0.03, 0.03, 0.3, 0, 1.08, 0, C.steel).geo(new THREE.TorusGeometry(0.09, 0.018, 6, 10, Math.PI), U.mat(0.09, 1.23, 0, 0, 0, 0), C.steel);
      for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3 + Math.PI / 6; stoolParts(M, Math.cos(a) * 1.1, Math.sin(a) * 1.1, C.dwood); }
      return M.build();
    },
    // duo maths desk for two, chairs behind it
    duoDesk: () => {
      const M = Model();
      M.box(1.2, 0.035, 0.55, 0, 0.74, 0, C.beech).box(1.16, 0.06, 0.02, 0, 0.7, -0.26, C.dmetal);
      for (const [lx, lz] of [[-0.56, -0.24], [0.56, -0.24], [-0.56, 0.24], [0.56, 0.24]]) M.box(0.03, 0.72, 0.03, lx, 0.36, lz, C.dmetal);
      M.box(1.1, 0.02, 0.4, 0, 0.55, 0, C.dmetal);
      chairParts(M, -0.3, 0.5, 0); chairParts(M, 0.3, 0.5, 0);
      return M.build();
    },
    // sixth form: a table for four with normal chairs
    table4: () => {
      const M = Model();
      M.box(1.5, 0.04, 0.8, 0, 0.74, 0, C.white);
      for (const [lx, lz] of [[-0.7, -0.35], [0.7, -0.35], [-0.7, 0.35], [0.7, 0.35]]) M.box(0.035, 0.72, 0.035, lx, 0.36, lz, C.grey);
      chairParts(M, -0.38, 0.62, 0, C.teal); chairParts(M, 0.38, 0.62, 0, C.teal);
      chairParts(M, -0.38, -0.62, Math.PI, C.teal); chairParts(M, 0.38, -0.62, Math.PI, C.teal);
      return M.build();
    },
    // long traditional canteen folding table with attached benches (2.4 m long)
    canteen: () => {
      const M = Model();
      M.box(2.4, 0.035, 0.76, 0, 0.74, 0, C.lam).box(2.4, 0.03, 0.78, 0, 0.72, 0, C.navy);
      for (const s of [-1, 1]) {
        M.box(2.3, 0.04, 0.3, 0, 0.45, s * 0.66, C.blue);
        for (const lx of [-0.95, 0.95]) {
          M.box(0.04, 0.04, 1.5, lx, 0.3, 0, C.dmetal);
          M.box(0.035, 0.74, 0.035, lx, 0.37, s * 0.3, C.dmetal, s * 0.25);
          M.box(0.035, 0.44, 0.035, lx, 0.22, s * 0.7, C.dmetal);
        }
      }
      return M.build();
    },
    // heavy timber woodwork bench with a vise, a lower shelf and two stools
    workbench: () => {
      const M = Model();
      M.box(2.0, 0.09, 0.9, 0, 0.86, 0, C.beech);
      for (const [lx, lz] of [[-0.9, -0.38], [0.9, -0.38], [-0.9, 0.38], [0.9, 0.38]]) M.box(0.1, 0.82, 0.1, lx, 0.41, lz, C.dwood);
      M.box(1.8, 0.04, 0.7, 0, 0.22, 0, C.dwood).box(1.85, 0.08, 0.06, 0, 0.6, -0.4, C.dwood).box(1.85, 0.08, 0.06, 0, 0.6, 0.4, C.dwood);
      for (const sx of [-1, 1]) {
        M.box(0.22, 0.12, 0.16, sx * 0.72, 0.84, -0.5, C.dmetal).box(0.24, 0.16, 0.04, sx * 0.72, 0.86, -0.6, C.dmetal);
        M.cyl(0.012, 0.012, 0.36, sx * 0.72, 0.8, -0.66, C.steel, 6, 0, 0, Math.PI / 2);
      }
      M.box(0.3, 0.06, 0.05, 0.1, 0.94, 0.1, C.red).box(0.05, 0.03, 0.25, -0.3, 0.92, 0.05, C.steel); // a mallet and a ruler
      stoolParts(M, -0.5, 0.75, C.dwood); stoolParts(M, 0.5, 0.75, C.dwood);
      return M.build();
    },
    // computer row: 3 monitors + keyboards + office chairs
    compDesk: () => {
      const M = Model();
      M.box(2.4, 0.04, 0.75, 0, 0.73, 0, C.lgrey);
      for (const lx of [-1.15, 1.15]) M.box(0.04, 0.72, 0.7, lx, 0.36, 0, C.grey);
      for (const mx of [-0.8, 0, 0.8]) {
        M.box(0.52, 0.34, 0.04, mx, 1.02, -0.2, C.black).box(0.06, 0.12, 0.05, mx, 0.8, -0.2, C.dmetal).box(0.2, 0.01, 0.15, mx, 0.755, -0.2, C.dmetal);
        M.box(0.42, 0.02, 0.14, mx, 0.76, 0.08, C.black);
        // office chair
        M.box(0.46, 0.06, 0.44, mx, 0.48, 0.62, C.black).box(0.44, 0.5, 0.06, mx, 0.8, 0.85, C.black).cyl(0.03, 0.03, 0.4, mx, 0.25, 0.62, C.dmetal);
        for (let k = 0; k < 5; k++) { const a = (k * 2 * Math.PI) / 5; M.box(0.28, 0.03, 0.04, mx + Math.cos(a) * 0.14, 0.05, 0.62 + Math.sin(a) * 0.14, C.dmetal, 0, -a); }
      }
      M.box(0.35, 0.4, 0.45, -0.9, 0.2, -0.1, C.black); // a tower PC under the desk
      return M.build();
    },
    monitorGlow: () => { // just the screens, emissive, instanced alongside compDesk
      const M = Model();
      for (const mx of [-0.8, 0, 0.8]) M.box(0.47, 0.29, 0.005, mx, 1.02, -0.177, 0xffffff);
      return M.build();
    },
    teacherDesk: () => {
      const M = Model();
      M.box(1.6, 0.05, 0.8, 0, 0.76, 0, C.dwood).box(0.45, 0.72, 0.75, -0.55, 0.37, 0, C.dwood).box(0.43, 0.02, 0.02, -0.55, 0.5, -0.38, C.steel).box(0.43, 0.02, 0.02, -0.55, 0.25, -0.38, C.steel);
      M.box(0.04, 0.72, 0.75, 0.78, 0.37, 0, C.dwood).box(1.5, 0.5, 0.02, 0.1, 0.48, 0.38, C.dwood);
      M.box(0.48, 0.3, 0.04, 0.2, 1.0, -0.2, C.black).box(0.05, 0.1, 0.05, 0.2, 0.82, -0.2, C.dmetal);
      M.box(0.3, 0.05, 0.22, -0.3, 0.8, 0.05, C.white).box(0.08, 0.1, 0.08, 0.6, 0.83, 0.1, C.red); // papers and a mug
      chairParts(M, 0.1, 0.6, Math.PI, C.black);
      return M.build();
    },
    projector: () => {
      const M = Model();
      M.cyl(0.03, 0.03, 0.5, 0, 2.95, 0, C.lgrey).box(0.36, 0.12, 0.3, 0, 2.66, 0, C.white).cyl(0.045, 0.045, 0.06, 0, 2.66, -0.17, C.black, 10, Math.PI / 2);
      return M.build();
    },
    filing: () => {
      const M = Model();
      M.box(0.47, 1.32, 0.62, 0, 0.66, 0, C.lgrey);
      for (let k = 0; k < 4; k++) { M.box(0.43, 0.005, 0.01, 0, 0.32 * k + 0.02, -0.31, C.dmetal).box(0.12, 0.025, 0.03, 0, 0.32 * k + 0.24, -0.32, C.steel); }
      return M.build();
    },
    officeDesk: () => {
      const M = Model();
      M.box(1.6, 0.04, 0.8, 0, 0.74, 0, C.wood).box(0.8, 0.04, 0.6, 0.6, 0.74, 0.7, C.wood);
      for (const [lx, lz] of [[-0.77, -0.37], [0.77, -0.37], [-0.77, 0.37], [0.97, 0.97]]) M.box(0.04, 0.72, 0.04, lx, 0.36, lz, C.dmetal);
      M.box(0.5, 0.32, 0.04, -0.1, 0.98, -0.2, C.black).box(0.05, 0.1, 0.05, -0.1, 0.8, -0.2, C.dmetal).box(0.42, 0.02, 0.14, -0.1, 0.77, 0.08, C.black);
      M.box(0.35, 0.06, 0.25, 0.5, 0.79, -0.1, C.white).box(0.25, 0.2, 0.3, 0.6, 0.86, 0.7, C.grey); // papers & printer
      M.box(0.46, 0.06, 0.44, -0.1, 0.48, 0.6, C.navy).box(0.44, 0.5, 0.06, -0.1, 0.8, 0.83, C.navy).cyl(0.03, 0.03, 0.4, -0.1, 0.25, 0.6, C.dmetal);
      return M.build();
    },
    counter: () => { // reception / serving counter, 3 m
      const M = Model();
      M.box(3.0, 1.0, 0.7, 0, 0.5, 0, C.dwood).box(3.1, 0.05, 0.8, 0, 1.03, 0, C.lam).box(3.0, 0.04, 0.02, 0, 0.6, -0.36, C.steel);
      return M.build();
    },
    serving: () => { // stainless canteen serving line with a sneeze guard, 4 m
      const M = Model();
      M.box(4.0, 0.9, 0.8, 0, 0.45, 0, C.steel).box(4.0, 0.04, 0.85, 0, 0.92, 0, C.lgrey);
      for (let k = 0; k < 5; k++) M.box(0.6, 0.05, 0.45, -1.6 + k * 0.8, 0.93, 0, C.dmetal);
      M.box(4.0, 0.02, 0.4, 0, 1.38, -0.1, C.mint, 0.5).box(0.03, 0.46, 0.03, -1.95, 1.15, 0.1, C.steel).box(0.03, 0.46, 0.03, 1.95, 1.15, 0.1, C.steel);
      return M.build();
    },
    medBed: () => {
      const M = Model();
      M.box(0.9, 0.08, 2.0, 0, 0.55, 0, C.steel).box(0.86, 0.14, 1.94, 0, 0.66, 0, C.white).box(0.6, 0.1, 0.35, 0, 0.78, 0.75, C.white);
      M.box(0.86, 0.05, 1.3, 0, 0.74, -0.3, C.sky);
      for (const [lx, lz] of [[-0.4, -0.9], [0.4, -0.9], [-0.4, 0.9], [0.4, 0.9]]) M.box(0.04, 0.5, 0.04, lx, 0.27, lz, C.dmetal).cyl(0.04, 0.04, 0.03, lx, 0.04, lz, C.black, 8, Math.PI / 2);
      M.box(0.9, 0.5, 0.04, 0, 0.85, 1.0, C.steel);
      return M.build();
    },
    medCurtain: () => { // a pale blue privacy curtain on a rail (L shape)
      const M = Model();
      M.box(0.03, 0.03, 2.4, 0, 2.6, 0, C.steel).box(1.6, 0.03, 0.03, 0.8, 2.6, -1.2, C.steel);
      for (let k = 0; k < 10; k++) M.box(0.02, 1.9, 0.26, 0.012 * (k % 2), 1.6, -1.08 + k * 0.24, 0x8fb8d8, 0, (k % 2 ? 0.35 : -0.35));
      return M.build();
    },
    firstAid: () => {
      const M = Model();
      M.box(0.6, 0.7, 0.2, 0, 1.5, 0, C.green).box(0.32, 0.08, 0.01, 0, 1.5, -0.105, C.white).box(0.08, 0.32, 0.01, 0, 1.5, -0.105, C.white);
      M.box(0.5, 0.9, 0.4, 0.9, 0.45, 0, C.white).box(0.04, 0.12, 0.02, 0.75, 0.7, -0.21, C.steel); // a cabinet
      return M.build();
    },
    toolRack: () => { // pegboard with saws, hammers, chisels (stands against a wall)
      const M = Model();
      M.box(2.0, 1.1, 0.04, 0, 1.6, 0.02, 0xa88a62);
      for (let k = 0; k < 6; k++) {
        const x = -0.8 + k * 0.32;
        if (k % 3 === 0) M.box(0.06, 0.5, 0.02, x, 1.6, -0.02, C.steel).box(0.08, 0.14, 0.03, x, 1.88, -0.02, C.red);       // saw-ish
        else if (k % 3 === 1) M.box(0.03, 0.34, 0.03, x, 1.55, -0.02, C.dwood).box(0.14, 0.05, 0.04, x, 1.74, -0.02, C.dmetal); // hammer
        else M.box(0.02, 0.26, 0.02, x, 1.6, -0.02, C.dwood).box(0.02, 0.1, 0.01, x, 1.42, -0.02, C.steel);                   // chisel
      }
      M.box(2.0, 0.6, 0.45, 0, 0.3, -0.2, C.dwood); // tool chest below
      return M.build();
    },
    sofa: () => {
      const M = Model();
      M.box(1.9, 0.42, 0.85, 0, 0.21, 0, C.orange).box(1.9, 0.55, 0.22, 0, 0.6, 0.32, C.orange);
      for (const sx of [-1, 1]) M.box(0.2, 0.62, 0.85, sx * 0.95, 0.31, 0, C.orange);
      M.box(0.7, 0.1, 0.6, -0.42, 0.46, -0.06, 0xe07a30).box(0.7, 0.1, 0.6, 0.42, 0.46, -0.06, 0xe07a30);
      M.box(1.0, 0.05, 0.6, 0, 0.42, -1.2, C.beech).box(0.9, 0.38, 0.05, 0, 0.2, -1.2, C.dwood); // coffee table
      return M.build();
    },
    beanbag: () => { const M = Model(); M.geo(new THREE.SphereGeometry(0.45, 12, 8), U.mat(0, 0.28, 0, 0, 0, 0, 1, 0.65, 1), C.plum); return M.build(); },
    stacked: () => { // a stack of 6 plastic chairs
      const M = Model();
      for (let k = 0; k < 6; k++) chairParts(M, 0, k * 0.015, 0, C.blue, k * 0.09);
      return M.build();
    },
    rig: () => { // lighting truss with 4 stage cans
      const M = Model();
      M.box(3.2, 0.08, 0.08, 0, 2.9, 0, C.dmetal).box(3.2, 0.08, 0.08, 0, 2.9, 0.25, C.dmetal);
      for (let k = 0; k < 8; k++) M.box(0.02, 0.02, 0.36, -1.5 + k * 0.43, 2.9, 0.12, C.dmetal, 0, 0.6);
      for (let k = 0; k < 4; k++) M.cyl(0.11, 0.13, 0.32, -1.2 + k * 0.8, 2.7, 0.12, C.black, 10, 0.5);
      return M.build();
    },
    lockers: () => { // a 2 m bank of blue lockers (against a wall, front = -Z)
      const M = Model();
      M.box(2.0, 1.85, 0.45, 0, 0.925, 0, C.navy);
      for (let k = 0; k < 6; k++) {
        const x = -0.83 + k * 0.333;
        M.box(0.31, 1.75, 0.01, x, 0.95, -0.226, C.blue).box(0.02, 0.12, 0.02, x + 0.11, 1.05, -0.235, C.steel);
        for (let v = 0; v < 3; v++) M.box(0.18, 0.01, 0.012, x, 1.6 + v * 0.04, -0.233, C.navy);
      }
      return M.build();
    },
    stage: () => { const M = Model(); M.box(3.0, 0.6, 12, 0, 0.3, 0, C.dwood).box(3.02, 0.05, 12.02, 0, 0.6, 0, C.black); return M.build(); },
    barre: () => { const M = Model(); M.cyl(0.025, 0.025, 6, 0, 1.0, 0, C.beech, 8, 0, 0, Math.PI / 2); for (let k = 0; k < 4; k++) M.box(0.04, 0.04, 0.16, -2.7 + k * 1.8, 1.0, 0.08, C.steel); return M.build(); },
    cooler: () => { const M = Model(); M.box(0.35, 1.0, 0.35, 0, 0.5, 0, C.white).cyl(0.14, 0.14, 0.4, 0, 1.2, 0, 0x6fa8dc, 12); return M.build(); },
    bin: () => { const M = Model(); M.cyl(0.18, 0.15, 0.55, 0, 0.275, 0, C.green, 10); return M.build(); },
    speaker: () => { const M = Model(); M.box(0.5, 0.9, 0.4, 0, 0.45, 0, C.black).cyl(0.15, 0.15, 0.02, 0, 0.55, -0.205, C.grey, 12, Math.PI / 2); return M.build(); },
    piano: () => { const M = Model(); M.box(1.5, 1.2, 0.6, 0, 0.6, 0, C.black).box(1.4, 0.04, 0.25, 0, 0.75, -0.4, C.white).box(0.5, 0.45, 0.35, 0, 0.23, -0.8, C.black); return M.build(); },
  };

  /* ======================= THE FLOOR PLAN ======================= */
  // Every rect: [x0, z0, x1, z1]. Rooms sit 0.5 m away from their corridor; a door bridges the gap.
  function layout() {
    const rooms = [];
    const room = (id, name, type, x0, z0, x1, z1, floor = 'carpet') => { const r = { id, name, type, x0, z0, x1, z1, floor, doors: [] }; rooms.push(r); return r; };
    // corridors
    room('spine', 'Main Corridor', 'corr', -2.5, -60, 2.5, 56);
    room('sixth', 'Sixth Form Corridor', 'corr', -38, -60, -2.5, -55);
    room('scic', 'Science Corridor', 'corr', 2.5, -60, 40, -55);
    room('mathc', 'Maths Corridor', 'corr', -38, -22, -2.5, -17);
    room('woodc', 'Woodwork Corridor', 'corr', 2.5, -22, 40, -17);
    room('dramw', 'Drama Corridor', 'corr', -16, 51, -2.5, 56);
    room('drame', 'Drama Corridor', 'corr', 2.5, 51, 16, 56);
    // Sixth Form (north-west)
    room('seat', 'Seating Area', 'seating', -13, -70, -3, -60);
    room('6a', 'Sixth Form 1', 'class6', -25.5, -71, -13.5, -60.5);
    room('6b', 'Sixth Form 2', 'class6', -38, -71, -26, -60.5);
    room('6c', 'Sixth Form 3', 'class6', -20, -54.5, -6, -44);
    // Science (north-east): 3 each side
    room('s1', 'Science 1', 'science', 3.5, -71, 14.5, -60.5);
    room('s2', 'Science 2', 'science', 15, -71, 26, -60.5);
    room('s3', 'Science 3', 'science', 26.5, -71, 37.5, -60.5);
    room('s4', 'Science 4', 'science', 3.5, -54.5, 14.5, -44);
    room('s5', 'Science 5', 'science', 15, -54.5, 26, -44);
    room('s6', 'Science 6', 'science', 26.5, -54.5, 37.5, -44);
    // Maths (middle-west): 3 each side
    room('m1', 'Maths 1', 'maths', -14, -33.5, -3.5, -22.5);
    room('m2', 'Maths 2', 'maths', -25, -33.5, -14.5, -22.5);
    room('m3', 'Maths 3', 'maths', -36, -33.5, -25.5, -22.5);
    room('m4', 'Maths 4', 'maths', -14, -16.5, -3.5, -6);
    room('m5', 'Maths 5', 'maths', -25, -16.5, -14.5, -6);
    room('m6', 'Maths 6', 'maths', -36, -16.5, -25.5, -6);
    // Woodwork (middle-east): computer room by the junction + 4 workshops
    room('comp', 'Computer Room', 'computer', 3.5, -33.5, 14, -22.5);
    room('w1', 'Woodwork 1', 'wood', 14.5, -33.5, 26.5, -22.5);
    room('w2', 'Woodwork 2', 'wood', 27, -33.5, 39, -22.5);
    room('w3', 'Woodwork 3', 'wood', 8, -16.5, 20, -6);
    room('w4', 'Woodwork 4', 'wood', 20.5, -16.5, 32.5, -6);
    // south-west
    room('med', 'Medical Room', 'medical', -11, 3, -3, 11);
    room('office', 'Office', 'office', -22, 11.5, -3, 30);
    room('porch', 'Outside', 'porch', -26.5, 19, -22.5, 23, 'outside');
    // south-east
    room('food', 'Food Court', 'food', 3, -4, 26, 14, 'pad');
    room('hall', 'Main Hall', 'hall', 3, 14.5, 28, 33, 'wood');
    room('dance', 'Dance Room', 'dance', 3, 33.5, 22, 46, 'wood');
    // far south
    room('d1', 'Drama 1', 'drama', -15, 56.5, -1, 67);
    room('d2', 'Drama 2', 'drama', 1, 56.5, 15, 67);

    const by = Object.fromEntries(rooms.map((r) => [r.id, r]));
    const doors = [];
    /** A doorway on `side` of room `a`, centred at `c` along that wall, `w` wide. */
    const door = (a, side, c, w, kind = 'open', extra = {}) => {
      const r = by[a]; let x0, z0, x1, z1;
      if (side === 'N') { x0 = c - w / 2; x1 = c + w / 2; z0 = r.z0 - 0.5; z1 = r.z0; }
      else if (side === 'S') { x0 = c - w / 2; x1 = c + w / 2; z0 = r.z1; z1 = r.z1 + 0.5; }
      else if (side === 'W') { z0 = c - w / 2; z1 = c + w / 2; x0 = r.x0 - 0.5; x1 = r.x0; }
      else { z0 = c - w / 2; z1 = c + w / 2; x0 = r.x1; x1 = r.x1 + 0.5; }
      const d = Object.assign({ id: 'd' + doors.length, room: a, side, x0, z0, x1, z1, kind, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w }, extra);
      doors.push(d); r.doors.push(d);
      return d;
    };
    // classrooms: one door near the end closest to the spine
    door('6a', 'S', -16, 1.8); door('6b', 'S', -28.5, 1.8); door('6c', 'N', -9, 1.8);
    door('s1', 'S', 6.5, 1.8); door('s2', 'S', 18, 1.8); door('s3', 'S', 29.5, 1.8);
    door('s4', 'N', 6.5, 1.8); door('s5', 'N', 18, 1.8); door('s6', 'N', 29.5, 1.8);
    door('m1', 'S', -6.5, 1.8); door('m2', 'S', -17.5, 1.8); door('m3', 'S', -28.5, 1.8);
    door('m4', 'N', -6.5, 1.8); door('m5', 'N', -17.5, 1.8); door('m6', 'N', -28.5, 1.8);
    door('comp', 'S', 6.5, 1.8); door('w1', 'S', 17.5, 1.8); door('w2', 'S', 30, 1.8);
    door('w3', 'N', 11, 1.8); door('w4', 'N', 23.5, 1.8);
    // connecting doors between neighbouring classrooms (extra loops for the chase)
    door('s1', 'E', -66, 1.4, 'open', { link: true }); door('s4', 'E', -48, 1.4, 'open', { link: true });
    door('m2', 'E', -29, 1.4, 'open', { link: true }); door('m5', 'E', -10, 1.4, 'open', { link: true });
    door('m3', 'E', -29, 1.4, 'open', { link: true }); door('w3', 'E', -10, 1.4, 'open', { link: true });
    door('6a', 'W', -66, 1.4, 'open', { link: true });
    // south-west: medical (maybe locked) and the boarded, locked Office with the EXIT
    door('med', 'E', 7, 1.8);
    door('office', 'E', 20.25, 2.0, 'office');
    door('office', 'W', 21, 2.0, 'exit');
    // south-east: Food Court & Main Hall each have 2 entrances, Dance Room 1 + the curtains
    door('food', 'W', 0.25, 2.5); door('food', 'W', 10.25, 2.5);
    door('hall', 'W', 18.25, 2.5); door('hall', 'W', 28.25, 2.5);
    door('dance', 'W', 41.25, 2.5);
    door('hall', 'S', 12, 12, 'curtain');
    // drama
    door('d1', 'N', -8, 2.0); door('d2', 'N', 8, 2.0);
    return { rooms, by, doors };
  }

  /* ======================= THE MAP ======================= */
  class SchoolMap {
    constructor() {
      this.cells = new Uint8Array(NX * NZ);   // 1 = floor
      this.flags = new Uint8Array(NX * NZ);   // FURN | DOOR | CURT
      this.roomIdx = new Uint8Array(NX * NZ); // room index + 1
      this.navCache = new Int8Array(NNX * NNZ);
      this.built = false;
      this.CELL = CELL; this.WALL_H = WALL_H;
    }

    ci(x) { return Math.floor((x - X0) / CELL); }
    cj(z) { return Math.floor((z - Z0) / CELL); }
    walk(i, j) { return i >= 0 && j >= 0 && i < NX && j < NZ && this.cells[j * NX + i] === 1; }
    fillRect(r, ridx) {
      const i0 = this.ci(r.x0 + 0.001), i1 = this.ci(r.x1 - 0.001), j0 = this.cj(r.z0 + 0.001), j1 = this.cj(r.z1 - 0.001);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * NX + i; this.cells[k] = 1; if (ridx) this.roomIdx[k] = ridx; }
    }
    flagRect(x0, z0, x1, z1, f, on) {
      const i0 = this.ci(x0 + 0.001), i1 = this.ci(x1 - 0.001), j0 = this.cj(z0 + 0.001), j1 = this.cj(z1 - 0.001);
      for (let j = Math.max(0, j0); j <= Math.min(NZ - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(NX - 1, i1); i++) {
        const k = j * NX + i; if (on) this.flags[k] |= f; else this.flags[k] &= ~f;
      }
      this.navCache.fill(0);
    }

    build() {
      if (this.built) return;
      const L = layout();
      this.rooms = L.rooms; this.by = L.by; this.doors = L.doors;
      this.rooms.forEach((r, i) => this.fillRect(r, i + 1));
      for (const d of this.doors) this.fillRect(d, 0);

      this.group = new THREE.Group();
      this.colliders = [];
      this.textures();
      this.buildFloors();
      this.buildWalls();
      this.buildFurniture();
      this.buildDecor();
      this.buildDoors();
      this.built = true;
    }

    textures() {
      const mk = (t, o) => { const m = new THREE.MeshStandardMaterial(Object.assign({ map: t.map, bumpMap: t.bump || null, roughness: 0.9, metalness: 0 }, o)); return m; };
      this.mats = {
        carpet: mk(carpetTex(), { bumpScale: 1.4, roughness: 0.97 }),
        wood: mk(woodTex(), { bumpScale: 0.8, roughness: 0.42 }),
        pad: mk(padTex(), { bumpScale: 3.0, roughness: 0.48 }),
        outside: new THREE.MeshStandardMaterial({ color: 0x6a7078, roughness: 1 }),
        wall: mk(wallTex(), { bumpScale: 0.9, roughness: 0.88 }),
        ceil: mk(ceilTex(), { roughness: 1 }),
        furn: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05 }),
        screen: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x2a64c8, emissiveIntensity: 0.55, roughness: 0.3 }),
        lightPanel: new THREE.MeshStandardMaterial({ color: 0x202020, emissive: 0xf4f6ff, emissiveIntensity: 1.6, roughness: 0.5 }),
        poster: new THREE.MeshStandardMaterial({ map: posterAtlas(), roughness: 0.55, emissive: 0xffffff, emissiveIntensity: 0.02 }),
        board: new THREE.MeshStandardMaterial({ map: boardAtlas(), roughness: 0.25, metalness: 0.05 }),
        exitSign: new THREE.MeshBasicMaterial({ map: exitSignTex(), color: 0xaaffcc }),
        door: new THREE.MeshStandardMaterial({ map: doorTex('wood'), roughness: 0.6, emissive: 0x2a1a0c, emissiveIntensity: 0.25 }),
        exitDoor: new THREE.MeshStandardMaterial({ map: doorTex('exit'), roughness: 0.5, metalness: 0.3, emissive: 0x0c2a18, emissiveIntensity: 0.35 }),
        plank: new THREE.MeshStandardMaterial({ color: 0x9a7448, roughness: 0.9, emissive: 0x3a2410, emissiveIntensity: 0.35 }),
        curtain: new THREE.MeshStandardMaterial({ map: curtainTex('#8a1020'), roughness: 0.95, side: THREE.DoubleSide, emissive: 0x3a0408, emissiveIntensity: 0.45 }),
        drape: new THREE.MeshStandardMaterial({ map: (() => { const t = curtainTex('#1c1c22'); t.wrapS = THREE.RepeatWrapping; t.repeat.set(5, 1); return t; })(), roughness: 1, side: THREE.DoubleSide }),
        gold: new THREE.MeshStandardMaterial({ color: 0xd8b04a, roughness: 0.35, metalness: 0.8, emissive: 0x6a4a10, emissiveIntensity: 0.5 }),
        outsideGlow: new THREE.MeshBasicMaterial({ map: outsideTex() }),
        mirror: new THREE.MeshStandardMaterial({ color: 0x9aa6b4, roughness: 0.05, metalness: 0.9, emissive: 0x10161e, emissiveIntensity: 1 }),
      };
      this.signNames = [];
    }

    /* ---- floors (world-space UVs per material) and one ceiling ---- */
    buildFloors() {
      const tile = { carpet: 1.5, wood: 4, pad: 1, outside: 2 };
      const qbs = {};
      const add = (mat, x0, z0, x1, z1) => {
        const qb = qbs[mat] || (qbs[mat] = new QuadBuilder()), t = tile[mat];
        qb.quad([x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], [0, 1, 0], [x0 / t, -z0 / t], [x1 / t, -z0 / t], [x1 / t, -z1 / t], [x0 / t, -z1 / t]);
      };
      for (const r of this.rooms) add(r.floor, r.x0, r.z0, r.x1, r.z1);
      for (const d of this.doors) add(d.kind === 'curtain' ? 'wood' : d.kind === 'exit' ? 'outside' : 'carpet', d.x0, d.z0, d.x1, d.z1);
      for (const k in qbs) { const m = new THREE.Mesh(qbs[k].build(), this.mats[k]); m.matrixAutoUpdate = false; this.group.add(m); }
      // ceiling: one big quad (fog hides the edges; you never see past the walls anyway)
      const qb = new QuadBuilder(), x0 = -40, x1 = 42, z0 = -73, z1 = 69, y = WALL_H;
      qb.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, -1, 0], [x0 / 1.2, z0 / 1.2], [x1 / 1.2, z0 / 1.2], [x1 / 1.2, z1 / 1.2], [x0 / 1.2, z1 / 1.2]);
      const ceil = new THREE.Mesh(qb.build(), this.mats.ceil); ceil.matrixAutoUpdate = false; this.group.add(ceil);
    }

    /* ---- walls: every floor/solid boundary on the grid becomes a wall face ---- */
    buildWalls() {
      const qb = new QuadBuilder(), H = WALL_H, U4 = 4;
      this.wallRuns = [];
      // faces with normal ±x (boundaries between columns i and i+1)
      for (let i = 0; i < NX - 1; i++) {
        let start = -1, dir = 0;
        for (let j = 0; j <= NZ; j++) {
          let d = 0;
          if (j < NZ) { const a = this.walk(i, j), b = this.walk(i + 1, j); d = a && !b ? -1 : !a && b ? 1 : 0; }
          if (d !== dir) {
            if (dir !== 0) {
              const x = X0 + (i + 1) * CELL, za = Z0 + start * CELL, zb = Z0 + j * CELL;
              qb.quad([x, 0, za], [x, 0, zb], [x, H, zb], [x, H, za], [-dir, 0, 0], [za / U4, 0], [zb / U4, 0], [zb / U4, 1], [za / U4, 1]);
              this.wallRuns.push({ axis: 'x', x, a: za, b: zb, nx: -dir, nz: 0 });
            }
            dir = d; start = j;
          }
        }
      }
      // faces with normal ±z
      for (let j = 0; j < NZ - 1; j++) {
        let start = -1, dir = 0;
        for (let i = 0; i <= NX; i++) {
          let d = 0;
          if (i < NX) { const a = this.walk(i, j), b = this.walk(i, j + 1); d = a && !b ? -1 : !a && b ? 1 : 0; }
          if (d !== dir) {
            if (dir !== 0) {
              const z = Z0 + (j + 1) * CELL, xa = X0 + start * CELL, xb = X0 + i * CELL;
              qb.quad([xa, 0, z], [xb, 0, z], [xb, H, z], [xa, H, z], [0, 0, -dir], [xa / U4, 0], [xb / U4, 0], [xb / U4, 1], [xa / U4, 1]);
              this.wallRuns.push({ axis: 'z', z, a: xa, b: xb, nx: 0, nz: -dir });
            }
            dir = d; start = i;
          }
        }
      }
      // lintels over the doorways (the curtain opening is taller)
      for (const d of this.doors) {
        const y0 = d.kind === 'curtain' ? 2.95 : 2.35;
        const x0 = d.x0, x1 = d.x1, z0 = d.z0, z1 = d.z1;
        const uvx = (a, b) => [[a / U4, y0 / H], [b / U4, y0 / H], [b / U4, 1], [a / U4, 1]];
        qb.quad([x0, y0, z0], [x1, y0, z0], [x1, H, z0], [x0, H, z0], [0, 0, -1], ...uvx(x0, x1));
        qb.quad([x0, y0, z1], [x1, y0, z1], [x1, H, z1], [x0, H, z1], [0, 0, 1], ...uvx(x0, x1));
        qb.quad([x0, y0, z0], [x0, y0, z1], [x0, H, z1], [x0, H, z0], [-1, 0, 0], ...uvx(z0, z1));
        qb.quad([x1, y0, z0], [x1, y0, z1], [x1, H, z1], [x1, H, z0], [1, 0, 0], ...uvx(z0, z1));
        qb.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [0, 0.98], [0.1, 0.98], [0.1, 1], [0, 1]);
      }
      const m = new THREE.Mesh(qb.build(), this.mats.wall); m.matrixAutoUpdate = false; this.group.add(m);
      this.wallMesh = m;
    }

    /* ---- furniture: InstancedMesh per model, chunked by 40 m area so it frustum-culls ---- */
    buildFurniture() {
      this.inst = {};   // key → [{m: Matrix4}]
      const self = this;
      const ROT = { N: 0, S: Math.PI, E: -Math.PI / 2, W: Math.PI / 2 };
      const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
      /** place a model instance; hw/hd = half footprint (local x/z) for collision (0 = no collider) */
      function put(model, x, z, ry, hw = 0, hd = 0, y = 0) {
        _e.set(0, ry, 0); _q.setFromEuler(_e); _p.set(x, y, z);
        const key = model + '|' + Math.floor((x + 60) / 40) + ',' + Math.floor((z + 80) / 40);
        (self.inst[key] || (self.inst[key] = [])).push(_m.clone().compose(_p, _q, _s));
        if (hw > 0) {
          const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
          const ex = hw * c + hd * s, ez = hw * s + hd * c;
          self.addCollider(x - ex, z - ez, x + ex, z + ez);
        }
      }
      this.put = put;
      // keep the space just inside every doorway clear
      const keepClear = [];
      for (const d of this.doors) {
        const p = 1.6;
        keepClear.push([d.x0 - (d.side === 'E' || d.side === 'W' ? p : 0.3), d.z0 - (d.side === 'N' || d.side === 'S' ? p : 0.3), d.x1 + (d.side === 'E' || d.side === 'W' ? p : 0.3), d.z1 + (d.side === 'N' || d.side === 'S' ? p : 0.3)]);
      }
      const clear = (x, z, ex, ez) => !keepClear.some((k) => x + ex > k[0] && x - ex < k[2] && z + ez > k[1] && z - ez < k[3]);

      /** room-local frame: u across, v away from the "front" (board) wall. */
      const frame = (r, side) => {
        const W = side === 'N' || side === 'S' ? r.x1 - r.x0 : r.z1 - r.z0;
        const D = side === 'N' || side === 'S' ? r.z1 - r.z0 : r.x1 - r.x0;
        const w = (u, v) => side === 'N' ? [r.x0 + u, r.z0 + v] : side === 'S' ? [r.x1 - u, r.z1 - v] : side === 'E' ? [r.x1 - v, r.z0 + u] : [r.x0 + v, r.z1 - u];
        return { W, D, w, rot: ROT[side] };
      };
      const opp = { N: 'S', S: 'N', E: 'W', W: 'E' };
      const placeL = (F, model, u, v, extraRot, hw, hd, force) => {
        const [x, z] = F.w(u, v), ry = F.rot + (extraRot || 0);
        const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
        if (!force && hw && !clear(x, z, hw * c + hd * s, hw * s + hd * c)) return false;
        put(model, x, z, ry, hw, hd);
        return true;
      };
      this.boards = []; this.projectors = [];
      const classroomBasics = (r, F, boardVariant) => {
        // whiteboard on the front wall + a ceiling projector aimed at it + teacher's desk
        const [bx, bz] = F.w(F.W / 2, 0.03);
        this.boards.push({ x: bx, z: bz, ry: F.rot, v: boardVariant });
        const [px, pz] = F.w(F.W / 2, Math.min(4.2, F.D * 0.45));
        put('projector', px, pz, F.rot);
        placeL(F, 'teacherDesk', F.W - 2.0, 1.5, Math.PI, 0.8, 0.4);
      };

      for (const r of this.rooms) {
        const mainDoor = r.doors.find((d) => !d.link) || r.doors[0];
        const front = mainDoor ? opp[mainDoor.side] : 'N';
        const F = frame(r, front);
        switch (r.type) {
          case 'class6': {
            classroomBasics(r, F, 3);
            for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) placeL(F, 'table4', 2.4 + a * ((F.W - 4.8) / 2), 3.4 + b * 2.4, 0, 0.75, 0.95);
            break;
          }
          case 'science': {
            classroomBasics(r, F, 1);
            for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) placeL(F, 'hexTable', F.W * (0.3 + a * 0.4), 3.6 + b * 3.6, 0, 0.9, 0.9);
            placeL(F, 'firstAid', 0.25, F.D - 1.5, Math.PI / 2, 0.3, 0.12);
            break;
          }
          case 'maths': {
            classroomBasics(r, F, 0);
            for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) placeL(F, 'duoDesk', 2.2 + a * ((F.W - 4.4) / 2), 3.0 + b * 1.65, 0, 0.62, 0.35);
            break;
          }
          case 'computer': {
            classroomBasics(r, F, 0);
            for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) {
              if (placeL(F, 'compDesk', 2.6 + a * (F.W - 5.2), 3.4 + b * 2.4, 0, 1.2, 0.4)) { const [x, z] = F.w(2.6 + a * (F.W - 5.2), 3.4 + b * 2.4); put('monitorGlow', x, z, F.rot); }
            }
            break;
          }
          case 'wood': {
            classroomBasics(r, F, 2);
            for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) placeL(F, 'workbench', F.W * (0.3 + a * 0.4), 3.6 + b * 3.4, 0, 1.0, 0.5);
            placeL(F, 'toolRack', 0.3, F.D * 0.55, Math.PI / 2, 1.0, 0.3);
            placeL(F, 'toolRack', F.W - 0.3, F.D * 0.55, -Math.PI / 2, 1.0, 0.3);
            break;
          }
          case 'medical': {
            const G = frame(r, 'W');
            placeL(G, 'medBed', 1.6, 1.4, 0, 0.45, 1.0);
            placeL(G, 'medCurtain', 2.3, 1.4, 0);
            placeL(G, 'firstAid', 0.25, 5.2, -Math.PI / 2, 0.75, 0.25);
            placeL(G, 'bin', 5.5, 0.6, 0, 0.2, 0.2);
            break;
          }
          case 'office': {
            const G = frame(r, 'N');
            for (let k = 0; k < 6; k++) placeL(G, 'filing', 1.5 + k * 0.55, 0.4, Math.PI, 0.24, 0.31);
            for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) placeL(G, 'officeDesk', 4 + a * 5.5, 5 + b * 5.5, 0, 0.8, 0.5);
            placeL(G, 'counter', 15.5, 12.5, Math.PI / 2, 1.5, 0.35);
            placeL(G, 'cooler', 17.8, 1.0, 0, 0.18, 0.18);
            placeL(G, 'bin', 12.5, 17.8, 0, 0.2, 0.2);
            break;
          }
          case 'food': {
            for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) placeL(frame(r, 'N'), 'canteen', 5 + a * 4.4, 3.0 + b * 3.6, 0, 1.2, 0.8);
            put('serving', 24.4, 5, Math.PI / 2, 2.0, 0.45);
            put('bin', 4, -3.4, 0, 0.2, 0.2);
            break;
          }
          case 'hall': {
            const G = frame(r, 'N');
            for (let a = 0; a < 4; a++) for (const v of [2.8, 5.8, 12.4, 15.4]) placeL(G, 'canteen', 4 + a * 4.6, v, 0, 1.2, 0.8);
            put('stage', 26.5, 23.75, 0, 1.5, 6.0);
            put('piano', 23.5, 15.5, Math.PI, 0.75, 0.4);
            break;
          }
          case 'dance': {
            put('barre', 12.5, 45.9, 0, 3, 0.1);
            for (const x of [4.0, 21.0]) put('stacked', x, 45.2, 0, 0.25, 0.25);
            put('speaker', 21.3, 34.5, -Math.PI / 2, 0.25, 0.2);
            put('speaker', 21.3, 44.0, -Math.PI / 2, 0.25, 0.2);
            break;
          }
          case 'drama': {
            classroomBasics(r, F, 3);
            for (let k = 0; k < 3; k++) placeL(F, 'stacked', 0.7, F.D - 1.2 - k * 0.8, 0, 0.25, 0.25);
            put('rig', (r.x0 + r.x1) / 2, r.z0 + 3.5, 0); put('rig', (r.x0 + r.x1) / 2, r.z0 + 7.5, 0);
            for (let a = 0; a < 3; a++) placeL(F, 'chair', F.W * 0.3 + a * 1.4, F.D * 0.62, Math.PI * 0.05 * (a - 1));
            break;
          }
          case 'seating': {
            put('sofa', -10, -67.8, Math.PI, 0.95, 0.45); put('sofa', -5.5, -67.8, Math.PI, 0.95, 0.45);
            put('beanbag', -11.6, -63.5, 0, 0.4, 0.4); put('beanbag', -9.8, -63.0, 0, 0.4, 0.4); put('beanbag', -4.2, -63.4, 0, 0.4, 0.4);
            put('table4', -7.8, -64.2, Math.PI / 2, 0.75, 0.95);
            break;
          }
        }
      }
      // lockers along blank corridor walls
      const lockers = [
        ['spine', 'W', -14, 1], ['spine', 'W', -12, 1], ['spine', 'W', -4, 1], ['spine', 'W', -2, 1],
        ['spine', 'E', -14, 1], ['spine', 'E', -12, 1], ['spine', 'E', -38, 1], ['spine', 'E', -36, 1], ['spine', 'W', -40, 1], ['spine', 'W', -38, 1],
        ['spine', 'E', 48, 1], ['spine', 'W', 40, 1], ['spine', 'W', 42, 1],
        ['sixth', 'S', -36, 1], ['sixth', 'S', -34, 1], ['sixth', 'S', -24, 1],
        ['mathc', 'N', -37, 0], ['woodc', 'S', 36, 1], ['woodc', 'S', 38, 1], ['scic', 'N', 39, 0],
      ];
      this.lockerSpots = [];
      for (const [rid, side, c] of lockers) {
        const r = this.by[rid];
        let x, z, ry;
        if (side === 'W') { x = r.x0 + 0.23; z = c; ry = -Math.PI / 2; } else if (side === 'E') { x = r.x1 - 0.23; z = c; ry = Math.PI / 2; }
        else if (side === 'N') { x = c; z = r.z0 + 0.23; ry = Math.PI; } else { x = c; z = r.z1 - 0.23; ry = 0; }
        if (!clear(x, z, 1, 1)) continue;
        put('lockers', x, z, ry, 1.0, 0.23);
        this.lockerSpots.push({ x, z });
      }
      // build the InstancedMeshes
      this.geos = {};
      for (const key in this.inst) {
        const name = key.split('|')[0];
        const geo = this.geos[name] || (this.geos[name] = MODELS[name]());
        const list = this.inst[key];
        const mesh = new THREE.InstancedMesh(geo, name === 'monitorGlow' ? this.mats.screen : this.mats.furn, list.length);
        list.forEach((m, i) => mesh.setMatrixAt(i, m));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
      }
    }

    addCollider(x0, z0, x1, z1) {
      this.colliders.push([x0, z0, x1, z1]);
      this.flagRect(x0, z0, x1, z1, FURN, true);
    }

    /* ---- posters, whiteboards, signs, ceiling lights, drapes, mirrors ---- */
    buildDecor() {
      const B = new U.Batcher();
      const plane = new THREE.PlaneGeometry(1, 1);
      // whiteboards (2.4 × 1.2) from the atlas
      for (const b of this.boards) {
        const u = (b.v % 2) * 0.5, v = b.v < 2 ? 0.5 : 0;
        B.add('board', plane, U.mat(b.x, 1.45, b.z, 0, b.ry, 0, 2.4, 1.2, 1), null, [u, v, 0.5, 0.5]);
      }
      // posters on corridor walls (and one in most rooms), cycling through the four values
      let pi = 0;
      const posterAt = (x, z, nx, nz) => {
        const ry = Math.atan2(nx, nz);
        B.add('poster', plane, U.mat(x + nx * 0.02, 1.62, z + nz * 0.02, 0, ry, 0, 0.72, 1.0, 1), null, [(pi % 4) * 0.25, 0, 0.25, 1]);
        pi++;
      };
      const lockerNear = (x, z) => this.lockerSpots.some((l) => Math.hypot(l.x - x, l.z - z) < 1.6);
      for (const w of this.wallRuns) {
        const len = w.b - w.a; if (len < 2.4) continue;
        const k = Math.max(1, Math.floor(len / 7));
        for (let n = 0; n < k; n++) {
          const t = w.a + (len * (n + 0.5)) / k;
          const x = w.axis === 'x' ? w.x : t, z = w.axis === 'x' ? t : w.z;
          const ri = this.roomIdx[this.cj(z + w.nz * 0.3) * NX + this.ci(x + w.nx * 0.3)] - 1;
          const r = this.rooms[ri]; if (!r) continue;
          if (r.type !== 'corr' && (n > 0 || len < 5 || R() < 0.4)) continue;   // corridors get lots; rooms get the odd one
          if (r.type === 'porch' || lockerNear(x, z)) continue;
          // keep posters off whiteboards
          if (this.boards.some((b) => Math.hypot(b.x - x, b.z - z) < 1.8)) continue;
          posterAt(x, z, w.nx, w.nz);
        }
      }
      // room-name plates above every doorway (corridor side)
      const names = [];
      const signFor = (d) => {
        const r = this.by[d.room];
        if (d.link || r.type === 'porch') return;
        let i = names.indexOf(r.name); if (i < 0) { i = names.length; names.push(r.name); }
        const n = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[d.side];
        const ox = d.side === 'E' ? d.x1 : d.side === 'W' ? d.x0 : d.cx, oz = d.side === 'S' ? d.z1 : d.side === 'N' ? d.z0 : d.cz;
        const wide = d.kind === 'curtain', y = wide ? 3.07 : 2.62;
        const slot = (k) => [(k % 4) * 0.25, 1 - (Math.floor(k / 4) + 1) / 16, 0.25, 1 / 16];
        B.add('sign', plane, U.mat(ox + n[0] * 0.015, y, oz + n[1] * 0.015, 0, Math.atan2(n[0], n[1]), 0, 1.2, 0.3, 1), null, slot(i));
        if (wide) {   // the Main Hall side of the curtains says where they lead
          let k = names.indexOf('Dance Room'); if (k < 0) { k = names.length; names.push('Dance Room'); }
          B.add('sign', plane, U.mat(ox, y, (n[1] > 0 ? d.z0 : d.z1) - n[1] * 0.015, 0, Math.atan2(-n[0], -n[1]), 0, 1.2, 0.3, 1), null, slot(k));
        }
      };
      for (const d of this.doors) signFor(d);
      const mats = {
        board: this.mats.board, poster: this.mats.poster,
        sign: new THREE.MeshStandardMaterial({ map: signAtlas(names), roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0.06 }),
      };
      const decor = B.build(mats); this.group.add(decor);

      // ceiling light panels (lit in the intro, dead once the power cuts)
      const spots = [];
      for (const r of this.rooms) {
        if (r.type === 'porch') continue;
        const w = r.x1 - r.x0, d = r.z1 - r.z0;
        const nx = Math.max(1, Math.round(w / 4.5)), nz = Math.max(1, Math.round(d / 4.5));
        for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) spots.push([r.x0 + (w * (a + 0.5)) / nx, r.z0 + (d * (b + 0.5)) / nz]);
      }
      const lp = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 0.04, 0.6), this.mats.lightPanel, spots.length);
      spots.forEach(([x, z], i) => lp.setMatrixAt(i, U.mat(x, WALL_H - 0.02, z)));
      lp.instanceMatrix.needsUpdate = true; lp.computeBoundingSphere(); lp.matrixAutoUpdate = false;
      this.group.add(lp); this.lightPanels = lp;

      // drama rooms: black drapes along the back & side walls
      for (const id of ['d1', 'd2']) {
        const r = this.by[id];
        const drape = (x, z, w, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.0), this.mats.drape); m.position.set(x, 1.5, z); m.rotation.y = ry; this.group.add(m); };
        drape((r.x0 + r.x1) / 2, r.z1 - 0.06, r.x1 - r.x0 - 0.2, Math.PI);
        drape(id === 'd1' ? r.x0 + 0.06 : r.x1 - 0.06, (r.z0 + r.z1) / 2 + 1, r.z1 - r.z0 - 2.4, id === 'd1' ? Math.PI / 2 : -Math.PI / 2);
      }
      // dance room mirrors on the south wall
      const dr = this.by.dance;
      const mirror = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.0), this.mats.mirror);
      mirror.position.set((dr.x0 + dr.x1) / 2, 1.45, dr.z1 - 0.03); mirror.rotation.y = Math.PI; this.group.add(mirror);

      // green EXIT signs: above the office door (corridor side) and the exit door (inside)
      const od = this.doors.find((d) => d.kind === 'office'), ed = this.doors.find((d) => d.kind === 'exit');
      this.exitSigns = [];
      for (const [x, z, ry] of [[od.x1 + 0.02, od.cz, Math.PI / 2], [ed.x1 + 0.02, ed.cz, Math.PI / 2], [od.x0 - 0.02, od.cz, -Math.PI / 2]]) {
        const s = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.3), this.mats.exitSign); s.position.set(x, 2.95, z); s.rotation.y = ry; this.group.add(s); this.exitSigns.push(s);
      }
      // the moonlit outside, seen through the exit
      const pr = this.by.porch;
      const out = new THREE.Mesh(new THREE.PlaneGeometry(pr.z1 - pr.z0, WALL_H), this.mats.outsideGlow);
      out.position.set(pr.x0 + 0.03, WALL_H / 2, (pr.z0 + pr.z1) / 2); out.rotation.y = Math.PI / 2; this.group.add(out);
    }

    /* ---- dynamic doors: locked doors, the boarded Office, the EXIT, the Dance Room curtains ---- */
    buildDoors() {
      this.dyn = {};
      const boxG = new THREE.BoxGeometry(1, 1, 1);
      for (const d of this.doors) {
        if (d.kind === 'open') continue;
        const o = { d, state: '', t: 0, group: new THREE.Group() };
        this.group.add(o.group);
        const horiz = d.side === 'N' || d.side === 'S';   // the opening runs along x
        const w = horiz ? d.x1 - d.x0 : d.z1 - d.z0;
        if (d.kind === 'curtain') {
          // two heavy velvet halves with a gold hem
          o.halves = [];
          for (const s of [-1, 1]) {
            const pivot = new THREE.Group(); pivot.position.set(s < 0 ? d.x0 : d.x1, 0, d.cz); o.group.add(pivot);
            const g = new THREE.PlaneGeometry(w / 2, 2.95, 28, 1);
            const p = g.attributes.position;
            for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin((p.getX(k) / (w / 2)) * Math.PI * 12) * 0.09);
            g.computeVertexNormals();
            const m = new THREE.Mesh(g, this.mats.curtain); m.position.set(-s * w / 4, 1.475, 0); pivot.add(m);
            const hem = new THREE.Mesh(boxG, this.mats.gold); hem.scale.set(w / 2, 0.06, 0.12); hem.position.set(-s * w / 4, 0.05, 0); pivot.add(hem);
            o.halves.push(pivot);
          }
          o.open = 0; o.target = 0;
          o.state = 'closed';
          this.flagRect(d.x0, d.z0, d.x1, d.z1, CURT, true);
        } else {
          // a hinged door leaf in the middle of the wall gap
          const hinge = new THREE.Group();
          const leaves = d.kind === 'exit' ? 2 : 1;
          o.leaves = [];
          for (let k = 0; k < leaves; k++) {
            const lw = w / leaves;
            const h = new THREE.Group();
            if (horiz) h.position.set(k === 0 ? d.x0 : d.x1, 0, d.cz); else h.position.set(d.cx, 0, k === 0 ? d.z0 : d.z1);
            const leaf = new THREE.Mesh(boxG, d.kind === 'exit' ? this.mats.exitDoor : this.mats.door);
            leaf.scale.set(horiz ? lw : 0.05, 2.32, horiz ? 0.05 : lw);
            const sgn = k === 0 ? 1 : -1;
            if (horiz) leaf.position.set(sgn * lw / 2, 1.16, 0); else leaf.position.set(0, 1.16, sgn * lw / 2);
            h.add(leaf);
            o.leaves.push({ h, sgn });
            hinge.add(h);
          }
          o.group.add(hinge);
          // the glowing lock plate (colour = what opens it)
          const lockCol = d.kind === 'exit' ? 0xff2a2a : d.kind === 'office' ? 0x2a7dff : 0xffd21e;
          const plateMat = new THREE.MeshStandardMaterial({ color: lockCol, emissive: lockCol, emissiveIntensity: 1.2, roughness: 0.4 });
          o.plates = [];
          const n = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[d.side];
          for (const sgn of [1, -1]) {   // both faces of the door
            const pl = new THREE.Mesh(boxG, plateMat);
            pl.scale.set(horiz ? 0.16 : 0.02, 0.22, horiz ? 0.02 : 0.16);
            pl.position.set(d.cx + (horiz ? w * 0.32 : 0) + n[0] * 0.04 * sgn, 1.1, d.cz + (horiz ? 0 : w * 0.32) + n[1] * 0.04 * sgn);
            o.group.add(pl); o.plates.push(pl);
          }
          o.plateMat = plateMat;
          o.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.softDot(), color: lockCol, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
          o.halo.scale.set(1.2, 1.2, 1); o.halo.position.set(d.cx + n[0] * 0.4, 1.1, d.cz + n[1] * 0.4); o.group.add(o.halo);
          if (d.kind === 'office') {
            // three boards nailed across the corridor side
            o.boards = [];
            const bx = d.x1 + 0.08;
            [[1.75, 0.32], [1.15, -0.28], [0.55, 0.22]].forEach(([y, rot]) => {
              const b = new THREE.Mesh(boxG, this.mats.plank); b.scale.set(0.05, 0.2, w + 0.5);
              b.position.set(bx, y, d.cz); b.rotation.x = rot; o.group.add(b); o.boards.push(b);
            });
          }
          o.open = 0; o.target = 0;
          o.state = 'locked';
          this.flagRect(d.x0, d.z0, d.x1, d.z1, DOOR, true);
        }
        this.dyn[d.id] = o;
      }
      this.officeDoor = this.doors.find((d) => d.kind === 'office');
      this.exitDoor = this.doors.find((d) => d.kind === 'exit');
      this.curtainDoor = this.doors.find((d) => d.kind === 'curtain');
    }

    /** Choose which room is the yellow-key room (or none) for this round. */
    setLockedRoom(roomId) {
      // remove an old yellow-lock leaf
      if (this.yellow) { this.yellow.d.yellow = false; this.group.remove(this.yellow.group); this.flagRect(this.yellow.d.x0, this.yellow.d.z0, this.yellow.d.x1, this.yellow.d.z1, DOOR, false); delete this.dyn[this.yellow.d.id]; this.yellow = null; }
      const r = this.by[roomId]; if (!r) return;
      const d = r.doors.find((x) => !x.link);
      const o = { d, state: 'locked', open: 0, target: 0, group: new THREE.Group(), leaves: [] };
      const horiz = d.side === 'N' || d.side === 'S', w = horiz ? d.x1 - d.x0 : d.z1 - d.z0;
      const boxG = new THREE.BoxGeometry(1, 1, 1);
      const h = new THREE.Group(); if (horiz) h.position.set(d.x0, 0, d.cz); else h.position.set(d.cx, 0, d.z0);
      const leaf = new THREE.Mesh(boxG, this.mats.door); leaf.scale.set(horiz ? w : 0.05, 2.32, horiz ? 0.05 : w);
      if (horiz) leaf.position.set(w / 2, 1.16, 0); else leaf.position.set(0, 1.16, w / 2);
      h.add(leaf); o.group.add(h); o.leaves.push({ h, sgn: 1 });
      o.plateMat = new THREE.MeshStandardMaterial({ color: 0xffd21e, emissive: 0xffd21e, emissiveIntensity: 1.2 });
      const n = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[d.side];
      o.plates = [];
      for (const sgn of [1, -1]) {
        const pl = new THREE.Mesh(boxG, o.plateMat); pl.scale.set(horiz ? 0.16 : 0.02, 0.22, horiz ? 0.02 : 0.16);
        pl.position.set(d.cx + (horiz ? w * 0.32 : 0) + n[0] * 0.04 * sgn, 1.1, d.cz + (horiz ? 0 : w * 0.32) + n[1] * 0.04 * sgn); o.group.add(pl); o.plates.push(pl);
      }
      o.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.softDot(), color: 0xffd21e, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
      o.halo.scale.set(1.2, 1.2, 1); o.halo.position.set(d.cx + n[0] * 0.4, 1.1, d.cz + n[1] * 0.4); o.group.add(o.halo);
      this.group.add(o.group);
      d.yellow = true;
      this.flagRect(d.x0, d.z0, d.x1, d.z1, DOOR, true);
      this.dyn[d.id] = o; this.yellow = o;
    }

    /** Reset every dynamic door to its start-of-round state. */
    resetDoors() {
      for (const id in this.dyn) {
        const o = this.dyn[id], d = o.d;
        o.open = 0; o.target = 0; o.t = 0;
        if (d.kind === 'curtain') { o.state = 'closed'; this.flagRect(d.x0, d.z0, d.x1, d.z1, CURT, true); }
        else {
          o.state = d.kind === 'office' ? 'boarded' : 'locked';
          this.flagRect(d.x0, d.z0, d.x1, d.z1, DOOR, true);
          if (o.boards) o.boards.forEach((b, i) => { b.visible = true; b.position.y = [1.75, 1.15, 0.55][i]; b.position.x = d.x1 + 0.08; b.rotation.z = 0; });
          if (o.plateMat) o.plateMat.emissiveIntensity = 1.2;
          if (o.halo) o.halo.visible = true;
        }
        this.poseDoor(o);
      }
    }

    /** Apply a door state ('open' | 'locked' | 'boarded' | curtain 'open'/'closed'). */
    setDoor(id, state) {
      const o = this.dyn[id]; if (!o) return;
      const d = o.d; o.state = state;
      if (d.kind === 'curtain') { o.target = state === 'open' ? 1 : 0; this.flagRect(d.x0, d.z0, d.x1, d.z1, CURT, state !== 'open'); return; }
      if (state === 'locked' && o.boards) o.boards.forEach((b) => { b.userData.fall = 0.001; });
      if (state === 'open') {
        o.target = 1; this.flagRect(d.x0, d.z0, d.x1, d.z1, DOOR, false);
        if (o.plateMat) o.plateMat.emissiveIntensity = 0.1;
        if (o.halo) o.halo.visible = false;
        if (o.boards) o.boards.forEach((b) => { if (b.visible && !b.userData.fall) b.userData.fall = 0.001; });
      }
    }
    poseDoor(o) {
      const d = o.d, k = U.easeInOut(o.open);
      if (o.halves) {
        const w = d.x1 - d.x0;
        o.halves.forEach((p) => { p.scale.x = U.lerp(1, 0.09, k); });
        void w;
      } else if (o.leaves) {
        const into = { N: 1, S: -1, E: -1, W: 1 }[d.side];   // swing into the room
        for (const L of o.leaves) {
          const horiz = d.side === 'N' || d.side === 'S';
          L.h.rotation.y = (horiz ? 1 : -1) * L.sgn * into * k * 1.75 * (d.kind === 'exit' ? -1 : 1);
        }
      }
    }
    update(dt, time) {
      for (const id in this.dyn) {
        const o = this.dyn[id];
        if (o.open !== o.target) { o.open = o.target > o.open ? Math.min(o.target, o.open + dt * (o.halves ? 1.4 : 1.2)) : Math.max(o.target, o.open - dt * 1.4); this.poseDoor(o); }
        if (o.halo && o.halo.visible) o.halo.material.opacity = 0.35 + Math.sin(time * 3 + o.d.cz) * 0.15;
        if (o.boards) for (const b of o.boards) {
          if (!b.userData.fall || !b.visible) continue;
          b.userData.fall += dt;
          b.position.y = Math.max(0.05, b.position.y - b.userData.fall * b.userData.fall * 4);
          b.position.x += dt * 0.6; b.rotation.z = Math.min(1.5, b.rotation.z + dt * 3);
          if (b.userData.fall > 1.4) { b.visible = false; b.userData.fall = 0; }
        }
      }
    }

    /* ======================= QUERIES ======================= */
    blocked(i, j) {
      if (i < 0 || j < 0 || i >= NX || j >= NZ) return true;
      const k = j * NX + i;
      return this.cells[k] !== 1 || (this.flags[k] & (FURN | DOOR)) !== 0;
    }
    /** Is a circle of radius r at (x, z) clear of walls, furniture and closed doors? */
    free(x, z, r) {
      const i0 = this.ci(x - r), i1 = this.ci(x + r), j0 = this.cj(z - r), j1 = this.cj(z + r);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.blocked(i, j)) return false;
      return true;
    }
    /** Slide a circle by (dx, dz); returns the new [x, z]. */
    move(x, z, dx, dz, r) {
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.12));
      const sx = dx / steps, sz = dz / steps;
      for (let s = 0; s < steps; s++) {
        if (this.free(x + sx, z, r)) x += sx;
        if (this.free(x, z + sz, r)) z += sz;
      }
      return [x, z];
    }
    inCurtain(x, z) { const i = this.ci(x), j = this.cj(z); return i >= 0 && j >= 0 && i < NX && j < NZ && (this.flags[j * NX + i] & CURT) !== 0; }
    /** Grid line of sight (walls, closed doors and closed curtains block; furniture doesn't). */
    los(x1, z1, x2, z2) {
      const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz), n = Math.ceil(len / 0.2);
      for (let s = 1; s < n; s++) {
        const t = s / n, i = this.ci(x1 + dx * t), j = this.cj(z1 + dz * t);
        if (i < 0 || j < 0 || i >= NX || j >= NZ) return false;
        const k = j * NX + i;
        if (this.cells[k] !== 1 || (this.flags[k] & (DOOR | CURT))) return false;
      }
      return true;
    }
    roomAt(x, z) {
      const i = this.ci(x), j = this.cj(z);
      if (i < 0 || j < 0 || i >= NX || j >= NZ) return null;
      return this.rooms[this.roomIdx[j * NX + i] - 1] || null;
    }
    /** A random point in a room that's free of furniture (radius r). */
    randomFree(room, r = 0.5) {
      for (let k = 0; k < 80; k++) {
        const x = U.rand(room.x0 + 0.8, room.x1 - 0.8), z = U.rand(room.z0 + 0.8, room.z1 - 0.8);
        if (this.free(x, z, r)) return [x, z];
      }
      return [(room.x0 + room.x1) / 2, (room.z0 + room.z1) / 2];
    }
    /** Cast sideways from (x,z) along (dx,dz) until a wall/furniture; returns distance (≤ max). */
    castFree(x, z, dx, dz, max) {
      for (let d = 0.1; d <= max; d += 0.1) if (!this.free(x + dx * d, z + dz * d, 0.05)) return d - 0.1;
      return max;
    }

    /* ---- A* on a 0.5 m grid (nodes cached: walkable = a 0.3 m circle fits) ---- */
    navOK(i, j) {
      if (i < 0 || j < 0 || i >= NNX || j >= NNZ) return false;
      const k = j * NNX + i;
      let v = this.navCache[k];
      if (v === 0) { v = this.free(X0 + (i + 0.5) * NAV, Z0 + (j + 0.5) * NAV, 0.32) ? 1 : -1; this.navCache[k] = v; }
      return v === 1;
    }
    nearestNav(x, z) {
      const i = Math.floor((x - X0) / NAV), j = Math.floor((z - Z0) / NAV);
      if (this.navOK(i, j)) return [i, j];
      for (let r = 1; r < 5; r++) for (let a = -r; a <= r; a++) for (const [di, dj] of [[a, -r], [a, r], [-r, a], [r, a]]) if (this.navOK(i + di, j + dj)) return [i + di, j + dj];
      return null;
    }
    /** Returns a list of [x, z] waypoints (string-pulled), or null. */
    path(x1, z1, x2, z2, maxNodes = 14000) {
      const s = this.nearestNav(x1, z1), g = this.nearestNav(x2, z2);
      if (!s || !g) return null;
      const N = NNX * NNZ;
      if (!this._g) { this._g = new Float32Array(N); this._from = new Int32Array(N); this._seen = new Uint32Array(N); this._stamp = 0; }
      const G = this._g, from = this._from, seen = this._seen; const stamp = ++this._stamp;
      const sk = s[1] * NNX + s[0], gk = g[1] * NNX + g[0];
      const heap = [], hf = [];
      const push = (k, f) => { heap.push(k); hf.push(f); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= hf[i]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; [hf[p], hf[i]] = [hf[i], hf[p]]; i = p; } };
      const pop = () => {
        const top = heap[0], lk = heap.pop(), lf = hf.pop();
        if (heap.length) { heap[0] = lk; hf[0] = lf; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && hf[l] < hf[m]) m = l; if (r < heap.length && hf[r] < hf[m]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; [hf[m], hf[i]] = [hf[i], hf[m]]; i = m; } }
        return top;
      };
      const h = (k) => { const i = k % NNX, j = (k / NNX) | 0, dx = Math.abs(i - g[0]), dz = Math.abs(j - g[1]); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
      seen[sk] = stamp; G[sk] = 0; from[sk] = -1; push(sk, h(sk));
      let n = 0, found = false;
      const closed = new Set();
      while (heap.length && n < maxNodes) {
        const k = pop(); if (closed.has(k)) continue; closed.add(k); n++;
        if (k === gk) { found = true; break; }
        const i = k % NNX, j = (k / NNX) | 0;
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
          if (!di && !dj) continue;
          const ni = i + di, nj = j + dj;
          if (!this.navOK(ni, nj)) continue;
          if (di && dj && (!this.navOK(i + di, j) || !this.navOK(i, j + dj))) continue; // no corner cutting
          const nk = nj * NNX + ni, cost = G[k] + (di && dj ? 1.414 : 1);
          if (seen[nk] !== stamp || cost < G[nk]) { seen[nk] = stamp; G[nk] = cost; from[nk] = k; push(nk, cost + h(nk)); }
        }
      }
      if (!found) return null;
      const pts = [];
      for (let k = gk; k !== -1; k = from[k]) pts.push([X0 + ((k % NNX) + 0.5) * NAV, Z0 + (((k / NNX) | 0) + 0.5) * NAV]);
      pts.reverse();
      pts[pts.length - 1] = [x2, z2];
      // string-pull: skip nodes while a fat line stays clear
      const out = [pts[0]];
      let a = 0;
      while (a < pts.length - 1) {
        let b = Math.min(pts.length - 1, a + 24);
        while (b > a + 1 && !this.clearLine(pts[a][0], pts[a][1], pts[b][0], pts[b][1], 0.3)) b--;
        out.push(pts[b]); a = b;
      }
      return out;
    }
    clearLine(x1, z1, x2, z2, r) {
      const len = Math.hypot(x2 - x1, z2 - z1), n = Math.ceil(len / 0.25);
      for (let s = 1; s <= n; s++) { const t = s / n; if (!this.free(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t, r)) return false; }
      return true;
    }
  }

  SchoolMap.FURN = FURN; SchoolMap.DOOR = DOOR; SchoolMap.CURT = CURT;
  LA.SchoolMap = SchoolMap;
})(window.LA);

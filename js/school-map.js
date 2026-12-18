/* =====================================================================
   school-map.js — "Clone Wars: School Escape": the school main floor.

   Built from a 2D ASCII tile grid that follows the hand-drawn floor plan
   (1 tile = 4 m × 4 m, walls 0.4 m thick and 4.2 m high):
     • a long North↔South spine corridor
     • North T-junction: Sixth Form Corridor (W: Seating Area + 3 rooms)
       · Science Corridor (E: 6 rooms, 3 each side)
     • Middle cross-junction: Maths Corridor (W) · Woodwork Corridor
       (E: Computer Room + 4 Woodwork rooms)
     • South: Medical Room + Office/EXIT (W) · Food Court, Main Hall and the
       Dance Room behind pull-back curtains (E) · 2 Drama rooms (far South)
   A doorway ("||" on the plan) is an opening cut into a wall line.

   Walls are solid boxes (posts, runs and lintels) merged into one mesh,
   double-sided and never frustum-culled, under one continuous ceiling, so
   no angle can show the void. Collision, line of sight and A* run on a
   0.2 m occupancy grid rasterised from the same wall boxes.
   Coordinates: x = east, z = south, y = up (metres). Yaw 0 looks north (-z).
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, T = LA.Tex;
  const R = Math.random;

  const TILE = 4, HALF_T = 0.2;          // tile size, half wall thickness
  const CELL = 0.2, X0 = -32, Z0 = -52, NX = 320, NZ = 540;
  const WALL_H = 4.2, WALL_TOP = 4.26;   // the ceiling sits at 4.2; walls poke just through it
  const DOOR_TOP = 2.4, CURT_TOP = 3.4;
  const FURN = 1, DOOR = 2, CURT = 4;
  const NAV = 0.5, NNX = Math.round((NX * CELL) / NAV), NNZ = Math.round((NZ * CELL) / NAV); // A* grid

  /* ======================= THE TILE GRID =======================
     columns -7…7 (x = col × 4), rows -2…23 (z = (row - 10) × 4).
     Corridor letters (C N E M W R K) are open to each other; every other
     change of letter is a wall.                                         */
  const C_MIN = -7, R_MIN = -2;
  const GRID = [
    // c:-7 …  0  … 7
    'bbbbaaa.1122333', // r -2   Sixth Form 2 · Sixth Form 1 | Science 1-3
    'bbbbaaa.1122333', // r -1
    'NNNNNNNCEEEEEEE', // r  0   Sixth Form Corridor ─┼─ Science Corridor  (North T-junction)
    '..eeeccC4455666', // r  1   Seating Area · Sixth Form 3 | Science 4-6
    '..eeeccC4455666', // r  2
    '.......C.......', // r  3   the spine
    '.......C.......', // r  4
    'oonnmmmCPPwwxxx', // r  5   Maths 3-1 | Computer Room · Woodwork 1-2
    'oonnmmmCPPwwxxx', // r  6
    'MMMMMMMCWWWWWWW', // r  7   Maths Corridor ─┼─ Woodwork Corridor  (middle cross-junction)
    'vvvuuhhCyyyzzzz', // r  8   Maths 5 · Maths 4 · Medical | Woodwork 3-4
    'vvvuuhhCyyyzzzz', // r  9
    '....OOOCFFFFF..', // r 10   Office | Food Court
    '...XOOOCFFFFF..', // r 11   EXIT (outside) ← Office
    '....OOOCFFFFF..', // r 12
    '....OOOCFFFFF..', // r 13
    '.......CHHHHH..', // r 14   Main Hall
    '..KKKKKCHHHHH..', // r 15   Caretaker corridor
    '...tt..CHHHHH..', // r 16   Store
    '.......CHHHHH..', // r 17
    '.......CJJJJ...', // r 18   Dance Room (curtains to the Hall)
    '.......CJJJJ...', // r 19
    '.......CRRRRRRR', // r 20   Drama Corridor
    '........DDDGGGG', // r 21   Drama 1 · Drama 2
    '........DDDGGGG', // r 22
    '........DDDGGGG', // r 23
  ];
  const CORR = 'CNEMWRK';
  const LEGEND = {
    C: ['spine', 'Main Corridor', 'corr'], N: ['sixth', 'Sixth Form Corridor', 'corr'], E: ['scic', 'Science Corridor', 'corr'],
    M: ['mathc', 'Maths Corridor', 'corr'], W: ['woodc', 'Woodwork Corridor', 'corr'], R: ['dramc', 'Drama Corridor', 'corr'],
    K: ['caretc', 'Caretaker Corridor', 'corr'],
    a: ['6a', 'Sixth Form 1', 'class6'], b: ['6b', 'Sixth Form 2', 'class6'], c: ['6c', 'Sixth Form 3', 'class6'], e: ['seat', 'Seating Area', 'seating'],
    1: ['s1', 'Science 1', 'science'], 2: ['s2', 'Science 2', 'science'], 3: ['s3', 'Science 3', 'science'],
    4: ['s4', 'Science 4', 'science'], 5: ['s5', 'Science 5', 'science'], 6: ['s6', 'Science 6', 'science'],
    m: ['m1', 'Maths 1', 'maths'], n: ['m2', 'Maths 2', 'maths'], o: ['m3', 'Maths 3', 'maths'], u: ['m4', 'Maths 4', 'maths'], v: ['m5', 'Maths 5', 'maths'],
    h: ['med', 'Medical Room', 'medical'],
    P: ['comp', 'Computer Room', 'computer'], w: ['w1', 'Woodwork 1', 'wood'], x: ['w2', 'Woodwork 2', 'wood'], y: ['w3', 'Woodwork 3', 'wood'], z: ['w4', 'Woodwork 4', 'wood'],
    O: ['office', 'Office', 'office'], X: ['porch', 'Outside', 'porch', 'outside'], t: ['store', 'Store Room', 'store'],
    F: ['food', 'Food Court', 'food', 'pad'], H: ['hall', 'Main Hall', 'hall', 'wood'], J: ['dance', 'Dance Room', 'dance', 'wood'],
    D: ['d1', 'Drama 1', 'drama'], G: ['d2', 'Drama 2', 'drama'],
  };
  const tileCh = (c, r) => { const row = GRID[r - R_MIN]; return row ? row[c - C_MIN] || '.' : '.'; };
  const tileX = (c) => c * TILE, tileZ = (r) => (r - 10) * TILE;
  const colOf = (x) => Math.floor((x + TILE / 2) / TILE), rowOf = (z) => Math.floor((z + TILE / 2) / TILE) + 10;
  const isWall = (a, b) => a !== b && !(a === '.' && b === '.') && !(CORR.includes(a) && CORR.includes(b));

  /* ======================= TEXTURES (procedural, 512²) ======================= */
  function tex(c, o = {}) { const t = T.toTex(c, Object.assign({ aniso: 8 }, o)); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
  function noiseFill(g, w, h, amp) {
    const img = g.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (R() - 0.5) * amp; d[i] = U.clamp(d[i] + n, 0, 255); d[i + 1] = U.clamp(d[i + 1] + n, 0, 255); d[i + 2] = U.clamp(d[i + 2] + n, 0, 255); }
    g.putImageData(img, 0, 0);
  }
  /** Tileable value noise in [0, 1] (n×n lattice, smooth-stepped). */
  function vnoise(S, n) {
    const L = new Float32Array(n * n); for (let i = 0; i < L.length; i++) L[i] = R();
    const out = new Float32Array(S * S), sm = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < S; y++) {
      const fy = (y / S) * n, y0 = Math.floor(fy), ty = sm(fy - y0), y1 = (y0 + 1) % n;
      for (let x = 0; x < S; x++) {
        const fx = (x / S) * n, x0 = Math.floor(fx), tx = sm(fx - x0), x1 = (x0 + 1) % n;
        const a = L[y0 * n + x0] + (L[y0 * n + x1] - L[y0 * n + x0]) * tx;
        const b = L[y1 * n + x0] + (L[y1 * n + x1] - L[y1 * n + x0]) * tx;
        out[y * S + x] = a + (b - a) * ty;
      }
    }
    return out;
  }
  /** Paint a canvas per pixel: fn(x, y, i) → [r, g, b]. */
  function paint(S, fn) {
    const c = T.canvas(S, S), g = c.getContext('2d'), img = g.createImageData(S, S), d = img.data;
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
      const p = fn(x, y, i); d[i * 4] = p[0]; d[i * 4 + 1] = p[1]; d[i * 4 + 2] = p[2]; d[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  const grey = (v) => { v = U.clamp(v, 0, 255); return [v, v, v]; };

  /** Dark grey flecked loop-pile school carpet, 0.5 m carpet tiles with faint seams (512 px = 2 m). */
  function carpetTex() {
    const S = 512, lo = vnoise(S, 8), mid = vnoise(S, 32), tileTint = [];
    for (let k = 0; k < 16; k++) tileTint.push((R() - 0.5) * 5);
    const fleck = new Float32Array(S * S);
    for (let i = 0; i < fleck.length; i++) { const r = R(); fleck[i] = r < 0.035 ? 1 : r < 0.075 ? -1 : 0; }
    const seam = (x, y) => (x % 128 < 2 || y % 128 < 2 ? 1 : 0);
    const tint = (x, y) => tileTint[((y / 128) | 0) * 4 + ((x / 128) | 0)];
    const map = paint(S, (x, y, i) => {
      const loop = ((x >> 1) + (y >> 1)) & 1 ? 3 : -3;
      let v = 47 + (lo[i] - 0.5) * 10 + (mid[i] - 0.5) * 8 + loop + (R() - 0.5) * 9 + tint(x, y);
      if (fleck[i] > 0) v += 38 + R() * 30; else if (fleck[i] < 0) v -= 16;
      if (seam(x, y)) v -= 14;
      return [v * 0.97, v, v * 1.07];
    });
    const bump = paint(S, (x, y, i) => grey(140 + (((x >> 1) + (y >> 1)) & 1 ? 26 : -26) + (R() - 0.5) * 40 + fleck[i] * 20 - seam(x, y) * 90));
    const rough = paint(S, (x, y, i) => grey(232 + (mid[i] - 0.5) * 30 - fleck[i] * 8));
    return { map: tex(map), bump: tex(bump, { linear: true }), rough: tex(rough, { linear: true }) };
  }

  /** White painted plaster: soft mottling, stipple, floor grime and scuffs (u: 4 m, v: 4.2 m). */
  function plasterTex() {
    const S = 512, lo = vnoise(S, 6), mid = vnoise(S, 24), streak = new Float32Array(S);
    for (let x = 0; x < S; x++) streak[x] = R() < 0.02 ? R() * 10 : 0;
    for (let k = 0; k < 3; k++) for (let x = 1; x < S; x++) streak[x] = Math.max(streak[x], streak[x - 1] * 0.55);
    const yOf = (m) => S - (m / WALL_H) * S;    // metres from the floor → canvas row
    const map = paint(S, (x, y, i) => {
      const h = ((S - y) / S) * WALL_H;          // height of this texel in metres
      let v = 222 + (lo[i] - 0.5) * 14 + (mid[i] - 0.5) * 7 + (R() - 0.5) * 6;
      const grime = Math.max(0, 1 - h / 0.75);   // dirtier toward the floor
      v -= grime * grime * 46 + streak[x] * Math.max(0, 1 - h / 1.6) * 1.6;
      const warm = grime * 6;
      return [v + warm * 0.4, v, v - 4 - warm];
    });
    const g = map.getContext('2d');
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(48,44,40,${0.05 + R() * 0.12})`; g.fillRect(R() * S, yOf(0.18 + R() * 0.7), 4 + R() * 34, 1 + R() * 3); }
    for (let k = 0; k < 7; k++) { g.fillStyle = `rgba(70,66,60,${0.04 + R() * 0.05})`; g.beginPath(); g.ellipse(R() * S, yOf(1 + R() * 0.8), 6 + R() * 14, 4 + R() * 9, 0, 0, 7); g.fill(); } // hand smudges
    const bump = paint(S, (x, y, i) => grey(128 + (mid[i] - 0.5) * 60 + (R() - 0.5) * 70));
    const rough = paint(S, (x, y, i) => grey(222 + (lo[i] - 0.5) * 30));
    return { map: tex(map), bump: tex(bump, { linear: true }), rough: tex(rough, { linear: true }) };
  }
  /** Warm varnished floorboards with plank seams, grain and knots (512 px = 2 m). */
  function woodTex() {
    const S = 512, c = T.canvas(S, S), g = c.getContext('2d');
    const b = T.canvas(S, S), gb = b.getContext('2d');
    const r = T.canvas(S, S), gr = r.getContext('2d');
    gb.fillStyle = '#9a9a9a'; gb.fillRect(0, 0, S, S);
    gr.fillStyle = 'rgb(112,112,112)'; gr.fillRect(0, 0, S, S);   // × 0.45 roughness → varnish sheen
    const rows = 14, rh = S / rows;
    for (let row = 0; row < rows; row++) {
      let x = -R() * 260;
      while (x < S) {
        const len = 150 + R() * 260, k = 0.78 + R() * 0.32, hue = R() * 14;
        const y0 = row * rh;
        const lg = g.createLinearGradient(0, y0, 0, y0 + rh);
        lg.addColorStop(0, `rgb(${(182 * k + hue) | 0},${(118 * k) | 0},${(62 * k) | 0})`);
        lg.addColorStop(1, `rgb(${(160 * k + hue) | 0},${(100 * k) | 0},${(50 * k) | 0})`);
        g.fillStyle = lg;
        for (const dx of [0, S]) g.fillRect(x - dx, y0, len, rh);    // wrap around for tiling
        for (let i = 0; i < 10; i++) {
          g.strokeStyle = `rgba(${R() < 0.55 ? '86,46,18' : '222,170,110'},${0.1 + R() * 0.14})`;
          g.lineWidth = 0.5 + R() * 1.1; g.beginPath();
          const gy = y0 + 2 + R() * (rh - 4), ph = R() * 6;
          for (let s = 0; s <= 12; s++) { const px = x + (len * s) / 12; if (s === 0) g.moveTo(px, gy); else g.lineTo(px, gy + Math.sin(s * 0.9 + ph) * 1.4); }
          g.stroke();
        }
        if (R() < 0.3) {
          const kx = x + 20 + R() * (len - 40), ky = y0 + rh / 2;
          g.fillStyle = 'rgba(70,34,12,0.55)'; g.beginPath(); g.ellipse(kx, ky, 5 + R() * 5, 2.4, 0, 0, 7); g.fill();
          g.strokeStyle = 'rgba(70,34,12,0.25)'; g.beginPath(); g.ellipse(kx, ky, 11, 4.5, 0, 0, 7); g.stroke();
        }
        // butt joint
        g.fillStyle = 'rgba(26,12,4,0.9)'; g.fillRect(x, y0, 2, rh);
        gb.fillStyle = '#262626'; gb.fillRect(x, y0, 2, rh);
        gr.fillStyle = 'rgb(220,220,220)'; gr.fillRect(x, y0, 2, rh);
        x += len;
      }
      g.fillStyle = 'rgba(26,12,4,0.92)'; g.fillRect(0, row * rh, S, 2);
      g.fillStyle = 'rgba(255,220,170,0.08)'; g.fillRect(0, row * rh + 2, S, 1);   // varnish catch-light on the plank edge
      gb.fillStyle = '#262626'; gb.fillRect(0, row * rh, S, 2);
      gr.fillStyle = 'rgb(220,220,220)'; gr.fillRect(0, row * rh, S, 2);
    }
    const sheen = vnoise(S, 4), id = gr.getImageData(0, 0, S, S), dd = id.data;
    for (let i = 0; i < S * S; i++) dd[i * 4 + 1] = U.clamp(dd[i * 4 + 1] + (sheen[i] - 0.5) * 50, 0, 255);
    gr.putImageData(id, 0, 0);
    return { map: tex(c), bump: tex(b, { linear: true }), rough: tex(r, { linear: true }) };
  }
  /** The Food Court's quilted black plastic padding: 4×4 stitched pillows (512 px = 2 m). */
  function padTex() {
    const S = 512, n = 4, s = S / n, grain = vnoise(S, 64);
    const pillow = (x, y) => {
      const lx = (x % s) / s - 0.5, ly = (y % s) / s - 0.5;
      const d = Math.max(Math.abs(lx), Math.abs(ly)), rr = Math.hypot(lx, ly);
      return { puff: Math.max(0, 1 - Math.pow(rr * 1.6, 2)), edge: d > 0.47 ? 1 : 0, lx, ly, d };
    };
    const map = paint(S, (x, y, i) => {
      const p = pillow(x, y);
      let v = 9 + p.puff * 22 + (grain[i] - 0.5) * 10 + (R() - 0.5) * 4;
      v += (-p.lx - p.ly) * 10 * p.puff;          // soft key-light from the top-left on each puff
      if (p.edge) v = 4;
      const stitch = p.d > 0.43 && p.d < 0.45 && ((x + y) >> 2) % 2 === 0;
      if (stitch) v = 34;
      return [v, v, v * 1.08];
    });
    const bump = paint(S, (x, y, i) => { const p = pillow(x, y); return grey(p.edge ? 10 : 40 + p.puff * 200 + (grain[i] - 0.5) * 30); });
    const rough = paint(S, (x, y, i) => { const p = pillow(x, y); return grey(p.edge ? 250 : 190 + (grain[i] - 0.5) * 40); });
    return { map: tex(map), bump: tex(bump, { linear: true }), rough: tex(rough, { linear: true }) };
  }
  /** Suspended ceiling tiles, 0.6 m grid (512 px = 2.4 m). */
  function ceilTex() {
    const S = 512, mid = vnoise(S, 32);
    const map = paint(S, (x, y, i) => {
      const grid = x % 128 < 4 || y % 128 < 4;
      let v = grid ? 150 : 196 + (mid[i] - 0.5) * 12 + (R() < 0.08 ? -40 : 0);
      return [v, v, v - 4];
    });
    return { map: tex(map) };
  }
  /** Dark rubber skirting. */
  function rubberTex() {
    const S = 128, n = vnoise(S, 16);
    const map = paint(S, (x, y, i) => { const v = 26 + (n[i] - 0.5) * 8 + (R() - 0.5) * 4 + (y < 3 ? 12 : 0); return [v, v, v + 2]; });
    return { map: tex(map) };
  }

  const POSTERS = [
    { word: 'Determination', tag: 'Never give up on the climb.', bg: ['#b8300c', '#ff8a1c'], icon: 'mountain' },
    { word: 'Respect', tag: 'Treat others as you wish to be treated.', bg: ['#0f3f8c', '#2f9be0'], icon: 'hands' },
    { word: 'Equality', tag: 'Everyone belongs here.', bg: ['#4a1c78', '#b454d8'], icon: 'scales' },
    { word: 'Aspiration', tag: 'Reach for the stars.', bg: ['#075c52', '#1fd0a4'], icon: 'star' },
  ];
  /** 4 framed school-values posters in one atlas (each 512×720, crisp at close range). */
  function posterAtlas() {
    const W = 512, H = 720, c = T.canvas(W * 4, H), g = c.getContext('2d');
    POSTERS.forEach((p, i) => {
      g.save(); g.translate(i * W, 0); g.scale(2, 2);
      const w = 256, h = 360;
      g.fillStyle = '#0c0c0c'; g.fillRect(0, 0, w, h);                         // black frame
      g.fillStyle = '#2a2a2a'; g.fillRect(3, 3, w - 6, 2); g.fillRect(3, 3, 2, h - 6);
      g.fillStyle = '#f7f5ee'; g.fillRect(9, 9, w - 18, h - 18);                // white mount
      const gr = g.createLinearGradient(0, 20, 0, h - 20); gr.addColorStop(0, p.bg[1]); gr.addColorStop(1, p.bg[0]);
      g.fillStyle = gr; g.fillRect(18, 18, w - 36, h - 36);
      g.save(); g.translate(w / 2, 132);
      g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 7; g.lineJoin = 'round'; g.lineCap = 'round';
      if (p.icon === 'mountain') {
        g.beginPath(); g.moveTo(-84, 62); g.lineTo(-22, -42); g.lineTo(10, 6); g.lineTo(36, -22); g.lineTo(88, 62); g.closePath(); g.fill();
        g.fillStyle = p.bg[0]; g.beginPath(); g.moveTo(-22, -42); g.lineTo(-36, -18); g.lineTo(-8, -18); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(-22, -42); g.lineTo(-22, -84); g.stroke();
        g.fillStyle = '#ffe14a'; g.beginPath(); g.moveTo(-22, -84); g.lineTo(14, -72); g.lineTo(-22, -60); g.fill();
      } else if (p.icon === 'hands') {
        for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 28, 4, 48, 30, s * 0.5, 0, 7); g.stroke(); }
        g.beginPath(); g.arc(0, -62, 19, 0, 7); g.fill();
      } else if (p.icon === 'scales') {
        g.beginPath(); g.moveTo(0, -72); g.lineTo(0, 62); g.moveTo(-42, 62); g.lineTo(42, 62); g.moveTo(-72, -42); g.lineTo(72, -42); g.stroke();
        for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 72, -42); g.lineTo(s * 50, 10); g.lineTo(s * 94, 10); g.closePath(); g.stroke(); g.beginPath(); g.arc(s * 72, 10, 23, 0, Math.PI); g.fill(); }
      } else {
        g.beginPath();
        for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 31 : 76; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        g.closePath(); g.fill();
        for (let k = 0; k < 10; k++) { g.beginPath(); g.arc((R() - 0.5) * 190, (R() - 0.5) * 170, 2 + R() * 3, 0, 7); g.fill(); }
      }
      g.restore();
      // the value word: white with a hard black outline so it reads in a torch beam
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const size = p.word.length > 10 ? 31 : 40;
      g.font = `900 ${size}px "Arial Black", "Trebuchet MS", Arial, sans-serif`;
      g.lineWidth = 6; g.strokeStyle = '#000'; g.strokeText(p.word.toUpperCase(), w / 2, 260, w - 44);
      g.fillStyle = '#fff'; g.fillText(p.word.toUpperCase(), w / 2, 260, w - 44);
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(30, 284, w - 60, 30);
      g.font = 'italic bold 14px Georgia, serif'; g.fillStyle = '#fff'; g.fillText(p.tag, w / 2, 299, w - 70);
      g.font = 'bold 11px Arial, sans-serif'; g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillText('★ OUR SCHOOL VALUES ★', w / 2, 330);
      g.restore();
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
      { lines: [['#202020', 'Scene 3 — Act II'], ['#b01818', 'CLONE EVAN ENTERS (stage left)'], ['#1a3fa0', 'Rehearsal: Thursday']], draw: 'stage' },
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
  /** The EXIT sign: dim red letters on a dark lens (school.js flickers it). */
  function exitSignTex() {
    const c = T.canvas(256, 96), g = c.getContext('2d');
    g.fillStyle = '#140202'; g.fillRect(0, 0, 256, 96);
    g.strokeStyle = '#3a0606'; g.lineWidth = 6; g.strokeRect(3, 3, 250, 90);
    g.shadowColor = '#ff2010'; g.shadowBlur = 14;
    g.fillStyle = '#ff3a26'; g.font = 'bold 56px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('EXIT', 152, 51);
    g.save(); g.translate(48, 48); g.strokeStyle = '#ff3a26'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.arc(4, -26, 7, 0, 7); g.fillStyle = '#ff3a26'; g.fill();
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
      const k = 0.32 + 0.68 * Math.pow(0.5 + 0.5 * Math.sin((x / 256) * Math.PI * 8), 1.8);
      const col = new THREE.Color(hex).multiplyScalar(k);
      g.fillStyle = '#' + col.getHexString(); g.fillRect(x, 0, 1, 256);
    }
    noiseFill(g, 256, 256, 10);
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
    stage: () => { const M = Model(); M.box(3.0, 0.6, 12, 0, 0.3, 0, C.dwood).box(3.02, 0.05, 12.02, 0, 0.6, 0, C.black); return M.build(); },
    barre: () => { const M = Model(); M.cyl(0.025, 0.025, 6, 0, 1.0, 0, C.beech, 8, 0, 0, Math.PI / 2); for (let k = 0; k < 4; k++) M.box(0.04, 0.04, 0.16, -2.7 + k * 1.8, 1.0, 0.08, C.steel); return M.build(); },
    cooler: () => { const M = Model(); M.box(0.35, 1.0, 0.35, 0, 0.5, 0, C.white).cyl(0.14, 0.14, 0.4, 0, 1.2, 0, 0x6fa8dc, 12); return M.build(); },
    bin: () => { const M = Model(); M.cyl(0.18, 0.15, 0.55, 0, 0.275, 0, C.green, 10); return M.build(); },
    speaker: () => { const M = Model(); M.box(0.5, 0.9, 0.4, 0, 0.45, 0, C.black).cyl(0.15, 0.15, 0.02, 0, 0.55, -0.205, C.grey, 12, Math.PI / 2); return M.build(); },
    piano: () => { const M = Model(); M.box(1.5, 1.2, 0.6, 0, 0.6, 0, C.black).box(1.4, 0.04, 0.25, 0, 0.75, -0.4, C.white).box(0.5, 0.45, 0.35, 0, 0.23, -0.8, C.black); return M.build(); },
  };

  /* ======================= THE FLOOR PLAN ======================= */
  /** Rooms from the tile grid (interior rects, inset by half a wall) + the doorways. */
  function layout() {
    const rooms = [], by = {}, bounds = {};
    for (let r = R_MIN; r < R_MIN + GRID.length; r++) for (let c = C_MIN; c < C_MIN + GRID[0].length; c++) {
      const ch = tileCh(c, r); if (ch === '.') continue;
      const b = bounds[ch] || (bounds[ch] = { c0: c, c1: c, r0: r, r1: r, n: 0 });
      b.c0 = Math.min(b.c0, c); b.c1 = Math.max(b.c1, c); b.r0 = Math.min(b.r0, r); b.r1 = Math.max(b.r1, r); b.n++;
    }
    for (const ch in bounds) {
      const b = bounds[ch], L = LEGEND[ch];
      if (!L) throw new Error('school grid: no legend for ' + ch);
      if (b.n !== (b.c1 - b.c0 + 1) * (b.r1 - b.r0 + 1)) console.warn('school grid: room ' + ch + ' is not a rectangle');
      const room = {
        id: L[0], name: L[1], type: L[2], floor: L[3] || 'carpet', ch, doors: [],
        x0: tileX(b.c0) - TILE / 2 + HALF_T, x1: tileX(b.c1) + TILE / 2 - HALF_T,
        z0: tileZ(b.r0) - TILE / 2 + HALF_T, z1: tileZ(b.r1) + TILE / 2 - HALF_T,
      };
      rooms.push(room); by[room.id] = room;
    }
    const doors = [];
    const snap = (v) => Math.round(v / CELL) * CELL;
    /** A doorway on `side` of room `a`, centred at `c` (world coord along that wall), `w` wide. */
    const door = (a, side, c, w, kind = 'open', extra = {}) => {
      const r = by[a]; let x0, z0, x1, z1;
      const lo = snap(c - w / 2), hi = snap(c + w / 2);
      if (side === 'N') { x0 = lo; x1 = hi; z0 = r.z0 - 2 * HALF_T; z1 = r.z0; }
      else if (side === 'S') { x0 = lo; x1 = hi; z0 = r.z1; z1 = r.z1 + 2 * HALF_T; }
      else if (side === 'W') { z0 = lo; z1 = hi; x0 = r.x0 - 2 * HALF_T; x1 = r.x0; }
      else { z0 = lo; z1 = hi; x0 = r.x1; x1 = r.x1 + 2 * HALF_T; }
      const d = Object.assign({ id: 'd' + doors.length, room: a, side, x0, z0, x1, z1, kind, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: hi - lo }, extra);
      doors.push(d); r.doors.push(d);
      return d;
    };
    // Sixth Form: two big rooms north, one room + the open Seating Area south
    door('6a', 'S', -4, 2.0); door('6b', 'S', -16, 2.0); door('6c', 'N', -4, 2.0);
    door('seat', 'N', -16, 9.2);                                   // a wide open arch, no door
    door('6a', 'W', -48, 1.6, 'open', { link: true });
    // Science: 3 rooms each side of the corridor
    door('s1', 'S', 4, 2.0); door('s2', 'S', 12, 2.0); door('s3', 'S', 20, 2.0);
    door('s4', 'N', 4, 2.0); door('s5', 'N', 12, 2.0); door('s6', 'N', 20, 2.0);
    door('s1', 'E', -48, 1.6, 'open', { link: true }); door('s4', 'E', -32, 1.6, 'open', { link: true }); door('s5', 'E', -36, 1.6, 'open', { link: true });
    // Maths: duo-desk rooms both sides; the Medical Room opens onto the spine
    door('m1', 'S', -4, 2.0); door('m2', 'S', -16, 2.0); door('m3', 'S', -24, 2.0);
    door('m4', 'N', -12, 2.0); door('m5', 'N', -20, 2.0);
    door('m2', 'E', -20, 1.6, 'open', { link: true }); door('m3', 'E', -16, 1.6, 'open', { link: true }); door('m5', 'E', -8, 1.6, 'open', { link: true });
    door('med', 'E', -4, 2.0);
    // Woodwork: Computer Room by the junction + 4 workshops
    door('comp', 'S', 4, 2.0); door('w1', 'S', 12, 2.0); door('w2', 'S', 20, 2.0);
    door('w3', 'N', 8, 2.0); door('w4', 'N', 20, 2.0);
    door('comp', 'E', -20, 1.6, 'open', { link: true }); door('w1', 'E', -16, 1.6, 'open', { link: true }); door('w3', 'E', -8, 1.6, 'open', { link: true });
    // South-west: the boarded, locked Office with the EXIT out of its west wall
    door('office', 'E', 8, 2.0, 'office');
    door('office', 'W', 4, 2.0, 'exit');
    door('store', 'N', -12, 1.6);
    // South-east: Food Court & Main Hall have 2 entrances each, the Dance Room 2 + the curtains
    door('food', 'W', 0, 2.4); door('food', 'W', 12, 2.4);
    door('hall', 'W', 16, 2.4); door('hall', 'W', 24, 2.4);
    door('dance', 'W', 32, 2.4); door('dance', 'S', 12, 2.0);
    door('hall', 'S', 12, 11.6, 'curtain');
    // far south: the Drama rooms
    door('d1', 'N', 8, 2.0); door('d2', 'N', 20, 2.0);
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
      const idx = {}; this.rooms.forEach((r, i) => { idx[r.ch] = i + 1; });
      this.planWalls();
      // occupancy: every cell inside a tile is floor, then the wall boxes carve it
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
        const x = X0 + (i + 0.5) * CELL, z = Z0 + (j + 0.5) * CELL, ch = tileCh(colOf(x), rowOf(z));
        if (ch === '.') continue;
        const k = j * NX + i; this.cells[k] = 1; this.roomIdx[k] = idx[ch];
      }
      for (const w of this.solid) {
        const i0 = Math.ceil((w[0] - X0) / CELL - 0.5), i1 = Math.floor((w[2] - X0) / CELL - 0.5);
        const j0 = Math.ceil((w[1] - Z0) / CELL - 0.5), j1 = Math.floor((w[3] - Z0) / CELL - 0.5);
        for (let j = Math.max(0, j0); j <= Math.min(NZ - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(NX - 1, i1); i++) this.cells[j * NX + i] = 0;
      }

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

    /** Turn the grid into wall pieces: horizontal runs own the corner posts, vertical runs fit between them. */
    planWalls() {
      const openings = this.doors.map((d) => {
        const h = d.side === 'N' || d.side === 'S';
        return { h, line: h ? (d.z0 + d.z1) / 2 : (d.x0 + d.x1) / 2, a: h ? d.x0 : d.z0, b: h ? d.x1 : d.z1, top: d.kind === 'curtain' ? CURT_TOP : DOOR_TOP, d };
      });
      const on = (h, line) => openings.filter((o) => o.h === h && Math.abs(o.line - line) < 0.01);
      /** [a, b] minus the given spans → list of [a, b]. */
      const cut = (a, b, spans) => {
        let out = [[a, b]];
        for (const [sa, sb] of spans) {
          const nx = [];
          for (const [p, q] of out) { if (sb <= p || sa >= q) nx.push([p, q]); else { if (sa > p) nx.push([p, sa]); if (sb < q) nx.push([sb, q]); } }
          out = nx;
        }
        return out.filter(([p, q]) => q - p > 0.01);
      };
      const nC = GRID[0].length, nR = GRID.length;
      this.hPieces = []; this.vPieces = [];
      const covered = new Set();   // "c,r" vertices whose 0.4 m post belongs to a horizontal piece
      // horizontal lines: between rows r-1 and r, at z = tileZ(r) - 2
      for (let r = R_MIN; r <= R_MIN + nR; r++) {
        const z = tileZ(r) - TILE / 2, ops = on(true, z);
        let c = C_MIN;
        while (c < C_MIN + nC) {
          if (!isWall(tileCh(c, r - 1), tileCh(c, r))) { c++; continue; }
          const c0 = c; while (c < C_MIN + nC && isWall(tileCh(c, r - 1), tileCh(c, r))) c++;
          const a = tileX(c0) - TILE / 2 - HALF_T, b = tileX(c - 1) + TILE / 2 + HALF_T;
          for (const [p, q] of cut(a, b, ops.map((o) => [o.a, o.b]))) {
            this.hPieces.push({ z, a: p, b: q, r });
            for (let vc = c0; vc <= c; vc++) { const vx = tileX(vc) - TILE / 2; if (p <= vx - HALF_T + 1e-3 && q >= vx + HALF_T - 1e-3) covered.add(vc + ',' + r); }
          }
        }
      }
      // vertical lines: between columns c-1 and c, at x = tileX(c) - 2
      for (let c = C_MIN; c <= C_MIN + nC; c++) {
        const x = tileX(c) - TILE / 2, ops = on(false, x);
        let r = R_MIN;
        while (r < R_MIN + nR) {
          if (!isWall(tileCh(c - 1, r), tileCh(c, r))) { r++; continue; }
          const r0 = r; while (r < R_MIN + nR && isWall(tileCh(c - 1, r), tileCh(c, r))) r++;
          const vz = (rr) => tileZ(rr) - TILE / 2;
          const a = vz(r0) + (covered.has(c + ',' + r0) ? HALF_T : -HALF_T);
          const b = vz(r) + (covered.has(c + ',' + r) ? -HALF_T : HALF_T);
          const spans = ops.map((o) => [o.a, o.b]);
          for (let rr = r0 + 1; rr < r; rr++) if (covered.has(c + ',' + rr)) spans.push([vz(rr) - HALF_T, vz(rr) + HALF_T]);
          for (const [p, q] of cut(a, b, spans)) this.vPieces.push({ x, a: p, b: q, c });
        }
      }
      this.openings = openings;
      // footprints for the occupancy grid
      this.solid = [];
      for (const p of this.hPieces) this.solid.push([p.a, p.z - HALF_T, p.b, p.z + HALF_T]);
      for (const p of this.vPieces) this.solid.push([p.x - HALF_T, p.a, p.x + HALF_T, p.b]);
    }

    textures() {
      const mk = (t, o) => new THREE.MeshStandardMaterial(Object.assign({ map: t.map, bumpMap: t.bump || null, roughnessMap: t.rough || null, roughness: 0.9, metalness: 0, side: THREE.DoubleSide }, o));
      this.mats = {
        carpet: mk(carpetTex(), { bumpScale: 1.6, roughness: 1 }),
        wood: mk(woodTex(), { bumpScale: 1.1, roughness: 0.45 }),
        pad: mk(padTex(), { bumpScale: 4.0, roughness: 0.88 }),
        outside: new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 1, side: THREE.DoubleSide }),
        wall: mk(plasterTex(), { bumpScale: 0.6, roughness: 0.95 }),
        base: mk(rubberTex(), { roughness: 0.75 }),
        frame: new THREE.MeshStandardMaterial({ color: 0x8c9096, roughness: 0.6, metalness: 0, side: THREE.DoubleSide }),
        ceil: mk(ceilTex(), { roughness: 1 }),
        furn: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05 }),
        screen: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x2a64c8, emissiveIntensity: 0.3, roughness: 0.3 }),
        lightPanel: new THREE.MeshStandardMaterial({ color: 0x202020, emissive: 0xf4f6ff, emissiveIntensity: 1.6, roughness: 0.5 }),
        poster: new THREE.MeshStandardMaterial({ map: posterAtlas(), roughness: 0.5 }),
        board: new THREE.MeshStandardMaterial({ map: boardAtlas(), roughness: 0.25, metalness: 0.05 }),
        exitSign: new THREE.MeshBasicMaterial({ map: exitSignTex(), color: 0x6a6a6a }),
        door: new THREE.MeshStandardMaterial({ map: doorTex('wood'), roughness: 0.6, emissive: 0x2a1a0c, emissiveIntensity: 0.06 }),
        exitDoor: new THREE.MeshStandardMaterial({ map: doorTex('exit'), roughness: 0.5, metalness: 0.3, emissive: 0x2a0808, emissiveIntensity: 0.15 }),
        plank: new THREE.MeshStandardMaterial({ color: 0x9a7448, roughness: 0.9, emissive: 0x3a2410, emissiveIntensity: 0.08 }),
        curtain: new THREE.MeshStandardMaterial({ map: curtainTex('#8a1020'), roughness: 0.96, side: THREE.DoubleSide, emissive: 0x3a0408, emissiveIntensity: 0.06 }),
        drape: new THREE.MeshStandardMaterial({ map: (() => { const t = curtainTex('#1c1c22'); t.wrapS = THREE.RepeatWrapping; t.repeat.set(5, 1); return t; })(), roughness: 1, side: THREE.DoubleSide }),
        gold: new THREE.MeshStandardMaterial({ color: 0xd8b04a, roughness: 0.35, metalness: 0.8, emissive: 0x6a4a10, emissiveIntensity: 0.1 }),
        outsideGlow: new THREE.MeshBasicMaterial({ map: outsideTex() }),
        mirror: new THREE.MeshStandardMaterial({ color: 0x9aa6b4, roughness: 0.05, metalness: 0.9, emissive: 0x10161e, emissiveIntensity: 0.3 }),
      };
      this.signNames = [];
    }

    /* ---- floors (one quad per tile, world-space UVs per material) and one continuous ceiling ---- */
    buildFloors() {
      const tile = { carpet: 2, wood: 2, pad: 2, outside: 2 };
      const qbs = {};
      const add = (mat, x0, z0, x1, z1) => {
        const qb = qbs[mat] || (qbs[mat] = new QuadBuilder()), t = tile[mat];
        qb.quad([x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], [0, 1, 0], [x0 / t, -z0 / t], [x1 / t, -z0 / t], [x1 / t, -z1 / t], [x0 / t, -z1 / t]);
      };
      for (let r = R_MIN; r < R_MIN + GRID.length; r++) for (let c = C_MIN; c < C_MIN + GRID[0].length; c++) {
        const ch = tileCh(c, r); if (ch === '.') continue;
        const x = tileX(c), z = tileZ(r);
        add(LEGEND[ch][3] || 'carpet', x - TILE / 2, z - TILE / 2, x + TILE / 2, z + TILE / 2);
      }
      for (const k in qbs) { const m = new THREE.Mesh(qbs[k].build(), this.mats[k]); m.matrixAutoUpdate = false; m.frustumCulled = false; this.group.add(m); }
      // the ceiling: one solid sheet over the whole floor plan, so the void can never show indoors
      const x0 = tileX(C_MIN) - TILE / 2 - 1, x1 = tileX(C_MIN + GRID[0].length - 1) + TILE / 2 + 1;
      const z0 = tileZ(R_MIN) - TILE / 2 - 1, z1 = tileZ(R_MIN + GRID.length - 1) + TILE / 2 + 1, y = WALL_H, t = 2.4;
      const qb = new QuadBuilder();
      qb.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, -1, 0], [x0 / t, z0 / t], [x1 / t, z0 / t], [x1 / t, z1 / t], [x0 / t, z1 / t]);
      const ceil = new THREE.Mesh(qb.build(), this.mats.ceil); ceil.matrixAutoUpdate = false; ceil.frustumCulled = false; this.group.add(ceil);
    }

    /* ---- walls: solid boxes (runs, posts, lintels) + rubber skirting + door frames ---- */
    buildWalls() {
      const unit = new THREE.BoxGeometry(1, 1, 1);
      const parts = { wall: [], base: [], frame: [] };
      const box = (key, x0, y0, z0, x1, y1, z1) => parts[key].push({ geo: unit, matrix: U.mat((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 0, 0, x1 - x0, y1 - y0, z1 - z0) });
      this.wallRuns = [];
      const SK = 0.15, SKD = 0.014;   // skirting height & depth
      // horizontal pieces (constant z)
      for (const p of this.hPieces) {
        box('wall', p.a, 0, p.z - HALF_T, p.b, WALL_TOP, p.z + HALF_T);
        for (const s of [-1, 1]) {
          const fz = p.z + s * HALF_T, rr = s < 0 ? p.r - 1 : p.r;
          for (let c = colOf(p.a + 1e-3); c <= colOf(p.b - 1e-3); c++) {
            if (tileCh(c, rr) === '.') continue;
            const a = Math.max(p.a, tileX(c) - TILE / 2 - HALF_T), b = Math.min(p.b, tileX(c) + TILE / 2 + HALF_T);
            if (b - a < 0.15) continue;
            box('base', a, 0, Math.min(fz, fz + s * SKD), b, SK, Math.max(fz, fz + s * SKD));
            this.wallRuns.push({ axis: 'z', z: fz, a, b, nx: 0, nz: s });
          }
        }
      }
      // vertical pieces (constant x)
      for (const p of this.vPieces) {
        box('wall', p.x - HALF_T, 0, p.a, p.x + HALF_T, WALL_TOP, p.b);
        for (const s of [-1, 1]) {
          const fx = p.x + s * HALF_T, cc = s < 0 ? p.c - 1 : p.c;
          for (let r = rowOf(p.a + 1e-3); r <= rowOf(p.b - 1e-3); r++) {
            if (tileCh(cc, r) === '.') continue;
            const a = Math.max(p.a, tileZ(r) - TILE / 2 - HALF_T), b = Math.min(p.b, tileZ(r) + TILE / 2 + HALF_T);
            if (b - a < 0.15) continue;
            box('base', Math.min(fx, fx + s * SKD), 0, a, Math.max(fx, fx + s * SKD), SK + 0.002, b);
            this.wallRuns.push({ axis: 'x', x: fx, a, b, nx: s, nz: 0 });
          }
        }
      }
      // lintels over every opening + a painted steel frame around it
      const FW = 0.1, FD = HALF_T + 0.03;
      for (const o of this.openings) {
        const top = o.top;
        if (o.h) {
          box('wall', o.a, top, o.line - HALF_T, o.b, WALL_TOP, o.line + HALF_T);
          for (const e of [o.a, o.b]) box('frame', e - FW / 2, 0, o.line - FD, e + FW / 2, top - 0.08, o.line + FD);
          box('frame', o.a - FW / 2, top - 0.08, o.line - FD, o.b + FW / 2, top + 0.05, o.line + FD);
        } else {
          box('wall', o.line - HALF_T, top, o.a, o.line + HALF_T, WALL_TOP, o.b);
          for (const e of [o.a, o.b]) box('frame', o.line - FD, 0, e - FW / 2, o.line + FD, top - 0.08, e + FW / 2);
          box('frame', o.line - FD, top - 0.08, o.a - FW / 2, o.line + FD, top + 0.05, o.b + FW / 2);
        }
      }
      // world-space UVs: the plaster never stretches, whatever the box size
      const worldUV = (geo, su, sv) => {
        const P = geo.attributes.position, N = geo.attributes.normal, UVa = geo.attributes.uv;
        for (let i = 0; i < P.count; i++) {
          const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = Math.abs(N.getX(i)), ny = Math.abs(N.getY(i));
          if (ny > 0.5) UVa.setXY(i, x / su, z / su);
          else if (nx > 0.5) UVa.setXY(i, z / su, y / sv);
          else UVa.setXY(i, x / su, y / sv);
        }
        UVa.needsUpdate = true;
      };
      const out = {};
      for (const key of ['wall', 'base', 'frame']) {
        const geo = U.mergeGeos(parts[key], false);
        worldUV(geo, key === 'base' ? 1 : 4, key === 'base' ? 1 : WALL_H);
        const m = new THREE.Mesh(geo, this.mats[key]);
        m.matrixAutoUpdate = false; m.frustumCulled = false;
        this.group.add(m); out[key] = m;
      }
      this.wallMesh = out.wall;
    }

    /* ---- furniture: InstancedMesh per model, chunked by 40 m area ---- */
    buildFurniture() {
      this.inst = {};   // key → [Matrix4]
      const self = this;
      const ROT = { N: 0, S: Math.PI, E: -Math.PI / 2, W: Math.PI / 2 };
      const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
      /** place a model instance; hw/hd = half footprint (local x/z) for collision (0 = no collider) */
      function put(model, x, z, ry, hw = 0, hd = 0, y = 0) {
        _e.set(0, ry, 0); _q.setFromEuler(_e); _p.set(x, y, z);
        const key = model + '|' + Math.floor((x + 40) / 40) + ',' + Math.floor((z + 60) / 40);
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
        const p = 1.6, ew = d.side === 'E' || d.side === 'W';
        keepClear.push([d.x0 - (ew ? p : 0.3), d.z0 - (ew ? 0.3 : p), d.x1 + (ew ? p : 0.3), d.z1 + (ew ? 0.3 : p)]);
      }
      const clear = (x, z, ex, ez) => !keepClear.some((k) => x + ex > k[0] && x - ex < k[2] && z + ez > k[1] && z - ez < k[3]);

      /** room-local frame: u across, v away from the "front" (board) wall. */
      const frame = (r, side) => {
        const W = side === 'N' || side === 'S' ? r.x1 - r.x0 : r.z1 - r.z0;
        const D = side === 'N' || side === 'S' ? r.z1 - r.z0 : r.x1 - r.x0;
        const w = (u, v) => side === 'N' ? [r.x0 + u, r.z0 + v] : side === 'S' ? [r.x1 - u, r.z1 - v] : side === 'E' ? [r.x1 - v, r.z0 + u] : [r.x0 + v, r.z1 - u];
        return { r, W, D, w, rot: ROT[side] };
      };
      const opp = { N: 'S', S: 'N', E: 'W', W: 'E' };
      /** place in a room frame; skipped if it would block a doorway or poke through a wall */
      const placeL = (F, model, u, v, extraRot, hw, hd, force) => {
        const [x, z] = F.w(u, v), ry = F.rot + (extraRot || 0);
        const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
        const ex = hw * c + hd * s, ez = hw * s + hd * c, r = F.r;
        if (!force && hw) {
          if (!clear(x, z, ex, ez)) return false;
          if (x - ex < r.x0 - 0.05 || x + ex > r.x1 + 0.05 || z - ez < r.z0 - 0.05 || z + ez > r.z1 + 0.05) return false;
        }
        put(model, x, z, ry, hw, hd);
        return true;
      };
      /** a grid of n×m models spread across the room behind the front strip */
      const rowsOf = (F, model, nu, nv, u0, u1, v0, v1, hw, hd, cb) => {
        for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
          const u = nu === 1 ? (u0 + F.W - u1) / 2 : u0 + ((F.W - u1 - u0) * a) / (nu - 1);
          const v = nv === 1 ? (v0 + F.D - v1) / 2 : v0 + ((F.D - v1 - v0) * b) / (nv - 1);
          if (placeL(F, model, u, v, 0, hw, hd) && cb) cb(u, v);
        }
      };
      this.boards = [];
      const classroomBasics = (F, boardVariant) => {
        // whiteboard on the front wall + a ceiling projector aimed at it + the teacher's desk
        const [bx, bz] = F.w(F.W / 2, 0.03);
        this.boards.push({ x: bx, z: bz, ry: F.rot, v: boardVariant });
        const [px, pz] = F.w(F.W / 2, Math.min(3.4, F.D * 0.45));
        put('projector', px, pz, F.rot, 0, 0, 1.0);
        placeL(F, 'teacherDesk', F.W - 1.4, 1.3, Math.PI, 0.8, 0.4);
      };

      for (const r of this.rooms) {
        const mainDoor = r.doors.find((d) => !d.link) || r.doors[0];
        const front = mainDoor ? opp[mainDoor.side] : 'N';
        const F = frame(r, front);
        const big = F.W > 10;
        switch (r.type) {
          case 'class6': {
            classroomBasics(F, 3);
            rowsOf(F, 'table4', big ? (F.W > 14 ? 4 : 3) : 2, 2, 1.9, 1.9, 3.4, 1.3, 0.75, 0.95);
            break;
          }
          case 'science': {
            classroomBasics(F, 1);
            rowsOf(F, 'hexTable', big ? 3 : 2, 2, 1.9, 1.9, 3.3, 1.5, 0.95, 0.95);
            placeL(F, 'firstAid', 0.25, F.D - 1.0, Math.PI / 2, 0.3, 0.12, true);
            break;
          }
          case 'maths': {
            classroomBasics(F, 0);
            rowsOf(F, 'duoDesk', big ? 4 : 3, 3, 1.3, 1.3, 2.8, 1.2, 0.62, 0.35);
            break;
          }
          case 'computer': {
            classroomBasics(F, 0);
            rowsOf(F, 'compDesk', 2, 2, 1.8, 1.8, 3.2, 1.6, 1.2, 0.4, (u, v) => { const [x, z] = F.w(u, v); put('monitorGlow', x, z, F.rot); });
            break;
          }
          case 'wood': {
            classroomBasics(F, 2);
            rowsOf(F, 'workbench', big ? (F.W > 14 ? 4 : 3) : 2, 2, 2.0, 2.0, 3.3, 1.6, 1.0, 0.5);
            placeL(F, 'toolRack', 0.3, F.D * 0.6, Math.PI / 2, 1.0, 0.3);
            placeL(F, 'toolRack', F.W - 0.3, F.D * 0.6, -Math.PI / 2, 1.0, 0.3);
            break;
          }
          case 'medical': {
            const G = frame(r, 'W');
            placeL(G, 'medBed', 1.4, 1.2, 0, 0.45, 1.0);
            placeL(G, 'medCurtain', 2.1, 1.3, 0, 0, 0, true);
            placeL(G, 'medBed', 4.0, 1.2, 0, 0.45, 1.0);
            placeL(G, 'firstAid', 0.25, 5.6, -Math.PI / 2, 0.75, 0.25);
            placeL(G, 'bin', 6.9, 0.5, 0, 0.2, 0.2);
            break;
          }
          case 'office': {
            const G = frame(r, 'N');   // u: west→east (0…11.6), v: north→south (0…15.6)
            for (let k = 0; k < 6; k++) placeL(G, 'filing', 1.2 + k * 0.55, 0.4, Math.PI, 0.24, 0.31);
            placeL(G, 'counter', 8.2, 2.4, 0, 1.5, 0.35);
            placeL(G, 'officeDesk', 2.6, 11.0, 0, 0.8, 0.5);
            placeL(G, 'officeDesk', 7.0, 13.4, 0, 0.8, 0.5);
            placeL(G, 'officeDesk', 3.2, 1.9, Math.PI, 0.8, 0.5);
            placeL(G, 'cooler', 11.1, 0.5, 0, 0.18, 0.18);
            placeL(G, 'bin', 10.9, 15.1, 0, 0.2, 0.2);
            placeL(G, 'stacked', 0.5, 15.0, 0, 0.25, 0.25);
            break;
          }
          case 'food': {
            const G = frame(r, 'N');   // u: x from 2.2, v: z from -1.8
            for (const u of [4.0, 8.3, 12.6]) for (const v of [2.4, 5.6, 8.8, 12.0]) placeL(G, 'canteen', u, v, 0, 1.2, 0.8);
            put('serving', r.x1 - 0.45, (r.z0 + r.z1) / 2, Math.PI / 2, 2.0, 0.45);
            put('bin', r.x1 - 0.4, r.z0 + 0.4, 0, 0.2, 0.2); put('bin', r.x1 - 0.4, r.z1 - 0.4, 0, 0.2, 0.2);
            put('cooler', r.x1 - 0.4, r.z0 + 1.4, 0, 0.18, 0.18);
            break;
          }
          case 'hall': {
            // long canteen tables in rows either side of a central aisle (z ≈ 22) that runs to the stage
            for (const x of [5.2, 9.4, 13.6]) for (const z of [16.8, 19.5, 24.5, 27.2]) placeL(frame(r, 'N'), 'canteen', x - r.x0, z - r.z0, 0, 1.2, 0.8);
            put('stage', r.x1 - 1.5, 22, 0, 1.5, 6.0);
            put('piano', 17.0, r.z0 + 0.6, Math.PI, 0.75, 0.45);
            put('stacked', r.x1 - 0.4, r.z0 + 0.6, 0, 0.25, 0.25); put('stacked', r.x1 - 0.4, r.z1 - 0.5, 0, 0.25, 0.25);
            put('speaker', r.x1 - 0.4, 15.6, -Math.PI / 2, 0.25, 0.2); put('speaker', r.x1 - 0.4, 28.6, -Math.PI / 2, 0.25, 0.2);
            break;
          }
          case 'dance': {
            put('barre', r.x1 - 0.2, (r.z0 + r.z1) / 2, Math.PI / 2, 3, 0.1);
            put('stacked', r.x0 + 0.5, r.z1 - 0.5, 0, 0.25, 0.25); put('stacked', r.x0 + 1.2, r.z1 - 0.5, 0, 0.25, 0.25);
            put('speaker', r.x1 - 0.4, r.z1 - 0.4, -Math.PI / 2, 0.25, 0.2);
            put('speaker', r.x0 + 0.4, r.z0 + 3.2, Math.PI / 2, 0.25, 0.2);
            break;
          }
          case 'drama': {
            classroomBasics(F, 3);
            for (let k = 0; k < 3; k++) placeL(F, 'stacked', 0.6, F.D - 1.0 - k * 0.8, 0, 0.25, 0.25);
            put('rig', (r.x0 + r.x1) / 2, r.z0 + 3.5, 0, 0, 0, 1.0); put('rig', (r.x0 + r.x1) / 2, r.z0 + 7.5, 0, 0, 0, 1.0);
            for (let a = 0; a < 4; a++) placeL(F, 'chair', F.W * 0.3 + a * 1.4, F.D * 0.62, Math.PI * 0.05 * (a - 1.5), 0.25, 0.25);
            break;
          }
          case 'seating': {
            for (const x of [-19.4, -14.6]) put('sofa', x, r.z1 - 0.5, 0, 0.95, 0.45);
            put('beanbag', r.x0 + 0.9, r.z0 + 2.4, 0, 0.4, 0.4); put('beanbag', r.x0 + 1.1, r.z0 + 4.0, 0, 0.4, 0.4); put('beanbag', r.x1 - 1.0, r.z0 + 2.6, 0, 0.4, 0.4);
            put('table4', -17.0, (r.z0 + r.z1) / 2 - 0.6, Math.PI / 2, 0.75, 0.95);
            break;
          }
          case 'store': {
            for (let k = 0; k < 4; k++) put('filing', r.x0 + 0.5 + k * 0.55, r.z1 - 0.35, 0, 0.24, 0.31);
            put('stacked', r.x1 - 0.5, r.z1 - 0.5, 0, 0.25, 0.25); put('stacked', r.x1 - 1.2, r.z1 - 0.5, 0, 0.25, 0.25);
            put('bin', r.x1 - 0.4, r.z0 + 0.4, 0, 0.2, 0.2);
            break;
          }
        }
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
      // framed school-values posters: plenty in the corridors, the odd one in a room
      let pi = 0;
      const posterAt = (x, z, nx, nz) => {
        const ry = Math.atan2(nx, nz);
        B.add('poster', plane, U.mat(x + nx * 0.012, 1.65, z + nz * 0.012, 0, ry, 0, 0.8, 1.125, 1), null, [(pi % 4) * 0.25, 0, 0.25, 1]);
        pi++;
      };
      const nearOpening = (x, z) => this.doors.some((d) => x > d.x0 - 0.9 && x < d.x1 + 0.9 && z > d.z0 - 0.9 && z < d.z1 + 0.9);
      for (const w of this.wallRuns) {
        const len = w.b - w.a; if (len < 2.4) continue;
        const t = (w.a + w.b) / 2;
        const x = w.axis === 'x' ? w.x : t, z = w.axis === 'x' ? t : w.z;
        const r = this.roomAt(x + w.nx * 0.5, z + w.nz * 0.5); if (!r) continue;
        if (r.type === 'porch' || r.type === 'store') continue;
        if (r.type !== 'corr' && R() < 0.75) continue;
        if (r.type === 'corr' && (Math.round(t / 4) % 2) !== 0) continue;   // every other tile along a corridor
        if (nearOpening(x, z) || this.boards.some((b) => Math.hypot(b.x - x, b.z - z) < 1.8)) continue;
        posterAt(x, z, w.nx, w.nz);
      }
      // room-name plates above every doorway (corridor side)
      const names = [];
      const signFor = (d) => {
        const r = this.by[d.room];
        if (d.link || r.type === 'porch') return;
        let i = names.indexOf(r.name); if (i < 0) { i = names.length; names.push(r.name); }
        const n = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[d.side];
        const ox = d.side === 'E' ? d.x1 : d.side === 'W' ? d.x0 : d.cx, oz = d.side === 'S' ? d.z1 : d.side === 'N' ? d.z0 : d.cz;
        const wide = d.kind === 'curtain', y = wide ? CURT_TOP + 0.3 : DOOR_TOP + 0.33;
        const slot = (k) => [(k % 4) * 0.25, 1 - (Math.floor(k / 4) + 1) / 16, 0.25, 1 / 16];
        B.add('sign', plane, U.mat(ox + n[0] * 0.035, y, oz + n[1] * 0.035, 0, Math.atan2(n[0], n[1]), 0, 1.2, 0.3, 1), null, slot(i));
        if (wide) {   // the Main Hall side of the curtains says where they lead
          let k = names.indexOf('Dance Room'); if (k < 0) { k = names.length; names.push('Dance Room'); }
          B.add('sign', plane, U.mat(ox, y, (n[1] > 0 ? d.z0 : d.z1) - n[1] * 0.035, 0, Math.atan2(-n[0], -n[1]), 0, 1.2, 0.3, 1), null, slot(k));
        }
      };
      for (const d of this.doors) signFor(d);
      const mats = {
        board: this.mats.board, poster: this.mats.poster,
        sign: new THREE.MeshStandardMaterial({ map: signAtlas(names), roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0.015 }),
      };
      const decor = B.build(mats); decor.children.forEach((m) => { m.frustumCulled = false; }); this.group.add(decor);

      // ceiling light panels (lit in the intro, dead once the power cuts)
      const spots = [];
      for (const r of this.rooms) {
        if (r.type === 'porch') continue;
        const w = r.x1 - r.x0, d = r.z1 - r.z0;
        const nx = Math.max(1, Math.round(w / 4.5)), nz = Math.max(1, Math.round(d / 4.5));
        for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) spots.push([r.x0 + (w * (a + 0.5)) / nx, r.z0 + (d * (b + 0.5)) / nz]);
      }
      const lp = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 0.04, 0.6), this.mats.lightPanel, spots.length);
      spots.forEach(([x, z], i) => lp.setMatrixAt(i, U.mat(x, WALL_H - 0.025, z)));
      lp.instanceMatrix.needsUpdate = true; lp.computeBoundingSphere(); lp.matrixAutoUpdate = false;
      this.group.add(lp); this.lightPanels = lp;

      // drama rooms: black drapes along the back & side walls
      for (const id of ['d1', 'd2']) {
        const r = this.by[id];
        const drape = (x, z, w, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.6), this.mats.drape); m.position.set(x, 1.85, z); m.rotation.y = ry; this.group.add(m); };
        drape((r.x0 + r.x1) / 2, r.z1 - 0.06, r.x1 - r.x0 - 0.2, Math.PI);
        drape(id === 'd1' ? r.x0 + 0.06 : r.x1 - 0.06, (r.z0 + r.z1) / 2 + 1, r.z1 - r.z0 - 2.4, id === 'd1' ? Math.PI / 2 : -Math.PI / 2);
      }
      // dance room mirror wall (east)
      const dr = this.by.dance;
      const mirror = new THREE.Mesh(new THREE.PlaneGeometry(dr.z1 - dr.z0 - 1.0, 2.0), this.mats.mirror);
      mirror.position.set(dr.x1 - 0.03, 1.45, (dr.z0 + dr.z1) / 2); mirror.rotation.y = -Math.PI / 2; this.group.add(mirror);

      // red EXIT signs: above the office door (both sides) and over the exit door
      const od = this.doors.find((d) => d.kind === 'office'), ed = this.doors.find((d) => d.kind === 'exit');
      this.exitSigns = [];
      for (const [x, z, ry] of [[od.x1 + 0.04, od.cz, Math.PI / 2], [ed.x1 + 0.04, ed.cz, Math.PI / 2], [od.x0 - 0.04, od.cz, -Math.PI / 2]]) {
        const s = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.3), this.mats.exitSign); s.position.set(x, DOOR_TOP + 0.75, z); s.rotation.y = ry; this.group.add(s); this.exitSigns.push(s);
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
          // two heavy, deeply pleated velvet halves with a gold hem, hung from a pelmet track
          o.halves = [];
          const H = CURT_TOP - 0.04, hw = w / 2;
          for (const s of [-1, 1]) {
            const pivot = new THREE.Group(); pivot.position.set(s < 0 ? d.x0 : d.x1, 0, d.cz); o.group.add(pivot);
            const g = new THREE.PlaneGeometry(hw, H, 96, 8);
            const p = g.attributes.position;
            for (let k = 0; k < p.count; k++) {
              const u = p.getX(k) / hw, y = p.getY(k) / H + 0.5;
              // rounded box-pleats (|sin| profile) that flare a little toward the hem
              p.setZ(k, (Math.abs(Math.sin(u * Math.PI * 14)) - 0.5) * (0.16 + (1 - y) * 0.05));
            }
            g.computeVertexNormals();
            const m = new THREE.Mesh(g, this.mats.curtain); m.position.set(-s * hw / 2, H / 2, 0); m.frustumCulled = false; pivot.add(m);
            const hem = new THREE.Mesh(boxG, this.mats.gold); hem.scale.set(hw, 0.06, 0.2); hem.position.set(-s * hw / 2, 0.05, 0); pivot.add(hem);
            o.halves.push(pivot);
          }
          const pelmet = new THREE.Mesh(boxG, this.mats.curtain); pelmet.scale.set(w + 0.2, 0.28, 0.26); pelmet.position.set(d.cx, CURT_TOP - 0.16, d.cz - 0.02); o.group.add(pelmet);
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
            leaf.scale.set(horiz ? lw : 0.05, DOOR_TOP - 0.1, horiz ? 0.05 : lw);
            const sgn = k === 0 ? 1 : -1;
            if (horiz) leaf.position.set(sgn * lw / 2, (DOOR_TOP - 0.1) / 2, 0); else leaf.position.set(0, (DOOR_TOP - 0.1) / 2, sgn * lw / 2);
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
            const bx = d.x1 + 0.1;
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
      const leaf = new THREE.Mesh(boxG, this.mats.door); leaf.scale.set(horiz ? w : 0.05, DOOR_TOP - 0.1, horiz ? 0.05 : w);
      if (horiz) leaf.position.set(w / 2, (DOOR_TOP - 0.1) / 2, 0); else leaf.position.set(0, (DOOR_TOP - 0.1) / 2, w / 2);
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
          if (o.boards) o.boards.forEach((b, i) => { b.visible = true; b.position.y = [1.75, 1.15, 0.55][i]; b.position.x = d.x1 + 0.1; b.rotation.z = 0; });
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

/* =====================================================================
   school-map.js — "Clone Wars: School Escape": the school main floor.

   Built from a 2D ASCII tile grid that follows the hand-drawn floor plan
   (1 tile = 5 m × 5 m, walls 0.4 m thick; rooms 4 m high, the Food Court
   6 m, Drama/Dance 8 m and the Main Hall 22 m):
     • a 5 m wide, ~145 m North↔South spine corridor; between the two
       junctions it is the glass corridor (E: glass onto the grounds,
       W: windows over the sunken Sports Hall, 10 m down)
     • North T-junction: Sixth Form Corridor (W: Seating Area + 3 rooms)
       · Science Corridor (E: 6 rooms, 3 each side)
     • Middle cross-junction: Maths Corridor (W) · Woodwork Corridor
       (E: Computer Room + 4 Woodwork rooms)
     • South: Maths 4/5, Office and Medical Room (W; the Office's EXIT opens
       onto the Highlands entrance plaza) · Food Court, Main Hall and the
       Dance Room behind pull-back curtains (E) · 2 Drama rooms (far South)
     • crawlable vents link the dead-end rooms to nearby corridors
   A doorway ("||" on the plan) is an opening cut into a wall line.

   Walls are solid boxes (posts, runs and lintels) merged into one mesh,
   double-sided and never frustum-culled, with a ceiling on every tile at
   its room's height, so no angle can show the void. Collision, line of sight and A* run on a
   0.2 m occupancy grid rasterised from the same wall boxes.
   Coordinates: x = east, z = south, y = up (metres). Yaw 0 looks north (-z).
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, T = LA.Tex;
  const R = Math.random;

  const TILE = 5, HALF_T = 0.2;          // tile size, half wall thickness
  const WALL_H = 4.0, WALL_TOP = 4.06;   // standard rooms & corridors: the ceiling sits at 4 m
  const DOOR_TOP = 2.4, CURT_TOP = 5.0;
  const SPORT_Y = -10;                   // the Sports Hall floor, 10 m below the glass corridor
  const SILL = 0.9, HEAD = 2.9;          // classroom window band
  const OSILL = 0.25, OHEAD = 3.6;       // the big Sports Hall viewing windows (nearly floor to ceiling)
  const FURN = 1, DOOR = 2, CURT = 4, GLASS = 8;

  /* ======================= THE TILE GRID =======================
     columns -12…10 (x = col × 5), rows 0…33 (z = (row - 17) × 5).
     Corridor letters (C N E M W R) are open to each other; every other
     change of letter is a wall.  Outside: '.' grass · 'q' the glass
     corridor's courtyard · 'p' the "Welcome to Highlands" plaza.
     'S' is the Sports Hall, sunk 10 m below the main floor (look only).  */
  const C_MIN = -12, R_MIN = 0, R_Z = 17;
  const GRID = [
    // c:-12 …   -1 0 1 …    10
    '.....bbbbaaa.1122333...', // r  0   Sixth Form 2 · Sixth Form 1 | Science 1-3
    '.....bbbbaaa.1122333...', // r  1
    '.....NNNNNNNCEEEEEEE...', // r  2   Sixth Form Corridor ─┼─ Science Corridor  (North T-junction)
    '.......eeeccC4455666...', // r  3   Seating Area · Sixth Form 3 | Science 4-6
    '.......eeeccC4455666...', // r  4
    '....SSSSSSSSCqqqqqqq...', // r  5   the glass corridor: Sports Hall (W, 10 m down) | courtyard (E)
    '....SSSSSSSSCqqqqqqq...', // r  6
    '....SSSSSSSSCqqqqqqq...', // r  7
    '....SSSSSSSSCqqqqqqq...', // r  8
    '....SSSSSSSSCqqqqqqq...', // r  9
    '....SSSSSSSSCqqqqqqq...', // r 10
    '....ooonnmmmCPPwwxxx...', // r 11   Maths 3-1 | Computer Room · Woodwork 1-2
    '....ooonnmmmCPPwwxxx...', // r 12
    '....MMMMMMMMCWWWWWWW...', // r 13   Maths Corridor ─┼─ Woodwork Corridor  (middle cross-junction)
    '....vvvOOuuhCyyyzzzz...', // r 14   Maths 5 · Office · Maths 4 · Medical | Woodwork 3-4
    '....vvvOOuuhCyyyzzzz...', // r 15   ← their south wall is the "Welcome to Highlands" facade
    'pppppppXXpppCFFFFFFFF..', // r 16   the plaza · EXIT porch | Food Court
    'ppppppppppppCFFFFFFFF..', // r 17
    'ppppppppppppCFFFFFFFF..', // r 18
    'ppppppppppppCFFFFFFFF..', // r 19
    'ppppppppppppCFFFFFFFF..', // r 20
    'ppppppppppppCHHHHHHHHH.', // r 21   Main Hall (22 m tall)
    'ppppppppppppCHHHHHHHHH.', // r 22
    'ppppppppppppCHHHHHHHHH.', // r 23
    'ppppppppppppCHHHHHHHHH.', // r 24
    '............CHHHHHHHHH.', // r 25
    '............CHHHHHHHHH.', // r 26
    '............CJJJJJ.....', // r 27   Dance Room (curtains to the Hall)
    '............CJJJJJ.....', // r 28
    '............CJJJJJ.....', // r 29
    '............CRRRRRRRRR.', // r 30   Drama Corridor
    '.............DDDDGGGGG.', // r 31   Drama 1 · Drama 2
    '.............DDDDGGGGG.', // r 32
    '.............DDDDGGGGG.', // r 33
  ];
  const NCOL = GRID[0].length, NROW = GRID.length;
  const CORR = 'CNEMWR', OUT = '.qp';
  const LEGEND = {
    C: ['spine', 'Main Corridor', 'corr'], N: ['sixth', 'Sixth Form Corridor', 'corr'], E: ['scic', 'Science Corridor', 'corr'],
    M: ['mathc', 'Maths Corridor', 'corr'], W: ['woodc', 'Woodwork Corridor', 'corr'], R: ['dramc', 'Drama Corridor', 'corr'],
    a: ['6a', 'Sixth Form 1', 'class6'], b: ['6b', 'Sixth Form 2', 'class6'], c: ['6c', 'Sixth Form 3', 'class6'], e: ['seat', 'Seating Area', 'seating'],
    1: ['s1', 'Science 1', 'science'], 2: ['s2', 'Science 2', 'science'], 3: ['s3', 'Science 3', 'science'],
    4: ['s4', 'Science 4', 'science'], 5: ['s5', 'Science 5', 'science'], 6: ['s6', 'Science 6', 'science'],
    m: ['m1', 'Maths 1', 'maths'], n: ['m2', 'Maths 2', 'maths'], o: ['m3', 'Maths 3', 'maths'], u: ['m4', 'Maths 4', 'maths'], v: ['m5', 'Maths 5', 'maths'],
    h: ['med', 'Medical Room', 'medical'],
    P: ['comp', 'Computer Room', 'computer'], w: ['w1', 'Woodwork 1', 'wood'], x: ['w2', 'Woodwork 2', 'wood'], y: ['w3', 'Woodwork 3', 'wood'], z: ['w4', 'Woodwork 4', 'wood'],
    O: ['office', 'Office', 'office'], X: ['porch', 'Outside', 'porch', 'paving'],
    F: ['food', 'Food Court', 'food', 'pad'], H: ['hall', 'Main Hall', 'hall', 'wood'], J: ['dance', 'Dance Room', 'dance', 'wood'],
    D: ['d1', 'Drama 1', 'drama'], G: ['d2', 'Drama 2', 'drama'],
  };
  /** ceiling height by room type: corridors & classrooms 4 m, Drama/Dance ~2×, the Main Hall ~5.5× */
  const HEIGHT = { hall: 22, dance: 8, drama: 8, food: 6 };
  const tileCh = (c, r) => { const row = GRID[r - R_MIN]; return row ? row[c - C_MIN] || '.' : '.'; };
  const isOut = (ch) => OUT.includes(ch);
  const tileX = (c) => c * TILE, tileZ = (r) => (r - R_Z) * TILE;
  const colOf = (x) => Math.floor((x + TILE / 2) / TILE), rowOf = (z) => Math.floor((z + TILE / 2) / TILE) + R_Z;
  const chH = (ch) => (isOut(ch) ? 0 : ch === 'S' ? WALL_H : ch === 'X' ? WALL_H : HEIGHT[(LEGEND[ch] || [])[2]] || WALL_H);
  const isWall = (a, b) => a !== b && !(isOut(a) && isOut(b)) && !(CORR.includes(a) && CORR.includes(b));
  /** what stands between two tiles: solid wall, a window band, floor-to-ceiling glass or an invisible barrier */
  function edgeKind(a, b) {
    const has = (x, y) => (a === x && b === y) || (a === y && b === x);
    if ((a === 'X' && isOut(b)) || (b === 'X' && isOut(a))) return 'barrier';
    if (has('C', 'q')) return 'glass';
    if (has('C', 'S')) return 'overlook';
    if (has('v', 'p') || has('u', 'p')) return 'window';
    return 'solid';
  }
  // the occupancy grid covers the whole tile grid (0.2 m cells), the A* grid is 0.5 m
  const CELL = 0.2;
  const X0 = tileX(C_MIN) - TILE / 2 - 1, Z0 = tileZ(R_MIN) - TILE / 2 - 1;
  const NX = Math.ceil((NCOL * TILE + 2) / CELL), NZ = Math.ceil((NROW * TILE + 2) / CELL);
  const NAV = 0.5, NNX = Math.ceil((NX * CELL) / NAV), NNZ = Math.ceil((NZ * CELL) / NAV);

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
  /** A frameless-look glass entrance door: steel edge rails, a push bar, a red EXIT sticker, clear glass. */
  function glassDoorTex() {
    const c = T.canvas(256, 512), g = c.getContext('2d');
    g.fillStyle = 'rgba(160,190,210,0.2)'; g.fillRect(0, 0, 256, 512);
    g.fillStyle = 'rgba(150,158,166,1)'; g.fillRect(0, 0, 256, 16); g.fillRect(0, 470, 256, 42); g.fillRect(0, 0, 14, 512); g.fillRect(242, 0, 14, 512);
    g.fillStyle = 'rgba(205,210,215,1)'; g.fillRect(24, 250, 208, 14);
    g.fillStyle = 'rgba(200,30,30,0.95)'; g.fillRect(88, 180, 80, 26); g.fillStyle = '#fff'; g.font = 'bold 20px Arial'; g.textAlign = 'center'; g.fillText('EXIT', 128, 200);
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
  /* ---- outside: the Highlands entrance, the courtyards and the night sky ---- */
  /** Buff-red stretcher-bond brick (512 px = 2 m wide × 1 m tall). */
  function brickTex() {
    const S = 512, n = vnoise(S, 16), bw = 64, bh = 20;  // 0.25 m × 0.04 m-ish courses at this scale
    const tint = []; for (let k = 0; k < 400; k++) tint.push((R() - 0.5) * 26);
    const at = (x, y) => { const row = (y / bh) | 0, off = row % 2 ? bw / 2 : 0, col = (((x + off) / bw) | 0); return { row, col, mx: (x + off) % bw, my: y % bh }; };
    const map = paint(S, (x, y, i) => {
      const b = at(x, y);
      if (b.mx < 3 || b.my < 3) { const v = 128 + (R() - 0.5) * 16; return [v, v * 0.97, v * 0.92]; }    // mortar
      const t = tint[(b.row * 9 + b.col * 7) % 400], v = (n[i] - 0.5) * 18 + (R() - 0.5) * 14 + t;
      return [128 + v, 74 + v * 0.6, 56 + v * 0.45];
    });
    const bump = paint(S, (x, y) => { const b = at(x, y); return grey(b.mx < 3 || b.my < 3 ? 40 : 170 + (R() - 0.5) * 40); });
    return { map: tex(map), bump: tex(bump, { linear: true }) };
  }
  /** Big light-grey concrete plaza slabs, 1.2 × 0.6 m with dark joints (512 px = 2.4 m). */
  function pavingTex() {
    const S = 512, n = vnoise(S, 12), f = vnoise(S, 64), sw = 256, sh = 128;
    const tint = []; for (let k = 0; k < 16; k++) tint.push((R() - 0.5) * 14);
    const map = paint(S, (x, y, i) => {
      const row = (y / sh) | 0, off = row % 2 ? sw / 2 : 0, mx = (x + off) % sw, my = y % sh;
      if (mx < 3 || my < 3) return grey(70);
      const v = 158 + (n[i] - 0.5) * 22 + (f[i] - 0.5) * 16 + (R() - 0.5) * 10 + tint[(row * 3 + ((((x + off) / sw) | 0))) % 16];
      return [v, v, v * 1.02];
    });
    const bump = paint(S, (x, y, i) => { const row = (y / sh) | 0, off = row % 2 ? sw / 2 : 0; return grey((x + off) % sw < 3 || y % sh < 3 ? 30 : 150 + (f[i] - 0.5) * 60); });
    return { map: tex(map), bump: tex(bump, { linear: true }) };
  }
  /** Dark mown grass (512 px = 4 m). */
  function grassTex() {
    const S = 512, n = vnoise(S, 8), m = vnoise(S, 40);
    const map = paint(S, (x, y, i) => { const v = (n[i] - 0.5) * 30 + (m[i] - 0.5) * 20 + (R() - 0.5) * 40; return [44 + v * 0.5, 78 + v, 38 + v * 0.4]; });
    return { map: tex(map) };
  }
  /** Warm brown horizontal timber cladding boards (512 px = 2 m). */
  function timberTex() {
    const S = 512, n = vnoise(S, 24), rows = 12, rh = S / rows;
    const tone = []; for (let k = 0; k < rows; k++) tone.push(0.85 + R() * 0.25);
    const map = paint(S, (x, y, i) => {
      const row = (y / rh) | 0, k = tone[row], ly = y % rh;
      if (ly < 3) return [40, 24, 14];
      const grain = Math.sin(x * 0.07 + n[i] * 9 + row) * 8;
      const shade = ly > rh - 6 ? -16 : 0;
      return [(140 + grain + shade) * k, (82 + grain * 0.6 + shade) * k, (46 + grain * 0.3 + shade) * k];
    });
    const bump = paint(S, (x, y) => grey(y % rh < 3 ? 20 : 160));
    return { map: tex(map), bump: tex(bump, { linear: true }) };
  }
  /** Sage-green standing-seam metal roof (512 px = 4 m). */
  function roofTex() {
    const S = 512, n = vnoise(S, 10);
    const map = paint(S, (x, y, i) => {
      const seam = x % 64 < 4 ? 26 : x % 64 < 8 ? -18 : 0, v = (n[i] - 0.5) * 16 + (R() - 0.5) * 6 + seam;
      return [104 + v, 124 + v, 100 + v];
    });
    const bump = paint(S, (x) => grey(x % 64 < 4 ? 240 : x % 64 < 8 ? 40 : 128));
    return { map: tex(map), bump: tex(bump, { linear: true }) };
  }
  /** Curtain-wall glazing: dark panes in light grey mullions, a faint sky sheen (512 px = 3 m × 3 m). */
  function glazingTex() {
    const c = T.canvas(512, 512), g = c.getContext('2d');
    g.fillStyle = '#b9c0c6'; g.fillRect(0, 0, 512, 512);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const x = a * 256 + 10, y = b * 256 + 10, w = 236, h = 236;
      const gr = g.createLinearGradient(x, y, x + w * 0.6, y + h);
      gr.addColorStop(0, '#2a3a52'); gr.addColorStop(0.45, '#0e141e'); gr.addColorStop(1, '#070a10');
      g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(160,190,230,0.06)'; g.beginPath(); g.moveTo(x + w * 0.2, y); g.lineTo(x + w * 0.45, y); g.lineTo(x, y + h * 0.55); g.lineTo(x, y + h * 0.3); g.fill();
    }
    return tex(c);
  }
  /** "Welcome to Highlands" in bold bright-green letters (alpha-cut). */
  function welcomeTex() {
    const c = T.canvas(2048, 256), g = c.getContext('2d');
    g.font = '900 170px "Arial Black", "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = '#1a5a14'; g.strokeText('Welcome to Highlands', 1024, 136);
    g.fillStyle = '#62e03c'; g.fillText('Welcome to Highlands', 1024, 132);
    const t = T.toTex(c, { aniso: 8 }); return t;
  }
  /** Sports Hall court lines (badminton + basketball) on transparent, for a 40 × 30 m floor. */
  function courtTex() {
    const W = 1600, H = 1200, c = T.canvas(W, H), g = c.getContext('2d'), k = W / 40;   // 40 px per metre
    const line = (col, w) => { g.strokeStyle = col; g.lineWidth = w; };
    // basketball (28 × 15) in red
    line('rgba(210,40,40,0.95)', 5);
    const bx = 6 * k, by = 7.5 * k, bw = 28 * k, bh = 15 * k;
    g.strokeRect(bx, by, bw, bh); g.beginPath(); g.moveTo(bx + bw / 2, by); g.lineTo(bx + bw / 2, by + bh); g.stroke();
    g.beginPath(); g.arc(bx + bw / 2, by + bh / 2, 1.8 * k, 0, 7); g.stroke();
    for (const s of [0, 1]) {
      const ex = s ? bx + bw : bx, dir = s ? -1 : 1;
      g.strokeRect(s ? ex - 5.8 * k : ex, by + bh / 2 - 2.45 * k, 5.8 * k, 4.9 * k);
      g.beginPath(); g.arc(ex + dir * 5.8 * k, by + bh / 2, 1.8 * k, 0, 7); g.stroke();
      g.beginPath(); g.arc(ex + dir * 1.575 * k, by + bh / 2, 6.75 * k, s ? Math.PI / 2 + 0.22 : -Math.PI / 2 + 0.22, s ? Math.PI * 1.5 - 0.22 : Math.PI / 2 - 0.22); g.stroke();
    }
    // 4 badminton courts (13.4 × 6.1) in yellow and white
    line('rgba(240,214,60,0.9)', 4);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const x = (3 + a * 20) * k, y = (3.5 + b * 16) * k;
      g.strokeRect(x, y, 13.4 * k, 6.1 * k); g.beginPath(); g.moveTo(x + 6.7 * k, y); g.lineTo(x + 6.7 * k, y + 6.1 * k); g.stroke();
      g.beginPath(); g.moveTo(x + 4.72 * k, y); g.lineTo(x + 4.72 * k, y + 6.1 * k); g.moveTo(x + 8.68 * k, y); g.lineTo(x + 8.68 * k, y + 6.1 * k); g.stroke();
    }
    line('rgba(235,235,235,0.85)', 4); g.strokeRect(1.2 * k, 1.2 * k, 37.6 * k, 27.6 * k);
    return T.toTex(c, { aniso: 8 });
  }
  /** A dark, moody night-into-dusk sky dome: navy overhead, a sick orange-violet glow on the horizon, stars, cloud. */
  function skyTex() {
    const W = 1024, H = 512, c = T.canvas(W, H), g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#02030a'); gr.addColorStop(0.28, '#060a1a'); gr.addColorStop(0.42, '#121a36');
    gr.addColorStop(0.47, '#2c2540'); gr.addColorStop(0.495, '#5a3436'); gr.addColorStop(0.5, '#1a1418'); gr.addColorStop(1, '#050507');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 520; i++) { const y = Math.pow(R(), 1.6) * H * 0.42; g.fillStyle = `rgba(230,235,255,${0.25 + R() * 0.7})`; const s = R() < 0.06 ? 2 : 1; g.fillRect(R() * W, y, s, s); }
    for (let i = 0; i < 26; i++) {   // ragged cloud banks catching the last light
      const x = R() * W, y = H * (0.3 + R() * 0.16), w = 80 + R() * 220, h = 8 + R() * 18;
      const cg = g.createRadialGradient(x, y, 1, x, y, w / 2); cg.addColorStop(0, `rgba(${40 + R() * 30},${30 + R() * 20},${50 + R() * 20},0.55)`); cg.addColorStop(1, 'rgba(20,20,40,0)');
      g.fillStyle = cg; g.save(); g.translate(x, y); g.scale(1, h / w); g.beginPath(); g.arc(0, 0, w / 2, 0, 7); g.restore(); g.fill();
    }
    // the moon, low and hazy
    const mx = W * 0.62, my = H * 0.3, mg = g.createRadialGradient(mx, my, 2, mx, my, 60);
    mg.addColorStop(0, 'rgba(255,248,226,1)'); mg.addColorStop(0.18, 'rgba(240,232,210,0.9)'); mg.addColorStop(0.24, 'rgba(160,170,200,0.25)'); mg.addColorStop(1, 'rgba(60,70,110,0)');
    g.fillStyle = mg; g.beginPath(); g.arc(mx, my, 60, 0, 7); g.fill();
    // a ragged tree line on the horizon
    g.fillStyle = '#040406';
    for (let x = 0; x <= W; x += 3) { const h = 6 + Math.abs(Math.sin(x * 0.05) * 7 + Math.sin(x * 0.013) * 9) + R() * 3; g.fillRect(x, H * 0.5 - h, 3, h + 2); }
    const t = T.toTex(c, { noMip: true }); return t;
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
    stage: () => { const M = Model(); M.box(4.5, 0.8, 16, 0, 0.4, 0, C.dwood).box(4.52, 0.05, 16.02, 0, 0.8, 0, C.black); for (const s of [-1, 1]) M.box(0.3, 0.16, 1.4, -2.4, 0.08 + 0.13, s * 6.5, C.dwood).box(0.3, 0.16, 1.4, -2.7, 0.08, s * 6.5, C.dwood); return M.build(); },
    // a long traditional canteen table (4 m) with its two benches attached
    canteenLong: () => {
      const M = Model();
      M.box(4.0, 0.035, 0.8, 0, 0.74, 0, C.lam).box(4.0, 0.03, 0.82, 0, 0.72, 0, C.navy);
      for (const s of [-1, 1]) {
        M.box(3.9, 0.04, 0.32, 0, 0.45, s * 0.68, C.blue);
        for (const lx of [-1.7, 0, 1.7]) {
          M.box(0.04, 0.04, 1.6, lx, 0.3, 0, C.dmetal);
          M.box(0.035, 0.74, 0.035, lx, 0.37, s * 0.3, C.dmetal, s * 0.25);
          M.box(0.035, 0.44, 0.035, lx, 0.22, s * 0.72, C.dmetal);
        }
      }
      return M.build();
    },
    // a corridor bench by the glass
    bench: () => { const M = Model(); M.box(1.8, 0.06, 0.42, 0, 0.46, 0, C.beech).box(1.8, 0.36, 0.05, 0, 0.78, 0.2, C.beech, -0.1); for (const lx of [-0.8, 0.8]) M.box(0.06, 0.46, 0.4, lx, 0.23, 0, C.dmetal); return M.build(); },
    // Sports Hall: a wall-mounted basketball backboard + hoop, folded gym benches, wall bars, mats
    hoop: () => { const M = Model(); M.box(0.12, 0.12, 1.4, 0, 3.6, 0.7, C.dmetal).box(1.8, 1.05, 0.04, 0, 3.6, 1.4, C.white).box(0.6, 0.45, 0.045, 0, 3.4, 1.4, C.red); M.geo(new THREE.TorusGeometry(0.23, 0.02, 6, 16), U.mat(0, 3.05, 1.65, Math.PI / 2, 0, 0), C.orange); return M.build(); },
    gymBench: () => { const M = Model(); M.box(3.5, 0.05, 0.25, 0, 0.32, 0, C.beech); for (const lx of [-1.5, 1.5]) M.box(0.06, 0.32, 0.35, lx, 0.16, 0, C.dwood); return M.build(); },
    wallBars: () => { const M = Model(); for (const lx of [-0.45, 0.45]) M.box(0.08, 2.6, 0.08, lx, 1.3, 0, C.beech); for (let k = 0; k < 14; k++) M.cyl(0.018, 0.018, 0.9, 0, 0.15 + k * 0.18, 0, C.beech, 6, 0, 0, Math.PI / 2); return M.build(); },
    mats: () => { const M = Model(); for (let k = 0; k < 4; k++) M.box(2.0, 0.08, 1.0, 0, 0.04 + k * 0.08, 0, k % 2 ? C.navy : C.blue); return M.build(); },
    // outside (moonlit material): picnic tables, young trees in square guards, hedges, the plaza bins
    picnic: () => {
      const M = Model(), wd = 0x8a6440, wd2 = 0x6e4e30;
      M.box(1.9, 0.05, 0.75, 0, 0.75, 0, wd);
      for (const s of [-1, 1]) { M.box(1.9, 0.05, 0.28, 0, 0.45, s * 0.62, wd2); M.box(0.07, 0.95, 0.07, -0.7, 0.4, s * 0.35, wd2, s * 0.5).box(0.07, 0.95, 0.07, 0.7, 0.4, s * 0.35, wd2, s * 0.5); }
      M.box(0.06, 0.06, 1.5, -0.7, 0.42, 0, wd2).box(0.06, 0.06, 1.5, 0.7, 0.42, 0, wd2);
      return M.build();
    },
    tree: () => {
      const M = Model(), leaf = [0x3f6e2a, 0x4f8034, 0x355f24, 0x5a8c3a];
      M.box(1.6, 0.06, 1.6, 0, 0.03, 0, 0x3a2e24).box(1.7, 0.12, 0.08, 0, 0.06, 0.82, C.lgrey).box(1.7, 0.12, 0.08, 0, 0.06, -0.82, C.lgrey).box(0.08, 0.12, 1.7, 0.82, 0.06, 0, C.lgrey).box(0.08, 0.12, 1.7, -0.82, 0.06, 0, C.lgrey);
      for (const [x, z] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) M.box(0.05, 1.3, 0.05, x, 0.65, z, C.steel);   // the square tree guard
      for (const y of [0.5, 1.15]) for (const sx of [-1, 1]) M.box(0.74, 0.04, 0.04, 0, y, sx * 0.35, C.steel).box(0.04, 0.04, 0.74, sx * 0.35, y, 0, C.steel);
      M.cyl(0.07, 0.1, 3.4, 0, 1.7, 0, 0x5a4636, 8);
      let seed = 3; const rr = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
      for (let k = 0; k < 11; k++) { const y = 2.6 + rr() * 3.4, r = 0.55 + (1 - (y - 2.6) / 3.4) * 0.55, a = rr() * 6.3; M.geo(new THREE.IcosahedronGeometry(r, 0), U.mat(Math.cos(a) * 0.35, y, Math.sin(a) * 0.35, rr(), rr(), 0, 1, 1.25, 1), leaf[k % 4]); }
      return M.build();
    },
    hedge: () => { const M = Model(); let seed = 7; const rr = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280); M.box(4.0, 0.9, 1.2, 0, 0.45, 0, 0x2f5a22); for (let k = 0; k < 14; k++) M.geo(new THREE.IcosahedronGeometry(0.42 + rr() * 0.2, 0), U.mat(-1.8 + k * 0.28, 0.8 + rr() * 0.2, (rr() - 0.5) * 0.6), k % 2 ? 0x3a6a2a : 0x2c5420); return M.build(); },
    plazaBin: () => { const M = Model(); M.cyl(0.28, 0.28, 0.9, 0, 0.45, 0, 0x2a3a2a, 12).cyl(0.3, 0.3, 0.06, 0, 0.92, 0, C.dmetal, 12); return M.build(); },
    barre: () => { const M = Model(); M.cyl(0.025, 0.025, 6, 0, 1.0, 0, C.beech, 8, 0, 0, Math.PI / 2); for (let k = 0; k < 4; k++) M.box(0.04, 0.04, 0.16, -2.7 + k * 1.8, 1.0, 0.08, C.steel); return M.build(); },
    cooler: () => { const M = Model(); M.box(0.35, 1.0, 0.35, 0, 0.5, 0, C.white).cyl(0.14, 0.14, 0.4, 0, 1.2, 0, 0x6fa8dc, 12); return M.build(); },
    bin: () => { const M = Model(); M.cyl(0.18, 0.15, 0.55, 0, 0.275, 0, C.green, 10); return M.build(); },
    speaker: () => { const M = Model(); M.box(0.5, 0.9, 0.4, 0, 0.45, 0, C.black).cyl(0.15, 0.15, 0.02, 0, 0.55, -0.205, C.grey, 12, Math.PI / 2); return M.build(); },
    piano: () => { const M = Model(); M.box(1.5, 1.2, 0.6, 0, 0.6, 0, C.black).box(1.4, 0.04, 0.25, 0, 0.75, -0.4, C.white).box(0.5, 0.45, 0.35, 0, 0.23, -0.8, C.black); return M.build(); },
  };

  const EXT_MODELS = new Set(['picnic', 'tree', 'hedge', 'plazaBin']);

  /* ======================= THE FLOOR PLAN ======================= */
  /** Rooms from the tile grid (interior rects, inset by half a wall) + the doorways. */
  function layout() {
    const rooms = [], by = {}, bounds = {};
    for (let r = R_MIN; r < R_MIN + NROW; r++) for (let c = C_MIN; c < C_MIN + NCOL; c++) {
      const ch = tileCh(c, r); if (isOut(ch) || ch === 'S') continue;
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
    /** A doorway on `side` of room `a`, centred on tile coordinate `t` (column for N/S walls, row for E/W), `w` wide. */
    const door = (a, side, t, w, kind = 'open', extra = {}) => {
      const r = by[a]; let x0, z0, x1, z1;
      const c = side === 'N' || side === 'S' ? tileX(t) : tileZ(t);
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
    door('6a', 'S', -2, 2.0); door('6b', 'S', -5.5, 2.0); door('6c', 'N', -1.5, 2.0);
    door('seat', 'N', -4, 11.0);                                   // a wide open arch, no door
    door('6a', 'W', 0, 1.6, 'open', { link: true });
    // Science: 3 rooms each side of the corridor
    door('s1', 'S', 1.5, 2.0); door('s2', 'S', 3.5, 2.0); door('s3', 'S', 6, 2.0);
    door('s4', 'N', 1.5, 2.0); door('s5', 'N', 3.5, 2.0); door('s6', 'N', 6, 2.0);
    door('s1', 'E', 0, 1.6, 'open', { link: true }); door('s4', 'E', 4, 1.6, 'open', { link: true }); door('s5', 'E', 3, 1.6, 'open', { link: true });
    // Maths: duo-desk rooms both sides; the Medical Room opens onto the spine
    door('m1', 'S', -2, 2.0); door('m2', 'S', -4.5, 2.0); door('m3', 'S', -7, 2.0);
    door('m4', 'N', -2.5, 2.0); door('m5', 'N', -7, 2.0);
    door('m2', 'E', 11, 1.6, 'open', { link: true }); door('m3', 'E', 12, 1.6, 'open', { link: true });
    door('med', 'E', 14.5, 2.0);
    // Woodwork: Computer Room by the junction + 4 workshops
    door('comp', 'S', 1.5, 2.0); door('w1', 'S', 3.5, 2.0); door('w2', 'S', 6, 2.0);
    door('w3', 'N', 2, 2.0); door('w4', 'N', 5.5, 2.0);
    door('comp', 'E', 11, 1.6, 'open', { link: true }); door('w1', 'E', 12, 1.6, 'open', { link: true }); door('w3', 'E', 14, 1.6, 'open', { link: true });
    // the boarded, locked Office off the Maths Corridor, with the glass EXIT doors out to the Highlands plaza
    door('office', 'N', -4.5, 2.0, 'office');
    door('office', 'S', -4.5, 3.0, 'exit');
    // South-east: Food Court & Main Hall have 2 entrances each, the Dance Room 2 + the curtains
    door('food', 'W', 17, 3.0); door('food', 'W', 19.5, 3.0);
    door('hall', 'W', 22, 3.0); door('hall', 'W', 25.5, 3.0);
    door('dance', 'W', 28, 2.4); door('dance', 'S', 4.5, 2.0);
    door('hall', 'S', 3, 14.0, 'curtain');
    // far south: the Drama rooms
    door('d1', 'N', 2.5, 2.0); door('d2', 'N', 7, 2.0);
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
      this.bounds = { x0: X0, z0: Z0, x1: X0 + NX * CELL, z1: Z0 + NZ * CELL };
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
        if (isOut(ch) || ch === 'S') continue;
        const k = j * NX + i; this.cells[k] = 1; this.roomIdx[k] = idx[ch];
      }
      for (const w of this.solid) {
        const i0 = Math.ceil((w[0] - X0) / CELL - 0.5), i1 = Math.floor((w[2] - X0) / CELL - 0.5);
        const j0 = Math.ceil((w[1] - Z0) / CELL - 0.5), j1 = Math.floor((w[3] - Z0) / CELL - 0.5);
        for (let j = Math.max(0, j0); j <= Math.min(NZ - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(NX - 1, i1); i++) this.cells[j * NX + i] = 0;
      }

      // glass (windows, the glass wall): solid to walk into, but light and eyes go straight through
      for (const p of this.hPieces) if (p.kind !== 'solid' && p.kind !== 'barrier') this.flagRect(p.a + 0.45, p.z - HALF_T, p.b - 0.45, p.z + HALF_T, GLASS, true);
      for (const p of this.vPieces) if (p.kind !== 'solid' && p.kind !== 'barrier') this.flagRect(p.x - HALF_T, p.a + 0.45, p.x + HALF_T, p.b - 0.45, GLASS, true);
      this.group = new THREE.Group();
      this.colliders = [];
      this.textures();
      this.buildFloors();
      this.buildWalls();
      this.buildFurniture();
      this.buildDecor();
      this.buildExterior();
      this.buildDoors();
      this.buildVents();
      this.built = true;
    }

    /** Turn the grid into wall pieces: horizontal runs own the corner posts, vertical runs fit between them.
        A run is a stretch of one kind of wall (solid / window / glass / barrier) at one height. */
    planWalls() {
      const key = (a, b) => (isWall(a, b) ? edgeKind(a, b) + '|' + (Math.max(chH(a), chH(b)) + 0.06) + '|' + (a === 'S' || b === 'S' ? SPORT_Y : 0) : null);
      const unkey = (k) => { const p = k.split('|'); return { kind: p[0], top: +p[1], bot: +p[2] }; };
      const openings = this.doors.map((d) => {
        const h = d.side === 'N' || d.side === 'S';
        const n = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[d.side];
        const a = tileCh(colOf(d.cx - n[0]), rowOf(d.cz - n[1])), b = tileCh(colOf(d.cx + n[0]), rowOf(d.cz + n[1]));
        return { h, line: h ? (d.z0 + d.z1) / 2 : (d.x0 + d.x1) / 2, a: h ? d.x0 : d.z0, b: h ? d.x1 : d.z1, top: d.kind === 'curtain' ? CURT_TOP : DOOR_TOP, wallTop: Math.max(chH(a), chH(b)) + 0.06, d };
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
      this.hPieces = []; this.vPieces = [];
      const covered = new Set();   // "c,r" vertices whose 0.4 m post belongs to a horizontal piece
      // horizontal lines: between rows r-1 and r, at z = tileZ(r) - T/2
      for (let r = R_MIN; r <= R_MIN + NROW; r++) {
        const z = tileZ(r) - TILE / 2, ops = on(true, z);
        let c = C_MIN;
        while (c < C_MIN + NCOL) {
          const k = key(tileCh(c, r - 1), tileCh(c, r));
          if (!k) { c++; continue; }
          const c0 = c; while (c < C_MIN + NCOL && key(tileCh(c, r - 1), tileCh(c, r)) === k) c++;
          const a = tileX(c0) - TILE / 2 - HALF_T, b = tileX(c - 1) + TILE / 2 + HALF_T, K = unkey(k);
          for (const [p, q] of cut(a, b, ops.map((o) => [o.a, o.b]))) {
            this.hPieces.push(Object.assign({ z, a: p, b: q, r }, K));
            for (let vc = c0; vc <= c; vc++) { const vx = tileX(vc) - TILE / 2; if (p <= vx - HALF_T + 1e-3 && q >= vx + HALF_T - 1e-3) covered.add(vc + ',' + r); }
          }
        }
      }
      // vertical lines: between columns c-1 and c, at x = tileX(c) - T/2
      for (let c = C_MIN; c <= C_MIN + NCOL; c++) {
        const x = tileX(c) - TILE / 2, ops = on(false, x);
        let r = R_MIN;
        while (r < R_MIN + NROW) {
          const k = key(tileCh(c - 1, r), tileCh(c, r));
          if (!k) { r++; continue; }
          const r0 = r; while (r < R_MIN + NROW && key(tileCh(c - 1, r), tileCh(c, r)) === k) r++;
          const vz = (rr) => tileZ(rr) - TILE / 2;
          const a = vz(r0) + (covered.has(c + ',' + r0) ? HALF_T : -HALF_T);
          const b = vz(r) + (covered.has(c + ',' + r) ? -HALF_T : HALF_T);
          const spans = ops.map((o) => [o.a, o.b]);
          for (let rr = r0 + 1; rr < r; rr++) if (covered.has(c + ',' + rr)) spans.push([vz(rr) - HALF_T, vz(rr) + HALF_T]);
          for (const [p, q] of cut(a, b, spans)) this.vPieces.push(Object.assign({ x, a: p, b: q, c }, unkey(k)));
        }
      }
      this.openings = openings;
      // footprints for the occupancy grid (glass and invisible barriers block exactly like walls)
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
        paving: null,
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
        exitDoor: new THREE.MeshStandardMaterial({ map: glassDoorTex(), transparent: true, depthWrite: false, roughness: 0.08, metalness: 0.3, side: THREE.DoubleSide }),
        plank: new THREE.MeshStandardMaterial({ color: 0x9a7448, roughness: 0.9, emissive: 0x3a2410, emissiveIntensity: 0.08 }),
        curtain: new THREE.MeshStandardMaterial({ map: curtainTex('#8a1020'), roughness: 0.96, side: THREE.DoubleSide, emissive: 0x3a0408, emissiveIntensity: 0.06 }),
        drape: new THREE.MeshStandardMaterial({ map: (() => { const t = curtainTex('#1c1c22'); t.wrapS = THREE.RepeatWrapping; t.repeat.set(5, 1); return t; })(), roughness: 1, side: THREE.DoubleSide }),
        gold: new THREE.MeshStandardMaterial({ color: 0xd8b04a, roughness: 0.35, metalness: 0.8, emissive: 0x6a4a10, emissiveIntensity: 0.1 }),
        mirror: new THREE.MeshStandardMaterial({ color: 0x9aa6b4, roughness: 0.05, metalness: 0.9, emissive: 0x10161e, emissiveIntensity: 0.3 }),
      };
      // outside: lit only by a faint moonlight baked into the emissive (no real light reaches through walls)
      const MOON = 0x6a7aa0;
      const ext = (t, o) => new THREE.MeshStandardMaterial(Object.assign({ map: t.map || t, bumpMap: t.bump || null, emissiveMap: t.map || t, emissive: MOON, emissiveIntensity: 0.32, roughness: 0.9, metalness: 0, side: THREE.DoubleSide, fog: false }, o));
      const M = this.mats;
      M.paving = ext(pavingTex(), { bumpScale: 1.2 });
      M.grass = ext(grassTex(), { emissiveIntensity: 0.22 });
      M.brick = ext(brickTex(), { bumpScale: 1.4 });
      M.timber = ext(timberTex(), { bumpScale: 1.0, emissiveIntensity: 0.4 });
      M.roof = ext(roofTex(), { bumpScale: 1.0, roughness: 0.6, metalness: 0.3, emissiveIntensity: 0.45 });
      M.glazing = ext(glazingTex(), { roughness: 0.15, metalness: 0.4, emissiveIntensity: 0.55 });
      M.steel = new THREE.MeshStandardMaterial({ color: 0xa9bccb, roughness: 0.45, metalness: 0.4, emissive: MOON, emissiveIntensity: 0.18, side: THREE.DoubleSide, fog: false });
      M.fascia = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.6, emissive: MOON, emissiveIntensity: 0.2, side: THREE.DoubleSide, fog: false });
      M.extDark = new THREE.MeshStandardMaterial({ color: 0x1b2026, roughness: 0.8, emissive: MOON, emissiveIntensity: 0.06, side: THREE.DoubleSide, fog: false });
      M.extFurn = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: 0x8a9ac8, emissiveIntensity: 0.32, fog: false });
      M.extFurn.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance *= vColor.rgb;\n#endif'); };
      M.welcome = new THREE.MeshStandardMaterial({ map: welcomeTex(), transparent: true, alphaTest: 0.35, emissive: 0x52ff2a, emissiveIntensity: 0.4, roughness: 0.5, side: THREE.DoubleSide, fog: false });
      M.welcome.emissiveMap = M.welcome.map;
      M.lamp = new THREE.MeshStandardMaterial({ color: 0x202020, emissive: 0xffd9a8, emissiveIntensity: 0.25, fog: false });
      M.canopyGlass = new THREE.MeshStandardMaterial({ color: 0x8fa8bc, transparent: true, opacity: 0.28, roughness: 0.08, metalness: 0.5, emissive: MOON, emissiveIntensity: 0.12, side: THREE.DoubleSide, depthWrite: false, fog: false });
      // dark, glossy glass: a torch makes a small hard glint on it instead of lighting it up like a wall
      M.glass = new THREE.MeshStandardMaterial({ color: 0x0c1218, transparent: true, opacity: 0.22, roughness: 0.06, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
      M.court = new THREE.MeshStandardMaterial({ map: courtTex(), transparent: true, depthWrite: false, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
      M.upper = new THREE.MeshStandardMaterial({ color: 0x141418, roughness: 1, side: THREE.DoubleSide });
      // unfogged, so a torch pointed 20 m up still finds the roof steel in the dark
      M.truss = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.55, metalness: 0.35, fog: false });
      M.vent = new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.35, metalness: 0.75, side: THREE.DoubleSide });
      M.ventDark = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 1 });
      M.sky = new THREE.MeshBasicMaterial({ map: skyTex(), side: THREE.BackSide, fog: false, depthWrite: false, depthTest: false });
      this.signNames = [];
    }

    /* ---- floors (one quad per tile, world-space UVs per material), per-room ceilings, the Sports Hall pit,
            the grounds outside and the night sky ---- */
    buildFloors() {
      const tile = { carpet: 2, wood: 2, pad: 2, paving: 2.4, grass: 4 };
      const qbs = {};
      const add = (mat, x0, z0, x1, z1, y = 0) => {
        const qb = qbs[mat] || (qbs[mat] = new QuadBuilder()), t = tile[mat] || 2;
        qb.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, 1, 0], [x0 / t, -z0 / t], [x1 / t, -z0 / t], [x1 / t, -z1 / t], [x0 / t, -z1 / t]);
      };
      const ceils = { ceil: new QuadBuilder(), upper: new QuadBuilder() };
      const lid = (key, x0, z0, x1, z1, y) => { const t = 2.4; ceils[key].quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, -1, 0], [x0 / t, z0 / t], [x1 / t, z0 / t], [x1 / t, z1 / t], [x0 / t, z1 / t]); };
      let sx0 = 1e9, sz0 = 1e9, sx1 = -1e9, sz1 = -1e9;
      for (let r = R_MIN - 1; r <= R_MIN + NROW; r++) for (let c = C_MIN - 1; c <= C_MIN + NCOL; c++) {
        const ch = tileCh(c, r), x = tileX(c), z = tileZ(r);
        const x0 = x - TILE / 2, x1 = x + TILE / 2, z0 = z - TILE / 2, z1 = z + TILE / 2;
        if (isOut(ch)) { add(ch === 'p' ? 'paving' : 'grass', x0, z0, x1, z1, -0.01); continue; }
        if (ch === 'S') { sx0 = Math.min(sx0, x0); sz0 = Math.min(sz0, z0); sx1 = Math.max(sx1, x1); sz1 = Math.max(sz1, z1); add('wood', x0, z0, x1, z1, SPORT_Y); lid('upper', x0, z0, x1, z1, WALL_H); continue; }
        add(LEGEND[ch][3] || 'carpet', x0, z0, x1, z1);
        if (ch === 'X') continue;                                   // the porch is open to the sky (the canopy covers it)
        const h = chH(ch); lid(h > WALL_H ? 'upper' : 'ceil', x0, z0, x1, z1, h);
      }
      // grass out to the horizon, around the tile grid
      const gx0 = tileX(C_MIN - 1) - TILE / 2, gx1 = tileX(C_MIN + NCOL) + TILE / 2, gz0 = tileZ(R_MIN - 1) - TILE / 2, gz1 = tileZ(R_MIN + NROW) + TILE / 2, F = 260;
      add('grass', gx0 - F, gz0 - F, gx1 + F, gz0, -0.01); add('grass', gx0 - F, gz1, gx1 + F, gz1 + F, -0.01);
      add('grass', gx0 - F, gz0, gx0, gz1, -0.01); add('grass', gx1, gz0, gx1 + F, gz1, -0.01);
      const mesh = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; m.frustumCulled = false; this.group.add(m); return m; };
      for (const k in qbs) mesh(qbs[k].build(), this.mats[k]);
      for (const k in ceils) mesh(ceils[k].build(), this.mats[k]);
      // the Sports Hall court markings, 10 m down
      const court = new THREE.PlaneGeometry(sx1 - sx0 - 2 * HALF_T, sz1 - sz0 - 2 * HALF_T); court.rotateX(-Math.PI / 2); court.translate((sx0 + sx1) / 2, SPORT_Y + 0.01, (sz0 + sz1) / 2);
      mesh(court, this.mats.court).renderOrder = 1;
      this.sports = { x0: sx0 + HALF_T, z0: sz0 + HALF_T, x1: sx1 - HALF_T, z1: sz1 - HALF_T, y: SPORT_Y };
      // the night sky: a dome that follows the camera, drawn first, behind everything
      const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), this.mats.sky);
      sky.renderOrder = -10; sky.frustumCulled = false;
      sky.onBeforeRender = (r, sc, cam) => { sky.position.copy(cam.position); sky.position.y = Math.max(0, cam.position.y) - 6; sky.updateMatrixWorld(); };
      this.group.add(sky); this.sky = sky;
    }

    /* ---- walls: solid boxes (runs, posts, lintels), window bands, glass walls, rubber skirting, door frames,
            brick outside, dark paint high up in the tall rooms ---- */
    buildWalls() {
      const unit = new THREE.BoxGeometry(1, 1, 1);
      const parts = { wall: [], base: [], frame: [] };
      const box = (key, x0, y0, z0, x1, y1, z1) => { if (x1 - x0 > 1e-3 && y1 - y0 > 1e-3 && z1 - z0 > 1e-3) parts[key].push({ geo: unit, matrix: U.mat((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 0, 0, x1 - x0, y1 - y0, z1 - z0) }); };
      const quads = { brick: new QuadBuilder(), upper: new QuadBuilder(), glass: new QuadBuilder() };
      /** a vertical quad on a wall face: along = [a, b] on the run axis, y0..y1, at `off` across, facing n */
      const faceQuad = (key, axis, off, a, b, y0, y1, n, su = 2, sv = 1) => {
        const P = (t, y) => (axis === 'z' ? [t, y, off] : [off, y, t]), nrm = axis === 'z' ? [0, 0, n] : [n, 0, 0];
        quads[key].quad(P(a, y0), P(b, y0), P(b, y1), P(a, y1), nrm, [a / su, y0 / sv], [b / su, y0 / sv], [b / su, y1 / sv], [a / su, y1 / sv]);
      };
      this.wallRuns = [];
      const SK = 0.15, SKD = 0.014;   // skirting height & depth
      const MUL = 2.5;                // window mullion spacing
      /** one wall piece of any kind; axis 'z' = runs along x at constant z (p.z), 'x' = along z at constant x (p.x) */
      const piece = (p, axis) => {
        const line = axis === 'z' ? p.z : p.x;
        const B = (a, b, y0, y1, key = 'wall', d = HALF_T) => (axis === 'z' ? box(key, a, y0, line - d, b, y1, line + d) : box(key, line - d, y0, a, line + d, y1, b));
        if (p.kind === 'barrier') return;
        if (p.kind === 'solid') B(p.a, p.b, p.bot, p.top);
        else {
          // end posts stay solid; the band between them is glass, split by slim steel mullions
          const ea = p.a + 0.45, eb = p.b - 0.45, glassFull = p.kind === 'glass', over = p.kind === 'overlook';
          const g0 = glassFull ? 0 : over ? OSILL : SILL, g1 = glassFull ? WALL_H : over ? OHEAD : HEAD;
          B(p.a, ea, p.bot, p.top); B(eb, p.b, p.bot, p.top);
          if (!glassFull) { B(ea, eb, p.bot, g0); B(ea, eb, g1, p.top); }
          else B(ea, eb, WALL_H, p.top);
          const n = Math.max(1, Math.round((eb - ea) / MUL));
          for (let k = 0; k <= n; k++) { const t = ea + ((eb - ea) * k) / n; B(t - 0.05, t + 0.05, g0, g1, 'frame', 0.09); }
          B(ea, eb, g0 - 0.06, g0 + 0.04, 'frame', glassFull ? 0.14 : 0.26);   // sill / bottom rail
          B(ea, eb, g1 - 0.06, g1, 'frame', 0.12);                             // head
          faceQuad('glass', axis, line, ea, eb, g0, g1, 1);
        }
        // the two faces: skirting, posters/vents bookkeeping, brick outside, dark paint up high
        for (const s of [-1, 1]) {
          const f = line + s * HALF_T;
          const tiles = [];
          if (axis === 'z') { const rr = s < 0 ? p.r - 1 : p.r; for (let c = colOf(p.a + 1e-3); c <= colOf(p.b - 1e-3); c++) tiles.push([c, rr, Math.max(p.a, tileX(c) - TILE / 2 - HALF_T), Math.min(p.b, tileX(c) + TILE / 2 + HALF_T)]); }
          else { const cc = s < 0 ? p.c - 1 : p.c; for (let r = rowOf(p.a + 1e-3); r <= rowOf(p.b - 1e-3); r++) tiles.push([cc, r, Math.max(p.a, tileZ(r) - TILE / 2 - HALF_T), Math.min(p.b, tileZ(r) + TILE / 2 + HALF_T)]); }
          for (const [c, r, a, b] of tiles) {
            if (b - a < 0.15) continue;
            const ch = tileCh(c, r);
            if (isOut(ch)) {
              const o = f + s * 0.006;
              if (p.kind === 'window' || p.kind === 'overlook') {
                const [w0, w1] = p.kind === 'overlook' ? [OSILL, OHEAD] : [SILL, HEAD];
                faceQuad('brick', axis, o, a, b, 0, w0, s); faceQuad('brick', axis, o, a, b, w1, p.top, s);
                if (b > p.b - 0.45) faceQuad('brick', axis, o, Math.max(a, p.b - 0.45), b, w0, w1, s);
                if (a < p.a + 0.45) faceQuad('brick', axis, o, a, Math.min(b, p.a + 0.45), w0, w1, s);
              }
              else if (p.kind === 'solid') faceQuad('brick', axis, o, a, b, 0, p.top, s);
              continue;
            }
            const y0 = ch === 'S' ? SPORT_Y : 0;
            if (p.kind !== 'glass') { if (axis === 'z') box('base', a, y0, Math.min(f, f + s * SKD), b, y0 + SK, Math.max(f, f + s * SKD)); else box('base', Math.min(f, f + s * SKD), y0, a, Math.max(f, f + s * SKD), y0 + SK + 0.002, b); }
            const h = chH(ch);
            if (h >= 8) faceQuad('upper', axis, f + s * 0.006, a, b, 4.6, h, s, 2, 2);
            if (ch !== 'S' && ch !== 'X') this.wallRuns.push(axis === 'z' ? { axis: 'z', z: f, a, b, nx: 0, nz: s, kind: p.kind, ch } : { axis: 'x', x: f, a, b, nx: s, nz: 0, kind: p.kind, ch });
          }
        }
      };
      for (const p of this.hPieces) piece(p, 'z');
      for (const p of this.vPieces) piece(p, 'x');
      // lintels over every opening + a painted steel frame around it
      const FW = 0.1, FD = HALF_T + 0.03;
      for (const o of this.openings) {
        const top = o.top;
        if (o.h) {
          box('wall', o.a, top, o.line - HALF_T, o.b, o.wallTop, o.line + HALF_T);
          for (const e of [o.a, o.b]) box('frame', e - FW / 2, 0, o.line - FD, e + FW / 2, top - 0.08, o.line + FD);
          box('frame', o.a - FW / 2, top - 0.08, o.line - FD, o.b + FW / 2, top + 0.05, o.line + FD);
        } else {
          box('wall', o.line - HALF_T, top, o.a, o.line + HALF_T, o.wallTop, o.b);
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
      const mesh = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; m.frustumCulled = false; this.group.add(m); return m; };
      const out = {};
      for (const key of ['wall', 'base', 'frame']) {
        const geo = U.mergeGeos(parts[key], false);
        worldUV(geo, key === 'base' ? 1 : 4, key === 'base' ? 1 : WALL_H);
        out[key] = mesh(geo, this.mats[key]);
      }
      mesh(quads.brick.build(), this.mats.brick);
      mesh(quads.upper.build(), this.mats.upper);
      const gl = mesh(quads.glass.build(), this.mats.glass); gl.renderOrder = 2;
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
        put('projector', px, pz, F.rot, 0, 0, 0.8);
        placeL(F, 'teacherDesk', F.W - 1.4, 1.3, Math.PI, 0.8, 0.4);
      };

      for (const r of this.rooms) {
        const mainDoor = r.doors.find((d) => !d.link) || r.doors[0];
        let front = mainDoor ? opp[mainDoor.side] : 'N';
        if (r.id === 'm4' || r.id === 'm5') front = 'W';   // their south wall is all windows onto the plaza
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
            const G = frame(r, 'N');   // u: west→east, v: north→south (9.6 × 9.6); the N–S aisle to the EXIT stays clear
            for (let k = 0; k < 4; k++) placeL(G, 'filing', 0.6 + k * 0.55, 0.4, Math.PI, 0.24, 0.31);
            placeL(G, 'counter', 7.6, 2.2, 0, 1.5, 0.35);
            placeL(G, 'officeDesk', 1.8, 4.6, 0, 0.8, 0.5);
            placeL(G, 'officeDesk', 7.8, 5.6, 0, 0.8, 0.5);
            placeL(G, 'officeDesk', 1.8, 7.8, Math.PI, 0.8, 0.5);
            placeL(G, 'cooler', 9.1, 0.5, 0, 0.18, 0.18);
            placeL(G, 'bin', 9.1, 9.1, 0, 0.2, 0.2);
            placeL(G, 'stacked', 0.5, 9.1, 0, 0.25, 0.25);
            break;
          }
          case 'food': {
            // 5 × 5 long canteen tables with plenty of room to loop between them, the serving line on the east wall
            const G = frame(r, 'N');
            for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) placeL(G, 'canteenLong', 4.6 + a * 7.0, 3.2 + b * 4.55, 0, 2.1, 1.0);
            put('serving', r.x1 - 0.45, (r.z0 + r.z1) / 2 - 3.5, Math.PI / 2, 2.0, 0.45);
            put('serving', r.x1 - 0.45, (r.z0 + r.z1) / 2 + 3.5, Math.PI / 2, 2.0, 0.45);
            put('bin', r.x1 - 0.4, r.z0 + 0.4, 0, 0.2, 0.2); put('bin', r.x1 - 0.4, r.z1 - 0.4, 0, 0.2, 0.2);
            put('cooler', r.x1 - 0.4, r.z0 + 1.4, 0, 0.18, 0.18);
            break;
          }
          case 'hall': {
            // long canteen tables in two blocks either side of a 4 m central aisle that runs to the stage
            const G = frame(r, 'N'), cz = (r.z0 + r.z1) / 2 - r.z0;
            for (let a = 0; a < 5; a++) for (const dv of [-11.8, -7.6, -3.4, 3.4, 7.6, 11.8]) placeL(G, 'canteenLong', 4.6 + a * 7.6, cz + dv, 0, 2.1, 1.0);
            put('stage', r.x1 - 2.25, (r.z0 + r.z1) / 2, 0, 2.25, 8.0);
            put('piano', r.x1 - 6.2, r.z0 + 0.6, Math.PI, 0.75, 0.45);
            put('stacked', r.x1 - 0.4, r.z0 + 0.6, 0, 0.25, 0.25); put('stacked', r.x1 - 0.4, r.z1 - 0.5, 0, 0.25, 0.25);
            put('speaker', r.x1 - 5.0, (r.z0 + r.z1) / 2 - 8.6, -Math.PI / 2, 0.25, 0.2); put('speaker', r.x1 - 5.0, (r.z0 + r.z1) / 2 + 8.6, -Math.PI / 2, 0.25, 0.2);
            break;
          }
          case 'dance': {
            put('barre', r.x1 - 0.2, (r.z0 + r.z1) / 2 - 3.2, Math.PI / 2, 3, 0.1); put('barre', r.x1 - 0.2, (r.z0 + r.z1) / 2 + 3.2, Math.PI / 2, 3, 0.1);
            put('stacked', r.x0 + 0.5, r.z1 - 0.5, 0, 0.25, 0.25); put('stacked', r.x0 + 1.2, r.z1 - 0.5, 0, 0.25, 0.25);
            put('speaker', r.x1 - 0.4, r.z1 - 0.4, -Math.PI / 2, 0.25, 0.2);
            put('speaker', r.x0 + 0.4, r.z0 + 4.2, Math.PI / 2, 0.25, 0.2);
            for (let k = 0; k < 3; k++) put('rig', r.x0 + 6 + k * 6.5, (r.z0 + r.z1) / 2, Math.PI / 2, 0, 0, 4.1);   // high lighting bars
            break;
          }
          case 'drama': {
            classroomBasics(F, 3);
            for (let k = 0; k < 3; k++) placeL(F, 'stacked', 0.6, F.D - 1.0 - k * 0.8, 0, 0.25, 0.25);
            for (let k = 0; k < 3; k++) put('rig', (r.x0 + r.x1) / 2, r.z0 + 3.5 + k * 4, 0, 0, 0, 4.1);    // stage lighting up at ~7 m
            for (let a = 0; a < 5; a++) placeL(F, 'chair', F.W * 0.25 + a * 1.4, F.D * 0.62, Math.PI * 0.05 * (a - 2), 0.25, 0.25);
            break;
          }
          case 'seating': {
            for (const k of [0.25, 0.62]) put('sofa', r.x0 + (r.x1 - r.x0) * k, r.z1 - 0.5, 0, 0.95, 0.45);
            put('beanbag', r.x0 + 0.9, r.z0 + 3.4, 0, 0.4, 0.4); put('beanbag', r.x0 + 1.1, r.z0 + 5.2, 0, 0.4, 0.4); put('beanbag', r.x1 - 1.0, r.z0 + 3.6, 0, 0.4, 0.4);
            put('table4', (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2 + 0.4, Math.PI / 2, 0.75, 0.95);
            break;
          }
          case 'corr': {
            if (r.id !== 'spine') break;
            // a few benches looking out through the glass corridor
            for (const row of [6, 8, 10]) put('bench', r.x1 - 0.55, tileZ(row), -Math.PI / 2, 0.9, 0.3);
            break;
          }
        }
      }
      // the Sports Hall (look only): hoops on both end walls, wall bars, benches, mats
      const sp = this.sports;
      if (sp) {
        const cz = (sp.z0 + sp.z1) / 2, cx = (sp.x0 + sp.x1) / 2;
        put('hoop', sp.x0, cz, Math.PI / 2, 0, 0, SPORT_Y); put('hoop', sp.x1, cz, -Math.PI / 2, 0, 0, SPORT_Y);
        for (let k = 0; k < 6; k++) put('wallBars', sp.x0 + 6 + k * 1.1, sp.z0 + 0.1, 0, 0, 0, SPORT_Y);
        for (let k = 0; k < 3; k++) put('gymBench', cx - 8 + k * 8, sp.z1 - 0.6, 0, 0, 0, SPORT_Y);
        put('mats', sp.x1 - 3, sp.z0 + 1.5, 0.2, 0, 0, SPORT_Y); put('mats', cx + 4, sp.z0 + 1.2, -0.1, 0, 0, SPORT_Y);
      }
      this.buildGrounds(put);
      // build the InstancedMeshes
      this.geos = {};
      for (const key in this.inst) {
        const name = key.split('|')[0];
        const geo = this.geos[name] || (this.geos[name] = MODELS[name]());
        const list = this.inst[key];
        const mat = name === 'monitorGlow' ? this.mats.screen : EXT_MODELS.has(name) ? this.mats.extFurn : this.mats.furn;
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((m, i) => mesh.setMatrixAt(i, m));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
      }
    }

    /* ---- the grounds: the Highlands plaza (trees in square guards, hedges, picnic tables) and the glass corridor's courtyard ---- */
    buildGrounds(put) {
      const ed = this.doors.find((d) => d.kind === 'exit'), ex = ed.cx, fz = ed.z1;
      for (const s of [-1, 1]) {
        for (const dz of [6, 12.5, 19]) put('tree', ex + s * 8.5, fz + dz, dz * 0.7);
        for (const dz of [9.5, 17]) put('tree', ex + s * 16, fz + dz, dz);
      }
      put('picnic', ex - 14.2, fz + 3.0, 0.05); put('picnic', ex - 17.6, fz + 5.4, 0.35); put('picnic', ex - 12.4, fz + 6.6, -0.2);
      put('hedge', ex - 19.5, fz + 1.0, 0); put('hedge', ex - 15.3, fz + 1.0, 0); put('hedge', ex + 15.3, fz + 1.0, 0); put('hedge', ex + 17.8, fz + 1.0, 0);
      put('hedge', -3.5, fz + 12, Math.PI / 2); put('hedge', -3.5, fz + 16.2, Math.PI / 2); put('hedge', ex - 26, fz + 1.0, 0);
      put('plazaBin', ex - 4.0, fz + 1.0, 0); put('plazaBin', ex + 4.0, fz + 1.0, 0);
      // the courtyard outside the glass corridor
      for (const [x, z, a] of [[8.5, -57, 0.3], [21, -46, 1.2], [31, -58, 2], [13, -38.5, 0.7], [27.5, -36.5, 2.5]]) put('tree', x, z, a);
      put('picnic', 22, -55.5, 0.4); put('picnic', 9, -45.5, -0.3);
      for (let k = 0; k < 4; k++) put('hedge', 6 + k * 4.2, -61.4, 0);
      // a few silhouettes out on the fields
      for (const [x, z, a] of [[-55, -40, 0], [-52, -12, 1], [-58, 30, 2], [-44, 44, 3], [-20, 46, 4], [-56, 6, 5], [42, -40, 0.5], [48, 10, 1.5]]) put('tree', x, z, a);
    }

    /* ---- the "Welcome to Highlands" entrance: a two-storey facade (the upper floor is only a shell), the peaked
            glass canopy on tall steel columns, the big green letters, and the wing along the plaza's east side ---- */
    buildExterior() {
      const ed = this.doors.find((d) => d.kind === 'exit'), ex = ed.cx, fz = ed.z1;
      const m5 = this.by.m5, med = this.by.med, sp = this.by.spine;
      const fx0 = m5.x0 - 2 * HALF_T, fx1 = med.x1 + 2 * HALF_T;   // main facade (faces south)
      const wx = sp.x0 - 2 * HALF_T, wz1 = tileZ(24) + TILE / 2 + HALF_T;       // east wing (faces west)
      const Q = {}, BX = {};
      const qb = (m) => Q[m] || (Q[m] = new QuadBuilder());
      const unit = new THREE.BoxGeometry(1, 1, 1);
      const box = (m, x0, y0, z0, x1, y1, z1) => (BX[m] || (BX[m] = [])).push({ geo: unit, matrix: U.mat((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 0, 0, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)) });
      const rbox = (m, x, y, z, rx, ry, rz, sx, sy, sz) => (BX[m] || (BX[m] = [])).push({ geo: unit, matrix: U.mat(x, y, z, rx, ry, rz, sx, sy, sz) });
      const cyl = (m, x, y, z, r, len, rz = 0, rx = 0) => (BX[m] || (BX[m] = [])).push({ geo: new THREE.CylinderGeometry(r, r * 1.1, len, 12), matrix: U.mat(x, y, z, rx, 0, rz) });
      /** a vertical rectangle in a facade plane. axis 'z': plane z = f, along x; axis 'x': plane x = f, along z. n = facing sign */
      const rect = (m, axis, f, a0, a1, y0, y1, n, su = 3, sv = 3) => {
        const P = (t, y) => (axis === 'z' ? [t, y, f] : [f, y, t]);
        qb(m).quad(P(a0, y0), P(a1, y0), P(a1, y1), P(a0, y1), axis === 'z' ? [0, 0, n] : [n, 0, 0], [a0 / su, y0 / sv], [a1 / su, y0 / sv], [a1 / su, y1 / sv], [a0 / su, y1 / sv]);
      };
      const poly = (m, pts, nrm, uvs) => qb(m).quad(pts[0], pts[1], pts[2], pts[3] || pts[2], nrm, uvs[0], uvs[1], uvs[2], uvs[3] || uvs[2]);
      const RISE = 0.38;
      /** one storey-and-a-half facade wing: timber band, dark upper windows, fascia, sloped green roof with skylights & vents */
      const wing = (axis, f, a0, a1, n, depth, fake) => {
        const P = (t, y, d) => (axis === 'z' ? [t, y, f + n * d] : [f + n * d, y, t]);
        const nrm = axis === 'z' ? [0, 0, n] : [n, 0, 0];
        for (const [b0, b1] of fake) { rect('glazing', axis, f + n * 0.025, b0, b1, 0.45, 2.75, n, 2.4, 2.4); }
        rect('timber', axis, f + n * 0.03, a0, a1, 3.0, 4.5, n, 2, 2);
        rect('glazing', axis, f + n * 0.02, a0, a1, 4.5, 7.2, n, 3, 2.7);
        const fb = (t0, t1, y0, y1, d0, d1) => { const A = P(t0, y0, d0), B = P(t1, y1, d1); box('fascia', A[0], A[1], A[2], B[0], B[1], B[2]); };
        fb(a0, a1, 7.15, 7.7, -0.1, 0.6);                                  // the eave fascia
        fb(a0, a1, 4.46, 4.56, 0, 0.12);                                   // a slim cill between the floors
        const top = 7.7 + (depth + 0.6) * RISE;
        poly('roof', [P(a0, 7.7, 0.6), P(a1, 7.7, 0.6), P(a1, top, -depth), P(a0, top, -depth)], [0, 1, 0], [[a0 / 4, 0], [a1 / 4, 0], [a1 / 4, (depth + 0.6) / 4], [a0 / 4, (depth + 0.6) / 4]]);
        for (const t of [a0, a1]) {   // end caps: the side of the upper floor + the roof's gable triangle
          poly('fascia', [P(t, 4.06, 0.02), P(t, 4.06, -depth), P(t, 7.7, -depth), P(t, 7.7, 0.02)], axis === 'z' ? [1, 0, 0] : [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
          poly('fascia', [P(t, 7.7, 0.6), P(t, 7.7, -depth), P(t, top, -depth)], axis === 'z' ? [1, 0, 0] : [0, 0, 1], [[0, 0], [1, 0], [1, 1]]);
        }
        poly('fascia', [P(a0, 4.06, -depth), P(a1, 4.06, -depth), P(a1, top, -depth), P(a0, top, -depth)], nrm.map((v) => -v), [[0, 0], [1, 0], [1, 1], [0, 1]]);
        // skylights along the slope, roof vents up by the ridge
        const ang = Math.atan(RISE);
        for (let t = a0 + 2.5; t < a1 - 1.5; t += 5) {
          const d = 2.2, y = 7.7 + (0.6 + d) * RISE, c = P(t, y + 0.18, -d);
          rbox('fascia', c[0], c[1], c[2], axis === 'z' ? -n * ang : 0, 0, axis === 'x' ? n * ang : 0, axis === 'z' ? 1.2 : 1.4, 0.36, axis === 'z' ? 1.4 : 1.2);
          const g = P(t, y + 0.37, -d); rbox('extDark', g[0], g[1], g[2], axis === 'z' ? -n * ang : 0, 0, axis === 'x' ? n * ang : 0, axis === 'z' ? 1.0 : 1.2, 0.02, axis === 'z' ? 1.2 : 1.0);
        }
        for (let t = a0 + 6; t < a1 - 2; t += 12) { const d = depth - 1.2, y = 7.7 + (0.6 + d) * RISE, c = P(t, y + 0.5, -d); box('extDark', c[0] - 0.35, c[1] - 0.7, c[2] - 0.35, c[0] + 0.35, c[1] + 0.7, c[2] + 0.35); box('fascia', c[0] - 0.45, c[1] + 0.7, c[2] - 0.45, c[0] + 0.45, c[1] + 0.8, c[2] + 0.45); }
      };
      // ground-floor glass: the Office either side of the doors, the Medical Room (Maths 4 & 5 have real windows)
      const off = this.by.office;
      wing('z', fz, fx0, fx1, 1, 7, [[off.x0 + 0.1, ed.x0 - 0.3], [ed.x1 + 0.3, off.x1 - 0.1], [med.x0 + 0.2, med.x1 - 0.2]]);
      const fakeE = []; for (let z = fz + 1.0; z < wz1 - 3; z += 6) fakeE.push([z, z + 4.6]);
      wing('x', wx, fz, wz1, -1, 4.4, fakeE);

      // the central entrance block: tall glazing, a glazed gable, its own pitched roof
      const cx0 = ex - 7, cx1 = ex + 7, cz = fz + 0.07;
      rect('glazing', 'z', cz, cx0, cx1, 4.5, 8.4, 1, 2, 2.1);
      poly('glazing', [[cx0, 8.4, cz], [cx1, 8.4, cz], [ex, 11.4, cz]], [0, 0, 1], [[cx0 / 2, 4], [cx1 / 2, 4], [ex / 2, 5.4]]);
      poly('roof', [[cx0 - 0.3, 8.25, cz + 0.4], [ex, 11.55, cz + 0.4], [ex, 11.55, fz - 2.6], [cx0 - 0.3, 8.25, fz - 2.6]], [0, 1, 0], [[0, 0], [2, 0], [2, 1], [0, 1]]);
      poly('roof', [[cx1 + 0.3, 8.25, cz + 0.4], [ex, 11.55, cz + 0.4], [ex, 11.55, fz - 2.6], [cx1 + 0.3, 8.25, fz - 2.6]], [0, 1, 0], [[0, 0], [2, 0], [2, 1], [0, 1]]);
      for (const x of [cx0, cx1]) box('fascia', x - 0.12, 4.5, cz - 0.05, x + 0.12, 8.45, cz + 0.12);
      // the big green "Welcome to Highlands" across the timber band over the doors
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 1.65), this.mats.welcome);
      sign.position.set(ex, 3.74, fz + 0.06); sign.frustumCulled = false; this.group.add(sign);

      // the peaked glass canopy on four tall, slightly raked, light blue-grey steel columns
      const e0 = ex - 8.5, e1 = ex + 8.5, ey = 7.0, ry = 10.2, cf = fz + 6.6, slope = (ry - ey) / (ex - e0);
      for (const s of [-1, 1]) {
        const ee = s < 0 ? e0 : e1;
        poly('canopyGlass', [[ee, ey, fz + 0.1], [ex, ry, fz + 0.1], [ex, ry, cf], [ee, ey, cf]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        box('steel', ee - 0.14, ey - 0.3, fz + 0.1, ee + 0.14, ey + 0.05, cf + 0.15);                   // eave beam
        const len = Math.hypot(ex - ee, ry - ey), ang = Math.atan2(ry - ey, ex - ee) * -s;
        for (let z = fz + 0.4; z <= cf + 0.01; z += (cf - fz - 0.4) / 4) rbox('steel', (ee + ex) / 2, (ey + ry) / 2 - 0.12, z, 0, 0, s < 0 ? Math.atan2(ry - ey, ex - ee) : -Math.atan2(ry - ey, ex - ee), len, 0.22, z > cf - 0.1 ? 0.3 : 0.12);
        void ang;
        // columns: the outer pair to the eaves, the inner pair up to the glass
        cyl('steel', ee + s * -0.2 + s * 0.15, ey / 2, cf - 0.3, 0.17, ey, s * 0.04);
        const xi = ex + s * 4, yi = ey + (8.5 - 4) * slope;
        cyl('steel', xi, yi / 2, cf - 0.3, 0.15, yi, -s * 0.03);
        box('steel', xi - 0.25, 0, cf - 0.55, xi + 0.25, 0.08, cf - 0.05); box('steel', ee - s * 0.05 - 0.25, 0, cf - 0.55, ee - s * 0.05 + 0.25, 0.08, cf - 0.05);
        // warm lamps under the glass
        for (const dz of [2.0, 4.6]) { const lx = ex + s * 3.2; box('lamp', lx - 0.3, 6.6, fz + dz - 0.3, lx + 0.3, 6.66, fz + dz + 0.3); box('steel', lx - 0.02, 6.66, fz + dz - 0.02, lx + 0.02, ey + (8.5 - 3.2) * slope, fz + dz + 0.02); }
      }
      box('steel', ex - 0.16, ry - 0.2, fz + 0.1, ex + 0.16, ry + 0.12, cf + 0.15);                         // ridge beam
      // the little peak at the front of the ridge
      poly('fascia', [[ex - 1.1, ry - 0.2, cf + 0.18], [ex + 1.1, ry - 0.2, cf + 0.18], [ex, ry + 0.9, cf + 0.18]], [0, 0, 1], [[0, 0], [1, 0], [0.5, 1]]);
      box('steel', ex - 0.9, ry - 0.45, cf + 0.12, ex + 0.9, ry - 0.2, cf + 0.24);

      const mesh = (geo, mat, ro) => { const m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; m.frustumCulled = false; if (ro) m.renderOrder = ro; this.group.add(m); return m; };
      for (const k in Q) mesh(Q[k].build(), this.mats[k], k === 'canopyGlass' ? 3 : 0);
      for (const k in BX) mesh(U.mergeGeos(BX[k], false), this.mats[k]);
      this.entrance = { x: ex, z: fz, lampY: 6.2 };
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
        if (w.kind !== 'solid') continue;
        if (r.type === 'corr' && (Math.round(t / TILE) % 2) !== 0) continue;   // every other tile along a corridor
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

      // ceiling light panels (lit in the intro, dead once the power cuts), at each room's own ceiling height
      const spots = [];
      for (const r of this.rooms) {
        if (r.type === 'porch') continue;
        const w = r.x1 - r.x0, d = r.z1 - r.z0, y = chH(r.ch) - 0.025, big = y > 6;
        const nx = Math.max(1, Math.round(w / (big ? 7 : 4.5))), nz = Math.max(1, Math.round(d / (big ? 7 : 4.5)));
        for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) spots.push([r.x0 + (w * (a + 0.5)) / nx, y, r.z0 + (d * (b + 0.5)) / nz, big ? 2 : 1]);
      }
      const lp = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 0.04, 0.6), this.mats.lightPanel, spots.length);
      spots.forEach(([x, y, z, k], i) => lp.setMatrixAt(i, U.mat(x, y, z, 0, 0, 0, k, 1, k)));
      lp.instanceMatrix.needsUpdate = true; lp.computeBoundingSphere(); lp.matrixAutoUpdate = false; lp.frustumCulled = false;
      this.group.add(lp); this.lightPanels = lp;

      // drama rooms: black drapes, floor to ceiling, along the back & side walls
      for (const id of ['d1', 'd2']) {
        const r = this.by[id], H = chH(r.ch) - 0.2;
        const drape = (x, z, w, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), this.mats.drape); m.position.set(x, H / 2 + 0.05, z); m.rotation.y = ry; this.group.add(m); };
        drape((r.x0 + r.x1) / 2, r.z1 - 0.06, r.x1 - r.x0 - 0.2, Math.PI);
        drape(id === 'd1' ? r.x0 + 0.06 : r.x1 - 0.06, (r.z0 + r.z1) / 2 + 1, r.z1 - r.z0 - 2.4, id === 'd1' ? Math.PI / 2 : -Math.PI / 2);
      }
      // dance room mirror wall (east)
      const dr = this.by.dance;
      const mirror = new THREE.Mesh(new THREE.PlaneGeometry(dr.z1 - dr.z0 - 1.0, 2.0), this.mats.mirror);
      mirror.position.set(dr.x1 - 0.03, 1.45, (dr.z0 + dr.z1) / 2); mirror.rotation.y = -Math.PI / 2; this.group.add(mirror);

      // the Main Hall: steel pilasters up the long walls and deep roof trusses 20 m up
      const hr = this.by.hall, HH = chH(hr.ch), TB = [];
      const unit = new THREE.BoxGeometry(1, 1, 1), tb = (x, y, z, sx, sy, sz, rx = 0, rz = 0) => TB.push({ geo: unit, matrix: U.mat(x, y, z, rx, 0, rz, sx, sy, sz) });
      const nT = Math.round((hr.x1 - hr.x0) / 7.5);
      for (let k = 1; k < nT; k++) {
        const x = hr.x0 + ((hr.x1 - hr.x0) * k) / nT, span = hr.z1 - hr.z0, cz = (hr.z0 + hr.z1) / 2;
        for (const z of [hr.z0 + 0.25, hr.z1 - 0.25]) tb(x, HH / 2, z, 0.45, HH, 0.5);             // pilasters
        tb(x, HH - 3.6, cz, 0.3, 0.3, span);                                                       // bottom chord
        tb(x, HH - 0.6, cz, 0.3, 0.3, span);                                                       // top chord
        const n = 8;
        for (let j = 0; j <= n; j++) {
          const z = hr.z0 + (span * j) / n;
          tb(x, HH - 2.1, z, 0.16, 3.0, 0.16);                                                    // verticals
          if (j < n) tb(x, HH - 2.1, z + span / n / 2, 0.12, Math.hypot(3.0, span / n), 0.12, (j % 2 ? 1 : -1) * Math.atan2(span / n, 3.0), 0); // diagonals
        }
        // a hanging (dead) lamp per bay
        tb(x - 3.75, HH - 9, cz, 0.03, 18, 0.03); tb(x - 3.75, HH - 18.1, cz, 0.7, 0.25, 0.7);
      }
      // drama/dance: lighting pipes across the top
      for (const id of ['d1', 'd2', 'dance']) {
        const r = this.by[id], y = chH(r.ch) - 0.6;
        for (let k = 1; k < 4; k++) { const z = r.z0 + ((r.z1 - r.z0) * k) / 4; tb((r.x0 + r.x1) / 2, y, z, r.x1 - r.x0, 0.1, 0.1); }
      }
      const tm = new THREE.Mesh(U.mergeGeos(TB, false), this.mats.truss); tm.matrixAutoUpdate = false; tm.frustumCulled = false; this.group.add(tm);

      // red EXIT signs: over the Office door (both sides) and over the EXIT doors, inside
      const od = this.doors.find((d) => d.kind === 'office'), ed = this.doors.find((d) => d.kind === 'exit');
      this.exitSigns = [];
      const NRM = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
      const signOn = (d, outside) => {
        const n = NRM[d.side], k = outside ? 1 : -1, off = HALF_T + 0.04;
        const s = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.3), this.mats.exitSign);
        s.position.set(d.cx + n[0] * off * k, DOOR_TOP + 0.75, d.cz + n[1] * off * k); s.rotation.y = Math.atan2(n[0] * k, n[1] * k);
        this.group.add(s); this.exitSigns.push(s);
      };
      signOn(od, true); signOn(od, false); signOn(ed, false);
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
            o.bn = n;
            [[1.75, 0.32], [1.15, -0.28], [0.55, 0.22]].forEach(([y, rot]) => {
              const b = new THREE.Mesh(boxG, this.mats.plank);
              if (horiz) { b.scale.set(w + 0.5, 0.2, 0.05); b.rotation.z = rot; } else { b.scale.set(0.05, 0.2, w + 0.5); b.rotation.x = rot; }
              b.userData.rot = rot;
              o.group.add(b); o.boards.push(b);
            });
            this.poseBoards(o);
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

    /** the Office boards: nailed flat across the corridor face of the door */
    poseBoards(o) {
      const d = o.d, n = o.bn, horiz = n[0] === 0, off = HALF_T + 0.1;
      o.boards.forEach((b, i) => {
        b.visible = true; b.userData.fall = 0; b.userData.tip = 0;
        b.position.set(d.cx + n[0] * off, [1.75, 1.15, 0.55][i], d.cz + n[1] * off);
        if (horiz) { b.rotation.set(0, 0, b.userData.rot); } else { b.rotation.set(b.userData.rot, 0, 0); }
      });
    }
    /* ---- crawlable air vents: one in every dead-end room (a single way in), ducted to a corridor nearby ---- */
    buildVents() {
      const NRM = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
      const deg = {};
      for (const d of this.doors) {
        const n = NRM[d.side], other = this.roomAt(d.cx + n[0] * 0.7, d.cz + n[1] * 0.7);
        deg[d.room] = (deg[d.room] || 0) + 1; if (other) deg[other.id] = (deg[other.id] || 0) + 1;
      }
      const LOCKABLE = ['med', 's3', 'w2'];   // never a back way into a locked room
      const nearDoor = (x, z, m) => this.doors.some((d) => x > d.x0 - m && x < d.x1 + m && z > d.z0 - m && z < d.z1 + m);
      const spotsIn = (room) => {
        const out = [];
        for (const w of this.wallRuns) {
          if (w.kind !== 'solid' || w.b - w.a < 1.6) continue;
          for (const t of [(w.a + w.b) / 2, w.a + 0.9, w.b - 0.9]) {
            const x = w.axis === 'x' ? w.x : t, z = w.axis === 'x' ? t : w.z;
            const r = this.roomAt(x + w.nx * 0.5, z + w.nz * 0.5);
            if (!r || (room ? r !== room : r.type !== 'corr')) continue;
            if (nearDoor(x, z, 1.4) || !this.free(x + w.nx * 0.7, z + w.nz * 0.7, 0.35)) continue;
            out.push({ x, z, nx: w.nx, nz: w.nz, room: r.id, axis: w.axis });
          }
        }
        return out;
      };
      const corr = spotsIn(null);
      this.vents = [];
      for (const r of this.rooms) {
        if (['corr', 'porch', 'office', 'hall', 'food'].includes(r.type) || LOCKABLE.includes(r.id) || deg[r.id] !== 1) continue;
        const d = r.doors[0] || this.doors.find((q) => this.roomAt(q.cx, q.cz) === r);
        if (d && d.w > 4) continue;   // an open arch is no trap
        const mine = spotsIn(r).filter((v) => !this.vents.some((u) => Math.hypot(u.x - v.x, u.z - v.z) < 3));
        if (!mine.length) continue;
        const dx = d ? d.cx : (r.x0 + r.x1) / 2, dz = d ? d.cz : (r.z0 + r.z1) / 2;
        mine.sort((p, q) => Math.hypot(q.x - dx, q.z - dz) - Math.hypot(p.x - dx, p.z - dz));   // as far from the door as possible
        const A = mine[0];
        const B = corr.filter((v) => Math.hypot(v.x - A.x, v.z - A.z) > 7 && !this.vents.some((u) => Math.hypot(u.x - v.x, u.z - v.z) < 4))
          .sort((p, q) => Math.hypot(p.x - A.x, p.z - A.z) - Math.hypot(q.x - A.x, q.z - A.z))[0];
        if (!B) continue;
        const ia = this.vents.length;
        this.vents.push(Object.assign({ id: ia, to: ia + 1 }, A), Object.assign({ id: ia + 1, to: ia }, B));
      }
      // the grates: a steel frame, angled louvres and a black duct behind
      const parts = [], dark = [], unit = new THREE.BoxGeometry(1, 1, 1);
      for (const v of this.vents) {
        const ry = Math.atan2(v.nx, v.nz), W = 0.9, H = 0.56, y0 = 0.08;
        const at = (lx, ly, lz, sx, sy, sz, rx = 0) => { const m = new THREE.Matrix4().makeRotationY(ry).multiply(U.mat(lx, ly, lz, rx, 0, 0, sx, sy, sz)); m.setPosition(new THREE.Vector3(lx, ly, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).add(new THREE.Vector3(v.x, 0, v.z))); return m; };
        for (const [lx, ly, sx, sy] of [[0, y0, W + 0.1, 0.05], [0, y0 + H, W + 0.1, 0.05], [-W / 2, y0 + H / 2, 0.05, H + 0.05], [W / 2, y0 + H / 2, 0.05, H + 0.05]]) parts.push({ geo: unit, matrix: at(lx, ly, 0.02, sx, sy, 0.04) });
        for (let k = 1; k < 8; k++) parts.push({ geo: unit, matrix: at(0, y0 + (H * k) / 8, 0.02, W - 0.04, 0.012, 0.05, -0.6) });
        dark.push({ geo: unit, matrix: at(0, y0 + H / 2, 0.004, W, H, 0.004) });
        v.ry = ry;
      }
      if (parts.length) {
        const g = new THREE.Mesh(U.mergeGeos(parts, false), this.mats.vent); g.frustumCulled = false; g.matrixAutoUpdate = false; this.group.add(g);
        const k = new THREE.Mesh(U.mergeGeos(dark, false), this.mats.ventDark); k.frustumCulled = false; k.matrixAutoUpdate = false; this.group.add(k);
      }
    }
    /** where you come out of a vent: just in front of its grate, facing away from the wall */
    ventExit(v) { return { x: v.x + v.nx * 0.75, z: v.z + v.nz * 0.75, yaw: Math.atan2(v.nx, -v.nz) }; }
    /** k: 1 = the school's lights on (seen from outside: warm windows, lamps under the canopy), 0 = dark */
    setOutsideLights(k) {
      const M = this.mats;
      M.lamp.emissiveIntensity = 0.15 + k * 2.4;
      M.welcome.emissiveIntensity = 0.35 + k * 0.55;
      M.glazing.emissive.setHex(0x6a7aa0).lerp(new THREE.Color(0xffd9a0), k);
      M.glazing.emissiveIntensity = 0.55 + k * 0.3;
      M.glass.opacity = 0.22 - k * 0.04;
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
          if (o.boards) this.poseBoards(o);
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
          b.position.x += o.bn[0] * dt * 0.6; b.position.z += o.bn[1] * dt * 0.6;
          b.userData.tip = Math.min(1.5, b.userData.tip + dt * 3);
          if (o.bn[0] === 0) b.rotation.x = -o.bn[1] * b.userData.tip; else b.rotation.z = o.bn[0] * b.userData.tip;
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

    /** Like castFree, but for light: glass doesn't stop it, furniture and closed doors do. */
    castView(x, z, dx, dz, max) {
      this.viewGlass = Infinity;   // where the ray first crosses a window (the caller checks the sill height there)
      for (let d = 0.1; d <= max; d += 0.1) {
        const i = this.ci(x + dx * d), j = this.cj(z + dz * d);
        if (i < 0 || j < 0 || i >= NX || j >= NZ) return d - 0.1;
        const k = j * NX + i, f = this.flags[k];
        if ((f & GLASS) && this.viewGlass === Infinity) this.viewGlass = d;
        if ((this.cells[k] !== 1 && !(f & GLASS) && !this.inPit(x + dx * d, z + dz * d)) || (f & (FURN | DOOR))) return d - 0.1;
      }
      return max;
    }
    /** over the sunken Sports Hall floor? */
    inPit(x, z) { const s = this.sports; return !!s && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1; }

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
    path(x1, z1, x2, z2, maxNodes = 40000) {
      const s = this.nearestNav(x1, z1), g = this.nearestNav(x2, z2);
      if (!s || !g) return null;
      const N = NNX * NNZ;
      if (!this._g) { this._g = new Float32Array(N); this._from = new Int32Array(N); this._seen = new Uint32Array(N); this._closed = new Uint32Array(N); this._stamp = 0; }
      const G = this._g, from = this._from, seen = this._seen, closedA = this._closed; const stamp = ++this._stamp;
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
      while (heap.length && n < maxNodes) {
        const k = pop(); if (closedA[k] === stamp) continue; closedA[k] = stamp; n++;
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

  SchoolMap.FURN = FURN; SchoolMap.DOOR = DOOR; SchoolMap.CURT = CURT; SchoolMap.GLASS = GLASS; SchoolMap.SPORT_Y = SPORT_Y;
  LA.SchoolMap = SchoolMap;
})(window.LA);

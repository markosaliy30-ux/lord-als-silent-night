/* =====================================================================
   textures.js — every texture in the game is painted here on a <canvas>
   at load time. No image files = nothing can 404 on GitHub Pages.
   ===================================================================== */
(function (LA) {
  'use strict';
  const T = (LA.Tex = {});
  const R = Math.random;

  function cv(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  T.canvas = cv;

  function toTex(c, opts = {}) {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    if (opts.repeat) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(opts.repeat[0], opts.repeat[1]);
    }
    if (opts.nearest) { t.magFilter = THREE.NearestFilter; }
    if (opts.noMip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
    t.anisotropy = opts.aniso || 4;
    return t;
  }
  T.toTex = toTex;

  const cache = {};
  const cached = (k, fn) => cache[k] || (cache[k] = fn());

  function speckle(g, w, h, n, colorFn, size = 1.5) {
    for (let i = 0; i < n; i++) {
      g.fillStyle = colorFn();
      const s = R() * size + 0.5;
      g.fillRect(R() * w, R() * h, s, s);
    }
  }
  function rgb(r, gg, b, a = 1) {
    return `rgba(${r | 0},${gg | 0},${b | 0},${a})`;
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  T.roundRect = roundRect;

  /* ---------------- ROOM ---------------- */

  /** Generic plank wood. base: [r,g,b] */
  function planks(w, h, rows, base, vertical) {
    const c = cv(w, h), g = c.getContext('2d');
    if (vertical) { g.translate(w, 0); g.rotate(Math.PI / 2); [w, h] = [h, w]; }
    const ph = h / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * ph, v = R() * 0.3 + 0.85;
      g.fillStyle = rgb(base[0] * v, base[1] * v, base[2] * v);
      g.fillRect(0, y, w, ph);
      for (let k = 0; k < 34; k++) {
        g.strokeStyle = `rgba(15,7,3,${0.04 + R() * 0.12})`;
        g.lineWidth = 0.5 + R() * 1.6;
        g.beginPath();
        let yy = y + R() * ph;
        const amp = R() * 2.5, f = 0.005 + R() * 0.02, ph0 = R() * 6;
        g.moveTo(0, yy);
        for (let x = 0; x <= w; x += 16) g.lineTo(x, yy + Math.sin(x * f + ph0) * amp);
        g.stroke();
      }
      // knots
      if (R() < 0.6) {
        const kx = R() * w, ky = y + ph * (0.3 + R() * 0.4);
        const grd = g.createRadialGradient(kx, ky, 1, kx, ky, 9);
        grd.addColorStop(0, 'rgba(20,8,2,0.85)');
        grd.addColorStop(1, 'rgba(20,8,2,0)');
        g.fillStyle = grd;
        g.beginPath(); g.ellipse(kx, ky, 14, 6, 0, 0, Math.PI * 2); g.fill();
      }
      const seam = ((r * 197) % w) + R() * 60;
      g.fillStyle = 'rgba(8,4,2,0.9)';
      g.fillRect(seam % w, y, 2, ph);
      g.fillStyle = 'rgba(5,2,1,1)';
      g.fillRect(0, y, w, 2);
      g.fillStyle = 'rgba(255,220,180,0.05)';
      g.fillRect(0, y + 2, w, 1);
    }
    speckle(g, w, h, 1400, () => `rgba(0,0,0,${R() * 0.15})`);
    return c;
  }

  T.floorWood = () => cached('floorWood', () => toTex(planks(512, 512, 8, [74, 44, 26]), { repeat: [3, 3], aniso: 8 }));
  T.darkWood = () => cached('darkWood', () => toTex(planks(256, 256, 4, [52, 30, 18]), { repeat: [1, 1] }));
  T.walnut = () => cached('walnut', () => toTex(planks(256, 256, 3, [86, 52, 30], true), { repeat: [1, 1] }));
  T.stallWood = () => cached('stallWood', () => toTex(planks(256, 256, 5, [128, 86, 52], true), { repeat: [1, 1] }));
  T.lightWood = () => cached('lightWood', () => toTex(planks(256, 256, 4, [150, 104, 62]), { repeat: [1, 1] }));

  /** Faded regal damask wallpaper with water stains. */
  T.wallpaper = () => cached('wallpaper', () => {
    const w = 512, h = 512, c = cv(w, h), g = c.getContext('2d');
    g.fillStyle = '#23302a'; g.fillRect(0, 0, w, h);
    // stripes
    for (let x = 0; x < w; x += 64) {
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x, 0, 6, h);
      g.fillStyle = 'rgba(200,170,90,0.05)'; g.fillRect(x + 30, 0, 2, h);
    }
    // damask motif
    const motif = (cx, cy, s) => {
      g.save(); g.translate(cx, cy); g.scale(s, s);
      g.fillStyle = 'rgba(150,130,70,0.16)';
      g.beginPath();
      g.moveTo(0, -40);
      g.bezierCurveTo(18, -26, 26, -6, 8, 6);
      g.bezierCurveTo(24, 10, 26, 30, 0, 44);
      g.bezierCurveTo(-26, 30, -24, 10, -8, 6);
      g.bezierCurveTo(-26, -6, -18, -26, 0, -40);
      g.fill();
      g.strokeStyle = 'rgba(170,150,80,0.12)'; g.lineWidth = 2;
      for (const sx of [-1, 1]) {
        g.beginPath(); g.moveTo(0, 0);
        g.bezierCurveTo(sx * 30, -20, sx * 40, 10, sx * 20, 22);
        g.stroke();
        g.beginPath(); g.arc(sx * 22, -18, 5, 0, Math.PI * 2); g.stroke();
      }
      g.restore();
    };
    for (let y = 0; y < 3; y++) for (let x = 0; x < 5; x++) {
      motif(x * 128 + (y % 2) * 64, y * 200 + 50, 0.9);
    }
    // stains
    for (let i = 0; i < 10; i++) {
      const x = R() * w, y = R() * h, r = 20 + R() * 70;
      const grd = g.createRadialGradient(x, y, r * 0.2, x, y, r);
      grd.addColorStop(0, 'rgba(40,30,10,0.18)');
      grd.addColorStop(0.8, 'rgba(60,45,15,0.12)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    speckle(g, w, h, 4000, () => `rgba(0,0,0,${R() * 0.2})`);
    return toTex(c, { repeat: [3, 1.2] });
  });

  /** Wainscoting panels. */
  T.wainscot = () => cached('wainscot', () => {
    const w = 512, h = 256, c = cv(w, h), g = c.getContext('2d');
    g.drawImage(planks(w, h, 2, [60, 34, 20], true), 0, 0);
    for (let i = 0; i < 2; i++) {
      const x = 24 + i * 256, y = 34, pw = 208, ph = 180;
      g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 8; g.strokeRect(x, y, pw, ph);
      g.strokeStyle = 'rgba(255,210,160,0.08)'; g.lineWidth = 3; g.strokeRect(x + 8, y + 8, pw - 16, ph - 16);
    }
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, 0, w, 10);
    g.fillStyle = 'rgba(190,150,70,0.25)'; g.fillRect(0, 10, w, 3);
    return toTex(c, { repeat: [3, 1] });
  });

  T.ceiling = () => cached('ceiling', () => {
    const c = cv(256, 256), g = c.getContext('2d');
    g.fillStyle = '#1b1714'; g.fillRect(0, 0, 256, 256);
    speckle(g, 256, 256, 3000, () => `rgba(${R() * 60},${R() * 50},${R() * 40},0.25)`, 2);
    return toTex(c, { repeat: [3, 3] });
  });

  /** Heavy 4-panel door. */
  T.door = () => cached('door', () => {
    const w = 256, h = 512, c = cv(w, h), g = c.getContext('2d');
    g.drawImage(planks(w, h, 3, [70, 38, 20], true), 0, 0);
    const panel = (x, y, pw, ph) => {
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y, pw, ph);
      g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 6; g.strokeRect(x, y, pw, ph);
      g.strokeStyle = 'rgba(255,200,150,0.1)'; g.lineWidth = 2; g.strokeRect(x + 8, y + 8, pw - 16, ph - 16);
    };
    panel(26, 30, 90, 200); panel(140, 30, 90, 200);
    panel(26, 270, 90, 210); panel(140, 270, 90, 210);
    // scratch marks near the bottom (foreshadowing!)
    g.strokeStyle = 'rgba(230,200,170,0.35)'; g.lineWidth = 1.5;
    for (let s = 0; s < 4; s++) {
      for (let k = 0; k < 4; k++) {
        const x = 70 + s * 34 + k * 5, y = 440 + R() * 10;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6, y + 40 + R() * 20); g.stroke();
      }
    }
    return toTex(c);
  });

  T.velvet = (hex = '#7a0f1e') => cached('velvet' + hex, () => {
    const c = cv(256, 256), g = c.getContext('2d');
    g.fillStyle = hex; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 26; i++) {
      const x = R() * 256;
      const grd = g.createLinearGradient(x - 20, 0, x + 20, 0);
      grd.addColorStop(0, 'rgba(0,0,0,0)');
      grd.addColorStop(0.5, R() < 0.5 ? 'rgba(0,0,0,0.25)' : 'rgba(255,120,140,0.10)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(x - 20, 0, 40, 256);
    }
    speckle(g, 256, 256, 5000, () => `rgba(0,0,0,${R() * 0.25})`, 1);
    return toTex(c, { repeat: [1, 1] });
  });

  /** Ermine fur: white with little black tail tips. */
  T.ermine = () => cached('ermine', () => {
    const c = cv(256, 128), g = c.getContext('2d');
    g.fillStyle = '#f1ece2'; g.fillRect(0, 0, 256, 128);
    speckle(g, 256, 128, 3000, () => `rgba(180,170,150,${R() * 0.4})`, 2);
    g.fillStyle = '#111';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
      const px = x * 32 + (y % 2) * 16 + 8, py = y * 32 + 10;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + 4, py + 12); g.lineTo(px - 4, py + 12); g.closePath(); g.fill();
    }
    return toTex(c, { repeat: [3, 1] });
  });

  T.rug = () => cached('rug', () => {
    const w = 512, h = 384, c = cv(w, h), g = c.getContext('2d');
    g.fillStyle = '#5a0d12'; g.fillRect(0, 0, w, h);
    const border = (inset, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.strokeRect(inset, inset, w - inset * 2, h - inset * 2); };
    border(10, '#1d1430', 16); border(30, '#b88a3a', 4); border(44, '#1d1430', 10); border(60, '#8a5a2a', 2);
    g.save(); g.translate(w / 2, h / 2);
    for (let r = 4; r > 0; r--) {
      g.fillStyle = ['#2a1838', '#a8782e', '#3b0a10', '#c9a050'][r - 1];
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2, rr = (i % 2 ? 0.7 : 1) * r * 28;
        g.lineTo(Math.cos(a) * rr * 1.5, Math.sin(a) * rr);
      }
      g.closePath(); g.fill();
    }
    g.restore();
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(${150 + R() * 80},${100 + R() * 60},40,0.25)`;
      const x = 80 + R() * (w - 160), y = 80 + R() * (h - 160);
      g.fillRect(x, y, 6, 6);
    }
    speckle(g, w, h, 6000, () => `rgba(0,0,0,${R() * 0.3})`);
    return toTex(c);
  });

  /** Oil portrait of Lord Al himself. */
  T.portrait = () => cached('portrait', () => {
    const w = 256, h = 320, c = cv(w, h), g = c.getContext('2d');
    const bg = g.createRadialGradient(128, 140, 10, 128, 160, 200);
    bg.addColorStop(0, '#3b2d1c'); bg.addColorStop(1, '#0d0906');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // robe
    g.fillStyle = '#6d0f1a';
    g.beginPath(); g.moveTo(30, 320); g.quadraticCurveTo(50, 200, 128, 195); g.quadraticCurveTo(206, 200, 226, 320); g.fill();
    g.fillStyle = '#eee6d6'; g.beginPath(); g.ellipse(128, 205, 70, 22, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#111'; for (let i = 0; i < 9; i++) g.fillRect(70 + i * 14, 200 + (i % 2) * 6, 3, 7);
    // face
    g.fillStyle = '#e2b79a'; g.beginPath(); g.ellipse(128, 140, 46, 56, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#c98c74'; g.beginPath(); g.ellipse(128, 150, 13, 20, 0, 0, Math.PI * 2); g.fill(); // nose
    g.fillStyle = '#4a2a14'; // moustache
    g.beginPath(); g.moveTo(128, 170); g.quadraticCurveTo(95, 160, 80, 178); g.quadraticCurveTo(105, 178, 128, 176);
    g.quadraticCurveTo(151, 178, 176, 178); g.quadraticCurveTo(161, 160, 128, 170); g.fill();
    g.fillStyle = '#1a1208'; g.beginPath(); g.arc(110, 128, 4, 0, 7); g.arc(146, 128, 4, 0, 7); g.fill();
    g.strokeStyle = '#3a2410'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(98, 116); g.lineTo(118, 112); g.moveTo(138, 112); g.lineTo(158, 116); g.stroke();
    // crown
    g.fillStyle = '#d4a63a';
    g.beginPath(); g.moveTo(88, 92); g.lineTo(92, 56); g.lineTo(108, 78); g.lineTo(128, 48); g.lineTo(148, 78); g.lineTo(164, 56); g.lineTo(168, 92); g.closePath(); g.fill();
    g.fillStyle = '#b0121e'; g.beginPath(); g.arc(128, 80, 6, 0, 7); g.fill();
    // varnish crackle
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 0.6;
    for (let i = 0; i < 70; i++) { g.beginPath(); let x = R() * w, y = R() * h; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += R() * 20 - 10; y += R() * 20 - 10; g.lineTo(x, y); } g.stroke(); }
    g.fillStyle = 'rgba(255,220,150,0.08)'; g.fillRect(0, 0, w, h);
    return toTex(c);
  });

  /** WANTED poster of the mouse — a diegetic hint! */
  T.wanted = () => cached('wanted', () => {
    const w = 256, h = 340, c = cv(w, h), g = c.getContext('2d');
    g.fillStyle = '#d8c7a0'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 2500, () => `rgba(110,80,40,${R() * 0.25})`, 3);
    g.fillStyle = '#2a1608'; g.textAlign = 'center';
    g.font = 'bold 54px Georgia, serif'; g.fillText('WANTED', 128, 62);
    // mouse mugshot
    g.fillStyle = '#3d3a3f';
    g.beginPath(); g.arc(78, 112, 30, 0, 7); g.arc(178, 112, 30, 0, 7); g.fill();
    g.fillStyle = '#c98b96'; g.beginPath(); g.arc(78, 112, 17, 0, 7); g.arc(178, 112, 17, 0, 7); g.fill();
    g.fillStyle = '#4a464c'; g.beginPath(); g.ellipse(128, 160, 58, 52, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(80, 170); g.quadraticCurveTo(128, 260, 176, 170); g.fill();
    g.fillStyle = '#b3121b'; g.beginPath(); g.arc(106, 150, 9, 0, 7); g.arc(150, 150, 9, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.fillRect(104, 146, 3, 3); g.fillRect(148, 146, 3, 3);
    g.fillStyle = '#e98a9a'; g.beginPath(); g.arc(128, 214, 8, 0, 7); g.fill();
    g.fillStyle = '#f3e7b0'; g.fillRect(118, 222, 9, 14); g.fillRect(129, 222, 9, 14);
    g.strokeStyle = '#222'; g.lineWidth = 1.5;
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(128 + s * 14, 212 + k * 4); g.lineTo(128 + s * 70, 200 + k * 10); g.stroke(); }
    g.fillStyle = '#2a1608';
    g.font = 'bold 20px Georgia, serif'; g.fillText('"THE MOUSE"', 128, 268);
    g.font = 'italic 13px Georgia, serif';
    g.fillText('Do NOT engage. Do NOT be seen.', 128, 292);
    g.fillText('If it comes: lights OFF, telly OFF.', 128, 310);
    g.font = 'bold 13px Georgia, serif'; g.fillText('REWARD: ONE (1) CHEESE', 128, 330);
    return toTex(c);
  });

  T.consoleLabel = () => cached('consoleLabel', () => {
    const c = cv(512, 128), g = c.getContext('2d');
    g.fillStyle = '#1b1220'; g.fillRect(0, 0, 512, 128);
    g.fillStyle = '#c9a24a'; g.font = 'bold 34px Georgia, serif'; g.textAlign = 'center';
    g.fillText('ROYAL', 256, 52);
    g.font = '22px Georgia, serif'; g.fillText('ENTERTAINMENT  SYSTEM', 256, 90);
    g.strokeStyle = '#c9a24a'; g.lineWidth = 3; g.strokeRect(10, 10, 492, 108);
    return toTex(c);
  });

  T.cartridge = () => cached('cartridge', () => {
    const c = cv(256, 128), g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 256, 128); grd.addColorStop(0, '#b3121b'); grd.addColorStop(1, '#0b5d2a');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#fff'; g.font = 'bold 30px Impact, Arial Black, sans-serif'; g.textAlign = 'center';
    g.fillText('CANDY CANE', 128, 56); g.fillText('CARNAGE', 128, 96);
    return toTex(c);
  });

  /** Mouse fur. */
  T.fur = () => cached('fur', () => {
    const c = cv(256, 256), g = c.getContext('2d');
    g.fillStyle = '#3a3438'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const x = R() * 256, y = R() * 256, l = 4 + R() * 9, a = Math.PI / 2 + (R() - 0.5) * 0.6;
      g.strokeStyle = R() < 0.5 ? `rgba(15,12,14,${0.3 + R() * 0.4})` : `rgba(120,110,115,${0.15 + R() * 0.3})`;
      g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    return toTex(c, { repeat: [2, 2] });
  });

  /** Soft radial dot used for glows, particles, dust. */
  T.softDot = () => cached('softDot', () => {
    const c = cv(64, 64), g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    return toTex(c, { linear: true });
  });

  T.sparkle = () => cached('sparkle', () => {
    const c = cv(64, 64), g = c.getContext('2d');
    g.translate(32, 32);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, 30);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 4); g.fillRect(-30, -2.5, 60, 5); }
    g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fill();
    return toTex(c, { linear: true });
  });

  /** Door-gap light spill on the floor (bright at the door, fading into the room). */
  T.spill = () => cached('spill', () => {
    const c = cv(128, 256), g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, 'rgba(255,215,130,0.95)');
    grd.addColorStop(0.12, 'rgba(255,200,110,0.55)');
    grd.addColorStop(0.5, 'rgba(255,180,90,0.16)');
    grd.addColorStop(1, 'rgba(255,170,80,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 256);
    // soft side falloff
    const side = g.createLinearGradient(0, 0, 128, 0);
    side.addColorStop(0, 'rgba(0,0,0,1)'); side.addColorStop(0.15, 'rgba(0,0,0,0)');
    side.addColorStop(0.85, 'rgba(0,0,0,0)'); side.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = side; g.fillRect(0, 0, 128, 256);
    return toTex(c);
  });

  /** Moonlit window view. */
  T.windowView = () => cached('windowView', () => {
    const c = cv(256, 256), g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, '#0b1430'); grd.addColorStop(1, '#2a3550');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(230,235,255,0.95)'; g.beginPath(); g.arc(180, 60, 20, 0, 7); g.fill();
    g.fillStyle = '#0b1430'; g.beginPath(); g.arc(171, 54, 18, 0, 7); g.fill();
    for (let i = 0; i < 80; i++) { g.fillStyle = `rgba(255,255,255,${R() * 0.8})`; g.fillRect(R() * 256, R() * 160, 1.2, 1.2); }
    g.fillStyle = '#0a0f1c';
    for (let i = 0; i < 9; i++) { const x = i * 32 + R() * 10; g.beginPath(); g.moveTo(x - 20, 256); g.lineTo(x, 150 + R() * 40); g.lineTo(x + 20, 256); g.fill(); }
    g.fillStyle = '#c8d2e8'; g.fillRect(0, 236, 256, 20);
    return toTex(c);
  });

  /* ---------------- MARKET ---------------- */

  T.snow = () => cached('snow', () => {
    const c = cv(512, 512), g = c.getContext('2d');
    g.fillStyle = '#c9d3e6'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 120; i++) {
      const x = R() * 512, y = R() * 512, r = 10 + R() * 60;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, R() < 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(150,165,200,0.25)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // footprints
    for (let i = 0; i < 40; i++) {
      const x = R() * 512, y = R() * 512;
      g.fillStyle = 'rgba(110,125,160,0.25)';
      g.beginPath(); g.ellipse(x, y, 4, 8, R() * 3, 0, 7); g.fill();
    }
    speckle(g, 512, 512, 3000, () => `rgba(255,255,255,${R()})`, 1.2);
    return toTex(c, { repeat: [14, 14], aniso: 8 });
  });

  T.cobble = () => cached('cobble', () => {
    const c = cv(256, 256), g = c.getContext('2d');
    g.fillStyle = '#c4cbd8'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const px = x * 32 + (y % 2) * 16 + R() * 4, py = y * 32 + R() * 4;
      const v = 70 + R() * 40;
      g.fillStyle = rgb(v, v + 5, v + 15);
      roundRect(g, px + 2, py + 2, 26, 26, 8); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.5)'; roundRect(g, px + 4, py + 2, 18, 6, 3); g.fill();
    }
    speckle(g, 256, 256, 1500, () => `rgba(255,255,255,${R() * 0.6})`);
    return toTex(c, { repeat: [1, 1] });
  });

  T.stripes = (a, b) => cached('stripes' + a + b, () => {
    const c = cv(256, 256), g = c.getContext('2d');
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect(i * 32, 0, 32, 256); }
    for (let i = 0; i < 8; i++) { // scalloped trim
      g.fillStyle = i % 2 ? b : a;
      g.beginPath(); g.arc(i * 32 + 16, 250, 16, 0, Math.PI); g.fill();
    }
    g.fillStyle = 'rgba(0,0,0,0.12)';
    for (let y = 0; y < 256; y += 4) g.fillRect(0, y, 256, 1);
    return toTex(c);
  });

  T.candy = () => cached('candy', () => {
    const c = cv(128, 128), g = c.getContext('2d');
    g.fillStyle = '#fff6f2'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#d0102a';
    for (let i = -2; i < 6; i++) {
      g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 14, 0); g.lineTo(i * 32 + 14 + 128, 128); g.lineTo(i * 32 + 128, 128); g.fill();
    }
    g.fillStyle = '#1d8f3a';
    for (let i = -2; i < 6; i++) {
      g.beginPath(); g.moveTo(i * 32 + 18, 0); g.lineTo(i * 32 + 21, 0); g.lineTo(i * 32 + 21 + 128, 128); g.lineTo(i * 32 + 18 + 128, 128); g.fill();
    }
    return toTex(c, { repeat: [1, 3] });
  });

  T.peppermint = () => cached('peppermint', () => {
    const c = cv(128, 128), g = c.getContext('2d');
    g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 64, 0, 7); g.fill();
    g.fillStyle = '#d0102a';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.beginPath(); g.moveTo(64, 64);
      g.quadraticCurveTo(64 + Math.cos(a + 0.6) * 50, 64 + Math.sin(a + 0.6) * 50, 64 + Math.cos(a + 0.35) * 64, 64 + Math.sin(a + 0.35) * 64);
      g.arc(64, 64, 64, a + 0.35, a + 0.7);
      g.quadraticCurveTo(64 + Math.cos(a + 0.9) * 40, 64 + Math.sin(a + 0.9) * 40, 64, 64);
      g.fill();
    }
    return toTex(c);
  });

  /** All stall signs in one atlas → one draw call. Returns {tex, rects[]} */
  T.signAtlas = (names) => cached('signAtlas', () => {
    const cols = 2, rows = Math.ceil(names.length / cols);
    const cw = 512, ch = 128, c = cv(cw * cols, ch * rows), g = c.getContext('2d');
    const rects = [];
    names.forEach((n, i) => {
      const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
      g.fillStyle = '#3a2412'; g.fillRect(x, y, cw, ch);
      g.drawImage(planks(cw, ch, 2, [90, 56, 30]), x, y);
      g.strokeStyle = '#d9b25a'; g.lineWidth = 8; g.strokeRect(x + 6, y + 6, cw - 12, ch - 12);
      g.fillStyle = '#ffe3a0'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'bold 58px Georgia, "Times New Roman", serif';
      g.shadowColor = 'rgba(0,0,0,0.8)'; g.shadowBlur = 6;
      g.fillText(n, x + cw / 2, y + ch / 2 + 4, cw - 40);
      g.shadowBlur = 0;
      // canvas y goes down, uv v goes up
      rects.push([x / c.width, 1 - (y + ch) / c.height, cw / c.width, ch / c.height]);
    });
    return { tex: toTex(c), rects };
  });

  T.exitSign = (open) => cached('exitSign' + open, () => {
    const c = cv(512, 160), g = c.getContext('2d');
    g.fillStyle = open ? '#0b3d1c' : '#3d0b0b'; g.fillRect(0, 0, 512, 160);
    g.strokeStyle = '#f0d080'; g.lineWidth = 10; g.strokeRect(8, 8, 496, 144);
    g.fillStyle = open ? '#7dff9a' : '#ff6b6b'; g.font = 'bold 92px Impact, "Arial Black", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = g.fillStyle; g.shadowBlur = 20;
    g.fillText(open ? 'EXIT  ➜' : 'LOCKED', 256, 84);
    return toTex(c);
  });

  /* ---- Christmas-tree NPC faces ----
     Six personalities. Eyes are real 3D spheres (they track you…),
     the canvas holds brows, cheeks, nose and mouth. */
  T.FACE_VARIANTS = [
    { name: 'Grinning Greg', body: 0x1f6b35, eye: 0.11, eyeGap: 0.17, pitch: 1.0 },
    { name: 'Mournful Mabel', body: 0x2a6f52, eye: 0.1, eyeGap: 0.16, pitch: 1.35 },
    { name: 'Salesman Sal', body: 0x255f2c, eye: 0.085, eyeGap: 0.15, pitch: 0.85 },
    { name: 'Starey Steve', body: 0x1c5a3c, eye: 0.15, eyeGap: 0.2, pitch: 0.7 },
    { name: 'Cheery Cheryl', body: 0x2f7a3a, eye: 0.1, eyeGap: 0.16, pitch: 1.6 },
    { name: 'Uncle Fir', body: 0x1a4f2e, eye: 0.09, eyeGap: 0.17, pitch: 0.6 },
  ];

  T.treeFace = (v, open) => cached('face' + v + open, () => {
    const s = 256, c = cv(s, s), g = c.getContext('2d');
    g.lineCap = 'round'; g.lineJoin = 'round';
    const cx = 128;
    const mouthY = 168;
    const blush = (x, y, col) => {
      const grd = g.createRadialGradient(x, y, 0, x, y, 22);
      grd.addColorStop(0, col); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, 22, 0, 7); g.fill();
    };
    const brows = (lift, tilt, thick = 9, col = '#1a120c') => {
      g.strokeStyle = col; g.lineWidth = thick;
      g.beginPath(); g.moveTo(cx - 62, 64 - lift + tilt); g.quadraticCurveTo(cx - 44, 52 - lift, cx - 24, 62 - lift - tilt); g.stroke();
      g.beginPath(); g.moveTo(cx + 62, 64 - lift + tilt); g.quadraticCurveTo(cx + 44, 52 - lift, cx + 24, 62 - lift - tilt); g.stroke();
    };
    const teeth = (x0, x1, y0, y1, n) => {
      g.fillStyle = '#fff8e6';
      const w = (x1 - x0) / n;
      for (let i = 0; i < n; i++) { g.fillRect(x0 + i * w + 1, y0, w - 2, y1 - y0); }
    };
    const mouthFill = '#2a0508';
    switch (v) {
      case 0: { // Grinning Greg: enormous toothy grin
        brows(6, -4);
        g.fillStyle = mouthFill;
        g.beginPath(); g.moveTo(cx - 70, mouthY - 16);
        g.quadraticCurveTo(cx, mouthY + (open ? 78 : 50), cx + 70, mouthY - 16);
        g.quadraticCurveTo(cx, mouthY + (open ? 14 : 6), cx - 70, mouthY - 16); g.fill();
        g.save(); g.clip();
        teeth(cx - 70, cx + 70, mouthY - 16, mouthY + 6, 9);
        if (open) { g.fillStyle = '#b8323e'; g.beginPath(); g.ellipse(cx, mouthY + 52, 26, 12, 0, 0, 7); g.fill(); }
        g.restore();
        blush(cx - 74, 140, 'rgba(255,90,110,0.55)'); blush(cx + 74, 140, 'rgba(255,90,110,0.55)');
        break;
      }
      case 1: { // Mournful Mabel: droopy sad mouth, tear streaks
        brows(-4, 10, 7);
        g.strokeStyle = 'rgba(140,200,255,0.8)'; g.lineWidth = 6;
        g.beginPath(); g.moveTo(cx - 44, 100); g.lineTo(cx - 48, 150); g.moveTo(cx + 44, 100); g.lineTo(cx + 46, 140); g.stroke();
        g.fillStyle = mouthFill;
        if (open) { g.beginPath(); g.ellipse(cx, mouthY + 10, 22, 30, 0, 0, 7); g.fill(); }
        else { g.strokeStyle = mouthFill; g.lineWidth = 9; g.beginPath(); g.moveTo(cx - 36, mouthY + 14); g.quadraticCurveTo(cx, mouthY - 20, cx + 36, mouthY + 14); g.stroke(); }
        break;
      }
      case 2: { // Salesman Sal: smirk + moustache
        brows(14, -8);
        g.fillStyle = mouthFill;
        if (open) { g.beginPath(); g.moveTo(cx - 40, mouthY); g.quadraticCurveTo(cx, mouthY + 50, cx + 50, mouthY - 10); g.quadraticCurveTo(cx, mouthY + 6, cx - 40, mouthY); g.fill(); teeth(cx - 20, cx + 30, mouthY - 2, mouthY + 8, 5); }
        else { g.strokeStyle = mouthFill; g.lineWidth = 8; g.beginPath(); g.moveTo(cx - 36, mouthY + 4); g.quadraticCurveTo(cx + 10, mouthY + 22, cx + 46, mouthY - 12); g.stroke(); }
        g.fillStyle = '#3b230f';
        g.beginPath(); g.moveTo(cx, mouthY - 22); g.bezierCurveTo(cx - 30, mouthY - 40, cx - 60, mouthY - 10, cx - 70, mouthY - 30); g.bezierCurveTo(cx - 50, mouthY - 4, cx - 20, mouthY - 10, cx, mouthY - 12);
        g.bezierCurveTo(cx + 20, mouthY - 10, cx + 50, mouthY - 4, cx + 70, mouthY - 30); g.bezierCurveTo(cx + 60, mouthY - 10, cx + 30, mouthY - 40, cx, mouthY - 22); g.fill();
        break;
      }
      case 3: { // Starey Steve: flat line mouth, no brows, just… staring
        g.strokeStyle = mouthFill; g.lineWidth = 7;
        if (open) { g.fillStyle = mouthFill; g.fillRect(cx - 40, mouthY - 6, 80, 22); teeth(cx - 40, cx + 40, mouthY - 6, mouthY + 2, 8); }
        else { g.beginPath(); g.moveTo(cx - 40, mouthY); g.lineTo(cx + 40, mouthY); g.stroke(); }
        g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 4;
        g.beginPath(); g.arc(cx - 50, 92, 40, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
        g.beginPath(); g.arc(cx + 50, 92, 40, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
        break;
      }
      case 4: { // Cheery Cheryl: lipstick, lashes, rosy cheeks
        blush(cx - 70, 136, 'rgba(255,80,120,0.7)'); blush(cx + 70, 136, 'rgba(255,80,120,0.7)');
        g.strokeStyle = '#120a08'; g.lineWidth = 4;
        for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(cx + sx * (30 + k * 10), 70); g.lineTo(cx + sx * (30 + k * 12), 52 - k * 2); g.stroke(); }
        g.fillStyle = '#d0103a';
        g.beginPath(); g.ellipse(cx, mouthY + 4, 40, open ? 32 : 14, 0, 0, 7); g.fill();
        g.fillStyle = open ? mouthFill : '#8a0a26';
        g.beginPath(); g.ellipse(cx, mouthY + 4, 30, open ? 22 : 3, 0, 0, 7); g.fill();
        if (open) teeth(cx - 26, cx + 26, mouthY - 14, mouthY - 4, 6);
        break;
      }
      default: { // Uncle Fir: bushy brows, tinsel beard
        brows(2, 4, 14, '#ddd');
        g.fillStyle = mouthFill;
        g.beginPath(); g.ellipse(cx, mouthY, 28, open ? 24 : 8, 0, 0, 7); g.fill();
        g.strokeStyle = '#e8e8f0'; g.lineWidth = 3;
        for (let i = 0; i < 26; i++) {
          const x = cx - 70 + i * 5.6;
          g.beginPath(); g.moveTo(x, mouthY + 20 + (open ? 14 : 0)); g.lineTo(x + (R() - 0.5) * 10, 250); g.stroke();
        }
        g.strokeStyle = '#c9a24a'; g.lineWidth = 3; g.beginPath(); g.arc(cx + 48, 96, 36, 0, 7); g.stroke();
        break;
      }
    }
    // little berry nose for everyone except Steve
    if (v !== 3) {
      g.fillStyle = v === 2 ? '#c46a3a' : '#c0182a';
      g.beginPath(); g.arc(cx, 132, 11, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(cx - 3, 128, 3, 0, 7); g.fill();
    }
    return toTex(c);
  });

  /** The Elder Tree in the town square. Bigger, older, worse. */
  T.elderFace = () => cached('elderFace', () => {
    const s = 512, c = cv(s, s), g = c.getContext('2d');
    g.lineCap = 'round';
    g.strokeStyle = '#120a05'; g.lineWidth = 22;
    g.beginPath(); g.moveTo(110, 150); g.lineTo(220, 190); g.moveTo(402, 150); g.lineTo(292, 190); g.stroke();
    g.fillStyle = '#0d0303';
    g.beginPath(); g.moveTo(120, 330); g.quadraticCurveTo(256, 470, 392, 330); g.quadraticCurveTo(256, 380, 120, 330); g.fill();
    g.fillStyle = '#f6edd0';
    for (let i = 0; i < 9; i++) { const x = 150 + i * 26; g.beginPath(); g.moveTo(x, 350); g.lineTo(x + 12, 385 + (i % 2) * 14); g.lineTo(x + 24, 352); g.fill(); }
    g.fillStyle = '#8a1220'; g.beginPath(); g.arc(256, 268, 22, 0, 7); g.fill();
    return toTex(c);
  });

  /** Speech-bubble canvas (cached per line). */
  T.bubble = (text, style = 'tree') => cached('bub' + style + text, () => {
    const font = style === 'tree'
      ? 'bold 34px "Comic Sans MS", "Comic Neue", "Chalkboard SE", "Trebuchet MS", sans-serif'
      : 'bold 30px Georgia, serif';
    const mc = cv(8, 8).getContext('2d'); mc.font = font;
    // word-wrap to ~460px
    const words = text.split(' '), lines = []; let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (mc.measureText(t).width > 440 && cur) { lines.push(cur); cur = w; } else cur = t;
    }
    lines.push(cur);
    const lw = Math.max(...lines.map((l) => mc.measureText(l).width));
    const W = Math.ceil(lw + 56), lh = 40, H = lines.length * lh + 48;
    const c = cv(W, H), g = c.getContext('2d');
    g.font = font;
    const fill = style === 'tree' ? '#fffdf4' : 'rgba(20,10,5,0.85)';
    g.fillStyle = fill; g.strokeStyle = style === 'tree' ? '#1b2a14' : '#d9b25a'; g.lineWidth = 5;
    roundRect(g, 4, 4, W - 8, H - 28, 22); g.fill(); g.stroke();
    // tail
    g.beginPath(); g.moveTo(W / 2 - 16, H - 26); g.lineTo(W / 2, H - 4); g.lineTo(W / 2 + 14, H - 26); g.closePath();
    g.fill(); g.stroke();
    g.fillStyle = fill; g.fillRect(W / 2 - 13, H - 30, 25, 8);
    g.fillStyle = style === 'tree' ? '#1d1208' : '#ffe9b0';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((l, i) => g.fillText(l, W / 2, 4 + 22 + i * lh + 4));
    const t = toTex(c, { noMip: true });
    return { tex: t, aspect: W / H, w: W, h: H };
  });

  /** Frost + pine needles creeping in from the telly's bezel (the Skinwalker is coming). */
  T.frostBezel = () => cached('frostBezel', () => {
    const W = 640, H = 512, c = cv(W, H), g = c.getContext('2d');
    // how far from the nearest edge (0 at the rim → 1 deep inside the screen)
    const inset = (x, y) => Math.min(x, W - x, y, H - y) / (H * 0.5);
    g.lineCap = 'round';
    // feathery frost crystals: little branching strokes, thickest at the rim
    for (let i = 0; i < 2600; i++) {
      const x = R() * W, y = R() * H, d = inset(x, y);
      if (R() > Math.pow(1 - d, 6) * 1.4) continue;
      const a = R() * Math.PI * 2, len = 6 + R() * 22 * (1 - d);
      g.strokeStyle = `rgba(${215 + R() * 40},${235 + R() * 20},255,${0.25 + R() * 0.5})`;
      g.lineWidth = 0.8 + R() * 1.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
      for (const s of [-1, 1]) {
        const bx = x + Math.cos(a) * len * 0.5, by = y + Math.sin(a) * len * 0.5;
        g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + Math.cos(a + s * 0.7) * len * 0.4, by + Math.sin(a + s * 0.7) * len * 0.4); g.stroke();
      }
    }
    // pine twigs reaching in from the corners and edges
    const twig = (x, y, a, len) => {
      g.strokeStyle = '#3a2614'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y);
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len; g.lineTo(ex, ey); g.stroke();
      for (let k = 0; k < len; k += 4) {
        const px = x + Math.cos(a) * k, py = y + Math.sin(a) * k;
        for (const s of [-1, 1]) {
          g.strokeStyle = `rgba(${20 + R() * 25},${70 + R() * 50},${35 + R() * 25},0.95)`; g.lineWidth = 2;
          const na = a + s * (0.9 + R() * 0.4), nl = 10 + R() * 8;
          g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(na) * nl, py + Math.sin(na) * nl); g.stroke();
        }
      }
    };
    for (const [x, y, a] of [[0, 0, 0.7], [W, 0, Math.PI - 0.7], [0, H, -0.7], [W, H, Math.PI + 0.7]]) {
      for (let k = 0; k < 3; k++) twig(x, y, a + (R() - 0.5) * 0.7, 70 + R() * 70);
    }
    for (let k = 0; k < 10; k++) {
      const side = k % 4, t = R();
      const [x, y, a] = side === 0 ? [t * W, 0, Math.PI / 2] : side === 1 ? [t * W, H, -Math.PI / 2] : side === 2 ? [0, t * H, 0] : [W, t * H, Math.PI];
      twig(x, y, a + (R() - 0.5) * 0.8, 30 + R() * 50);
    }
    // icy rim glaze
    const grd = g.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, W * 0.62);
    grd.addColorStop(0, 'rgba(200,230,255,0)'); grd.addColorStop(1, 'rgba(210,235,255,0.55)');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    return toTex(c, { noMip: true });
  });

  /* ---------------- HOSPITAL ---------------- */
  T.tiles = () => cached('tiles', () => {
    const c = cv(256, 256), g = c.getContext('2d');
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 ? '#a8b8a4' : '#d6dccb'; g.fillRect(x * 32, y * 32, 32, 32);
    }
    g.strokeStyle = 'rgba(40,50,40,0.6)'; g.lineWidth = 1.5;
    for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, 256); g.moveTo(0, i * 32); g.lineTo(256, i * 32); g.stroke(); }
    speckle(g, 256, 256, 2500, () => `rgba(60,50,30,${R() * 0.25})`, 2);
    return toTex(c, { repeat: [5, 5] });
  });

  T.hospitalWall = () => cached('hwall', () => {
    const c = cv(256, 256), g = c.getContext('2d');
    g.fillStyle = '#7f9481'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#56685a'; g.fillRect(0, 170, 256, 86);
    g.fillStyle = '#3a473d'; g.fillRect(0, 166, 256, 5);
    for (let i = 0; i < 14; i++) {
      const x = R() * 256, y = R() * 256, r = 10 + R() * 40;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(70,60,30,0.25)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    speckle(g, 256, 256, 2500, () => `rgba(0,0,0,${R() * 0.2})`);
    return toTex(c, { repeat: [3, 1] });
  });

  T.balloon = () => cached('balloon', () => {
    const c = cv(256, 256), g = c.getContext('2d');
    g.fillStyle = '#e0c84a'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#8a1a6a'; g.font = 'bold 40px "Comic Sans MS", "Trebuchet MS", sans-serif'; g.textAlign = 'center';
    g.fillText('GET WELL', 128, 110); g.fillText('SOON!', 128, 160);
    return toTex(c);
  });

  /** Film-grain tile used by the CSS overlay (data URL). */
  T.grainDataURL = () => {
    const c = cv(256, 256), g = c.getContext('2d');
    const img = g.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = (R() * 255) | 0;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  };
})(window.LA);

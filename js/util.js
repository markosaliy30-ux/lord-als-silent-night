/* =====================================================================
   Lord Al's Silent Night — util.js
   Shared helpers: math, easing, geometry batching, settings storage,
   quality presets. Everything hangs off the global `LA` namespace so the
   game runs as plain <script> files (works from file:// AND GitHub Pages).
   NOTE: `THREE` is injected onto window by the loader in index.html, so
   no file touches THREE at top level — only inside functions.
   ===================================================================== */
window.LA = window.LA || {};
(function (LA) {
  'use strict';
  const U = (LA.U = {});

  /* ---------- Math ---------- */
  U.rand = (a = 0, b = 1) => a + Math.random() * (b - a);
  U.randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
  U.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  U.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.invLerp = (a, b, v) => U.clamp((v - a) / (b - a), 0, 1);
  /** Frame-rate independent exponential smoothing. */
  U.damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
  U.dampAngle = (a, b, lambda, dt) => {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * (1 - Math.exp(-lambda * dt));
  };
  U.smooth = (t) => t * t * (3 - 2 * t);
  U.easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  U.easeOut = (t) => 1 - Math.pow(1 - t, 3);
  U.easeIn = (t) => t * t * t;
  U.easeOutBack = (t) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };
  /** Piecewise progress of `t` inside window [a,b] → 0..1 */
  U.seg = (t, a, b) => U.clamp((t - a) / (b - a), 0, 1);
  U.fmtTime = (s) => {
    s = Math.max(0, Math.floor(s));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  /** Shuffle in place */
  U.shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  /* ---------- Matrix helper ---------- */
  U.mat = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
    return m;
  };

  /* ---------- Geometry merging ----------
     Merges many small primitives (each with its own transform, optional
     vertex colour and optional UV sub-rectangle for atlases) into one
     BufferGeometry → one draw call. Huge win for integrated GPUs. */
  U.mergeGeos = function (parts, withColor) {
    let vCount = 0, iCount = 0;
    for (const p of parts) {
      const g = p.geo;
      vCount += g.attributes.position.count;
      iCount += g.index ? g.index.count : g.attributes.position.count;
    }
    const pos = new Float32Array(vCount * 3);
    const nor = new Float32Array(vCount * 3);
    const uv = new Float32Array(vCount * 2);
    const col = withColor ? new Float32Array(vCount * 3) : null;
    const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
    const v = new THREE.Vector3();
    const nm = new THREE.Matrix3();
    let vo = 0, io = 0;
    for (const p of parts) {
      const g = p.geo, m = p.matrix || new THREE.Matrix4();
      nm.getNormalMatrix(m);
      const P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv;
      const r = p.uvRect; // [u0, v0, su, sv]
      const c = p.color;
      for (let i = 0; i < P.count; i++) {
        const k = vo + i;
        v.fromBufferAttribute(P, i).applyMatrix4(m);
        pos[k * 3] = v.x; pos[k * 3 + 1] = v.y; pos[k * 3 + 2] = v.z;
        if (N) {
          v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
          nor[k * 3] = v.x; nor[k * 3 + 1] = v.y; nor[k * 3 + 2] = v.z;
        }
        if (UV) {
          let uu = UV.getX(i), vv = UV.getY(i);
          if (p.uvScale) { uu *= p.uvScale[0]; vv *= p.uvScale[1]; }
          if (r) { uu = r[0] + uu * r[2]; vv = r[1] + vv * r[3]; }
          uv[k * 2] = uu; uv[k * 2 + 1] = vv;
        }
        if (col) {
          col[k * 3] = c ? c.r : 1; col[k * 3 + 1] = c ? c.g : 1; col[k * 3 + 2] = c ? c.b : 1;
        }
      }
      if (g.index) {
        for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.getX(i) + vo;
        io += g.index.count;
      } else {
        for (let i = 0; i < P.count; i++) idx[io + i] = vo + i;
        io += P.count;
      }
      vo += P.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    out.computeBoundingBox();
    return out;
  };

  /** Batcher: collect primitives per material key, then build one mesh per key. */
  U.Batcher = class {
    constructor() { this.groups = new Map(); }
    add(key, geo, matrix, color, uvRect, uvScale) {
      if (!this.groups.has(key)) this.groups.set(key, []);
      this.groups.get(key).push({
        geo, matrix, uvRect, uvScale,
        color: color !== undefined && color !== null ? new THREE.Color(color) : null,
      });
    }
    /** materials: { key: material }. Returns a Group. */
    build(materials, opts = {}) {
      const group = new THREE.Group();
      for (const [key, parts] of this.groups) {
        const mat = materials[key];
        if (!mat) { console.warn('Batcher: no material for', key); continue; }
        const geo = U.mergeGeos(parts, !!mat.vertexColors);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = key;
        mesh.castShadow = !!opts.castShadow;
        mesh.receiveShadow = !!opts.receiveShadow;
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
      }
      return group;
    }
  };

  /* ---------- Settings (localStorage, guarded) ---------- */
  const KEY = 'lordAlSilentNight.v1';
  const defaults = {
    quality: 'medium',
    volume: 0.8,
    sensitivity: 1.0,
    subtitles: true,
    showFps: false,
    qualityChosen: false, // true once the player picks a quality themselves (disables auto-tuning)
    treeTTS: false,
    bestWave: 0,
    bestFelled: 0,
    bestEscape: 0,
  };
  U.settings = Object.assign({}, defaults);
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) Object.assign(U.settings, JSON.parse(raw));
  } catch (e) { /* storage may be unavailable (sandbox) — that's fine */ }
  U.saveSettings = () => {
    try { localStorage.setItem(KEY, JSON.stringify(U.settings)); } catch (e) { /* ignore */ }
  };

  /* ---------- Graphics quality presets ----------
     Tuned so a Ryzen 5 7000 Chromebook (Radeon iGPU) holds 60fps on Medium. */
  U.QUALITY = {
    low: { label: 'Low', dpr: 1.0, tv: [448, 336], shadows: false, shadowSize: 256, snow: 350, samples: 0, beam: false, maxTrees: 9, dust: 40, antialias: false, pines: 0.45 },
    medium: { label: 'Medium', dpr: 1.25, tv: [576, 432], shadows: true, shadowSize: 512, snow: 800, samples: 0, beam: true, maxTrees: 13, dust: 90, antialias: true, pines: 0.7 },
    high: { label: 'High', dpr: 1.5, tv: [768, 576], shadows: true, shadowSize: 1024, snow: 1500, samples: 4, beam: true, maxTrees: 17, dust: 160, antialias: true, pines: 1 },
  };
  U.q = () => U.QUALITY[U.settings.quality] || U.QUALITY.medium;

  /* Simple event bus so modules can talk without tight coupling. */
  const listeners = {};
  LA.on = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); };
  LA.emit = (type, data) => { (listeners[type] || []).forEach((fn) => fn(data)); };
})(window.LA);

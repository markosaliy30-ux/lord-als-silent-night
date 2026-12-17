/* =====================================================================
   market.js — the game INSIDE the TV: "CANDY CANE CARNAGE".
   A low-poly snowy Christmas market rendered into a WebGLRenderTarget
   that is mapped onto the CRT screen in Lord Al's room.
   Modes: 'attract' (menu demo), 'escape', 'endless'.
   Emits events through LA.emit('market:*') so the room/audio can react.
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, T = LA.Tex;
  const R = Math.random;

  /* ---------- the trees have a LOT to say ---------- */
  const LINES = [
    'Hold on, just a quick question!',
    'Do you have a moment to talk about tinsel?',
    "Don't leave yet, the mulled wine isn't even lukewarm!",
    'Have you tried the bratwurst? You HAVE to try the bratwurst.',
    'Sir! Sir! Quick survey about baubles!',
    'Stay. Stay forever. ...For the carols!',
    'My needles are falling out. Wanna see?',
    'We should totally do lunch. Forever.',
    "The exit? Never heard of it.",
    'Let me tell you about my pine cone collection.',
    "Are you on the Nice list? I'll wait.",
    'Sign my petition against axes!',
    'Your Majesty! A word about property taxes!',
    'Shh... the mouse can hear you.',
    'Why is your telly so bright, Lord Al?',
    'Look behind you. ...Just kidding! Unless?',
    'Hot chestnuts? Hot takes? I have both!',
    'Never trust a cookie with a face.',
    "I've been decorated. Have YOU?",
    'Fa la la la LAAAA... wait, come back!',
    'Help, I can\'t stop smiling.',
    'Is that a candy cane or a cry for help?',
    'One more lap of the market! Just one!',
    "You can't leave, we haven't sung yet!",
    'Smell my sap. Go on.',
  ];
  const HIT_LINES = ['Ow!', 'Rude!', 'My baubles!', 'Not the face!', "I'm telling Santa!", 'Hey!', 'Needles everywhere!', 'Was that peppermint?'];
  const DEATH_LINES = ['Tell my sapling... I loved her.', 'Worth it.', 'Tinsel... down...', 'I regret nothing!', 'Timberrrr...', 'Merry... Christmas...', 'Recycle me!', 'Fa... la... la...'];
  const ELDER_LINES = ['Collect them all, little lord.', 'The mouse is hungry tonight.', 'The gate opens for the gingerbread-full.', 'They grow up so fast.', 'I have stood here for 400 Christmases.', 'Your telly glows so brightly...'];

  const STALL_NAMES = ['Mulled Wine', 'Bratwurst', 'Tinsel Emporium', 'Baubles', 'Roast Chestnuts', 'Gingerbread?', 'Hot Cocoa', 'Ugly Jumpers', 'Nutcrackers', 'Wooden Toys', 'Candles', 'Pretzels', 'Snow Globes', 'Fudge', 'Mistletoe', 'Krampus Masks', 'Lebkuchen', 'Cheese (NO MICE)', 'Wreaths', 'Lost & Found'];

  const ALLEY_NAMES = ['Mulled Wine Cellar', 'Gluhwein Bar', 'Royal Bakery', 'Stollen', 'Hot Cider', 'Cinnamon Buns', 'Mince Pies', 'Spiced Punch', 'Pretzel Oven', 'Roast Almonds', 'Doughnuts', 'Eggnog (Ew)'];
  const COURT_NAMES = ['Skate Hire', 'Ice Sculptures', 'Frozen Yogurt?', 'Snowball Range'];
  const GATE_NAMES = ['Last-Chance Cocoa', 'Souvenirs', 'Lost Sleighs', 'Toll Booth', 'Exit Snacks'];

  const BULB_COLORS = [0xff3040, 0x30ff60, 0xffc030, 0x4080ff, 0xfff0d0, 0xff60d0];
  const ICE_COLORS = [0xbfe6ff, 0xffffff, 0x80c0ff, 0xd8f0ff];

  /* ---------- the map: four connected zones (~2.6x the original square) ----------
     Walkable areas are axis-aligned rectangles (already inset from the fences);
     LINKS are the gaps in the fences between zones. Collision = "stay inside the union". */
  const ZONES = [
    { id: 'square', name: 'MAIN SQUARE', color: '#ffd27a', x0: -28.3, x1: 28.3, z0: -28.3, z1: 28.3 },
    { id: 'alley', name: 'MULLED WINE & BAKERY ALLEY', color: '#ffb27a', x0: -71.3, x1: -29.7, z0: -13.3, z1: 13.3 },
    { id: 'court', name: 'FROSTY COURTYARD', color: '#bfe6ff', x0: -25.3, x1: 25.3, z0: -75.3, z1: -29.7 },
    { id: 'gate', name: 'EXIT GATE DISTRICT', color: '#ff9a8a', x0: 26.7, x1: 69.3, z0: -75.3, z1: -36.7 },
  ];
  const LINKS = [
    { a: 0, b: 1, x0: -30.6, x1: -27.4, z0: -4.3, z1: 4.3, cx: -29, cz: 0, ax: -25, az: 0, bx: -33, bz: 0 },
    { a: 0, b: 2, x0: -4.3, x1: 4.3, z0: -30.6, z1: -27.4, cx: 0, cz: -29, ax: 0, az: -25, bx: 0, bz: -33 },
    { a: 2, b: 3, x0: 24.4, x1: 27.6, z0: -60.3, z1: -49.7, cx: 26, cz: -55, ax: 22, az: -55, bx: 30, bz: -55 },
  ];
  const GATE = { x: 70, z: -55 };
  const GATE_RECT = { x0: 68.6, x1: 78, z0: -57.3, z1: -52.7 };
  // which link to take from zone a toward zone b (tiny graph: square is the hub)
  const NAV = (() => {
    const n = ZONES.length, next = [];
    for (let a = 0; a < n; a++) {
      next[a] = [];
      for (let b = 0; b < n; b++) {
        if (a === b) { next[a][b] = null; continue; }
        // BFS
        const prev = new Array(n).fill(-1), q = [a]; prev[a] = a;
        while (q.length) { const z = q.shift(); for (const L of LINKS) { const o = L.a === z ? L.b : L.b === z ? L.a : -1; if (o >= 0 && prev[o] < 0) { prev[o] = z; q.push(o); } } }
        let cur = b; while (prev[cur] !== a) cur = prev[cur];
        next[a][b] = LINKS.find((L) => (L.a === a && L.b === cur) || (L.b === a && L.a === cur));
      }
    }
    return next;
  })();
  const inRect = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
  const distRect = (r, x, z) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

  // gingerbread spots, spread over every zone ([x, z, zone])
  const GINGER_SPOTS = [
    [-10, -10, 0], [10, 10, 0], [-10, 10, 0], [10, -10, 0], [-24, -24, 0], [24, -24, 0], [-24, 24, 0], [24, 24, 0], [-17, -19.6, 0], [17, 19.6, 0], [25, 0, 0], [-6.6, 17, 0],
    [-36, 0, 1], [-44, 6.5, 1], [-50.5, -6.5, 1], [-58, 6, 1], [-66, -4, 1], [-69.5, 9.5, 1], [-38, -7.5, 1],
    [-20, -35, 2], [17, -33, 2], [0, -45, 2], [-12, -60, 2], [-22, -71, 2], [9, -70, 2], [19, -58, 2], [-6, -52, 2],
    [33, -41, 3], [40, -66, 3], [48, -47, 3], [57, -66, 3], [63, -41, 3], [52, -58, 3], [36, -59, 3],
  ];
  // tree spawn points around every zone's edges ([x, z, zone])
  const SPAWNS = [];
  for (const v of [-22, -12, 0, 12, 22]) SPAWNS.push([v, 26.5, 0], [-26.5, v, 0], [26.5, v, 0]);
  for (const v of [-22, -12, 12, 22]) SPAWNS.push([v, -26.5, 0]);
  for (const x of [-34, -44, -54, -64, -70]) SPAWNS.push([x, -12.5, 1], [x, 12.5, 1]);
  for (const z of [-36, -46, -66, -74]) SPAWNS.push([-24.5, z, 2], [24.5, z, 2]);
  for (const x of [-16, -4, 8, 18]) SPAWNS.push([x, -74.5, 2]);
  for (const x of [30, 40, 50, 60]) SPAWNS.push([x, -37.5, 3], [x, -74.5, 3]);

  class Market {
    constructor() {
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(72, 4 / 3, 0.05, 88); // fog hides everything past ~60 m
      this.scene.add(this.camera);
      this.mode = 'attract';
      this.boxes = []; this.circles = [];
      this.trees = []; this.ginger = [];
      this.time = 0;
      this.player = { x: 0, z: 24, yaw: 0, pitch: 0, bob: 0, speed: 0, patience: 100, drainT: 0 };
      this.stats = { collected: 0, total: 8, felled: 0, wave: 0, time: 0, shots: 0, hits: 0 };
      this.msgs = [];
      this.hudDirty = true; this.hudTimer = 0;
      this.hitMarkT = 0; this.drainVis = 0;
      this.bootT = -1; this.paused = false;
      this.gate = null; this.gateOpen = false;
      this.wave = { n: 0, toSpawn: 0, alive: 0, breakT: 0, state: 'idle' };
      this.spawnT = 0;
      this.tmpV = new THREE.Vector3(); this.tmpV2 = new THREE.Vector3();
      this.prompt = '';
      this.shoutT = 0;
      // multiplayer: role null (solo) | 'host' | 'client'; others = teammates in the market
      this.role = null; this.netOut = null; this.netSend = null;
      this.others = new Map();
      this.gingerTotal = 12;
      this.zone = 0;
      this.compass = { a: 0, d: 0, kind: '' };
      this.player.trapped = false; this.player.name = 'Lord Al';
    }

    /* ---------- map queries ---------- */
    walkable(x, z) {
      for (const r of ZONES) if (inRect(r, x, z)) return true;
      for (const r of LINKS) if (inRect(r, x, z)) return true;
      return this.gateOpen && inRect(GATE_RECT, x, z);
    }
    zoneAt(x, z) {
      for (let i = 0; i < ZONES.length; i++) if (inRect(ZONES[i], x, z)) return i;
      let best = 0, bd = 1e9;
      for (let i = 0; i < ZONES.length; i++) { const d = distRect(ZONES[i], x, z); if (d < bd) { bd = d; best = i; } }
      return best;
    }
    /** All the Lord Als in the market (local + teammates), for the trees to pester. */
    targets() {
      const out = [this.player];
      for (const o of this.others.values()) out.push(o);
      return out;
    }

    /* ======================= BUILD ======================= */
    build(renderer) {
      const q = U.q();
      const s = this.scene;
      s.background = new THREE.Color(0x0e0c1c);
      s.fog = new THREE.FogExp2(0x1a1630, 0.028);

      this.target = new THREE.WebGLRenderTarget(q.tv[0], q.tv[1], { type: THREE.HalfFloatType, samples: q.samples });
      this.target.texture.generateMipmaps = false;

      // HUD canvas composited by the CRT shader
      this.hudCanvas = T.canvas(640, 480);
      this.hud = this.hudCanvas.getContext('2d');
      this.hudTex = new THREE.CanvasTexture(this.hudCanvas);
      this.hudTex.colorSpace = THREE.SRGBColorSpace;
      this.hudTex.generateMipmaps = false; this.hudTex.minFilter = THREE.LinearFilter;

      // ---- lights (fixed count: never add/remove at runtime → no shader recompiles)
      s.add(new THREE.HemisphereLight(0x8ea4ff, 0x40301c, 1.25));
      const moon = new THREE.DirectionalLight(0xa8b8ff, 1.1); moon.position.set(-20, 40, 15); s.add(moon);
      this.lampLights = [];
      for (const [x, z] of [[-9, -9], [9, 9], [-9, 9], [9, -9]]) {
        const l = new THREE.PointLight(0xffb060, 40, 24, 1.6); l.position.set(x, 3.6, z); s.add(l); this.lampLights.push(l);
      }
      this.muzzleLight = new THREE.PointLight(0xffd8d8, 0, 9, 2);
      this.muzzleLight.position.set(0.25, -0.1, -0.8); this.camera.add(this.muzzleLight);
      this.gateLight = new THREE.PointLight(0xff3030, 18, 14, 1.8); this.gateLight.position.set(GATE.x - 1.8, 4, GATE.z); s.add(this.gateLight);

      this.mats = {
        snow: new THREE.MeshLambertMaterial({ map: T.snow() }),
        cobble: new THREE.MeshLambertMaterial({ map: T.cobble() }),
        wood: new THREE.MeshLambertMaterial({ map: T.stallWood() }),
        dark: new THREE.MeshLambertMaterial({ map: T.darkWood() }),
        roofR: new THREE.MeshLambertMaterial({ map: T.stripes('#c0182a', '#f4efe6') }),
        roofG: new THREE.MeshLambertMaterial({ map: T.stripes('#1e6b34', '#f4efe6') }),
        whiteSnow: new THREE.MeshLambertMaterial({ color: 0xe8eefc }),
        vc: new THREE.MeshLambertMaterial({ vertexColors: true }),
        glow: new THREE.MeshBasicMaterial({ color: 0xffc070 }),
        iron: new THREE.MeshLambertMaterial({ color: 0x1c1c22 }),
        ice: new THREE.MeshLambertMaterial({ color: 0xbfe8ff, emissive: 0x1a4a6a }),
        stone: new THREE.MeshLambertMaterial({ color: 0x8a8c96 }),
        pond: new THREE.MeshLambertMaterial({ color: 0x9cc8e8, emissive: 0x0c2a40 }),
      };
      const names = STALL_NAMES.concat(ALLEY_NAMES, COURT_NAMES, GATE_NAMES);
      const atlas = T.signAtlas(names);
      this.mats.sign = new THREE.MeshBasicMaterial({ map: atlas.tex, color: 0xcfc0a0 });
      this.signRects = atlas.rects;

      this.buildGround();
      // one batcher per zone → one merged mesh per material per zone, so frustum culling still works
      const B = new U.Batcher(), BA = new U.Batcher(), BC = new U.Batcher(), BD = new U.Batcher();
      this.zoneBatch = [B, BA, BC, BD];
      this.bulbs = []; // {x,y,z,color}
      this.buildStalls(B, atlas.rects);
      this.buildLampPosts(B);
      this.buildDecor(B);
      this.buildAlley(BA);
      this.buildCourtyard(BC);
      this.buildDistrict(BD);
      this.buildPerimeter();
      for (const b of this.zoneBatch) s.add(b.build(this.mats));
      this.buildZoneSigns();
      this.buildElder();
      this.buildGate();
      this.buildStringLights();
      this.buildBulbs();
      this.buildSky();
      this.buildSnowfall(q.snow);
      this.buildGingerbread();
      this.buildWeapon();
      this.buildFx();
      this.buildTreeAssets();
      this.reset('attract');
    }

    buildGround() {
      const s = this.scene;
      const gg = new THREE.PlaneGeometry(230, 190); scaleUV(gg, 230 / 160, 190 / 160);
      const g = new THREE.Mesh(gg, this.mats.snow);
      g.rotation.x = -Math.PI / 2; g.position.set(-2, 0, -22); s.add(g);
      // cobble avenues + plaza
      const ns = new THREE.PlaneGeometry(8, 58); ns.rotateX(-Math.PI / 2);
      scaleUV(ns, 2, 14);
      const ew = new THREE.PlaneGeometry(58, 8); ew.rotateX(-Math.PI / 2);
      scaleUV(ew, 14, 2);
      const pl = new THREE.CircleGeometry(10.5, 40); pl.rotateX(-Math.PI / 2); scaleUV(pl, 5, 5);
      const m1 = new THREE.Mesh(ns, this.mats.cobble); m1.position.y = 0.01;
      const m2 = new THREE.Mesh(ew, this.mats.cobble); m2.position.y = 0.012;
      const m3 = new THREE.Mesh(pl, this.mats.cobble); m3.position.y = 0.014;
      s.add(m1, m2, m3);
      // lanes through the new zones
      const lane = (w, d, x, z, y) => { const g2 = new THREE.PlaneGeometry(w, d); g2.rotateX(-Math.PI / 2); scaleUV(g2, w / 4, d / 4); const m = new THREE.Mesh(g2, this.mats.cobble); m.position.set(x, y, z); s.add(m); };
      lane(44, 7, -51, 0, 0.011);       // bakery alley
      lane(6, 30, 0, -42, 0.011);       // courtyard path north
      lane(72, 6, 34, -55, 0.012);      // the long road to the exit gate
      lane(14, 16, 62, -55, 0.013);     // gate plaza
      // the frozen pond in the courtyard
      const pond = new THREE.Mesh(new THREE.CircleGeometry(8, 40), this.mats.pond);
      pond.rotation.x = -Math.PI / 2; pond.position.set(-12, 0.02, -60); s.add(pond);
      function scaleUV(geo, a, b) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * a, uv.getY(i) * b); }
      this.mats.cobble.map.wrapS = this.mats.cobble.map.wrapT = THREE.RepeatWrapping;
    }

    addBox(minX, maxX, minZ, maxZ, h = 3) { this.boxes.push({ minX, maxX, minZ, maxZ, h }); }

    /** Wooden market stalls, batched by material. Only 90° rotations (AABB collision). */
    buildStalls(B, rects, spots, nameOffset = 0, nNames = 20) {
      if (!spots) {
        spots = [];
        for (const z of [-20, -14, 14, 20]) { spots.push([-6.6, z, Math.PI / 2]); spots.push([6.6, z, -Math.PI / 2]); }
        for (const x of [-20, -14, 14, 20]) { spots.push([x, -6.6, 0]); spots.push([x, 6.6, Math.PI]); }
        spots.push([-18, -17, Math.PI / 2], [18, -17, -Math.PI / 2], [-18, 17, Math.PI / 2], [18, 17, -Math.PI / 2]);
      }
      const box = new THREE.BoxGeometry(1, 1, 1);
      const sphere = new THREE.SphereGeometry(1, 8, 6);
      const cyl = new THREE.CylinderGeometry(1, 1, 1, 8);
      const sign = new THREE.PlaneGeometry(1, 1);
      spots.forEach(([sx, sz, ry], i) => {
        const base = U.mat(sx, 0, sz, 0, ry, 0);
        const P = (x, y, z, rx = 0, ryy = 0, rz = 0, w = 1, h = 1, d = 1) => base.clone().multiply(U.mat(x, y, z, rx, ryy, rz, w, h, d));
        B.add('wood', box, P(0, 0.5, 0.7, 0, 0, 0, 3.0, 1.0, 0.6));
        B.add('wood', box, P(0, 1.2, -0.9, 0, 0, 0, 3.0, 2.4, 0.1));
        B.add('wood', box, P(-1.5, 1.2, 0, 0, 0, 0, 0.1, 2.4, 1.8));
        B.add('wood', box, P(1.5, 1.2, 0, 0, 0, 0, 0.1, 2.4, 1.8));
        B.add('dark', box, P(-1.48, 1.3, 1.02, 0, 0, 0, 0.12, 2.6, 0.12));
        B.add('dark', box, P(1.48, 1.3, 1.02, 0, 0, 0, 0.12, 2.6, 0.12));
        B.add('dark', box, P(0, 1.03, 0.98, 0, 0, 0, 3.1, 0.08, 0.12));
        const roof = i % 2 ? 'roofR' : 'roofG';
        B.add(roof, box, P(0, 2.72, 0.62, -0.5, 0, 0, 3.5, 0.06, 1.5));
        B.add(roof, box, P(0, 2.72, -0.62, 0.5, 0, 0, 3.5, 0.06, 1.5));
        B.add('whiteSnow', box, P(0, 2.79, 0.58, -0.5, 0, 0, 3.4, 0.08, 1.35));
        B.add('whiteSnow', box, P(0, 2.79, -0.58, 0.5, 0, 0, 3.4, 0.08, 1.35));
        B.add('sign', sign, P(0, 2.28, 1.1, 0, 0, 0, 2.5, 0.62, 1), null, rects[nameOffset + (i % nNames)]);
        B.add('glow', box, P(0, 2.05, 0.2, 0, 0, 0, 0.18, 0.24, 0.18));
        // goods on the counter
        for (let k = 0; k < 7; k++) {
          const gx = -1.2 + k * 0.4 + U.rand(-0.05, 0.05), col = U.pick([0xc0182a, 0xe0b040, 0x2a8040, 0xf0f0f0, 0x6040a0, 0x8a4a20]);
          const t = R();
          if (t < 0.4) B.add('vc', box, P(gx, 1.12, 0.75, 0, R(), 0, 0.22, 0.22, 0.22), col);
          else if (t < 0.7) B.add('vc', sphere, P(gx, 1.12, 0.75, 0, 0, 0, 0.11, 0.11, 0.11), col);
          else B.add('vc', cyl, P(gx, 1.13, 0.75, 0, 0, 0, 0.08, 0.22, 0.08), col);
        }
        // bulbs along the roof edge (world positions)
        for (let k = 0; k <= 10; k++) {
          const lx = -1.65 + k * 0.33, ly = 2.38 - Math.sin((k / 10) * Math.PI) * 0.08;
          const v = new THREE.Vector3(lx, ly, 1.28).applyMatrix4(base);
          this.bulbs.push({ p: v, c: BULB_COLORS[(k + i) % BULB_COLORS.length] });
        }
        // collision footprint
        const horiz = Math.abs(Math.sin(ry)) < 0.5;
        const hw = horiz ? 1.6 : 1.05, hd = horiz ? 1.05 : 1.6;
        this.addBox(sx - hw, sx + hw, sz - hd, sz + hd, 2.8);
      });
    }

    buildLampPosts(B) {
      const cyl = new THREE.CylinderGeometry(1, 1, 1, 8), box = new THREE.BoxGeometry(1, 1, 1);
      const posts = [[-9, -9], [9, 9], [-9, 9], [9, -9], [-3.6, 20], [3.6, -20], [-3.6, -12], [3.6, 12]];
      for (const [x, z] of posts) {
        B.add('iron', cyl, U.mat(x, 1.8, z, 0, 0, 0, 0.09, 3.6, 0.09));
        B.add('iron', cyl, U.mat(x, 0.15, z, 0, 0, 0, 0.22, 0.3, 0.22));
        B.add('glow', box, U.mat(x, 3.75, z, 0, 0.78, 0, 0.32, 0.42, 0.32));
        B.add('iron', box, U.mat(x, 4.02, z, 0, 0.78, 0, 0.45, 0.08, 0.45));
        this.circles.push({ x, z, r: 0.25 });
        this.bulbs.push({ p: new THREE.Vector3(x, 3.75, z), c: 0xffb060, big: true });
      }
      this.lampPosts = posts;
    }

    buildDecor(B) {
      const sph = new THREE.SphereGeometry(1, 10, 8), cone = new THREE.ConeGeometry(1, 1, 8), box = new THREE.BoxGeometry(1, 1, 1);
      // creepy snowmen (they don't move. probably.)
      for (const [x, z, ry] of [[-11, 11.5, 0.6], [11.5, -11, -2.4], [-24, -6, 1.2], [23, 25, 3.5], [-22.5, 25.5, 2.4]]) {
        const m = U.mat(x, 0, z, 0, ry, 0);
        const P = (a, b, c, sx, sy, sz) => m.clone().multiply(U.mat(a, b, c, 0, 0, 0, sx, sy, sz));
        B.add('vc', sph, P(0, 0.55, 0, 0.6, 0.55, 0.6), 0xe8eefc);
        B.add('vc', sph, P(0, 1.3, 0, 0.42, 0.4, 0.42), 0xe8eefc);
        B.add('vc', sph, P(0, 1.88, 0, 0.3, 0.3, 0.3), 0xe8eefc);
        B.add('vc', sph, P(-0.1, 1.95, 0.26, 0.04, 0.04, 0.04), 0x050505);
        B.add('vc', sph, P(0.1, 1.95, 0.26, 0.04, 0.04, 0.04), 0x050505);
        B.add('vc', cone, m.clone().multiply(U.mat(0, 1.86, 0.38, Math.PI / 2, 0, 0, 0.05, 0.25, 0.05)), 0xff7a1a);
        B.add('vc', box, P(0, 2.2, 0, 0.34, 0.3, 0.34), 0x111111);
        B.add('vc', box, P(0, 2.06, 0, 0.5, 0.04, 0.5), 0x111111);
        B.add('vc', box, P(0, 1.62, 0, 0.62, 0.1, 0.62), 0xb3121b);
        this.circles.push({ x, z, r: 0.6 });
      }
      // gift piles, barrels, benches
      for (let i = 0; i < 26; i++) {
        let x, z; do { x = U.rand(-27, 27); z = U.rand(-27, 27); } while (Math.abs(x) < 4.5 || Math.abs(z) < 4.5 || Math.hypot(x, z) < 11 || this.blocked(x, z, 1.2));
        const s = U.rand(0.3, 0.6);
        B.add('vc', box, U.mat(x, s / 2, z, 0, R() * 3, 0, s, s, s), U.pick([0xc0182a, 0x2a8040, 0xe0b040, 0x3050c0, 0xf0f0f0]));
        B.add('vc', box, U.mat(x, s + 0.02, z, 0, 0, 0, s * 1.02, 0.05, 0.08), 0xf0d060);
        this.circles.push({ x, z, r: s * 0.7 });
      }
      for (const [x, z, ry] of [[-5.2, 9.5, Math.PI / 2], [5.2, -9.5, -Math.PI / 2], [-12, -4.8, 0], [12, 4.8, Math.PI]]) {
        const m = U.mat(x, 0, z, 0, ry, 0);
        B.add('dark', box, m.clone().multiply(U.mat(0, 0.45, 0, 0, 0, 0, 1.8, 0.08, 0.5)));
        B.add('dark', box, m.clone().multiply(U.mat(0, 0.75, -0.22, 0.2, 0, 0, 1.8, 0.4, 0.06)));
        B.add('iron', box, m.clone().multiply(U.mat(-0.8, 0.22, 0, 0, 0, 0, 0.06, 0.44, 0.45)));
        B.add('iron', box, m.clone().multiply(U.mat(0.8, 0.22, 0, 0, 0, 0, 0.06, 0.44, 0.45)));
        this.circles.push({ x, z, r: 0.8 });
      }
    }

    blocked(x, z, r) {
      for (const b of this.boxes) if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) return true;
      for (const c of this.circles) if (Math.hypot(x - c.x, z - c.z) < c.r + r) return true;
      return false;
    }

    /** A fence line (axis-aligned) of 2 m panels. */
    fence(B, x0, z0, x1, z1) {
      const box = this._box || (this._box = new THREE.BoxGeometry(1, 1, 1));
      const alongX = z0 === z1, len = alongX ? x1 - x0 : z1 - z0;
      const n = Math.max(1, Math.round(len / 2)), sl = len / n;
      for (let i = 0; i < n; i++) {
        const c = (alongX ? x0 : z0) + sl * (i + 0.5);
        const m = alongX ? U.mat(c, 0, z0, 0, 0, 0) : U.mat(x0, 0, c, 0, Math.PI / 2, 0);
        B.add('dark', box, m.clone().multiply(U.mat(0, 0.55, 0, 0, 0, 0, sl, 0.12, 0.08)));
        B.add('dark', box, m.clone().multiply(U.mat(0, 0.95, 0, 0, 0, 0, sl, 0.12, 0.08)));
        B.add('dark', box, m.clone().multiply(U.mat(-sl / 2 + 0.05, 0.6, 0, 0, 0, 0, 0.14, 1.2, 0.14)));
        B.add('whiteSnow', box, m.clone().multiply(U.mat(0, 1.03, 0, 0, 0, 0, sl, 0.05, 0.1)));
      }
    }

    /** Fences around every zone (with gaps where zones connect) + a wall of dark pines → the market is a trap. */
    buildPerimeter() {
      const [B, BA, BC, BD] = this.zoneBatch;
      const F = (b, ...a) => this.fence(b, ...a);
      // Main Square (gaps west → alley, north → courtyard)
      F(B, -29, -29, -5, -29); F(B, 5, -29, 29, -29); F(B, -29, 29, 29, 29);
      F(B, -29, -29, -29, -5); F(B, -29, 5, -29, 29); F(B, 29, -29, 29, 29);
      // Bakery Alley
      F(BA, -72, -14, -29, -14); F(BA, -72, 14, -29, 14); F(BA, -72, -14, -72, 14);
      // Frosty Courtyard (gap east → gate district)
      F(BC, -26, -76, -26, -29); F(BC, 26, -76, 26, -61); F(BC, 26, -49, 26, -29); F(BC, -26, -76, 26, -76);
      // Exit Gate District (gap in the far wall = THE GATE)
      F(BD, 26, -36, 70, -36); F(BD, 26, -76, 70, -76); F(BD, 70, -76, 70, -58); F(BD, 70, -52, 70, -36);

      // instanced pine forest, split into one InstancedMesh per zone so off-screen chunks are culled
      const pineGeo = U.mergeGeos([
        { geo: new THREE.ConeGeometry(1.6, 3.2, 7), matrix: U.mat(0, 2.6, 0), color: new THREE.Color(0x0d2a1a) },
        { geo: new THREE.ConeGeometry(1.2, 2.6, 7), matrix: U.mat(0, 4.2, 0), color: new THREE.Color(0x0f301e) },
        { geo: new THREE.ConeGeometry(0.8, 2.0, 7), matrix: U.mat(0, 5.6, 0), color: new THREE.Color(0x12361f) },
        { geo: new THREE.ConeGeometry(0.85, 0.6, 7), matrix: U.mat(0, 6.35, 0), color: new THREE.Color(0xdfe6f5) },
        { geo: new THREE.CylinderGeometry(0.2, 0.25, 1.2, 6), matrix: U.mat(0, 0.6, 0), color: new THREE.Color(0x2a1a10) },
      ], true);
      const road = { x0: 66, x1: 95, z0: -59, z1: -51 };
      const chunks = ZONES.map(() => []);
      let n = 0, tries = 0;
      while (n < 900 && tries++ < 60000) {
        const x = U.rand(-100, 98), z = U.rand(-104, 56);
        let d = 1e9, zi = 0;
        for (let i = 0; i < ZONES.length; i++) { const dd = distRect(ZONES[i], x, z); if (dd < d) { d = dd; zi = i; } }
        for (const L of LINKS) d = Math.min(d, distRect(L, x, z));
        if (d < 2.6 || d > 24 || distRect(road, x, z) < 2) continue;
        chunks[zi].push([x, z, U.rand(0.8, 1.6)]); n++;
      }
      this.pineChunks = chunks.map((pts) => {
        U.shuffle(pts);
        const inst = new THREE.InstancedMesh(pineGeo, this.mats.vc, pts.length);
        pts.forEach(([x, z, sc], i) => inst.setMatrixAt(i, U.mat(x, 0, z, 0, R() * 6, 0, sc, sc * U.rand(0.9, 1.3), sc)));
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        inst.userData.total = pts.length;
        this.scene.add(inst);
        return inst;
      });
      this.setPineFrac(U.q().pines || 1);
    }
    setPineFrac(f) { for (const c of this.pineChunks) c.count = Math.round(c.userData.total * f); }

    /** Lantern post without a real light (only the four in the main square light the snow). */
    lantern(B, x, z, color = 0xffb060, h = 3.4) {
      const cyl = this._cyl8 || (this._cyl8 = new THREE.CylinderGeometry(1, 1, 1, 8)), box = this._box || (this._box = new THREE.BoxGeometry(1, 1, 1));
      B.add('iron', cyl, U.mat(x, h / 2, z, 0, 0, 0, 0.08, h, 0.08));
      B.add('iron', cyl, U.mat(x, 0.15, z, 0, 0, 0, 0.2, 0.3, 0.2));
      B.add('glow', box, U.mat(x, h + 0.15, z, 0, 0.78, 0, 0.28, 0.36, 0.28));
      B.add('iron', box, U.mat(x, h + 0.4, z, 0, 0.78, 0, 0.4, 0.08, 0.4));
      this.circles.push({ x, z, r: 0.25 });
      this.bulbs.push({ p: new THREE.Vector3(x, h + 0.15, z), c: color, big: true });
    }
    snowman(B, x, z, ry) {
      const sph = this._sph || (this._sph = new THREE.SphereGeometry(1, 10, 8)), cone = this._cone || (this._cone = new THREE.ConeGeometry(1, 1, 8)), box = this._box;
      const m = U.mat(x, 0, z, 0, ry, 0);
      const P = (a, b, c, sx, sy, sz) => m.clone().multiply(U.mat(a, b, c, 0, 0, 0, sx, sy, sz));
      B.add('vc', sph, P(0, 0.55, 0, 0.6, 0.55, 0.6), 0xe8eefc);
      B.add('vc', sph, P(0, 1.3, 0, 0.42, 0.4, 0.42), 0xe8eefc);
      B.add('vc', sph, P(0, 1.88, 0, 0.3, 0.3, 0.3), 0xe8eefc);
      B.add('vc', sph, P(-0.1, 1.95, 0.26, 0.04, 0.04, 0.04), 0x050505);
      B.add('vc', sph, P(0.1, 1.95, 0.26, 0.04, 0.04, 0.04), 0x050505);
      B.add('vc', cone, m.clone().multiply(U.mat(0, 1.86, 0.38, Math.PI / 2, 0, 0, 0.05, 0.25, 0.05)), 0xff7a1a);
      B.add('vc', box, P(0, 2.2, 0, 0.34, 0.3, 0.34), 0x111111);
      B.add('vc', box, P(0, 2.06, 0, 0.5, 0.04, 0.5), 0x111111);
      B.add('vc', box, P(0, 1.62, 0, 0.62, 0.1, 0.62), 0xb3121b);
      this.circles.push({ x, z, r: 0.6 });
    }

    /* ---------- Zone 2: Mulled Wine & Bakery Alley (west) ---------- */
    buildAlley(B) {
      const spots = [];
      for (const x of [-35, -41, -47, -53, -59, -65]) spots.push([x, -11.2, 0], [x, 11.2, Math.PI]);
      this.buildStalls(B, this.signRects, spots, 20, ALLEY_NAMES.length);
      const cyl = new THREE.CylinderGeometry(1, 1, 1, 12), box = this._box || (this._box = new THREE.BoxGeometry(1, 1, 1));
      // barrel stacks of mulled wine
      for (const [x, z] of [[-38, 4], [-50.5, -4], [-62, 3.6], [-68.5, -5]]) {
        for (const [dx, dz, y] of [[-0.5, 0, 0], [0.5, 0, 0], [0, 0, 0.92]]) {
          B.add('wood', cyl, U.mat(x + dx, 0.46 + y, z + dz, 0, 0, 0, 0.45, 0.9, 0.45));
          B.add('iron', cyl, U.mat(x + dx, 0.25 + y, z + dz, 0, 0, 0, 0.47, 0.05, 0.47));
          B.add('iron', cyl, U.mat(x + dx, 0.67 + y, z + dz, 0, 0, 0, 0.47, 0.05, 0.47));
        }
        this.circles.push({ x, z, r: 1.2 });
      }
      // steaming cauldrons of glühwein over glowing coals
      for (const [x, z] of [[-45, 4.4], [-57, -4.4]]) {
        B.add('iron', cyl, U.mat(x, 0.75, z, 0, 0, 0, 0.85, 0.7, 0.85));
        B.add('vc', cyl, U.mat(x, 1.11, z, 0, 0, 0, 0.75, 0.04, 0.75), 0x6a0a1a);
        B.add('glow', box, U.mat(x, 0.2, z, 0, 0.4, 0, 0.9, 0.2, 0.9));
        for (let k = 0; k < 3; k++) { const a = k * 2.1; B.add('iron', box, U.mat(x + Math.cos(a) * 0.8, 0.4, z + Math.sin(a) * 0.8, 0, 0, 0, 0.08, 0.8, 0.08)); }
        this.circles.push({ x, z, r: 1.1 });
        this.bulbs.push({ p: new THREE.Vector3(x, 0.35, z), c: 0xff7020, big: true });
      }
      // bakery ovens: brick domes with glowing mouths
      for (const [x, z] of [[-70, 7], [-70, -9]]) {
        B.add('vc', new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), U.mat(x, 0, z, 0, 0, 0, 1.3, 1.5, 1.3), 0x8a3a24);
        B.add('glow', box, U.mat(x + 1.2, 0.5, z, 0, 0, 0, 0.2, 0.5, 0.7));
        this.circles.push({ x, z, r: 1.4 });
      }
      for (const x of [-33, -47, -61]) { this.lantern(B, x, 8.4); this.lantern(B, x, -8.4); }
      for (const [x, z] of [[-41, -5.6], [-53, 5.6]]) {
        B.add('dark', box, U.mat(x, 0.45, z, 0, 0, 0, 1.8, 0.08, 0.5)); B.add('dark', box, U.mat(x, 0.75, z - 0.22, 0.2, 0, 0, 1.8, 0.4, 0.06));
        this.circles.push({ x, z, r: 0.8 });
      }
    }

    /* ---------- Zone 3: Frosty Courtyard (north) ---------- */
    buildCourtyard(B) {
      this.buildStalls(B, this.signRects, [[-21.5, -36, Math.PI / 2], [-21.5, -44, Math.PI / 2], [21.5, -36, -Math.PI / 2], [21.5, -44, -Math.PI / 2]], 32, COURT_NAMES.length);
      const sph = new THREE.SphereGeometry(1, 10, 8), cyl = new THREE.CylinderGeometry(1, 1, 1, 14), cone = new THREE.ConeGeometry(1, 1, 7), oct = new THREE.OctahedronGeometry(1);
      const box = this._box;
      // snow banks around the frozen pond
      for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; B.add('vc', sph, U.mat(-12 + Math.cos(a) * 8.6, 0, -60 + Math.sin(a) * 8.6, 0, a, 0, 1.1, 0.35, 0.7), 0xe8eefc); }
      // frozen fountain
      B.add('stone', cyl, U.mat(10, 0.3, -46, 0, 0, 0, 2.2, 0.6, 2.2));
      B.add('stone', cyl, U.mat(10, 1.2, -46, 0, 0, 0, 0.35, 2.2, 0.35));
      B.add('stone', cyl, U.mat(10, 2.1, -46, 0, 0, 0, 1.0, 0.15, 1.0));
      B.add('ice', cyl, U.mat(10, 0.62, -46, 0, 0, 0, 2.0, 0.06, 2.0));
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; B.add('ice', cone, U.mat(10 + Math.cos(a) * 0.95, 1.65, -46 + Math.sin(a) * 0.95, Math.PI, 0, 0, 0.08, 0.8, 0.08)); }
      B.add('ice', oct, U.mat(10, 2.7, -46, 0, 0.3, 0, 0.4, 0.6, 0.4));
      this.circles.push({ x: 10, z: -46, r: 2.4 });
      // ice sculptures on stone plinths (one of them is a mouse. of course it is.)
      const plinth = (x, z) => { B.add('stone', box, U.mat(x, 0.25, z, 0, 0, 0, 1.3, 0.5, 1.3)); this.circles.push({ x, z, r: 1.0 }); };
      plinth(-17, -41); for (let k = 0; k < 7; k++) B.add('ice', cone, U.mat(-17 + U.rand(-0.4, 0.4), 0.5 + 0.6, -41 + U.rand(-0.4, 0.4), U.rand(-0.4, 0.4), 0, U.rand(-0.4, 0.4), 0.18, U.rand(1.2, 2.2), 0.18));
      plinth(17, -66); B.add('ice', new THREE.CylinderGeometry(0.6, 0.65, 0.45, 12, 1, true), U.mat(17, 0.75, -66)); for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; B.add('ice', cone, U.mat(17 + Math.sin(a) * 0.6, 1.2, -66 + Math.cos(a) * 0.6, 0, 0, 0, 0.14, 0.5, 0.14)); }
      plinth(-3, -68); B.add('ice', sph, U.mat(-3, 1.0, -68, 0, 0, 0, 0.5, 0.45, 0.6)); B.add('ice', sph, U.mat(-3, 1.45, -67.6, 0, 0, 0, 0.3, 0.28, 0.32)); for (const sx of [-1, 1]) B.add('ice', sph, U.mat(-3 + sx * 0.22, 1.72, -67.7, 0, 0, 0, 0.14, 0.14, 0.04));
      B.add('ice', cone, U.mat(-3, 1.4, -67.25, Math.PI / 2, 0, 0, 0.12, 0.3, 0.12));
      plinth(-21, -56); for (let k = 0; k < 3; k++) B.add('ice', box, U.mat(-21, 1.6, -56, 0, 0, (k * Math.PI) / 3, 0.12, 2.0, 0.12)); B.add('ice', oct, U.mat(-21, 1.6, -56, 0, 0, 0, 0.3, 0.3, 0.3));
      // more snowmen and frost-white pines
      this.snowman(B, -8, -35.5, 0.4); this.snowman(B, 6, -73, 2.8); this.snowman(B, -23.5, -66, 1.6);
      for (const [x, z, sc] of [[21.5, -71, 1.1], [-23.5, -31.5, 0.9], [22.5, -31.5, 1.0], [-23.5, -74, 0.9], [4, -63, 0.8]]) {
        B.add('vc', cone, U.mat(x, 1.5 * sc, z, 0, 0, 0, 1.3 * sc, 3 * sc, 1.3 * sc), 0xd8e8f8);
        B.add('vc', cone, U.mat(x, 3.1 * sc, z, 0, 0, 0, 0.9 * sc, 2.2 * sc, 0.9 * sc), 0xeef6ff);
        this.circles.push({ x, z, r: 1.0 * sc });
      }
      // lanterns along the path, plus a ring of posts around the pond for icy string lights
      for (const [x, z] of [[3.6, -34], [-3.6, -42], [3.6, -50], [-3.6, -64], [14, -52.2], [20, -57.8]]) this.lantern(B, x, z, 0xbfe6ff);
      this.pondPosts = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3, x = -12 + Math.cos(a) * 9.6, z = -60 + Math.sin(a) * 9.6;
        B.add('iron', cyl, U.mat(x, 1.9, z, 0, 0, 0, 0.07, 3.8, 0.07)); this.circles.push({ x, z, r: 0.2 }); this.pondPosts.push([x, z]);
      }
    }

    /* ---------- Zone 4: Exit Gate District (north-east) ---------- */
    buildDistrict(B) {
      this.buildStalls(B, this.signRects, [[32, -72, 0], [40, -72, 0], [48, -72, 0], [34, -39.5, Math.PI], [44, -39.5, Math.PI]], 36, GATE_NAMES.length);
      const box = this._box, cone = new THREE.ConeGeometry(1, 1, 4), cyl = new THREE.CylinderGeometry(1, 1, 1, 8);
      // watchtowers flanking the gate
      for (const z of [-61.5, -48.5]) {
        B.add('dark', box, U.mat(66.5, 3.5, z, 0, 0, 0, 2.4, 7, 2.4));
        B.add('roofR', cone, U.mat(66.5, 8.0, z, 0, Math.PI / 4, 0, 2.3, 2, 2.3));
        B.add('glow', box, U.mat(65.28, 5.3, z, 0, 0, 0, 0.04, 0.7, 0.5));
        B.add('whiteSnow', box, U.mat(66.5, 7.05, z, 0, 0, 0, 2.6, 0.1, 2.6));
        this.addBox(65.3, 67.7, z - 1.2, z + 1.2, 7);
      }
      // toll booth
      B.add('wood', box, U.mat(61, 1.2, -63, 0, 0, 0, 2.2, 2.4, 2.2)); B.add('roofG', cone, U.mat(61, 2.9, -63, 0, Math.PI / 4, 0, 2, 1.2, 2));
      B.add('glow', box, U.mat(61, 1.5, -61.88, 0, 0, 0, 1.0, 0.6, 0.04)); this.addBox(59.9, 62.1, -64.1, -61.9, 2.6);
      // an abandoned sleigh (the reindeer saw the trees and ran)
      B.add('vc', box, U.mat(46, 0.8, -64, 0, 0.3, 0, 2.6, 0.9, 1.4), 0xb0101e);
      B.add('vc', box, U.mat(46, 1.35, -64, 0, 0.3, 0, 2.7, 0.08, 1.5), 0xd9b04a);
      for (const dz of [-0.6, 0.6]) B.add('iron', box, U.mat(46 + Math.sin(0.3) * dz, 0.2, -64 + Math.cos(0.3) * dz, 0, 0.3, 0, 3.2, 0.08, 0.08));
      this.circles.push({ x: 46, z: -64, r: 1.6 });
      // road lanterns, banners and a red carpet to freedom
      for (const x of [34, 44, 54, 62]) { this.lantern(B, x, -51.2, 0xff6060); this.lantern(B, x, -58.8, 0xffd060); }
      for (const x of [39, 49, 59]) for (const z of [-50.8, -59.2]) {
        B.add('iron', cyl, U.mat(x, 2.2, z, 0, 0, 0, 0.05, 4.4, 0.05)); this.circles.push({ x, z, r: 0.2 });
        B.add('vc', box, U.mat(x + 0.4, 3.4, z, 0, 0, 0, 0.7, 1.4, 0.03), x % 2 ? 0xb0101e : 0xd9b04a);
      }
      B.add('vc', box, U.mat(64, 0.02, -55, 0, 0, 0, 10, 0.02, 2.6), 0x8a0c18);
      for (let i = 0; i < 12; i++) {
        let x, z; do { x = U.rand(29, 66); z = U.rand(-74, -38); } while (Math.abs(z + 55) < 5 || this.blocked(x, z, 1.2));
        const sc = U.rand(0.35, 0.6);
        B.add('vc', box, U.mat(x, sc / 2, z, 0, R() * 3, 0, sc, sc, sc), U.pick([0xc0182a, 0x2a8040, 0xe0b040, 0x3050c0]));
        this.circles.push({ x, z, r: sc * 0.7 });
      }
    }

    /** Archways with name boards where the zones meet. */
    buildZoneSigns() {
      const box = this._box;
      const signTex = (text, sub) => {
        const c = T.canvas(1024, 192), g = c.getContext('2d');
        g.fillStyle = '#2a1608'; g.fillRect(0, 0, 1024, 192);
        g.strokeStyle = '#d9b25a'; g.lineWidth = 12; g.strokeRect(10, 10, 1004, 172);
        g.fillStyle = '#ffe3a0'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = 'bold 74px Georgia, "Times New Roman", serif'; g.fillText(text, 512, sub ? 80 : 98, 960);
        if (sub) { g.font = 'italic 40px Georgia, serif'; g.fillStyle = '#d0b880'; g.fillText(sub, 512, 148, 960); }
        return T.toTex(c, { noMip: true });
      };
      const arch = (x, z, ry, front, back) => {
        const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
        for (const sx of [-1, 1]) { const p = new THREE.Mesh(box, this.mats.dark); p.scale.set(0.7, 5.2, 0.7); p.position.set(sx * 5.4, 2.6, 0); g.add(p); }
        const beam = new THREE.Mesh(box, this.mats.dark); beam.scale.set(11.6, 0.5, 0.5); beam.position.y = 5.2; g.add(beam);
        const f = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.3), new THREE.MeshBasicMaterial({ map: signTex(front[0], front[1]), color: 0xd0c0a0 })); f.position.set(0, 4.25, 0.3); g.add(f);
        const b = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.3), new THREE.MeshBasicMaterial({ map: signTex(back[0], back[1]), color: 0xd0c0a0 })); b.position.set(0, 4.25, -0.3); b.rotation.y = Math.PI; g.add(b);
        this.scene.add(g);
        for (let k = 0; k < 9; k++) this.bulbs.push({ p: new THREE.Vector3(-4 + k, 5.55, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).add(new THREE.Vector3(x, 0, z)), c: BULB_COLORS[k % BULB_COLORS.length] });
      };
      arch(-29, 0, Math.PI / 2, ['MULLED WINE & BAKERY ALLEY', 'gluhwein · stollen · NO trees allowed (lies)'], ['MAIN SQUARE', 'the Elder Tree is watching']);
      arch(0, -29, 0, ['FROSTY COURTYARD', 'please do not lick the fountain'], ['MAIN SQUARE', 'the Elder Tree is watching']);
      arch(26, -55, Math.PI / 2, ['FROSTY COURTYARD', 'skate at your own risk'], ['EXIT GATE DISTRICT', 'freedom: 44 metres']);
    }

    /** The Elder Tree: 9m tall, slowly turns to watch you. */
    buildElder() {
      const g = new THREE.Group();
      const parts = [];
      const tiers = [[3.2, 3.2, 2.4], [2.5, 2.8, 4.4], [1.8, 2.4, 6.2], [1.1, 2.0, 7.8]];
      tiers.forEach(([r, h, y], i) => parts.push({ geo: new THREE.ConeGeometry(r, h, 12), matrix: U.mat(0, y, 0), color: new THREE.Color([0x123d22, 0x154526, 0x184d2a, 0x1b552e][i]) }));
      parts.push({ geo: new THREE.CylinderGeometry(0.5, 0.6, 1.4, 8), matrix: U.mat(0, 0.7, 0), color: new THREE.Color(0x3a2414) });
      const orn = new THREE.SphereGeometry(0.2, 8, 6);
      for (let i = 0; i < 60; i++) {
        const tier = tiers[i % 4];
        const y = tier[2] - tier[1] / 2 + R() * tier[1] * 0.75;
        const rr = (tier[0] * (tier[2] + tier[1] / 2 - y)) / tier[1];
        const a = R() * Math.PI * 2;
        if (Math.abs(Math.sin(a / 2)) < 0.3 && y < 4.2) continue; // keep the face clear
        parts.push({ geo: orn, matrix: U.mat(Math.sin(a) * rr, y, Math.cos(a) * rr, 0, 0, 0, 1.2, 1.2, 1.2), color: new THREE.Color(U.pick(BULB_COLORS)) });
      }
      const tors = new THREE.TorusGeometry(1, 0.06, 4, 24);
      for (const [y, r] of [[1.7, 2.55], [3.6, 1.95], [5.5, 1.35], [7.2, 0.75]]) parts.push({ geo: tors, matrix: U.mat(0, y, 0, Math.PI / 2, 0, 0.2, r, r, 1), color: new THREE.Color(0xd9b04a) });
      const body = new THREE.Mesh(U.mergeGeos(parts, true), this.mats.vc);
      g.add(body);
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshBasicMaterial({ color: 0xffe070 }));
      star.position.y = 9.1; star.scale.set(1, 1.3, 0.4); g.add(star); this.elderStar = star;
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.softDot(), color: 0xffd060, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      halo.scale.set(4, 4, 1); halo.position.y = 9.1; g.add(halo);
      // face on the bottom tier (tilted to match the slope)
      const face = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: T.elderFace(), transparent: true, alphaTest: 0.4, color: 0x9a8a80 }));
      face.position.set(0, 2.4, 1.75); face.rotation.x = -0.62; g.add(face);
      this.elderEyes = [];
      for (const sx of [-1, 1]) {
        const e = this.makeEye(0.32, 0.4, 0xffffff);
        e.position.set(sx * 0.62, 2.85, 1.55); g.add(e); this.elderEyes.push(e);
      }
      this.elder = g;
      this.scene.add(g);
      this.circles.push({ x: 0, z: 0, r: 3.0, elder: true });
    }

    makeEye(r, pupil, white = 0xffffff, mat) {
      const geo = U.mergeGeos([
        { geo: new THREE.SphereGeometry(r, 12, 8), matrix: U.mat(0, 0, 0, 0, 0, 0, 1, 1, 0.75), color: new THREE.Color(white) },
        { geo: new THREE.SphereGeometry(r * pupil, 10, 6), matrix: U.mat(0, 0, r * 0.62), color: new THREE.Color(0x050505) },
      ], true);
      const m = new THREE.Mesh(geo, mat || (this._eyeMat || (this._eyeMat = new THREE.MeshBasicMaterial({ vertexColors: true }))));
      return m;
    }

    buildGate() {
      // faces the player (−x) across the far wall of the Exit Gate District
      const g = new THREE.Group(); g.position.set(GATE.x, 0, GATE.z); g.rotation.y = -Math.PI / 2;
      const box = new THREE.BoxGeometry(1, 1, 1);
      const pil = this.mats.dark;
      for (const sx of [-1, 1]) {
        const p = new THREE.Mesh(box, pil); p.scale.set(0.8, 5, 0.8); p.position.set(sx * 2.8, 2.5, 0); g.add(p);
        const cap = new THREE.Mesh(box, this.mats.whiteSnow); cap.scale.set(0.9, 0.15, 0.9); cap.position.set(sx * 2.8, 5.05, 0); g.add(cap);
        this.addBox(GATE.x - 0.4, GATE.x + 0.4, GATE.z + sx * 2.8 - 0.4, GATE.z + sx * 2.8 + 0.4, 5);
      }
      const beam = new THREE.Mesh(box, pil); beam.scale.set(6.4, 0.7, 0.7); beam.position.set(0, 5.0, 0); g.add(beam);
      this.signLocked = T.exitSign(false); this.signOpen = T.exitSign(true);
      this.gateSignMat = new THREE.MeshBasicMaterial({ map: this.signLocked });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.0), this.gateSignMat); sign.position.set(0, 4.1, 0.42); g.add(sign);
      const bars = new THREE.Group();
      const barGeo = U.mergeGeos([
        ...Array.from({ length: 11 }, (_, i) => ({ geo: new THREE.CylinderGeometry(0.05, 0.05, 3.6, 6), matrix: U.mat(-2.2 + i * 0.44, 1.8, 0) })),
        ...[0.4, 1.8, 3.2].map((y) => ({ geo: new THREE.BoxGeometry(4.6, 0.1, 0.1), matrix: U.mat(0, y, 0) })),
      ]);
      bars.add(new THREE.Mesh(barGeo, this.mats.iron));
      g.add(bars);
      this.gate = { group: g, bars, sign };
      this.scene.add(g);
      // road beyond the gate
      g.updateMatrixWorld(true);
      for (let k = 0; k < 6; k++) this.bulbs.push({ p: new THREE.Vector3(-2.9 + k * 1.16, 5.4, 0.4).applyMatrix4(g.matrixWorld), c: 0xff3030, gate: true });
    }

    buildStringLights() {
      // catenaries over the avenues & plaza
      const spans = [];
      for (let z = -26; z <= 26; z += 6) if (Math.abs(z) > 10) spans.push([[-4.4, 4.2, z], [4.4, 4.2, z + 3]]);
      for (let x = -26; x <= 26; x += 6) if (Math.abs(x) > 10) spans.push([[x, 4.2, -4.4], [x + 3, 4.2, 4.4]]);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        spans.push([[Math.cos(a) * 10, 4.0, Math.sin(a) * 10], [0, 7.4, 0]]);
      }
      // bakery alley zig-zags, icy rings over the pond, red & gold over the road to the gate
      for (let x = -68; x <= -34; x += 6) spans.push([[x, 4.2, -10.2], [x + 3, 4.2, 10.2]]);
      const icy = new Set();
      (this.pondPosts || []).forEach(([x, z], i, arr) => {
        const [x2, z2] = arr[(i + 1) % arr.length];
        icy.add(spans.length); spans.push([[x, 3.8, z], [x2, 3.8, z2]]);
        icy.add(spans.length); spans.push([[x, 3.8, z], [-12, 6.2, -60]]);
      });
      for (const x of [34, 44, 54, 62]) spans.push([[x, 3.9, -51.2], [x + 5, 3.9, -58.8]]);
      const wire = [];
      for (let si = 0; si < spans.length; si++) {
        const [a, b] = spans[si];
        const n = Math.max(8, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.45));
        let prev = null;
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          const p = new THREE.Vector3(U.lerp(a[0], b[0], t), U.lerp(a[1], b[1], t) - Math.sin(t * Math.PI) * 0.7, U.lerp(a[2], b[2], t));
          if (i > 0 && i < n) this.bulbs.push({ p, c: icy.has(si) ? ICE_COLORS[i % ICE_COLORS.length] : BULB_COLORS[i % BULB_COLORS.length] });
          if (prev) wire.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
          prev = p;
        }
      }
      // poles at span ends
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
      this.scene.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x111111 })));
    }

    /** All bulbs: one InstancedMesh + one additive Points cloud for halos. */
    buildBulbs() {
      const n = this.bulbs.length;
      const geo = new THREE.SphereGeometry(0.07, 6, 4);
      const inst = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
      const hp = new Float32Array(n * 3), hc = new Float32Array(n * 3);
      const c = new THREE.Color();
      this.bulbs.forEach((b, i) => {
        inst.setMatrixAt(i, U.mat(b.p.x, b.p.y, b.p.z, 0, 0, 0, b.big ? 2.5 : 1, b.big ? 2.5 : 1, b.big ? 2.5 : 1));
        c.setHex(b.c); inst.setColorAt(i, c);
        hp.set([b.p.x, b.p.y, b.p.z], i * 3); hc.set([c.r, c.g, c.b], i * 3);
        b.phase = R() * 10; b.base = c.clone();
      });
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
      const hg = new THREE.BufferGeometry();
      hg.setAttribute('position', new THREE.BufferAttribute(hp, 3));
      hg.setAttribute('color', new THREE.BufferAttribute(hc, 3));
      const halos = new THREE.Points(hg, new THREE.PointsMaterial({ size: 0.7, map: T.softDot(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
      this.scene.add(halos);
      this.bulbInst = inst; this.bulbHalos = halos;
    }

    buildSky() {
      const sky = new THREE.Mesh(new THREE.SphereGeometry(80, 24, 12), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = mix(vec3(0.10,0.085,0.17), vec3(0.015,0.02,0.06), smoothstep(-0.05,0.6,h)); gl_FragColor = vec4(c,1.); }',
      }));
      sky.renderOrder = -10; this.scene.add(sky); this.sky = sky;
      const sp = [];
      for (let i = 0; i < 700; i++) {
        const a = R() * Math.PI * 2, e = U.rand(0.12, 1.4), r = 76;
        sp.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r);
      }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
      this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.2, sizeAttenuation: false, color: 0xd8e0ff, fog: false }));
      this.scene.add(this.stars);
      const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.softDot(), color: 0xe8eeff, fog: false }));
      moon.scale.set(9.5, 9.5, 1); moon.position.set(-30, 50, -42); this.scene.add(moon);
      this.skyObjs = [sky, this.stars, moon];
    }

    buildSnowfall(n) {
      const N = 1600;
      const p = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) { p[i * 3] = U.rand(-20, 20); p[i * 3 + 1] = U.rand(0, 14); p[i * 3 + 2] = U.rand(-20, 20); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      g.setDrawRange(0, n);
      this.snow = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.09, map: T.softDot(), transparent: true, depthWrite: false, color: 0xeef3ff, opacity: 0.9 }));
      this.snow.frustumCulled = false;
      this.scene.add(this.snow);
    }
    setSnowCount(n) { this.snow.geometry.setDrawRange(0, n); }

    /** Gingerbread men: extruded cookie + icing, merged into one mesh each. */
    buildGingerbread() {
      const sh = new THREE.Shape();
      sh.absarc(0, 0.62, 0.15, 0, Math.PI * 2, false);
      const body = new THREE.Shape();
      body.moveTo(-0.1, 0.5); body.lineTo(-0.3, 0.45); body.quadraticCurveTo(-0.36, 0.38, -0.3, 0.33);
      body.lineTo(-0.12, 0.33); body.lineTo(-0.2, 0.0); body.quadraticCurveTo(-0.16, -0.06, -0.08, -0.02);
      body.lineTo(0, 0.14); body.lineTo(0.08, -0.02); body.quadraticCurveTo(0.16, -0.06, 0.2, 0.0);
      body.lineTo(0.12, 0.33); body.lineTo(0.3, 0.33); body.quadraticCurveTo(0.36, 0.38, 0.3, 0.45);
      body.lineTo(0.1, 0.5); body.closePath();
      const ex = { depth: 0.06, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 12 };
      const brown = new THREE.Color(0xa0582a), icing = new THREE.Color(0xffffff), red = new THREE.Color(0xd0102a);
      const sph = new THREE.SphereGeometry(0.025, 6, 4);
      const parts = [
        { geo: new THREE.ExtrudeGeometry(sh, ex), matrix: U.mat(0, 0, -0.03), color: brown },
        { geo: new THREE.ExtrudeGeometry(body, ex), matrix: U.mat(0, 0, -0.03), color: brown },
        { geo: sph, matrix: U.mat(-0.05, 0.66, 0.06), color: icing },
        { geo: sph, matrix: U.mat(0.05, 0.66, 0.06), color: icing },
        { geo: new THREE.TorusGeometry(0.06, 0.012, 4, 10, Math.PI), matrix: U.mat(0, 0.6, 0.06, 0, 0, Math.PI), color: icing },
        { geo: sph, matrix: U.mat(0, 0.42, 0.06, 0, 0, 0, 1.3, 1.3, 1.3), color: red },
        { geo: sph, matrix: U.mat(0, 0.32, 0.06, 0, 0, 0, 1.3, 1.3, 1.3), color: icing },
        { geo: sph, matrix: U.mat(0, 0.22, 0.06, 0, 0, 0, 1.3, 1.3, 1.3), color: red },
        { geo: new THREE.BoxGeometry(0.1, 0.018, 0.02), matrix: U.mat(-0.26, 0.39, 0.06, 0, 0, 0.1), color: icing },
        { geo: new THREE.BoxGeometry(0.1, 0.018, 0.02), matrix: U.mat(0.26, 0.39, 0.06, 0, 0, -0.1), color: icing },
      ];
      this.gingerGeo = U.mergeGeos(parts, true);
      this.gingerMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x3a1a06 });
      this.gingerGlowMat = new THREE.SpriteMaterial({ map: T.softDot(), color: 0xffb050, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.7 });
      // beacon: a faint pillar of light that ignores the fog, so you can find them across zones
      const beamGeo = new THREE.CylinderGeometry(0.22, 0.32, 16, 8, 1, true); beamGeo.translate(0, 8, 0);
      const beamMat = (o) => new THREE.MeshBasicMaterial({ color: 0xffc060, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
      this.beamFar = beamMat(0.07); this.beamNear = beamMat(0.22);
      for (let i = 0; i < 16; i++) {
        const g = new THREE.Group();
        const m = new THREE.Mesh(this.gingerGeo, this.gingerMat); m.scale.setScalar(1.5); m.position.y = -0.4; g.add(m);
        const glow = new THREE.Sprite(this.gingerGlowMat); glow.scale.set(1.8, 1.8, 1); glow.position.y = 0.1; g.add(glow);
        const beam = new THREE.Mesh(beamGeo, this.beamFar); beam.position.y = -0.9; beam.renderOrder = 2; g.add(beam);
        g.visible = false; this.scene.add(g);
        this.ginger.push({ group: g, mesh: m, beam, x: 0, z: 0, active: false, phase: R() * 6 });
      }
      this.gingerSpots = GINGER_SPOTS;
    }

    /** First-person Candy Cane Shooter, parented to the market camera. */
    buildWeapon() {
      const g = new THREE.Group();
      const candy = T.candy(); candy.repeat.set(1, 4);
      const cm = new THREE.MeshLambertMaterial({ map: candy, emissive: 0x220406 });
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.6, 14), cm);
      barrel.rotation.x = Math.PI / 2; barrel.position.z = -0.22; g.add(barrel);
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.036, 8, 18, Math.PI), cm);
      hook.rotation.y = Math.PI / 2; hook.position.set(0, -0.085, 0.08); hook.rotation.z = Math.PI / 2; g.add(hook);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.042, 0.07, 14), new THREE.MeshLambertMaterial({ color: 0xd0102a, emissive: 0x300000 }));
      tip.rotation.x = Math.PI / 2; tip.position.z = -0.53; g.add(tip);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.045, 24), new THREE.MeshLambertMaterial({ map: T.peppermint(), emissive: 0x200404 }));
      drum.rotation.z = Math.PI / 2; drum.position.set(0, -0.075, -0.16); g.add(drum);
      const sight = new THREE.Mesh(new THREE.OctahedronGeometry(0.025), new THREE.MeshBasicMaterial({ color: 0xffd040 }));
      sight.position.set(0, 0.05, -0.45); g.add(sight);
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.012, 6, 10), new THREE.MeshLambertMaterial({ color: 0x1d8f3a }));
      bow.position.set(0, 0.04, -0.05); g.add(bow);
      // His Lordship's own sleeve, cuff and signet (dressed by applyLook)
      this.armMats = { sleeve: new THREE.MeshLambertMaterial({ map: T.velvet('#7a0f1e') }), cuff: new THREE.MeshLambertMaterial({ map: T.ermine() }), skin: new THREE.MeshLambertMaterial({ color: 0xe2b79a }), gem: new THREE.MeshBasicMaterial({ color: 0xc0101e }) };
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), this.armMats.skin); hand.scale.set(1, 0.85, 1.3); hand.position.set(0, -0.08, 0.06); g.add(hand);
      const ring = new THREE.Mesh(new THREE.OctahedronGeometry(0.014), this.armMats.gem); ring.position.set(-0.03, -0.04, 0.02); g.add(ring);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.06, 12), this.armMats.cuff); cuff.rotation.x = Math.PI / 2 - 0.5; cuff.position.set(0.02, -0.12, 0.14); g.add(cuff);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.062, 0.5, 12), this.armMats.sleeve); sleeve.rotation.x = Math.PI / 2 - 0.5; sleeve.position.set(0.05, -0.24, 0.36); g.add(sleeve);
      g.position.set(0.24, -0.22, -0.42);
      this.camera.add(g);
      this.weapon = { group: g, drum, base: g.position.clone(), recoil: 0, ammo: 24, mag: 24, reloadT: 0, cool: 0, flashT: 0 };
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.sparkle(), color: 0xffe0e8, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false }));
      flash.position.set(0, 0, -0.62); flash.scale.set(0.35, 0.35, 1); flash.visible = false; g.add(flash);
      this.weapon.flash = flash;
    }

    /** Particle systems, debris, tracers, quips. */
    buildFx() {
      const mk = (N, additive, size) => {
        const pos = new Float32Array(N * 3).fill(-999), col = new Float32Array(N * 3);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
        const pts = new THREE.Points(geo, new THREE.PointsMaterial({
          size, map: T.softDot(), vertexColors: true, transparent: true, depthWrite: false,
          blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, alphaTest: additive ? 0 : 0.3,
        }));
        pts.frustumCulled = false; this.scene.add(pts);
        return { pts, pos, col, vel: new Float32Array(N * 3), life: new Float32Array(N), max: new Float32Array(N), base: new Float32Array(N * 3), N, i: 0, additive, grav: additive ? -2 : -9 };
      };
      this.sparks = mk(600, true, 0.22);
      this.bits = mk(900, false, 0.13);
      // debris chunks (tree tiers flying apart)
      const coneG = new THREE.ConeGeometry(0.8, 0.9, 8);
      this.debrisMat = new THREE.MeshLambertMaterial({ color: 0x1f6b35 });
      this.debris = [];
      for (let i = 0; i < 24; i++) {
        const m = new THREE.Mesh(coneG, this.debrisMat); m.visible = false; this.scene.add(m);
        this.debris.push({ m, v: new THREE.Vector3(), av: new THREE.Vector3(), life: 0 });
      }
      // tracers
      this.tracers = [];
      const tg = new THREE.CylinderGeometry(0.018, 0.018, 1, 5); tg.translate(0, 0.5, 0);
      for (let i = 0; i < 8; i++) {
        const m = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: i % 2 ? 0xff4050 : 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        m.visible = false; this.scene.add(m); this.tracers.push({ m, life: 0 });
      }
      this.quips = [];
      for (let i = 0; i < 4; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })); s.visible = false; this.scene.add(s);
        this.quips.push({ s, life: 0 });
      }
    }

    emit(sys, x, y, z, vx, vy, vz, color, life) {
      const k = sys.i; sys.i = (sys.i + 1) % sys.N;
      sys.pos[k * 3] = x; sys.pos[k * 3 + 1] = y; sys.pos[k * 3 + 2] = z;
      sys.vel[k * 3] = vx; sys.vel[k * 3 + 1] = vy; sys.vel[k * 3 + 2] = vz;
      const c = color;
      sys.base[k * 3] = c.r; sys.base[k * 3 + 1] = c.g; sys.base[k * 3 + 2] = c.b;
      sys.col[k * 3] = c.r; sys.col[k * 3 + 1] = c.g; sys.col[k * 3 + 2] = c.b;
      sys.life[k] = life; sys.max[k] = life;
    }
    burst(sys, x, y, z, n, speed, colors, life = 1, up = 2) {
      const c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        c.setHex(U.pick(colors));
        const a = R() * Math.PI * 2, e = R() * 2 - 1, s = speed * (0.3 + R() * 0.7);
        this.emit(sys, x, y, z, Math.cos(a) * s * Math.sqrt(1 - e * e), Math.abs(e) * s + up * R(), Math.sin(a) * s * Math.sqrt(1 - e * e), c, life * (0.5 + R() * 0.7));
      }
    }
    updateFx(dt) {
      for (const sys of [this.sparks, this.bits]) {
        const { pos, vel, life, max, col, base } = sys;
        let any = false;
        for (let k = 0; k < sys.N; k++) {
          if (life[k] <= 0) continue;
          any = true;
          life[k] -= dt;
          if (life[k] <= 0) { pos[k * 3 + 1] = -999; continue; }
          vel[k * 3 + 1] += sys.grav * dt;
          if (!sys.additive) { vel[k * 3] *= 0.985; vel[k * 3 + 2] *= 0.985; }
          pos[k * 3] += vel[k * 3] * dt; pos[k * 3 + 1] += vel[k * 3 + 1] * dt; pos[k * 3 + 2] += vel[k * 3 + 2] * dt;
          if (pos[k * 3 + 1] < 0.03) { pos[k * 3 + 1] = 0.03; vel[k * 3 + 1] *= -0.25; vel[k * 3] *= 0.6; vel[k * 3 + 2] *= 0.6; }
          if (sys.additive) { const f = life[k] / max[k]; col[k * 3] = base[k * 3] * f; col[k * 3 + 1] = base[k * 3 + 1] * f; col[k * 3 + 2] = base[k * 3 + 2] * f; }
        }
        if (any || sys.dirty) {
          sys.pts.geometry.attributes.position.needsUpdate = true;
          sys.pts.geometry.attributes.color.needsUpdate = true;
          sys.dirty = any;
        }
      }
      for (const d of this.debris) {
        if (d.life <= 0) continue;
        d.life -= dt;
        d.v.y -= 12 * dt;
        d.m.position.addScaledVector(d.v, dt);
        if (d.m.position.y < 0.3) { d.m.position.y = 0.3; d.v.y *= -0.3; d.v.x *= 0.7; d.v.z *= 0.7; }
        d.m.rotation.x += d.av.x * dt; d.m.rotation.z += d.av.z * dt;
        const s = Math.min(1, d.life / 0.5) * d.s;
        d.m.scale.setScalar(Math.max(0.001, s));
        if (d.life <= 0) d.m.visible = false;
      }
      for (const t of this.tracers) {
        if (t.life <= 0) continue;
        t.life -= dt; t.m.material.opacity = Math.max(0, t.life / 0.09);
        if (t.life <= 0) t.m.visible = false;
      }
      for (const q of this.quips) {
        if (q.life <= 0) continue;
        q.life -= dt; q.s.position.y += dt * 0.6;
        q.s.material.opacity = Math.min(1, q.life / 0.5);
        if (q.life <= 0) q.s.visible = false;
      }
    }

    /* ---------- Christmas-tree NPC assets ---------- */
    buildTreeAssets() {
      this.variantGeos = T.FACE_VARIANTS.map((v, vi) => {
        const parts = [];
        const body = new THREE.Color(v.body);
        const potCol = new THREE.Color([0xb3121b, 0xd9b04a, 0x7a3a1a, 0xe8e8e8, 0x8a1a6a, 0x2a4a8a][vi]);
        parts.push({ geo: new THREE.CylinderGeometry(0.34, 0.26, 0.4, 10), matrix: U.mat(0, 0.2, 0), color: potCol });
        parts.push({ geo: new THREE.CylinderGeometry(0.36, 0.36, 0.06, 10), matrix: U.mat(0, 0.4, 0), color: potCol.clone().multiplyScalar(0.7) });
        parts.push({ geo: new THREE.CylinderGeometry(0.1, 0.12, 0.25, 6), matrix: U.mat(0, 0.5, 0), color: new THREE.Color(0x4a2c16) });
        const tiers = [[1.0, 1.3, 1.15], [0.74, 0.95, 1.85], [0.48, 0.75, 2.35]];
        tiers.forEach(([r, h, y], i) => parts.push({ geo: new THREE.ConeGeometry(r, h, 10), matrix: U.mat(0, y, 0, 0, i * 0.3, 0), color: body.clone().multiplyScalar(1 + i * 0.12) }));
        // ornaments (keep the face area clear)
        const orn = new THREE.SphereGeometry(0.065, 6, 5);
        for (let i = 0; i < 14; i++) {
          const ti = i % 3, [r, h, y] = tiers[ti];
          const yy = y - h / 2 + 0.1 + R() * h * 0.6;
          const rr = (r * (y + h / 2 - yy)) / h + 0.02;
          let a = R() * Math.PI * 2;
          if (ti === 0 && Math.cos(a) > 0.35) a += Math.PI; // back side for the face tier
          parts.push({ geo: orn, matrix: U.mat(Math.sin(a) * rr, yy, Math.cos(a) * rr), color: new THREE.Color(U.pick(BULB_COLORS)) });
        }
        const tor = new THREE.TorusGeometry(1, 0.025, 4, 18);
        parts.push({ geo: tor, matrix: U.mat(0, 1.62, 0, Math.PI / 2 + 0.15, 0, 0, 0.66, 0.66, 1), color: new THREE.Color(vi % 2 ? 0xd9d9e8 : 0xd9b04a) });
        parts.push({ geo: tor, matrix: U.mat(0, 2.2, 0, Math.PI / 2 - 0.12, 0, 0, 0.4, 0.4, 1), color: new THREE.Color(vi % 2 ? 0xd9b04a : 0xd9d9e8) });
        return U.mergeGeos(parts, true);
      });
      this.treeBodyMat = new THREE.MeshLambertMaterial({ vertexColors: true });
      this.treeFlashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      this.starMat = new THREE.MeshBasicMaterial({ color: 0xffe070 });
      this.starGeo = new THREE.OctahedronGeometry(0.16); this.starGeo.scale(1, 1.3, 0.45);
      this.faceGeo = new THREE.PlaneGeometry(0.95, 0.95);
      this.faceMats = T.FACE_VARIANTS.map((v, vi) => [false, true].map((open) => new THREE.MeshLambertMaterial({ map: T.treeFace(vi, open), transparent: true, alphaTest: 0.35, emissive: 0x222222 })));
      this.eyeMat = new THREE.MeshBasicMaterial({ vertexColors: true });
      this.eyeGeos = T.FACE_VARIANTS.map((v, vi) => {
        const pupil = vi === 3 ? 0.22 : vi === 1 ? 0.6 : 0.48;
        return [v.eye, vi === 5 ? v.eye * 1.35 : v.eye].map((r) => this.makeEye(r, pupil, vi === 1 ? 0xdde8ff : 0xffffff, this.eyeMat).geometry);
      });
    }

    makeTree() {
      const t = { group: new THREE.Group(), alive: false };
      const g = t.group;
      t.body = new THREE.Mesh(this.variantGeos[0], this.treeBodyMat); g.add(t.body);
      t.star = new THREE.Mesh(this.starGeo, this.starMat); t.star.position.y = 2.86; g.add(t.star);
      t.face = new THREE.Mesh(this.faceGeo, this.faceMats[0][0]);
      // face sits on the big bottom tier, tilted back to follow the cone
      const tilt = 0.58;
      t.face.position.set(0, 1.02, 0.66); t.face.rotation.x = -tilt; g.add(t.face);
      t.eyes = [new THREE.Mesh(this.eyeGeos[0][0], this.eyeMat), new THREE.Mesh(this.eyeGeos[0][1], this.eyeMat)];
      t.eyes.forEach((e) => g.add(e));
      t.tilt = tilt;
      t.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
      t.bubble.center.set(0.5, 0); t.bubble.visible = false; g.add(t.bubble);
      g.visible = false;
      this.scene.add(g);
      return t;
    }

    spawnTree(x, z, opts = {}) {
      let t = this.trees.find((tt) => !tt.alive && !tt.dying);
      if (!t) { t = this.makeTree(); this.trees.push(t); }
      const v = opts.variant !== undefined ? opts.variant : U.randi(0, 5);
      this.setupTree(t, x, z, v, U.rand(0.9, 1.15) * (opts.scale || 1), opts);
      this.burst(this.bits, x, 0.2, z, 24, 3, [0xffffff, 0xdde6ff], 1.2, 3);
      return t;
    }

    /** Dress a pooled tree as variant v at (x, z). */
    setupTree(t, x, z, v, scale, opts = {}) {
      const V = T.FACE_VARIANTS[v];
      t.variant = v; t.V = V;
      t.body.geometry = this.variantGeos[v];
      t.body.material = this.treeBodyMat;
      t.face.material = this.faceMats[v][0];
      t.eyes[0].geometry = this.eyeGeos[v][0]; t.eyes[1].geometry = this.eyeGeos[v][1];
      const ey = 1.17, ez = 0.6;
      t.eyes[0].position.set(-V.eyeGap, ey, ez); t.eyes[1].position.set(V.eyeGap, ey + (v === 5 ? 0.02 : 0), ez);
      t.x = x; t.z = z; t.y = -2.6; t.spawnT = 0.9;
      t.scale = scale;
      t.group.scale.setScalar(t.scale);
      t.yaw = Math.atan2(this.player.x - x, this.player.z - z);
      const W = this.mode === 'endless' ? this.wave.n : 1 + this.stats.collected * 0.25;
      t.maxHp = this.mode === 'endless' ? Math.min(7, 2 + Math.floor(W / 2)) : 3;
      t.hp = t.maxHp;
      t.speed = (this.mode === 'endless' ? Math.min(3.3, 1.7 + W * 0.13) : 1.7 + this.stats.collected * 0.12) * U.rand(0.85, 1.15);
      t.hop = R(); t.state = 'walk'; t.alive = true; t.dying = false;
      t.lineT = U.rand(1, 4); t.talkT = 0; t.flashT = 0; t.blinkT = U.rand(1, 4); t.mouthT = 0;
      t.bubbleT = 0; t.stuckT = 0; t.side = R() < 0.5 ? -1 : 1; t.sideT = 0; t.lastD = 999;
      t.wander = opts.wander || false; t.wx = x; t.wz = z;
      t.goofy = false; t.navL = null; t.net = null; t.star.visible = true;
      if (t.extra) { t.group.remove(t.extra); t.extra = null; }
      t.group.visible = true; t.bubble.visible = false;
      return t;
    }

    say(t, text, dur = 2.6) {
      const b = T.bubble(text, 'tree');
      t.bubble.material.map = b.tex; t.bubble.material.needsUpdate = true;
      const h = 0.62 + Math.min(0.5, (b.h - 90) / 400);
      t.bubbleS = [h * b.aspect, h];
      t.bubble.position.set(0, 3.05, 0);
      t.bubble.visible = true; t.bubbleT = dur; t.bubblePop = 0;
      t.mouthT = Math.min(dur, 0.5 + text.length * 0.045);
      if (this.netOut && (this.mode === 'escape' || this.mode === 'endless')) this.netOut({ k: 'say', i: this.trees.indexOf(t), x: text });
      if (this.mode === 'escape' || this.mode === 'endless') {
        const d = Math.hypot(t.x - this.player.x, t.z - this.player.z);
        const vol = U.clamp(1.3 - d / 12, 0.15, 1);
        LA.Audio.voice(text, t.V.pitch, vol);
        if (d < 6) LA.Audio.speak(text, t.V.pitch);
        LA.emit('market:say', { text, variant: t.variant });
      }
    }

    killTree(t, dir) {
      if (this.netOut) this.netOut({ k: 'kill', i: this.trees.indexOf(t), d: [r2(dir.x), r2(dir.z)] });
      t.alive = false;
      t.group.visible = false;
      this.stats.felled++;
      const x = t.x, z = t.z, s = t.scale;
      // tiers fly apart
      let n = 0;
      for (const d of this.debris) {
        if (d.life > 0) continue;
        const k = n++;
        d.m.visible = true; d.life = 1.3; d.s = [1.1, 0.85, 0.6][k] * s;
        d.m.position.set(x, [1.15, 1.85, 2.35][k] * s, z);
        d.m.rotation.set(0, 0, 0);
        d.v.set(dir.x * 3 + U.rand(-3, 3), U.rand(3, 7), dir.z * 3 + U.rand(-3, 3));
        d.av.set(U.rand(-8, 8), 0, U.rand(-8, 8));
        if (n >= 3) break;
      }
      this.debrisMat.color.setHex(t.V.body);
      this.burst(this.bits, x, 1.3 * s, z, 70, 6, [0x1f6b35, 0x2a8a45, 0x154a26, 0x3aa050], 1.8, 3);
      this.burst(this.bits, x, 1.6 * s, z, 30, 5, BULB_COLORS, 2.2, 4);
      this.burst(this.sparks, x, 1.5 * s, z, 40, 6, [0xffffff, 0xffd040, 0xff4060], 0.7, 2);
      // death quip floating up
      const q = this.quips.find((qq) => qq.life <= 0);
      if (q) {
        const b = T.bubble(U.pick(DEATH_LINES), 'quip');
        q.s.material.map = b.tex; q.s.material.needsUpdate = true; q.s.material.opacity = 1;
        q.s.scale.set(0.55 * b.aspect, 0.55, 1); q.s.position.set(x, 2.6 * s, z); q.s.visible = true; q.life = 1.8;
      }
      LA.Audio.treeBreak();
      LA.emit('market:kill', { felled: this.stats.felled });
      if (this.mode === 'endless' && this.role !== 'client') this.wave.alive--;
      this.hudDirty = true;
    }

    /* ======================= RESET / MODES ======================= */
    reset(mode) {
      this.mode = mode;
      this.time = 0;
      const p = this.player;
      Object.assign(p, { x: 0, z: 24, yaw: 0, pitch: 0, bob: 0, speed: 0, patience: 100, drainT: 0, vx: 0, vz: 0, trapped: false, freeT: 0 });
      if (this.role && this.localSlot != null) p.x = [-1.5, 1.5, -4.5, 4.5][this.localSlot] || 0; // the team starts side by side
      const total = mode === 'escape' ? this.gingerTotal : 0;
      Object.assign(this.stats, { collected: 0, total, felled: 0, wave: 0, time: 0, shots: 0, hits: 0 });
      this.msgs = [];
      for (const t of this.trees) { t.alive = false; t.dying = false; t.group.visible = false; t.navL = null; }
      for (const d of this.debris) { d.life = 0; d.m.visible = false; }
      this.gateOpen = false; this.gate.bars.position.y = 0; this.gateSignMat.map = this.signLocked; this.gateLight.color.setHex(0xff3030);
      this.bulbs.forEach((b) => { if (b.gate) b.base.setHex(0xff3030); });
      Object.assign(this.weapon, { ammo: 24, reloadT: 0, cool: 0, recoil: 0 });
      this.ginger.forEach((g) => { g.active = false; g.group.visible = false; });
      this.wave = { n: 0, toSpawn: 0, alive: 0, breakT: 3, state: 'break' };
      this.spawnT = 3; this.defeated = false; this.won = false;
      this.weapon.group.visible = mode === 'escape' || mode === 'endless';
      this.zone = this.zoneAt(p.x, p.z);
      for (const o of this.others.values()) {
        Object.assign(o, { patience: 100, drainT: 0, trapped: false, freeT: 0 });
        o.parts.group.visible = mode === 'escape' || mode === 'endless';
      }
      if (mode === 'escape') {
        if (this.role !== 'client') this.placeEscapeGinger(total);
        this.msg('COLLECT ' + total + ' GINGERBREAD MEN', 4, '#ffd27a', false);
        this.msg('FOLLOW THE BEACONS, THEN FIND THE EXIT GATE', 4, '#ffffff', false);
        if (this.role !== 'client') for (let i = 0; i < 3; i++) { const sp = this.spawnPoint(); this.spawnTree(sp[0], sp[1]); }
      } else if (mode === 'endless') {
        this.msg('ENDLESS MODE', 3, '#ff6b6b', false);
        this.msg('SURVIVE THE SMALL TALK', 3, '#ffffff', false);
      } else if (mode === 'attract') {
        // attract: a few wanderers around the plaza
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2, r = U.rand(5, 9);
          const t = this.spawnTree(Math.cos(a) * r, Math.sin(a) * r, { wander: true, variant: i });
          t.y = 0; t.spawnT = 0;
        }
      }
      this.hudDirty = true;
    }

    /** Spread the gingerbread over all four zones (at least two per zone). */
    placeEscapeGinger(total) {
      const spots = U.shuffle(this.gingerSpots.filter((s) => !this.blocked(s[0], s[1], 0.7))), chosen = [];
      const far = (s) => chosen.every((c) => Math.hypot(c[0] - s[0], c[1] - s[1]) > 9);
      for (let z = 0; z < ZONES.length; z++) {
        let n = 0;
        for (const s of spots) { if (n >= 2) break; if (s[2] === z && far(s)) { chosen.push(s); n++; } }
      }
      for (const s of spots) { if (chosen.length >= total) break; if (!chosen.includes(s) && far(s)) chosen.push(s); }
      for (const s of spots) { if (chosen.length >= total) break; if (!chosen.includes(s)) chosen.push(s); }
      chosen.slice(0, total).forEach((s, i) => this.placeGinger(i, s[0], s[1]));
    }

    placeGinger(i, x, z) {
      const g = this.ginger[i];
      g.x = x; g.z = z; g.active = true; g.group.visible = true; g.group.position.set(x, 0.9, z);
    }

    /** A spawn point out of sight of every Lord Al (>15 m) but not too far from one (<42 m). */
    spawnPoint() {
      const T2 = this.targets();
      const ok = SPAWNS.filter((s) => {
        let near = 1e9;
        for (const p of T2) { const d = Math.hypot(s[0] - p.x, s[1] - p.z); if (d < 15) return false; near = Math.min(near, d); }
        return near < 42;
      });
      const pick = U.pick(ok.length ? ok : SPAWNS);
      return [pick[0], pick[1]];
    }

    /** global=false keeps the message on this screen only (multiplayer host otherwise shares it). */
    msg(text, dur = 2.5, color = '#ffffff', global = true) {
      this.msgs.push({ text, t: dur, dur, color });
      if (this.msgs.length > 3) this.msgs.shift();
      this.hudDirty = true;
      if (global && this.netOut) this.netOut({ k: 'msg', x: text, d: dur, c: color });
    }

    /* ======================= UPDATE ======================= */
    /** input: {mx, mz, dx, dy, fire, interact, reload, sprint} */
    update(dt, input, active) {
      this.time += dt;
      const p = this.player, client = this.role === 'client';
      const playing = this.mode === 'escape' || this.mode === 'endless';
      if (this.mode === 'attract') this.updateAttract(dt);
      else if (playing && active) this.updatePlayer(dt, input);
      if (this.mode !== 'cutscene') this.updateCamera(dt);
      if (playing && active && !client) this.updateDirector(dt);
      if (client && playing) this.updateTreesNet(dt);
      else this.updateTrees(dt, (active && playing) || this.mode === 'attract', this.mode === 'cutscene');
      this.updateOthers(dt);
      this.updateGinger(dt, input, active && playing);
      this.updateWorld(dt, active && playing);
      this.updateFx(dt);
      if (playing && active) {
        this.stats.time += dt;
        if (!client) {
          for (const t of this.targets()) {
            if (t.drainT > 0) t.drainT -= dt;
            else if (t.patience < 100 && !t.trapped) { t.patience = Math.min(100, t.patience + 7 * dt); if (t === p) this.hudDirty = true; }
          }
          this.updateTrapped(dt);
        } else if (p.drainT > 0) p.drainT -= dt;
      }
      // HUD redraw throttled to ~20 Hz when animating
      this.hudTimer -= dt;
      if (this.hitMarkT > 0) this.hitMarkT -= dt;
      for (const m of this.msgs) m.t -= dt;
      if (this.msgs.length && this.msgs[0].t <= 0) { this.msgs.shift(); this.hudDirty = true; }
      this.drainVis = U.damp(this.drainVis, p.drainT > 0 || p.trapped ? 1 : 0, 6, dt);
      const animating = this.msgs.length || this.hitMarkT > 0 || this.drainVis > 0.02 || this.weapon.reloadT > 0 || this.mode === 'attract' || this.bootT >= 0 || p.trapped;
      if ((this.hudDirty || animating) && this.hudTimer <= 0 && this.mode !== 'cutscene') { this.drawHud(); this.hudDirty = false; this.hudTimer = 0.05; }
    }

    /** Solo: out of patience = talked to death. Multiplayer: you're TRAPPED until teammates
        shoot the trees talking at you; the team loses only when everyone is trapped at once. */
    updateTrapped(dt) {
      const all = this.targets();
      if (!this.role) {
        if (this.player.patience <= 0 && !this.defeated) { this.defeated = true; LA.emit('market:defeat'); }
        return;
      }
      let trappedN = 0;
      for (const t of all) {
        if (!t.trapped && t.patience <= 0) { t.trapped = true; t.freeT = 0; this.msg(t.name.toUpperCase() + ' IS TRAPPED IN SMALL TALK!', 3, '#ff6b6b'); if (t === this.player) this.hudDirty = true; }
        if (t.trapped) {
          let talked = false;
          for (const tr of this.trees) if (tr.alive && tr.state === 'talk' && Math.hypot(tr.x - t.x, tr.z - t.z) < 2.7 * tr.scale) { talked = true; break; }
          t.freeT = talked ? 0 : t.freeT + dt;
          if (t.freeT > 1.5) { t.trapped = false; t.patience = 35; this.msg(t.name.toUpperCase() + ' BROKE FREE!', 2.5, '#7dff9a'); }
          else trappedN++;
        }
      }
      if (trappedN >= all.length && !this.defeated) { this.defeated = true; LA.emit('market:defeat'); }
    }

    updateAttract(dt) {
      const a = this.time * 0.08;
      this.player.x = Math.sin(a) * 15; this.player.z = Math.cos(a) * 15;
    }

    updatePlayer(dt, inp) {
      const p = this.player, w = this.weapon;
      const sens = 0.0022 * U.settings.sensitivity;
      p.yaw -= inp.dx * sens; p.pitch -= inp.dy * sens;
      p.pitch = U.clamp(p.pitch, -1.35, 1.35);
      // movement (camera-relative); trapped Lord Als can only look and shoot
      let mx = p.trapped ? 0 : inp.mx, mz = p.trapped ? 0 : inp.mz;
      const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
      const sp = inp.sprint ? 7.2 : 4.9;
      const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
      const tvx = (-sin * mz + cos * mx) * sp, tvz = (-cos * mz - sin * mx) * sp;
      p.vx = U.damp(p.vx, tvx, 12, dt); p.vz = U.damp(p.vz, tvz, 12, dt);
      const px = p.x, pz = p.z;
      p.x += p.vx * dt; p.z += p.vz * dt;
      this.resolve(p, 0.4, true, px, pz);
      p.speed = Math.hypot(p.vx, p.vz);
      p.bob += p.speed * dt * 1.9;
      // shooting
      w.cool -= dt;
      if (w.reloadT > 0) {
        w.reloadT -= dt;
        if (w.reloadT <= 0) { w.ammo = w.mag; this.hudDirty = true; }
      } else if (inp.reload && w.ammo < w.mag) this.startReload();
      if (inp.fire && w.cool <= 0 && w.reloadT <= 0) {
        if (w.ammo > 0) this.fire();
        else { this.startReload(); }
      }
      w.recoil = U.damp(w.recoil, 0, 14, dt);
      if (w.flashT > 0) { w.flashT -= dt; if (w.flashT <= 0) { w.flash.visible = false; this.muzzleLight.intensity = 0; } }
    }

    startReload() {
      const w = this.weapon;
      if (w.reloadT > 0) return;
      w.reloadT = 1.15; LA.Audio.reload(); LA.emit('market:reload'); this.hudDirty = true;
    }

    fire() {
      const w = this.weapon, p = this.player;
      w.cool = 0.15; w.ammo--; w.recoil = 1; w.flashT = 0.05;
      w.flash.visible = true; w.flash.material.rotation = R() * 3;
      this.muzzleLight.intensity = 25;
      p.pitch += 0.012; p.yaw += U.rand(-0.004, 0.004);
      this.stats.shots++;
      LA.Audio.shoot();
      LA.emit('market:shoot');
      // hitscan from the screen centre
      const o = this.camera.getWorldPosition(this.tmpV);
      const d = this.camera.getWorldDirection(this.tmpV2);
      let best = 60, hitTree = null;
      for (const t of this.trees) {
        if (!t.alive || t.spawnT > 0.3) continue;
        for (const [hy, hr] of [[1.1, 0.95], [1.9, 0.62], [2.45, 0.4]]) {
          const cx = t.x, cy = t.y + hy * t.scale, cz = t.z, r = hr * t.scale;
          const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz;
          const b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r;
          const disc = b * b - c;
          if (disc < 0) continue;
          const tt = -b - Math.sqrt(disc);
          if (tt > 0 && tt < best) { best = tt; hitTree = t; }
        }
      }
      // obstacles block shots
      for (const bx of this.boxes) {
        const tt = rayBox(o, d, bx.minX, 0, bx.minZ, bx.maxX, bx.h, bx.maxZ);
        if (tt > 0 && tt < best) { best = tt; hitTree = null; }
      }
      const el = rayCyl(o, d, 0, 0, 2.6, 9);
      if (el > 0 && el < best) { best = el; hitTree = null; }
      if (d.y < 0) { const tg = -o.y / d.y; if (tg < best) { best = tg; hitTree = null; } }
      const hx = o.x + d.x * best, hy = o.y + d.y * best, hz = o.z + d.z * best;
      // tracer from the muzzle
      const m = w.group.localToWorld(new THREE.Vector3(0, 0, -0.6));
      this.tracer(m.x, m.y, m.z, hx, hy, hz);
      if (this.role === 'client' && this.netSend) this.netSend({ t: 'shot', a: [r2(m.x), r2(m.y), r2(m.z)], b: [r2(hx), r2(hy), r2(hz)] });
      else if (this.netOut) this.netOut({ k: 'shot', s: this.localSlot, a: [r2(m.x), r2(m.y), r2(m.z)], b: [r2(hx), r2(hy), r2(hz)] });
      if (hitTree) {
        if (this.role === 'client') {
          // the host decides the damage; show the hit right away
          hitTree.flashT = 0.08; this.stats.hits++; this.hitMarkT = 0.18;
          this.burst(this.bits, hitTree.x, hitTree.y + 1.4 * hitTree.scale, hitTree.z, 14, 3.5, [0x1f6b35, 0x2a8a45, 0xd9b04a], 1.2, 2);
          LA.emit('market:hit'); LA.Audio.hit();
          if (this.netSend) this.netSend({ t: 'hit', i: this.trees.indexOf(hitTree), d: [r2(d.x), r2(d.z)] });
        } else this.damageTree(hitTree, d);
      } else if (hy < 0.1) this.burst(this.bits, hx, 0.05, hz, 8, 2, [0xffffff, 0xdde6ff], 0.8, 2);
      this.hudDirty = true;
    }

    /** A candy-cane tracer + sparks (also used for teammates' shots). */
    tracer(ax, ay, az, bx, by, bz) {
      const tr = this.tracers.find((x) => x.life <= 0) || this.tracers[0];
      const dir = new THREE.Vector3(bx - ax, by - ay, bz - az); const L = dir.length() || 0.001; dir.normalize();
      tr.m.position.set(ax, ay, az); tr.m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); tr.m.scale.set(1, L, 1);
      tr.m.visible = true; tr.life = 0.09; tr.m.material.opacity = 1;
      this.burst(this.sparks, ax, ay, az, 6, 2.5, [0xff2040, 0xffffff, 0x30ff60], 0.25, 0);
      this.burst(this.sparks, bx, by, bz, 10, 3, [0xffffff, 0xff3050], 0.35, 1);
    }

    damageTree(t, d) {
      if (!t || !t.alive) return;
      t.hp--; t.flashT = 0.08;
      this.stats.hits++;
      this.hitMarkT = 0.18;
      t.x += d.x * 0.35; t.z += d.z * 0.35; // knockback
      this.burst(this.bits, t.x, t.y + 1.4 * t.scale, t.z, 14, 3.5, [0x1f6b35, 0x2a8a45, 0xd9b04a], 1.2, 2);
      LA.emit('market:hit');
      if (this.netOut) this.netOut({ k: 'hit', i: this.trees.indexOf(t) });
      if (t.hp <= 0) this.killTree(t, d);
      else {
        LA.Audio.hit();
        if (R() < 0.5) this.say(t, U.pick(HIT_LINES), 1.2);
      }
    }

    updateCamera(dt) {
      const p = this.player, c = this.camera;
      if (this.mode === 'attract') {
        c.position.set(p.x, 3.2, p.z);
        c.lookAt(0, 3.2, 0);
        return;
      }
      const bob = Math.sin(p.bob * 2) * 0.05 * Math.min(1, p.speed / 4);
      c.position.set(p.x, 1.6 + bob, p.z);
      c.rotation.set(p.pitch, p.yaw, Math.sin(p.bob) * 0.008 * Math.min(1, p.speed / 4), 'YXZ');
      const w = this.weapon;
      w.group.position.set(
        w.base.x + Math.sin(p.bob) * 0.012 * Math.min(1, p.speed / 4),
        w.base.y + bob * 0.4 - (w.reloadT > 0 ? Math.sin((1 - w.reloadT / 1.15) * Math.PI) * 0.12 : 0),
        w.base.z + w.recoil * 0.07);
      w.group.rotation.set(w.recoil * 0.18 - (w.reloadT > 0 ? Math.sin((1 - w.reloadT / 1.15) * Math.PI) * 0.6 : 0), 0, 0);
      w.drum.rotation.x += (w.recoil * 6 + (w.reloadT > 0 ? 14 : 0)) * dt;
    }

    /** Escape-mode spawner / endless-mode waves (more Lord Als → more trees). */
    updateDirector(dt) {
      const alive = this.trees.filter((t) => t.alive).length;
      const extra = (this.targets().length - 1) * 2;
      const maxTrees = U.q().maxTrees + extra;
      if (this.mode === 'escape') {
        const cap = Math.min(maxTrees, 4 + Math.floor(this.stats.time / 40) + Math.floor(this.stats.collected * 0.6) + extra);
        this.spawnT -= dt;
        if (this.spawnT <= 0 && alive < cap) {
          const sp = this.spawnPoint(); this.spawnTree(sp[0], sp[1]);
          this.spawnT = Math.max(1.4, 4.5 - this.stats.collected * 0.25 - this.stats.time / 120 - extra * 0.2);
        }
      } else if (this.mode === 'endless') {
        const W = this.wave;
        if (W.state === 'break') {
          W.breakT -= dt;
          if (W.breakT <= 0) {
            W.n++; this.stats.wave = W.n; W.toSpawn = 5 + W.n * 3 + extra * 1.5; W.state = 'fight';
            this.msg('WAVE ' + W.n, 2.5, '#ff6b6b');
            LA.Audio.waveGong(); LA.emit('market:wave', { n: W.n }); this.spawnT = 0.5;
            if (this.netOut) this.netOut({ k: 'gong' });
          }
        } else {
          this.spawnT -= dt;
          const cap = Math.min(maxTrees, 5 + W.n + extra);
          if (W.toSpawn > 0 && this.spawnT <= 0 && alive < cap) {
            const sp = this.spawnPoint(); this.spawnTree(sp[0], sp[1]); W.toSpawn--; W.alive++;
            this.spawnT = Math.max(0.5, 2.2 - W.n * 0.15);
          }
          if (W.toSpawn <= 0 && W.alive <= 0) {
            W.state = 'break'; W.breakT = 6;
            this.msg('WAVE ' + W.n + ' CLEARED!', 3, '#7dff9a');
            // a gingerbread snack restores patience
            const g = this.ginger.find((gg) => !gg.active);
            if (g) {
              const near = this.gingerSpots.filter((sp) => this.targets().some((t) => Math.hypot(sp[0] - t.x, sp[1] - t.z) < 30));
              const sp = U.pick(near.length ? near : this.gingerSpots);
              this.placeGinger(this.ginger.indexOf(g), sp[0], sp[1]); this.msg('A GINGERBREAD SNACK APPEARED', 3, '#ffd27a');
            }
            LA.emit('market:waveClear', { n: W.n });
          }
        }
      }
    }

    nearestTarget(x, z) {
      let best = this.player, bd = 1e9;
      for (const t of this.targets()) { const d = Math.hypot(t.x - x, t.z - z); if (d < bd) { bd = d; best = t; } }
      return best;
    }

    updateTrees(dt, active, frozen) {
      let talking = 0, bubbles = 0;
      this.shoutT -= dt;
      const camPos = this.camera.position, attract = this.mode === 'attract';
      const lords = attract ? [this.player] : this.targets();
      for (const t of this.trees) {
        if (!t.alive) continue;
        if (t.bubble.visible) bubbles++;
      }
      for (const t of this.trees) {
        if (!t.alive) continue;
        if (t.spawnT > 0) {
          t.spawnT -= dt;
          t.y = -2.6 * U.easeIn(Math.max(0, t.spawnT / 0.9));
        }
        const p = attract ? this.player : this.nearestTarget(t.x, t.z);
        const dx = p.x - t.x, dz = p.z - t.z, dist = Math.hypot(dx, dz);
        let targetYaw = Math.atan2(dx, dz);
        const talkR = 1.75 + 0.55 * t.scale;
        if (active && t.spawnT <= 0 && !frozen) {
          let gx, gz;
          if (t.wander) {
            if (Math.hypot(t.wx - t.x, t.wz - t.z) < 0.6) { const a = R() * Math.PI * 2, r = U.rand(5, 9.5); t.wx = Math.cos(a) * r; t.wz = Math.sin(a) * r; }
            gx = t.wx - t.x; gz = t.wz - t.z; targetYaw = Math.atan2(gx, gz);
            if (attract && dist < 12) targetYaw = Math.atan2(dx, dz);
          } else {
            gx = dx; gz = dz;
            // different zone? walk to the gap in the fence first, then through it
            const zt = this.zoneAt(t.x, t.z), zp = this.zoneAt(p.x, p.z);
            const L = zt !== zp ? NAV[zt][zp] : null;
            if (L) {
              if (t.navL !== L) { t.navL = L; t.navStage = 0; }
              const nearP = L.a === zt ? [L.ax, L.az] : [L.bx, L.bz], farP = L.a === zt ? [L.bx, L.bz] : [L.ax, L.az];
              if (t.navStage === 0 && Math.hypot(t.x - nearP[0], t.z - nearP[1]) < 1.8) t.navStage = 1;
              if (t.navStage === 1 && (inRect(L, t.x, t.z) || Math.hypot(t.x - L.cx, t.z - L.cz) < 1.3)) t.navStage = 2;
              const aim = t.navStage === 0 ? nearP : t.navStage === 1 ? [L.cx, L.cz] : farP;
              gx = aim[0] - t.x; gz = aim[1] - t.z;
              targetYaw = Math.atan2(gx, gz);
            } else t.navL = null;
          }
          const gl = Math.hypot(gx, gz) || 1;
          if (!t.wander && dist < talkR) {
            // TALKING: plant yourself in front of Lord Al and never stop
            t.state = 'talk';
            if (p === this.player) talking++;
            t.lineT -= dt;
            if (t.lineT <= 0) { this.say(t, U.pick(LINES), 2.4); t.lineT = U.rand(2.4, 3.4); }
            t.hop = 0;
            t.y = Math.abs(Math.sin(this.time * 9 + t.x)) * 0.04;
            if (!attract) {
              const drain = (this.mode === 'endless' ? 8 + this.wave.n * 0.7 : 8 + this.stats.collected * 0.3) * dt;
              p.patience = Math.max(0, p.patience - drain);
              p.drainT = 2.2;
              if (p === this.player) this.hudDirty = true;
            }
          } else {
            t.state = 'walk';
            t.hop += dt * (t.speed / 1.1);
            const ph = t.hop % 1;
            const air = ph < 0.62;
            let ux = gx / gl, uz = gz / gl;
            // separation from other trees
            for (const o of this.trees) {
              if (o === t || !o.alive) continue;
              const sx = t.x - o.x, sz = t.z - o.z, sd = Math.hypot(sx, sz);
              if (sd < 1.6 && sd > 0.001) { ux += (sx / sd) * (1.6 - sd) * 1.2; uz += (sz / sd) * (1.6 - sd) * 1.2; }
            }
            // stuck? strafe around the obstacle for a bit
            if (t.sideT > 0) { t.sideT -= dt; ux += -uz * t.side * 1.4; uz += ux * t.side * 1.4; }
            const ul = Math.hypot(ux, uz) || 1;
            const px = t.x, pz = t.z;
            if (air) {
              const v = (t.speed * dt) / 0.62;
              t.x += (ux / ul) * v; t.z += (uz / ul) * v;
            }
            t.y = air ? Math.sin((ph / 0.62) * Math.PI) * 0.38 : 0;
            const sq = air ? 1 + Math.sin((ph / 0.62) * Math.PI) * 0.06 : 1 - Math.sin(((ph - 0.62) / 0.38) * Math.PI) * 0.12;
            t.group.scale.set(t.scale * (2 - sq), t.scale * sq, t.scale * (2 - sq));
            // shout from a distance
            if (!attract && dist < 10 && this.shoutT <= 0 && bubbles < 3 && !t.bubble.visible) {
              t.lineT -= dt * 3;
              if (t.lineT <= 0) { this.say(t, U.pick(LINES)); t.lineT = U.rand(3, 6); this.shoutT = 1.1; bubbles++; }
            }
            if (attract && !t.bubble.visible && R() < dt * 0.15) this.say(t, U.pick(LINES), 3);
            this.resolve(t, 0.62 * t.scale, false, px, pz);
            // stuck detection (progress toward the current aim point)
            if (!t.wander) {
              const prog = t.lastD - gl; t.lastD = gl;
              if (prog < 0.1 * dt * t.speed && t.sideT <= 0) { t.stuckT += dt; if (t.stuckT > 0.8) { t.sideT = 1.5; t.stuckT = 0; t.side = -t.side; } }
              else t.stuckT = Math.max(0, t.stuckT - dt);
            }
          }
          // don't walk through any Lord Al either (they block you in!)
          if (!attract) {
            for (const q of lords) {
              const ddx = t.x - q.x, ddz = t.z - q.z, dd = Math.hypot(ddx, ddz), mn = 0.55 * t.scale + 0.45;
              if (dd < mn && dd > 0.001) { t.x = q.x + (ddx / dd) * mn; t.z = q.z + (ddz / dd) * mn; }
            }
          }
        }
        if (t.state !== 'walk' || t.spawnT > 0 || frozen) t.group.scale.setScalar(t.scale);
        if (!frozen) t.yaw = U.dampAngle(t.yaw, targetYaw, 7, dt);
        const wob = t.state === 'talk' ? Math.sin(this.time * 6 + t.x) * 0.08 : Math.sin(t.hop * Math.PI * 2) * 0.05;
        t.group.position.set(t.x, t.y, t.z);
        t.group.rotation.set(t.state === 'talk' ? 0.08 : 0, t.yaw, frozen ? Math.sin(this.time * 5 + t.x) * 0.04 : wob);
        this.animTree(t, dt, camPos);
      }
      this.talking = talking;
    }

    /** Face, eyes, blinks, hit flash and speech bubble (shared by every update path). */
    animTree(t, dt, camPos) {
      if (t.mouthT > 0) { t.mouthT -= dt; t.face.material = this.faceMats[t.variant][(Math.floor(this.time * 9) % 2)]; }
      else t.face.material = this.faceMats[t.variant][0];
      // eyes track the camera (that's the unsettling bit)
      for (const e of t.eyes) e.lookAt(camPos);
      t.blinkT -= dt;
      const blink = t.blinkT < 0.12 && t.blinkT > 0 ? 0.1 : 1;
      if (t.blinkT <= 0) t.blinkT = t.goofy ? U.rand(0.25, 0.9) : U.rand(1.5, 5);
      for (const e of t.eyes) e.scale.y = blink;
      if (t.flashT > 0) { t.flashT -= dt; t.body.material = this.treeFlashMat; } else t.body.material = this.treeBodyMat;
      if (t.bubble.visible) {
        t.bubbleT -= dt; t.bubblePop = Math.min(1, t.bubblePop + dt * 6);
        const k = U.easeOutBack(t.bubblePop) * Math.min(1, t.bubbleT * 4) / t.scale;
        t.bubble.scale.set(t.bubbleS[0] * k, t.bubbleS[1] * k, 1);
        if (t.bubbleT <= 0) t.bubble.visible = false;
      }
    }

    /** Multiplayer client: trees are puppets of the host's snapshots, interpolated. */
    updateTreesNet(dt) {
      const camPos = this.camera.position, p = this.player;
      let talking = 0;
      for (const t of this.trees) {
        if (!t.alive) continue;
        const n = t.net;
        if (n) {
          n.t += dt; const k = Math.min(1, n.t / n.dur);
          t.x = U.lerp(n.ax, n.bx, k); t.z = U.lerp(n.az, n.bz, k);
          t.yaw = lerpAngle(n.ayaw, n.byaw, k);
          t.y = U.lerp(n.ay, n.by, k);
        }
        if (t.spawnT > 0) { t.spawnT -= dt; t.y = -2.6 * U.easeIn(Math.max(0, t.spawnT / 0.9)); }
        if (t.state === 'talk' && Math.hypot(t.x - p.x, t.z - p.z) < 2.9 * t.scale) talking++;
        t.group.scale.setScalar(t.scale);
        t.group.position.set(t.x, t.y, t.z);
        t.group.rotation.set(t.state === 'talk' ? 0.08 : 0, t.yaw, t.state === 'talk' ? Math.sin(this.time * 6 + t.x) * 0.08 : Math.sin(this.time * 9 + t.z) * 0.05);
        this.animTree(t, dt, camPos);
      }
      this.talking = talking;
    }

    updateGinger(dt, inp, active) {
      const p = this.player;
      let near = null;
      for (const g of this.ginger) {
        if (!g.active) continue;
        g.phase += dt;
        g.group.position.y = 0.9 + Math.sin(g.phase * 2) * 0.15;
        g.mesh.rotation.y += dt * 1.6;
        if (R() < dt * 4) this.emit(this.sparks, g.x + U.rand(-0.4, 0.4), 1 + U.rand(-0.4, 0.4), g.z + U.rand(-0.4, 0.4), 0, 0.6, 0, new THREE.Color(0xffc060), 0.8);
        if (Math.hypot(g.x - p.x, g.z - p.z) < 2.2) near = g;
      }
      const playing = this.mode === 'escape' || this.mode === 'endless';
      const prompt = near && playing ? (this.mode === 'endless' ? '[E] Eat Gingerbread Snack' : '[E] Collect Gingerbread Man') : '';
      if (prompt !== this.prompt) { this.prompt = prompt; this.hudDirty = true; }
      if (near && active && inp.interact && playing) {
        if (this.role === 'client') { if (this.netSend) this.netSend({ t: 'pick', i: this.ginger.indexOf(near) }); }
        else this.collectGinger(near, p);
      } else if (active && inp.interact && this.mode === 'escape' && Math.hypot(p.x - GATE.x, p.z - GATE.z) < 5 && !this.gateOpen) {
        LA.Audio.denied();
        this.msg('THE GATE IS LOCKED (' + this.stats.collected + '/' + this.stats.total + ')', 2, '#ff6b6b', false);
      }
    }

    /** Host / solo: someone (who = a Lord Al) picks up a gingerbread man. */
    collectGinger(g, who) {
      if (!g || !g.active) return;
      g.active = false; g.group.visible = false;
      this.burst(this.sparks, g.x, 1, g.z, 50, 5, [0xffd060, 0xffffff, 0xff8040], 1, 2);
      LA.Audio.pickup();
      if (this.netOut) this.netOut({ k: 'pick', i: this.ginger.indexOf(g) });
      const mine = who === this.player, label = this.role && !mine ? who.name.toUpperCase() + ': ' : '';
      if (this.mode === 'escape') {
        this.stats.collected++;
        this.msg(label + 'GINGERBREAD ' + this.stats.collected + ' / ' + this.stats.total, 2.2, '#ffd27a');
        LA.emit('market:pickup', { n: this.stats.collected, local: mine });
        if (this.stats.collected >= this.stats.total) this.openGate();
      } else {
        who.patience = Math.min(100, who.patience + 40);
        this.msg(label + '+40 PATIENCE', 2, '#7dff9a');
        LA.emit('market:pickup', { n: 0, local: mine });
      }
      this.hudDirty = true;
    }

    openGate(fromNet) {
      this.gateOpen = true;
      this.gateSignMat.map = this.signOpen;
      this.gateLight.color.setHex(0x30ff60);
      this.bulbs.forEach((b) => { if (b.gate) b.base.setHex(0x30ff60); });
      if (!fromNet) {
        this.msg('THE GATE IS OPEN!', 3.5, '#7dff9a');
        this.msg('RUN TO THE EXIT GATE (FAR NORTH-EAST)', 3.5, '#ffffff');
        if (this.netOut) this.netOut({ k: 'gate' });
      }
      LA.Audio.gateOpen();
      LA.emit('market:gate');
    }

    updateWorld(dt, active) {
      const p = this.player;
      // gate bars slide up
      if (this.gate) {
        const ty = this.gateOpen ? 3.7 : 0;
        this.gate.bars.position.y = U.damp(this.gate.bars.position.y, ty, 1.5, dt);
        if (this.gateOpen && this.mode === 'escape' && !this.won && this.role !== 'client') {
          for (const t of this.targets()) if (t.x > GATE.x + 0.6 && Math.abs(t.z - GATE.z) < 2.4) { this.won = true; this.winner = t; LA.emit('market:win', { who: t }); break; }
        }
      }
      // elder tree slowly turns to watch Lord Al
      const ey = Math.atan2(p.x, p.z);
      this.elder.rotation.y = U.dampAngle(this.elder.rotation.y, ey, 0.6, dt);
      for (const e of this.elderEyes) e.lookAt(this.camera.position);
      this.elderStar.rotation.y += dt;
      if (active) {
        // elder occasionally whispers
        if (this.mode === 'escape' && Math.hypot(p.x, p.z) < 9 && R() < dt * 0.08) this.msg('ELDER TREE: "' + U.pick(ELDER_LINES) + '"', 3, '#9fe6a8', false);
        // entering a new zone
        const z = this.zoneAt(p.x, p.z);
        if (z !== this.zone) { this.zone = z; this.msg('~ ' + ZONES[z].name + ' ~', 2.6, ZONES[z].color, false); }
        this.updateCompass();
      }
      // twinkling bulbs (update a slice each frame)
      const inst = this.bulbInst, hc = this.bulbHalos.geometry.attributes.color, c = this.tmpColor || (this.tmpColor = new THREE.Color());
      const n = this.bulbs.length, step = Math.ceil(n / 6), start = (this.frame = ((this.frame || 0) + 1) % 6) * step;
      for (let i = start; i < Math.min(n, start + step); i++) {
        const b = this.bulbs[i];
        const k = b.big ? 1 : 0.55 + 0.45 * Math.max(0, Math.sin(this.time * 2.2 + b.phase));
        c.copy(b.base).multiplyScalar(k);
        inst.setColorAt(i, c); hc.setXYZ(i, c.r, c.g, c.b);
      }
      inst.instanceColor.needsUpdate = true; hc.needsUpdate = true;
      // snowfall follows the camera
      const sp = this.snow.geometry.attributes.position, cnt = this.snow.geometry.drawRange.count;
      const arr = sp.array, cx = this.camera.position.x, cz = this.camera.position.z;
      for (let i = 0; i < cnt; i++) {
        let y = arr[i * 3 + 1] - dt * (0.8 + (i % 7) * 0.1);
        let x = arr[i * 3] + Math.sin(this.time + i) * dt * 0.3;
        let z = arr[i * 3 + 2];
        if (y < 0) y += 14;
        if (x - cx > 20) x -= 40; else if (x - cx < -20) x += 40;
        if (z - cz > 20) z -= 40; else if (z - cz < -20) z += 40;
        arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z;
      }
      sp.needsUpdate = true;
      for (const o of this.skyObjs) {
        const moon = o === this.skyObjs[2];
        o.position.set(this.camera.position.x + (moon ? -30 : 0), moon ? 50 : 0, this.camera.position.z + (moon ? -42 : 0));
      }
      // lamp light flicker
      this.lampLights.forEach((l, i) => { l.intensity = 40 * (0.9 + 0.1 * Math.sin(this.time * 13 + i * 3) * Math.sin(this.time * 7.3 + i)); });
    }

    /** Beacon + HUD compass: point at the nearest gingerbread man (or the open gate). */
    updateCompass() {
      const p = this.player;
      let tx = 0, tz = 0, kind = '', best = 1e9, bestG = null;
      for (const g of this.ginger) {
        if (!g.active) continue;
        const d = Math.hypot(g.x - p.x, g.z - p.z);
        if (d < best) { best = d; bestG = g; }
      }
      for (const g of this.ginger) if (g.beam) g.beam.material = g === bestG ? this.beamNear : this.beamFar;
      if (this.mode === 'escape' && this.gateOpen) { tx = GATE.x + 2; tz = GATE.z; kind = 'EXIT'; }
      else if (bestG) { tx = bestG.x; tz = bestG.z; kind = this.mode === 'endless' ? 'SNACK' : 'GINGERBREAD'; }
      const c = this.compass;
      if (!kind) { if (c.kind) { c.kind = ''; this.hudDirty = true; } return; }
      const dx = tx - p.x, dz = tz - p.z;
      let rel = Math.atan2(-dx, -dz) - p.yaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      const d = Math.hypot(dx, dz);
      if (c.kind !== kind || Math.abs(rel - c.a) > 0.05 || Math.abs(d - c.d) > 0.9) { c.kind = kind; c.a = rel; c.d = d; this.hudDirty = true; }
    }

    /** Circle vs boxes/circles, then "stay inside the walkable zones" (slide along fences). */
    resolve(o, r, isPlayer, px, pz) {
      for (const b of this.boxes) {
        const cx = U.clamp(o.x, b.minX, b.maxX), cz = U.clamp(o.z, b.minZ, b.maxZ);
        const dx = o.x - cx, dz = o.z - cz, d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          if (d2 > 1e-8) { const d = Math.sqrt(d2); o.x = cx + (dx / d) * r; o.z = cz + (dz / d) * r; }
          else {
            const l = o.x - b.minX, rr = b.maxX - o.x, t = o.z - b.minZ, bb = b.maxZ - o.z, m = Math.min(l, rr, t, bb);
            if (m === l) o.x = b.minX - r; else if (m === rr) o.x = b.maxX + r; else if (m === t) o.z = b.minZ - r; else o.z = b.maxZ + r;
          }
        }
      }
      for (const c of this.circles) {
        const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz), mn = c.r + r;
        if (d < mn && d > 1e-6) { o.x = c.x + (dx / d) * mn; o.z = c.z + (dz / d) * mn; }
      }
      if (isPlayer) {
        for (const t of this.trees) {
          if (!t.alive || t.spawnT > 0.3) continue;
          const dx = o.x - t.x, dz = o.z - t.z, d = Math.hypot(dx, dz), mn = 0.55 * t.scale + r;
          if (d < mn && d > 1e-6) { o.x = t.x + (dx / d) * mn; o.z = t.z + (dz / d) * mn; }
        }
      }
      if (this.walkable(o.x, o.z)) return;
      if (px !== undefined) {
        if (this.walkable(o.x, pz)) { o.z = pz; return; }
        if (this.walkable(px, o.z)) { o.x = px; return; }
        if (this.walkable(px, pz)) { o.x = px; o.z = pz; return; }
      }
      // fallback: snap into the nearest zone
      const zr = ZONES[this.zoneAt(o.x, o.z)];
      o.x = U.clamp(o.x, zr.x0, zr.x1); o.z = U.clamp(o.z, zr.z0, zr.z1);
    }

    /* ======================= MULTIPLAYER ======================= */
    /** list: [{slot, look}] for every OTHER player → their avatars in the market. */
    setOthers(list) {
      const keep = new Set();
      for (const pl of list) {
        keep.add(pl.slot);
        let o = this.others.get(pl.slot);
        if (o && !LA.Look.same(o.look, pl.look)) { this.removeOther(pl.slot); o = null; }
        if (!o) {
          const parts = LA.Avatar.build(pl.look, { pose: 'stand', lambert: true, gun: true });
          const name = LA.Look.cleanName(pl.look.name);
          const tag = LA.Avatar.nameTag(name, '#ffe9b0', 1.1); tag.position.set(0, 2.32, 0); parts.group.add(tag);
          this.scene.add(parts.group);
          const x = [-1.5, 1.5, -4.5, 4.5][pl.slot] || 0;
          o = { slot: pl.slot, look: pl.look, name, parts, tag, x, z: 24, yaw: 0, pitch: 0, patience: 100, drainT: 0, trapped: false, freeT: 0,
            rx: x, rz: 24, ryaw: 0, ax: x, az: 24, ayaw: 0, bx: x, bz: 24, byaw: 0, t: 1, dur: 0.1, lastT: 0, walk: 0 };
          parts.group.visible = this.mode === 'escape' || this.mode === 'endless';
          this.others.set(pl.slot, o);
        }
      }
      for (const slot of [...this.others.keys()]) if (!keep.has(slot)) this.removeOther(slot);
    }
    removeOther(slot) { const o = this.others.get(slot); if (!o) return; LA.Avatar.dispose(o.parts); this.others.delete(slot); }
    clearOthers() { for (const slot of [...this.others.keys()]) this.removeOther(slot); }

    /** A teammate's latest pose (from the network) → start interpolating toward it. */
    setOtherPose(slot, x, z, yaw, pitch) {
      const o = this.others.get(slot); if (!o) return;
      const now = performance.now() / 1000;
      o.ax = o.rx; o.az = o.rz; o.ayaw = o.ryaw; o.bx = x; o.bz = z; o.byaw = yaw;
      o.dur = U.clamp(now - (o.lastT || now - 0.06), 0.035, 0.25); o.lastT = now; o.t = 0;
      o.x = x; o.z = z; o.yaw = yaw; o.pitch = pitch;
    }

    updateOthers(dt) {
      for (const o of this.others.values()) {
        if (!o.parts.group.visible) continue;
        o.t += dt; const k = Math.min(1, o.t / o.dur);
        const nx = U.lerp(o.ax, o.bx, k), nz = U.lerp(o.az, o.bz, k);
        const spd = Math.hypot(nx - o.rx, nz - o.rz) / Math.max(dt, 1e-4);
        o.rx = nx; o.rz = nz; o.ryaw = lerpAngle(o.ayaw, o.byaw, k);
        o.walk += dt * Math.min(spd, 8) * 1.6;
        const sw = Math.min(1, spd / 3);
        const P = o.parts;
        P.group.position.set(o.rx, Math.abs(Math.sin(o.walk)) * 0.05 * sw, o.rz);
        P.group.rotation.y = o.ryaw;
        P.legs[0].rotation.x = Math.sin(o.walk) * 0.6 * sw; P.legs[1].rotation.x = -Math.sin(o.walk) * 0.6 * sw;
        P.arms[1].rotation.x = -1.35 - U.clamp(o.pitch, -0.8, 0.8) * 0.8;
        P.upper.rotation.z = o.trapped ? Math.sin(this.time * 9) * 0.06 : 0;
        o.tag.material.color.setHex(o.trapped ? 0xff7080 : 0xffffff);
      }
    }

    /** Host → clients: compact world snapshot (players are added by the caller). */
    netSnapshot() {
      const tr = [];
      this.trees.forEach((t, i) => {
        if (!t.alive) return;
        tr.push([i, r2(t.x), r2(t.y), r2(t.z), r2(t.yaw), t.variant, Math.round(t.scale * 100), t.state === 'talk' ? 1 : 0, t.spawnT > 0 ? 1 : 0]);
      });
      const g = [];
      this.ginger.forEach((gg, i) => { if (gg.active) g.push([i, r2(gg.x), r2(gg.z)]); });
      const st = this.stats;
      return { tr, g, st: [st.collected, st.total, st.felled, st.wave, Math.round(st.time * 10) / 10, this.gateOpen ? 1 : 0] };
    }

    /** Client: apply the host's snapshot. */
    applyNet(snap) {
      const now = performance.now() / 1000;
      const dur = U.clamp(now - (this.lastSnapT || now - 0.066), 0.035, 0.25); this.lastSnapT = now;
      const seen = new Set();
      for (const e of snap.tr || []) {
        const [i, x, y, z, yaw, v, sc, talk, sp] = e;
        if (!(i >= 0 && i < 64)) continue;
        seen.add(i);
        while (this.trees.length <= i) this.trees.push(this.makeTree());
        const t = this.trees[i];
        if (!t.alive) {
          this.setupTree(t, x, z, U.clamp(v | 0, 0, T.FACE_VARIANTS.length - 1), U.clamp(sc / 100, 0.5, 2), {});
          t.spawnT = sp ? 0.9 : 0; t.y = sp ? -2.6 : y; t.yaw = yaw;
          if (sp) this.burst(this.bits, x, 0.2, z, 24, 3, [0xffffff, 0xdde6ff], 1.2, 3);
          t.net = { ax: x, az: z, ay: y, ayaw: yaw, bx: x, bz: z, by: y, byaw: yaw, t: 1, dur };
        } else {
          const n = t.net || (t.net = {});
          Object.assign(n, { ax: t.x, az: t.z, ay: t.y, ayaw: t.yaw, bx: x, bz: z, by: y, byaw: yaw, t: 0, dur });
        }
        t.state = talk ? 'talk' : 'walk';
      }
      this.trees.forEach((t, i) => { if (t.alive && !seen.has(i)) { t.alive = false; t.group.visible = false; } });
      const act = new Set();
      for (const [i, x, z] of snap.g || []) {
        const g = this.ginger[i]; if (!g) continue; act.add(i);
        if (!g.active || g.x !== x || g.z !== z) this.placeGinger(i, x, z);
      }
      this.ginger.forEach((g, i) => { if (g.active && !act.has(i)) { g.active = false; g.group.visible = false; } });
      if (snap.st) {
        const [col, tot, fel, wave, time, gate] = snap.st, st = this.stats;
        if (col !== st.collected || tot !== st.total || fel !== st.felled || wave !== st.wave) this.hudDirty = true;
        st.collected = col; st.total = tot; st.felled = fel; st.wave = wave;
        if (Math.abs(st.time - time) > 1) st.time = time;
        if (gate && !this.gateOpen) this.openGate(true);
      }
    }

    /** Client: a world event from the host. */
    netEvent(ev) {
      const t = typeof ev.i === 'number' ? this.trees[ev.i] : null;
      switch (ev.k) {
        case 'say': if (t && t.alive && typeof ev.x === 'string') this.say(t, ev.x.slice(0, 120), 2.4); break;
        case 'kill': if (t && t.alive) this.killTree(t, new THREE.Vector3(+ev.d[0] || 0, 0, +ev.d[1] || 0)); break;
        case 'hit': if (t && t.alive) { t.flashT = 0.08; } break;
        case 'msg': if (typeof ev.x === 'string') this.msg(ev.x.slice(0, 80), U.clamp(+ev.d || 2.5, 0.5, 8), /^#[0-9a-f]{6}$/i.test(ev.c) ? ev.c : '#ffffff', false); break;
        case 'gate': if (!this.gateOpen) this.openGate(true); break;
        case 'gong': LA.Audio.waveGong(); break;
        case 'pick': {
          const g = this.ginger[ev.i];
          if (g && g.active) { g.active = false; g.group.visible = false; this.burst(this.sparks, g.x, 1, g.z, 50, 5, [0xffd060, 0xffffff, 0xff8040], 1, 2); LA.Audio.pickup(); LA.emit('market:pickup', { n: this.stats.collected, local: false }); }
          break;
        }
        case 'shot': if (Array.isArray(ev.a) && Array.isArray(ev.b)) this.tracer(+ev.a[0], +ev.a[1], +ev.a[2], +ev.b[0], +ev.b[1], +ev.b[2]); break;
      }
    }

    /* ======================= HUD (drawn onto the CRT) ======================= */
    drawHud() {
      const g = this.hud, W = 640, H = 480;
      g.clearRect(0, 0, W, H);
      g.textBaseline = 'middle'; g.lineJoin = 'round';
      const text = (s, x, y, size, color, align = 'center', stroke = 6) => {
        g.font = `bold ${size}px "Trebuchet MS", "Arial Black", Arial, sans-serif`;
        g.textAlign = align; g.lineWidth = stroke; g.strokeStyle = 'rgba(0,0,0,0.85)';
        g.strokeText(s, x, y); g.fillStyle = color; g.fillText(s, x, y);
      };
      if (this.bootT >= 0) { this.drawBoot(g, W, H); return; }
      if (this.mode === 'attract') {
        text('CANDY CANE CARNAGE', W / 2, 60, 46, '#ff4d5e', 'center', 8);
        text('~ Escape from the Christmas Market ~', W / 2, 104, 20, '#ffe9b0');
        if (Math.floor(this.time * 1.6) % 2 === 0) text('PRESS START', W / 2, H - 70, 32, '#ffffff');
        return;
      }
      // patience drain vignette
      if (this.drainVis > 0.02) {
        const grd = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.8);
        grd.addColorStop(0, 'rgba(120,0,20,0)'); grd.addColorStop(1, `rgba(140,0,30,${0.55 * this.drainVis})`);
        g.fillStyle = grd; g.fillRect(0, 0, W, H);
      }
      // crosshair (candy-cane coloured)
      const cx = W / 2, cy = H / 2;
      g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,0.7)';
      const cross = (col, lw) => {
        g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
        g.moveTo(cx - 14, cy); g.lineTo(cx - 5, cy); g.moveTo(cx + 5, cy); g.lineTo(cx + 14, cy);
        g.moveTo(cx, cy - 14); g.lineTo(cx, cy - 5); g.moveTo(cx, cy + 5); g.lineTo(cx, cy + 14); g.stroke();
      };
      cross('rgba(0,0,0,0.8)', 5); cross('#ffffff', 2.4);
      if (this.hitMarkT > 0) {
        g.strokeStyle = '#ff3050'; g.lineWidth = 3.5; g.beginPath();
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.moveTo(cx + sx * 8, cy + sy * 8); g.lineTo(cx + sx * 17, cy + sy * 17); }
        g.stroke();
      }
      // top-left objective
      if (this.mode === 'escape') {
        drawGinger(g, 38, 44, 1.1);
        text(this.stats.collected + ' / ' + this.stats.total, 66, 44, 34, this.gateOpen ? '#7dff9a' : '#ffd27a', 'left');
        text(U.fmtTime(this.stats.time), W / 2, 30, 22, '#cfd8ff');
      } else {
        text('WAVE ' + Math.max(1, this.stats.wave), 22, 40, 32, '#ff6b6b', 'left');
        text('FELLED ' + this.stats.felled, 22, 76, 22, '#ffffff', 'left');
      }
      // patience bar
      const pw = 190, px = W - pw - 24, py = 30, pv = this.player.patience / 100;
      text('PATIENCE', W - 24, py, 16, '#ffffff', 'right', 4);
      g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(px - 3, py + 12, pw + 6, 20);
      const low = pv < 0.3 && Math.floor(this.time * 6) % 2 === 0;
      g.fillStyle = low ? '#ffffff' : pv > 0.5 ? '#3ad16a' : pv > 0.25 ? '#e8c030' : '#e83040';
      g.fillRect(px, py + 15, pw * pv, 14);
      // ammo
      const w = this.weapon;
      if (w.reloadT > 0) text('RELOADING...', W - 24, H - 40, 24, '#ffd27a', 'right');
      else {
        drawMint(g, W - 150, H - 40);
        text(w.ammo + ' / ' + w.mag, W - 24, H - 40, 30, w.ammo < 6 ? '#ff6b6b' : '#ffffff', 'right');
      }
      // compass to the nearest gingerbread man / the open gate
      const cp = this.compass;
      if (cp.kind) {
        const col = cp.kind === 'EXIT' ? '#7dff9a' : '#ffd27a';
        g.save(); g.translate(W / 2, 68);
        g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.arc(0, 0, 17, 0, 7); g.fill();
        g.strokeStyle = col; g.lineWidth = 2; g.stroke();
        g.rotate(-cp.a);
        g.fillStyle = col; g.beginPath(); g.moveTo(0, -13); g.lineTo(8, 7); g.lineTo(0, 2); g.lineTo(-8, 7); g.closePath(); g.fill();
        g.restore();
        text(cp.kind + '  ' + Math.round(cp.d) + 'm', W / 2, 98, 15, col, 'center', 4);
      }
      // teammates (multiplayer): names + patience
      if (this.others.size) {
        let y = this.mode === 'escape' ? 86 : 112;
        for (const o of this.others.values()) {
          text(o.name, 22, y, 15, o.trapped ? '#ff6b6b' : '#e8dcc0', 'left', 4);
          g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(22, y + 10, 86, 8);
          g.fillStyle = o.trapped ? '#ff3050' : o.patience > 50 ? '#3ad16a' : o.patience > 25 ? '#e8c030' : '#e83040';
          g.fillRect(23, y + 11, 84 * U.clamp(o.patience / 100, 0, 1), 6);
          if (o.trapped) text('TRAPPED', 114, y + 14, 12, '#ff6b6b', 'left', 3);
          y += 34;
        }
      }
      if (this.player.trapped) {
        if (Math.floor(this.time * 3) % 2 === 0) text('TRAPPED IN SMALL TALK!', W / 2, H / 2 + 64, 30, '#ff4d5e');
        text('Teammates: shoot the trees talking at you!', W / 2, H / 2 + 98, 18, '#ffffff');
      } else if (this.talking > 0) text(this.talking > 1 ? 'SURROUNDED BY SMALL TALK!' : 'TRAPPED IN CONVERSATION!', W / 2, H - 110, 20, '#ff9aa8');
      if (this.prompt) text(this.prompt, W / 2, H - 74, 24, '#ffffff');
      // messages
      this.msgs.forEach((m, i) => {
        const a = Math.min(1, m.t * 2, (m.dur - m.t) * 6 + 0.2);
        g.globalAlpha = Math.max(0, a);
        text(m.text, W / 2, 140 + i * 40, i === 0 ? 30 : 24, m.color);
        g.globalAlpha = 1;
      });
      this.hudTex.needsUpdate = true;
      function drawGinger(gg, x, y, s) {
        gg.save(); gg.translate(x, y); gg.scale(s, s);
        gg.fillStyle = '#b0642e'; gg.strokeStyle = '#000'; gg.lineWidth = 3;
        gg.beginPath(); gg.arc(0, -10, 8, 0, 7); gg.moveTo(-6, -3); gg.lineTo(-16, 0); gg.lineTo(-14, 5); gg.lineTo(-5, 4); gg.lineTo(-9, 18); gg.lineTo(-3, 19); gg.lineTo(0, 10); gg.lineTo(3, 19); gg.lineTo(9, 18); gg.lineTo(5, 4); gg.lineTo(14, 5); gg.lineTo(16, 0); gg.lineTo(6, -3); gg.closePath();
        gg.stroke(); gg.fill();
        gg.fillStyle = '#fff'; gg.fillRect(-4, -12, 2, 2); gg.fillRect(2, -12, 2, 2); gg.fillRect(-1, 3, 2, 2); gg.fillRect(-1, 8, 2, 2);
        gg.restore();
      }
      function drawMint(gg, x, y) {
        gg.save(); gg.translate(x, y);
        gg.fillStyle = '#fff'; gg.beginPath(); gg.arc(0, 0, 12, 0, 7); gg.fill();
        gg.fillStyle = '#d0102a'; for (let i = 0; i < 4; i++) { gg.beginPath(); gg.moveTo(0, 0); gg.arc(0, 0, 12, i * 1.57, i * 1.57 + 0.78); gg.fill(); }
        gg.strokeStyle = '#000'; gg.lineWidth = 2; gg.beginPath(); gg.arc(0, 0, 12, 0, 7); gg.stroke();
        gg.restore();
      }
    }

    /** Boot screen of the Royal Entertainment System. bootT 0→1.4s */
    drawBoot(g, W, H) {
      const t = this.bootT;
      g.fillStyle = '#05030a'; g.fillRect(0, 0, W, H);
      const a = U.clamp(t * 3, 0, 1) * U.clamp((1.45 - t) * 4, 0, 1);
      g.globalAlpha = a;
      g.save(); g.translate(W / 2, H / 2 - 50);
      g.fillStyle = '#d4a63a';
      g.beginPath(); g.moveTo(-60, 30); g.lineTo(-66, -26); g.lineTo(-30, 4); g.lineTo(0, -40); g.lineTo(30, 4); g.lineTo(66, -26); g.lineTo(60, 30); g.closePath(); g.fill();
      g.fillStyle = '#b0121e'; g.beginPath(); g.arc(0, 8, 9, 0, 7); g.fill();
      g.restore();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'bold 36px Georgia, serif'; g.fillStyle = '#e8c45a'; g.fillText('ROYAL', W / 2, H / 2 + 20);
      g.font = '22px Georgia, serif'; g.fillText('ENTERTAINMENT SYSTEM', W / 2, H / 2 + 56);
      g.font = '14px monospace'; g.fillStyle = '#8a7a5a'; g.fillText('BY APPOINTMENT TO HIS LORDSHIP', W / 2, H / 2 + 92);
      g.globalAlpha = 1;
      this.hudTex.needsUpdate = true;
    }

    /** The in-TV Lord Al: sleeve, cuff and signet match the customised look. */
    applyLook(look) {
      const am = this.armMats;
      am.sleeve.map = T.velvet(LA.Look.robeHex(look)); am.sleeve.needsUpdate = true;
      const tmap = look.trim === 'ermine' ? T.ermine() : look.trim === 'candy' ? T.candy() : null;
      am.cuff.map = tmap; am.cuff.color.set(tmap ? '#ffffff' : LA.Look.trimHex(look)); am.cuff.needsUpdate = true;
      am.gem.color.set(LA.Look.ringHex(look));
      this.player.name = LA.Look.cleanName(look.name);
    }

    render(renderer) {
      renderer.setRenderTarget(this.target);
      renderer.render(this.scene, this.camera);
      renderer.setRenderTarget(null);
    }

    setQuality(q) {
      this.target.setSize(q.tv[0], q.tv[1]);
      this.setSnowCount(q.snow);
      this.setPineFrac(q.pines || 1);
    }
  }

  /* ---- small helpers ---- */
  const r2 = (v) => Math.round(v * 100) / 100;
  function lerpAngle(a, b, t) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  /* ---- ray helpers ---- */
  function rayBox(o, d, x0, y0, z0, x1, y1, z1) {
    let tmin = -Infinity, tmax = Infinity;
    for (const [oo, dd, a, b] of [[o.x, d.x, x0, x1], [o.y, d.y, y0, y1], [o.z, d.z, z0, z1]]) {
      if (Math.abs(dd) < 1e-8) { if (oo < a || oo > b) return -1; continue; }
      let t1 = (a - oo) / dd, t2 = (b - oo) / dd;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return -1;
    }
    return tmin > 0 ? tmin : -1;
  }
  function rayCyl(o, d, cx, cz, r, h) {
    const ox = o.x - cx, oz = o.z - cz;
    const a = d.x * d.x + d.z * d.z, b = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - r * r;
    const disc = b * b - 4 * a * c;
    if (disc < 0 || a < 1e-8) return -1;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t <= 0) return -1;
    const y = o.y + d.y * t;
    return y >= 0 && y <= h ? t : -1;
  }

  Market.ZONES = ZONES; Market.GATE = GATE;
  LA.Market = Market;
})(window.LA);

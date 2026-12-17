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

  const BULB_COLORS = [0xff3040, 0x30ff60, 0xffc030, 0x4080ff, 0xfff0d0, 0xff60d0];

  class Market {
    constructor() {
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(72, 4 / 3, 0.05, 160);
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
      this.gateLight = new THREE.PointLight(0xff3030, 18, 14, 1.8); this.gateLight.position.set(0, 4, -26.5); s.add(this.gateLight);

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
      };
      const atlas = T.signAtlas(STALL_NAMES);
      this.mats.sign = new THREE.MeshBasicMaterial({ map: atlas.tex, color: 0xcfc0a0 });

      this.buildGround();
      const B = new U.Batcher();
      this.bulbs = []; // {x,y,z,color}
      this.buildStalls(B, atlas.rects);
      this.buildLampPosts(B);
      this.buildDecor(B);
      this.buildPerimeter(B);
      s.add(B.build(this.mats));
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
      const g = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), this.mats.snow);
      g.rotation.x = -Math.PI / 2; s.add(g);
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
      function scaleUV(geo, a, b) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * a, uv.getY(i) * b); }
      this.mats.cobble.map.wrapS = this.mats.cobble.map.wrapT = THREE.RepeatWrapping;
    }

    addBox(minX, maxX, minZ, maxZ, h = 3) { this.boxes.push({ minX, maxX, minZ, maxZ, h }); }

    /** Wooden market stalls, batched by material. Only 90° rotations (AABB collision). */
    buildStalls(B, rects) {
      const spots = [];
      for (const z of [-20, -14, 14, 20]) { spots.push([-6.6, z, Math.PI / 2]); spots.push([6.6, z, -Math.PI / 2]); }
      for (const x of [-20, -14, 14, 20]) { spots.push([x, -6.6, 0]); spots.push([x, 6.6, Math.PI]); }
      spots.push([-18, -17, Math.PI / 2], [18, -17, -Math.PI / 2], [-18, 17, Math.PI / 2], [18, 17, -Math.PI / 2]);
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
        B.add('sign', sign, P(0, 2.28, 1.1, 0, 0, 0, 2.5, 0.62, 1), null, rects[i % rects.length]);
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

    /** Fence + a wall of dark pines all around → the market is a trap. */
    buildPerimeter(B) {
      const box = new THREE.BoxGeometry(1, 1, 1);
      const L = 29;
      for (let i = -L; i < L; i += 2) {
        for (const [x, z, ry] of [[i + 1, -L, 0], [i + 1, L, 0], [-L, i + 1, Math.PI / 2], [L, i + 1, Math.PI / 2]]) {
          if (Math.abs(x) < 3 && z === -L) continue; // gate gap
          const m = U.mat(x, 0, z, 0, ry, 0);
          B.add('dark', box, m.clone().multiply(U.mat(0, 0.55, 0, 0, 0, 0, 2.0, 0.12, 0.08)));
          B.add('dark', box, m.clone().multiply(U.mat(0, 0.95, 0, 0, 0, 0, 2.0, 0.12, 0.08)));
          B.add('dark', box, m.clone().multiply(U.mat(-0.95, 0.6, 0, 0, 0, 0, 0.14, 1.2, 0.14)));
          B.add('whiteSnow', box, m.clone().multiply(U.mat(0, 1.03, 0, 0, 0, 0, 2.0, 0.05, 0.1)));
        }
      }
      // instanced pine forest (2 draw calls for ~300 trees)
      const pineGeo = U.mergeGeos([
        { geo: new THREE.ConeGeometry(1.6, 3.2, 7), matrix: U.mat(0, 2.6, 0), color: new THREE.Color(0x0d2a1a) },
        { geo: new THREE.ConeGeometry(1.2, 2.6, 7), matrix: U.mat(0, 4.2, 0), color: new THREE.Color(0x0f301e) },
        { geo: new THREE.ConeGeometry(0.8, 2.0, 7), matrix: U.mat(0, 5.6, 0), color: new THREE.Color(0x12361f) },
        { geo: new THREE.ConeGeometry(0.85, 0.6, 7), matrix: U.mat(0, 6.35, 0), color: new THREE.Color(0xdfe6f5) },
        { geo: new THREE.CylinderGeometry(0.2, 0.25, 1.2, 6), matrix: U.mat(0, 0.6, 0), color: new THREE.Color(0x2a1a10) },
      ], true);
      const pts = [];
      for (let i = 0; i < 320; i++) {
        const a = R() * Math.PI * 2, r = U.rand(31, 58);
        const x = Math.cos(a) * r * 1.0, z = Math.sin(a) * r;
        if (Math.abs(x) < 5 && z < -28 && z > -40) continue; // keep the road beyond the gate clear
        pts.push([x, z, U.rand(0.8, 1.6)]);
      }
      const inst = new THREE.InstancedMesh(pineGeo, this.mats.vc, pts.length);
      pts.forEach(([x, z, s], i) => inst.setMatrixAt(i, U.mat(x, 0, z, 0, R() * 6, 0, s, s * U.rand(0.9, 1.3), s)));
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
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
      const g = new THREE.Group(); g.position.set(0, 0, -28.6);
      const box = new THREE.BoxGeometry(1, 1, 1);
      const pil = this.mats.dark;
      for (const sx of [-1, 1]) {
        const p = new THREE.Mesh(box, pil); p.scale.set(0.8, 5, 0.8); p.position.set(sx * 2.8, 2.5, 0); g.add(p);
        const cap = new THREE.Mesh(box, this.mats.whiteSnow); cap.scale.set(0.9, 0.15, 0.9); cap.position.set(sx * 2.8, 5.05, 0); g.add(cap);
        this.addBox(sx * 2.8 - 0.4, sx * 2.8 + 0.4, -29, -28.2, 5);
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
      for (let k = 0; k < 6; k++) this.bulbs.push({ p: new THREE.Vector3(-2.9 + k * 1.16, 5.4, -28.2), c: 0xff3030, gate: true });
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
      const wire = [];
      for (const [a, b] of spans) {
        const n = Math.max(8, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.45));
        let prev = null;
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          const p = new THREE.Vector3(U.lerp(a[0], b[0], t), U.lerp(a[1], b[1], t) - Math.sin(t * Math.PI) * 0.7, U.lerp(a[2], b[2], t));
          if (i > 0 && i < n) this.bulbs.push({ p, c: BULB_COLORS[i % BULB_COLORS.length] });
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
      const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 24, 12), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = mix(vec3(0.10,0.085,0.17), vec3(0.015,0.02,0.06), smoothstep(-0.05,0.6,h)); gl_FragColor = vec4(c,1.); }',
      }));
      sky.renderOrder = -10; this.scene.add(sky); this.sky = sky;
      const sp = [];
      for (let i = 0; i < 700; i++) {
        const a = R() * Math.PI * 2, e = U.rand(0.12, 1.4), r = 110;
        sp.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r);
      }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
      this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.2, sizeAttenuation: false, color: 0xd8e0ff, fog: false }));
      this.scene.add(this.stars);
      const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.softDot(), color: 0xe8eeff, fog: false }));
      moon.scale.set(14, 14, 1); moon.position.set(-45, 70, -60); this.scene.add(moon);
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
      for (let i = 0; i < 9; i++) {
        const g = new THREE.Group();
        const m = new THREE.Mesh(this.gingerGeo, this.gingerMat); m.scale.setScalar(1.5); m.position.y = -0.4; g.add(m);
        const glow = new THREE.Sprite(this.gingerGlowMat); glow.scale.set(1.8, 1.8, 1); glow.position.y = 0.1; g.add(glow);
        g.visible = false; this.scene.add(g);
        this.ginger.push({ group: g, mesh: m, x: 0, z: 0, active: false, phase: R() * 6 });
      }
      this.gingerSpots = [[-10, -10], [10, 10], [-10, 10], [10, -10], [-24, -24], [24, -24], [-24, 24], [24, 24], [-17, -19.6], [17, 19.6], [-25, 0], [25, 0], [0, -24], [-6.6, 17], [6.6, -17], [-14, -9.5], [14, 9.5], [-20.5, 12], [20.5, -12], [-3.6, 3.6]];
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
      const V = T.FACE_VARIANTS[v];
      t.variant = v; t.V = V;
      t.body.geometry = this.variantGeos[v];
      t.body.material = this.treeBodyMat;
      t.face.material = this.faceMats[v][0];
      t.eyes[0].geometry = this.eyeGeos[v][0]; t.eyes[1].geometry = this.eyeGeos[v][1];
      const ey = 1.17, ez = 0.6;
      t.eyes[0].position.set(-V.eyeGap, ey, ez); t.eyes[1].position.set(V.eyeGap, ey + (v === 5 ? 0.02 : 0), ez);
      t.x = x; t.z = z; t.y = -2.6; t.spawnT = 0.9;
      t.scale = U.rand(0.9, 1.15) * (opts.scale || 1);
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
      t.group.visible = true; t.bubble.visible = false;
      this.burst(this.bits, x, 0.2, z, 24, 3, [0xffffff, 0xdde6ff], 1.2, 3);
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
      if (this.mode !== 'attract') {
        const d = Math.hypot(t.x - this.player.x, t.z - this.player.z);
        const vol = U.clamp(1.3 - d / 12, 0.15, 1);
        LA.Audio.voice(text, t.V.pitch, vol);
        if (d < 6) LA.Audio.speak(text, t.V.pitch);
        LA.emit('market:say', { text, variant: t.variant });
      }
    }

    killTree(t, dir) {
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
      if (this.mode === 'endless') this.wave.alive--;
      this.hudDirty = true;
    }

    /* ======================= RESET / MODES ======================= */
    reset(mode) {
      this.mode = mode;
      this.time = 0;
      const p = this.player;
      Object.assign(p, { x: 0, z: 24, yaw: 0, pitch: 0, bob: 0, speed: 0, patience: 100, drainT: 0, vx: 0, vz: 0 });
      Object.assign(this.stats, { collected: 0, total: 8, felled: 0, wave: 0, time: 0, shots: 0, hits: 0 });
      this.msgs = [];
      for (const t of this.trees) { t.alive = false; t.dying = false; t.group.visible = false; }
      for (const d of this.debris) { d.life = 0; d.m.visible = false; }
      this.gateOpen = false; this.gate.bars.position.y = 0; this.gateSignMat.map = this.signLocked; this.gateLight.color.setHex(0xff3030);
      this.bulbs.forEach((b) => { if (b.gate) b.base.setHex(0xff3030); });
      Object.assign(this.weapon, { ammo: 24, reloadT: 0, cool: 0, recoil: 0 });
      this.ginger.forEach((g) => { g.active = false; g.group.visible = false; });
      this.wave = { n: 0, toSpawn: 0, alive: 0, breakT: 3, state: 'break' };
      this.spawnT = 3; this.defeated = false; this.won = false;
      this.weapon.group.visible = mode !== 'attract';
      if (mode === 'escape') {
        // pick 8 well-spread gingerbread spots
        const spots = U.shuffle(this.gingerSpots.slice()), chosen = [];
        for (const s of spots) { if (chosen.every((c) => Math.hypot(c[0] - s[0], c[1] - s[1]) > 9)) chosen.push(s); if (chosen.length === 8) break; }
        for (const s of spots) { if (chosen.length >= 8) break; if (!chosen.includes(s)) chosen.push(s); }
        chosen.forEach((s, i) => this.placeGinger(i, s[0], s[1]));
        this.msg('COLLECT 8 GINGERBREAD MEN', 4, '#ffd27a');
        this.msg('THEN ESCAPE THROUGH THE GATE', 4, '#ffffff');
        for (let i = 0; i < 3; i++) { const sp = this.spawnPoint(); this.spawnTree(sp[0], sp[1]); }
      } else if (mode === 'endless') {
        this.msg('ENDLESS MODE', 3, '#ff6b6b');
        this.msg('SURVIVE THE SMALL TALK', 3, '#ffffff');
      } else {
        // attract: a few wanderers around the plaza
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2, r = U.rand(5, 9);
          const t = this.spawnTree(Math.cos(a) * r, Math.sin(a) * r, { wander: true, variant: i });
          t.y = 0; t.spawnT = 0;
        }
      }
      this.hudDirty = true;
    }

    placeGinger(i, x, z) {
      const g = this.ginger[i];
      g.x = x; g.z = z; g.active = true; g.group.visible = true; g.group.position.set(x, 0.9, z);
    }

    spawnPoint() {
      const pts = [];
      for (const v of [-22, -12, 0, 12, 22]) { pts.push([v, -26.5], [v, 26.5], [-26.5, v], [26.5, v]); }
      const p = this.player;
      const ok = pts.filter((s) => Math.hypot(s[0] - p.x, s[1] - p.z) > 15 && !(Math.abs(s[0]) < 4 && s[1] < -25));
      return U.pick(ok.length ? ok : pts);
    }

    msg(text, dur = 2.5, color = '#ffffff') {
      this.msgs.push({ text, t: dur, dur, color });
      if (this.msgs.length > 3) this.msgs.shift();
      this.hudDirty = true;
    }

    /* ======================= UPDATE ======================= */
    /** input: {mx, mz, dx, dy, fire, interact, reload, sprint} */
    update(dt, input, active) {
      this.time += dt;
      const p = this.player;
      if (this.mode === 'attract') this.updateAttract(dt);
      else if (active) this.updatePlayer(dt, input);
      this.updateCamera(dt);
      if (this.mode !== 'attract' && active) this.updateDirector(dt);
      this.updateTrees(dt, active || this.mode === 'attract');
      this.updateGinger(dt, input, active);
      this.updateWorld(dt);
      this.updateFx(dt);
      if (this.mode !== 'attract' && active) {
        this.stats.time += dt;
        // patience regeneration
        if (p.drainT > 0) p.drainT -= dt; else if (p.patience < 100) { p.patience = Math.min(100, p.patience + 7 * dt); this.hudDirty = true; }
        if (p.patience <= 0 && !this.defeated) { this.defeated = true; LA.emit('market:defeat'); }
      }
      // HUD redraw throttled to ~20 Hz when animating
      this.hudTimer -= dt;
      if (this.hitMarkT > 0) this.hitMarkT -= dt;
      for (const m of this.msgs) m.t -= dt;
      if (this.msgs.length && this.msgs[0].t <= 0) { this.msgs.shift(); this.hudDirty = true; }
      this.drainVis = U.damp(this.drainVis, p.drainT > 0 ? 1 : 0, 6, dt);
      const animating = this.msgs.length || this.hitMarkT > 0 || this.drainVis > 0.02 || this.weapon.reloadT > 0 || this.mode === 'attract' || this.bootT >= 0;
      if ((this.hudDirty || animating) && this.hudTimer <= 0) { this.drawHud(); this.hudDirty = false; this.hudTimer = 0.05; }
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
      // movement (camera-relative)
      let mx = inp.mx, mz = inp.mz;
      const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
      const sp = inp.sprint ? 7.2 : 4.9;
      const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
      const tvx = (-sin * mz + cos * mx) * sp, tvz = (-cos * mz - sin * mx) * sp;
      p.vx = U.damp(p.vx, tvx, 12, dt); p.vz = U.damp(p.vz, tvz, 12, dt);
      p.x += p.vx * dt; p.z += p.vz * dt;
      this.resolve(p, 0.4, true);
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
      const tr = this.tracers.find((x) => x.life <= 0) || this.tracers[0];
      const m = w.group.localToWorld(new THREE.Vector3(0, 0, -0.6));
      const dir = new THREE.Vector3(hx - m.x, hy - m.y, hz - m.z); const L = dir.length(); dir.normalize();
      tr.m.position.copy(m); tr.m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); tr.m.scale.set(1, L, 1);
      tr.m.visible = true; tr.life = 0.09; tr.m.material.opacity = 1;
      this.burst(this.sparks, m.x, m.y, m.z, 6, 2.5, [0xff2040, 0xffffff, 0x30ff60], 0.25, 0);
      this.burst(this.sparks, hx, hy, hz, 10, 3, [0xffffff, 0xff3050], 0.35, 1);
      if (hitTree) this.damageTree(hitTree, d);
      else if (hy < 0.1) this.burst(this.bits, hx, 0.05, hz, 8, 2, [0xffffff, 0xdde6ff], 0.8, 2);
      this.hudDirty = true;
    }

    damageTree(t, d) {
      t.hp--; t.flashT = 0.08;
      this.stats.hits++;
      this.hitMarkT = 0.18;
      t.x += d.x * 0.35; t.z += d.z * 0.35; // knockback
      this.burst(this.bits, t.x, t.y + 1.4 * t.scale, t.z, 14, 3.5, [0x1f6b35, 0x2a8a45, 0xd9b04a], 1.2, 2);
      LA.emit('market:hit');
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

    /** Escape-mode spawner / endless-mode waves. */
    updateDirector(dt) {
      const alive = this.trees.filter((t) => t.alive).length;
      const maxTrees = U.q().maxTrees;
      if (this.mode === 'escape') {
        const cap = Math.min(maxTrees, 4 + Math.floor(this.stats.time / 40) + this.stats.collected);
        this.spawnT -= dt;
        if (this.spawnT <= 0 && alive < cap) {
          const sp = this.spawnPoint(); this.spawnTree(sp[0], sp[1]);
          this.spawnT = Math.max(1.6, 4.5 - this.stats.collected * 0.35 - this.stats.time / 120);
        }
      } else if (this.mode === 'endless') {
        const W = this.wave;
        if (W.state === 'break') {
          W.breakT -= dt;
          if (W.breakT <= 0) {
            W.n++; this.stats.wave = W.n; W.toSpawn = 5 + W.n * 3; W.state = 'fight';
            this.msg('WAVE ' + W.n, 2.5, '#ff6b6b');
            LA.Audio.waveGong(); LA.emit('market:wave', { n: W.n }); this.spawnT = 0.5;
          }
        } else {
          this.spawnT -= dt;
          const cap = Math.min(maxTrees, 5 + W.n);
          if (W.toSpawn > 0 && this.spawnT <= 0 && alive < cap) {
            const sp = this.spawnPoint(); this.spawnTree(sp[0], sp[1]); W.toSpawn--; W.alive++;
            this.spawnT = Math.max(0.5, 2.2 - W.n * 0.15);
          }
          if (W.toSpawn <= 0 && W.alive <= 0) {
            W.state = 'break'; W.breakT = 6;
            this.msg('WAVE ' + W.n + ' CLEARED!', 3, '#7dff9a');
            // a gingerbread snack restores patience
            const g = this.ginger.find((gg) => !gg.active);
            if (g) { const s = U.pick(this.gingerSpots); this.placeGinger(this.ginger.indexOf(g), s[0], s[1]); this.msg('A GINGERBREAD SNACK APPEARED', 3, '#ffd27a'); }
            LA.emit('market:waveClear', { n: W.n });
          }
        }
      }
    }

    updateTrees(dt, active) {
      const p = this.player;
      let talking = 0, bubbles = 0;
      this.shoutT -= dt;
      const camPos = this.camera.position;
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
        const dx = p.x - t.x, dz = p.z - t.z, dist = Math.hypot(dx, dz);
        let targetYaw = Math.atan2(dx, dz);
        const talkR = 1.75 + 0.55 * t.scale;
        if (active && t.spawnT <= 0) {
          let gx, gz;
          if (t.wander) {
            if (Math.hypot(t.wx - t.x, t.wz - t.z) < 0.6) { const a = R() * Math.PI * 2, r = U.rand(5, 9.5); t.wx = Math.cos(a) * r; t.wz = Math.sin(a) * r; }
            gx = t.wx - t.x; gz = t.wz - t.z; targetYaw = Math.atan2(gx, gz);
            if (this.mode === 'attract' && dist < 12) targetYaw = Math.atan2(dx, dz);
          } else { gx = dx; gz = dz; }
          const gl = Math.hypot(gx, gz) || 1;
          if (!t.wander && dist < talkR) {
            // TALKING: plant yourself in front of Lord Al and never stop
            t.state = 'talk';
            talking++;
            t.lineT -= dt;
            if (t.lineT <= 0) { this.say(t, U.pick(LINES), 2.4); t.lineT = U.rand(2.4, 3.4); }
            t.hop = 0;
            t.y = Math.abs(Math.sin(this.time * 9 + t.x)) * 0.04;
            if (this.mode !== 'attract') {
              const drain = (this.mode === 'endless' ? 8 + this.wave.n * 0.7 : 8 + this.stats.collected * 0.4) * dt;
              p.patience = Math.max(0, p.patience - drain);
              p.drainT = 2.2;
              this.hudDirty = true;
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
            if (air) {
              const v = (t.speed * dt) / 0.62;
              t.x += (ux / ul) * v; t.z += (uz / ul) * v;
            }
            t.y = air ? Math.sin((ph / 0.62) * Math.PI) * 0.38 : 0;
            const sq = air ? 1 + Math.sin((ph / 0.62) * Math.PI) * 0.06 : 1 - Math.sin(((ph - 0.62) / 0.38) * Math.PI) * 0.12;
            t.group.scale.set(t.scale * (2 - sq), t.scale * sq, t.scale * (2 - sq));
            // shout from a distance
            if (this.mode !== 'attract' && dist < 10 && this.shoutT <= 0 && bubbles < 3 && !t.bubble.visible) {
              t.lineT -= dt * 3;
              if (t.lineT <= 0) { this.say(t, U.pick(LINES)); t.lineT = U.rand(3, 6); this.shoutT = 1.1; bubbles++; }
            }
            if (this.mode === 'attract' && !t.bubble.visible && R() < dt * 0.15) this.say(t, U.pick(LINES), 3);
          }
          const ox = t.x, oz = t.z;
          this.resolve(t, 0.62 * t.scale, false);
          // don't walk through Lord Al either (they block you in!)
          if (this.mode !== 'attract') {
            const ddx = t.x - p.x, ddz = t.z - p.z, dd = Math.hypot(ddx, ddz), mn = 0.55 * t.scale + 0.45;
            if (dd < mn && dd > 0.001) { t.x = p.x + (ddx / dd) * mn; t.z = p.z + (ddz / dd) * mn; }
          }
          // stuck detection
          if (t.state === 'walk' && !t.wander) {
            const prog = t.lastD - dist; t.lastD = dist;
            if (prog < 0.1 * dt * t.speed && t.sideT <= 0) { t.stuckT += dt; if (t.stuckT > 0.8) { t.sideT = 1.5; t.stuckT = 0; t.side = -t.side; } }
            else t.stuckT = Math.max(0, t.stuckT - dt);
          }
          void ox; void oz;
        }
        if (t.state !== 'walk' || t.spawnT > 0) t.group.scale.setScalar(t.scale);
        t.yaw = U.dampAngle(t.yaw, targetYaw, 7, dt);
        const wob = t.state === 'talk' ? Math.sin(this.time * 6 + t.x) * 0.08 : Math.sin(t.hop * Math.PI * 2) * 0.05;
        t.group.position.set(t.x, t.y, t.z);
        t.group.rotation.set(t.state === 'talk' ? 0.08 : 0, t.yaw, wob);
        // mouth flapping
        if (t.mouthT > 0) { t.mouthT -= dt; t.face.material = this.faceMats[t.variant][(Math.floor(this.time * 9) % 2)]; }
        else t.face.material = this.faceMats[t.variant][0];
        // eyes track the camera (that's the unsettling bit)
        for (const e of t.eyes) e.lookAt(camPos);
        t.blinkT -= dt;
        const blink = t.blinkT < 0.12 && t.blinkT > 0 ? 0.1 : 1;
        if (t.blinkT <= 0) t.blinkT = U.rand(1.5, 5);
        for (const e of t.eyes) e.scale.y = blink;
        // hit flash
        if (t.flashT > 0) { t.flashT -= dt; t.body.material = this.treeFlashMat; } else t.body.material = this.treeBodyMat;
        // speech bubble pop-in / out
        if (t.bubble.visible) {
          t.bubbleT -= dt; t.bubblePop = Math.min(1, t.bubblePop + dt * 6);
          const k = U.easeOutBack(t.bubblePop) * Math.min(1, t.bubbleT * 4) / t.scale;
          t.bubble.scale.set(t.bubbleS[0] * k, t.bubbleS[1] * k, 1);
          if (t.bubbleT <= 0) t.bubble.visible = false;
        }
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
      const prompt = near && this.mode !== 'attract' ? (this.mode === 'endless' ? '[E] Eat Gingerbread Snack' : '[E] Collect Gingerbread Man') : '';
      if (prompt !== this.prompt) { this.prompt = prompt; this.hudDirty = true; }
      if (near && active && inp.interact && this.mode !== 'attract') {
        near.active = false; near.group.visible = false;
        this.burst(this.sparks, near.x, 1, near.z, 50, 5, [0xffd060, 0xffffff, 0xff8040], 1, 2);
        LA.Audio.pickup();
        if (this.mode === 'escape') {
          this.stats.collected++;
          this.msg('GINGERBREAD ' + this.stats.collected + ' / ' + this.stats.total, 2.2, '#ffd27a');
          LA.emit('market:pickup', { n: this.stats.collected });
          if (this.stats.collected >= this.stats.total) this.openGate();
        } else {
          p.patience = Math.min(100, p.patience + 40);
          this.msg('+40 PATIENCE', 2, '#7dff9a');
          LA.emit('market:pickup', { n: 0 });
        }
        this.hudDirty = true;
      } else if (active && inp.interact && this.mode === 'escape' && Math.hypot(p.x, p.z + 27) < 5 && !this.gateOpen) {
        LA.Audio.denied();
        this.msg('THE GATE IS LOCKED (' + this.stats.collected + '/' + this.stats.total + ')', 2, '#ff6b6b');
      }
    }

    openGate() {
      this.gateOpen = true;
      this.gateSignMat.map = this.signOpen;
      this.gateLight.color.setHex(0x30ff60);
      this.bulbs.forEach((b) => { if (b.gate) b.base.setHex(0x30ff60); });
      this.msg('THE GATE IS OPEN!', 3.5, '#7dff9a');
      this.msg('RUN TO THE EXIT (NORTH)', 3.5, '#ffffff');
      LA.Audio.gateOpen();
      LA.emit('market:gate');
    }

    updateWorld(dt) {
      const p = this.player;
      // gate bars slide up
      if (this.gate) {
        const ty = this.gateOpen ? 3.7 : 0;
        this.gate.bars.position.y = U.damp(this.gate.bars.position.y, ty, 1.5, dt);
        if (this.gateOpen && this.mode === 'escape' && !this.won && p.z < -28.3 && Math.abs(p.x) < 2.3) {
          this.won = true; LA.emit('market:win');
        }
      }
      // elder tree slowly turns to watch Lord Al
      const ey = Math.atan2(p.x, p.z);
      this.elder.rotation.y = U.dampAngle(this.elder.rotation.y, ey, 0.6, dt);
      for (const e of this.elderEyes) e.lookAt(this.camera.position);
      this.elderStar.rotation.y += dt;
      // elder occasionally whispers
      if (this.mode === 'escape' && Math.hypot(p.x, p.z) < 9 && R() < dt * 0.08) {
        this.msg('ELDER TREE: "' + U.pick(ELDER_LINES) + '"', 3, '#9fe6a8');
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
      for (const o of this.skyObjs) o.position.set(this.camera.position.x, o === this.skyObjs[2] ? 70 : 0, this.camera.position.z + (o === this.skyObjs[2] ? -60 : 0));
      // lamp light flicker
      this.lampLights.forEach((l, i) => { l.intensity = 40 * (0.9 + 0.1 * Math.sin(this.time * 13 + i * 3) * Math.sin(this.time * 7.3 + i)); });
    }

    /** Circle vs boxes/circles/bounds. Player also collides with trees. */
    resolve(o, r, isPlayer) {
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
      const L = 28.3;
      const inGate = this.gateOpen && Math.abs(o.x) < 2.3;
      o.x = U.clamp(o.x, -L, L);
      o.z = U.clamp(o.z, inGate ? -34 : -L, L);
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
      if (this.talking > 0) text(this.talking > 1 ? 'SURROUNDED BY SMALL TALK!' : 'TRAPPED IN CONVERSATION!', W / 2, H - 110, 20, '#ff9aa8');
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

    render(renderer) {
      renderer.setRenderTarget(this.target);
      renderer.render(this.scene, this.camera);
      renderer.setRenderTarget(null);
    }

    setQuality(q) {
      this.target.setSize(q.tv[0], q.tv[1]);
      this.setSnowCount(q.snow);
    }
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

  LA.Market = Market;
})(window.LA);

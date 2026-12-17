/* =====================================================================
   room.js — Lord Al's bedroom/study: the "real world" horror layer.
   Builds: room shell, royal CRT telly (with a custom CRT shader that
   displays the market render target + HUD and does the power-off
   collapse), the Royal Entertainment System console, the heavy door,
   the corridor beyond it, fake volumetric TV beam + dust, and Lord Al.
   Coordinates (metres): Lord Al sits near the origin facing -Z.
   TV is at z≈-1.8, the door is on the RIGHT wall (x=+3).
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, T = LA.Tex;
  const R = Math.random;

  const SCREEN_W = 1.04, SCREEN_H = 0.78;
  const SCREEN_POS = new THREE.Vector3(0, 1.2, -1.79);
  const DOOR = { x: 2.99, hingeZ: -0.42, width: 0.96, gap: 0.035, height: 2.06 };
  // sofa seat x-positions for multiplayer slots 0..3 (solo play sits in the middle, x = 0)
  const SEATS = [-0.42, 0.42, 1.26, -1.26];

  class Room {
    constructor() {
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.03, 60);
      this.scene.add(this.camera);
      this.tvBright = 0;      // 0..1 how much the TV lights the room
      this.corridor = 0;      // 0..1 corridor light level
      this.doorBurst = 0;     // 0..1 door blown open
      this.time = 0;
      this.flash = 0;         // muzzle flash bounce from the TV
      this.tv = { state: 'off', t: 0, static: 0, wobble: 0, flicker: 1 };
    }

    build(market) {
      const q = U.q();
      const s = this.scene;
      s.background = new THREE.Color(0x000000);
      s.fog = new THREE.Fog(0x020203, 6, 14);

      this.mats = {
        floor: new THREE.MeshStandardMaterial({ map: T.floorWood(), roughness: 0.82, metalness: 0 }),
        wall: new THREE.MeshStandardMaterial({ map: T.wallpaper(), roughness: 0.95 }),
        wains: new THREE.MeshStandardMaterial({ map: T.wainscot(), roughness: 0.7 }),
        ceil: new THREE.MeshStandardMaterial({ map: T.ceiling(), roughness: 1 }),
        walnut: new THREE.MeshStandardMaterial({ map: T.walnut(), roughness: 0.55 }),
        dark: new THREE.MeshStandardMaterial({ map: T.darkWood(), roughness: 0.7 }),
        door: new THREE.MeshStandardMaterial({ map: T.door(), roughness: 0.65 }),
        velvet: new THREE.MeshStandardMaterial({ map: T.velvet('#6a0c18'), roughness: 0.9 }),
        purple: new THREE.MeshStandardMaterial({ map: T.velvet('#3a1450'), roughness: 0.9 }),
        ermine: new THREE.MeshStandardMaterial({ map: T.ermine(), roughness: 1 }),
        gold: new THREE.MeshStandardMaterial({ color: 0xc9a040, roughness: 0.32, metalness: 0.9 }),
        brass: new THREE.MeshStandardMaterial({ color: 0xb08a3a, roughness: 0.35, metalness: 0.85 }),
        plastic: new THREE.MeshStandardMaterial({ color: 0x141016, roughness: 0.35 }),
        skin: new THREE.MeshStandardMaterial({ color: 0xe2b79a, roughness: 0.75 }),
        vc: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
        rug: new THREE.MeshStandardMaterial({ map: T.rug(), roughness: 1 }),
      };

      this.buildShell();
      this.buildTV(market);
      this.buildConsole();
      this.buildDoorAndCorridor();
      this.buildFurniture();
      this.mates = new Map();   // slot → sofa avatar of a multiplayer teammate
      this.seatX = 0;
      this.setLocalLook(LA.Look.current);
      this.buildFrost();
      this.buildLights(q);
      this.buildAtmosphere(q);
      this.applyShadows(q);
    }

    /* ---------- walls / floor / ceiling ---------- */
    buildShell() {
      const s = this.scene, m = this.mats;
      const W = 6, D = 5.2, H = 3.0;
      const plane = (w, h, mat, x, y, z, ry, rx = 0, rep) => {
        const g = new THREE.PlaneGeometry(w, h);
        if (rep) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rep[0], uv.getY(i) * rep[1]); }
        const mesh = new THREE.Mesh(g, mat);
        mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, 0);
        mesh.receiveShadow = true; s.add(mesh); return mesh;
      };
      plane(W, D, m.floor, 0, 0, 0, 0, -Math.PI / 2, [1, 0.87]);
      plane(W, D, m.ceil, 0, H, 0, 0, Math.PI / 2);
      // upper wallpaper + lower wainscot on each wall
      const wall = (len, x, z, ry) => {
        plane(len, 2.0, m.wall, x, 2.0, z, ry, 0, [len / 6, 1]);
        plane(len, 1.0, m.wains, x, 0.5, z, ry, 0, [len / 6, 1]);
      };
      wall(W, 0, -D / 2, 0);            // front (TV wall)
      wall(W, 0, D / 2, Math.PI);       // back
      wall(D, -W / 2, 0, Math.PI / 2);  // left (window)
      // right wall with a door opening z ∈ [-1.4, -0.4], h 2.1
      const rz0 = -D / 2, rz1 = D / 2, d0 = -1.42, d1 = -0.38;
      wall(d0 - rz0, W / 2, (rz0 + d0) / 2, -Math.PI / 2);
      wall(rz1 - d1, W / 2, (d1 + rz1) / 2, -Math.PI / 2);
      plane(d1 - d0, H - 2.12, m.wall, W / 2, 2.12 + (H - 2.12) / 2, (d0 + d1) / 2, -Math.PI / 2);
      // crown moulding & skirting boards
      const box = new THREE.BoxGeometry(1, 1, 1);
      const B = new U.Batcher();
      for (const [x, z, w, ry] of [[0, -D / 2, W, 0], [0, D / 2, W, 0], [-W / 2, 0, D, Math.PI / 2]]) {
        B.add('dark', box, U.mat(x, 2.95, z, 0, ry, 0, w, 0.1, 0.08));
        B.add('dark', box, U.mat(x, 0.06, z, 0, ry, 0, w, 0.12, 0.04));
      }
      B.add('dark', box, U.mat(W / 2, 0.06, (rz0 + d0) / 2, 0, Math.PI / 2, 0, d0 - rz0, 0.12, 0.04));
      B.add('dark', box, U.mat(W / 2, 0.06, (d1 + rz1) / 2, 0, Math.PI / 2, 0, rz1 - d1, 0.12, 0.04));
      // ceiling beams
      for (let z = -2; z <= 2; z += 1.3) B.add('dark', box, U.mat(0, 2.9, z, 0, 0, 0, W, 0.18, 0.16));
      const g = B.build({ dark: m.dark }, { receiveShadow: true });
      s.add(g);
    }

    /* ---------- the Royal Telly ---------- */
    buildTV(market) {
      const s = this.scene, m = this.mats;
      const tv = new THREE.Group();
      const box = new THREE.BoxGeometry(1, 1, 1);
      // stand / cabinet
      const stand = new THREE.Mesh(box, m.walnut); stand.scale.set(1.75, 0.62, 0.72); stand.position.set(0, 0.31, -2.18);
      stand.castShadow = stand.receiveShadow = true; tv.add(stand);
      for (const sx of [-0.42, 0.42]) {
        const k = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), m.brass); k.position.set(sx, 0.36, -1.81); tv.add(k);
      }
      // CRT body
      const body = new THREE.Mesh(box, m.walnut); body.scale.set(1.34, 1.06, 0.52); body.position.set(0, 1.15, -2.06);
      body.castShadow = body.receiveShadow = true; tv.add(body);
      const back = new THREE.Mesh(box, m.plastic); back.scale.set(1.0, 0.82, 0.42); back.position.set(0, 1.13, -2.45); tv.add(back);
      // bezel: black frame with a hole for the tube
      const shape = new THREE.Shape();
      shape.moveTo(-0.62, -0.5); shape.lineTo(0.62, -0.5); shape.lineTo(0.62, 0.5); shape.lineTo(-0.62, 0.5); shape.closePath();
      const hole = new THREE.Path();
      const hw = SCREEN_W / 2 + 0.01, hh = SCREEN_H / 2 + 0.01, r = 0.07;
      hole.moveTo(-hw + r, -hh); hole.lineTo(hw - r, -hh); hole.quadraticCurveTo(hw, -hh, hw, -hh + r); hole.lineTo(hw, hh - r);
      hole.quadraticCurveTo(hw, hh, hw - r, hh); hole.lineTo(-hw + r, hh); hole.quadraticCurveTo(-hw, hh, -hw, hh - r); hole.lineTo(-hw, -hh + r);
      hole.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
      shape.holes.push(hole);
      const bezel = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }),
        new THREE.MeshStandardMaterial({ color: 0x0c0b0d, roughness: 0.4 }));
      bezel.position.set(0, 1.2, -1.82); bezel.scale.set(1.0, 0.98, 1); tv.add(bezel);
      // knobs + speaker + label
      for (const [x, y] of [[0.55, 0.81], [0.43, 0.81]]) {
        const k = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.03, 12), m.brass);
        k.rotation.x = Math.PI / 2; k.position.set(x, y - 0.12, -1.78); tv.add(k);
      }
      const lbl = T.canvas(256, 48), lg = lbl.getContext('2d');
      lg.fillStyle = '#c9a24a'; lg.font = 'bold 30px Georgia, serif'; lg.textAlign = 'center'; lg.fillText('ROYAL  TELLY', 128, 34);
      const label = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.056), new THREE.MeshBasicMaterial({ map: T.toTex(lbl), transparent: true, color: 0x8a7040 }));
      label.position.set(-0.32, 0.69, -1.78); tv.add(label);
      this.tvLed = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), new THREE.MeshBasicMaterial({ color: 0x30ff60 }));
      this.tvLed.position.set(0.32, 0.69, -1.785); tv.add(this.tvLed);
      // rabbit-ear antenna
      const ant = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), m.plastic); ant.position.set(0.1, 1.68, -2.1); tv.add(ant);
      for (const a of [-0.5, 0.6]) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.8, 5), m.gold);
        rod.position.set(0.1 + Math.sin(a) * 0.4, 1.68 + Math.cos(a) * 0.4, -2.1); rod.rotation.z = -a; tv.add(rod);
      }
      // a sad tinsel garland on the telly — it IS Christmas
      const tin = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.018, 4, 30, Math.PI), new THREE.MeshStandardMaterial({ color: 0xd9b04a, metalness: 0.8, roughness: 0.3 }));
      tin.position.set(0, 1.72, -1.84); tin.rotation.z = Math.PI; tin.scale.set(0.95, 0.12, 1); tv.add(tin);

      // ---- the CRT screen: curved glass + custom shader
      const geo = new THREE.PlaneGeometry(SCREEN_W, SCREEN_H, 24, 18);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) / (SCREEN_W / 2), y = pos.getY(i) / (SCREEN_H / 2);
        pos.setZ(i, 0.03 * (1 - 0.5 * (x * x + y * y)));
      }
      geo.computeVertexNormals();
      this.tvMat = new THREE.ShaderMaterial({
        uniforms: {
          tScene: { value: market.target.texture }, tHud: { value: market.hudTex },
          uTime: { value: 0 }, uSX: { value: 1 }, uSY: { value: 1 }, uGain: { value: 1 }, uOn: { value: 0 },
          uStatic: { value: 0 }, uFlicker: { value: 1 }, uWobble: { value: 0 }, uRes: { value: new THREE.Vector2(640, 480) },
          uRefl: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) },
        },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          uniform sampler2D tScene; uniform sampler2D tHud;
          uniform float uTime, uSX, uSY, uGain, uOn, uStatic, uFlicker, uWobble, uRefl;
          uniform vec2 uRes; uniform vec3 uTint;
          varying vec2 vUv;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
          void main(){
            vec2 c = vUv - 0.5;
            float r2 = dot(c, c);
            c *= 1.0 + 0.12 * r2;                       // barrel distortion
            vec2 p = c / vec2(uSX, uSY);                // power-off squash
            vec2 suv = p + 0.5;
            suv.x += sin(suv.y * 38.0 + uTime * 31.0) * 0.006 * uWobble;
            suv.y += (hash(vec2(floor(uTime * 20.0), 1.0)) - 0.5) * 0.01 * uStatic;
            vec3 col = vec3(0.0);
            if (suv.x > 0.0 && suv.x < 1.0 && suv.y > 0.0 && suv.y < 1.0) {
              float ca = 0.0012 + 0.006 * uWobble + 0.003 * uStatic;
              col.r = texture2D(tScene, suv + vec2(ca, 0.0)).r;
              col.g = texture2D(tScene, suv).g;
              col.b = texture2D(tScene, suv - vec2(ca, 0.0)).b;
              vec4 hud = texture2D(tHud, suv);
              col = mix(col, hud.rgb, hud.a);
              col = col / (1.0 + col * 0.35);            // gentle highlight roll-off
              col *= 0.78 + 0.22 * sin(suv.y * uRes.y * 3.14159);     // scanlines
              col *= 0.94 + 0.06 * sin(suv.x * uRes.x * 2.0 * 3.14159); // aperture grille
              float n = hash(suv * uRes + fract(uTime * 7.0) * 100.0);
              col = mix(col, vec3(n * 0.9), uStatic);
              col *= 1.0 - 0.08 * smoothstep(0.0, 0.08, sin(suv.y * 2.5 - uTime * 1.7)) * (0.4 + uStatic);
              vec2 vv = suv - 0.5; col *= 1.0 - dot(vv, vv) * 0.8;
              col *= uGain * uFlicker * 1.25;
            }
            // halo around the collapsing line / dot
            vec2 ex = max(abs(c) - vec2(uSX, uSY) * 0.5, 0.0);
            float glow = exp(-length(ex) * 40.0) * max(0.0, uGain - 1.0) * 0.25 * step(uSY, 0.5);
            col += vec3(0.8, 0.9, 1.0) * glow;
            col *= uTint;
            col *= uOn;
            // dead glass when off: dark grey-green with a faint reflection
            // (values are linear and skip tone mapping, so keep them tiny or the dead glass glows)
            vec3 glass = vec3(0.0016, 0.0021, 0.0019);
            float refl = smoothstep(0.35, 0.0, length(vUv - vec2(0.3, 0.72))) * 0.012;
            glass += vec3(refl) * (0.25 + uRefl) * vec3(1.0, 0.92, 0.8);
            col = max(col, glass);
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }`,
        toneMapped: false,
      });
      this.screen = new THREE.Mesh(geo, this.tvMat);
      this.screen.position.copy(SCREEN_POS);
      tv.add(this.screen);
      s.add(tv);
      this.tvGroup = tv;
    }

    /* ---------- Royal Entertainment System (the console) ---------- */
    buildConsole() {
      const s = this.scene, m = this.mats;
      const table = new THREE.Group(); table.position.set(0.95, 0, -1.15);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 20), m.walnut); top.position.y = 0.54; top.castShadow = top.receiveShadow = true; table.add(top);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.52, 8), m.dark); leg.position.y = 0.27; table.add(leg);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.03, 12), m.dark); foot.position.y = 0.015; table.add(foot);
      s.add(table);

      const c = new THREE.Group(); c.position.set(0.95, 0.56, -1.15); c.rotation.y = -0.55;
      const box = new THREE.BoxGeometry(1, 1, 1);
      const body = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0x23122e, roughness: 0.4 }));
      body.scale.set(0.4, 0.085, 0.28); body.position.y = 0.0425; body.castShadow = true; c.add(body);
      const trim = new THREE.Mesh(box, m.gold); trim.scale.set(0.405, 0.008, 0.285); trim.position.y = 0.06; c.add(trim);
      const label = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.05), new THREE.MeshBasicMaterial({ map: T.consoleLabel(), color: 0x999999 }));
      label.position.set(-0.06, 0.04, 0.1405); c.add(label);
      // cartridge sticking out of the top
      const cart = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.5 }));
      cart.scale.set(0.15, 0.07, 0.025); cart.position.set(-0.05, 0.11, -0.04); c.add(cart);
      const cartLbl = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.05), new THREE.MeshBasicMaterial({ map: T.cartridge(), color: 0xaaaaaa }));
      cartLbl.position.set(-0.05, 0.115, -0.027); c.add(cartLbl);
      // the all-important POWER button
      const btnBase = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.012, 16), m.gold); btnBase.position.set(0.12, 0.09, 0.07); c.add(btnBase);
      this.powerBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.016, 16), new THREE.MeshStandardMaterial({ color: 0xc0101e, roughness: 0.35, emissive: 0x300000 }));
      this.powerBtn.position.set(0.12, 0.1, 0.07); c.add(this.powerBtn);
      const reset = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.012, 12), m.plastic); reset.position.set(0.12, 0.095, 0.0); c.add(reset);
      this.consoleLed = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 4), new THREE.MeshBasicMaterial({ color: 0x30ff60 }));
      this.consoleLed.position.set(0.17, 0.088, 0.1); c.add(this.consoleLed);
      // cable from console to telly
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0.95, 0.6, -1.3), new THREE.Vector3(0.9, 0.02, -1.6), new THREE.Vector3(0.6, 0.02, -2.2), new THREE.Vector3(0.5, 0.7, -2.5)]);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.008, 5), m.plastic); s.add(cable);
      s.add(c);
      this.consoleGroup = c;
      c.updateMatrixWorld(true);
      this.powerBtnWorld = this.powerBtn.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.008, 0));
      this.consoleLook = new THREE.Vector3(0.95, 0.62, -1.15);
    }

    /* ---------- the door, its gap, and the corridor beyond ---------- */
    buildDoorAndCorridor() {
      const s = this.scene, m = this.mats;
      const box = new THREE.BoxGeometry(1, 1, 1);
      // frame (casing)
      for (const [z, w] of [[-1.44, 0.08], [-0.36, 0.08]]) {
        const p = new THREE.Mesh(box, m.dark); p.scale.set(0.1, 2.2, w); p.position.set(2.97, 1.1, z); s.add(p);
      }
      const lint = new THREE.Mesh(box, m.dark); lint.scale.set(0.1, 0.1, 1.16); lint.position.set(2.97, 2.17, -0.9); s.add(lint);
      // door on a hinge pivot (opens INTO the room)
      const pivot = new THREE.Group(); pivot.position.set(DOOR.x, 0, DOOR.hingeZ);
      const panel = new THREE.Mesh(box, m.door);
      panel.scale.set(0.05, DOOR.height, DOOR.width); panel.position.set(0, DOOR.gap + DOOR.height / 2, -DOOR.width / 2);
      panel.castShadow = panel.receiveShadow = true; pivot.add(panel);
      // the door texture is on the ±x faces; rotate uv by putting the panel geometry as is (good enough)
      // brass lever handle (room side = -x)
      const plate = new THREE.Mesh(box, m.brass); plate.scale.set(0.012, 0.16, 0.05); plate.position.set(-0.03, 1.0, -0.86); pivot.add(plate);
      const handle = new THREE.Group(); handle.position.set(-0.05, 1.03, -0.86);
      const lever = new THREE.Mesh(box, m.brass); lever.scale.set(0.025, 0.022, 0.13); lever.position.set(-0.02, 0, 0.055); handle.add(lever);
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 8), m.brass); knob.rotation.z = Math.PI / 2; handle.add(knob);
      pivot.add(handle);
      const keyhole = new THREE.Mesh(new THREE.CircleGeometry(0.008, 8), new THREE.MeshBasicMaterial({ color: 0x000000 }));
      keyhole.position.set(-0.037, 0.93, -0.86); keyhole.rotation.y = -Math.PI / 2; pivot.add(keyhole);
      this.keyholeMat = keyhole.material;
      // festive wreath on the door (it rattles with the handle)
      const wreath = new THREE.Group(); wreath.position.set(-0.06, 1.55, -0.48);
      const wr = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.05, 6, 16), new THREE.MeshStandardMaterial({ color: 0x1b4a24, roughness: 0.9 }));
      wr.rotation.y = Math.PI / 2; wreath.add(wr);
      const bow = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshStandardMaterial({ color: 0xb0101e, roughness: 0.6 }));
      bow.position.set(-0.03, -0.16, 0); bow.scale.set(0.6, 0.8, 1.6); wreath.add(bow);
      pivot.add(wreath);
      s.add(pivot);
      this.door = { pivot, handle, wreath, angle: 0, jiggle: 0 };

      // corridor: unlit-but-tinted materials so we control exactly what light leaks under the door
      const cor = new THREE.Group();
      const tint = (map, rep) => { const t = map.clone(); t.needsUpdate = true; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return new THREE.MeshBasicMaterial({ map: t, color: 0x000000 }); };
      this.corMats = [tint(T.floorWood(), [1, 2]), tint(T.wallpaper(), [1, 1]), tint(T.wallpaper(), [1, 1])];
      const cf = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 8), this.corMats[0]); cf.rotation.x = -Math.PI / 2; cf.position.set(4.1, 0.001, -0.6); cor.add(cf);
      const cw = new THREE.Mesh(new THREE.PlaneGeometry(8, 3), this.corMats[1]); cw.rotation.y = -Math.PI / 2; cw.position.set(5.2, 1.5, -0.6); cor.add(cw);
      const cw2 = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 3), this.corMats[2]); cw2.position.set(4.1, 1.5, -4.6); cor.add(cw2);
      const cw3 = cw2.clone(); cw3.position.z = 3.4; cw3.rotation.y = Math.PI; cor.add(cw3);
      const cc = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 8), new THREE.MeshBasicMaterial({ color: 0x050403 })); cc.rotation.x = Math.PI / 2; cc.position.set(4.1, 3.0, -0.6); cor.add(cc);
      // outside face of the right wall (seen only when the door is open)
      const ow = new THREE.Mesh(new THREE.PlaneGeometry(8, 3), this.corMats[2]); ow.rotation.y = Math.PI / 2; ow.position.set(3.02, 1.5, -0.6);
      ow.material = this.corMats[1]; cor.add(ow);
      // ceiling lamp
      this.corLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.1, 12), new THREE.MeshBasicMaterial({ color: 0x111111 }));
      this.corLamp.position.set(4.1, 2.92, -0.9); cor.add(this.corLamp);
      s.add(cor);
      this.corridorGroup = cor;
      // the gap: a glowing slit right under the door + the light spill on the floorboards
      this.slitMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
      const slit = new THREE.Mesh(new THREE.PlaneGeometry(DOOR.width - 0.02, DOOR.gap), this.slitMat);
      slit.rotation.y = -Math.PI / 2; slit.position.set(3.04, DOOR.gap / 2, DOOR.hingeZ - DOOR.width / 2); s.add(slit);
      this.slit = slit;
      const sg = new THREE.PlaneGeometry(1.0, 1.15); sg.rotateX(-Math.PI / 2); sg.rotateY(-Math.PI / 2);
      this.spillMat = new THREE.MeshBasicMaterial({ map: T.spill(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, color: 0xffd08a });
      const spill = new THREE.Mesh(sg, this.spillMat); spill.position.set(2.42, 0.004, -0.9); s.add(spill);
      // the mouse's feet blocking the light (two shadow blobs on the spill)
      this.feetMat = new THREE.MeshBasicMaterial({ map: T.softDot(), color: 0x000000, transparent: true, opacity: 0, depthWrite: false });
      this.feet = [];
      for (const z of [-0.72, -1.08]) {
        const f = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.26), this.feetMat);
        f.rotation.x = -Math.PI / 2; f.position.set(2.82, 0.006, z); s.add(f); this.feet.push(f);
      }
    }

    /* ---------- furniture & props ---------- */
    buildFurniture() {
      const s = this.scene, m = this.mats;
      const box = new THREE.BoxGeometry(1, 1, 1);
      // rug
      const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 2.1), m.rug); rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.003, -0.6); rug.receiveShadow = true; s.add(rug);
      // the shared royal sofa: four velvet seats facing the telly (solo, His Lordship sprawls in the middle)
      const SB = new U.Batcher();
      const sofaZ = 0.42;
      SB.add('velvet', box, U.mat(0, 0.27, sofaZ, 0, 0, 0, 3.5, 0.24, 0.7));                       // base
      for (const x of SEATS) {
        SB.add('velvet', box, U.mat(x, 0.45, sofaZ - 0.03, 0, 0, 0, 0.82, 0.14, 0.62));             // seat cushions
        SB.add('velvet', box, U.mat(x, 0.86, sofaZ + 0.27, -0.12, 0, 0, 0.8, 0.62, 0.16));          // back cushions
        SB.add('gold', box, U.mat(x, 0.92, sofaZ + 0.37, -0.12, 0, 0, 0.06, 0.06, 0.02));          // tufting buttons
      }
      SB.add('purple', box, U.mat(0, 0.86, sofaZ + 0.37, -0.08, 0, 0, 3.5, 0.9, 0.08));             // backrest frame
      SB.add('gold', box, U.mat(0, 1.33, sofaZ + 0.4, -0.08, 0, 0, 3.56, 0.07, 0.1));               // gilded crest rail
      for (const sx of [-1, 1]) {
        SB.add('purple', box, U.mat(sx * 1.84, 0.5, sofaZ, 0, 0, 0, 0.2, 0.55, 0.72));               // arms
        SB.add('velvet', box, U.mat(sx * 1.84, 0.8, sofaZ - 0.02, 0, 0, 0, 0.24, 0.1, 0.74));
        SB.add('gold', new THREE.SphereGeometry(0.06, 10, 8), U.mat(sx * 1.84, 0.82, sofaZ - 0.4));
        for (const z of [-0.28, 0.3]) SB.add('gold', new THREE.CylinderGeometry(0.035, 0.025, 0.16, 8), U.mat(sx * 1.7, 0.08, sofaZ + z));
      }
      SB.add('gold', box, U.mat(0, 0.16, sofaZ - 0.36, 0, 0, 0, 3.52, 0.04, 0.02));                 // gilded skirt piping
      const sofa = SB.build({ velvet: m.velvet, purple: m.purple, gold: m.gold }, { castShadow: true, receiveShadow: true });
      s.add(sofa);
      this.sofa = sofa;
      // portrait of Lord Al + WANTED poster on the TV wall
      const frame = (x, y, w, h, tex, rz = 0) => {
        const g = new THREE.Group(); g.position.set(x, y, -2.585); g.rotation.z = rz;
        const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })); pic.position.z = 0.01; g.add(pic);
        return g;
      };
      const por = frame(-1.85, 1.75, 0.62, 0.78, T.portrait());
      for (const [x, y, w, h] of [[0, 0.42, 0.78, 0.08], [0, -0.42, 0.78, 0.08], [-0.35, 0, 0.08, 0.92], [0.35, 0, 0.08, 0.92]]) {
        const f = new THREE.Mesh(box, m.gold); f.scale.set(w, h, 0.05); f.position.set(x, y, 0.02); por.add(f);
      }
      s.add(por);
      s.add(frame(1.45, 1.5, 0.4, 0.53, T.wanted(), 0.05));
      // bookshelf
      const shelf = new THREE.Group(); shelf.position.set(-2.72, 0, -1.7);
      const sb = new THREE.Mesh(box, m.dark); sb.scale.set(0.42, 2.3, 1.3); sb.position.y = 1.15; sb.castShadow = sb.receiveShadow = true; shelf.add(sb);
      const BB = new U.Batcher();
      for (let r = 0; r < 4; r++) {
        let z = -0.58;
        while (z < 0.55) {
          const w = U.rand(0.035, 0.07), h = U.rand(0.2, 0.34);
          BB.add('vc', box, U.mat(0.2, 0.25 + r * 0.52 + h / 2, z + w / 2, 0, 0, U.rand(-0.06, 0.06), 0.03, h, w), U.pick([0x5a1a1a, 0x1a3a2a, 0x2a2a4a, 0x6a4a1a, 0x3a1a3a, 0x222222]));
          z += w + 0.004;
        }
      }
      shelf.add(BB.build({ vc: m.vc }));
      s.add(shelf);
      // grandfather clock (it ticks)
      const clock = new THREE.Group(); clock.position.set(-2.7, 0, 2.15);
      const cb = new THREE.Mesh(box, m.walnut); cb.scale.set(0.35, 2.1, 0.45); cb.position.y = 1.05; cb.castShadow = true; clock.add(cb);
      const cf = new THREE.Mesh(new THREE.CircleGeometry(0.15, 20), new THREE.MeshStandardMaterial({ color: 0xd8cfb0, roughness: 0.6 }));
      cf.rotation.y = Math.PI / 2; cf.position.set(0.18, 1.75, 0); clock.add(cf);
      s.add(clock);
      this.clockPos = new THREE.Vector3(-2.6, 1.7, 2.15);
      // window with curtains on the left wall
      const win = new THREE.Group(); win.position.set(-2.98, 1.55, 0.5);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.3), new THREE.MeshBasicMaterial({ map: T.windowView(), color: 0x606880 }));
      pane.rotation.y = Math.PI / 2; win.add(pane);
      for (const [y, z, w, h] of [[0.66, 0, 0.08, 1.12], [-0.66, 0, 0.08, 1.12], [0, 0.52, 1.4, 0.08], [0, -0.52, 1.4, 0.08], [0, 0, 1.3, 0.04], [0, 0, 0.04, 1.0]]) {
        const f = new THREE.Mesh(box, m.dark); f.scale.set(0.06, w, h); f.position.set(0.02, y, z); win.add(f);
      }
      for (const sz of [-1, 1]) {
        const cg = new THREE.PlaneGeometry(0.5, 2.0, 10, 1);
        const p = cg.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 28) * 0.03);
        cg.computeVertexNormals();
        const cur = new THREE.Mesh(cg, m.velvet); cur.rotation.y = Math.PI / 2; cur.position.set(0.08, 0.05, sz * 0.62); win.add(cur);
      }
      s.add(win);
      // side table with a goblet next to the sofa
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 16), m.walnut); st.position.set(-2.25, 0.6, 0.3); s.add(st);
      const stl = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.6, 8), m.dark); stl.position.set(-2.25, 0.3, 0.3); s.add(stl);
      const gob = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0.03, 0), new THREE.Vector2(0.01, 0.02), new THREE.Vector2(0.008, 0.08), new THREE.Vector2(0.04, 0.1), new THREE.Vector2(0.045, 0.17)], 12), m.gold);
      gob.position.set(-2.2, 0.615, 0.25); s.add(gob);
      // a lonely stocking hung on the TV wall
      const stock = new THREE.Mesh(box, m.velvet); stock.scale.set(0.12, 0.28, 0.04); stock.position.set(-1.05, 1.35, -2.56); s.add(stock);
      const toe = new THREE.Mesh(box, m.velvet); toe.scale.set(0.14, 0.08, 0.04); toe.position.set(-1.0, 1.22, -2.56); s.add(toe);
      const cuff = new THREE.Mesh(box, m.ermine); cuff.scale.set(0.14, 0.06, 0.05); cuff.position.set(-1.05, 1.5, -2.555); s.add(cuff);
    }

    /* ---------- Lord Al(s) on the sofa ---------- */
    /** The local player's seated avatar (seen in the menu shot; in first person the upper body hides). */
    setLocalLook(look) {
      const wasHidden = this.lordAl && !this.lordAl.upper.visible;
      if (this.lordAl) LA.Avatar.dispose(this.lordAl);
      this.lordAl = LA.Avatar.build(look, { pose: 'seated', shadows: true });
      this.lordAl.group.position.set(this.seatX, 0, 0.05);
      if (wasHidden) this.lordAl.upper.visible = false;
      this.scene.add(this.lordAl.group);
    }
    setSeat(x) { this.seatX = x; this.lordAl.group.position.x = x; }

    /** players: [{slot, look}] for everyone except the local player. */
    syncMates(players) {
      const keep = new Set();
      for (const p of players) {
        keep.add(p.slot);
        let m = this.mates.get(p.slot);
        if (m && !LA.Look.same(m.look, p.look)) { this.removeMate(p.slot); m = null; }
        if (!m) {
          const parts = LA.Avatar.build(p.look, { pose: 'seated', shadows: true });
          const tag = LA.Avatar.nameTag(LA.Look.cleanName(p.look.name), '#ffe9b0', 0.42);
          tag.position.set(0, 1.86, 0.2); parts.group.add(tag);
          m = { slot: p.slot, look: p.look, parts, tag, yaw: 0, pitch: 0, view: 'tv', fear: 0, jump: 0, grabbed: false, t: Math.random() * 10 };
          parts.group.position.set(Room.seatOf(p.slot), 0, 0.05);
          this.scene.add(parts.group);
          this.mates.set(p.slot, m);
        }
      }
      for (const slot of [...this.mates.keys()]) if (!keep.has(slot)) this.removeMate(slot);
    }
    removeMate(slot) {
      const m = this.mates.get(slot); if (!m) return;
      LA.Avatar.dispose(m.parts); this.mates.delete(slot);
    }
    clearMates() { for (const slot of [...this.mates.keys()]) this.removeMate(slot); }

    /** Animate teammates: heads follow where they're looking, pads bob, they shiver with fear. */
    updateMates(dt, fear, playing) {
      const lit = Math.max(0.12, this.tvBright * this.tv.flicker);
      for (const m of this.mates.values()) {
        const p = m.parts; m.t += dt;
        if (m.grabbed) continue;
        const yaw = U.clamp(-m.yaw, -1.4, 1.4), pitch = U.clamp(m.pitch, -0.6, 0.5);
        p.head.rotation.y = U.dampAngle(p.head.rotation.y, yaw * 0.75, 8, dt);
        p.head.rotation.x = U.damp(p.head.rotation.x, pitch * 0.7, 8, dt);
        p.upper.rotation.y = U.damp(p.upper.rotation.y, yaw * 0.25, 5, dt);
        const f = Math.max(fear, m.fear);
        p.upper.rotation.x = U.damp(p.upper.rotation.x, m.view === 'tv' && playing ? -0.12 : 0.05 + f * 0.1, 4, dt); // lean in to play
        p.upper.rotation.z = f > 0.5 ? Math.sin(m.t * 37) * 0.012 * f : 0;
        if (p.pad) { p.pad.position.y = 0.79 + (playing && m.view === 'tv' ? Math.abs(Math.sin(m.t * 7)) * 0.015 : 0); p.pad.rotation.z = playing ? Math.sin(m.t * 3.1) * 0.15 : 0; }
        m.jump = Math.max(0, m.jump - dt * 2);
        p.group.position.y = Math.sin(m.jump * Math.PI) * 0.25;
        m.tag.material.opacity = 0.25 + lit * 0.75;
      }
    }

    /* ---------- frost & pine needles creeping over the bezel (Skinwalker warning) ---------- */
    buildFrost() {
      this.frostMat = new THREE.MeshBasicMaterial({ map: T.frostBezel(), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
      const f = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.04), this.frostMat);
      f.position.set(0, 1.2, -1.745); f.renderOrder = 4; f.visible = false;
      this.scene.add(f); this.frost = f;
      this.frostLevel = 0; this.frostShown = 0;
    }

    /* ---------- lighting ---------- */
    buildLights(q) {
      const s = this.scene;
      this.hemi = new THREE.HemisphereLight(0x2a3550, 0x120a06, 0.35); s.add(this.hemi);
      this.moon = new THREE.DirectionalLight(0x6f84c8, 0.35); this.moon.position.set(-6, 3, 1.5); this.moon.target.position.set(0, 0, 0.5); s.add(this.moon, this.moon.target);
      // TV glow: a wide soft spotlight from the screen toward Lord Al
      this.tvLight = new THREE.SpotLight(0x9fc0ff, 0, 0, 1.15, 0.85, 1.6);
      this.tvLight.position.set(0, 1.2, -1.65);
      this.tvLight.target.position.set(0, 0.9, 1.2);
      this.tvLight.shadow.camera.near = 0.15; this.tvLight.shadow.camera.far = 7;
      this.tvLight.shadow.bias = -0.0015; this.tvLight.shadow.normalBias = 0.02;
      s.add(this.tvLight, this.tvLight.target);
      // soft fill from the screen glow: lights the bezel, stand, walls and ceiling near the telly
      this.tvFill = new THREE.PointLight(0x8fa8ff, 0, 5.5, 1.4);
      this.tvFill.position.set(0, 1.25, -1.35); s.add(this.tvFill);
      // light leaking from the corridor (near the floor by the door)
      this.spillLight = new THREE.PointLight(0xffc070, 0, 3.2, 1.6);
      this.spillLight.position.set(2.75, 0.12, -0.9); s.add(this.spillLight);
    }

    applyShadows(q) {
      this.tvLight.castShadow = q.shadows;
      if (this.tvLight.shadow.map) { this.tvLight.shadow.map.dispose(); this.tvLight.shadow.map = null; }
      this.tvLight.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      this.scene.traverse((o) => { if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((mm) => { mm.needsUpdate = true; }); } });
      if (this.beam) this.beam.visible = q.beam;
      if (this.dust) this.dust.geometry.setDrawRange(0, q.dust);
    }

    /* ---------- fake volumetrics: TV beam, glow halo, dust motes ---------- */
    buildAtmosphere(q) {
      const s = this.scene;
      // truncated pyramid from the screen toward Lord Al
      const g = new THREE.CylinderGeometry(0.58, 1.6, 2.6, 4, 1, true);
      g.rotateY(Math.PI / 4); g.rotateX(-Math.PI / 2); g.translate(0, 0, 1.3);
      g.scale(1, 0.78, 1);
      this.beamMat = new THREE.ShaderMaterial({
        uniforms: { uI: { value: 0 }, uColor: { value: new THREE.Color(0x8fb0ff) } },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        vertexShader: `varying float vZ; varying vec3 vN; varying vec3 vV; void main(){ vZ = position.z / 2.6; vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform float uI; uniform vec3 uColor; varying float vZ; varying vec3 vN; varying vec3 vV;
          void main(){ float edge = 1.0 - abs(dot(normalize(vN), normalize(vV))); float a = uI * (1.0 - vZ) * pow(edge, 2.5) * 0.11 * smoothstep(0.0, 0.08, vZ);
          gl_FragColor = vec4(uColor * a, 1.0); }`,
      });
      this.beam = new THREE.Mesh(g, this.beamMat);
      this.beam.position.set(0, 1.2, -1.75); this.beam.visible = q.beam; this.beam.renderOrder = 5;
      s.add(this.beam);
      // halo around the TV
      this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.softDot(), color: 0x7090ff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
      this.halo.scale.set(2.6, 2.0, 1); this.halo.position.set(0, 1.2, -1.74); s.add(this.halo);
      // dust motes drifting in the telly light
      const N = 160, p = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) { p[i * 3] = U.rand(-0.9, 0.9); p[i * 3 + 1] = U.rand(0.5, 1.9); p[i * 3 + 2] = U.rand(-1.6, 0.2); }
      const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(p, 3)); dg.setDrawRange(0, q.dust);
      this.dustMat = new THREE.PointsMaterial({ size: 0.008, map: T.softDot(), color: 0xaac0ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
      this.dust = new THREE.Points(dg, this.dustMat); this.dust.frustumCulled = false; s.add(this.dust);
    }

    /* ---------- TV power animation ---------- */
    powerOff() { this.tv.state = 'turningOff'; this.tv.t = 0; }
    powerOn() { this.tv.state = 'turningOn'; this.tv.t = 0; }
    setTvInstant(on) { this.tv.state = on ? 'on' : 'off'; this.tv.t = 0; }

    updateTV(dt) {
      const tv = this.tv, u = this.tvMat.uniforms;
      tv.t += dt;
      let sx = 1, sy = 1, gain = 1, on = 1, bright = 1;
      if (tv.state === 'turningOff') {
        const t = tv.t / 0.6;
        const s1 = U.seg(t, 0, 0.45), s2 = U.seg(t, 0.45, 0.72), s3 = U.seg(t, 0.72, 1);
        sy = U.lerp(1, 0.004, U.easeIn(s1)); sx = U.lerp(1, 0.006, U.easeIn(s2));
        gain = 1 + s1 * 2.5 + s2 * 3; if (s3 > 0) gain *= 1 - s3;
        bright = (1 - s1) * 1.4 + 0.3 * (1 - s3);
        if (t >= 1) { tv.state = 'off'; }
      } else if (tv.state === 'turningOn') {
        const t = tv.t / 0.75;
        const s1 = U.seg(t, 0, 0.2), s2 = U.seg(t, 0.2, 0.45), s3 = U.seg(t, 0.45, 0.85);
        sx = U.lerp(0.006, 1, U.easeOut(s2)); sy = s3 > 0 ? U.lerp(0.004, 1, U.easeOutBack(s3)) : 0.004;
        gain = s1 * 4 * (1 - s3) + s3 * (1 + (1 - s3) * 0.6);
        bright = s3;
        tv.wobble = 1;
        if (t >= 1) tv.state = 'on';
      } else if (tv.state === 'off') { on = 0; bright = 0; gain = 0; }
      tv.wobble = Math.max(0, tv.wobble - dt * 0.9);
      // random flicker, stronger with static (mouse nearby)
      tv.flicker = 1 - (R() < 0.04 + tv.static * 0.3 ? R() * (0.1 + tv.static * 0.5) : 0);
      u.uSX.value = Math.max(0.004, sx); u.uSY.value = Math.max(0.003, sy);
      u.uGain.value = gain; u.uOn.value = on;
      u.uStatic.value = tv.static; u.uWobble.value = Math.min(1, tv.wobble + tv.static * 0.4);
      u.uFlicker.value = tv.flicker;
      u.uTime.value = this.time;
      u.uRefl.value = this.corridor * 2;
      this.tvBright = bright;
    }

    isTvLit() { return this.tv.state === 'on' || this.tv.state === 'turningOn'; }

    /* ---------- per-frame ---------- */
    update(dt) {
      this.time += dt;
      this.updateTV(dt);
      const b = this.tvBright * this.tv.flicker;
      this.flash = Math.max(0, this.flash - dt * 8);
      // the TV lights the room
      this.tvLight.intensity = b * (5.5 + this.flash * 6);
      this.tvLight.color.setRGB(0.62 + this.flash * 0.4, 0.74, 1.0);
      this.beamMat.uniforms.uI.value = b * (1 + this.flash);
      this.tvFill.intensity = b * (1.5 + this.flash * 2);
      this.tvFill.color.copy(this.tvLight.color);
      this.halo.material.opacity = b * 0.22;
      this.dustMat.opacity = b * 0.32;
      // the Skinwalker's sickly green glow pouring out of the telly
      const sk = this.skin || 0, tint = this.tvMat.uniforms.uTint.value;
      if (sk > 0) {
        this.tvLight.color.setRGB(0.3, 1.0, 0.38); this.tvLight.intensity = Math.max(this.tvLight.intensity, sk * 7);
        this.tvFill.color.setRGB(0.3, 1.0, 0.38); this.tvFill.intensity = Math.max(this.tvFill.intensity, sk * 2.2);
        this.halo.material.color.setHex(0x50ff60); this.halo.material.opacity = sk * 0.3;
        tint.set(0.35, 1.3, 0.45);
      } else if (tint.x !== 1) { tint.set(1, 1, 1); this.halo.material.color.setHex(0x7090ff); }
      // frost creeping over the bezel (grows smoothly to the current level)
      this.frostShown = U.damp(this.frostShown, this.frostLevel, 1.5, dt);
      this.frost.visible = this.frostShown > 0.01;
      if (this.frost.visible) {
        const lit = 0.08 + b * 0.6 + this.corridor * 0.15;
        this.frostMat.opacity = Math.min(1, this.frostShown);
        this.frostMat.color.setRGB(lit, lit * 1.05, lit * 1.12);
      }
      this.tvLed.material.color.setHex(this.tv.state === 'off' ? 0x400000 : 0x30ff60);
      this.consoleLed.material.color.setHex(this.tv.state === 'off' ? 0x500808 : 0x30ff60);
      // with the TV off the room is nearly pitch black
      const dark = this.tv.state === 'off' ? 1 : 1 - b;
      this.hemi.intensity = 0.62 - dark * 0.56;
      this.moon.intensity = 0.5 - dark * 0.36;
      // corridor light leaking under the door
      const c = this.corridor;
      const cl = c * (0.92 + 0.08 * Math.sin(this.time * 120));
      for (const mm of this.corMats) mm.color.setRGB(cl * 1.0, cl * 0.85, cl * 0.55);
      this.corLamp.material.color.setRGB(0.1 + cl, 0.1 + cl * 0.9, 0.1 + cl * 0.6);
      this.slitMat.color.setRGB(cl * 1.3, cl * 1.05, cl * 0.6);
      this.spillMat.opacity = cl * 0.85;
      if (this.doorBurst <= 0) { // (during the burst, mouse.js turns this into the jumpscare key light)
        this.spillLight.intensity = cl * 1.6;
        this.spillLight.position.set(2.75, 0.12, -0.9);
        this.spillLight.color.setHex(0xffc070); this.spillLight.distance = 3.2;
      }
      // dust drifting
      const dp = this.dust.geometry.attributes.position, n = this.dust.geometry.drawRange.count;
      for (let i = 0; i < n; i++) {
        let y = dp.getY(i) + Math.sin(this.time * 0.3 + i) * dt * 0.02 - dt * 0.01;
        if (y < 0.4) y = 1.9;
        dp.setXYZ(i, dp.getX(i) + Math.sin(this.time * 0.2 + i * 1.7) * dt * 0.015, y, dp.getZ(i));
      }
      dp.needsUpdate = true;
      // door: angle + jiggle
      const d = this.door;
      d.pivot.rotation.y = d.angle + Math.sin(this.time * 47) * 0.004 * d.jiggle;
      d.handle.rotation.x = d.jiggle > 0 ? -Math.abs(Math.sin(this.time * 19)) * 0.55 * d.jiggle : 0;
      d.wreath.rotation.x = Math.sin(this.time * 23) * 0.05 * d.jiggle;
    }

    setQuality(q) { this.applyShadows(q); }
  }

  Room.SCREEN_POS = SCREEN_POS;
  Room.SEATS = SEATS;
  Room.seatOf = (slot) => (slot == null || slot < 0 ? 0 : SEATS[slot] || 0);
  Room.DOOR = DOOR;
  LA.Room = Room;
})(window.LA);

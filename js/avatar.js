/* =====================================================================
   avatar.js — "Customize Lord Al": the look data + a 3D Lord Al builder.
   LA.Look   — options, 4 presets, localStorage persistence, sanitising
               (looks arrive over the network from other players, so every
               field is validated before use).
   LA.Avatar — builds a Lord Al figure from a look, in two poses:
               'seated' (on the royal sofa, holding a controller) and
               'stand'  (in the TV market / graveyard, optionally with a
               Candy Cane Shooter). Also name tags and crown builders.
   Materials are cached per colour, so four players cost a handful of
   materials, not dozens.
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, T = LA.Tex;

  /* ---------------- the look ---------------- */
  const ROBES = [
    { id: 'crimson', name: 'Royal Crimson', hex: '#7a0f1e' },
    { id: 'purple', name: 'Imperial Purple', hex: '#4b1a6e' },
    { id: 'evergreen', name: 'Evergreen', hex: '#0f5a32' },
    { id: 'midnight', name: 'Midnight Blue', hex: '#18265e' },
    { id: 'black', name: 'Mourning Black', hex: '#1b151e' },
    { id: 'mustard', name: 'Mustard Gold', hex: '#8a6a12' },
    { id: 'plum', name: 'Sugar Plum', hex: '#a3346c' },
    { id: 'frost', name: 'Frost Blue', hex: '#55809f' },
  ];
  const CROWNS = [
    { id: 'classic', name: 'Classic' },
    { id: 'tall', name: 'Tall Gold' },
    { id: 'frosted', name: 'Frosted Silver' },
    { id: 'santa', name: 'Santa-Crown' },
    { id: 'plague', name: 'Crooked Plague Mask + Crown' },
    { id: 'tophat', name: 'Tiny Top Hat' },
  ];
  const TRIMS = [
    { id: 'ermine', name: 'Ermine', hex: '#f1ece2' },
    { id: 'gold', name: 'Gold Braid', hex: '#d8b04a' },
    { id: 'sable', name: 'Black Sable', hex: '#1e1a1c' },
    { id: 'holly', name: 'Holly Green', hex: '#1d6b34' },
    { id: 'candy', name: 'Candy Cane', hex: '#e8e0e0' },
  ];
  const RINGS = [
    { id: 'ruby', name: 'Ruby Signet', hex: '#c0101e' },
    { id: 'sapphire', name: 'Sapphire Signet', hex: '#1846d0' },
    { id: 'emerald', name: 'Emerald Signet', hex: '#10a048' },
    { id: 'bell', name: 'Golden Jingle Bell', hex: '#e0b030' },
    { id: 'monocle', name: 'Royal Monocle', hex: '#d0d8e0' },
    { id: 'holly', name: 'Holly Brooch', hex: '#1d8a3a' },
  ];
  const PRESETS = [
    { id: 'classic', name: 'Classic Lord Al', robe: 'crimson', crown: 'classic', trim: 'ermine', ring: 'ruby' },
    { id: 'frosty', name: 'Frosty Duke', robe: 'frost', crown: 'frosted', trim: 'ermine', ring: 'sapphire' },
    { id: 'santa', name: "Santa's Rival", robe: 'evergreen', crown: 'santa', trim: 'candy', ring: 'bell' },
    { id: 'plague', name: 'Plague Doctor Royale', robe: 'black', crown: 'plague', trim: 'sable', ring: 'emerald' },
  ];
  // Clone Wars skins: which body you wear as a Survivor / as the Killer
  const SURVS = [
    { id: 'janitor', name: 'Janitor Hurreye' },
    { id: 'lordal', name: 'Lord Al (your outfit)' },
  ];
  const KILLS = [
    { id: 'clone', name: 'Clone Evan' },
    { id: 'mouse', name: 'Krampus Mouse' },
    { id: 'tree', name: 'Skinwalker Tree' },
  ];
  const DEFAULT = { name: 'Lord Al', robe: 'crimson', crown: 'classic', trim: 'ermine', ring: 'ruby', surv: 'janitor', kill: 'clone' };
  const KEY = 'lordAlSilentNight.look.v1';
  const find = (list, id) => list.find((o) => o.id === id);

  const Look = (LA.Look = {
    ROBES, CROWNS, TRIMS, RINGS, PRESETS, SURVS, KILLS, DEFAULT, MAX_NAME: 16,
    robeHex: (l) => (find(ROBES, l.robe) || ROBES[0]).hex,
    trimHex: (l) => (find(TRIMS, l.trim) || TRIMS[0]).hex,
    ringHex: (l) => (find(RINGS, l.ring) || RINGS[0]).hex,
    /** Clean a name: no control characters, no markup, max 16 chars. */
    cleanName(n) {
      n = String(n == null ? '' : n).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
      return n.slice(0, 16) || 'Lord Al';
    },
    /** Validate every field (anything unknown falls back to the default). */
    sanitize(l) {
      l = l && typeof l === 'object' ? l : {};
      return {
        name: Look.cleanName(l.name),
        robe: find(ROBES, l.robe) ? l.robe : DEFAULT.robe,
        crown: find(CROWNS, l.crown) ? l.crown : DEFAULT.crown,
        trim: find(TRIMS, l.trim) ? l.trim : DEFAULT.trim,
        ring: find(RINGS, l.ring) ? l.ring : DEFAULT.ring,
        surv: find(SURVS, l.surv) ? l.surv : DEFAULT.surv,
        kill: find(KILLS, l.kill) ? l.kill : DEFAULT.kill,
      };
    },
    load() {
      try { const raw = localStorage.getItem(KEY); if (raw) return Look.sanitize(JSON.parse(raw)); } catch (e) { /* storage blocked */ }
      return Object.assign({}, DEFAULT);
    },
    save(l) { try { localStorage.setItem(KEY, JSON.stringify(Look.sanitize(l))); } catch (e) { /* ignore */ } },
    same: (a, b) => !!a && !!b && a.name === b.name && a.robe === b.robe && a.crown === b.crown && a.trim === b.trim && a.ring === b.ring && a.surv === b.surv && a.kill === b.kill,
    /** The faceless default players who replace you in the Skinwalker ending. */
    generic: (n) => ({ name: 'Player' + (1000 + ((n * 7919) % 9000)), robe: ['midnight', 'mustard', 'purple'][n % 3], crown: 'classic', trim: 'ermine', ring: 'ruby', surv: 'lordal', kill: 'clone' }),
  });
  Look.current = Look.load();

  /* ---------------- materials ---------------- */
  const cache = {};
  function mat(key, make) { return cache[key] || (cache[key] = make()); }
  function M(kind, lambert) {
    const C = lambert ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial;
    const std = (o) => new C(lambert ? stripStd(o) : o);
    const k = kind + (lambert ? ':L' : ':S');
    switch (kind) {
      case 'skin': return mat(k, () => std({ color: 0xe2b79a, roughness: 0.75 }));
      case 'gold': return mat(k, () => std({ color: 0xc9a040, roughness: 0.32, metalness: 0.85, emissive: lambert ? 0x2a1a00 : 0x000000 }));
      case 'silver': return mat(k, () => std({ color: 0xd4dde8, roughness: 0.25, metalness: 0.85, emissive: lambert ? 0x1a2028 : 0x000000 }));
      case 'ice': return mat(k, () => std({ color: 0xbfe8ff, roughness: 0.15, metalness: 0.1, emissive: 0x2a5a80 }));
      case 'black': return mat(k, () => std({ color: 0x141016, roughness: 0.6 }));
      case 'leather': return mat(k, () => std({ color: 0x2a1c14, roughness: 0.7 }));
      case 'hair': return mat(k, () => std({ color: 0x4a2a14, roughness: 0.9 }));
      case 'shoe': return mat(k, () => std({ color: 0x24140c, roughness: 0.6 }));
      case 'santaRed': return mat(k, () => std({ color: 0xb0101e, roughness: 0.85 }));
      case 'white': return mat(k, () => std({ color: 0xf2f2f2, roughness: 1 }));
      case 'glass': return mat(k, () => new THREE.MeshBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.35 }));
      case 'candy': return mat(k, () => { const t = T.candy().clone(); t.needsUpdate = true; t.repeat.set(1, 4); t.wrapS = t.wrapT = THREE.RepeatWrapping; return std({ map: t, roughness: 0.5 }); });
      default: return null;
    }
  }
  function stripStd(o) { const c = Object.assign({}, o); delete c.roughness; delete c.metalness; return c; }
  function robeMat(look, lambert) {
    const hex = Look.robeHex(look);
    return mat('robe' + hex + lambert, () => {
      const C = lambert ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial;
      return new C(lambert ? { map: T.velvet(hex) } : { map: T.velvet(hex), roughness: 0.9 });
    });
  }
  function robeDark(look, lambert) {
    const c = new THREE.Color(Look.robeHex(look)).multiplyScalar(0.55);
    return mat('robeD' + c.getHexString() + lambert, () => {
      const C = lambert ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial;
      return new C(lambert ? { color: c } : { color: c, roughness: 0.9 });
    });
  }
  /** Trim material (collar + cuffs). Ermine and candy use textures. */
  function trimMat(look, lambert) {
    const id = look.trim;
    return mat('trim' + id + lambert, () => {
      const C = lambert ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial;
      const o = lambert ? {} : { roughness: 1 };
      if (id === 'ermine') o.map = T.ermine();
      else if (id === 'candy') o.map = T.candy();
      else if (id === 'gold') { o.color = 0xd8b04a; if (!lambert) { o.metalness = 0.9; o.roughness = 0.3; } else o.emissive = 0x2a1a00; }
      else o.color = Look.trimHex(look);
      return new C(o);
    });
  }
  function gemMat(hex) {
    return mat('gem' + hex, () => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.15, metalness: 0.2, emissive: hex, emissiveIntensity: 0.35 }));
  }

  const GEO = {};
  const geo = (k, make) => GEO[k] || (GEO[k] = make());
  const BOX = () => geo('box', () => new THREE.BoxGeometry(1, 1, 1));
  const CYL = () => geo('cyl', () => new THREE.CylinderGeometry(1, 1, 1, 12));
  const SPH = () => geo('sph', () => new THREE.SphereGeometry(1, 14, 10));

  function mesh(g, m, parent, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.rotation.set(rx, ry, rz); me.scale.set(sx, sy, sz);
    parent.add(me); return me;
  }

  /* ---------------- crowns & hats ----------------
     Built around the top of a head of radius ~0.13, origin at the crown band's
     centre. Faces -Z (the avatar's front). */
  function buildCrown(style, lambert) {
    const g = new THREE.Group();
    const gold = M('gold', lambert);
    const gems = [0xb0101e, 0x1040c0, 0x10a040];
    switch (style) {
      case 'tall': {
        mesh(new THREE.CylinderGeometry(0.108, 0.116, 0.15, 12, 1, true), gold, g, 0, 0.03, 0);
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          mesh(new THREE.ConeGeometry(0.024, 0.17, 4), gold, g, Math.sin(a) * 0.104, 0.18, Math.cos(a) * 0.104);
          mesh(new THREE.SphereGeometry(0.016, 6, 4), gemMat(gems[i % 3]), g, Math.sin(a) * 0.117, 0.02, Math.cos(a) * 0.117);
        }
        mesh(new THREE.SphereGeometry(0.04, 10, 8), gold, g, 0, 0.27, 0);
        mesh(BOX(), gold, g, 0, 0.34, 0, 0, 0, 0, 0.014, 0.08, 0.014);
        mesh(BOX(), gold, g, 0, 0.35, 0, 0, 0, 0, 0.05, 0.014, 0.014);
        break;
      }
      case 'frosted': {
        const silver = M('silver', lambert), ice = M('ice', lambert);
        mesh(new THREE.CylinderGeometry(0.11, 0.115, 0.07, 12, 1, true), silver, g, 0, 0, 0);
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2, h = i % 2 ? 0.09 : 0.15;
          mesh(new THREE.ConeGeometry(0.016, h, 5), ice, g, Math.sin(a) * 0.106, 0.035 + h / 2, Math.cos(a) * 0.106);
        }
        const flake = mesh(new THREE.OctahedronGeometry(0.035), ice, g, 0, 0.13, -0.11); flake.scale.set(1, 1, 0.3);
        // icicles dripping from the band
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.3; mesh(new THREE.ConeGeometry(0.008, 0.05, 4), ice, g, Math.sin(a) * 0.115, -0.055, Math.cos(a) * 0.115, Math.PI); }
        break;
      }
      case 'santa': {
        const red = M('santaRed', lambert), white = M('white', lambert);
        const hat = mesh(new THREE.ConeGeometry(0.12, 0.3, 14), red, g, 0.02, 0.15, 0.01, 0.35, 0, -0.45);
        void hat;
        mesh(new THREE.SphereGeometry(0.035, 8, 6), white, g, 0.13, 0.2, 0.06);
        mesh(new THREE.TorusGeometry(0.115, 0.028, 6, 16), white, g, 0, 0.0, 0, Math.PI / 2);
        // little gold crown points poking out of the fur trim
        for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.6; mesh(new THREE.ConeGeometry(0.016, 0.06, 4), gold, g, Math.sin(a) * 0.12, 0.04, Math.cos(a) * 0.12); }
        break;
      }
      case 'plague': {
        // a crooked little crown on top…
        const c = new THREE.Group(); c.position.set(0.02, 0.02, 0.01); c.rotation.set(0.15, 0, 0.32); g.add(c);
        mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.06, 10, 1, true), gold, c, 0, 0, 0);
        for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; mesh(new THREE.ConeGeometry(0.02, 0.06, 4), gold, c, Math.sin(a) * 0.085, 0.055, Math.cos(a) * 0.085); }
        // …and the plague-doctor beak mask over the face (head centre is ~0.14 below)
        const leather = M('leather', lambert);
        const mask = new THREE.Group(); mask.position.set(0, -0.15, 0); g.add(mask);
        mesh(SPH(), leather, mask, 0, 0.01, -0.035, 0, 0, 0, 0.128, 0.13, 0.11);
        mesh(new THREE.ConeGeometry(0.05, 0.24, 10), leather, mask, 0, -0.04, -0.2, -Math.PI / 2 - 0.35, 0, 0);
        for (const sx of [-1, 1]) {
          mesh(new THREE.TorusGeometry(0.026, 0.008, 6, 12), gold, mask, sx * 0.05, 0.03, -0.125);
          mesh(new THREE.CircleGeometry(0.024, 12), M('glass', lambert), mask, sx * 0.05, 0.03, -0.127, 0, Math.PI);
        }
        break;
      }
      case 'tophat': {
        const black = M('black', lambert);
        const h = new THREE.Group(); h.position.set(0.035, 0.0, 0); h.rotation.z = -0.25; g.add(h);
        mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.008, 14), black, h, 0, 0, 0);
        mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.1, 14), black, h, 0, 0.054, 0);
        mesh(new THREE.CylinderGeometry(0.049, 0.049, 0.018, 14), gold, h, 0, 0.018, 0);
        break;
      }
      default: { // classic
        mesh(new THREE.CylinderGeometry(0.11, 0.115, 0.08, 10, 1, true), gold, g, 0, 0, 0);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          mesh(new THREE.ConeGeometry(0.025, 0.08, 4), gold, g, Math.sin(a) * 0.105, 0.07, Math.cos(a) * 0.105);
          mesh(new THREE.SphereGeometry(0.014, 6, 4), gemMat(gems[i % 3]), g, Math.sin(a) * 0.115, 0.0, Math.cos(a) * 0.115);
        }
      }
    }
    return g;
  }

  /** Accessory: ring gem on the right hand, plus bell/brooch on the chest or a monocle. */
  function addAccessory(look, parts, lambert) {
    const gold = M('gold', lambert);
    const hex = new THREE.Color(Look.ringHex(look)).getHex();
    if (parts.handR) {
      mesh(new THREE.TorusGeometry(0.022, 0.006, 5, 10), gold, parts.handR, 0, 0, 0.01, Math.PI / 2);
      mesh(new THREE.OctahedronGeometry(0.012), gemMat(look.ring === 'bell' || look.ring === 'monocle' || look.ring === 'holly' ? 0xc0101e : hex), parts.handR, 0, 0.026, 0.01);
    }
    if (look.ring === 'bell') {
      const b = mesh(new THREE.SphereGeometry(0.04, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), gold, parts.chest, 0, -0.01, 0, Math.PI);
      void b; mesh(new THREE.SphereGeometry(0.012, 6, 4), gold, parts.chest, 0, -0.04, 0);
    } else if (look.ring === 'holly') {
      const leaf = mat('hollyLeaf', () => new THREE.MeshLambertMaterial({ color: 0x1d8a3a }));
      for (const a of [-0.6, 0.6]) mesh(SPH(), leaf, parts.chest, Math.sin(a) * 0.03, 0, 0, 0, 0, a, 0.035, 0.016, 0.008);
      for (const [x, y] of [[0, 0.012], [-0.01, -0.004], [0.01, -0.004]]) mesh(SPH(), gemMat(0xc0101e), parts.chest, x, y, -0.005, 0, 0, 0, 0.011, 0.011, 0.011);
    } else if (look.ring === 'monocle' && parts.head && look.crown !== 'plague') {
      mesh(new THREE.TorusGeometry(0.028, 0.005, 6, 14), gold, parts.head, 0.05, 0.03, -0.125);
      mesh(new THREE.CircleGeometry(0.026, 12), M('glass', lambert), parts.head, 0.05, 0.03, -0.128, 0, Math.PI);
      mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.16, 3), gold, parts.head, 0.075, -0.05, -0.12, 0, 0, 0.3);
    } else {
      // a signet medallion on a chain
      mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.008, 12), gold, parts.chest, 0, 0, 0, Math.PI / 2);
      mesh(new THREE.SphereGeometry(0.012, 8, 6), gemMat(hex), parts.chest, 0, 0, -0.006);
    }
  }

  /* ---------------- the figure ----------------
     opts.pose 'seated' | 'stand'; opts.lambert for the market scene;
     opts.gun adds a Candy Cane Shooter to the right hand (stand pose);
     opts.controller adds a controller in the lap (seated pose).
     The figure faces -Z. Returns handles for animation. */
  function build(lookIn, opts = {}) {
    const look = Look.sanitize(lookIn);
    const L = !!opts.lambert;
    const robe = robeMat(look, L), robeD = robeDark(look, L), trim = trimMat(look, L), skin = M('skin', L);
    const g = new THREE.Group(), upper = new THREE.Group(); g.add(upper);
    const parts = { group: g, upper, look };
    const cyl = CYL(), sph = SPH(), box = BOX();
    const shadow = (o) => { o.traverse((c) => { if (c.isMesh) c.castShadow = !!opts.shadows; }); };
    if (opts.pose === 'stand') {
      // legs (pivots at the hips so they can swing)
      parts.legs = [];
      for (const sx of [-1, 1]) {
        const leg = new THREE.Group(); leg.position.set(sx * 0.11, 0.86, 0); g.add(leg);
        mesh(cyl, robeD, leg, 0, -0.42, 0, 0, 0, 0, 0.075, 0.84, 0.075);
        mesh(new THREE.ConeGeometry(0.07, 0.24, 8), M('shoe', L), leg, 0, -0.82, -0.08, -Math.PI / 2 + 0.15);
        parts.legs.push(leg);
      }
      // the robe: a velvet gown flaring out
      mesh(new THREE.CylinderGeometry(0.24, 0.36, 0.95, 14, 1, true), robe, upper, 0, 0.98, 0.02);
      mesh(new THREE.CylinderGeometry(0.37, 0.38, 0.06, 14), trim, upper, 0, 0.52, 0.02);
      mesh(cyl, robe, upper, 0, 1.33, 0.02, 0, 0, 0, 0.23, 0.36, 0.19);
      mesh(new THREE.CylinderGeometry(0.31, 0.35, 0.13, 14), trim, upper, 0, 1.53, 0.02);
      parts.chest = new THREE.Group(); parts.chest.position.set(0, 1.36, -0.2); upper.add(parts.chest);
      const head = new THREE.Group(); head.position.set(0, 1.73, 0); upper.add(head); parts.head = head;
      buildHead(head, skin, L);
      parts.crown = buildCrown(look.crown, L); parts.crown.position.set(0, 0.14, 0); head.add(parts.crown);
      // arms (shoulder pivots)
      parts.arms = [];
      for (const sx of [-1, 1]) {
        const arm = new THREE.Group(); arm.position.set(sx * 0.28, 1.45, 0.02); upper.add(arm);
        mesh(cyl, robe, arm, 0, -0.26, 0, 0, 0, 0, 0.075, 0.5, 0.075);
        mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.07, 10), trim, arm, 0, -0.5, 0);
        const hand = new THREE.Group(); hand.position.set(0, -0.57, 0); arm.add(hand);
        mesh(sph, skin, hand, 0, 0, 0, 0, 0, 0, 0.055, 0.06, 0.055);
        if (sx > 0) parts.handR = hand;
        parts.arms.push(arm);
      }
      if (opts.gun) {
        // Candy Cane Shooter held forward in the right hand
        const gun = new THREE.Group(); gun.position.set(0, -0.6, -0.05); parts.arms[1].add(gun);
        const cm = M('candy', L);
        mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.55, 10), cm, gun, 0, 0, -0.25, Math.PI / 2);
        mesh(new THREE.TorusGeometry(0.07, 0.03, 6, 12, Math.PI), cm, gun, 0, -0.06, 0.04, 0, Math.PI / 2, Math.PI / 2);
        mesh(new THREE.CylinderGeometry(0.05, 0.042, 0.07, 10), M('santaRed', L), gun, 0, 0, -0.54, Math.PI / 2);
        parts.gun = gun;
        // aiming pose: right arm raised forward
        parts.arms[1].rotation.x = -1.35; parts.arms[0].rotation.x = -0.9; parts.arms[0].rotation.z = -0.35;
      }
      addAccessory(look, parts, L);
    } else {
      // seated (origin = the seat on the floor)
      mesh(box, robe, g, 0, 0.6, 0.12, 0, 0, 0, 0.46, 0.14, 0.5);
      for (const sx of [-1, 1]) {
        mesh(cyl, robe, g, sx * 0.12, 0.58, -0.08, Math.PI / 2, 0, 0, 0.1, 0.42, 0.1);
        mesh(cyl, robeD, g, sx * 0.12, 0.3, -0.3, 0.15, 0, 0, 0.065, 0.52, 0.065);
        mesh(new THREE.ConeGeometry(0.06, 0.26, 8), M('shoe', L), g, sx * 0.12, 0.05, -0.42, -Math.PI / 2 + 0.2);
      }
      mesh(cyl, robe, upper, 0, 0.95, 0.24, -0.1, 0, 0, 0.23, 0.62, 0.19);
      mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.14, 14), trim, upper, 0, 1.22, 0.24);
      parts.chest = new THREE.Group(); parts.chest.position.set(0, 1.04, 0.03); upper.add(parts.chest);
      const head = new THREE.Group(); head.position.set(0, 1.42, 0.2); upper.add(head); parts.head = head;
      buildHead(head, skin, L);
      parts.crown = buildCrown(look.crown, L); parts.crown.position.set(0, 0.14, 0); head.add(parts.crown);
      parts.arms = [];
      for (const sx of [-1, 1]) {
        const a = new THREE.Group(); upper.add(a); parts.arms.push(a);
        mesh(cyl, robe, a, sx * 0.27, 1.0, 0.12, 0.6, 0, sx * 0.15, 0.07, 0.38, 0.07);
        mesh(cyl, robe, a, sx * 0.17, 0.82, -0.1, 1.3, 0, -sx * 0.5, 0.06, 0.3, 0.06);
        mesh(new THREE.CylinderGeometry(1, 1, 1, 10), trim, a, sx * 0.1, 0.79, -0.19, 1.3, 0, -sx * 0.5, 0.07, 0.05, 0.07);
        const hand = new THREE.Group(); hand.position.set(sx * 0.08, 0.78, -0.22); a.add(hand);
        mesh(sph, skin, hand, 0, 0, 0, 0, 0, 0, 0.045, 0.035, 0.05);
        if (sx > 0) parts.handR = hand;
      }
      if (opts.controller !== false) {
        const pad = new THREE.Group(); pad.position.set(0, 0.79, -0.24); upper.add(pad); parts.pad = pad;
        mesh(box, mat('padBody' + L, () => new (L ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial)({ color: 0x3b1452 })), pad, 0, 0, 0, 0.6, 0, 0, 0.17, 0.03, 0.07);
        mesh(box, M('gold', L), pad, 0, 0.012, -0.008, 0.6, 0, 0, 0.17, 0.004, 0.07);
      }
      addAccessory(look, parts, L);
    }
    shadow(g);
    return parts;
  }

  function buildHead(head, skin, L) {
    mesh(SPH(), skin, head, 0, 0, 0, 0, 0, 0, 0.13, 0.15, 0.13);
    mesh(SPH(), skin, head, 0, -0.02, -0.13, 0, 0, 0, 0.035, 0.05, 0.04);           // nose
    mesh(BOX(), M('hair', L), head, 0, -0.07, -0.12, 0, 0, 0, 0.16, 0.025, 0.03);   // moustache
    mesh(SPH(), M('hair', L), head, 0, -0.12, -0.08, 0, 0, 0, 0.07, 0.06, 0.05);   // beard
    for (const sx of [-1, 1]) mesh(SPH(), M('black', L), head, sx * 0.045, 0.03, -0.118, 0, 0, 0, 0.016, 0.02, 0.01); // eyes
  }

  /** A floating name tag (sprite). */
  function nameTag(name, color = '#ffe9b0', scale = 1) {
    const c = T.canvas(512, 112), g = c.getContext('2d');
    g.font = 'bold 54px Georgia, "Times New Roman", serif';
    const w = Math.min(480, g.measureText(name).width + 60);
    g.fillStyle = 'rgba(10,5,12,0.72)'; T.roundRect(g, 256 - w / 2, 14, w, 84, 26); g.fill();
    g.strokeStyle = 'rgba(217,178,90,0.8)'; g.lineWidth = 4; T.roundRect(g, 256 - w / 2, 14, w, 84, 26); g.stroke();
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(name, 256, 58, 440);
    const tex = T.toTex(c, { noMip: true });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    s.scale.set(1.1 * scale, 0.24 * scale, 1);
    s.renderOrder = 3;
    return s;
  }

  function dispose(parts) {
    if (!parts) return;
    // geometries and materials are shared/cached; only drop textures owned by tags
    parts.group.traverse((o) => { if (o.isSprite && o.material.map) { o.material.map.dispose(); o.material.dispose(); } });
    if (parts.group.parent) parts.group.parent.remove(parts.group);
  }

  LA.Avatar = { build, buildCrown, nameTag, dispose };
})(window.LA);

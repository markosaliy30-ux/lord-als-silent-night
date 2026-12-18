/* =====================================================================
   school.js — "Clone Wars: School Escape", a Piggy-style asymmetrical hunt.
   1 Killer (a player, or the AI bot) vs up to 3 Survivors in the dark school.

   Round flow (host-authoritative, like the rest of the multiplayer):
     intro  — synced cutscene: the group at spawn, a phone pings with the
              EMERGENCY ALERT, horrified head-turns, the lights die
     prep   — 15 s: Survivors move, search and plant Zebra Trip Wires; the
              Killer waits outside with a countdown
     hunt   — the Killer arrives. 5-minute match timer (counted from prep)
     end    — escape cutscene (any Survivor runs out of the EXIT) or the
              Killer's victory cutscene (everyone caught / time up)
   Escape chain: Yellow Key → locked room → Blue Keycard; Crowbar → Office
   boards; Blue Keycard → Office door; Master EXIT Key (in the Office) → EXIT.

   Networking: every client simulates its own walking/looking and streams its
   pose (20 Hz); the host runs the AI, validates every request (pick-ups,
   doors, wires, screams, attacks), decides catches/wins and streams
   snapshots (15 Hz) + events. Solo play is "host with no clients".
   All messages are {t:'cw', k:<kind>, …} and are validated on receipt.
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, A = LA.Audio, Look = LA.Look;
  const $ = (id) => document.getElementById(id);
  const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
  const r2 = (v) => Math.round(v * 100) / 100;

  /* ---------------- tuning ---------------- */
  const CFG = {
    ROUND: 300, PREP: 15, INTRO: 11.5, VENT_S: 1.4, VENT_K: 3.2,
    SURV: { walk: 4.0, sprint: 6.5, stam: 8.5, regen: 1.15 },
    KILL: { walk: 4.3, sprint: 7.0, stam: 5.5, regen: 0.9 },
    REGEN_DELAY: 1.2, EXHAUST_DELAY: 1.5,
    ABILITY_CD: 30, SCREAM_T: 2, STUN_T: 5, FEED_T: 1.6,
    REACH: 1.7, AI_REACH: 1.1, ATK_CD: 0.9, RADIUS: 0.3,
    WIRE_MAX: 7,
  };
  const AI = 8;
  const ITEM = {
    yellow: { name: 'Yellow Key', css: '#ffd21e', hex: 0xffd21e },
    crowbar: { name: 'Crowbar', css: '#ff6a4a', hex: 0xff5a3a },
    blue: { name: 'Blue Keycard', css: '#3a8dff', hex: 0x3a8dff },
    master: { name: 'Master EXIT Key', css: '#ff3030', hex: 0xff3a2a },
  };
  const KNAME = { clone: 'Clone Evan', mouse: 'Krampus Mouse', tree: 'Skinwalker Tree' };
  const SNAME = { janitor: 'Janitor Hurreye', lordal: 'Lord Al' };
  const EYE = { surv: 1.62, clone: 2.08, mouse: 1.6, tree: 2.15 };
  const NEAR = { clone: '[Clone Evan\'s glitch buzz nearby...]', mouse: '[Krampus Mouse snarling nearby...]', tree: '[Bark cracking nearby...]' };
  const ARRIVE = { clone: '[CLONE EVAN HAS ARRIVED...]', mouse: '[THE KRAMPUS MOUSE HAS ARRIVED...]', tree: '[THE SKINWALKER TREE HAS ARRIVED...]' };
  // set from the map once it's built: the Main Hall (survivors, after the intro) · the North T-junction (the Killer)
  const SPAWN = { x: 0, z: 0 }, KSPAWN = { x: 0, z: 0, yaw: Math.PI };
  const FAR = 260;   // the sky dome and the plaza are visible through the windows; the fog hides the rest
  const GFX = { high: { dpr: 1.5, remoteSpots: true }, balanced: { dpr: 1.0, remoteSpots: false } };
  const BG = 0x030306, FOG_D = 0.065, DOOR_SIGN_Y = 3.1;   // near-black blue, dense exponential fog

  class School {
    constructor() { this.built = false; this.players = new Map(); this.active = false; }

    /* ======================= BUILD (once, lazily) ======================= */
    build(renderer) {
      if (this.built) return;
      this.renderer = renderer;
      const map = (this.map = new LA.SchoolMap()); map.build();
      const hall = map.by.hall, spine = map.by.spine;
      SPAWN.x = hall.x0 + 3.2; SPAWN.z = (hall.z0 + hall.z1) / 2;
      KSPAWN.x = (spine.x0 + spine.x1) / 2; KSPAWN.z = spine.z0 + 2.4;
      const scene = (this.scene = new THREE.Scene());
      scene.background = new THREE.Color(BG);
      scene.fog = new THREE.FogExp2(BG, FOG_D);
      scene.add(map.group);
      const cam = (this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, FAR));
      cam.rotation.order = 'YXZ'; scene.add(cam);
      // a fixed light budget (no shader recompiles mid-round): a whisper of ambient, the intro's
      // ceiling light, 4 torches, the killer's glow and the EXIT glow. No hemisphere/sky fill.
      this.amb = new THREE.AmbientLight(0xb8c4e0, 0.06); scene.add(this.amb);
      // a warm plaza lamp out in front of the entrance (the intro, the escape) — the canopy's own lamps are emissive
      this.introLight = new THREE.PointLight(0xffd8a8, 0, 34, 1.2); this.introLight.position.set(map.entrance.x + 2.5, 6.5, map.entrance.z + 15); scene.add(this.introLight);
      this.spots = [];
      for (let i = 0; i < 4; i++) {
        const s = new THREE.SpotLight(0xfff5e0, 0, 28, 0.5, 0.65, 1.5); s.castShadow = false;
        scene.add(s); scene.add(s.target); this.spots.push(s);
      }
      this.killGlow = new THREE.PointLight(0xff2418, 0, 7, 2); scene.add(this.killGlow);
      const ed = map.exitDoor;
      this.exitLight = new THREE.PointLight(0xff2010, 0.5, 6, 2); this.exitLight.position.set(ed.cx, DOOR_SIGN_Y, ed.z0 - 0.9); scene.add(this.exitLight);
      this.dyn = new THREE.Group(); scene.add(this.dyn);
      // fake volumetric torch beams for other survivors: additive cones with floating dust
      const bc = LA.Tex.canvas(128, 256), bg = bc.getContext('2d');
      const grd = bg.createLinearGradient(0, 0, 0, 256); grd.addColorStop(0, 'rgba(255,245,224,0.9)'); grd.addColorStop(0.3, 'rgba(255,245,224,0.28)'); grd.addColorStop(1, 'rgba(255,245,224,0)');
      bg.fillStyle = grd; bg.fillRect(0, 0, 128, 256);
      for (let i = 0; i < 260; i++) { const y = Math.random() * 256; bg.fillStyle = `rgba(255,248,232,${(0.25 + Math.random() * 0.5) * (1 - y / 300)})`; bg.fillRect(Math.random() * 128, y, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5); }
      const cone = new THREE.ConeGeometry(2.2, 10, 28, 1, true); cone.translate(0, -5, 0); cone.rotateX(Math.PI / 2);
      this.beamGeo = cone;
      const beamTex = LA.Tex.toTex(bc, { noMip: true }); beamTex.wrapS = THREE.RepeatWrapping; beamTex.repeat.set(3, 1);
      this.beamMat = new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true });
      // the view-model (hands, torch) renders in its own pass so it never clips into walls
      this.vmScene = new THREE.Scene();
      this.vmCam = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.01, 5);
      this.vmHemi = new THREE.AmbientLight(0xb8c4e0, 0.22); this.vmScene.add(this.vmHemi);
      this.vmKey = new THREE.DirectionalLight(0xfff0d8, 0); this.vmKey.position.set(0.3, 1, 1); this.vmScene.add(this.vmKey);
      // particles for the wire snap
      this.fx = [];
      this.buildHud();
      try { renderer.compile(scene, cam); } catch (e) { /* compiled on first draw instead */ }
      this.built = true;
    }

    /* ======================= HUD (DOM) ======================= */
    buildHud() {
      if ($('cwHud')) return;
      const h = document.createElement('div'); h.id = 'cwHud';
      h.innerHTML = `
        <div class="cw-top"><div id="cwTimer">5:00</div><div id="cwPhase"></div><div id="cwLoc"></div></div>
        <div id="cwRole"></div>
        <ul id="cwTeam"></ul>
        <div id="cwCount"></div>
        <div id="cwCross"></div>
        <div id="cwPrompt"></div>
        <div class="cw-bottom">
          <div id="cwAbility"><b>Q</b><span id="cwAbName"></span><i id="cwAbCd"></i></div>
          <div class="cw-stam"><div id="cwStamFill"></div><span>STAMINA</span></div>
          <div id="cwItems"><div class="slot"></div><div class="slot"></div></div>
        </div>
        <div id="cwSpec"></div>
        <div id="cwSkip">Host: press <b>Space</b> to skip the intro</div>
        <div id="cwWait"><div><p class="k">YOU ARE THE KILLER</p><h2 id="cwWaitName">CLONE EVAN</h2><p id="cwWaitTxt">Waiting outside the school…</p><div id="cwWaitCount">15</div><p class="small">The Survivors are scattering, hunting for keys and setting trip wires.<br><span class="cw-keys"><b>Shift</b> sprint · <b>Click</b> grab · <b>Q</b> / <b>Right-click</b> SCREAM · <b>E</b> curtains</span><span class="cw-tkeys"><b>GRAB</b> bite · <b>SCREAM</b> reveal everyone · <b>USE</b> curtains &amp; vents</span></p></div></div>
        <div id="cwPhone"><div class="ph-head"><span>!</span>EMERGENCY ALERT</div><p>⚠️ EMERGENCY ALERT: IT'S IN THE SCHOOL. GET THE KEYS AND ESCAPE THROUGH THE EXIT.</p></div>`;
      document.body.appendChild(h);
    }
    hud(on) { $('cwHud').classList.toggle('show', !!on); }

    /* ======================= ROUND SETUP ======================= */
    /** Host / solo: decide roles, item spots and the locked room. */
    static makeConfig(map, players, killerPick, hostKill) {
      const humans = players.map((p) => p.slot);
      let killer = AI;
      if (killerPick === 'random' && humans.length > 1) killer = U.pick(humans);
      else if (typeof killerPick === 'number' && humans.includes(killerPick) && humans.length > 1) killer = killerPick;
      const roles = players.map((p) => [p.slot, p.slot === killer ? 'k' : 's', p.slot === killer ? p.look.kill : p.look.surv]);
      if (killer === AI) roles.push([AI, 'k', hostKill || 'clone']);
      const survs = roles.filter((r) => r[1] === 's').map((r) => r[0]);
      const locked = U.pick(['med', 's3', 'w2']);
      const rooms = map.rooms.filter((r) => !['corr', 'office', 'porch', 'seating'].includes(r.type) && r.id !== locked && r.id !== 'hall');
      U.shuffle(rooms);
      const a = rooms[0];
      // the crowbar goes somewhere well away from the yellow key
      const b = rooms.slice(1).sort((p, q) => Math.hypot(q.x0 - a.x0, q.z0 - a.z0) - Math.hypot(p.x0 - a.x0, p.z0 - a.z0))[U.randi(0, 3)];
      const at = (room) => map.randomFree(room, 0.45).map(r2);
      const items = [
        [0, 'yellow', ...at(a)], [1, 'crowbar', ...at(b)],
        [2, 'blue', ...at(map.by[locked])], [3, 'master', ...at(map.by.office)],
      ];
      return { roles, items, locked, phone: survs.length ? U.pick(survs) : -1, ai: killer === AI };
    }

    /** A config that arrived over the network: validate every field. */
    static sanitize(c) {
      if (!c || typeof c !== 'object' || !Array.isArray(c.roles) || !Array.isArray(c.items)) return null;
      const roles = c.roles.slice(0, 5).filter(Array.isArray)
        .map((r) => [r[0] | 0, r[1] === 'k' ? 'k' : 's', String(r[2] || '').slice(0, 12)])
        .filter((r) => (r[0] >= 0 && r[0] < 4) || r[0] === AI);
      if (roles.filter((r) => r[1] === 'k').length !== 1 || new Set(roles.map((r) => r[0])).size !== roles.length) return null;
      const types = ['yellow', 'crowbar', 'blue', 'master'];
      const items = c.items.slice(0, 4).filter(Array.isArray).map((e, i) => [i, types[i], U.clamp(num(e[2]), -70, 60), U.clamp(num(e[3]), -95, 95)]);
      if (items.length !== 4) return null;
      return { roles, items, locked: ['med', 's3', 'w2'].includes(c.locked) ? c.locked : 'med', phone: c.phone | 0, ai: !!c.ai };
    }

    /** ctx: { me, net:'host'|'client'|null, send, broadcast, onEnd, sub, hint, alert, fade, names } */
    start(cfg, ctx) {
      this.stop();
      this.ctx = ctx;
      this.cfg = cfg;
      this.me = ctx.me;
      this.isAuth = ctx.net !== 'client';
      this.active = true;
      this.time = 0; this.phase = 'intro'; this.phaseT = 0; this.timeLeft = CFG.ROUND; this.prepLeft = CFG.PREP;
      this.snapT = 0; this.poseT = 0; this.xrayT = 0; this.subCd = {}; this.buzzT = 4; this.endT = 0; this.winner = null;
      this.deathCam = null; this.specIdx = 0; this.lastCd = -1; this.itemsDirty = true; this.teamDirty = true;
      this.finished = false; this.endFaded = false; this.shake = 0; this.escaper = null; this.allCaughtT = 0;
      const map = this.map;
      map.resetDoors();
      map.setLockedRoom(cfg.locked);
      // players
      const names = ctx.names || {};
      const look = (slot) => (slot === AI ? Object.assign({}, Look.DEFAULT, { name: 'AI Bot' }) : names[slot] || Look.DEFAULT);
      let si = 0;
      const survCount = cfg.roles.filter((r) => r[1] === 's').length;
      for (const [slot, role, kind] of cfg.roles) {
        const lk = look(slot);
        const isK = role === 'k';
        const k = isK ? (['clone', 'mouse', 'tree'].includes(kind) ? kind : 'clone') : (['janitor', 'lordal'].includes(kind) ? kind : 'janitor');
        const P = {
          slot, role: isK ? 'killer' : 'surv', kind: k, name: lk.name, look: lk, isAI: slot === AI, local: slot === this.me,
          x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, speed: 0, run: false, flash: !isK, alive: true, escaped: false, items: [],
          stamMax: isK ? CFG.KILL.stam : CFG.SURV.stam, stam: 0, regenT: 0, exhausted: false,
          stunT: 0, freezeT: 0, atkT: 0, abilT: 0, ventT: 0, ventTo: null, spawned: !isK, tx: 0, tz: 0, tyaw: 0, tpitch: 0, stepPh: 0, poseT: 0, pose: null,
        };
        P.stam = P.stamMax;
        if (isK) { P.x = KSPAWN.x; P.z = KSPAWN.z; P.yaw = KSPAWN.yaw; }
        else {
          // inside (after the intro): a loose huddle in the dark Main Hall, looking down the aisle to the stage (east)
          const a = (si - (survCount - 1) / 2) * 0.75;
          P.sx = SPAWN.x - Math.cos(a) * 1.3 + 1.3; P.sz = SPAWN.z + Math.sin(a) * 1.6; P.syaw = Math.PI / 2 + U.rand(-0.2, 0.2);
          // the intro: together on the plaza, backs to the "Welcome to Highlands" doors
          const E = map.entrance, o = si - (survCount - 1) / 2;
          P.x = E.x + o * 1.25; P.z = E.z + 8.6 - Math.abs(o) * 0.45; P.yaw = Math.PI - o * 0.12;
          si++;
        }
        P.tx = P.x; P.tz = P.z; P.tyaw = P.yaw;
        P.rig = LA.SchoolChars.build(k, lk);
        this.dyn.add(P.rig.group);
        P.rig.group.visible = !isK;
        if (!isK) {
          P.tag = LA.Avatar.nameTag(lk.name, '#e9f2ff', 0.9);
          P.tag.position.y = (P.rig.height || 1.9) + 0.32; P.rig.group.add(P.tag);
          P.beam = new THREE.Mesh(this.beamGeo, this.beamMat); P.beam.visible = false; this.dyn.add(P.beam);
        }
        this.players.set(slot, P);
      }
      this.local = this.players.get(this.me) || null;
      this.killer = [...this.players.values()].find((p) => p.role === 'killer');
      this.killGlow.color.setHex(this.killer.kind === 'tree' ? 0xff7a18 : 0xff2418);
      // items
      this.items = cfg.items.map(([id, type, x, z]) => ({ id, type, x, z, holder: -1, mesh: this.itemMesh(type) }));
      for (const it of this.items) { this.dyn.add(it.mesh); it.mesh.position.set(it.x, 0.1, it.z); }
      this.wires = new Map();
      this.corpses = [];
      // AI brain
      this.ai = this.killer.isAI && this.isAuth ? { state: 'wait', path: null, pathI: 0, repath: 0, target: -1, last: null, searchT: 0, stuck: 0, lastPos: [0, 0], screamWant: 0, roomGoal: null } : null;
      // view-model + camera
      this.setViewmodel();
      this.applyGfx();
      if (this.prevExposure === undefined) this.prevExposure = this.renderer.toneMappingExposure;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.1;
      this.scene.fog.color.setHex(BG);
      this.lightsOn = 1; this.setLights(1);
      this.exitLight.color.setHex(0xff2010); this.exitLight.intensity = 0.5; this.exitLight.distance = 6; this.exitOpen = false;
      A.setTvPower(false); A.schoolAmb(true);
      this.hud(true);
      this.refreshRoleHud();
      $('cwSkip').classList.toggle('show', this.isAuth && ctx.net === 'host' || (this.isAuth && !ctx.net));
      this.cutT = 0;
      this.introPlan();
      this.resize();
    }

    stop() {
      if (!this.built) return;
      this.active = false;
      for (const P of this.players.values()) { if (P.rig) this.dyn.remove(P.rig.group); if (P.beam) this.dyn.remove(P.beam); if (P.tag && P.tag.material.map) { P.tag.material.map.dispose(); P.tag.material.dispose(); } }
      this.players.clear();
      if (this.items) for (const it of this.items) this.dyn.remove(it.mesh);
      if (this.wires) for (const w of this.wires.values()) this.dyn.remove(w.mesh);
      if (this.corpses) for (const c of this.corpses) this.dyn.remove(c);
      for (const f of this.fx) this.dyn.remove(f.obj);
      this.fx = []; this.items = []; this.wires = new Map(); this.corpses = [];
      if (this.phoneObj && this.phoneObj.parent) this.phoneObj.parent.remove(this.phoneObj);
      if (this.vm) { this.vmScene.remove(this.vm.group); this.vm = null; }
      for (const s of this.spots) s.intensity = 0;
      this.killGlow.intensity = 0;
      this.local = null; this.killer = null; this.ai = null;
      if (this.prevExposure !== undefined) { this.renderer.toneMappingExposure = this.prevExposure; this.prevExposure = undefined; }
      if ($('cwHud')) { this.hud(false); ['cwWait', 'cwPhone', 'cwCount', 'cwSpec', 'cwSkip'].forEach((id) => $(id).classList.remove('show')); }
      A.schoolAmb(false);
    }

    itemMesh(type) {
      const g = new THREE.Group(), it = ITEM[type];
      const mat = new THREE.MeshStandardMaterial({ color: it.hex, emissive: it.hex, emissiveIntensity: 0.9, roughness: 0.35, metalness: 0.5 });
      const m = (geo, x, y, z, rx = 0, ry = 0, rz = 0, mm = mat) => { const o = new THREE.Mesh(geo, mm); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
      if (type === 'yellow' || type === 'master') {
        const s = type === 'master' ? 1.5 : 1;
        m(new THREE.TorusGeometry(0.05 * s, 0.014 * s, 8, 16), 0, 0.09 * s, 0);
        m(new THREE.CylinderGeometry(0.011 * s, 0.011 * s, 0.16 * s, 8), 0, -0.03 * s, 0);
        m(new THREE.BoxGeometry(0.04 * s, 0.018 * s, 0.01 * s), 0.025 * s, -0.08 * s, 0);
        m(new THREE.BoxGeometry(0.03 * s, 0.018 * s, 0.01 * s), 0.02 * s, -0.045 * s, 0);
        if (type === 'master') m(new THREE.SphereGeometry(0.022, 10, 8), 0, 0.09 * s, 0, 0, 0, 0, new THREE.MeshStandardMaterial({ color: 0xffd060, emissive: 0xffa020, emissiveIntensity: 1 }));
      } else if (type === 'blue') {
        m(new THREE.BoxGeometry(0.09, 0.057, 0.006), 0, 0, 0);
        m(new THREE.BoxGeometry(0.09, 0.012, 0.007), 0, 0.012, 0, 0, 0, 0, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.6 }));
      } else {
        const dark = new THREE.MeshStandardMaterial({ color: 0x3a3a40, metalness: 0.8, roughness: 0.4, emissive: 0x401008, emissiveIntensity: 0.6 });
        m(new THREE.BoxGeometry(0.025, 0.5, 0.025), 0, 0, 0, 0, 0, 0, mat);
        m(new THREE.BoxGeometry(0.025, 0.1, 0.025), 0.03, 0.27, 0, 0, 0, -0.9, dark);
        m(new THREE.BoxGeometry(0.025, 0.06, 0.025), -0.015, -0.27, 0, 0, 0, 0.6, dark);
        g.rotation.z = Math.PI / 2;
      }
      const inner = new THREE.Group(); inner.add(...g.children.slice()); // spin group
      const outer = new THREE.Group(); outer.add(inner); inner.rotation.z = g.rotation.z;
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: LA.Tex.softDot(), color: it.hex, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.set(0.9, 0.9, 1); outer.add(halo);
      outer.userData = { inner, halo };
      return outer;
    }

    setViewmodel() {
      if (this.vm) this.vmScene.remove(this.vm.group);
      this.vm = null;
      const P = this.local; if (!P) return;
      this.vm = LA.SchoolChars.viewmodel(P.role, P.kind, P.look);
      this.vmScene.add(this.vm.group);
    }

    /* ======================= GRAPHICS ======================= */
    gfx() { return GFX[U.settings.schoolGfx] || GFX.high; }
    setGfx(mode) { U.settings.schoolGfx = GFX[mode] ? mode : 'high'; U.saveSettings(); if (this.built && this.active) this.applyGfx(); }
    applyGfx() {
      const g = this.gfx();
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, g.dpr));
      this.renderer.setSize(innerWidth, innerHeight, false);
      if (this.lightsOn !== undefined) this.setLights(this.lightsOn);
      // balanced: only your own torch is a real light; friends' torches are the cheap beam cones
      for (let i = 1; i < 4; i++) this.spots[i].visible = g.remoteSpots;
    }
    resize() {
      if (!this.built) return;
      this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
      this.vmCam.aspect = innerWidth / innerHeight; this.vmCam.updateProjectionMatrix();
    }
    /** k: 1 = school lights on (intro), 0 = blackout. */
    setLights(k) {
      const P = this.local, killer = P && P.role === 'killer';
      // survivors get almost nothing (they need their torch); the torch-less killer gets a dim red "predator vision"
      this.amb.intensity = U.lerp(killer ? 0.3 : 0.06, 0.34, k);
      this.amb.color.setHex(killer && k < 0.5 ? 0x8a3a3a : 0xb8c4e0);
      this.introLight.intensity = U.lerp(0, 34, k);
      this.map.setOutsideLights(k);
      this.map.mats.lightPanel.emissiveIntensity = U.lerp(0, 1.6, k);
      this.map.mats.screen.emissiveIntensity = U.lerp(0.22, 0.9, k);
      this.scene.fog.density = U.lerp(killer ? 0.05 : FOG_D, 0.022, k);
      this.camera.far = FAR; this.camera.updateProjectionMatrix();
    }

    /* ======================= INPUT ======================= */
    keyDown(code) {
      if (!this.active) return;
      const P = this.local;
      if (code === 'Space' || code === 'Enter') {
        if (this.phase === 'intro' && this.isAuth) { this.toPrep(); return; }
        if (this.spectating()) { this.specIdx++; return; }
      }
      if (!P || !this.controllable(P)) return;
      if (code === 'KeyE') this.interact();
      else if ((code === 'KeyF' || code === 'KeyL') && P.role === 'surv') { P.flash = !P.flash; A.flashClick(); }
      else if (code === 'KeyQ') this.ability();
    }
    mouseDown(btn) {
      if (!this.active) return;
      if (this.spectating() && btn === 0) { this.specIdx++; return; }
      const P = this.local; if (!P || !this.controllable(P)) return;
      if (btn === 2) this.ability();
      else if (btn === 0 && P.role === 'killer') this.request({ k: 'atk' });
    }
    controllable(P) {
      if (!P.alive || P.escaped || this.deathCam || P.ventT > 0) return false;
      if (this.phase === 'prep') return P.role === 'surv';
      return this.phase === 'hunt';
    }
    touchOn() { return !!(LA.Touch && LA.Touch.on); }
    /** ◀ / ▶ on the touch overlay */
    specStep(d) { if (this.spectating()) this.specIdx += d; }
    /** What the touch overlay should show this frame (null = nothing). */
    touchInfo() {
      if (!this.active) return null;
      const P = this.local; if (!P) return null;
      let mode = 'none';
      if (this.phase === 'intro') mode = 'intro';
      else if (this.spectating()) mode = 'spec';
      else if (this.controllable(P) && !(P.role === 'killer' && !P.spawned)) mode = 'play';
      const killer = P.role === 'killer';
      return {
        mode, role: killer ? 'killer' : 'surv',
        ready: mode === 'play' && !!this.canUse,
        flash: !!P.flash,
        abilName: killer ? 'SCREAM' : 'TRIP WIRE', abilT: P.abilT || 0, abilMax: CFG.ABILITY_CD,
        exhausted: !!P.exhausted,
        skip: this.phase === 'intro' && this.isAuth && this.ctx.net !== 'client',
      };
    }
    spectating() { return this.active && this.local && this.local.role === 'surv' && !this.local.alive && !this.deathCam && this.phase === 'hunt'; }

    ability() {
      const P = this.local;
      if (P.abilT > 0) { this.ctx.hint('Ability recharging — <b>' + Math.ceil(P.abilT) + 's</b>', 1.2); A.nope(); return; }
      if (P.role === 'killer') {
        if (P.stunT > 0) return;
        this.request({ k: 'scream' });
      } else {
        // a trip wire across the hallway, ~1.2 m in front of you
        const fx = Math.sin(P.yaw), fz = -Math.cos(P.yaw), px = Math.cos(P.yaw), pz = Math.sin(P.yaw);
        let cx = P.x + fx * 1.2, cz = P.z + fz * 1.2;
        if (!this.map.free(cx, cz, 0.1)) { cx = P.x + fx * 0.5; cz = P.z + fz * 0.5; }
        const a = this.map.castFree(cx, cz, -px, -pz, 3.4), b = this.map.castFree(cx, cz, px, pz, 3.4);
        if (a + b < 0.8) { this.ctx.hint('No room for a trip wire here', 1.4); A.nope(); return; }
        this.request({ k: 'wire', a: [r2(cx - px * a), r2(cz - pz * a), r2(cx + px * b), r2(cz + pz * b)] });
      }
    }

    /** What can the local player use right now? Returns {kind, ref, text, ok}. */
    findInteract() {
      const P = this.local; if (!P) return null;
      const fx = Math.sin(P.yaw), fz = -Math.cos(P.yaw);
      let best = null, bestD = 1e9;
      const consider = (x, z, maxD, o) => {
        const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz);
        if (d > maxD) return;
        const facing = d < 0.9 || (dx * fx + dz * fz) / d > 0.35;
        if (!facing) return;
        if (d < bestD) { bestD = d; best = o; }
      };
      if (P.role === 'surv') {
        for (const it of this.items) if (it.holder < 0) consider(it.x, it.z, 2.0, { kind: 'item', ref: it });
        for (const id in this.map.dyn) {
          const o = this.map.dyn[id], d = o.d;
          if (d.kind === 'curtain') continue;
          if (o.state === 'open' && d.kind !== 'exit') continue;
          consider(d.cx, d.cz, 2.6, { kind: 'door', ref: o });
        }
      }
      // crawl vents (Survivors, and a human Killer once it's in the building)
      if (P.role === 'surv' || P.spawned) for (const v of this.map.vents) consider(v.x + v.nx * 0.45, v.z + v.nz * 0.45, 1.5, { kind: 'vent', ref: v });
      const cd = this.map.curtainDoor;
      // curtains: anywhere along the opening
      const cx = U.clamp(P.x, cd.x0 + 0.5, cd.x1 - 0.5);
      consider(cx, cd.cz, 2.2, { kind: 'curtain', ref: this.map.dyn[cd.id] });
      if (!best) return null;
      const has = (t) => P.items.includes(t);
      if (best.kind === 'vent') { best.text = 'Crawl through vent'; best.ok = true; }
      else if (best.kind === 'item') {
        const it = best.ref; best.text = (P.items.length >= 2 ? 'Swap for ' : 'Pick up ') + ITEM[it.type].name; best.ok = true;
      } else if (best.kind === 'curtain') {
        best.text = best.ref.state === 'open' ? 'Pull the curtains closed' : 'Pull the curtains open'; best.ok = true;
      } else {
        const o = best.ref, d = o.d;
        if (d.kind === 'exit') {
          if (o.state === 'open') { best.text = 'The EXIT is open — RUN!'; best.ok = false; best.info = true; }
          else if (has('master')) { best.text = 'Unlock the EXIT (Master EXIT Key)'; best.ok = true; }
          else { best.text = 'EXIT locked — the Master EXIT Key is somewhere in the Office'; best.ok = false; }
        } else if (d.kind === 'office') {
          if (o.state === 'boarded') { best.ok = has('crowbar'); best.text = best.ok ? 'Pry the boards off (Crowbar)' : 'Boarded up — find a Crowbar'; }
          else { best.ok = has('blue'); best.text = best.ok ? 'Unlock the Office (Blue Keycard)' : 'Locked — needs the Blue Keycard'; }
        } else {
          best.ok = has('yellow'); best.text = best.ok ? 'Unlock with the Yellow Key' : 'Locked — needs the Yellow Key';
        }
      }
      return best;
    }
    interact() {
      const t = this.findInteract(); if (!t) return;
      if (!t.ok) { if (!t.info) A.nope(); this.ctx.hint(t.text, 1.8); return; }
      if (t.kind === 'item') this.request({ k: 'pick', id: t.ref.id });
      else if (t.kind === 'curtain') this.request({ k: 'curt' });
      else if (t.kind === 'vent') this.request({ k: 'vent', id: t.ref.id });
      else this.request({ k: 'use', id: t.ref.d.id });
    }

    /* ======================= NETWORK PLUMBING ======================= */
    request(m) {
      if (this.ctx.net === 'client') this.ctx.send(Object.assign({ t: 'cw' }, m));
      else this.hostReq(this.me, m);
    }
    emit(ev) {
      if (this.ctx.net === 'host') this.ctx.broadcast(Object.assign({ t: 'cw' }, ev));
      this.applyEv(ev);
    }
    /** host ← client (or the host's own requests / the AI). Validate everything. */
    hostReq(slot, m) {
      if (!this.active || !this.isAuth) return;
      const P = this.players.get(slot); if (!P) return;
      switch (m.k) {
        case 'p': {
          if (P.local || P.isAI) return;
          P.tx = U.clamp(num(m.x, P.tx), -70, 60); P.tz = U.clamp(num(m.z, P.tz), -95, 95);
          P.tyaw = num(m.yaw, P.tyaw); P.tpitch = U.clamp(num(m.pitch), -1.4, 1.4);
          P.flash = !!(m.f & 1); P.run = !!(m.f & 2); P.netMoving = !!(m.f & 4);
          break;
        }
        case 'pick': {
          if (P.role !== 'surv' || !P.alive || this.phase === 'intro' || this.phase === 'end') return;
          const it = this.items[m.id | 0];
          if (!it || it.holder >= 0 || Math.hypot(it.x - P.x, it.z - P.z) > 2.6) return;
          if (P.items.length >= 2) { const drop = this.items.find((x) => x.holder === slot && x.type === P.items[0]); if (drop) { drop.holder = -1; drop.x = r2(P.x); drop.z = r2(P.z); } }
          it.holder = slot;
          this.emit({ k: 'items', it: this.items.map((x) => [x.id, x.holder, x.x, x.z]), got: [slot, it.id] });
          break;
        }
        case 'use': {
          if (P.role !== 'surv' || !P.alive || this.phase === 'intro' || this.phase === 'end') return;
          const o = this.map.dyn[m.id]; if (!o || Math.hypot(o.d.cx - P.x, o.d.cz - P.z) > 3.0) return;
          const d = o.d;
          let need = null, next = null;
          if (d.kind === 'office') { if (o.state === 'boarded') { need = 'crowbar'; next = 'locked'; } else if (o.state === 'locked') { need = 'blue'; next = 'open'; } }
          else if (d.kind === 'exit') { if (o.state === 'locked') { need = 'master'; next = 'open'; } }
          else if (d.yellow && o.state === 'locked') { need = 'yellow'; next = 'open'; }
          if (!need) return;
          const it = this.items.find((x) => x.holder === slot && x.type === need);
          if (!it) return;
          it.holder = -2;                                              // used up
          this.emit({ k: 'items', it: this.items.map((x) => [x.id, x.holder, x.x, x.z]) });
          this.emit({ k: 'door', id: d.id, st: next, by: slot });
          break;
        }
        case 'curt': {
          if (!P.alive || this.phase === 'intro' || this.phase === 'end' || (P.role === 'killer' && (!P.spawned || P.stunT > 0))) return;
          const cd = this.map.curtainDoor, o = this.map.dyn[cd.id];
          if (Math.abs(P.z - cd.cz) > 3.2 || P.x < cd.x0 - 2 || P.x > cd.x1 + 2) return;
          if (o.t && this.time - o.t < 0.6) return;
          o.t = this.time;
          this.emit({ k: 'door', id: cd.id, st: o.state === 'open' ? 'closed' : 'open', by: slot });
          break;
        }
        case 'wire': {
          if (P.role !== 'surv' || !P.alive || P.abilT > 0 || (this.phase !== 'prep' && this.phase !== 'hunt')) return;
          const a = Array.isArray(m.a) ? m.a.slice(0, 4).map((v) => num(v)) : null; if (!a) return;
          const len = Math.hypot(a[2] - a[0], a[3] - a[1]);
          const mid = [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2];
          if (len < 0.5 || len > CFG.WIRE_MAX || Math.hypot(mid[0] - P.x, mid[1] - P.z) > 3.5) return;
          P.abilT = CFG.ABILITY_CD;
          this.emit({ k: 'wire', o: slot, a });
          break;
        }
        case 'vent': {
          const v = this.map.vents[m.id | 0];
          if (!v || !P.alive || P.escaped || P.ventT > 0 || (this.phase !== 'prep' && this.phase !== 'hunt')) return;
          if (P.role === 'killer' && (!P.spawned || P.stunT > 0 || P.freezeT > 0)) return;
          if (Math.hypot(v.x - P.x, v.z - P.z) > 2.4) return;
          this.emit({ k: 'vent', by: slot, id: v.id, t: P.role === 'killer' ? CFG.VENT_K : CFG.VENT_S });
          break;
        }
        case 'scream': {
          if (P.role !== 'killer' || !P.spawned || P.stunT > 0 || P.abilT > 0 || this.phase !== 'hunt') return;
          P.abilT = CFG.ABILITY_CD;
          this.emit({ k: 'scream', by: slot });
          break;
        }
        case 'atk': {
          if (P.role !== 'killer' || !P.spawned || P.stunT > 0 || P.freezeT > 0 || P.atkT > 0 || this.phase !== 'hunt') return;
          P.atkT = CFG.ATK_CD;
          this.emit({ k: 'atk', by: slot });
          const fx = Math.sin(P.yaw), fz = -Math.cos(P.yaw);
          let victim = null, vd = 1e9;
          for (const S of this.players.values()) {
            if (S.role !== 'surv' || !S.alive || S.escaped || S.ventT > 0) continue;
            const dx = S.x - P.x, dz = S.z - P.z, d = Math.hypot(dx, dz);
            if (d > CFG.REACH || d >= vd) continue;
            if (d > 0.7 && (dx * fx + dz * fz) / d < 0.3) continue;
            if (!this.map.los(P.x, P.z, S.x, S.z)) continue;
            victim = S; vd = d;
          }
          if (victim) this.hostCatch(victim, P);
          break;
        }
      }
    }
    hostCatch(S, K) {
      // drop anything they carried where they fell
      let dropped = false;
      for (const it of this.items) if (it.holder === S.slot) { it.holder = -1; it.x = r2(S.x + U.rand(-0.4, 0.4)); it.z = r2(S.z + U.rand(-0.4, 0.4)); dropped = true; }
      if (dropped) this.emit({ k: 'items', it: this.items.map((x) => [x.id, x.holder, x.x, x.z]) });
      if (this.wires.has(S.slot)) this.emit({ k: 'wireGone', o: S.slot });
      K.freezeT = CFG.FEED_T;
      this.emit({ k: 'catch', s: S.slot, by: K.slot, x: r2(S.x), z: r2(S.z), yaw: r2(S.yaw) });
    }

    /** Everyone (host included) applies events through here. */
    applyEv(ev) {
      if (!this.active) return;
      const C = this.ctx;
      switch (ev.k) {
        case 'ph': {
          if (ev.ph === 'prep' && this.phase === 'intro') this.toPrep(true);
          else if (ev.ph === 'hunt' && this.phase !== 'hunt' && this.phase !== 'end') { if (this.phase === 'intro') this.toPrep(true); this.toHunt(true); }
          break;
        }
        case 'items': {
          if (!Array.isArray(ev.it)) break;
          for (const e of ev.it) {
            if (!Array.isArray(e)) continue;
            const it = this.items[e[0] | 0]; if (!it) continue;
            it.holder = e[1] | 0; it.x = num(e[2], it.x); it.z = num(e[3], it.z);
          }
          for (const P of this.players.values()) P.items = [];
          for (const it of this.items) { const P = this.players.get(it.holder); if (P) P.items.push(it.type); }
          if (Array.isArray(ev.got)) {
            const P = this.players.get(ev.got[0] | 0), it = this.items[ev.got[1] | 0];
            if (P && it) {
              if (P.local) { A.keyGet(); C.hint('Got the <b>' + ITEM[it.type].name + '</b>' + (it.type === 'yellow' ? ' — it opens a locked room' : it.type === 'crowbar' ? ' — use it on the Office boards' : it.type === 'blue' ? ' — it unlocks the Office' : ' — unlock the EXIT in the Office!'), 3.2); }
              else if (P.role === 'surv' && this.local && this.local.role === 'surv') C.sub('[' + P.name + ' found the ' + ITEM[it.type].name + ']', 3);
            }
          }
          this.itemsDirty = true;
          break;
        }
        case 'door': {
          const o = this.map.dyn[ev.id]; if (!o) break;
          const d = o.d, prev = o.state;
          this.map.setDoor(ev.id, ev.st);
          const pos = new THREE.Vector3(d.cx, 1.2, d.cz);
          if (d.kind === 'curtain') A.curtain(pos);
          else if (d.kind === 'office' && prev === 'boarded') { A.boards(pos); C.sub('[The boards crash off the Office door!]', 3); }
          else {
            A.unlock(pos); A.doorCreak(pos);
            if (d.kind === 'office') C.sub('[Office unlocked!]', 3.4);
            else if (d.kind === 'exit') { C.sub('[THE EXIT IS OPEN! GET OUT!]', 4); this.exitOpen = true; this.exitLight.color.setHex(0xdfeaff); this.exitLight.intensity = 9; this.exitLight.distance = 10; }
            else C.sub('[' + this.map.by[d.room].name + ' unlocked!]', 3);
          }
          this.teamDirty = true;
          break;
        }
        case 'wire': {
          const P = this.players.get(ev.o | 0); if (!P || !Array.isArray(ev.a)) break;
          if (this.wires.has(P.slot)) this.removeWire(P.slot);
          const a = ev.a.map((v) => num(v));
          const w = { o: P.slot, x1: a[0], z1: a[1], x2: a[2], z2: a[3], mesh: this.wireMesh(a) };
          this.wires.set(P.slot, w); this.dyn.add(w.mesh);
          if (P.local) { P.abilT = CFG.ABILITY_CD; A.wirePlace(new THREE.Vector3((a[0] + a[2]) / 2, 0.3, (a[1] + a[3]) / 2)); C.hint('Zebra Trip Wire set! It stuns the Killer for <b>5 s</b>', 2.4); }
          break;
        }
        case 'wireGone': this.removeWire(ev.o | 0); break;
        case 'snap': {
          const w = this.wires.get(ev.o | 0);
          if (w) { this.burst((w.x1 + w.x2) / 2, (w.z1 + w.z2) / 2); this.removeWire(ev.o | 0); }
          const K = this.killer;
          if (K) { K.stunT = CFG.STUN_T; K.run = false; }
          A.zebraBray();
          C.sub('[LOUD ZEBRA BRAY! The Killer hit a trip wire!]', 4);
          if (this.local && this.local.role === 'killer') { this.shake = 1; C.alert('STUNNED!', 2.2); }
          else C.alert(ev.o === this.me ? 'YOUR TRIP WIRE GOT IT! RUN!' : 'THE KILLER IS STUNNED — RUN!', 2.2);
          break;
        }
        case 'scream': {
          const K = this.players.get(ev.by | 0);
          if (K) { K.abilT = CFG.ABILITY_CD; K.pose = 'scream'; K.poseT = 0; }
          this.xrayT = CFG.SCREAM_T;
          A.cloneScream();
          C.sub('[PIERCING SCREAM! Positions revealed!]', 3);
          this.shake = Math.max(this.shake || 0, 0.5);
          break;
        }
        case 'atk': {
          const K = this.players.get(ev.by | 0);
          if (K) { K.atkT = CFG.ATK_CD; K.pose = 'attack'; K.poseT = 0; A.swing(new THREE.Vector3(K.x, 1.5, K.z)); }
          break;
        }
        case 'catch': {
          const S = this.players.get(ev.s | 0), K = this.players.get(ev.by | 0);
          if (!S || !S.alive) break;
          S.alive = false; S.x = num(ev.x, S.x); S.z = num(ev.z, S.z);
          if (K) { K.freezeT = CFG.FEED_T; K.pose = 'attack'; K.poseT = 0; }
          S.rig.group.visible = false; if (S.beam) S.beam.visible = false;
          const c = LA.SchoolChars.corpse(S.kind, S.look);
          c.holder.position.set(S.x, 0, S.z); c.holder.rotation.y = -num(ev.yaw, S.yaw) + Math.PI;
          this.dyn.add(c.holder); this.corpses.push(c.holder);
          C.sub('[' + S.name + ' was caught!]', 4);
          if (S.local) this.startDeathCam(K);
          else { A.crunch(); if (this.local && this.local.role === 'surv') C.alert(S.name + ' was caught!', 2.6); }
          this.teamDirty = true;
          break;
        }
        case 'vent': {
          const P = this.players.get(ev.by | 0), v = this.map.vents[ev.id | 0];
          if (!P || !v || !P.alive) break;
          const to = this.map.vents[v.to];
          P.ventT = U.clamp(num(ev.t, CFG.VENT_S), 0.5, 5); P.ventTo = to; P.vx = P.vz = 0;
          A.ventCrawl(new THREE.Vector3(v.x, 0.4, v.z), P.ventT);
          setTimeout(() => { if (this.active) A.ventCrawl(new THREE.Vector3(to.x, 0.4, to.z), 0.6); }, P.ventT * 700);
          if (P.local) { C.fade(1, 0.25); C.hint('Crawling through the vent…', P.ventT); if (this.vm) this.vm.group.visible = false; $('cwPrompt').classList.remove('show'); }
          else if (P.role === 'surv' && this.local && this.local.role === 'surv') C.sub('[' + P.name + ' slipped into a vent]', 2.5);
          break;
        }
        case 'spawn': this.spawnKiller(); break;
        case 'nope': break;
        case 'end': this.startEnd(ev.w === 'k' ? 'k' : 's', ev.by | 0); break;
      }
    }
    /** host → this client */
    clientMsg(m) {
      if (!this.active) return;
      if (m.k === 's') { this.applySnap(m); return; }
      this.applyEv(m);
    }

    wireMesh(a) {
      const g = new THREE.Group();
      const [x1, z1, x2, z2] = a, len = Math.hypot(x2 - x1, z2 - z1);
      if (!this.zebraMat) {
        const c = LA.Tex.canvas(64, 8), gg = c.getContext('2d');
        for (let i = 0; i < 8; i++) { gg.fillStyle = i % 2 ? '#111' : '#f2f2f2'; gg.fillRect(i * 8, 0, 8, 8); }
        const t = LA.Tex.toTex(c, { repeat: [1, 1], nearest: true });
        this.zebraTex = t;
        this.zebraMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.12 });
        this.postMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6, emissive: 0x222222, emissiveIntensity: 0.3 });
      }
      const mat = this.zebraMat.clone(); mat.map = this.zebraTex.clone(); mat.map.needsUpdate = true; mat.map.repeat.set(len * 2.5, 1); mat.emissiveMap = mat.map;
      const cord = new THREE.Mesh(new THREE.BoxGeometry(len, 0.03, 0.03), mat);
      cord.position.set((x1 + x2) / 2, 0.32, (z1 + z2) / 2); cord.rotation.y = -Math.atan2(z2 - z1, x2 - x1); g.add(cord);
      for (const [x, z] of [[x1, z1], [x2, z2]]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.4, 8), this.postMat); p.position.set(x, 0.2, z); g.add(p);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), mat); cap.position.set(x, 0.42, z); g.add(cap);
      }
      return g;
    }
    removeWire(o) { const w = this.wires.get(o); if (w) { this.dyn.remove(w.mesh); this.wires.delete(o); } }
    /** Black-and-white striped confetti when a wire snaps. */
    burst(x, z) {
      const n = 60, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = [];
      for (let i = 0; i < n; i++) {
        pos[i * 3] = x; pos[i * 3 + 1] = 0.35; pos[i * 3 + 2] = z;
        const c = i % 2 ? 0.05 : 1; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = c;
        vel.push([U.rand(-3, 3), U.rand(2, 5), U.rand(-3, 3)]);
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.1, vertexColors: true, transparent: true }));
      this.dyn.add(pts);
      this.fx.push({ obj: pts, vel, t: 0 });
    }

    /* ======================= PHASES ======================= */
    toPrep(fromNet) {
      if (this.phase !== 'intro') return;
      if (!fromNet && this.isAuth) { this.emit({ k: 'ph', ph: 'prep' }); return; }
      this.phase = 'prep'; this.phaseT = 0; this.prepLeft = CFG.PREP;
      this.endIntro();
      const P = this.local;
      if (P && P.role === 'killer') { $('cwWait').classList.add('show'); $('cwWaitName').textContent = KNAME[P.kind].toUpperCase(); }
      else if (this.touchOn()) this.ctx.hint('<b>Left thumb</b> walk · <b>right thumb</b> look · <b>USE</b> pick up / unlock · <b>TRIP WIRE</b> stuns the Killer', 6);
      else this.ctx.hint('<b>WASD</b> move · <b>Shift</b> sprint · <b>F</b>/<b>L</b> torch · <b>E</b> pick up / unlock · <b>Q</b> / <b>Right-click</b> Zebra Trip Wire', 6);
      this.ctx.sub('[' + KNAME[this.killer.kind] + ' arrives in 15 seconds — scatter!]', 4);
    }
    toHunt(fromNet) {
      if (this.phase !== 'prep') return;
      if (!fromNet && this.isAuth) { this.emit({ k: 'ph', ph: 'hunt' }); return; }
      this.phase = 'hunt'; this.phaseT = 0;
      this.spawnKiller();
    }
    spawnKiller() {
      const K = this.killer; if (!K || K.spawned) return;
      K.spawned = true; K.x = KSPAWN.x; K.z = KSPAWN.z; K.yaw = KSPAWN.yaw; K.tx = K.x; K.tz = K.z; K.tyaw = K.yaw;
      K.rig.group.visible = !K.local;
      $('cwWait').classList.remove('show');
      A.stinger();
      this.ctx.sub(ARRIVE[K.kind], 4);
      this.countText(KNAME[K.kind].toUpperCase() + ' HAS ARRIVED', 2.4, true);
      if (this.ai) this.ai.state = 'patrol';
      if (K.local) this.ctx.hint(this.touchOn() ? 'Hunt them down! <b>GRAB</b> to bite · <b>SCREAM</b> reveals everyone for 2 s' : 'Hunt them down! <b>Click</b> to grab · <b>Shift</b> sprint · <b>Q</b> SCREAM reveals everyone for 2 s', 5);
    }
    countText(text, dur, big) {
      const el = $('cwCount'); el.textContent = text; el.classList.toggle('big', !!big); el.classList.add('show');
      clearTimeout(this.countTimer); this.countTimer = setTimeout(() => el.classList.remove('show'), dur * 1000);
    }

    /* ======================= THE INTRO CUTSCENE ======================= */
    introPlan() {
      const survs = [...this.players.values()].filter((p) => p.role === 'surv');
      this.phoneHolder = this.players.get(this.cfg.phone) || survs[0];
      const ph = (this.phoneObj = LA.SchoolChars.phone());
      ph.visible = false;
      const H = this.phoneHolder;
      this.placePhone(H);
      this.intro = { flick: 0, cues: {} };
      this.ctx.fade(1, 0); this.ctx.fade(0, 1.2);
    }
    /** back from the phone close-up: the phone returns to the hand, the head comes back */
    endPov() {
      const I = this.intro, H = this.phoneHolder;
      if (!I || !I.pov) return;
      I.pov = false;
      if (H) { H.hideRig = false; this.placePhone(H); }
    }
    placePhone(H) {
      const ph = this.phoneObj, arm = H && H.rig.arms[1];
      if (!ph || !arm) return;
      (arm.hand || arm.sh).add(ph);
      if (arm.hand) { ph.position.set(0, -0.08, -0.04); ph.rotation.set(Math.PI / 2 + 0.2, Math.PI, 0); }
      else { ph.position.set(0, -0.6, -0.08); ph.rotation.set(Math.PI / 2, Math.PI, 0); }
    }
    endIntro() {
      this.endPov();
      $('cwPhone').classList.remove('show'); $('cwSkip').classList.remove('show');
      if (this.phoneObj) this.phoneObj.visible = false;
      for (const P of this.players.values()) { P.pose = null; }
      if (this.phoneHolder && this.phoneHolder.rig.faceCalm) this.phoneHolder.rig.face.material = this.phoneHolder.rig.faceCalm;
      for (const P of this.players.values()) if (P.rig.faceCalm) P.rig.face.material = P.rig.faceCalm;
      this.setLights(0); this.lightsOn = 0;
      // cut inside: the Survivors start in the dark Main Hall
      for (const P of this.players.values()) {
        if (P.role !== 'surv' || P.sx === undefined) continue;
        P.x = P.tx = P.sx; P.z = P.tz = P.sz; P.yaw = P.tyaw = P.syaw; P.pitch = P.tpitch = 0; P.rig.lookYaw = 0;
      }
      if (this.local && this.local.role === 'surv') { this.local.rig.group.visible = false; }
      this.ctx.fade(1, 0); this.ctx.fade(0, 0.8);
    }
    updateIntro(dt) {
      const t = this.phaseT, I = this.intro, C = this.ctx, cam = this.camera, E = this.map.entrance;
      const survs = [...this.players.values()].filter((p) => p.role === 'surv');
      const cx = survs.reduce((a, p) => a + p.x, 0) / survs.length, cz = survs.reduce((a, p) => a + p.z, 0) / survs.length;
      const H = this.phoneHolder;
      const once = (k, f) => { if (!I.cues[k]) { I.cues[k] = true; f(); } };
      once('a', () => C.sub('[Highlands. Late at night, the school is silent...]', 3.2));
      // poses
      for (const P of survs) {
        if (P === H) { if (t > 3.2) { P.pose = 'phone'; this.phoneObj.visible = true; } }
        else if (t > 6.8) { P.pose = t > 7.6 ? 'horror' : 'look'; const d = Math.atan2(H.x - P.x, -(H.z - P.z)); P.rig.lookYaw = U.clamp(-(d - P.yaw), -1.2, 1.2); }
        if (t > 7.3 && P.rig.faceScared) P.rig.face.material = P.rig.faceScared;
      }
      if (t > 3.3) once('ping', () => { A.phonePing(); C.sub('[*PING* — a phone lights up: EMERGENCY ALERT]', 3); });
      if (t > 4.6 && t < 7.4) $('cwPhone').classList.add('show'); else $('cwPhone').classList.remove('show');
      if (t > 6.9) once('gasp', () => C.sub('[Horrified gasps — everyone turns to the phone]', 3));
      if (t > 7.8) once('buzz', () => { A.glitchBuzz(new THREE.Vector3(E.x, 2, E.z - 6), 1.4); C.sub('[An electrical buzz from inside the school...]', 2.6); });
      // the lights behind the glass doors flicker, then die
      if (t > 8.4 && t < 9.7) {
        const k = Math.sin(t * 37) > 0.2 ? 1 : 0.12;
        if (k !== I.flick) { I.flick = k; this.setLights(k); if (k < 1) A.flicker(); }
      }
      if (t > 9.7) once('out', () => { this.setLights(0.04); A.lightsOut(); C.sub('[Every light in the school goes out!]', 3); });
      const look = new THREE.Vector3(cx, 1.35, cz);
      const fx = Math.sin(H.yaw), fz = -Math.cos(H.yaw), rx = Math.cos(H.yaw), rz = Math.sin(H.yaw);
      if (t < 3.3) {
        // a slow pan across the group, the green "Welcome to Highlands" glowing behind them
        const k = U.easeInOut(U.clamp(t / 3.3, 0, 1));
        cam.position.set(cx + U.lerp(-4.2, 3.2, k), U.lerp(1.5, 1.72, k), cz + U.lerp(4.9, 4.3, k));
        cam.lookAt(cx + U.lerp(-1.4, 1.0, k), 2.3, cz - 4);
      } else if (t < 4.4) {
        // over the holder's shoulder: they lift the phone
        const pw = this.phoneObj.getWorldPosition(new THREE.Vector3());
        const k = (t - 3.3) / 1.1;
        cam.position.set(H.x - fx * (1.05 - k * 0.2) + rx * 0.62, 2.15 - k * 0.1, H.z - fz * (1.05 - k * 0.2) + rz * 0.62);
        cam.lookAt(pw);
      } else if (t < 7.0) {
        // zoom right onto the screen: the alert fills the view
        if (!I.pov) {
          I.pov = true; H.hideRig = true;
          this.dyn.add(this.phoneObj); this.phoneObj.visible = true;
        }
        const k = U.easeInOut(U.clamp((t - 4.4) / 1.4, 0, 1));
        const eye = new THREE.Vector3(H.x - fx * 0.05, H.rig.head.getWorldPosition(new THREE.Vector3()).y + 0.04, H.z - fz * 0.05);
        cam.position.copy(eye);
        cam.lookAt(eye.x + fx * 0.5, eye.y - 0.42, eye.z + fz * 0.5);
        cam.rotation.z += Math.sin(t * 7) * 0.006; // a nervous hand
        const ph = this.phoneObj;
        ph.position.set(0.02 - k * 0.02, -0.06 + k * 0.01, -U.lerp(0.42, 0.24, k));
        ph.position.applyQuaternion(cam.quaternion).add(cam.position);
        ph.quaternion.copy(cam.quaternion).multiply(I.flipQ || (I.flipQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, Math.PI, 0.06))));
      } else {
        if (I.pov) this.endPov();
        // low and wide from the plaza: the friends react, the glass doors behind them flicker and go black
        const k = U.clamp((t - 7.0) / 4.5, 0, 1);
        cam.position.set(cx + U.lerp(1.6, 0.8, k), U.lerp(1.2, 1.05, k), cz + U.lerp(5.6, 4.6, k));
        cam.lookAt(cx, U.lerp(2.2, 2.6, k), cz - 5);
        if (t > 10.7) once('fade', () => C.fade(1, 0.7));
      }
      void look;
      if (t > CFG.INTRO && this.isAuth) this.toPrep();
    }

    /* ======================= DEATH / SPECTATE / ENDINGS ======================= */
    startDeathCam(K) {
      const P = this.local;
      this.deathCam = { t: 0, K, kx: 0, kz: 0, crunched: false };
      const fx = Math.sin(P.yaw), fz = -Math.cos(P.yaw);
      // stage the killer right in front of your face (only you see this)
      this.deathCam.kx = P.x + fx * 1.8; this.deathCam.kz = P.z + fz * 1.8;
      if (K) { K.rig.group.visible = true; K.pose = 'attack'; K.poseT = 0; if (K.rig.faceMaw) K.rig.face.material = K.rig.faceMaw; }
      if (this.vm) this.vm.group.visible = false;
      A.glitchBuzz(new THREE.Vector3(this.deathCam.kx, 1.8, this.deathCam.kz), 1.6);
    }
    updateDeathCam(dt) {
      const D = this.deathCam, P = this.local, K = D.K, cam = this.camera, C = this.ctx;
      D.t += dt;
      const t = D.t, eye = EYE.surv;
      if (K) {
        // lunge: from 1.8 m to 0.45 m, jaw wide, head swelling
        const k = U.easeIn(U.clamp(t / 0.7, 0, 1));
        const fx = (D.kx - P.x) / 1.8, fz = (D.kz - P.z) / 1.8;
        const kx = P.x + fx * U.lerp(1.8, 0.55, k), kz = P.z + fz * U.lerp(1.8, 0.55, k);
        K.rig.group.position.set(kx, 0, kz); K.rig.group.rotation.y = Math.atan2(-fx, -fz) + Math.PI;
        K.rig.head.scale.setScalar(U.lerp(1, 1.7, k));
        const hw = K.rig.head.getWorldPosition(new THREE.Vector3());
        cam.position.set(P.x, eye - (t > 0.85 ? (t - 0.85) * 1.6 : 0), P.z);
        cam.lookAt(hw);
        cam.rotation.z += t > 0.85 ? Math.min(0.6, (t - 0.85) * 1.5) : 0;
        const s = t > 0.75 ? 0.08 : 0.01;
        cam.position.x += U.rand(-s, s); cam.position.y += U.rand(-s, s);
      }
      if (t > 0.75 && !D.crunched) { D.crunched = true; A.crunch(); C.flash(0.9, '#a00'); C.sub('[CRUNCH!]', 2); }
      if (t > 1.05 && !D.black) { D.black = true; C.fade(1, 0); }
      if (t > 3.0) {
        this.deathCam = null;
        if (K) { K.rig.head.scale.setScalar(1); if (K.rig.faceGrin) K.rig.face.material = K.rig.faceGrin; K.rig.group.visible = !K.local; }
        if (this.phase === 'hunt' && [...this.players.values()].some((Q) => Q.role === 'surv' && Q.alive)) { C.fade(0, 0.8); C.hint(this.touchOn() ? 'You were caught. Tap <b>◀ ▶</b> to switch who you watch' : 'You were caught. <b>Click</b> / <b>Space</b> to switch who you watch', 4); }
      }
    }
    updateSpectate(dt) {
      const alive = [...this.players.values()].filter((p) => p.role === 'surv' && p.alive && !p.escaped);
      const cam = this.camera;
      if (!alive.length) { const K = this.killer; if (K) this.chaseCam(K, dt, 3.2); return; }
      const n = alive.length, T = alive[((this.specIdx % n) + n) % n];
      this.chaseCam(T, dt, 2.6);
      const el = $('cwSpec'); el.textContent = 'SPECTATING ' + T.name.toUpperCase(); el.classList.add('show');
      void cam;
    }
    chaseCam(T, dt, dist) {
      const cam = this.camera;
      const fx = Math.sin(T.yaw), fz = -Math.cos(T.yaw);
      let bx = T.x - fx * dist, bz = T.z - fz * dist;
      // don't put the camera inside a wall
      for (let d = dist; d > 0.4; d -= 0.2) { bx = T.x - fx * d; bz = T.z - fz * d; if (this.map.free(bx, bz, 0.15) && this.map.los(T.x, T.z, bx, bz)) break; }
      cam.position.x = U.damp(cam.position.x, bx, 6, dt); cam.position.z = U.damp(cam.position.z, bz, 6, dt); cam.position.y = U.damp(cam.position.y, 2.1, 6, dt);
      cam.lookAt(T.x, 1.4, T.z);
    }

    startEnd(w, by) {
      if (this.phase === 'end') return;
      this.phase = 'end'; this.endT = 0; this.winner = w; this.escLit = false; this.escaper = this.players.get(by) || null;
      this.deathCam = null;
      if (this.vm) this.vm.group.visible = false;
      $('cwWait').classList.remove('show'); $('cwSpec').classList.remove('show'); $('cwPrompt').classList.remove('show');
      this.xrayT = 0;
      const K = this.killer, C = this.ctx;
      if (w === 'k') {
        // the Killer's victory: laughing in the dark Main Hall
        K.rig.group.visible = true; K.spawned = true;
        const hall = this.map.by.hall;
        K.x = hall.x1 - 6.6; K.z = (hall.z0 + hall.z1) / 2; K.yaw = Math.PI / 2; // in front of the stage, facing west, toward the camera
        K.rig.head.scale.setScalar(1); if (K.rig.faceGrin) K.rig.face.material = K.rig.faceGrin;
        K.pose = 'laugh'; K.poseT = 0;
        for (const S of this.players.values()) if (S.role === 'surv' && S.alive) { S.rig.group.visible = false; if (S.beam) S.beam.visible = false; }
        C.fade(1, 0); C.fade(0, 0.9);
        this.setLights(0);
        setTimeout(() => { if (this.phase === 'end') { A.mouseLaugh(new THREE.Vector3(K.x, 2, K.z), 1.3); C.sub('[HA HA HA... NOBODY ESCAPED.]', 5); } }, 600);
      } else {
        A.escape();
        C.sub('[' + (this.escaper ? this.escaper.name : 'A survivor') + ' burst through the EXIT!]', 4);
        C.fade(0, 0);
      }
    }
    updateEnd(dt) {
      this.endT += dt;
      const t = this.endT, cam = this.camera, C = this.ctx;
      if (this.winner === 'k') {
        const K = this.killer;
        const k = U.easeInOut(U.clamp(t / 6, 0, 1));
        cam.position.set(K.x - U.lerp(7.1, 3.0, k), U.lerp(1.35, 1.75, k), K.z + Math.sin(t * 0.4) * 0.15);
        cam.lookAt(K.x, U.lerp(2.0, 2.15, k), K.z);
        this.killGlow.position.set(K.x + 0.9, 2.7, K.z + 0.3); // a red rim from behind
        this.killGlow.intensity = 5 + Math.sin(t * 23) * 2 + (Math.random() < 0.08 ? -4 : 0);
        this.killGlow.distance = 9;
        if (t > 6.8 && !this.endFaded) { this.endFaded = true; C.fade(1, 0.8); }
        if (t > 7.7) this.finish();
      } else {
        // out on the plaza: the doors burst open under the canopy, the survivor sprints out past the camera
        const ed = this.map.exitDoor, E = this.escaper;
        if (!this.escLit) { this.escLit = true; this.introLight.intensity = 22; this.map.setOutsideLights(0.25); }
        cam.position.set(ed.cx + 3.4, 1.55, ed.z1 + 8.5);
        cam.lookAt(ed.cx - 0.4, 2.2, ed.z1);
        if (E) { E.x = ed.cx; E.z = U.lerp(ed.z0 - 2.6, ed.z1 + 6.0, U.clamp(t / 2.4, 0, 1)); E.yaw = Math.PI; E.run = true; E.speed = 6; E.rig.group.visible = true; }
        C.flash(U.clamp((t - 1.4) / 1.4, 0, 1), '#fff', true);
        if (t > 3.6) { C.flash(0, '#fff', true); this.finish(); }
      }
    }
    finish() {
      if (this.finished) return; this.finished = true;
      const survs = [...this.players.values()].filter((p) => p.role === 'surv');
      const res = {
        winner: this.winner, localRole: this.local ? this.local.role : 'spectator',
        escaper: this.escaper ? this.escaper.name : '',
        killer: this.killer.isAI ? 'AI ' + KNAME[this.killer.kind] : this.killer.name + ' (' + KNAME[this.killer.kind] + ')',
        survivors: survs.map((p) => ({ name: p.name, state: p.escaped || (this.winner === 's' && p.alive) ? 'escaped' : p.alive ? (this.winner === 'k' ? 'trapped' : 'alive') : 'caught' })),
        time: CFG.ROUND - this.timeLeft,
      };
      this.hud(false);
      this.ctx.onEnd(res);
    }

    /* ======================= HOST: rules, AI, snapshots ======================= */
    hostUpdate(dt) {
      if (this.phase === 'prep') {
        this.prepLeft -= dt;
        if (this.prepLeft <= 0) this.toHunt();
      }
      if (this.phase === 'prep' || this.phase === 'hunt') {
        this.timeLeft -= dt;
        const K = this.killer;
        // trip wires
        if (K.spawned && K.stunT <= 0) {
          for (const w of this.wires.values()) {
            if (segDist(K.x, K.z, w.x1, w.z1, w.x2, w.z2) < 0.42) { this.emit({ k: 'snap', o: w.o, x: r2(K.x), z: r2(K.z) }); break; }
          }
        }
        // escape: a survivor runs out through the open EXIT
        for (const S of this.players.values()) {
          if (S.role === 'surv' && S.alive && (this.map.roomAt(S.x, S.z) || {}).type === 'porch' && this.map.dyn[this.map.exitDoor.id].state === 'open') { this.emit({ k: 'end', w: 's', by: S.slot }); return; }
        }
        const left = [...this.players.values()].filter((p) => p.role === 'surv' && p.alive);
        // everyone's caught: let the last bite play out before the victory cutscene
        this.allCaughtT = left.length ? 0 : (this.allCaughtT || 0) + dt;
        if (this.allCaughtT > 3.2) { this.emit({ k: 'end', w: 'k', by: K.slot }); return; }
        if (this.timeLeft <= 0) { this.emit({ k: 'end', w: 'k', by: K.slot }); return; }
      }
      if (this.ai) this.updateAI(dt);
      if (this.ctx.net === 'host') {
        this.snapT -= dt;
        if (this.snapT <= 0) { this.snapT = 1 / 15; this.sendSnap(); }
      }
    }
    sendSnap() {
      const p = [];
      for (const P of this.players.values()) {
        const f = (P.flash ? 1 : 0) | (P.run ? 2 : 0) | (P.speed > 0.3 ? 4 : 0) | (P.alive ? 8 : 0) | (P.spawned ? 16 : 0);
        p.push([P.slot, r2(P.x), r2(P.z), r2(P.yaw), r2(P.pitch), f, Math.round(P.stunT * 10), Math.round(P.abilT)]);
      }
      this.ctx.broadcast({ t: 'cw', k: 's', ph: this.phase, tl: Math.round(this.timeLeft * 10) / 10, pl: Math.round(this.prepLeft * 10) / 10, p });
    }
    applySnap(s) {
      if (this.isAuth) return;
      this.timeLeft = num(s.tl, this.timeLeft); this.prepLeft = num(s.pl, this.prepLeft);
      if (s.ph === 'prep' && this.phase === 'intro') this.toPrep(true);
      if (s.ph === 'hunt' && (this.phase === 'intro' || this.phase === 'prep')) { if (this.phase === 'intro') this.toPrep(true); this.toHunt(true); }
      if (!Array.isArray(s.p)) return;
      for (const e of s.p) {
        if (!Array.isArray(e)) continue;
        const P = this.players.get(e[0] | 0); if (!P) continue;
        if (P.local) { P.stunT = Math.max(P.role === 'killer' ? 0 : P.stunT, 0); continue; }
        P.tx = num(e[1], P.tx); P.tz = num(e[2], P.tz); P.tyaw = num(e[3], P.tyaw); P.tpitch = num(e[4], P.tpitch);
        const f = e[5] | 0;
        P.flash = !!(f & 1); P.run = !!(f & 2); P.netMoving = !!(f & 4);
        if (P.role === 'killer') { P.stunT = num(e[6]) / 10; if ((f & 16) && !P.spawned) this.spawnKiller(); }
      }
    }
    sendPose() {
      const P = this.local; if (!P) return;
      this.ctx.send({ t: 'cw', k: 'p', x: r2(P.x), z: r2(P.z), yaw: r2(P.yaw), pitch: r2(P.pitch), f: (P.flash ? 1 : 0) | (P.run ? 2 : 0) | (P.speed > 0.3 ? 4 : 0) });
    }

    /** The AI killer: patrol rooms, chase what it sees or hears, scream when it loses you. */
    updateAI(dt) {
      const K = this.killer, B = this.ai, map = this.map;
      if (!K.spawned || this.phase !== 'hunt') return;
      if (K.stunT > 0 || K.freezeT > 0) { K.speed = 0; K.run = false; return; }
      B.repath -= dt; B.screamWant -= dt;
      // perception
      const fx = Math.sin(K.yaw), fz = -Math.cos(K.yaw);
      let seen = null, sd = 1e9;
      for (const S of this.players.values()) {
        if (S.role !== 'surv' || !S.alive || S.ventT > 0) continue;
        const dx = S.x - K.x, dz = S.z - K.z, d = Math.hypot(dx, dz);
        const range = S.flash ? 30 : 17;
        const inFront = d < 5 || (dx * fx + dz * fz) / d > -0.1;
        let sees = d < range && inFront && map.los(K.x, K.z, S.x, S.z);
        const heard = S.run && S.speed > 3 && d < 13;
        if (this.xrayT > 0 && d < 60) sees = true;                  // its own scream reveals everyone
        if ((sees || heard) && d < sd) { seen = S; sd = d; }
      }
      if (seen) {
        B.target = seen.slot; B.last = [seen.x, seen.z]; B.state = 'chase'; B.lostT = 0;
      } else if (B.state === 'chase') { B.state = 'search'; B.searchT = 0; }
      // goal
      let gx, gz, direct = false;
      if (B.state === 'chase') {
        const S = this.players.get(B.target);
        gx = B.last[0]; gz = B.last[1];
        if (S && S.alive && sd < 30 && map.clearLine(K.x, K.z, S.x, S.z, 0.3)) { direct = true; gx = S.x; gz = S.z; }
        if (S && S.alive && !(S.ventT > 0) && sd < CFG.AI_REACH && map.los(K.x, K.z, S.x, S.z)) { K.atkT = CFG.ATK_CD; this.emit({ k: 'atk', by: K.slot }); this.hostCatch(S, K); B.state = 'patrol'; B.path = null; return; }
      } else if (B.state === 'search') {
        B.searchT += dt;
        if (B.last) { gx = B.last[0]; gz = B.last[1]; }
        if (B.searchT > 5) {
          B.state = 'patrol'; B.path = null;
          if (K.abilT <= 0 && Math.random() < 0.7) this.hostReq(K.slot, { k: 'scream' });
        }
      }
      if (B.state === 'patrol') {
        if (!B.path || B.pathI >= B.path.length) {
          // wander: prefer rooms near survivors, the item rooms, or the Office
          const alive = [...this.players.values()].filter((p) => p.role === 'surv' && p.alive);
          let room;
          if (alive.length && Math.random() < 0.45) { const S = U.pick(alive); room = map.roomAt(S.x + U.rand(-8, 8), S.z + U.rand(-8, 8)) || map.roomAt(S.x, S.z); }
          if (!room) room = U.pick(map.rooms.filter((r) => r.type !== 'porch'));
          const [x, z] = map.randomFree(room, 0.4);
          B.path = map.path(K.x, K.z, x, z); B.pathI = 1;
          if (!B.path) { B.path = null; return; }
        }
      }
      // steering
      let tx, tz;
      if (direct) { tx = gx; tz = gz; B.path = null; }
      else {
        if ((B.state === 'chase' || B.state === 'search') && (B.repath <= 0 || !B.path) && gx !== undefined) {
          B.repath = 0.6; B.path = map.path(K.x, K.z, gx, gz); B.pathI = 1;
        }
        if (B.path && B.pathI < B.path.length) {
          [tx, tz] = B.path[B.pathI];
          if (Math.hypot(tx - K.x, tz - K.z) < 0.5) { B.pathI++; if (B.pathI < B.path.length) [tx, tz] = B.path[B.pathI]; }
        }
      }
      if (tx === undefined) { K.speed = 0; K.run = false; if (B.state === 'search') K.yaw += dt * 1.5; return; }
      const dx = tx - K.x, dz = tz - K.z, d = Math.hypot(dx, dz);
      const want = Math.atan2(dx, -dz);
      K.yaw = U.dampAngle(K.yaw, want, 8, dt);
      const run = B.state === 'chase' && sd < 15 && !K.exhausted && K.stam > 0.3;
      const T = CFG.KILL;
      this.stamina(K, run, dt, T);
      const sp = (run ? T.sprint : T.walk) * (map.inCurtain(K.x, K.z) ? 0.6 : 1) * (B.state === 'patrol' ? 0.85 : 1);
      const step = Math.min(d, sp * dt);
      const ox = K.x, oz = K.z;
      [K.x, K.z] = map.move(K.x, K.z, (dx / d) * step, (dz / d) * step, CFG.RADIUS);
      const moved = Math.hypot(K.x - ox, K.z - oz);
      K.speed = moved / Math.max(dt, 1e-4); K.run = run;
      // curtains in the way? pull them open
      if (map.inCurtain(K.x + (dx / d) * 0.8, K.z + (dz / d) * 0.8) && Math.random() < dt * 0.6) this.hostReq(K.slot, { k: 'curt' });
      // stuck? pick something else
      B.stuck = moved < step * 0.3 ? B.stuck + dt : 0;
      if (B.stuck > 1.2) { B.stuck = 0; B.path = null; if (B.state !== 'chase') B.state = 'patrol'; }
    }

    stamina(P, running, dt, T) {
      if (running) {
        P.stam -= dt; P.regenT = CFG.REGEN_DELAY;
        if (P.stam <= 0) { P.stam = 0; P.exhausted = true; P.regenT = CFG.EXHAUST_DELAY; }
      } else {
        if (P.regenT > 0) P.regenT -= dt; else P.stam = Math.min(P.stamMax, P.stam + T.regen * dt);
        if (P.exhausted && P.stam > P.stamMax * 0.3) P.exhausted = false;
      }
    }

    /* ======================= PER-FRAME ======================= */
    update(dt, inp) {
      if (!this.active) return;
      this.time += dt; this.phaseT += dt;
      const P = this.local;
      if (this.phase === 'intro') this.updateIntro(dt);
      // timers on everyone
      for (const Q of this.players.values()) {
        Q.stunT = Math.max(0, Q.stunT - dt); Q.freezeT = Math.max(0, Q.freezeT - dt); Q.atkT = Math.max(0, Q.atkT - dt); Q.abilT = Math.max(0, Q.abilT - dt);
        Q.poseT += dt;
        if (Q.ventT > 0) {
          Q.ventT -= dt;
          if (Q.ventT <= 0) {
            Q.ventT = 0;
            const o = Q.ventTo && this.map.ventExit(Q.ventTo); Q.ventTo = null;
            // you set your own position (the network follows); the host also places the AI-less copies right away
            if (o && (Q.local || this.isAuth)) { Q.x = Q.tx = o.x; Q.z = Q.tz = o.z; Q.yaw = Q.tyaw = o.yaw; Q.pitch = 0; }
            if (Q.local) { this.ctx.fade(0, 0.45); A.ventCrawl(new THREE.Vector3(Q.x, 0.4, Q.z), 0.4); }
          }
        }
        if (Q.pose === 'attack' && Q.poseT > 0.55) Q.pose = null;
        if (Q.pose === 'scream' && Q.poseT > 1.6) Q.pose = null;
      }
      // the local player
      if (P && this.controllable(P)) this.moveLocal(dt, inp);
      else if (P) { P.speed = 0; P.run = false; if (P.role !== 'killer' || this.phase !== 'hunt') this.stamina(P, false, dt, P.role === 'killer' ? CFG.KILL : CFG.SURV); }
      // remote players: smooth toward their latest pose
      for (const Q of this.players.values()) {
        if (Q.local || (Q.isAI && this.isAuth) || this.phase === 'intro' || this.phase === 'end') continue;
        if (!Q.alive) continue;
        const ox = Q.x, oz = Q.z;
        const far = Math.hypot(Q.tx - Q.x, Q.tz - Q.z) > 4;
        Q.x = far ? Q.tx : U.damp(Q.x, Q.tx, 12, dt); Q.z = far ? Q.tz : U.damp(Q.z, Q.tz, 12, dt);
        Q.yaw = U.dampAngle(Q.yaw, Q.tyaw, 14, dt); Q.pitch = U.damp(Q.pitch, Q.tpitch, 14, dt);
        const sp = Math.hypot(Q.x - ox, Q.z - oz) / Math.max(dt, 1e-4);
        Q.speed = U.damp(Q.speed, Q.netMoving ? Math.max(sp, Q.run ? 6 : 3.6) : sp, 10, dt);
      }
      if (this.isAuth && this.phase !== 'intro' && this.phase !== 'end') this.hostUpdate(dt);
      if (this.ctx.net === 'client' && P && (this.phase === 'prep' || this.phase === 'hunt')) {
        this.poseT -= dt; if (this.poseT <= 0) { this.poseT = 1 / 20; this.sendPose(); }
      }
      if (!this.isAuth && this.phase === 'prep') this.prepLeft = Math.max(0, this.prepLeft - dt);
      if (!this.isAuth && (this.phase === 'prep' || this.phase === 'hunt')) this.timeLeft = Math.max(0, this.timeLeft - dt);
      this.map.update(dt, this.time);
      this.updateRigs(dt);
      this.updateItems(dt);
      this.updateFx(dt);
      this.updateLights(dt);
      // camera
      if (this.phase === 'intro') { /* cutscene drives it */ }
      else if (this.phase === 'end') this.updateEnd(dt);
      else if (this.deathCam) this.updateDeathCam(dt);
      else if (this.spectating()) this.updateSpectate(dt);
      else if (P && P.role === 'killer' && !P.spawned) this.waitCam(dt);
      else if (P) this.fpCam(dt);
      this.updateAudio(dt);
      this.updateHud(dt);
    }

    moveLocal(dt, inp) {
      const P = this.local, k = inp.keys;
      const sens = 0.0022 * U.settings.sensitivity;
      const frozen = P.stunT > 0 || P.freezeT > 0;
      if (!frozen) { P.yaw += inp.dx * sens; P.pitch = U.clamp(P.pitch - inp.dy * sens, -1.35, 1.35); }
      let mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      let mz = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      const tm = inp.touch;   // the touch joystick: analogue, so a light push walks slowly
      if (tm && !mx && !mz && (tm.x || tm.y)) { mx = tm.x; mz = tm.y; }
      this.touchUI = !!tm;
      const T = P.role === 'killer' ? CFG.KILL : CFG.SURV;
      const fx = Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = Math.sin(P.yaw);
      let vx = fx * mz + rx * mx, vz = fz * mz + rz * mx;
      const l = Math.hypot(vx, vz); if (l > 1) { vx /= l; vz /= l; }
      const moving = l > 0 && !frozen;
      const running = moving && (k.has('ShiftLeft') || k.has('ShiftRight') || (tm && tm.sprint)) && !P.exhausted && P.stam > 0 && mz >= -0.2;
      this.stamina(P, running, dt, T);
      let sp = frozen ? 0 : running ? T.sprint : T.walk;
      if (this.map.inCurtain(P.x, P.z)) sp *= 0.6;
      if (mz < 0 && Math.abs(mx) < 0.3) sp *= 0.8;                    // backpedalling is slower
      P.vx = U.damp(P.vx, moving ? vx * sp : 0, 14, dt); P.vz = U.damp(P.vz, moving ? vz * sp : 0, 14, dt);
      const ox = P.x, oz = P.z;
      [P.x, P.z] = this.map.move(P.x, P.z, P.vx * dt, P.vz * dt, CFG.RADIUS);
      P.speed = Math.hypot(P.x - ox, P.z - oz) / Math.max(dt, 1e-4);
      P.run = running && P.speed > 3;
      // interaction prompt
      this.promptT = (this.promptT || 0) - dt;
      if (this.promptT <= 0) {
        this.promptT = 0.12;
        const t = this.findInteract(), el = $('cwPrompt');
        this.canUse = !!(t && t.ok);
        if (t) { el.textContent = (t.ok && !this.touchUI ? 'E — ' : '') + t.text; el.classList.toggle('no', !t.ok); el.classList.add('show'); } else el.classList.remove('show');
      }
    }

    fpCam(dt) {
      const P = this.local, cam = this.camera;
      const eye = P.role === 'killer' ? EYE[P.kind] : EYE.surv;
      this.bob = (this.bob || 0) + dt * (P.speed > 0.3 ? (P.run ? 13 : 9) : 0);
      const ba = P.speed > 0.3 ? (P.run ? 0.06 : 0.035) : 0;
      let sh = (this.shake || 0) * 0.05;
      if (P.stunT > 0) sh += 0.02;
      this.shake = Math.max(0, (this.shake || 0) - dt * 1.2);
      cam.position.set(P.x + U.rand(-sh, sh), eye + Math.abs(Math.sin(this.bob)) * ba + U.rand(-sh, sh) - (P.stunT > 0 ? 0.25 : 0), P.z);
      cam.rotation.set(P.pitch + (P.stunT > 0 ? Math.sin(this.time * 3) * 0.12 : 0), -P.yaw, (P.stunT > 0 ? Math.sin(this.time * 2.2) * 0.2 : 0) + Math.sin(this.bob * 0.5) * ba * 0.3);
      const fov = 72 + (P.run ? 7 : 0);
      if (Math.abs(cam.fov - fov) > 0.1) { cam.fov = U.damp(cam.fov, fov, 6, dt); cam.updateProjectionMatrix(); }
      // view-model sway
      if (this.vm) {
        this.vm.group.visible = true;
        const g = this.vm.group, s = Math.sin(this.bob) * ba * 0.6;
        g.position.set(s * 0.5, -Math.abs(s) * 0.5 - (P.stunT > 0 ? 0.15 : 0), 0);
        if (this.vm.arms) {
          const atk = P.atkT > CFG.ATK_CD - 0.35 ? Math.sin(((CFG.ATK_CD - P.atkT) / 0.35) * Math.PI) : 0;
          this.vm.arms.forEach((a, i) => { a.position.z = -0.2 - atk * 0.35; a.rotation.x = Math.sin(this.time * 1.3 + i) * 0.03 + atk * 0.4; a.position.y = -0.42 + Math.sin(this.bob + i * Math.PI) * ba; });
        }
        if (this.vm.lens) this.vm.lens.visible = P.flash;
        this.vmKey.intensity = P.flash ? 2.2 : 0.4;
      }
    }
    waitCam(dt) {
      // the Killer, waiting at the North T-junction: a slow look down the dark spine
      const cam = this.camera;
      cam.position.set(KSPAWN.x, 2.1, KSPAWN.z - 1);
      cam.rotation.set(-0.05 + Math.sin(this.time * 0.3) * 0.03, Math.PI + Math.sin(this.time * 0.2) * 0.25, 0);
      if (this.vm) this.vm.group.visible = false;
      void dt;
    }

    updateRigs(dt) {
      const show = (Q) => !Q.hideRig && Q.alive && !(Q.ventT > 0) && (Q.role !== 'killer' || Q.spawned) && !(Q.local && this.phase !== 'intro' && this.phase !== 'end' && !this.deathCam) && !Q.escaped;
      for (const Q of this.players.values()) {
        const rig = Q.rig;
        if (this.deathCam && Q === this.deathCam.K) { LA.SchoolChars.animate(rig, dt, { speed: 0, pose: Q.pose || 'attack', poseT: Q.poseT }); continue; }
        rig.group.visible = show(Q) || (this.phase === 'end' && (Q === this.killer ? this.winner === 'k' : Q === this.escaper));
        if (!rig.group.visible) { if (Q.beam) Q.beam.visible = false; continue; }
        rig.group.position.set(Q.x, 0, Q.z);
        rig.group.rotation.y = -Q.yaw;
        let pose = Q.pose;
        if (Q.role === 'killer' && Q.stunT > 0) pose = 'stunned';
        LA.SchoolChars.animate(rig, dt, { speed: Q.speed, run: Q.run, pose, poseT: Q.poseT, look: 0 });
        // clone glitch flicker
        if (Q.role === 'killer' && Q.kind === 'clone' && Math.random() < dt * 0.6) { rig.group.position.x += U.rand(-0.15, 0.15); rig.group.visible = Math.random() > 0.3; }
        // name tags: only Survivors see Survivors' names
        if (Q.tag) {
          const me = this.local;
          const vis = me && me.role === 'surv' && !Q.local && (Math.hypot(Q.x - this.camera.position.x, Q.z - this.camera.position.z) < 7 || this.xrayT > 0) || (this.phase === 'intro' && (this.phaseT < 3 || this.phaseT > 6.2));
          Q.tag.visible = !!vis;
        }
        // friends' torch beams
        if (Q.beam) {
          const on = Q.flash && !Q.local && this.phase !== 'intro' && this.phase !== 'end';
          Q.beam.visible = on;
          if (on) { Q.beam.position.set(Q.x + Math.cos(Q.yaw) * 0.25, 1.35, Q.z + Math.sin(Q.yaw) * 0.25); Q.beam.rotation.set(Q.pitch, -Q.yaw, 0, 'YXZ'); }
        }
      }
      // corpses and x-ray
      const xr = this.xrayT > 0;
      this.xrayT = Math.max(0, this.xrayT - dt);
      for (const Q of this.players.values()) LA.SchoolChars.setXray(Q.rig, xr && Q.rig.group.visible, 0.35 + Math.sin(this.time * 18) * 0.2);
    }
    updateItems(dt) {
      for (const it of this.items) {
        const m = it.mesh;
        m.visible = it.holder === -1;
        if (!m.visible) continue;
        m.position.set(it.x, 0.32 + Math.sin(this.time * 2 + it.id) * 0.06, it.z);
        m.userData.inner.rotation.y += dt * 1.6;
        m.userData.halo.material.opacity = 0.4 + Math.sin(this.time * 3 + it.id) * 0.15;
      }
    }
    updateFx(dt) {
      for (let i = this.fx.length - 1; i >= 0; i--) {
        const f = this.fx[i]; f.t += dt;
        const p = f.obj.geometry.attributes.position;
        for (let k = 0; k < f.vel.length; k++) {
          const v = f.vel[k]; v[1] -= 9 * dt;
          p.setXYZ(k, p.getX(k) + v[0] * dt, Math.max(0.02, p.getY(k) + v[1] * dt), p.getZ(k) + v[2] * dt);
        }
        p.needsUpdate = true;
        f.obj.material.opacity = 1 - f.t / 1.6;
        if (f.t > 1.6) { this.dyn.remove(f.obj); this.fx.splice(i, 1); }
      }
    }
    updateLights(dt) {
      const P = this.local, cam = this.camera;
      // torches: slot 0 = mine, then the nearest friends with theirs on
      const spots = this.spots;
      let si = 0;
      const aim = (s, x, y, z, yaw, pitch) => {
        s.position.set(x, y, z);
        s.target.position.set(x + Math.sin(yaw) * Math.cos(pitch) * 5, y + Math.sin(pitch) * 5, z - Math.cos(yaw) * Math.cos(pitch) * 5);
      };
      const inPlay = this.phase === 'prep' || this.phase === 'hunt';
      if (P && P.role === 'surv' && P.alive && inPlay && P.flash && !this.deathCam) {
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
        spots[0].position.copy(cam.position).addScaledVector(fwd, 0.3); spots[0].position.y -= 0.18;
        spots[0].target.position.copy(cam.position).addScaledVector(fwd, 5);
        // like a real torch on a white wall: ease off when the beam hits something close, so it never blows out
        const fx = Math.sin(P.yaw), fz = -Math.cos(P.yaw);
        let near = this.map.castView(cam.position.x, cam.position.z, fx, fz, 5);
        if (P.pitch < -0.08) {
          // where the beam meets the floor — 10 m further down if that's through the Sports Hall windows
          let hd = (cam.position.y - 0.1) / Math.tan(-P.pitch);
          if (this.map.inPit(cam.position.x + fx * hd, cam.position.z + fz * hd)) hd = (cam.position.y - LA.SchoolMap.SPORT_Y) / Math.tan(-P.pitch);
          near = Math.min(near, hd);
          // aimed low at a window: the beam lands on the wall under the glass, not beyond it
          const g = this.map.viewGlass;
          if (g < 5 && cam.position.y - g * Math.tan(Math.min(1.4, 0.3 - P.pitch)) < 1.0) near = Math.min(near, g / Math.cos(P.pitch));   // lower edge of the beam
        }
        for (const Q of this.players.values()) {   // …and when it lands on someone's face
          if (Q === P || !Q.alive || (Q.role === 'killer' && !Q.spawned)) continue;
          const dx = Q.x - cam.position.x, dz = Q.z - cam.position.z, d = Math.hypot(dx, dz);
          if (d > 6) continue;
          const da = Math.atan2(dx, -dz) - P.yaw;
          if (Math.abs(Math.atan2(Math.sin(da), Math.cos(da))) < 0.45) near = Math.min(near, Math.max(0, d - 0.3));
        }
        this.torchK = U.damp(this.torchK || 1, U.clamp(Math.pow((near + 0.5) / 5.5, 1.5), 0.15, 1), 10, dt);
        spots[0].intensity = 26 * this.torchK; si = 1;
      }
      if (this.phase === 'end' && this.winner === 'k' && this.killer) {
        // a cold, low key light so the victory laugh reads as the Killer, not just a red shape
        const K = this.killer;
        spots[0].position.set(cam.position.x + 0.4, 0.9, cam.position.z + 0.8);
        spots[0].target.position.set(K.x, 1.9, K.z);
        spots[0].intensity = 7 + Math.sin(this.time * 17) * 0.8; si = 1;
      }
      const others = [...this.players.values()].filter((Q) => Q.role === 'surv' && Q.alive && !Q.local && Q.flash && inPlay)
        .sort((a, b) => Math.hypot(a.x - cam.position.x, a.z - cam.position.z) - Math.hypot(b.x - cam.position.x, b.z - cam.position.z));
      for (const Q of others) {
        if (si >= 4) break;
        aim(spots[si], Q.x + Math.cos(Q.yaw) * 0.25, 1.4, Q.z + Math.sin(Q.yaw) * 0.25, Q.yaw, Q.pitch);
        spots[si].intensity = 22; si++;
      }
      for (; si < 4; si++) spots[si].intensity = 0;
      // the killer's faint red glow (so you can *just* spot it lurking)
      const K = this.killer;
      if (this.phase !== 'end' && K) {
        const on = K.spawned && K.alive && (!K.local || this.phase === 'intro');
        this.killGlow.distance = 7;
        this.killGlow.intensity = on ? (K.local ? 0.6 : 1.5) * (0.8 + Math.sin(this.time * 7) * 0.1 + (Math.random() < 0.03 ? -0.6 : 0)) : 0;
        if (K.local && on) this.killGlow.intensity = 0.5;
        this.killGlow.position.set(K.x, 1.5, K.z);
        if (K.local && K.spawned) { this.killGlow.intensity = 1.2; this.killGlow.position.copy(cam.position); this.killGlow.distance = 6; }
      }
      // the EXIT sign: a very dim red glow that flickers like a dying tube
      if (!this.exitOpen) {
        const fl = Math.random() < 0.04 ? 0.15 : 0.85 + Math.sin(this.time * 2.3) * 0.15;
        this.exitLight.intensity = 0.55 * fl;
        this.map.mats.exitSign.color.setScalar(0.42 * fl);
      } else this.map.mats.exitSign.color.setScalar(1);
    }

    updateAudio(dt) {
      if (!A.ready) return;
      const cam = this.camera;
      A.setListener(cam.getWorldPosition(new THREE.Vector3()), cam.getWorldDirection(new THREE.Vector3()), cam.up);
      // footsteps
      for (const Q of this.players.values()) {
        if (!Q.alive || (Q.role === 'killer' && !Q.spawned) || Q.speed < 0.4 || this.phase === 'intro') continue;
        const prev = Q.stepPh;
        Q.stepPh += dt * (Q.run ? 3.3 : 2.1) * (Q.role === 'killer' && Q.kind === 'clone' ? 0.9 : 1);
        if (Math.floor(Q.stepPh) !== Math.floor(prev)) {
          const pos = new THREE.Vector3(Q.x, 0.2, Q.z);
          if (Q.role === 'killer') { A.step(pos, Q.run ? 1.8 : 1.1, 1); if (Q.local) continue; }
          else A.step(pos, Q.local ? 0.12 : 0.45, 0);
        }
      }
      // tension: heartbeat + proximity subtitles for Survivors
      const P = this.local, K = this.killer;
      let fear = 0;
      if (P && P.role === 'surv' && P.alive && K && K.spawned && this.phase === 'hunt') {
        const d = Math.hypot(K.x - P.x, K.z - P.z);
        fear = U.clamp(1 - d / 20, 0, 1);
        const cd = (k, s) => { if ((this.subCd[k] || 0) > this.time) return false; this.subCd[k] = this.time + s; return true; };
        if (d < 18 && K.speed > 0.5 && K.stunT <= 0) {
          if (K.run) { if (cd('run', 6)) this.ctx.sub('[Heavy sprinting footsteps closing in!]', 3); }
          else if (cd('walk', 9)) this.ctx.sub('[Uncanny footsteps echoing in the corridor...]', 3.4);
        }
        this.buzzT -= dt;
        if (d < 10 && this.buzzT <= 0) {
          this.buzzT = U.rand(4, 7);
          if (K.kind === 'clone') A.glitchBuzz(new THREE.Vector3(K.x, 1.8, K.z), 1); else if (K.kind === 'tree') A.barkCrack(new THREE.Vector3(K.x, 1.8, K.z), 0.6); else A.grumble(new THREE.Vector3(K.x, 1.5, K.z));
          if (cd('buzz', 6)) this.ctx.sub(NEAR[K.kind], 3);
        }
      }
      A.updateBody(dt, fear, this.phase === 'hunt' || this.phase === 'prep');
      this.fear = fear;
      A.update(dt);
    }

    updateHud(dt) {
      const P = this.local;
      // timer + phase
      const tl = Math.max(0, this.timeLeft);
      $('cwTimer').textContent = U.fmtTime(Math.ceil(tl));
      $('cwTimer').classList.toggle('low', tl < 30 && this.phase === 'hunt');
      let ph = '';
      if (this.phase === 'prep') {
        const n = Math.max(0, Math.ceil(this.prepLeft));
        ph = KNAME[this.killer.kind].toUpperCase() + ' ARRIVES IN ' + n;
        if (n !== this.lastCd) { this.lastCd = n; if (n <= 5 && n > 0) { A.cdTick(false); this.countText(String(n), 0.9, false); } }
        $('cwWaitCount').textContent = n;
      } else if (this.phase === 'hunt') {
        const alive = [...this.players.values()].filter((p) => p.role === 'surv' && p.alive).length;
        ph = alive + ' SURVIVOR' + (alive === 1 ? '' : 'S') + ' LEFT';
      }
      $('cwPhase').textContent = ph;
      const room = P && this.phase !== 'intro' ? this.map.roomAt(P.x, P.z) : null;
      $('cwLoc').textContent = room ? room.name : '';
      // stamina
      if (P) {
        const f = P.stam / P.stamMax;
        const fill = $('cwStamFill'); fill.style.width = (f * 100).toFixed(1) + '%';
        fill.classList.toggle('ex', P.exhausted);
        // ability
        const cdEl = $('cwAbCd');
        cdEl.textContent = P.abilT > 0 ? Math.ceil(P.abilT) + 's' : 'READY';
        $('cwAbility').classList.toggle('cool', P.abilT > 0);
        $('cwAbility').style.setProperty('--cd', ((P.abilT / CFG.ABILITY_CD) * 100).toFixed(1) + '%');
      }
      if (this.itemsDirty && P) {
        this.itemsDirty = false;
        const slots = $('cwItems').children;
        for (let i = 0; i < 2; i++) {
          const t = P.items[i];
          slots[i].textContent = t ? ITEM[t].name : '';
          slots[i].style.setProperty('--c', t ? ITEM[t].css : 'transparent');
          slots[i].classList.toggle('full', !!t);
        }
        this.teamDirty = true;
      }
      if (this.teamDirty) {
        this.teamDirty = false;
        const ul = $('cwTeam'); ul.innerHTML = '';
        for (const Q of this.players.values()) {
          if (Q.role !== 'surv') continue;
          const li = document.createElement('li');
          li.textContent = Q.name + (Q.items.length ? '  ' + Q.items.map((t) => '■').join('') : '');
          li.className = Q.alive ? 'alive' : 'dead';
          if (Q.items.length) li.style.setProperty('--c', ITEM[Q.items[0]].css);
          ul.appendChild(li);
        }
      }
      const playing = this.phase === 'prep' || this.phase === 'hunt';
      $('cwHud').classList.toggle('playing', playing && !!P && P.alive && !this.deathCam && !(P.role === 'killer' && !P.spawned));
      if (!this.spectating()) $('cwSpec').classList.remove('show');
      if (!playing || !P || !P.alive) $('cwPrompt').classList.remove('show');
      void dt;
    }

    render(renderer) {
      renderer.setClearColor(0x000000);
      renderer.render(this.scene, this.camera);
      const P = this.local;
      if (this.vm && this.vm.group.visible && P && P.alive && (this.phase === 'prep' || this.phase === 'hunt') && !(P.role === 'killer' && !P.spawned)) {
        renderer.autoClear = false; renderer.clearDepth();
        this.vmCam.fov = 62; this.vmCam.updateProjectionMatrix();
        renderer.render(this.vmScene, this.vmCam);
        renderer.autoClear = true;
      }
    }

    /** A player disconnected mid-round. */
    playerLeft(slot) {
      const P = this.players.get(slot); if (!P || !this.active) return;
      if (P.role === 'killer' && this.isAuth) {
        // the AI takes over the killer where it stood
        P.isAI = true; P.name = 'AI ' + KNAME[P.kind]; P.local = false;
        this.ai = { state: P.spawned ? 'patrol' : 'wait', path: null, pathI: 0, repath: 0, target: -1, last: null, searchT: 0, stuck: 0, screamWant: 0 };
        return;
      }
      if (P.role === 'surv') { P.alive = false; this.dyn.remove(P.rig.group); if (P.beam) P.beam.visible = false; this.teamDirty = true; }
    }

    refreshRoleHud() {
      const P = this.local, el = $('cwRole');
      if (!P) { el.textContent = 'SPECTATOR'; return; }
      el.textContent = P.role === 'killer' ? 'KILLER — ' + KNAME[P.kind] : 'SURVIVOR — ' + SNAME[P.kind];
      el.className = P.role;
      $('cwAbName').textContent = P.role === 'killer' ? 'Scream' : 'Zebra Trip Wire';
      $('cwHud').classList.toggle('killer', P.role === 'killer');
      this.itemsDirty = true; this.teamDirty = true;
    }
  }

  function segDist(px, pz, x1, z1, x2, z2) {
    const dx = x2 - x1, dz = z2 - z1, l2 = dx * dx + dz * dz || 1;
    const t = U.clamp(((px - x1) * dx + (pz - z1) * dz) / l2, 0, 1);
    return Math.hypot(px - (x1 + dx * t), pz - (z1 + dz * t));
  }

  School.CFG = CFG; School.AI = AI; School.KNAME = KNAME; School.SNAME = SNAME;
  LA.School = School;
})(window.LA);

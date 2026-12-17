/* =====================================================================
   mouse.js — THE MOUSE. The real-world threat stalking Lord Al.
   A state machine driving six escalating, fair warning cues:
     1. Krampus-style evil laugh down the corridor (spatial audio)
     2. Heavy footsteps + tiny claws approaching (spatial, panned)
     3. Corridor light clicks on (light leaks under the door)
     4. Tail wriggling under the door + feet shadows in the light gap
     5. TV static/flicker + Lord Al's breathing & heartbeat speed up
     6. The door handle slowly jiggles, then RATTLES
   Survive by switching the console OFF (room goes dark & silent): the
   mouse sniffs at the door, then gives up. Leave the telly glowing and
   it bursts in → jumpscare → Black Plague.
   HARDER: after the handle rattles you have only 1.5–2.2 s. Some visits
   are fake-outs (a distant giggle, or footsteps that stop), some are fast
   RUSHES. Switch back on before "[Heavy footsteps fade away...]" and it
   turns round and bursts in instantly.
   Multiplayer: the host runs this state machine; clients run a "puppet"
   copy fed by snapshots + sound events (see netState/applyNet/netSfx).
   ===================================================================== */
(function (LA) {
  'use strict';
  const U = LA.U, T = LA.Tex;
  const R = Math.random;

  const CUES = {
    laugh: '[Sinister Krampus-like laugh echoes down the hall...]',
    fake: '[A faint giggle, far away... or was it just the wind?]',
    fakeStop: '[...the footsteps stop. Silence.]',
    steps: '[Heavy footsteps... and tiny, scrabbling claws]',
    rush: '[Something is RUNNING down the hall!]',
    light: '[Corridor light clicks on]',
    tail: '[Scratching beneath the door]',
    close: '[The telly crackles with static. Your breath quickens.]',
    handle: '[Door handle rattles violently]',
    sniff: '[Sniff... sniff... sniff...]',
    grumble: '[A disappointed grumble at the door...]',
    retreat: '[Heavy footsteps fade away...]',
    turn: '[The footsteps STOP. It heard the telly!]',
  };
  const SFX_OK = new Set(['mouseLaugh', 'footstep', 'scratch', 'lightClick', 'setCorridorBuzz', 'handleJiggle', 'sniff', 'grumble']);
  const r2 = (v) => Math.round(v * 100) / 100;
  const STATES = ['idle', 'fake', 'approach', 'listening', 'retreat', 'burst'];

  class MouseThreat {
    constructor(room) {
      this.room = room;
      this.state = 'idle';
      this.timer = 30;
      this.t = 0;
      this.fear = 0;
      this.difficulty = 0;
      this.hidden = 0; // times successfully hidden
      this.firstTime = true;
      this.fired = {};
      this.tailOut = 0; this.tailAmp = 0.4;
      this.time = 0;
      this.burstT = -1;
      this.puppet = false;  // multiplayer client: driven by the host
      this.netOut = null;
      this.kind = 'normal'; this.speed = 1; this.safe = true;
    }

    build() {
      const s = this.room.scene;
      this.buildTail(s);
      this.buildBigMouse(s);
      // red eye glints peeking through the door gap
      this.peekEyes = new THREE.Group();
      const em = new THREE.MeshBasicMaterial({ color: 0xff1020 });
      for (const z of [-0.84, -0.94]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 6), em); e.position.set(3.026, 0.018, z); this.peekEyes.add(e); }
      this.peekEyes.visible = false; s.add(this.peekEyes);
      // feet blocking the slit of light
      this.feetBlock = new THREE.Group();
      const fm = new THREE.MeshBasicMaterial({ color: 0x050303 });
      for (const z of [-0.7, -1.1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.04, 0.13), fm); f.position.set(3.028, 0.018, z); this.feetBlock.add(f); }
      this.feetBlock.visible = false; s.add(this.feetBlock);
      // audio positions
      this.doorPos = new THREE.Vector3(3.1, 0.4, -0.9);
      this.handlePos = new THREE.Vector3(2.95, 1.03, -1.28);
      this.lampPos = new THREE.Vector3(4.1, 2.8, -0.9);
    }

    /** Segmented tail: each segment is a child of the previous → snake-like wiggle. */
    buildTail(s) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x8a6670, roughness: 0.6 });
      this.tail = new THREE.Group();
      this.tailSegs = [];
      let parent = this.tail;
      const N = 16, L = 0.045;
      for (let i = 0; i < N; i++) {
        const r0 = 0.013 * (1 - i / N) + 0.003, r1 = 0.013 * (1 - (i + 1) / N) + 0.003;
        const g = new THREE.CylinderGeometry(r1, r0, L, 6); g.rotateZ(Math.PI / 2); g.translate(-L / 2, 0, 0);
        const seg = new THREE.Mesh(g, mat);
        if (i > 0) seg.position.x = -L;
        parent.add(seg); this.tailSegs.push(seg); parent = seg;
      }
      this.tail.position.set(3.4, 0.014, -0.95);
      s.add(this.tail);
    }

    /** The oversized, menacing mouse (wearing a tiny Santa hat). Faces +Z in local space. */
    buildBigMouse(s) {
      const fur = new THREE.MeshStandardMaterial({ map: T.fur(), roughness: 1, color: 0x9a9098 });
      const furLight = new THREE.MeshStandardMaterial({ map: T.fur(), roughness: 1, color: 0xc8bcc4 });
      const pink = new THREE.MeshStandardMaterial({ color: 0xd88a9a, roughness: 0.5 });
      const mouthM = new THREE.MeshStandardMaterial({ color: 0x4a0810, roughness: 0.4, emissive: 0x200000 });
      const tooth = new THREE.MeshStandardMaterial({ color: 0xf0e0a0, roughness: 0.3, emissive: 0x4a4030 }); // always readable, even backlit
      const eyeM = new THREE.MeshBasicMaterial({ color: 0xff1a1a });
      const sph = new THREE.SphereGeometry(1, 20, 14);
      const g = new THREE.Group();
      const add = (geo, mat, parent, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
        const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); parent.add(m); return m;
      };
      add(sph, fur, g, 0, 1.0, -0.15, 0.55, 0.7, 0.5);                // body
      const head = new THREE.Group(); head.position.set(0, 1.62, 0.1); g.add(head);
      add(sph, fur, head, 0, 0, 0, 0.34, 0.3, 0.36);
      add(new THREE.ConeGeometry(0.17, 0.36, 16), furLight, head, 0, -0.04, 0.4, 1, 1, 0.9, Math.PI / 2, 0, 0); // snout
      add(sph, pink, head, 0, -0.02, 0.6, 0.06, 0.05, 0.05);           // nose
      for (const sx of [-1, 1]) {
        add(sph, fur, head, sx * 0.27, 0.3, -0.05, 0.2, 0.22, 0.05, 0, sx * 0.3, sx * 0.3);  // ears
        add(sph, pink, head, sx * 0.27, 0.3, -0.02, 0.15, 0.17, 0.03, 0, sx * 0.3, sx * 0.3);
        add(sph, eyeM, head, sx * 0.14, 0.1, 0.27, 0.062, 0.07, 0.05);  // glowing red eyes
        add(sph, new THREE.MeshBasicMaterial({ color: 0xffffff }), head, sx * 0.13, 0.12, 0.31, 0.012, 0.012, 0.012);
        add(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x2a1418 }), head, sx * 0.14, 0.2, 0.26, 0.12, 0.025, 0.03, 0, 0, sx * 0.5); // angry brows
        for (let k = 0; k < 4; k++) { // whiskers
          const w = add(new THREE.CylinderGeometry(0.002, 0.002, 0.5, 3), new THREE.MeshBasicMaterial({ color: 0x111111 }), head, sx * 0.28, -0.03 + k * 0.025, 0.48, 1, 1, 1, 0, 0, sx * (Math.PI / 2 - 0.25 + k * 0.12));
          w.rotation.y = sx * 0.35;
        }
      }
      // buck teeth + jaw
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(1, 1, 1), tooth, head, sx * 0.022, -0.14, 0.52, 0.038, 0.09, 0.02);
      const jaw = new THREE.Group(); jaw.position.set(0, -0.12, 0.2); head.add(jaw);
      add(sph, mouthM, jaw, 0, -0.02, 0.16, 0.13, 0.08, 0.2);
      add(sph, furLight, jaw, 0, -0.07, 0.17, 0.14, 0.05, 0.21);
      for (let k = 0; k < 6; k++) add(new THREE.ConeGeometry(0.012, 0.05, 4), tooth, jaw, -0.075 + k * 0.03, -0.01, 0.3 - Math.abs(k - 2.5) * 0.02);
      // tiny Santa hat. Festive. Menacing.
      add(new THREE.ConeGeometry(0.16, 0.36, 12), new THREE.MeshStandardMaterial({ color: 0xb0101e, roughness: 0.8 }), head, 0.05, 0.4, -0.05, 1, 1, 1, -0.3, 0, -0.35);
      add(new THREE.TorusGeometry(0.15, 0.04, 6, 14), new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 1 }), head, 0.0, 0.24, -0.02, 1, 1, 1, Math.PI / 2 - 0.3, 0, -0.35);
      add(sph, new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 1 }), head, 0.2, 0.52, -0.15, 0.05, 0.05, 0.05);
      // grabby arms with claws
      this.arms = [];
      for (const sx of [-1, 1]) {
        const arm = new THREE.Group(); arm.position.set(sx * 0.4, 1.3, 0.1); g.add(arm);
        add(new THREE.CylinderGeometry(0.05, 0.07, 0.5, 8), fur, arm, 0, 0, 0.22, 1, 1, 1, Math.PI / 2, 0, 0);
        for (let k = 0; k < 3; k++) add(new THREE.ConeGeometry(0.015, 0.09, 4), tooth, arm, (k - 1) * 0.035, 0, 0.52, 1, 1, 1, Math.PI / 2, 0, 0);
        this.arms.push(arm);
      }
      g.position.set(4.3, 0, -0.9); g.rotation.y = -Math.PI / 2; // waiting in the corridor, facing the room
      g.scale.setScalar(1.15);
      s.add(g);
      this.big = g; this.head = head; this.jaw = jaw;
    }

    reset(firstDelay = 32) {
      this.state = 'idle'; this.timer = firstDelay; this.t = 0; this.fear = 0;
      this.fired = {}; this.tailOut = 0; this.hidden = 0; this.burstT = -1;
      this.room.corridor = 0; this.room.door.angle = 0; this.room.door.jiggle = 0; this.room.doorBurst = 0;
      this.room.spillLight.position.set(2.75, 0.12, -0.9); this.room.spillLight.color.setHex(0xffc070);
      this.big.position.set(4.3, 0, -0.9); this.big.rotation.set(0, -Math.PI / 2, 0); this.big.scale.setScalar(1.15);
      this.peekEyes.visible = false; this.feetBlock.visible = false;
      this.lightTarget = 0; this.flickerT = 0;
      this.kind = 'normal'; this.speed = 1; this.safe = true; this.netStatic = 0; this.handleT = -1;
      this.firstTime = true;
      LA.Audio.setCorridorBuzz(false);
    }

    /** Sound + (multiplayer host) forward it to everyone. */
    sfx(name, ...args) {
      const A = LA.Audio;
      if (A[name]) A[name](...args);
      if (this.netOut) this.netOut({ k: 'sfx', n: name, a: args.map((v) => (v && v.isVector3 ? { v: [r2(v.x), r2(v.y), r2(v.z)] } : v)) });
    }

    cue(kind) {
      if (this.fired[kind]) return false;
      this.fired[kind] = true;
      LA.emit('mouse:cue', { kind, text: CUES[kind] });
      if (this.netOut) this.netOut({ k: 'cue', kind });
      return true;
    }

    /** Nothing is coming (used for the Skinwalker's anti-spam rules). */
    get quiet() { return this.state === 'idle'; }

    thresholds() {
      const k = 1 - 0.3 * this.difficulty;
      return { steps: 2.5 * k, light: 7 * k, tail: 9.5 * k, close: 11.5 * k, handle: 13.5 * k };
    }
    /** Seconds between "[Door handle rattles violently]" and the door bursting open. */
    get window() { return U.lerp(2.2, 1.5, this.difficulty); }

    /**
     * ctx: { tvLit: bool, active: bool (game running) }
     */
    update(dt, ctx) {
      this.time += dt;
      if (this.puppet) { if (this.state === 'burst') this.updateBurst(dt); this.animate(dt); return; }
      const room = this.room, th = this.thresholds();
      if (!ctx.active && this.state !== 'burst') { this.animate(dt); return; }
      switch (this.state) {
        case 'idle':
          this.fear = U.damp(this.fear, 0, 1, dt);
          this.timer -= dt;
          if (this.timer <= 0) this.startVisit();
          break;
        case 'fake': {
          // a fake-out: a far-off giggle (maybe a few steps)… then nothing
          this.t += dt;
          if (this.kind === 'fakeSteps' && this.t > 1.8 && this.t < 4.2) {
            if (this.cue('steps')) { /* subtitle only */ }
            this.stepT -= dt;
            if (this.stepT <= 0) { this.sfx('footstep', new THREE.Vector3(4.0, 0.2, U.lerp(-8, -5.5, (this.t - 1.8) / 2.4)), 0.45); this.stepT = 0.85; }
          }
          this.fear = U.damp(this.fear, this.kind === 'fakeSteps' && this.t > 1.8 ? 0.3 : 0.1, 2, dt);
          const end = this.kind === 'fakeSteps' ? 5.2 : 3.2;
          if (this.t > end) {
            if (this.kind === 'fakeSteps') this.cue('fakeStop');
            this.state = 'idle'; this.timer = U.rand(9, 16);
          }
          break;
        }
        case 'approach': {
          const rate = this.speed * (ctx.tvLit ? 1 : 1.6);
          if (this.handleT < 0) this.t += dt * rate;
          const t = this.t;
          if (this.cue('laugh')) {
            this.sfx('mouseLaugh', new THREE.Vector3(4.2, 1.2, -7), 0.75);
            if (this.firstTime) LA.emit('hint', 'first');
          }
          if (t > th.steps) {
            this.cue(this.kind === 'rush' ? 'rush' : 'steps');
            this.stepT -= dt;
            if (this.stepT <= 0 && t < th.tail + 0.5) {
              const k = U.clamp((t - th.steps) / (th.tail - th.steps), 0, 1);
              const pos = new THREE.Vector3(4.0, 0.2, U.lerp(-7, -1.0, k));
              this.sfx('footstep', pos, 0.5 + k * 0.8);
              if (R() < 0.35) this.sfx('scratch', pos, 0.4);
              this.stepT = U.lerp(0.95, 0.55, k) / this.speed;
            }
          }
          if (t > th.light && this.cue('light')) { this.sfx('lightClick', this.lampPos); this.lightTarget = 1; this.flickerT = 0.6; this.sfx('setCorridorBuzz', true, this.lampPos); }
          if (t > th.tail) {
            if (this.cue('tail')) this.sfx('scratch', this.doorPos, 1.2);
            this.tailOut = Math.min(1, this.tailOut + dt * 0.8);
            this.feetBlock.visible = true;
            if (!ctx.tvLit) { this.enterListening(); break; }
            if (R() < dt * 0.6) this.sfx('scratch', this.doorPos, 0.6);
          }
          if (t > th.close) this.cue('close');
          if (t > th.handle) {
            if (this.handleT < 0) { this.handleT = 0; this.cue('handle'); this.sfx('handleJiggle', this.handlePos, this.window); }
            this.handleT += dt;
            room.door.jiggle = U.clamp(0.4 + this.handleT / this.window, 0.4, 1);
            if (this.handleT >= this.window && ctx.tvLit) { this.startBurst(); break; }
          }
          this.fear = this.handleT >= 0 ? 1 : U.clamp(t / th.handle, 0, 0.95);
          break;
        }
        case 'listening': {
          this.listenT -= dt;
          this.sniffT -= dt;
          room.door.jiggle = U.damp(room.door.jiggle, 0, 6, dt);
          if (this.sniffT <= 0) { this.sfx('sniff', this.doorPos); this.sniffT = U.rand(1.3, 2.0); this.cue('sniff'); }
          this.peekEyes.visible = Math.sin(this.time * 1.3) > -0.6;
          this.fear = U.damp(this.fear, 0.85, 2, dt);
          // the telly came back on while it was RIGHT THERE: no second chances
          if (ctx.tvLit) { this.cue('turn'); this.startBurst(); }
          else if (this.listenT <= 0) this.startRetreat();
          break;
        }
        case 'retreat':
          this.retreatT += dt;
          this.tailOut = Math.max(0, this.tailOut - dt * 1.2);
          room.door.jiggle = 0;
          this.fear = U.damp(this.fear, this.safe ? 0 : 0.5, 1.2, dt);
          this.stepT -= dt;
          if (this.stepT <= 0 && this.retreatT < 2.8) { this.sfx('footstep', new THREE.Vector3(4.0, 0.2, -1.5 - this.retreatT * 2.2), 0.7 - this.retreatT * 0.18); this.stepT = 0.62; }
          if (this.retreatT > 0.8) this.feetBlock.visible = false;
          if (this.retreatT > 2.2 && this.lightTarget > 0) { this.lightTarget = 0; this.sfx('lightClick', this.lampPos); this.sfx('setCorridorBuzz', false); }
          if (!this.safe && this.retreatT > 2.9) {
            // NOW it's safe to reboot the console
            this.safe = true; this.hidden++; this.firstTime = false;
            this.cue('retreat');
            LA.emit('mouse:retreat', { hidden: this.hidden });
          }
          if (!this.safe && ctx.tvLit) { this.cue('turn'); this.startBurst(); break; }  // too early!
          if (this.retreatT > 3.4) {
            this.state = 'idle';
            this.timer = U.rand(22, 36) * (1 - 0.45 * this.difficulty);
          }
          break;
        case 'burst':
          this.updateBurst(dt);
          break;
      }
      this.animate(dt);
    }

    /** Decide what this visit is: the real thing, a fast rush, or a fake-out. */
    startVisit() {
      this.t = 0; this.fired = {}; this.stepT = 0; this.handleT = -1; this.speed = 1;
      const r = R();
      if (!this.firstTime && r < 0.22) {
        this.state = 'fake'; this.kind = R() < 0.5 ? 'fake' : 'fakeSteps'; this.stepT = 0;
        this.cue('fake');
        this.sfx('mouseLaugh', new THREE.Vector3(5.5, 1.2, -11), 0.32);
        return;
      }
      this.state = 'approach'; this.safe = false;
      this.kind = !this.firstTime && r < 0.5 ? 'rush' : 'normal';
      if (this.kind === 'rush') this.speed = 1.9 + this.difficulty * 0.4;
    }

    enterListening(dur) {
      this.state = 'listening';
      this.listenT = dur || U.rand(4, 5.5);
      this.sniffT = 0.6;
      this.handleT = -1;
      this.room.door.jiggle = 0;
      this.tailOut = Math.max(this.tailOut, 0.6);
      this.feetBlock.visible = true;
      if (this.lightTarget === 0) { this.lightTarget = 1; this.flickerT = 0.5; this.sfx('lightClick', this.lampPos); this.sfx('setCorridorBuzz', true, this.lampPos); this.cue('light'); }
    }

    startRetreat() {
      this.state = 'retreat'; this.retreatT = 0; this.stepT = 0.5;
      this.peekEyes.visible = false;
      this.sfx('grumble', this.doorPos);
      this.cue('grumble');
    }

    startBurst() {
      this.state = 'burst'; this.burstT = 0; this.fired.squeal = this.fired.spit = this.fired.caught = false;
      this.peekEyes.visible = false; this.feetBlock.visible = false;
      this.tailOut = 0;
      this.room.corridor = 1; this.lightTarget = 1;
      LA.Audio.setCorridorBuzz(false);
      LA.Audio.doorBurst(this.doorPos);
      if (this.netOut) this.netOut({ k: 'burst' });
      LA.emit('mouse:burst');
    }

    /* ---------- multiplayer ---------- */
    netState() {
      return [STATES.indexOf(this.state), this.lightTarget, r2(this.tailOut), r2(this.room.door.jiggle), this.feetBlock.visible ? 1 : 0, this.peekEyes.visible ? 1 : 0, r2(this.fear), r2(this.staticAmount)];
    }
    applyNet(a) {
      if (!Array.isArray(a) || this.state === 'burst') return;
      const st = STATES[a[0]] || 'idle';
      if (st === 'burst') return; // bursts arrive as their own event
      if (this.lightTarget === 0 && a[1] > 0) this.flickerT = 0.5;
      this.state = st; this.lightTarget = a[1] ? 1 : 0; this.tailOut = U.clamp(+a[2] || 0, 0, 1);
      this.room.door.jiggle = U.clamp(+a[3] || 0, 0, 1); this.feetBlock.visible = !!a[4]; this.peekEyes.visible = !!a[5];
      this.fear = U.clamp(+a[6] || 0, 0, 1); this.netStatic = U.clamp(+a[7] || 0, 0, 1);
    }
    netSfx(name, args) {
      if (!SFX_OK.has(name) || !Array.isArray(args)) return;
      const a = args.slice(0, 3).map((v) => (v && Array.isArray(v.v) ? new THREE.Vector3(+v.v[0] || 0, +v.v[1] || 0, +v.v[2] || 0) : typeof v === 'number' || typeof v === 'boolean' ? v : undefined));
      LA.Audio[name](...a);
    }
    static cueText(kind) { return CUES[kind]; }

    /** Jumpscare choreography. The camera itself is aimed by main.js. */
    updateBurst(dt) {
      const t = (this.burstT += dt);
      const room = this.room, cam = room.camera;
      room.door.angle = U.lerp(0, 1.85, U.easeOut(U.seg(t, 0, 0.14)));
      room.door.jiggle = 0;
      room.doorBurst = 1;
      const camPos = cam.getWorldPosition(new THREE.Vector3());
      // lunge along the line from the doorway to Lord Al's face, stopping with the
      // snout ~0.5 m from his eyes (any closer and the camera ends up inside the head)
      const start = new THREE.Vector3(3.2, 0, -0.9);
      const dir = camPos.clone().sub(start); dir.y = 0; dir.normalize();
      const k = U.easeIn(U.seg(t, 0.12, 0.42));
      const push = U.easeOut(U.seg(t, 0.82, 0.97)) * 0.09;   // second lurch: the spit
      const end = camPos.clone().addScaledVector(dir, -(1.2 - push));
      end.y = camPos.y - 1.62 * 1.15 + 0.08;
      this.big.position.lerpVectors(start, end, k);
      // face the camera
      const look = camPos.clone(); look.y = this.big.position.y;
      this.big.lookAt(look);
      this.big.rotation.z = Math.sin(t * 40) * 0.05 * k;
      this.head.rotation.set(Math.sin(t * 31) * 0.12 * k - 0.15 * k, Math.sin(t * 23) * 0.15 * k, Math.sin(t * 37) * 0.1 * k);
      this.jaw.rotation.x = U.lerp(0, 0.75, U.seg(t, 0.1, 0.3)) + Math.sin(t * 50) * 0.12 * k;
      this.arms.forEach((a, i) => { a.rotation.x = -0.5 - Math.sin(t * 20 + i) * 0.3 * k; });
      // cold horror key light from below Lord Al's eyeline, straight into its face
      // (room.js leaves the spill light alone while doorBurst > 0)
      if (t < 0.12) { // the door slams open: corridor light floods in
        room.spillLight.position.set(2.6, 1.4, -0.9); room.spillLight.color.setHex(0xffc070);
        room.spillLight.distance = 5; room.spillLight.intensity = 22;
      } else {
        room.spillLight.position.copy(camPos).addScaledVector(dir, -0.35); room.spillLight.position.y -= 0.3;
        room.spillLight.color.setRGB(0.75, 0.85, 1.0);
        room.spillLight.distance = 4; room.spillLight.intensity = 5 + k * 10;
      }
      if (t > 0.13 && !this.fired.squeal) { this.fired.squeal = true; LA.Audio.squeal(); LA.emit('mouse:squeal'); }
      if (t > 0.95 && !this.fired.spit) { this.fired.spit = true; LA.Audio.spit(); LA.emit('mouse:spit'); }
      if (t > 1.9 && !this.fired.caught) { this.fired.caught = true; LA.emit('mouse:caught'); }
    }

    headWorld(v) { return this.head.getWorldPosition(v || new THREE.Vector3()); }

    animate(dt) {
      const room = this.room;
      // corridor light (with a fluorescent stutter on switch-on)
      if (this.flickerT > 0) { this.flickerT -= dt; room.corridor = R() < 0.5 ? this.lightTarget : 0.1; }
      else room.corridor = U.damp(room.corridor, this.lightTarget, 12, dt);
      // tail slides under the door and wriggles
      const out = this.tailOut;
      this.tail.position.x = U.lerp(3.45, 2.72, U.smooth(out));
      this.tail.visible = out > 0.01 && this.state !== 'burst';
      if (R() < dt * 0.6) this.tailAmp = U.rand(0.25, 0.7);
      const twitch = Math.sin(this.time * 2.3) > 0.97 ? 2.2 : 1;
      this.tailSegs.forEach((seg, i) => { if (i > 0) seg.rotation.y = Math.sin(this.time * 3.1 * twitch - i * 0.55) * this.tailAmp * 0.35; });
      room.feetMat.opacity = this.feetBlock.visible ? 0.75 * room.corridor : 0;
    }

    /** TV static driven by how close the mouse is. */
    get staticAmount() {
      if (this.puppet) return this.state === 'burst' ? 0 : this.netStatic || 0;
      if (this.state === 'approach') {
        const th = this.thresholds();
        if (this.handleT >= 0) return 0.4;
        return this.t > th.close ? U.clamp((this.t - th.close) / (th.handle - th.close), 0, 1) * 0.3 + 0.05 : 0;
      }
      if (this.state === 'listening') return 0.12;
      return 0;
    }
  }

  LA.MouseThreat = MouseThreat;
})(window.LA);

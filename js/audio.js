/* =====================================================================
   audio.js — 100% procedural Web Audio. No audio files at all.
   Buses:
     roomBus  → things physically in Lord Al's room (ambience, mouse, door)
     tvBus    → everything coming out of the TV speaker (music, game SFX)
                passes through a band-limited "cheap CRT speaker" filter and
                tvOut, which is cut to zero the instant the console is off.
     master   → limiter → speakers
   Mouse cues are spatialised with HRTF PannerNodes; the AudioListener
   follows Lord Al's head.
   ===================================================================== */
(function (LA) {
  'use strict';
  const A = (LA.Audio = { ready: false });
  const R = Math.random;
  let ctx, master, limiter, roomBus, tvBus, tvOut, reverb, reverbIn;
  let noiseBuf, brownBuf;
  let staticGain, corridorBuzz = null, tvHum, ambience = {};
  let musicOn = false, wobble = 0;

  /* ---------------- setup ---------------- */
  A.init = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    A.ctx = ctx;

    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8; limiter.knee.value = 4; limiter.ratio.value = 14;
    limiter.attack.value = 0.002; limiter.release.value = 0.2;
    master = ctx.createGain();
    master.gain.value = LA.U.settings.volume;
    master.connect(limiter); limiter.connect(ctx.destination);

    roomBus = ctx.createGain(); roomBus.connect(master);

    // the TV's speaker: band-limited + a touch of grit
    tvBus = ctx.createGain(); tvBus.gain.value = 0.9;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 160;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400; lp.Q.value = 0.9;
    const peak = ctx.createBiquadFilter(); peak.type = 'peaking'; peak.frequency.value = 1400; peak.gain.value = 4;
    tvOut = ctx.createGain(); tvOut.gain.value = 0;
    tvBus.connect(hp); hp.connect(peak); peak.connect(lp); lp.connect(tvOut); tvOut.connect(master);

    // procedural reverb for the corridor / room
    reverb = ctx.createConvolver();
    reverb.buffer = makeIR(3.0, 2.4);
    reverbIn = ctx.createGain(); reverbIn.gain.value = 1;
    const revOut = ctx.createGain(); revOut.gain.value = 0.8;
    reverbIn.connect(reverb); reverb.connect(revOut); revOut.connect(master);
    const tvRev = ctx.createGain(); tvRev.gain.value = 0.12; tvOut.connect(tvRev); tvRev.connect(reverbIn);

    noiseBuf = makeNoise(2.5, false);
    brownBuf = makeNoise(4, true);

    startAmbience();
    A.ready = true;
  };

  function makeNoise(sec, brown) {
    const len = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = R() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return b;
  }
  function makeIR(sec, decay) {
    const len = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (R() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }
  function distCurve(k) {
    const n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / n) * 2 - 1; c[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); }
    return c;
  }

  A.setVolume = (v) => { if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05); };
  A.suspend = () => { if (ctx && ctx.state === 'running') ctx.suspend(); };
  A.resume = () => { if (ctx && ctx.state === 'suspended') ctx.resume(); };
  A.now = () => (ctx ? ctx.currentTime : 0);

  /* ---------------- primitives ---------------- */
  function gainNode(v, dest) { const g = ctx.createGain(); g.gain.value = v; if (dest) g.connect(dest); return g; }

  function tone(type, f, t, dur, dest, gain = 0.2, o = {}) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.min(f, 18000), t); // high bell overtones: keep inside the audible/legal range
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || dur));
    if (o.detune) osc.detune.value = o.detune;
    const g = ctx.createGain();
    const a = o.attack !== undefined ? o.attack : 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + a);
    if (o.hold) g.gain.setValueAtTime(gain, t + a + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (o.filter) {
      const f2 = ctx.createBiquadFilter(); f2.type = o.filter; f2.frequency.setValueAtTime(o.ff || 1000, t);
      if (o.fto) f2.frequency.exponentialRampToValueAtTime(o.fto, t + dur);
      f2.Q.value = o.Q || 1; node.connect(f2); node = f2;
    }
    node.connect(g); g.connect(dest);
    osc.start(t); osc.stop(t + dur + 0.05);
    return { osc, g };
  }

  function noise(t, dur, dest, gain = 0.2, o = {}) {
    const s = ctx.createBufferSource();
    s.buffer = o.brown ? brownBuf : noiseBuf;
    const bl = s.buffer.duration;
    if (dur > bl - 0.1) s.loop = true;
    if (o.rate) s.playbackRate.value = o.rate;
    let node = s;
    if (o.type) {
      const f = ctx.createBiquadFilter(); f.type = o.type;
      f.frequency.setValueAtTime(o.freq || 1000, t);
      if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
      f.Q.value = o.Q || 1; node.connect(f); node = f;
    }
    const g = ctx.createGain();
    const a = o.attack !== undefined ? o.attack : 0.003;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + a);
    if (o.hold) g.gain.setValueAtTime(gain, t + a + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(g); g.connect(dest);
    const off = s.loop ? 0 : R() * Math.max(0, bl - dur - 0.05);
    s.start(t, off); s.stop(t + dur + 0.05);
    return g;
  }

  function bell(f, t, dur, gain, dest) {
    const partials = [[1, 1], [2.76, 0.4], [5.4, 0.2], [8.93, 0.1]];
    for (const [m, a] of partials) tone('sine', f * m, t, dur / (0.6 + m * 0.4), dest, gain * a, { attack: 0.002 });
  }

  /** Spatial source at a room position. Returns an input node. */
  function spot(pos, wet = 0.25, gain = 1) {
    const p = ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse';
    p.refDistance = 1.2; p.rolloffFactor = 1.1; p.maxDistance = 50;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
    else p.setPosition(pos.x, pos.y, pos.z);
    const g = gainNode(gain); g.connect(p); p.connect(roomBus);
    if (wet > 0) { const w = gainNode(wet, reverbIn); g.connect(w); }
    return g;
  }

  /** Keep the listener glued to Lord Al's head. */
  A.setListener = (pos, fwd, up) => {
    if (!ctx) return;
    const l = ctx.listener, t = ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(pos.x, t, 0.02); l.positionY.setTargetAtTime(pos.y, t, 0.02); l.positionZ.setTargetAtTime(pos.z, t, 0.02);
      l.forwardX.setTargetAtTime(fwd.x, t, 0.02); l.forwardY.setTargetAtTime(fwd.y, t, 0.02); l.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
      l.upX.setTargetAtTime(up.x, t, 0.02); l.upY.setTargetAtTime(up.y, t, 0.02); l.upZ.setTargetAtTime(up.z, t, 0.02);
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
  };

  /* ---------------- ambience ---------------- */
  function startAmbience() {
    const t = ctx.currentTime;
    // room tone (brown noise rumble)
    const rt = ctx.createBufferSource(); rt.buffer = brownBuf; rt.loop = true;
    const rtf = ctx.createBiquadFilter(); rtf.type = 'lowpass'; rtf.frequency.value = 240;
    ambience.room = gainNode(0.09); rt.connect(rtf); rtf.connect(ambience.room); ambience.room.connect(roomBus); rt.start(t);

    // wind at the window (left), with slow gusts
    const wn = ctx.createBufferSource(); wn.buffer = noiseBuf; wn.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 500; wf.Q.value = 0.9;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoG = gainNode(260); lfo.connect(lfoG); lfoG.connect(wf.frequency);
    const wg = gainNode(0.025);
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.11;
    const lfo2G = gainNode(0.018); lfo2.connect(lfo2G); lfo2G.connect(wg.gain);
    const pan = ctx.createStereoPanner(); pan.pan.value = -0.6;
    wn.connect(wf); wf.connect(wg); wg.connect(pan); pan.connect(roomBus);
    ambience.wind = wg;
    wn.start(t); lfo.start(t); lfo2.start(t);

    // TV static loop (gain driven by threat)
    const st = ctx.createBufferSource(); st.buffer = noiseBuf; st.loop = true;
    const sf = ctx.createBiquadFilter(); sf.type = 'highpass'; sf.frequency.value = 900;
    staticGain = gainNode(0.0); st.connect(sf); sf.connect(staticGain); staticGain.connect(tvBus); st.start(t);

    // CRT hum + whine — part of the tvOut so it dies with the console
    tvHum = gainNode(0.0); tvHum.connect(master);
    const h1 = ctx.createOscillator(); h1.frequency.value = 60; const h1g = gainNode(0.02); h1.connect(h1g); h1g.connect(tvHum); h1.start(t);
    const h2 = ctx.createOscillator(); h2.frequency.value = 9800; const h2g = gainNode(0.0035); h2.connect(h2g); h2g.connect(tvHum); h2.start(t);
  }

  /* ---------------- TV power ---------------- */
  A.setTvPower = (on) => {
    if (!ctx) return;
    const t = ctx.currentTime;
    tvOut.gain.cancelScheduledValues(t);
    tvOut.gain.setTargetAtTime(on ? 1 : 0, t, on ? 0.15 : 0.004);
    tvHum.gain.setTargetAtTime(on ? 1 : 0, t, on ? 0.3 : 0.01);
    // the room itself goes "dead silent": lower the room tone a touch
    ambience.room.gain.setTargetAtTime(on ? 0.09 : 0.04, t, 0.3);
    musicOn = on;
    if (on) { songStart = ctx.currentTime + 0.6; noteIdx = 0; }
    if (!on && window.speechSynthesis) try { speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  };
  A.setStatic = (v) => { if (staticGain) staticGain.gain.setTargetAtTime(v * 0.22, ctx.currentTime, 0.05); };
  A.setWobble = (v) => { wobble = v; };

  A.crtOff = () => {
    if (!ctx) return; const t = ctx.currentTime, d = roomBus;
    tone('sine', 140, t, 0.2, d, 0.4, { to: 40 });
    noise(t, 0.09, d, 0.25, { type: 'lowpass', freq: 400 });
    tone('sine', 9800, t, 0.7, d, 0.025, { to: 5000 });
    for (let i = 0; i < 7; i++) noise(t + 0.05 + R() * 0.45, 0.02, d, 0.05 + R() * 0.05, { type: 'highpass', freq: 2500 });
  };
  A.crtOn = () => {
    if (!ctx) return; const t = ctx.currentTime, d = roomBus;
    tone('sine', 90, t, 0.18, d, 0.3, { to: 45 });
    noise(t, 0.08, d, 0.2, { type: 'lowpass', freq: 500 });
    // degauss "BWOMMM"
    const g = tone('sawtooth', 50, t + 0.05, 1.1, d, 0.13, { attack: 0.08, filter: 'lowpass', ff: 220 });
    const lfo = ctx.createOscillator(); lfo.frequency.value = 9; const lg = gainNode(0.06); lfo.connect(lg); lg.connect(g.g.gain);
    lfo.start(t); lfo.stop(t + 1.2);
    noise(t + 0.05, 0.9, d, 0.05, { type: 'bandpass', freq: 300, Q: 2 });
  };
  A.click = (pos) => {
    if (!ctx) return; const t = ctx.currentTime, d = pos ? spot(pos, 0.05, 1) : roomBus;
    noise(t, 0.015, d, 0.5, { type: 'highpass', freq: 3500 });
    tone('square', 2100, t, 0.025, d, 0.06);
  };
  A.padClick = () => { if (!ctx) return; noise(ctx.currentTime, 0.01, roomBus, 0.06, { type: 'highpass', freq: 4000 }); };

  /* ---------------- music (Carol of the Bells / minor Jingle Bells, both public domain) ---------------- */
  const SONGS = (() => {
    const carol = { bpm: 152, beats: 48, notes: [] };
    for (let bar = 0; bar < 16; bar++) {
      const b = bar * 3;
      carol.notes.push([b, 70, 1, 'box', 0.5], [b + 1, 69, 0.5, 'box', 0.4], [b + 1.5, 70, 0.5, 'box', 0.4], [b + 2, 67, 1, 'box', 0.45]);
      if (bar >= 4) carol.notes.push([b, [55, 53, 51, 50][bar % 4], 2.8, 'bass', 0.55]);
      if (bar >= 8) carol.notes.push([b, [86, 84, 82, 81, 79, 81, 82, 74][bar - 8], 2.5, 'bell', 0.22]);
      if (bar >= 12) carol.notes.push([b, [67, 65, 63, 62][bar % 4] - 12, 3, 'pad', 0.2]);
    }
    const jb = { bpm: 128, beats: 64, notes: [] };
    // [pitch, dur] per bar, C minor (E→Eb) — eerie music-box version
    const E = 75, G = 79, C = 72, D = 74, F = 77;
    const bars = [
      [[E, 1], [E, 1], [E, 2]], [[E, 1], [E, 1], [E, 2]], [[E, 1], [G, 1], [C, 1.5], [D, 0.5]], [[E, 4]],
      [[F, 1], [F, 1], [F, 1.5], [F, 0.5]], [[F, 1], [E, 1], [E, 1], [E, 0.5], [E, 0.5]], [[E, 1], [D, 1], [D, 1], [E, 1]], [[D, 2], [G, 2]],
      [[E, 1], [E, 1], [E, 2]], [[E, 1], [E, 1], [E, 2]], [[E, 1], [G, 1], [C, 1.5], [D, 0.5]], [[E, 4]],
      [[F, 1], [F, 1], [F, 1], [F, 1]], [[F, 1], [E, 1], [E, 1], [E, 0.5], [E, 0.5]], [[G, 1], [G, 1], [F, 1], [D, 1]], [[C, 4]],
    ];
    const bass = [48, 48, 48, 48, 53, 48, 55, 55, 48, 48, 48, 48, 53, 48, 55, 48];
    bars.forEach((bar, i) => {
      let b = i * 4;
      for (const [p, d] of bar) { jb.notes.push([b, p, d, 'box', 0.45]); b += d; }
      jb.notes.push([i * 4, bass[i] - 12, 1.8, 'bass', 0.5], [i * 4 + 2, bass[i] - 5, 1.6, 'bass', 0.3]);
      if (i % 4 === 0) jb.notes.push([i * 4, bass[i] + 12, 15, 'pad', 0.13]);
    });
    jb.notes.sort((a, b) => a[0] - b[0]);
    carol.notes.sort((a, b) => a[0] - b[0]);
    return [carol, jb];
  })();
  let songIdx = 0, songStart = 0, noteIdx = 0;
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function playNote(inst, f, t, dur, vel) {
    const d = tvBus;
    const det = wobble > 0 ? (R() - 0.5) * wobble * 90 : 0;
    const ff = f * Math.pow(2, det / 1200);
    switch (inst) {
      case 'box':
        tone('sine', ff, t, 1.1, d, 0.16 * vel, { attack: 0.002 });
        tone('triangle', ff * 2.003, t, 0.5, d, 0.05 * vel, { attack: 0.002 });
        tone('sine', ff * 4.01, t, 0.25, d, 0.03 * vel, { attack: 0.001 });
        break;
      case 'bell': bell(ff, t, 2.2, 0.14 * vel, d); break;
      case 'bass': tone('triangle', ff, t, dur, d, 0.3 * vel, { attack: 0.01, filter: 'lowpass', ff: 600 }); break;
      case 'pad': {
        tone('sawtooth', ff, t, dur, d, 0.08 * vel, { attack: 0.6, hold: dur * 0.5, filter: 'lowpass', ff: 700, detune: 7 });
        tone('sawtooth', ff, t, dur, d, 0.08 * vel, { attack: 0.6, hold: dur * 0.5, filter: 'lowpass', ff: 700, detune: -9 });
        break;
      }
    }
  }
  function updateMusic() {
    if (!musicOn) return;
    const now = ctx.currentTime, ahead = now + 0.2;
    let song = SONGS[songIdx];
    let spb = 60 / song.bpm;
    let guard = 0;
    while (guard++ < 64) {
      if (noteIdx >= song.notes.length) {
        const end = songStart + song.beats * spb;
        if (end > ahead) return;
        songStart = end + spb * 2; songIdx = (songIdx + 1) % SONGS.length; noteIdx = 0;
        song = SONGS[songIdx]; spb = 60 / song.bpm;
        continue;
      }
      const n = song.notes[noteIdx];
      const t = songStart + n[0] * spb;
      if (t > ahead) return;
      if (t >= now - 0.05) playNote(n[3], mtof(n[1]), Math.max(t, now), n[2] * spb, n[4]);
      noteIdx++;
    }
  }

  /* ---------------- game SFX (through the TV) ---------------- */
  A.shoot = () => {
    if (!ctx) return; const t = ctx.currentTime, d = tvBus;
    tone('square', 1100, t, 0.12, d, 0.22, { to: 170 });
    noise(t, 0.05, d, 0.22, { type: 'highpass', freq: 2200 });
    tone('sine', 2637, t + 0.01, 0.18, d, 0.06);
  };
  A.empty = () => { if (!ctx) return; noise(ctx.currentTime, 0.02, tvBus, 0.2, { type: 'highpass', freq: 3000 }); };
  A.reload = () => {
    if (!ctx) return; const t = ctx.currentTime, d = tvBus;
    noise(t, 0.04, d, 0.3, { type: 'bandpass', freq: 2500, Q: 4 });
    tone('sine', 700, t + 0.5, 0.06, d, 0.15, { to: 1400 });
    noise(t + 0.9, 0.05, d, 0.35, { type: 'bandpass', freq: 1800, Q: 4 });
    bell(1760, t + 0.95, 0.4, 0.08, d);
  };
  A.hit = () => {
    if (!ctx) return; const t = ctx.currentTime, d = tvBus;
    tone('sine', 320, t, 0.09, d, 0.35, { to: 110 });
    tone('sine', 900, t + 0.02, 0.08, d, 0.1, { to: 1600 });
    noise(t, 0.05, d, 0.15, { type: 'bandpass', freq: 1500, Q: 2 });
  };
  A.treeBreak = () => {
    if (!ctx) return; const t = ctx.currentTime, d = tvBus;
    noise(t, 0.4, d, 0.4, { type: 'bandpass', freq: 1700, Q: 0.7, to: 600 });
    for (let i = 0; i < 9; i++) noise(t + R() * 0.3, 0.03, d, 0.2, { type: 'highpass', freq: 3000 });
    tone('sine', 170, t, 0.25, d, 0.4, { to: 50 });
    for (let i = 0; i < 4; i++) bell(1200 + R() * 1800, t + 0.05 + i * 0.06, 0.6, 0.07, d);
  };
  A.pickup = () => {
    if (!ctx) return; const t = ctx.currentTime;
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => bell(f, t + i * 0.075, 0.9, 0.13, tvBus));
  };
  A.gateOpen = () => {
    if (!ctx) return; const t = ctx.currentTime, d = tvBus;
    noise(t, 1.4, d, 0.35, { type: 'lowpass', freq: 160, attack: 0.2 });
    [523, 659, 784, 1046, 1318].forEach((f, i) => bell(f, t + 0.3 + i * 0.12, 1.5, 0.14, d));
  };
  A.waveGong = () => {
    if (!ctx) return; const t = ctx.currentTime;
    bell(98, t, 4, 0.5, tvBus); bell(146.8, t + 0.02, 3, 0.2, tvBus);
  };
  A.denied = () => {
    if (!ctx) return; const t = ctx.currentTime;
    tone('square', 220, t, 0.12, tvBus, 0.12); tone('square', 165, t + 0.13, 0.2, tvBus, 0.12);
  };
  A.sadTrombone = () => {
    if (!ctx) return; const t = ctx.currentTime;
    [[196, 0.45], [185, 0.45], [174.6, 0.45], [164.8, 1.4]].reduce((tt, [f, d]) => {
      const o = tone('sawtooth', f, tt, d, tvBus, 0.18, { attack: 0.03, filter: 'lowpass', ff: 500, fto: 1400 });
      if (d > 1) { const l = ctx.createOscillator(); l.frequency.value = 6; const lg = gainNode(6); l.connect(lg); lg.connect(o.osc.frequency); l.start(tt); l.stop(tt + d); }
      return tt + d;
    }, t);
  };
  A.fanfare = () => {
    if (!ctx) return; const t = ctx.currentTime, d = master;
    const brass = (f, s, dur, g = 0.11) => {
      tone('sawtooth', f, t + s, dur, d, g, { attack: 0.04, hold: dur * 0.6, filter: 'lowpass', ff: 900, fto: 2200 });
      tone('sawtooth', f * 1.004, t + s, dur, d, g * 0.7, { attack: 0.05, hold: dur * 0.6, filter: 'lowpass', ff: 900 });
    };
    brass(392, 0, 0.18); brass(392, 0.2, 0.18); brass(392, 0.4, 0.18); brass(523, 0.6, 0.6);
    brass(466, 1.25, 0.35); brass(523, 1.6, 0.2); brass(587, 1.85, 0.2);
    [523, 659, 784, 1046].forEach((f) => brass(f, 2.1, 2.2, 0.07));
    noise(t + 2.1, 2, d, 0.08, { type: 'highpass', freq: 6000, attack: 0.01 });
  };

  /** Gibberish "tree voice": formant blips, Animal-Crossing-meets-haunted-carol. */
  const VOWELS = [[800, 1200], [400, 2000], [300, 2300], [450, 800], [325, 700]];
  A.voice = (text, pitch = 1, vol = 1) => {
    if (!ctx || !musicOn) return;
    const n = Math.max(3, Math.min(14, Math.round(text.length / 4)));
    let t = ctx.currentTime + 0.02;
    for (let i = 0; i < n; i++) {
      const d = 0.06 + R() * 0.06;
      const f = 180 * pitch * (0.8 + R() * 0.5);
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(f * (0.9 + R() * 0.25), t + d);
      const [f1, f2] = VOWELS[(R() * VOWELS.length) | 0];
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.22 * vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      for (const ff of [f1, f2]) {
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = 7;
        o.connect(bp); bp.connect(g);
      }
      g.connect(tvBus);
      o.start(t); o.stop(t + d + 0.03);
      t += d + 0.02 + R() * 0.03;
    }
  };
  /** Optional real text-to-speech for the trees (settings toggle). */
  A.speak = (text, pitch = 1) => {
    if (!LA.U.settings.treeTTS || !window.speechSynthesis || !musicOn) return;
    try {
      if (speechSynthesis.speaking) return;
      const u = new SpeechSynthesisUtterance(text);
      u.pitch = Math.min(2, Math.max(0.1, pitch)); u.rate = 1.05; u.volume = 0.55 * LA.U.settings.volume;
      speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  };

  /* ---------------- Lord Al's body ---------------- */
  let breathT = 0, heartT = 0, inhale = true;
  A.updateBody = (dt, fear, active) => {
    if (!ctx || !active) return;
    breathT -= dt; heartT -= dt;
    if (breathT <= 0) {
      const t = ctx.currentTime;
      const rate = 4.4 - fear * 3.4; // seconds per breath
      const g = 0.012 + fear * fear * 0.11;
      if (inhale) noise(t, rate * 0.42, roomBus, g, { type: 'bandpass', freq: 1300 + fear * 600, Q: 0.8, attack: rate * 0.3 });
      else noise(t, rate * 0.5, roomBus, g * 0.9, { type: 'bandpass', freq: 650, Q: 0.7, attack: 0.05 });
      if (!inhale && fear > 0.7 && R() < 0.4) tone('sine', 420, t, 0.25, roomBus, 0.03, { to: 520 }); // tiny whimper
      breathT = rate * 0.5; inhale = !inhale;
    }
    if (fear > 0.5 && heartT <= 0) {
      const t = ctx.currentTime, g = (fear - 0.5) * 0.9;
      tone('sine', 55, t, 0.14, roomBus, g, { to: 38 });
      tone('sine', 50, t + 0.18, 0.14, roomBus, g * 0.7, { to: 35 });
      heartT = 1.05 - fear * 0.55;
    }
  };

  /* ---------------- THE MOUSE ---------------- */
  /** Krampus laugh: a deep, genuinely vocal "HO-HO-HO… HA-HA-HA".
      Voice = sawtooth + triangle blend (85–125 Hz) with a sub-octave rumble (~55 Hz),
      shaped by two sweeping formant band-passes (380–850 Hz) so it reads as vowels,
      in 6 heavy descending bursts with vibrato, a touch of wet distortion and a
      hallway slap-back echo on top of the room reverb. */
  A.mouseLaugh = (pos, loud = 1) => {
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.05;
    const out = spot(pos, 0.75 * loud, 1.6 * loud);
    // hallway echo: two dull slap-backs down the corridor
    const echoIn = gainNode(0.55), dly = ctx.createDelay(1.2); dly.delayTime.value = 0.27;
    const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 1300;
    const fb = gainNode(0.42);
    echoIn.connect(dly); dly.connect(dlp); dlp.connect(fb); fb.connect(dly); dlp.connect(out);
    // the "throat": two formant filters in parallel, plus a faint wet distortion
    const voice = gainNode(1); voice.connect(out); voice.connect(echoIn);
    const fA = ctx.createBiquadFilter(); fA.type = 'bandpass'; fA.Q.value = 4.5;
    const fB = ctx.createBiquadFilter(); fB.type = 'bandpass'; fB.Q.value = 6;
    const fAg = gainNode(1.6), fBg = gainNode(1.1);
    const pre = gainNode(1), dry = gainNode(0.85), shaper = ctx.createWaveShaper(); shaper.curve = distCurve(5);
    const wet = gainNode(0.2);
    pre.connect(dry); pre.connect(shaper); shaper.connect(wet);
    for (const n of [dry, wet]) { n.connect(fA); n.connect(fB); }
    fA.connect(fAg); fB.connect(fBg); fAg.connect(voice); fBg.connect(voice);
    // sub-octave rumble bypasses the formants (felt more than heard)
    const subLp = ctx.createBiquadFilter(); subLp.type = 'lowpass'; subLp.frequency.value = 140;
    const subG = gainNode(0.9); subLp.connect(subG); subG.connect(voice);
    // vibrato (slight, a little unsteady — it's an old, wicked laugh)
    const vib = ctx.createOscillator(); vib.frequency.value = 5.2;
    const vibG = gainNode(28); vib.connect(vibG); vib.start(t0); vib.stop(t0 + 3.2);
    // 6 bursts: HO HO HO … HA HA HA, each lower than the last
    const bursts = 6;
    let t = t0;
    for (let i = 0; i < bursts; i++) {
      const ho = i < 3, dur = ho ? 0.3 : 0.26;
      const f0 = 125 - i * 7.5;                         // 125 → ~88 Hz
      const env = gainNode(0); env.connect(pre);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.55, t + 0.035);
      env.gain.setValueAtTime(0.5, t + dur * 0.45);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const saw = ctx.createOscillator(); saw.type = 'sawtooth';
      const tri = ctx.createOscillator(); tri.type = 'triangle';
      const sub = ctx.createOscillator(); sub.type = 'sine';
      for (const [o, mul] of [[saw, 1], [tri, 1.004], [sub, 0.5]]) {
        o.frequency.setValueAtTime(f0 * mul * 1.1, t);
        o.frequency.exponentialRampToValueAtTime(f0 * mul * 0.9, t + dur);   // each syllable sags
        vibG.connect(o.detune);
      }
      const sawG = gainNode(0.5), triG = gainNode(0.45);
      saw.connect(sawG); tri.connect(triG); sawG.connect(env); triG.connect(env);
      const subEnv = gainNode(0); subEnv.connect(subLp);
      subEnv.gain.setValueAtTime(0.0001, t); subEnv.gain.linearRampToValueAtTime(0.6, t + 0.05); subEnv.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
      sub.connect(subEnv);
      for (const o of [saw, tri, sub]) { o.start(t); o.stop(t + dur + 0.1); }
      // formant sweep: "o" (low F2) for HO, opening to "a" for HA, all inside 380–850 Hz
      const a1 = ho ? 380 : 560, a2 = ho ? 470 : 700, b1 = ho ? 640 : 720, b2 = ho ? 760 : 850;
      fA.frequency.setValueAtTime(a1, t); fA.frequency.linearRampToValueAtTime(a2, t + dur * 0.5); fA.frequency.linearRampToValueAtTime(a1, t + dur);
      fB.frequency.setValueAtTime(b1, t); fB.frequency.linearRampToValueAtTime(b2, t + dur * 0.5); fB.frequency.linearRampToValueAtTime(b1 + 20, t + dur);
      // the breathy "H" at the start of each syllable
      noise(t, 0.07, voice, 0.16, { type: 'bandpass', freq: 1100, Q: 1.2, attack: 0.01 });
      t += dur + (i === 2 ? 0.2 : 0.075);
    }
    // the long wheezing exhale at the end
    noise(t + 0.05, 0.9, voice, 0.1, { type: 'bandpass', freq: 600, Q: 1.4, attack: 0.15 });
  };
  A.footstep = (pos, heavy = 1) => {
    if (!ctx) return; const t = ctx.currentTime, d = spot(pos, 0.35, 1.3);
    tone('sine', 85, t, 0.22, d, 0.7 * heavy, { to: 32 });
    noise(t, 0.12, d, 0.3 * heavy, { type: 'lowpass', freq: 380 });
    noise(t + 0.05, 0.012, d, 0.18, { type: 'highpass', freq: 5000 });
    noise(t + 0.085, 0.012, d, 0.14, { type: 'highpass', freq: 5500 });
  };
  A.scratch = (pos, len = 1) => {
    if (!ctx) return; const d = spot(pos, 0.2, 1.4); let t = ctx.currentTime;
    const n = Math.round((8 + R() * 6) * len);
    for (let i = 0; i < n; i++) {
      noise(t, 0.03 + R() * 0.05, d, 0.35, { type: 'bandpass', freq: 2500 + R() * 3000, Q: 3, to: 1800 + R() * 2000 });
      t += 0.04 + R() * 0.05;
    }
  };
  A.lightClick = (pos) => {
    if (!ctx) return; const t = ctx.currentTime, d = spot(pos, 0.3, 1.5);
    noise(t, 0.02, d, 0.8, { type: 'highpass', freq: 2500 });
    tone('square', 1800, t, 0.03, d, 0.1);
    noise(t + 0.08, 0.02, d, 0.4, { type: 'highpass', freq: 3000 });
  };
  /** Fluorescent buzz in the corridor while its light is on. */
  A.setCorridorBuzz = (on, pos) => {
    if (!ctx) return;
    if (on && !corridorBuzz) {
      const t = ctx.currentTime, d = spot(pos, 0.2, 1);
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 120;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 240; bp.Q.value = 5;
      const g = gainNode(0); g.gain.setTargetAtTime(0.12, t, 0.05);
      o.connect(bp); bp.connect(g); g.connect(d); o.start(t);
      corridorBuzz = { o, g };
    } else if (!on && corridorBuzz) {
      const t = ctx.currentTime;
      corridorBuzz.g.gain.setTargetAtTime(0, t, 0.02);
      corridorBuzz.o.stop(t + 0.3);
      corridorBuzz = null;
    }
  };
  A.handleJiggle = (pos, dur = 2.5) => {
    if (!ctx) return; const d = spot(pos, 0.15, 1.6); let t = ctx.currentTime, k = 0;
    while (t < ctx.currentTime + dur) {
      noise(t, 0.05, d, 0.6, { type: 'bandpass', freq: 3000 + R() * 800, Q: 12 });
      tone('square', 1650 + R() * 200, t, 0.03, d, 0.04);
      if (k++ % 3 === 0) noise(t, 0.09, d, 0.55, { type: 'lowpass', freq: 220 });
      t += 0.06 + R() * 0.11;
    }
  };
  A.sniff = (pos) => {
    if (!ctx) return; const d = spot(pos, 0.1, 1.5); const t = ctx.currentTime;
    for (let i = 0; i < 3; i++) noise(t + i * 0.22, 0.17, d, 0.3, { type: 'bandpass', freq: 1900, Q: 1.4, attack: 0.08 });
  };
  A.grumble = (pos) => {
    if (!ctx) return; const t = ctx.currentTime, d = spot(pos, 0.5, 1.3);
    const o = tone('sawtooth', 150, t, 0.9, d, 0.25, { attack: 0.05, hold: 0.4, filter: 'lowpass', ff: 600, to: 110 });
    const l = ctx.createOscillator(); l.frequency.value = 17; const lg = gainNode(0.15); l.connect(lg); lg.connect(o.g.gain); l.start(t); l.stop(t + 1);
    tone('square', 950, t + 0.85, 0.25, d, 0.05, { to: 600, filter: 'bandpass', ff: 1500, Q: 2 });
  };
  A.doorBurst = (pos) => {
    if (!ctx) return; const t = ctx.currentTime, d = spot(pos, 0.6, 2.5);
    noise(t, 0.6, d, 1, { type: 'lowpass', freq: 1400, to: 300 });
    tone('sine', 60, t, 0.8, master, 0.9, { to: 26 });
    for (let i = 0; i < 8; i++) noise(t + R() * 0.25, 0.04, d, 0.6, { type: 'highpass', freq: 1500 });
  };
  /** THE SQUEAL. Ear-splitting, but run through the limiter so it can't clip. */
  A.squeal = () => {
    if (!ctx) return; const t = ctx.currentTime;
    const sh = ctx.createWaveShaper(); sh.curve = distCurve(40);
    const g = gainNode(0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.0, t + 0.02);
    g.gain.setValueAtTime(1.0, t + 1.0); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    sh.connect(g); g.connect(master);
    for (const f of [2100, 2650, 3300, 1600]) {
      const o = ctx.createOscillator(); o.type = R() < 0.5 ? 'square' : 'sawtooth';
      o.frequency.setValueAtTime(f * 0.8, t); o.frequency.exponentialRampToValueAtTime(f * 1.3, t + 0.25); o.frequency.exponentialRampToValueAtTime(f * 1.05, t + 1.4);
      const v = ctx.createOscillator(); v.frequency.value = 26 + R() * 6; const vg = gainNode(f * 0.07); v.connect(vg); vg.connect(o.frequency);
      const og = gainNode(0.22); o.connect(og); og.connect(sh);
      o.start(t); o.stop(t + 1.6); v.start(t); v.stop(t + 1.6);
    }
    noise(t, 1.2, g, 0.5, { type: 'bandpass', freq: 3200, Q: 0.8 });
    // impact + dissonant stinger
    tone('sine', 62, t, 1.0, master, 1, { to: 26 });
    noise(t, 0.5, master, 0.6, { type: 'lowpass', freq: 500 });
    for (const f of [130.8, 138.6, 185, 196, 277]) tone('sawtooth', f, t, 1.6, master, 0.09, { attack: 0.01, filter: 'lowpass', ff: 400, fto: 3500 });
    // comedic tinnitus afterwards
    tone('sine', 4200, t + 1.3, 2.4, master, 0.02, { attack: 0.3 });
  };
  A.spit = () => {
    if (!ctx) return; const t = ctx.currentTime;
    noise(t, 0.16, master, 0.7, { type: 'bandpass', freq: 1100, Q: 1.5, to: 350 });
    tone('sine', 420, t, 0.12, master, 0.3, { to: 120 });
    noise(t + 0.12, 0.3, master, 0.6, { type: 'lowpass', freq: 700, to: 200 });
    for (let i = 0; i < 6; i++) noise(t + 0.15 + R() * 0.4, 0.05, master, 0.2, { type: 'bandpass', freq: 600 + R() * 800, Q: 3 });
  };

  /* ---------------- the Skinwalker Christmas Tree ---------------- */
  /** Something rustling INSIDE the telly (pine needles against glass). */
  A.rustle = (pos) => {
    if (!ctx) return; const d = spot(pos, 0.3, 1.4); let t = ctx.currentTime;
    for (let i = 0; i < 14; i++) { noise(t, 0.08 + R() * 0.1, d, 0.18 + R() * 0.15, { type: 'bandpass', freq: 3000 + R() * 3500, Q: 1.5 }); t += 0.05 + R() * 0.09; }
    noise(ctx.currentTime, 1.2, d, 0.05, { type: 'highpass', freq: 5000, attack: 0.3 });
  };
  /** Distorted bark cracking: sharp, splintery, pitched down. */
  A.barkCrack = (pos, loud = 1) => {
    if (!ctx) return; const d = spot(pos, 0.5, 1.6 * loud); let t = ctx.currentTime;
    const sh = ctx.createWaveShaper(); sh.curve = distCurve(30); const g = gainNode(0.6); sh.connect(g); g.connect(d);
    for (let i = 0; i < 9; i++) {
      noise(t, 0.03 + R() * 0.05, sh, 0.7, { type: 'bandpass', freq: 500 + R() * 1800, Q: 3 });
      tone('square', 80 + R() * 60, t, 0.06, sh, 0.25, { to: 40 });
      t += 0.04 + R() * 0.14;
    }
    tone('sine', 55, ctx.currentTime, 0.6, d, 0.5 * loud, { to: 30 });
  };
  /** The tree's screech: a howl of creaking wood and a scream through a throat of sap. */
  A.treeScreech = (loud = 1) => {
    if (!ctx) return; const t = ctx.currentTime;
    const sh = ctx.createWaveShaper(); sh.curve = distCurve(22);
    const g = gainNode(0); g.gain.linearRampToValueAtTime(0.7 * loud, t + 0.06); g.gain.setValueAtTime(0.7 * loud, t + 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    sh.connect(g); g.connect(master); g.connect(reverbIn);
    for (const f of [180, 267, 410, 990]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.3); o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 1.5);
      const v = ctx.createOscillator(); v.frequency.value = 11 + R() * 8; const vg = gainNode(f * 0.06); v.connect(vg); vg.connect(o.frequency);
      const og = gainNode(0.18); o.connect(og); og.connect(sh); o.start(t); o.stop(t + 1.7); v.start(t); v.stop(t + 1.7);
    }
    noise(t, 1.4, g, 0.35, { type: 'bandpass', freq: 1400, Q: 0.7, to: 600 });
    tone('sine', 48, t, 1.2, master, 0.7 * loud, { to: 28 });
  };
  /** Wooden fingers snapping shut around someone. */
  A.grab = () => {
    if (!ctx) return; const t = ctx.currentTime;
    for (let i = 0; i < 5; i++) noise(t + i * 0.035, 0.04, master, 0.5, { type: 'bandpass', freq: 900 + R() * 600, Q: 4 });
    tone('sine', 90, t, 0.35, master, 0.6, { to: 35 });
  };

  /* ---------------- graveyard ---------------- */
  A.gag = (pan = 0) => {
    if (!ctx) return; const t = ctx.currentTime;
    const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(master);
    for (let i = 0; i < 3; i++) {
      const tt = t + i * 0.32;
      tone('sawtooth', 140 + R() * 40, tt, 0.22, p, 0.12, { to: 90, filter: 'bandpass', ff: 700, Q: 2 });
      noise(tt, 0.2, p, 0.3, { type: 'bandpass', freq: 500 + R() * 300, Q: 2, attack: 0.02 });
    }
  };
  A.vomit = (pan = 0) => {
    if (!ctx) return; const t = ctx.currentTime;
    const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(master);
    tone('sawtooth', 120, t, 1.0, p, 0.14, { attack: 0.04, hold: 0.5, filter: 'lowpass', ff: 600, to: 70 });
    noise(t, 1.1, p, 0.4, { type: 'lowpass', freq: 900, attack: 0.05, hold: 0.5, to: 300 });
    for (let i = 0; i < 10; i++) noise(t + 0.2 + R() * 0.9, 0.05, p, 0.25, { type: 'bandpass', freq: 400 + R() * 900, Q: 3 }); // splatter
  };
  A.thud = (pan = 0) => {
    if (!ctx) return; const t = ctx.currentTime;
    const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(master);
    tone('sine', 70, t, 0.4, p, 0.7, { to: 30 }); noise(t, 0.2, p, 0.4, { type: 'lowpass', freq: 400 });
  };
  A.stone = (pan = 0) => {
    if (!ctx) return; const t = ctx.currentTime;
    const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(master);
    noise(t, 0.35, p, 0.45, { type: 'lowpass', freq: 700, to: 200 }); tone('sine', 110, t, 0.3, p, 0.35, { to: 60 });
  };
  A.windHowl = (on) => {
    if (!ctx) return;
    if (on && !A._howl) {
      const t = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 3;
      const l = ctx.createOscillator(); l.frequency.value = 0.15; const lg = gainNode(160); l.connect(lg); lg.connect(f.frequency);
      const g = gainNode(0); g.gain.setTargetAtTime(0.06, t, 0.8);
      s.connect(f); f.connect(g); g.connect(master); g.connect(reverbIn); s.start(t); l.start(t);
      A._howl = { s, l, g };
    } else if (!on && A._howl) {
      const t = ctx.currentTime, h = A._howl; h.g.gain.setTargetAtTime(0, t, 0.3); h.s.stop(t + 1.5); h.l.stop(t + 1.5); A._howl = null;
    }
  };
  A.alert = () => { if (!ctx) return; const t = ctx.currentTime; tone('triangle', 880, t, 0.12, master, 0.06); tone('triangle', 660, t + 0.1, 0.16, master, 0.06); };

  /* ---------------- hospital ---------------- */
  A.beep = (f = 1000) => { if (!ctx) return; tone('sine', f, ctx.currentTime, 0.16, master, 0.12, { attack: 0.003, hold: 0.08 }); };
  A.cough = () => {
    if (!ctx) return; const t = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      noise(t + i * 0.27, 0.2, master, 0.35, { type: 'bandpass', freq: 700 + R() * 200, Q: 1.2, attack: 0.01 });
      tone('sine', 160, t + i * 0.27, 0.12, master, 0.1, { to: 90 });
    }
  };
  let flat = null, organ = [];
  A.flatline = (on) => {
    if (!ctx) return;
    if (on && !flat) {
      const t = ctx.currentTime, o = ctx.createOscillator(); o.frequency.value = 1000;
      const g = gainNode(0); g.gain.setTargetAtTime(0.11, t, 0.01); o.connect(g); g.connect(master); o.start(t);
      flat = { o, g };
    } else if (!on && flat) {
      flat.g.gain.setTargetAtTime(0, ctx.currentTime, 0.02); flat.o.stop(ctx.currentTime + 0.3); flat = null;
    }
  };
  A.organ = (on) => {
    if (!ctx) return; const t = ctx.currentTime;
    if (on) {
      for (const f of [73.4, 110, 146.8, 174.6, 220]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
        const g = gainNode(0); g.gain.setTargetAtTime(0.028, t, 1.2);
        o.connect(lp); lp.connect(g); g.connect(master); g.connect(reverbIn); o.start(t);
        organ.push({ o, g });
      }
    } else {
      organ.forEach(({ o, g }) => { g.gain.setTargetAtTime(0, t, 0.3); o.stop(t + 2); });
      organ = [];
    }
  };
  A.deflate = () => {
    if (!ctx) return; const t = ctx.currentTime;
    const o = tone('sawtooth', 700, t, 1.6, master, 0.06, { to: 150, filter: 'bandpass', ff: 1400, Q: 2 });
    const l = ctx.createOscillator(); l.frequency.value = 22; const lg = gainNode(80); l.connect(lg); lg.connect(o.osc.frequency); l.start(t); l.stop(t + 1.6);
  };
  A.stopHospital = () => { A.flatline(false); A.organ(false); A.windHowl(false); };

  /* ---------------- CLONE WARS: the school ----------------
     Map-wide cues (scream, zebra bray, stinger) go straight to master so
     every player hears them at full volume wherever they are; footsteps,
     doors and glitches are spatialised with spot(). None of this goes
     through the TV speaker. */
  let schoolAmbNodes = null;
  A.schoolAmb = (on) => {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (on && !schoolAmbNodes) {
      // empty-building air handling: a low rumble, a faint mains hum, a slow "breathing" swell
      const src = ctx.createBufferSource(); src.buffer = brownBuf; src.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160;
      const g = gainNode(0.0001, roomBus); g.gain.setTargetAtTime(0.11, t, 1.2);
      src.connect(lp); lp.connect(g); src.start(t);
      const hum = ctx.createOscillator(); hum.frequency.value = 50;
      const hg = gainNode(0.012, g); hum.connect(hg); hum.start(t);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05;
      const lg = gainNode(0.04); lfo.connect(lg); lg.connect(g.gain); lfo.start(t);
      schoolAmbNodes = { src, hum, lfo, g };
    } else if (!on && schoolAmbNodes) {
      const n = schoolAmbNodes; schoolAmbNodes = null;
      n.g.gain.setTargetAtTime(0.0001, t, 0.3);
      for (const o of [n.src, n.hum, n.lfo]) o.stop(t + 1.5);
    }
  };
  /** The killer arrives: a dissonant brass stab, a scraping violin and a sub boom. */
  A.stinger = () => {
    if (!ctx) return; const t = ctx.currentTime;
    const out = gainNode(0.9, master); const w = gainNode(0.5, reverbIn); out.connect(w);
    tone('sine', 70, t, 2.4, out, 0.9, { to: 28, attack: 0.01 });
    noise(t, 1.0, out, 0.5, { type: 'lowpass', freq: 900, to: 120, brown: true });
    for (const f of [55, 58.3, 77.8, 82.4, 116.5]) tone('sawtooth', f, t, 2.2, out, 0.11, { filter: 'lowpass', ff: 1600, fto: 300, attack: 0.02 });
    const v = tone('sawtooth', 1850, t + 0.05, 2.0, out, 0.06, { to: 2350, glide: 2, filter: 'bandpass', ff: 2200, Q: 3, attack: 0.15 });
    const l = ctx.createOscillator(); l.frequency.value = 7; const lg = gainNode(40); l.connect(lg); lg.connect(v.osc.detune); l.start(t); l.stop(t + 2.2);
  };
  /** Phone notification ping + an emergency-broadcast two-tone. */
  A.phonePing = () => {
    if (!ctx) return; const t = ctx.currentTime;
    tone('sine', 1318.5, t, 0.16, master, 0.16); tone('sine', 1760, t + 0.12, 0.3, master, 0.16);
    for (let i = 0; i < 3; i++) {
      const s = t + 0.55 + i * 0.5;
      tone('square', 853, s, 0.4, master, 0.035, { filter: 'lowpass', ff: 3000, hold: 0.3 });
      tone('square', 960, s, 0.4, master, 0.035, { filter: 'lowpass', ff: 3000, hold: 0.3 });
    }
  };
  /** Crawling through a sheet-metal air duct: hollow knocks and scrapes for `dur` seconds, from the grate. */
  A.ventCrawl = (pos, dur = 1.4) => {
    if (!ctx) return; const t = ctx.currentTime, d = spot(pos, 0.35, 1.1);
    noise(t, 0.08, d, 0.5, { type: 'bandpass', freq: 900, Q: 3 });                     // the grate
    tone('triangle', 260, t, 0.25, d, 0.18, { to: 140 });
    const n = Math.max(2, Math.round(dur * 3));
    for (let i = 0; i < n; i++) {
      const s = t + 0.15 + (i * dur) / n + R() * 0.08;
      tone('sine', 150 + R() * 60, s, 0.16, d, 0.22, { to: 70 });                     // a hollow knock of a knee on tin
      noise(s, 0.18, d, 0.14, { type: 'bandpass', freq: 1400 + R() * 900, Q: 5 });     // sheet metal flexing
      noise(s + 0.05, 0.25, d, 0.06, { type: 'highpass', freq: 3000 });                // a scrape
    }
  };
  /** Killer ability: a distorted, echoing screech heard across the whole school. */
  A.cloneScream = () => {
    if (!ctx) return; const t = ctx.currentTime;
    const out = gainNode(0.9, master);
    const dl = ctx.createDelay(1); dl.delayTime.value = 0.23; const fb = gainNode(0.45);
    const dlf = ctx.createBiquadFilter(); dlf.type = 'lowpass'; dlf.frequency.value = 2200;
    out.connect(dl); dl.connect(dlf); dlf.connect(fb); fb.connect(dl); dlf.connect(master);
    const wet = gainNode(0.7, reverbIn); out.connect(wet);
    const sh = ctx.createWaveShaper(); sh.curve = distCurve(30); const pre = gainNode(0.6); pre.connect(sh); sh.connect(out);
    const vib = ctx.createOscillator(); vib.frequency.value = 11; const vg = gainNode(90); vib.connect(vg); vib.start(t); vib.stop(t + 2.4);
    for (const [f, d] of [[820, 0], [1230, 7], [610, -12]]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.detune.value = d; vg.connect(o.detune);
      o.frequency.setValueAtTime(f * 0.7, t); o.frequency.exponentialRampToValueAtTime(f * 1.35, t + 0.35);
      o.frequency.exponentialRampToValueAtTime(f * 1.1, t + 1.3); o.frequency.exponentialRampToValueAtTime(f * 0.45, t + 2.2);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 1.2;
      const g = gainNode(0); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5, t + 0.08);
      g.gain.setValueAtTime(0.45, t + 1.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);
      o.connect(bp); bp.connect(g); g.connect(pre); o.start(t); o.stop(t + 2.4);
    }
    noise(t, 2.1, pre, 0.35, { type: 'bandpass', freq: 2600, Q: 0.8, attack: 0.05, to: 900 });
  };
  /** Survivor trip wire: a ridiculous, unmistakable "HEE-HAW-BARK!" for the whole map. */
  A.zebraBray = () => {
    if (!ctx) return; const t0 = ctx.currentTime + 0.02;
    const out = gainNode(1.0, master); const wet = gainNode(0.45, reverbIn); out.connect(wet);
    const dl = ctx.createDelay(1); dl.delayTime.value = 0.31; const fb = gainNode(0.3);
    out.connect(dl); dl.connect(fb); fb.connect(dl); fb.connect(master);
    // the wire snapping first
    tone('triangle', 420, t0, 0.35, out, 0.25, { to: 90 });
    noise(t0, 0.05, out, 0.5, { type: 'highpass', freq: 2500 });
    // a syllable: a buzzy reed voice through two formants
    const syl = (t, f0, f1, dur, F1, F2, gain) => {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + dur);
      const trem = ctx.createOscillator(); trem.frequency.value = 28; const tg = gainNode(f0 * 0.06); trem.connect(tg); tg.connect(o.frequency);
      const a = ctx.createBiquadFilter(); a.type = 'bandpass'; a.frequency.value = F1; a.Q.value = 5;
      const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = F2; b.Q.value = 7;
      const g = gainNode(0); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.03);
      g.gain.setValueAtTime(gain * 0.9, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(a); o.connect(b); a.connect(g); b.connect(g); g.connect(out);
      o.start(t); o.stop(t + dur + 0.05); trem.start(t); trem.stop(t + dur + 0.05);
      noise(t, dur * 0.5, g, 0.25, { type: 'bandpass', freq: F2, Q: 2 });
    };
    let t = t0 + 0.25;
    for (let i = 0; i < 2; i++) {
      syl(t, 880, 1040, 0.32, 380, 2300, 1.6); t += 0.34;        // HEE (inhaled squeal)
      syl(t, 300, 210, 0.42, 700, 1100, 1.8); t += 0.48;         // HAW (rasping honk)
    }
    // BARK! — a short, yelping zebra bark
    syl(t + 0.05, 620, 300, 0.16, 900, 1700, 2.2);
    noise(t + 0.05, 0.12, out, 0.5, { type: 'bandpass', freq: 1200, Q: 1.5 });
    syl(t + 0.3, 560, 280, 0.14, 900, 1700, 2.0);
  };
  /** Head bite: wet crunch, bone snaps, a thud. */
  A.crunch = () => {
    if (!ctx) return; const t = ctx.currentTime;
    const out = gainNode(1.0, master);
    tone('sine', 90, t, 0.45, out, 1.0, { to: 30 });
    for (let i = 0; i < 9; i++) noise(t + i * 0.035 + R() * 0.02, 0.05, out, 0.6, { type: 'bandpass', freq: 700 + R() * 2200, Q: 2 });
    for (let i = 0; i < 4; i++) noise(t + 0.05 + i * 0.07, 0.015, out, 0.8, { type: 'highpass', freq: 3500 });
    noise(t, 0.6, out, 0.35, { type: 'lowpass', freq: 600, brown: true });
    tone('sawtooth', 1400, t + 0.02, 0.5, out, 0.12, { to: 500, filter: 'bandpass', ff: 1800, Q: 2 });
  };
  /** Clone Evan's electrical "glitch" buzz (spatial). */
  A.glitchBuzz = (pos, loud = 1) => {
    if (!ctx) return; const d = spot(pos, 0.3, 1.4 * loud); let t = ctx.currentTime;
    for (let i = 0; i < 7; i++) {
      const dur = 0.03 + R() * 0.09;
      tone('square', [60, 120, 90, 240][i % 4] * (1 + R() * 0.05), t, dur, d, 0.12, { filter: 'lowpass', ff: 2200 });
      if (R() < 0.5) noise(t, dur, d, 0.12, { type: 'bandpass', freq: 3000 + R() * 3000, Q: 4 });
      t += dur + R() * 0.05;
    }
  };
  A.step = (pos, gain = 0.4, heavy = 0) => {
    if (!ctx) return; const t = ctx.currentTime, d = spot(pos, 0.25 + heavy * 0.2, gain);
    noise(t, 0.09, d, 0.4, { type: 'lowpass', freq: 380 + heavy * 120 });
    tone('sine', 70 + R() * 15, t, 0.12, d, 0.35 + heavy * 0.5, { to: 35 });
    if (heavy) noise(t + 0.03, 0.02, d, 0.15, { type: 'highpass', freq: 4500 });
  };
  A.swing = (pos) => { if (!ctx) return; const t = ctx.currentTime; noise(t, 0.25, spot(pos, 0.1, 1.4), 0.4, { type: 'bandpass', freq: 600, to: 2200, Q: 1.2, attack: 0.08 }); };
  A.flashClick = () => { if (!ctx) return; const t = ctx.currentTime; noise(t, 0.012, master, 0.12, { type: 'highpass', freq: 3000 }); tone('square', 1800, t, 0.015, master, 0.02); };
  A.keyGet = () => {
    if (!ctx) return; const t = ctx.currentTime;
    for (let i = 0; i < 5; i++) tone('triangle', 2400 + R() * 1600, t + i * 0.04, 0.12, master, 0.05);
    tone('sine', 880, t + 0.05, 0.2, master, 0.08); tone('sine', 1318.5, t + 0.15, 0.3, master, 0.07);
  };
  A.unlock = (pos) => {
    if (!ctx) return; const t = ctx.currentTime, d = spot(pos, 0.3, 1.5);
    for (let i = 0; i < 3; i++) noise(t + i * 0.05, 0.02, d, 0.5, { type: 'bandpass', freq: 3500, Q: 3 });
    noise(t + 0.2, 0.08, d, 0.7, { type: 'bandpass', freq: 900, Q: 1.5 });
    tone('sine', 140, t + 0.2, 0.2, d, 0.5, { to: 60 });
  };
  A.nope = () => { if (!ctx) return; const t = ctx.currentTime; tone('square', 180, t, 0.12, master, 0.06, { filter: 'lowpass', ff: 900 }); tone('square', 140, t + 0.12, 0.2, master, 0.06, { filter: 'lowpass', ff: 900 }); };
  A.doorCreak = (pos) => {
    if (!ctx) return; const t = ctx.currentTime, d = spot(pos, 0.4, 1.2);
    const o = tone('sawtooth', 160, t, 1.0, d, 0.08, { to: 240, filter: 'bandpass', ff: 900, Q: 6, attack: 0.1 });
    const l = ctx.createOscillator(); l.frequency.value = 17; const lg = gainNode(25); l.connect(lg); lg.connect(o.osc.frequency); l.start(t); l.stop(t + 1.1);
  };
  A.boards = (pos) => {
    if (!ctx) return; const d = spot(pos, 0.3, 1.6); let t = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      noise(t, 0.12, d, 0.6, { type: 'bandpass', freq: 500 + R() * 600, Q: 1.2 });
      tone('sine', 110, t + 0.2, 0.25, d, 0.5, { to: 50 });
      noise(t + 0.2, 0.15, d, 0.4, { type: 'lowpass', freq: 900 });
      t += 0.35;
    }
  };
  A.curtain = (pos) => { if (!ctx) return; const t = ctx.currentTime; noise(t, 0.9, spot(pos, 0.2, 1.4), 0.3, { type: 'bandpass', freq: 1400, to: 500, Q: 0.7, attack: 0.15 }); };
  A.wirePlace = (pos) => { if (!ctx) return; const t = ctx.currentTime, d = spot(pos, 0.1, 1); tone('triangle', 220, t, 0.5, d, 0.2, { to: 330 }); noise(t, 0.05, d, 0.2, { type: 'highpass', freq: 2000 }); };
  A.lightsOut = () => {
    if (!ctx) return; const t = ctx.currentTime;
    tone('sine', 100, t, 0.5, master, 0.4, { to: 40 });
    noise(t, 0.08, master, 0.4, { type: 'bandpass', freq: 1200, Q: 1 });
    tone('sawtooth', 50, t, 1.4, master, 0.05, { to: 20, filter: 'lowpass', ff: 400 });
  };
  A.flicker = () => { if (!ctx) return; const t = ctx.currentTime; noise(t, 0.04, master, 0.1, { type: 'bandpass', freq: 2500, Q: 2 }); tone('square', 100, t, 0.05, master, 0.03); };
  A.cdTick = (last) => { if (!ctx) return; const t = ctx.currentTime; tone('sine', last ? 330 : 660, t, last ? 0.5 : 0.12, master, 0.07); };
  A.escape = () => {
    if (!ctx) return; const t = ctx.currentTime;
    noise(t, 2.5, master, 0.15, { type: 'bandpass', freq: 600, Q: 0.6, attack: 0.4 });
    [261.6, 329.6, 392, 523.3].forEach((f, i) => tone('triangle', f, t + 0.3 + i * 0.12, 2.2, master, 0.08, { attack: 0.05 }));
  };

  /* ---------------- per-frame ---------------- */
  A.update = (dt) => {
    if (!ctx || ctx.state !== 'running') return;
    updateMusic();
  };
  A.tick = (pos) => {
    if (!ctx) return; const t = ctx.currentTime, d = spot(pos, 0.05, 0.5);
    noise(t, 0.012, d, 0.12, { type: 'highpass', freq: 3500 });
    tone('sine', 2500 + R() * 300, t, 0.02, d, 0.02);
  };
})(window.LA);

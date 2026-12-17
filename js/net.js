/* =====================================================================
   net.js — peer-to-peer multiplayer over PeerJS (WebRTC data channels).
   No game server: the HOST's browser is the authority, up to 3 friends
   join with a 4-character room code. PeerJS's free public broker is only
   used to introduce the browsers to each other.

   LA.Net.host(look)        → Promise<code>
   LA.Net.join(code, look)  → Promise<slot>
   LA.Net.leave()
   LA.Net.send(msg)         client → host
   LA.Net.broadcast(msg, exceptSlot)   host → clients
   LA.Net.setLook(look)     update my look (roster resync)
   Events (LA.emit): 'net:msg' {slot, msg} · 'net:roster' players ·
                     'net:left' {slot, name} · 'net:closed' {reason}
   Messages are JSON objects with a short type tag `t`; every incoming
   message is treated as untrusted and validated by the receiver.
   ===================================================================== */
(function (LA) {
  'use strict';
  const PEERJS_URL = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
  const PREFIX = 'lordal-sn-';
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const MAX = 4, PROTO = 1, TIMEOUT = 8000, BEAT = 2000;

  let loading = null;
  function loadPeerJS() {
    if (window.Peer) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = PEERJS_URL; s.async = true;
      s.onload = () => (window.Peer ? res() : rej(new Error('PeerJS failed to initialise')));
      s.onerror = () => { loading = null; rej(new Error('Could not download PeerJS (check your connection)')); };
      document.head.appendChild(s);
    });
    return loading;
  }

  /** Optional self-hosted broker: ?peerHost=…&peerPort=…&peerPath=…&peerSecure=0 */
  function peerOptions() {
    const q = new URLSearchParams(location.search), o = { debug: 0 };
    if (q.get('peerHost')) {
      o.host = q.get('peerHost');
      if (q.get('peerPort')) o.port = +q.get('peerPort');
      o.path = q.get('peerPath') || '/';
      o.secure = q.get('peerSecure') ? q.get('peerSecure') !== '0' : location.protocol === 'https:';
    }
    return o;
  }

  const newCode = () => Array.from({ length: 4 }, () => ALPHA[(Math.random() * ALPHA.length) | 0]).join('');
  const cleanCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  const isObj = (m) => m && typeof m === 'object' && !Array.isArray(m) && typeof m.t === 'string';

  const Net = (LA.Net = {
    role: null, code: '', slot: 0, peer: null, conn: null,
    clients: new Map(),   // host: slot → {conn, look, seen}
    players: [],          // [{slot, look}] everyone, me included
    locked: false,        // host: a game is running → refuse new joiners
    look: null,
    get on() { return !!this.role; },
    get count() { return this.players.length; },

    /* ---------------- HOST ---------------- */
    async host(look) {
      await loadPeerJS();
      this.leave(true);
      this.look = LA.Look.sanitize(look);
      for (let attempt = 0; attempt < 6; attempt++) {
        const code = newCode();
        try {
          await this.openPeer(PREFIX + code);
          this.role = 'host'; this.code = code; this.slot = 0; this.locked = false;
          this.peer.on('connection', (c) => this.onConnection(c));
          this.rebuildRoster();
          this.startBeat();
          return code;
        } catch (e) {
          if (e && e.type === 'unavailable-id') continue; // that code is taken: roll again
          this.leave(true);
          throw new Error(friendly(e));
        }
      }
      throw new Error('Could not reserve a room code. Try again.');
    },

    openPeer(id) {
      return new Promise((res, rej) => {
        const P = window.Peer;
        const peer = id ? new P(id, peerOptions()) : new P(peerOptions());
        let opened = false;
        const to = setTimeout(() => { if (!opened) { try { peer.destroy(); } catch (e) { /* */ } rej({ type: 'timeout' }); } }, 12000);
        peer.on('open', () => { opened = true; clearTimeout(to); this.peer = peer; res(peer); });
        peer.on('error', (e) => {
          if (!opened) { clearTimeout(to); try { peer.destroy(); } catch (x) { /* */ } rej(e); return; }
          // after opening: only fatal errors matter; a lost broker connection doesn't kill live data channels
          if (e && (e.type === 'peer-unavailable')) { if (this.joinReject) this.joinReject(new Error('Room ' + this.pendingCode + ' was not found.')); return; }
          if (e && e.type === 'disconnected') return;
          console.warn('PeerJS:', e && e.type, e);
        });
        peer.on('disconnected', () => { try { if (!peer.destroyed) peer.reconnect(); } catch (e) { /* ignore */ } });
      });
    },

    onConnection(conn) {
      let slot = -1;
      conn.on('open', () => {
        const t = setTimeout(() => { if (slot < 0) try { conn.close(); } catch (e) { /* */ } }, 6000);
        conn.on('data', (raw) => {
          const m = parse(raw); if (!isObj(m)) return;
          if (slot < 0) {
            if (m.t !== 'hello') return;
            clearTimeout(t);
            if (this.locked) { safeSend(conn, { t: 'busy' }); setTimeout(() => conn.close(), 400); return; }
            for (let s = 1; s < MAX; s++) if (!this.clients.has(s)) { slot = s; break; }
            if (slot < 0) { safeSend(conn, { t: 'full' }); setTimeout(() => conn.close(), 400); return; }
            this.clients.set(slot, { conn, look: LA.Look.sanitize(m.look), seen: performance.now() });
            safeSend(conn, { t: 'welcome', slot, code: this.code, v: PROTO });
            this.rebuildRoster(); this.pushRoster();
            return;
          }
          const c = this.clients.get(slot); if (!c || c.conn !== conn) return;
          c.seen = performance.now();
          if (m.t === 'beat') return;
          if (m.t === 'look') { c.look = LA.Look.sanitize(m.look); this.rebuildRoster(); this.pushRoster(); return; }
          LA.emit('net:msg', { slot, msg: m });
        });
      });
      const drop = () => { if (slot >= 0) this.dropClient(slot, conn); };
      conn.on('close', drop); conn.on('error', drop);
    },

    dropClient(slot, conn) {
      const c = this.clients.get(slot); if (!c || (conn && c.conn !== conn)) return;
      this.clients.delete(slot);
      try { c.conn.close(); } catch (e) { /* */ }
      this.rebuildRoster(); this.pushRoster();
      LA.emit('net:left', { slot, name: c.look.name });
    },

    rebuildRoster() {
      if (this.role !== 'host') return;
      const list = [{ slot: 0, look: this.look }];
      for (const [slot, c] of this.clients) list.push({ slot, look: c.look });
      list.sort((a, b) => a.slot - b.slot);
      this.players = list;
      LA.emit('net:roster', list);
    },
    pushRoster() { this.broadcast({ t: 'roster', players: this.players }); },

    broadcast(msg, except) {
      if (this.role !== 'host') return;
      for (const [slot, c] of this.clients) if (slot !== except) safeSend(c.conn, msg);
    },
    sendTo(slot, msg) { const c = this.clients.get(slot); if (c) safeSend(c.conn, msg); },

    /* ---------------- CLIENT ---------------- */
    async join(code, look) {
      code = cleanCode(code);
      if (code.length !== 4) throw new Error('Room codes are 4 characters.');
      await loadPeerJS();
      this.leave(true);
      this.look = LA.Look.sanitize(look);
      try { await this.openPeer(null); } catch (e) { this.leave(true); throw new Error(friendly(e)); }
      this.pendingCode = code;
      return new Promise((res, rej) => {
        let settled = false;
        const fail = (err) => { if (settled) return; settled = true; clearTimeout(to); this.joinReject = null; this.leave(true); rej(err); };
        this.joinReject = fail;
        const to = setTimeout(() => fail(new Error('Room ' + code + ' did not answer. Check the code and try again.')), 12000);
        const conn = this.peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
        this.conn = conn;
        conn.on('open', () => safeSend(conn, { t: 'hello', look: this.look, v: PROTO }));
        conn.on('data', (raw) => {
          const m = parse(raw); if (!isObj(m)) return;
          this.seen = performance.now();
          if (!settled) {
            if (m.t === 'welcome' && m.slot >= 1 && m.slot < MAX) {
              settled = true; clearTimeout(to); this.joinReject = null;
              this.role = 'client'; this.code = code; this.slot = m.slot | 0;
              this.startBeat();
              res(this.slot);
            } else if (m.t === 'full') fail(new Error('Room ' + code + ' is full (4 Lord Als max).'));
            else if (m.t === 'busy') fail(new Error('Room ' + code + ' is mid-game. Wait for the round to end.'));
            return;
          }
          if (m.t === 'beat') return;
          if (m.t === 'roster' && Array.isArray(m.players)) {
            this.players = m.players.slice(0, MAX).filter((p) => p && p.slot >= 0 && p.slot < MAX).map((p) => ({ slot: p.slot | 0, look: LA.Look.sanitize(p.look) }));
            LA.emit('net:roster', this.players);
            return;
          }
          LA.emit('net:msg', { slot: 0, msg: m });
        });
        const closed = () => {
          if (!settled) { fail(new Error('Could not connect to room ' + code + '.')); return; }
          if (this.role === 'client') { this.leave(true); LA.emit('net:closed', { reason: 'The host left the room.' }); }
        };
        conn.on('close', closed); conn.on('error', closed);
      });
    },

    send(msg) { if (this.role === 'client' && this.conn) safeSend(this.conn, msg); },

    setLook(look) {
      this.look = LA.Look.sanitize(look);
      if (this.role === 'host') { this.rebuildRoster(); this.pushRoster(); }
      else if (this.role === 'client') this.send({ t: 'look', look: this.look });
    },

    /* ---------------- heartbeat / teardown ---------------- */
    startBeat() {
      clearInterval(this.beatI);
      this.seen = performance.now();
      this.beatI = setInterval(() => {
        const now = performance.now();
        if (this.role === 'host') {
          this.broadcast({ t: 'beat' });
          for (const [slot, c] of [...this.clients]) if (now - c.seen > TIMEOUT) this.dropClient(slot);
        } else if (this.role === 'client') {
          this.send({ t: 'beat' });
          if (now - this.seen > TIMEOUT) { this.leave(true); LA.emit('net:closed', { reason: 'Lost connection to the host.' }); }
        }
      }, BEAT);
    },

    leave(silent) {
      clearInterval(this.beatI);
      const wasOn = !!this.role;
      for (const c of this.clients.values()) { try { c.conn.close(); } catch (e) { /* */ } }
      this.clients.clear();
      if (this.conn) { try { this.conn.close(); } catch (e) { /* */ } }
      if (this.peer) { try { this.peer.destroy(); } catch (e) { /* */ } }
      this.peer = null; this.conn = null; this.role = null; this.code = ''; this.slot = 0; this.players = []; this.locked = false;
      if (wasOn && !silent) LA.emit('net:roster', []);
    },

    nameOf(slot) {
      const p = this.players.find((q) => q.slot === slot);
      return p ? p.look.name : 'Someone';
    },
  });

  function safeSend(conn, msg) {
    try { if (conn && conn.open) conn.send(msg); } catch (e) { /* channel closing */ }
  }
  function parse(raw) {
    if (typeof raw === 'string') { try { return JSON.parse(raw); } catch (e) { return null; } }
    return raw;
  }
  function friendly(e) {
    const t = e && e.type;
    if (t === 'browser-incompatible') return 'This browser does not support WebRTC multiplayer.';
    if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'timeout') return 'Could not reach the matchmaking server. Check your connection (or school/work firewall) and try again.';
    if (t === 'peer-unavailable') return 'That room was not found.';
    if (t === 'ssl-unavailable') return 'Multiplayer needs a secure (https) page.';
    return (e && e.message) || 'Multiplayer is unavailable right now.';
  }

  window.addEventListener('beforeunload', () => Net.leave(true));
})(window.LA);

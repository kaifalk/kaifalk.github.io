// Mehrspieler: Zug-Codes (komprimiert) und Direktverbindung über WebRTC
(() => {
  const AD = globalThis.AD, E = AD.engine;

  // ---------- Zug-Codes ----------
  const LIMIT = 24e6, pipe = async (bytes, stream) => { const r = new Blob([bytes]).stream().pipeThrough(stream).getReader(), parts = []; let n = 0; for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > LIMIT) { r.cancel(); throw new Error('Daten zu groß'); } parts.push(value); } const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
  const pack = obj => { const raw = new TextEncoder().encode(JSON.stringify(obj)); return pipe(raw, new CompressionStream('deflate-raw')); };
  const unpack = async bytes => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await pipe(bytes, new DecompressionStream('deflate-raw'))));
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  AD.codec = {
    pack, unpack,
    encode: async state => `AD1.${b64(await pack(state))}`,
    decode: async text => { const t = text.replace(/\s+/g, ''); if (!t.startsWith('AD1.')) throw new Error('Kein Zug-Code'); return E.sanitize(await unpack(unb64(t.slice(4)))); },
  };

  // ---------- Direktverbindung ----------
  // Der Host rechnet die Runde. Gäste schicken nur Befehle, der Host prüft sie und verteilt das Ergebnis.
  const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', ERR = { 'peer-unavailable': 'Kein Raum mit diesem Code gefunden.', network: 'Vermittlungsserver nicht erreichbar.', 'server-error': 'Vermittlungsserver antwortet nicht.', 'socket-error': 'Verbindung zum Vermittlungsserver unterbrochen.', 'socket-closed': 'Verbindung zum Vermittlungsserver unterbrochen.', 'browser-incompatible': 'Dieser Browser unterstützt kein WebRTC.', webrtc: 'Direktverbindung kam nicht zustande.' };
  class Net {
    constructor(app, opts) { this.app = app; this.opts = opts; this.gen = 0; this.reset(); addEventListener('pagehide', () => { this.broadcast({ type: 'BYE' }); try { this.peer?.destroy(); } catch {} }); }
    reset() { clearInterval(this.beat); this.role = null; this.peer = null; this.code = null; this.links = new Map(); this.link = null; this.waiting = false; this.info = null; this.gen++; }
    get active() { return this.role === 'host' ? [...this.links.values()].some(l => l.seat) : !!this.link?.seat; }
    status(m, k = '') { this.app.netStatus(m, k); }
    close(m) { this.broadcast({ type: 'BYE' }); const p = this.peer; for (const l of this.links.values()) if (l.seat) this.toBot(l.seat); this.reset(); setTimeout(() => { try { p?.destroy(); } catch {} }, 120); this.status(m || 'Nicht verbunden.'); this.app.netChanged(); }
    fail(m) { this.close(m); this.app.netError(); }
    makeCode() { return AD.ROOM_PREFIX + Array.from(crypto.getRandomValues(new Uint8Array(4)), v => ALPHA[v % 32]).join(''); }
    static clean(t) { let c = t.trim().toUpperCase(); if (/^[2-9A-HJ-NP-Z]{4}$/.test(c)) c = AD.ROOM_PREFIX + c; return /^AETHER-[2-9A-HJ-NP-Z]{4}$/.test(c) ? c : null; }
    host() { if (this.role) this.close(); this.role = 'host'; this.status('Raum wird geöffnet …', 'wait'); this.open(this.makeCode()); this.app.netChanged(); }
    join(code) { if (this.role) this.close(); this.role = 'guest'; this.code = code; this.status(`Verbinde mit ${code} …`, 'wait'); this.open(null); this.app.netChanged(); }
    open(id, tries = 0) {
      const gen = this.gen, live = () => gen === this.gen, peer = this.peer = id ? new AD.Peer(id, this.opts) : new AD.Peer(this.opts);
      peer.on('error', e => { if (!live()) return; if (e.type === 'unavailable-id' && tries < 5) { peer.destroy(); this.open(this.makeCode(), tries + 1); return; } if (this.active && /network|socket|server/.test(e.type)) return; if (this.role === 'host' && e.type === 'webrtc') return; this.fail(`${ERR[e.type] || 'Verbindungsfehler.'} Der Zug-Code unten funktioniert immer.`); });
      peer.on('disconnected', () => { if (live() && !peer.destroyed) setTimeout(() => { if (live() && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 2500); });
      if (this.role === 'host') { peer.on('open', rid => { if (!live()) return; this.code = rid; this.lobby(); }); peer.on('connection', c => live() && this.wire(c)); this.beat = setInterval(() => { for (const l of this.links.values()) { if (Date.now() - l.seen > 40000) this.lost(l); else this.send(l, { type: 'PING' }); } }, 4000); }
      else peer.on('open', () => { if (!live() || this.link) return; const dial = left => { const c = peer.connect(this.code, { reliable: true, serialization: 'binary' }); this.wire(c); setTimeout(() => { if (!live() || c.open || this.link?.c !== c) return; if (left < 1) { this.fail('Keine Antwort vom Host. Prüfe den Code oder nutze den Zug-Code.'); return; } this.link = null; try { c.close(); } catch {} dial(left - 1); }, 8000); }; dial(2); this.beat = setInterval(() => { const l = this.link; if (!l) return; if (l.c.open && Date.now() - l.seen > 40000) this.lost(l); else this.send(l, { type: 'PING' }); }, 4000); });
    }
    wire(c) {
      const l = { c, seat: null, ready: false, orders: null, seen: Date.now(), queue: Promise.resolve() }; if (this.role === 'host') this.links.set(c, l); else this.link = l; const mine = () => (this.role === 'host' ? this.links.get(c) === l : this.link === l);
      c.on('open', () => { if (mine() && this.role === 'host') l.queue = l.queue.then(() => this.welcome(l)); });
      // Nachrichten nacheinander abarbeiten, weil das Entpacken asynchron ist
      c.on('data', d => { if (!mine() || !d || typeof d !== 'object') return; l.seen = Date.now(); if (d.type !== 'PING') l.queue = l.queue.then(() => mine() && this.receive(l, d)).catch(() => {}); });
      const end = () => { if (mine()) this.lost(l); }; c.on('close', end); c.on('error', end);
    }
    send(l, m) { try { if (l.c.open) l.c.send(m); } catch {} }
    broadcast(m) { for (const l of this.role === 'host' ? this.links.values() : this.link ? [this.link] : []) this.send(l, m); }
    toBot(seat) { const p = E.player(this.app.state, seat); if (p) { p.kind = 'bot'; for (const q of p.pending) q.choice ??= 1; } }
    async welcome(l) {
      const s = this.app.state, taken = new Set([...this.links.values()].map(q => q.seat)), seat = s.players.find(p => p.alive && p.id !== s.playerId && !taken.has(p.id)); if (!seat) { this.send(l, { type: 'FULL' }); setTimeout(() => { try { l.c.close(); } catch {} }, 600); this.links.delete(l.c); return; }
      seat.kind = 'human'; l.seat = seat.id; await this.sync(l); this.app.toast(`${E.faction(s, seat.id).name} wird jetzt von einem Mitspieler geführt.`); this.lobby();
    }
    async sync(only) { if (this.role !== 'host') return; this.waiting = false; for (const l of this.links.values()) { l.ready = false; l.orders = null; } const z = await pack(this.app.state); for (const l of only ? [only] : this.links.values()) if (l.seat) this.send(l, { type: 'SYNC', seat: l.seat, z }); this.lobby(); }
    lobby() { if (this.role !== 'host') return; const l = [...this.links.values()].filter(q => q.seat), info = { ready: l.filter(q => q.ready).length + (this.waiting ? 1 : 0), total: l.length + 1 }; this.info = info; this.status(l.length ? `${l.length} Mitspieler verbunden. Code: ${this.code}` : `Raum offen. Code: ${this.code}`, l.length ? 'ok' : 'wait'); for (const q of l) this.send(q, { type: 'LOBBY', ...info }); this.app.netChanged(); }
    lost(l) {
      if (this.role === 'guest') { this.close('Verbindung zum Host beendet. Mit demselben Code kannst du wieder beitreten.'); this.app.netLost(); return; }
      if (!this.links.delete(l.c)) return; try { l.c.close(); } catch {} if (l.seat) { const name = E.faction(this.app.state, l.seat).name; this.toBot(l.seat); this.app.toast(`Mitspieler getrennt. ${name} spielt nun der Computer.`, 'warn'); } this.lobby(); this.tryResolve();
    }
    async receive(l, d) {
      if (d.type === 'BYE') { this.lost(l); return; }
      if (this.role === 'guest') {
        if (d.type === 'SYNC') { let s; try { s = E.sanitize(await unpack(new Uint8Array(d.z))); } catch { return; } if (!E.player(s, d.seat)) return; s.playerId = d.seat; l.seat = d.seat; this.waiting = false; this.status(`Verbunden mit ${this.code}. Du führst: ${E.faction(s, d.seat).name}.`, 'ok'); this.app.remoteState(s); this.app.netChanged(); }
        if (d.type === 'LOBBY') { this.info = { ready: +d.ready || 0, total: +d.total || 1 }; this.app.netChanged(); } if (d.type === 'FULL') this.fail('Gerade ist kein Platz frei. Nach einer Trennung dauert es bis zu einer Minute, bis ein Platz wieder frei wird.');
        return;
      }
      if (d.type === 'ORDERS' && l.seat && d.turn === this.app.state.turn) { try { l.orders = await unpack(new Uint8Array(d.z)); l.ready = true; } catch { return; } this.lobby(); this.tryResolve(); } if (d.type === 'RECALL') { l.ready = false; l.orders = null; this.lobby(); }
    }
    async endTurn() { this.waiting = true; if (this.role === 'guest') this.send(this.link, { type: 'ORDERS', turn: this.app.state.turn, z: await pack(E.extractOrders(this.app.state, this.app.state.playerId)) }); else { this.lobby(); this.tryResolve(); } this.app.netChanged(); }
    recall() { this.waiting = false; if (this.role === 'guest') this.send(this.link, { type: 'RECALL' }); else this.lobby(); this.app.netChanged(); }
    tryResolve() { const l = [...this.links.values()].filter(q => q.seat); if (!this.waiting || l.some(q => !q.ready)) return; for (const q of l) E.applyOrders(this.app.state, q.seat, q.orders); this.app.resolve(); this.sync(); }
  }
  AD.Net = Net;
})();

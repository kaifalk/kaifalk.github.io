// Spielszene: Kamera, Schiffe mit Detailstufen, Replay-Regie, Auswahl und Menübühne
(() => {
  const AD = globalThis.AD, { THREE } = AD.lib, C3 = AD.core, { map, toWorld, damp, clamp, smooth, Core, Ribbon, RIBBON_VS, additive, Sky, disposeTree, glowSprite } = C3, E = AD.engine;
  const { Planets, orbitRadius, bodyRadius } = AD.planets3d, { Tactical, Fx, WEAPON } = AD.effects, { ShipYard } = AD.ships;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), hyp = Math.hypot, SCALE = .62;
  const NEUTRAL = '#8a9bb0';

  class World {
    constructor(canvas, quality, hooks) {
      this.hooks = hooks; this.core = new Core(canvas, quality); const c = this.core;
      this.key = new THREE.DirectionalLight('#ffe9cf', 3.3); this.key.position.set(-.72, .62, -.35); this.fillL = new THREE.DirectionalLight('#6fa8dc', .75); this.fillL.position.set(.5, .8, .7); this.rim = new THREE.DirectionalLight('#9fd8ff', 0);
      c.scene.add(this.key, this.key.target, this.fillL, this.rim, this.rim.target, new THREE.HemisphereLight('#7fa6cc', '#2a1c16', .35));
      this.sky = new Sky(c); this.yard = new ShipYard(c); this.tac = new Tactical(c); this.planets = new Planets(c); this.fx = new Fx(c); this.fx.place = (x, y) => this.wreckSpot(x, y);
      this.mot = new Map(); this.views = new Map(); this.shipGroup = new THREE.Group(); c.scene.add(this.shipGroup);
      this.cam = { x: 0, z: 0, d: 900, yaw: 0, pitch: 1 }; this.goal = { ...this.cam }; this.vel = { x: 0, z: 0 }; this.mode = 'menu'; this.focus = V(); this.shift = 0; this.fogOn = 0;
      this.sel = []; this.selPlanet = null; this.hover = null; this.aim = null; this.rep = null; this.known = null; this.cinematic = true; this.actors = new Map(); this.groups = []; this.dim = new Map(); this.owners = new Map();
      this.stage = new THREE.Group(); c.scene.add(this.stage); this.applyShadow(); addEventListener('resize', () => c.resize());
    }
    applyShadow() { const q = this.core.q.shadow, k = this.key; k.castShadow = q > 0; if (q) { k.shadow.mapSize.set(q, q); const c = k.shadow.camera; c.left = c.bottom = -230; c.right = c.top = 230; c.near = 10; c.far = 1400; c.updateProjectionMatrix(); k.shadow.bias = -.0006; k.shadow.normalBias = .4; k.shadow.map?.dispose(); k.shadow.map = null; } }
    setQuality(q) { this.core.setQuality(q); this.applyShadow(); const faction = this.stageFaction; this.clearStage(); for (const v of this.planets.views.values()) disposeTree(v.g); this.planets.views.clear(); if (this.state) { this.sky.build(this.state.seed); this.tac.syncZones(this.state.nebulae); this.refresh(); } if (faction) this.showFaction(faction); }
    applyCalm(v) { this.calm = this.fx.calm = this.tac.calm = v; }
    get me() { return this.state.playerId; }
    colorOf(owner) { return owner ? AD.FACTIONS[E.player(this.state, owner)?.faction]?.color || NEUTRAL : NEUTRAL; }
    ownerOf(p) { return this.rep?.owners.has(p.id) ? this.rep.owners.get(p.id) : E.knownOwner(this.state, this.me, p); }

    // ---------- Zustand auf die Szene abbilden ----------
    setState(state, { reset = false } = {}) {
      if (this.rep) this.endReplay(true); const fresh = reset || !this.state || this.state.seed !== state.seed || this.state.size !== state.size || this.state.planets.length !== state.planets.length; this.state = state;
      if (fresh) {
        map.size = state.size; map.half = state.size / 2; for (const id of [...this.views.keys()]) this.dropView(id); this.mot.clear(); this.fx.clear(); this.fx.syncWrecks([]); this.tac.syncEchoes([]); this.tac.syncStorms([]);
        this.sel = []; this.selPlanet = null; this.known = null; this.planets.setGalaxy(state.planets); this.sky.build(state.seed); this.tac.syncZones(state.nebulae); this.core.camera.far = 60000; this.planets.dim = p => this.dim.get(p.id) ?? .3;
      } else { this.planets.list = state.planets; for (const v of this.planets.views.values()) v.data = state.planets.find(p => p.id === v.data.id) || v.data; }
      this.refresh();
    }
    refresh() {
      const s = this.state, me = this.me, vis = this.vis = E.visibility(s, me); this.src = vis.sources;
      this.planets.sync(p => this.colorOf(this.ownerOf(p))); this.tac.syncStorms(s.storms); const seen = (x, y, k = 1) => this.src.some(q => hyp(q.x - x, q.y - y) <= q.r * k), friend = id => E.relation(s, me, id) >= 4;
      this.fx.syncWrecks(s.wrecks.filter(w => seen(w.x, w.y, 1.1))); for (const v of this.fx.wrecks.values()) v.g.visible = true;
      this.tac.syncMines(s.mines.filter(m => friend(m.by)).map(m => ({ x: m.x, y: m.y, r: m.r, color: this.colorOf(m.by) }))); this.tac.syncJams(s.jams.filter(j => friend(j.by) || seen(j.x, j.y)).map(j => ({ x: j.x, y: j.y, radius: j.radius, color: this.colorOf(j.by) })));
      this.actors = new Map(vis.ships.map(h => [h.id, { id: h.id, cls: h.cls, owner: h.owner, masked: h.masked, x: h.x, y: h.y, show: true }])); this.tac.syncEchoes(vis.echoes); this.anchors = this.layout([...this.actors.values()]); this.sel = this.sel.filter(id => s.ships.some(h => h.id === id)); this.sensors();
      const now = new Set([...vis.ships.filter(h => !friend(h.owner)).map(h => h.id), ...vis.echoes.map(e => e.id)]); if (this.known && [...now].some(k => !this.known.has(k))) this.hooks.contact?.(vis); this.known = now;
    }
    // Mehrere Schiffe am selben Punkt verteilen sich auf Umlaufbahnen oder eine Formation.
    layout(list) {
      const g = new Map(), out = new Map(), sub = new Map();
      for (const a of [...list].sort((p, q) => (p.id < q.id ? -1 : 1))) { const pl = E.planetAt(this.state, a.x, a.y, 26), key = pl ? pl.id : `${Math.round(a.x / 14)}:${Math.round(a.y / 14)}`; if (!g.has(key)) g.set(key, { pl, list: [] }); g.get(key).list.push(a); const k = `${key}|${a.owner}`; if (!sub.has(k)) sub.set(k, { key: k, owner: a.owner, planet: pl, ids: [] }); sub.get(k).ids.push(a.id); }
      for (const { pl, list: l } of g.values()) l.forEach((a, i) => { const n = l.length; if (pl) out.set(a.id, { c: toWorld(pl.x, pl.y, 3), r: orbitRadius(pl) + (i % 3) * 8 + (a.cls === 'worldship' ? 16 : 0), ph: AD.hash(pl.id) % 6 + i / n * 6.2832, w: .07 }); else { const ring = Math.ceil((Math.sqrt(1 + 8 * i / 6) - 1) / 2), k = i ? (i - 3 * ring * (ring - 1) - 1) / (6 * ring) : 0; out.set(a.id, { c: toWorld(a.x, a.y, 3), r: ring * 13, ph: k * 6.2832, w: 0 }); } });
      this.groups = [...sub.values()]; return out;
    }
    anchorPos(an, t, o = V()) { const a = an.ph + t * an.w; return o.set(an.c.x + Math.cos(a) * an.r, an.c.y, an.c.z - Math.sin(a) * an.r); }
    gamePos(a) { const r = this.rep, p = r?.pos0.get(a.id); return p ? [p[0] + (a.x - p[0]) * r.move, p[1] + (a.y - p[1]) * r.move] : [a.x, a.y]; }
    sensors() {
      const src = this.src.map(q => { const a = q.ship && this.rep && this.actors.get(q.ship); const [x, y] = a ? this.gamePos(a) : [q.x, q.y]; return { x: x - map.half, z: y - map.half, r: q.r, gx: x, gy: y }; }); this.live = src; this.tac.setSources(src);
      const kn = E.player(this.state, this.me).known; for (const p of this.state.planets) this.dim.set(p.id, src.some(q => hyp(q.gx - p.x, q.gy - p.y) <= q.r) ? 1 : kn[p.id] ? .62 : .28); for (const v of this.planets.views.values()) v.visT = this.dim.get(v.data.id) === 1 ? 1 : .35;
      if (this.rep) for (const a of this.actors.values()) { if (a.owner === this.me || E.relation(this.state, this.me, a.owner) >= 4) { a.show = !a.hold; continue; } const [x, y] = this.gamePos(a); a.show = !a.hold && (this.rep.forced.has(a.id) || this.vis.ships.some(h => h.id === a.id) || src.some(q => hyp(q.gx - x, q.gy - y) <= q.r * (a.masked ? .16 : 1))); }
    }

    // ---------- Schiffe ----------
    motion(a) { let m = this.mot.get(a.id); if (!m) { m = { pos: null, vel: V(), yaw: 0, roll: 0, show: 0, seed: AD.hash(a.id) % 100 / 16, hist: [], acc: 0, scale: SCALE }; this.mot.set(a.id, m); } return m; }
    viewOf(a) {
      const f = E.player(this.state, a.owner)?.faction || 'sol', sig = `${f}:${a.cls}`; let v = this.views.get(a.id); if (v && v.sig !== sig) { this.dropView(a.id); v = null; } if (v) return v; if (this.made > 1) return null; this.made++;
      const m = this.yard.create(f, a.cls), u = { uWidth: { value: 1 }, uPx: { value: 1.2 }, uC: { value: new THREE.Color(AD.FACTIONS[f].plume) }, uA: { value: 1 } }, trail = new Ribbon(40, additive({ uniforms: u, vertexShader: RIBBON_VS, fragmentShader: 'uniform vec3 uC; uniform float uA; varying vec3 vA; void main(){ float x=abs(vA.x); float k=vA.y*vA.y; gl_FragColor=vec4((uC*exp(-x*x*5.)*(.25+k*.9)+vec3(1.)*exp(-x*x*40.)*k*k*.5)*k*uA*smoothstep(1.,.92,vA.y)*smoothstep(1.,.7,x),1.); }' })); trail.mesh.renderOrder = 6;
      v = { ...m, sig, f, u, trail, mask: null }; this.shipGroup.add(m.g, trail.mesh); this.views.set(a.id, v); return v;
    }
    dropView(id) { const v = this.views.get(id); if (!v) return; v.trail.dispose(); v.trail.mesh.material.dispose(); v.g.traverse(o => { for (const m of [o.material].flat()) if (m && !m.userData.shared) m.dispose(); }); v.g.removeFromParent(); this.views.delete(id); }
    sizeOf(a) { return (this.views.get(a.id)?.design.size || AD.ships.DIM[a.cls].L * .56) * (this.mot.get(a.id)?.scale || SCALE); }
    updateShips(dt, t) {
      const sc = SCALE * clamp(this.cam.d / 230, 1, 2.4), rep = this.rep, tmp = V(), list = [], camP = this.core.camera.position, ppu = this.ppu(); this.made = 0;
      for (const a of this.actors.values()) {
        const m = this.motion(a), an = this.anchors.get(a.id); if (!an) continue; const want = V(); let st = null;
        if (rep) { const k = rep.move; this.anchorPos(rep.anchors0.get(a.id) || an, t, want).lerp(this.anchorPos(an, t, tmp), k); want.y += Math.sin(k * Math.PI) * 10; st = rep.stage.get(a.id); if (st) want.copy(st.p); } else this.anchorPos(an, t, want);
        want.y += Math.sin(t * .9 + m.seed) * .9; if (!m.pos) m.pos = want.clone(); const prev = tmp.copy(m.pos), far = m.pos.distanceTo(want) > 1200; if (far) m.pos.copy(want); else m.pos.lerp(want, damp(st ? 3.4 : rep ? 7 : 2.6, dt)); m.vel.lerp(V().copy(m.pos).sub(prev).divideScalar(Math.max(dt, .001)), damp(8, dt)); if (far) m.vel.set(0, 0, 0);
        const sp = hyp(m.vel.x, m.vel.z), h = this.byId?.get(a.id); let yaw = m.yaw; if (st?.face) yaw = Math.atan2(st.face.x - m.pos.x, st.face.z - m.pos.z); else if (sp > 1.2) yaw = Math.atan2(m.vel.x, m.vel.z); else if (h && h.tx !== null && an.w === 0) yaw = Math.atan2(h.tx - h.x, h.ty - h.y);
        const dy = Math.atan2(Math.sin(yaw - m.yaw), Math.cos(yaw - m.yaw)), turn = dy * damp(a.cls === 'dreadnought' || a.cls === 'worldship' ? 2 : 4, dt); m.yaw += turn; m.roll += (clamp(-turn / Math.max(dt, .001) * .5, -.7, .7) - m.roll) * damp(3, dt);
        const on = a.show && !a.dead; m.show += ((on ? 1 : 0) - m.show) * damp(on ? 6 : 14, dt); if (a.dead) m.show = 0; m.sp = sp; m.scale = sc; const px = ppu / Math.max(1, camP.distanceTo(m.pos)) * this.sizeOf(a); if (m.show > .02) list.push({ a, m, px });
      }
      const near = list.filter(o => o.px > 6.5 || rep?.stage.has(o.a.id)).sort((p, q) => q.px - p.px).slice(0, this.core.q.ships), keep = new Set(near.map(o => o.a.id)); this.near = keep;
      for (const o of near) {
        const { a, m } = o, v = this.viewOf(a); if (!v) { keep.delete(a.id); continue; } v.g.visible = v.trail.mesh.visible = true; const s = m.scale * (.25 + .75 * m.show); v.g.scale.setScalar(s); v.g.position.copy(m.pos); v.g.rotation.set(Math.sin(t * .7 + m.seed) * .025, m.yaw, m.roll + Math.sin(t * .55 + m.seed) * .035, 'YXZ');
        if (v.mask !== a.masked) { v.mask = a.masked; v.setMask(a.masked); } const th = clamp(.22 + m.sp / 55, .22, 1.15); v.thrust.value += (th - v.thrust.value) * damp(5, dt);
        m.acc += dt; if (m.acc > .05 || !m.hist.length) { m.acc = 0; m.hist.push(m.pos.clone()); if (m.hist.length > 39) m.hist.shift(); } const pts = [], off = 40 - m.hist.length - 1; for (let i = 0; i < 39; i++) pts.push(m.hist[Math.max(0, i - off)]); pts.push(m.pos); v.trail.set(pts); v.u.uWidth.value = 1.6 * m.scale * AD.CLASSES[a.cls].scale; v.u.uA.value = m.show * (a.masked ? .12 : 1) * clamp(m.sp / 6, .12, 1.6);
      }
      for (const [id, v] of this.views) if (!keep.has(id)) { v.g.visible = v.trail.mesh.visible = false; const m = this.mot.get(id); if (m) m.hist.length = 0; if (this.views.size > this.core.q.ships + 20 || !this.actors.has(id)) this.dropView(id); }
      for (const id of [...this.mot.keys()]) if (!this.actors.has(id)) this.mot.delete(id);
      this.drawIcons(list, keep);
    }
    drawIcons(list, near) {
      const out = [], F = id => E.player(this.state, id)?.faction, seen = new Map(), used = new Map(), idx = this.tac.iconIdx, me = this.me;
      for (const { a, m } of list) { if (near.has(a.id)) continue; const key = this.rep ? a.id : this.groupKey?.get(a.id) || a.id; if (seen.has(key)) { seen.get(key).n++; continue; } const f = F(a.owner) || 'sol', o = { x: m.pos.x, y: m.pos.y, z: m.pos.z, n: 1, color: AD.FACTIONS[f].color, f, a, i: null }; const spot = `${Math.round(a.x / 30)}:${Math.round(a.y / 30)}`, k = used.get(spot) || 0; used.set(spot, k + 1); o.k = k; seen.set(key, o); }
      for (const o of seen.values()) { const an = this.anchors.get(o.a.id); if (!this.rep && an?.w) { const u = this.cam.d * .017; o.x = an.c.x + u + bodyRadius(E.planetAt(this.state, o.a.x, o.a.y, 26) || { biome: 'rock' }) * .8; o.z = an.c.z - u - o.k * this.cam.d * .02; } o.i = [idx[AD.FACTIONS[o.f].icon], clamp(9 + Math.sqrt(o.n) * 3.2 + (o.a.owner === me ? 2 : 0), 11, 24), o.a.masked ? .5 : 1, 0]; out.push(o); }
      this.iconSpots = out; this.tac.fill(this.tac.icons, out);
    }
    drawHalos() { const s = this.state, list = []; for (const p of s.planets) { const o = this.ownerOf(p); if (!o) continue; const w = toWorld(p.x, p.y), mine = o === this.me; list.push({ x: w.x, y: 0, z: w.z, color: this.colorOf(o), i: [bodyRadius(p) * (p.biome === 'gas' ? 2.35 : 1.75) * (p.starbase ? 1.12 : 1), p.starbase ? 20 : 14, (mine ? .95 : .75) * (this.dim.get(p.id) < 1 ? .55 : 1), p.siege > 0 && this.dim.get(p.id) === 1 ? 1 : 0] }); } this.tac.fill(this.tac.halos, list); }
    // Mündung eines echten Waffenpunkts in Weltkoordinaten
    muzzle(id, n) { const a = this.actors.get(id), m = this.mot.get(id), v = this.views.get(id); if (!m?.pos) return V(); const h = v?.design.hard, p = h?.length ? V(...h[n % h.length]) : V(0, 0, 3); return p.multiplyScalar(m.scale).applyAxisAngle(V(0, 1, 0), m.yaw).add(m.pos); }

    wreckSpot(x, y) { const pl = this.state.planets.find(p => hyp(p.x - x, p.y - y) < bodyRadius(p) + 24); if (!pl) return toWorld(x, y, 2); const a = (AD.hash(`${pl.id}:${x}:${y}`) % 628) / 100, r = orbitRadius(pl) + 26; return toWorld(pl.x, pl.y, 2).add(V(Math.cos(a) * r, 0, Math.sin(a) * r)); }

    // ---------- Replay ----------
    startReplay(events, onPhase, onEnd) {
      if (this.rep) this.endReplay(true); this.refresh(); const s = this.state, me = this.me, cues = [], cue = (t, fn) => cues.push({ t, fn }), snd = n => this.hooks.sound?.(n), fl = (p, m, c) => this.hooks.floater?.(p, m, c), ally = id => id === me || E.relation(s, me, id) >= 4;
      const seen = (x, y) => this.src.some(q => hyp(q.x - x, q.y - y) <= q.r * 1.05), all = new Map(), pos0 = new Map(), put = (e, x, y) => { if (e && e.cls !== 'base' && !all.has(e.id)) all.set(e.id, { ...e, x, y, show: ally(e.owner) }); };
      for (const h of s.ships) if (ally(h.owner) || seen(h.x, h.y)) put(h, h.x, h.y); const moves = events.filter(e => e.type === 'MOVE' && (ally(e.ship.owner) || seen(e.x1, e.y1) || seen(e.x2, e.y2))), fights = events.filter(e => e.type === 'BATTLE' && e.shots.length && (e.units.some(u => ally(u.owner)) || seen(e.x, e.y)));
      for (const e of fights) for (const u of e.units) put(u, e.x, e.y); for (const e of events) if (e.type === 'MINE' && e.dead && (ally(e.ship.owner) || seen(e.x, e.y))) put(e.ship, e.x, e.y); for (const e of moves) { put(e.ship, e.x2, e.y2); pos0.set(e.ship.id, [e.x1, e.y1]); }
      for (const e of events) if (e.type === 'JUMP' && all.has(e.ship.id) && !pos0.has(e.ship.id)) pos0.set(e.ship.id, [e.x2, e.y2]);
      const born = events.filter(e => (e.type === 'BUILD' || e.type === 'SPAWN') && all.has(e.ship.id)); for (const e of born) all.get(e.ship.id).hold = true;
      const list = [...all.values()], first = list.filter(a => !a.hold).map(a => ({ ...a, x: pos0.get(a.id)?.[0] ?? a.x, y: pos0.get(a.id)?.[1] ?? a.y })), rep = this.rep = { t: 0, move: 0, cues, i: 0, stage: new Map(), pos0, owners: new Map(), forced: new Set(), onPhase, onEnd, back: { ...this.goal }, cine: this.cinematic, user: false };
      rep.anchors0 = this.layout(first); this.actors = all; this.anchors = this.layout(list); this.tac.syncEchoes([]); for (const e of events) { if (e.type === 'CAPTURE') rep.owners.set(e.planet, e.old); if (e.type === 'RAZE') rep.owners.set(e.planet, e.old); if (e.type === 'COLONIZE' && !rep.owners.has(e.planet)) rep.owners.set(e.planet, null); } this.planets.sync(p => this.colorOf(this.ownerOf(p)));
      let T = .1, t0; const phase = (i, d) => { const at = T; cue(at, () => onPhase?.(i)); T += d; return at; }, at = (x, y, h = 6) => toWorld(x, y, h), P = id => s.planets.find(p => p.id === id);

      const ab = events.filter(e => ['ABILITY', 'JUMP', 'MINELAY', 'SPAWN'].includes(e.type) && (ally(e.by ?? e.ship?.owner) || seen(e.x ?? e.x2, e.y ?? e.y2))), cl = events.filter(e => e.type === 'CLOAK' && e.ship.owner === me); t0 = phase(0, ab.length || cl.length ? 1 : .25); if (cl.length) cue(t0, () => { snd('cloak'); cl.slice(0, 6).forEach(e => { const m = this.mot.get(e.ship.id); if (m?.pos) this.fx.wave(m.pos, '#a98bff', 26, .9); }); });
      ab.forEach((e, i) => cue(t0 + .05 + i * .08, () => {
        if (e.type === 'ABILITY') { this.fx.wave(at(e.x, e.y), this.colorOf(e.by), 110, 1.3); snd('ability'); fl(at(e.x, e.y, 14), AD.FACTIONS[E.player(s, e.by).faction].ab.name, 'gain'); const v = this.planets.views.get(E.planetAt(s, e.x, e.y)?.id); if (v) { v.pulse = 1.1; v.u.uGlow.value.set(this.colorOf(e.by)); } }
        if (e.type === 'JUMP') { const m = this.mot.get(e.ship.id); this.fx.warp(at(e.x1, e.y1), null, '#8fd0ff'); this.fx.warp(at(e.x2, e.y2), null, '#8fd0ff'); if (m) { m.pos = at(e.x2, e.y2, 4); m.hist.length = 0; } snd('warp'); } if (e.type === 'MINELAY') this.fx.wave(at(e.x, e.y), this.colorOf(e.by), 70, 1); if (e.type === 'SPAWN') this.arrive(e, snd);
      }));

      t0 = phase(1, moves.length ? 2.6 : .25); if (moves.length) { rep.mt = t0 + .1; rep.md = 2.2; cue(t0, () => { if (moves.some(e => e.ship.owner === me)) snd('warp'); moves.slice(0, 24).forEach(e => { const m = this.mot.get(e.ship.id); if (m?.pos && m.show > .4 && !e.ship.masked && this.near?.has(e.ship.id)) this.fx.warp(m.pos.clone(), null, AD.FACTIONS[E.player(s, e.ship.owner).faction].plume); }); }); }

      const storms = events.filter(e => e.type === 'STORM'), hits = events.filter(e => e.type === 'STORMHIT' && ally(e.ship.owner)), mines = events.filter(e => e.type === 'MINE' && (ally(e.ship.owner) || seen(e.x, e.y))); t0 = phase(2, mines.length ? 1.8 : hits.length ? 1.2 : .5); storms.forEach(e => { const v = this.tac.storms.get(e.id); if (v) { v.goal.copy(toWorld(e.x1, e.y1)); v.g.position.copy(v.goal); cue(t0, () => v.goal.copy(toWorld(e.x2, e.y2))); } });
      hits.slice(0, 12).forEach((e, i) => cue(t0 + .3 + i * .07, () => { const m = this.mot.get(e.ship.id); if (m?.show > .4) { snd('zap'); this.fx.arcs(() => m.pos, 9 * m.scale); fl(m.pos, `−${e.d} Schilde`, 'storm'); } })); mines.slice(0, 14).forEach((e, i) => cue(t0 + .4 + i * .09, () => { const m = this.mot.get(e.ship.id), q = m?.pos?.clone() || at(e.x, e.y); this.fx.explode(q, e.dead ? .9 : .4); snd('boom'); fl(q, `−${e.d} Mine`, 'loss'); if (e.dead && this.actors.get(e.ship.id)) this.actors.get(e.ship.id).dead = true; }));

      // Gefechte: höchstens fünf mit Kamerafahrt, eigene zuerst; der Rest blitzt nur an Ort und Stelle auf
      t0 = phase(3, fights.length ? .1 : .15); const own = fights.filter(e => e.units.some(u => u.owner === me)).sort((a, b) => b.units.length - a.units.length), main = own.slice(0, 5), side = fights.filter(e => !main.includes(e)), rate = clamp(3.2 / Math.max(1, main.length), .55, 1);
      side.forEach((e, i) => cue(t0 + .2 + (i % 8) * .15, () => { const q = at(e.x, e.y, 8); this.fx.explode(q, .5); e.down.forEach(d => { const a = this.actors.get(d[0]); if (a) a.dead = true; }); })); for (const e of fights) if (e.down.length) for (const w of this.fx.wrecks.values()) if (hyp(w.x - e.x, w.y - e.y) < 60) w.g.visible = w.fresh = false;
      for (const e of main) T = this.battle(e, T, rate, cue, snd, fl); const landing = events.some(e => e.type === 'INVADE' && (ally(e.by) || ally(e.owner))); if (main.length) { cue(T, () => { rep.stage.clear(); if (!landing) this.cineBack(); }); T += landing ? .1 : .5; } cue(T, () => { for (const w of this.fx.wrecks.values()) w.g.visible = true; });

      const col = events.filter(e => ['COLONIZE', 'CAPTURE', 'INVADE', 'RAZE', 'FIND', 'SALVAGE', 'ANOMALY'].includes(e.type) && (ally(e.owner) || ally(e.by) || ally(e.old) || seen(e.x, e.y))); const inv = col.filter(e => e.type === 'INVADE' && (ally(e.by) || ally(e.owner))).sort((a, b) => main.some(m => m.planet === b.planet) - main.some(m => m.planet === a.planet)); t0 = phase(4, inv.length ? 2.2 : col.length ? 1.6 : .2);
      col.forEach((e, i) => cue(t0 + (e.type === 'INVADE' ? 0 : .5) + Math.min(1, i * .08), () => {
        const c = at(e.x, e.y, 4), v = this.planets.views.get(e.planet), R = e.planet ? bodyRadius(P(e.planet)) : 10; if (e.type === 'INVADE') { for (let k = 0; k < 7; k++) this.fx.bolt(() => c.clone().add(V(Math.cos(k) * (R + 40), 18, Math.sin(k) * (R + 40))), () => c.clone().add(V(Math.cos(k + .4) * R * .8, R * .5, Math.sin(k + .4) * R * .8)), this.colorOf(e.by), 'torpedo', .5 + k * .05, () => this.fx.sparks(c.clone().add(V(Math.cos(k + .4) * R * .8, R * .5, Math.sin(k + .4) * R * .8)), '#ffb060', 14, 12, .5)); snd('launch'); if (!e.ok) fl(c, 'Landung abgewehrt', e.owner === me ? 'gain' : 'loss'); return; }
        if (e.type === 'FIND' || e.type === 'ANOMALY') { if (e.by === me) { this.fx.wave(c, '#ffd27a', 60, 1.2); fl(c, e.type === 'FIND' ? e.title : 'Fund entdeckt', 'gain'); snd('ping'); } return; } if (e.type === 'SALVAGE') { if (e.by === me) fl(c, 'Wrack geborgen', 'gain'); return; }
        rep.owners.delete(e.planet); this.planets.sync(p => this.colorOf(this.ownerOf(p))); const o = this.ownerOf(P(e.planet)), k = this.colorOf(o); if (v) { v.pulse = 1.3; v.u.uGlow.value.set(k); } this.fx.wave(c, k, 130, 1.6); if (e.type === 'RAZE') { this.fx.explode(c.clone().setY(R), 1.4); snd('boom'); fl(c, 'Welt zerstört', 'loss'); } else { const good = e.owner === me; fl(c, e.type === 'CAPTURE' ? (good ? 'Erobert' : e.old === me ? 'Verloren' : 'Besitzer wechselt') : good ? 'Kolonie gegründet' : 'Neue fremde Kolonie', good ? 'gain' : e.old === me ? 'loss' : 'storm'); if (good) snd('colony'); else if (e.old === me) snd('alert'); }
      })); if (inv.length) cue(t0, () => { const e = inv[0]; if (rep.cine && !rep.user) this.goal = { x: e.x - map.half, z: e.y - map.half, d: 230, yaw: this.goal.yaw, pitch: .7 }; }), cue(t0 + 2.1, () => this.cineBack());

      const eco = events.find(e => e.type === 'ECON' && e.by === me), bl = born.filter(e => e.type === 'BUILD' && ally(e.ship.owner)); t0 = phase(5, bl.length ? 1.3 : .7); if (eco) cue(t0, () => { const h = P(E.player(s, me).home); if (h && h.owner === me) fl(at(h.x, h.y, 12), `${eco.cr >= 0 ? '+' : ''}${eco.cr} CR`, eco.cr >= 0 ? 'gain' : 'loss'); }); born.filter(e => e.type === 'BUILD').forEach((e, i) => cue(t0 + .15 + Math.min(.8, i * .1), () => this.arrive(e, snd)));
      rep.end = T + .1; cues.sort((a, b) => a.t - b.t);
    }
    arrive(e, snd) { const a = this.actors.get(e.ship.id); if (!a) return; a.hold = false; const m = this.mot.get(a.id); if (a.owner === this.me) { if (m?.pos) this.fx.warp(m.pos.clone(), null, AD.FACTIONS[E.player(this.state, a.owner).faction].plume); snd('launch'); } }
    // Ein Gefecht: aufstellen, drei Schusswechsel, Verluste. Beschuss einer Welt geht sichtbar auf ihre Oberfläche.
    battle(e, T, rate, cue, snd, fl) {
      const s = this.state, rep = this.rep, me = this.me, pl = e.planet && s.planets.find(p => p.id === e.planet), base = e.units.find(u => u.cls === 'base'), ships = e.units.filter(u => u.cls !== 'base'), bow = base?.owner, sideOf = id => (bow ? (E.relation(s, id, bow) !== 0 || id === bow ? 1 : 0) : id === ships[0].owner || E.relation(s, id, ships[0].owner) !== 0 ? 0 : 1), S = [[], []]; for (const u of ships) S[sideOf(u.owner)].push(u); const big = u => AD.CLASSES[u.cls].scale;
      cue(T, () => {
        const yaw = this.goal.yaw, right = V(Math.cos(yaw), 0, -Math.sin(yaw)), front = V(Math.sin(yaw), 0, Math.cos(yaw)), n = Math.max(S[0].length, S[1].length), wide = Math.min(70, 10 + n * 4.5), c = toWorld(e.x, e.y, 12), R = pl ? orbitRadius(pl) : 0; if (pl) c.copy(toWorld(pl.x, pl.y, 12));
        const place = (l, x, dir) => { l.sort((a, b) => big(b) - big(a)).slice(0, 26).forEach((u, i) => { const cols = Math.ceil(Math.sqrt(Math.min(26, l.length) * 1.6)), r = Math.floor(i / cols), k = i % cols - (Math.min(cols, l.length) - 1) / 2, gap = 13 + big(u) * 5, p = c.clone().addScaledVector(right, x - dir * r * 17).addScaledVector(front, k * gap); p.y += (i % 2) * 5 + r * 4; rep.stage.set(u.id, { p, face: p.clone().addScaledVector(right, dir * 80) }); rep.forced.add(u.id); }); };
        const near = pl ? s.planets.find(p => hyp(p.x - e.x, p.y - e.y) < 60) : null; if (pl) { place(S[1], -(R + 14), -1); place(S[0], -(R + (S[1].length ? 78 : 62)), 1); } else { const q = E.planetAt(s, e.x, e.y, 60); if (q) c.copy(toWorld(q.x, q.y, 12)).addScaledVector(front, orbitRadius(q) + 30); place(S[0], -36, 1); place(S[1], 36, -1); }
        const f = pl ? c.clone().addScaledVector(right, -(R + 40) * .55) : c; if (rep.cine && !rep.user) this.goal = { x: f.x, z: f.z, d: (pl ? 190 : 140) + wide * 1.5, yaw: yaw + .22, pitch: .56 }; this.sensors();
      });
      let at = T + .95; const rounds = [0, 1, 2].map(r => ({ shots: e.shots.filter(q => q[3] === r), down: e.down.filter(q => q[2] === r) })).filter(r => r.shots.length), F = id => E.player(s, e.units.find(u => u.id === id)?.owner)?.faction || 'sol', center = () => toWorld(pl.x, pl.y, 0), hurt = !!e.hit;
      rounds.forEach((r, ri) => {
        const step = .95 * rate, vis = r.shots.slice(0, Math.round(16 + 10 * this.core.q.parts)), sum = new Map(); for (const q of r.shots) sum.set(q[1], (sum.get(q[1]) || 0) + q[2]);
        vis.forEach((q, i) => cue(at + i / vis.length * step * .7, () => {
          const [u, t] = q, from = this.mot.get(u), to = this.mot.get(t), fac = F(u), col = WEAPON[fac].color, bs = base && t === base.id, src = base && u === base.id; if ((!from?.pos && !src) || (!to?.pos && !bs)) return;
          const mz = src ? (() => { const d = to.pos.clone().sub(center()).normalize(), p = center().addScaledVector(d, bodyRadius(pl) * 1.02); return () => p; })() : () => this.muzzle(u, i), k = WEAPON[fac].kind; snd(k === 'torpedo' ? 'torpedo' : k === 'plasma' ? 'plasma' : 'laser');
          if (bs) { const spot = center().addScaledVector(from.pos.clone().sub(center()).normalize().add(V((Math.sin(i * 7) * .5), Math.cos(i * 5) * .3 + .2, Math.sin(i * 3) * .5)).normalize(), bodyRadius(pl) * 1.02), shielded = e.hit && e.hit[0] > 0 && ri === 0; this.fx.fire(fac, mz, () => spot, () => { snd('impact'); if (shielded) this.fx.shield(center, from.pos, bodyRadius(pl) * 1.16, '#7fc8ff'); else this.fx.explode(spot, .28); }); }
          else this.fx.fire(fac, mz, () => to.pos, () => { if (!to.pos) return; const a = this.actors.get(t); if (i < 14) this.fx.shield(() => to.pos.clone(), src ? center() : from.pos, this.sizeOf(a) * 1.15, col); else this.fx.sparks(to.pos, col, 10, 10, .4); snd('impact'); });
        })); at += step;
        cue(at - .12, () => { for (const [id, d] of sum) { if (base && id === base.id) continue; const m = this.mot.get(id); if (m?.pos) fl(m.pos, `−${d}`, e.units.find(u => u.id === id)?.owner === me ? 'loss' : 'hit'); } });
        r.down.forEach((d, i) => cue(at + .03 + i * .1, () => { const m = this.mot.get(d[0]), a = this.actors.get(d[0]); if (!a) return; const p = m?.pos?.clone() || toWorld(e.x, e.y, 8); a.dead = true; this.fx.explode(p, clamp(big(a) * .85, .55, 1.9)); snd('boom'); })); at += Math.min(.5, r.down.length * .1) * rate + .1;
      });
      cue(at, () => { for (const id of e.took) { const m = this.mot.get(id); if (m?.pos) { this.fx.wave(m.pos, '#ffc040', 40, 1); fl(m.pos, 'Geentert', 'gain'); } } if (hurt && pl) { const [sh, df, bd, dead] = e.hit, parts = [sh > 0 && `Schild −${Math.round(sh)}`, df > 0 && `Geschütze −${df}`, bd > 0 && `Gebäude −${bd}`, dead > 0 && `${dead} Opfer`].filter(Boolean); if (parts.length) fl(center().setY(bodyRadius(pl)), parts.join(', '), pl.owner === me || base.owner === me ? 'loss' : 'hit'); } for (const w of this.fx.wrecks.values()) if (hyp(w.x - e.x, w.y - e.y) < 60 && !w.g.visible) { w.g.visible = true; w.k = 0; w.heat = 4; } });
      at += .75 * rate + .25; cue(at, () => { for (const u of ships) rep.stage.delete(u.id); }); return at;
    }
    cineBack() { const r = this.rep; if (r && !r.user) this.goal = { ...r.back }; }
    endReplay(silent) { const r = this.rep; if (!r) return; this.rep = null; if (!r.user) this.goal = { ...r.back }; if (silent) this.fx.clear(); this.refresh(); for (const v of this.fx.wrecks.values()) if (silent) v.k = 1; for (const t of this.state.storms) this.tac.storms.get(t.id)?.goal.copy(toWorld(t.x, t.y)); r.onEnd?.(); }
    updateReplay(dt) { const r = this.rep; if (!r) return; r.t += dt; r.move = r.md ? smooth((r.t - r.mt) / r.md) : 1; while (this.rep === r && r.i < r.cues.length && r.cues[r.i].t <= r.t) r.cues[r.i++].fn(); if (this.rep !== r) return; if (r.md && r.t < r.mt + r.md + .3) this.sensors(); if (r.t >= r.end) this.endReplay(false); }

    // ---------- Kurs, Auswahl, Zeiger ----------
    targetPoint(x, y) { const p = E.planetAt(this.state, x, y); return toWorld(x, y, p ? bodyRadius(p) * .9 + 5 : 2); }
    radiusAt(x, y) { const p = E.planetAt(this.state, x, y); return p ? bodyRadius(p) : 9; }
    updateOverlay() {
      const s = this.state, tac = this.tac, on = !this.rep, id = this.sel[0], ship = on && id && s.ships.find(h => h.id === id && h.owner === this.me), m = ship && this.mot.get(id), h = this.hover; let course = null; this.course = this.preview = null;
      if (this.aim) { const a = this.aim; tac.setPreview(null); tac.setRange(a.from ? toWorld(a.from.x, a.from.y) : h && a.cursor ? V(h.wx, 0, h.wz) : null, a.from ? a.range : a.cursor); }
      else if (m?.pos) {
        tac.setRange(toWorld(ship.x, ship.y), E.speed(s, ship) * (E.inNebula(s, ship.x, ship.y) ? .7 : 1)); const c = ship.tx !== null ? E.course(s, ship, ship.tx, ship.ty) : null;
        if (c?.eta > 0) { const D = hyp(ship.tx - ship.x, ship.ty - ship.y) || 1; course = { from: m.pos, to: this.targetPoint(ship.tx, ship.ty), fractions: c.stops.map(q => clamp(hyp(q.x - ship.x, q.y - ship.y) / D, 0, 1)) }; this.course = { eta: c.eta, dry: c.dry, at: course.to, r: this.radiusAt(ship.tx, ship.ty) }; }
        if (h && !h.ship) { const [x, y] = h.planet ? [h.planet.x, h.planet.y] : [clamp(h.x, 20, s.size - 20), clamp(h.y, 20, s.size - 20)]; if (x !== ship.tx || y !== ship.ty) { const to = this.targetPoint(x, y), k = `${ship.id}:${x}:${y}`; tac.setPreview(m.pos, to); if (this.pk !== k) { this.pk = k; this.pc = E.course(s, ship, x, y); } this.preview = { at: to, r: this.radiusAt(x, y), eta: this.pc.eta, dry: this.pc.dry }; } else tac.setPreview(null); } else tac.setPreview(null);
      } else { tac.setRange(null); const y = on && this.yardSel(); if (y?.rally) { const w = toWorld(y.x, y.y, 6); tac.setPreview(w, this.targetPoint(y.rally.x, y.rally.y)); } else tac.setPreview(null); }
      tac.setCourse(course); const lines = new Map(); if (on) for (const q of s.ships) if (q.owner === this.me && q.id !== id && q.tx !== null) { const k = `${Math.round(q.x / 20)}:${Math.round(q.y / 20)}>${q.tx}:${q.ty}`, mm = this.mot.get(q.id); if (mm?.pos && !lines.has(k) && lines.size < 36) lines.set(k, { from: mm.pos, to: this.targetPoint(q.tx, q.ty) }); } tac.setOthers([...lines.values()]);
      const ring = tac.select, pv = this.selPlanet && s.planets.find(p => p.id === this.selPlanet); ring.visible = false; if (m?.pos) { ring.visible = true; ring.position.copy(m.pos); ring.scale.setScalar(Math.max(this.sizeOf(this.actors.get(id) || { id, cls: ship.cls }) * 1.6, this.cam.d * .012)); } else if (pv) { ring.visible = true; ring.position.copy(toWorld(pv.x, pv.y, .7)); ring.scale.setScalar(Math.max(bodyRadius(pv) * 1.95, this.cam.d * .016)); }
      tac.pu.uCur.value.set(h ? h.wx : 1e5, h ? h.wz : 0, h && on ? 1 : 0);
    }
    yardSel() { return this.state.planets.find(p => p.id === this.selPlanet && p.owner === this.me && p.starbase) || null; }
    ppu() { return this.core.height / (2 * Math.tan(this.core.camera.fov * Math.PI / 360)); }
    project(p) { const q = V().copy(p).project(this.core.camera); return { x: (q.x * .5 + .5) * this.core.width, y: (-q.y * .5 + .5) * this.core.height, z: q.z }; }
    pxPerUnit(p) { return this.ppu() / Math.max(1, this.core.camera.position.distanceTo(p)); }
    ground(cx, cy) { const c = this.core.camera, d = V(cx / this.core.width * 2 - 1, 1 - cy / this.core.height * 2, .5).unproject(c).sub(c.position).normalize(); if (d.y > -.02) return null; const k = -c.position.y / d.y; return k > 30000 ? null : { wx: c.position.x + d.x * k, wz: c.position.z + d.z * k }; }
    pick(cx, cy) {
      const me = this.me; let ship = null, best = 1e9; const test = (p, r, a) => { const q = this.project(p); if (q.z > 1) return; const d = hyp(q.x - cx, q.y - cy); if (d < r) { const w = d - (a.owner === me ? 1000 : 0); if (w < best) { best = w; ship = a; } } };
      for (const a of this.actors.values()) { const m = this.mot.get(a.id); if (m?.pos && m.show > .3 && this.near?.has(a.id)) test(m.pos, Math.max(15, this.sizeOf(a) * this.pxPerUnit(m.pos) * .85), a); } for (const o of this.iconSpots || []) test(V(o.x, o.y, o.z), 13, o.a);
      let planet = null; best = 1e9; for (const p of this.state.planets) { const w = toWorld(p.x, p.y), q = this.project(w); if (q.z > 1) continue; const d = hyp(q.x - cx, q.y - cy), r = Math.max(13, bodyRadius(p) * this.pxPerUnit(w) * 1.08); if (d < r && d < best) { best = d; planet = p; } }
      const g = this.ground(cx, cy); if (!g && !planet && !ship) return null; const wx = g ? g.wx : planet ? planet.x - map.half : 0, wz = g ? g.wz : planet ? planet.y - map.half : 0; return { ship, planet, wx, wz, x: Math.round(wx + map.half), y: Math.round(wz + map.half), ground: !!g };
    }

    // ---------- Kamera ----------
    jump(x, y, d, instant) { Object.assign(this.goal, { x: x - map.half, z: y - map.half }); if (d) this.goal.d = d; this.vel.x = this.vel.z = 0; this.limit(); if (instant) this.cam = { ...this.goal }; }
    home(instant) { const s = this.state, p = E.player(s, this.me), o = s.planets.find(w => w.id === p.home && w.owner === this.me) || s.planets.find(w => w.owner === this.me) || s.ships.find(h => h.owner === this.me && h.cls === 'worldship') || s.ships.find(h => h.owner === this.me) || s.planets[0]; this.goal.yaw = 0; this.goal.pitch = 1; this.jump(o.x, o.y + 40, 760, instant); }
    overview() { const g = this.goal; g.yaw = 0; g.pitch = 1.25; this.jump(map.half, map.half + map.size * .03, map.size * 1.5 * Math.max(1, 1.5 / this.core.camera.aspect)); }
    user() { if (this.rep) this.rep.user = true; }
    pan(dx, dy) { this.user(); const g = this.goal, k = g.d * 2 * Math.tan(this.core.camera.fov * Math.PI / 360) / this.core.height, s = Math.sin(g.yaw), c = Math.cos(g.yaw), fy = dy / Math.max(.45, Math.sin(g.pitch)), x = -(dx * c + fy * s) * k, z = -(-dx * s + fy * c) * k; g.x += x; g.z += z; this.limit(); return [x, z]; }
    fling(vx, vz) { this.vel.x = clamp(vx, -this.goal.d * 3, this.goal.d * 3); this.vel.z = clamp(vz, -this.goal.d * 3, this.goal.d * 3); }
    rotate(dx, dy) { this.user(); this.goal.yaw -= dx * .005; this.goal.pitch += dy * .004; this.limit(); }
    zoom(f, cx, cy) { this.user(); const g = this.goal, old = g.d; g.d = clamp(g.d * f, 80, map.size * 1.7); const p = cx !== undefined && this.ground(cx, cy); if (p && f < 1) { const k = 1 - g.d / old; g.x += (p.wx - this.cam.x) * k; g.z += (p.wz - this.cam.z) * k; } this.limit(); }
    limit() { const g = this.goal, m = map.half + 80; g.x = clamp(g.x, -m, m); g.z = clamp(g.z, -m, m); g.pitch = clamp(g.pitch, .28, 1.52); }
    updateCamera(dt, t) {
      const c = this.core.camera, g = this.goal, k = damp(this.rep ? 2.8 : 10, dt);
      if (this.mode === 'menu') { const a = -.5 + Math.sin(t * .05) * .16, p = .2 + Math.sin(t * .037) * .05; c.position.set(140 * Math.cos(p) * Math.sin(a), 140 * Math.sin(p) + 4, 140 * Math.cos(p) * Math.cos(a)); c.lookAt(0, 2, 0); this.focus.set(0, 0, 0); this.setShift(this.core.width > 900 ? this.menuShift ?? -.2 : 0); this.cam.d = 140; c.updateMatrixWorld(); return; }
      if (hyp(this.vel.x, this.vel.z) > 2) { g.x += this.vel.x * dt; g.z += this.vel.z * dt; const f = Math.exp(-dt * 4.2); this.vel.x *= f; this.vel.z *= f; this.limit(); }
      for (const q of ['x', 'z', 'yaw', 'pitch']) this.cam[q] += (g[q] - this.cam[q]) * k; this.cam.d *= Math.pow(g.d / this.cam.d, k); this.focus.set(this.cam.x, 0, this.cam.z); const { d, yaw, pitch } = this.cam, sh = this.fx.shake * this.fx.shake * clamp(d / 260, .4, 1.6) * 3;
      c.position.set(this.cam.x + d * Math.cos(pitch) * Math.sin(yaw) + Math.sin(t * 61) * sh, d * Math.sin(pitch) + Math.sin(t * 53 + 1) * sh, this.cam.z + d * Math.cos(pitch) * Math.cos(yaw) + Math.sin(t * 47 + 2) * sh); c.lookAt(this.focus); this.setShift(0); c.updateMatrixWorld();
    }
    setShift(v) { if (Math.abs(v - this.shift) < 1e-4 && this.sw === this.core.width) return; this.shift = v; this.sw = this.core.width; const c = this.core; if (v) c.camera.setViewOffset(c.width, c.height, c.width * v, 0, c.width, c.height); else c.camera.clearViewOffset(); }

    // ---------- Menübühne ----------
    clearStage() { this.stage.children.slice().forEach(o => disposeTree(o)); this.stageShip = this.stageBody = null; }
    showFaction(f) {
      this.stageFaction = f; if (!this.stageBody) { const b = this.stageBody = this.planets.body('terra', 13, 30, .2); b.u.uCity.value = 1; const st = this.planets.station(30, '#4cc9ff'); st.rotation.set(.22, 0, -.12); b.g.add(st); b.station = st; b.g.position.set(10, -4, -34); this.stage.add(b.g); }
      if (this.stageShip) disposeTree(this.stageShip.g); const cls = { sol: 'frigate', vesper: 'corvette', valkyr: 'frigate', khyber: 'corvette', gilde: 'corvette', chrono: 'frigate', asche: 'worldship', zero: 'frigate', nyx: 'corvette', vortex: 'frigate' }[f], v = this.yard.create(f, cls), k = 17 / v.design.size; v.k = k; v.in = 0; v.thrust.value = .55; this.stage.add(v.g); this.stageShip = v; this.rim.color.set(AD.FACTIONS[f].color); return cls;
    }
    updateStage(dt, t) {
      const v = this.stageShip, b = this.stageBody; if (b) { b.mesh.rotation.y += dt * .012; if (b.mesh.userData.cloud) b.mesh.userData.cloud.rotation.y = b.mesh.rotation.y; b.station.rotation.y += dt * .03; b.mesh.updateWorldMatrix(true, false); const M = new THREE.Matrix4().extractRotation(b.mesh.matrixWorld); b.u.uRot.value.setFromMatrix4(M); b.mesh.getWorldPosition(b.u.uCenter.value); }
      if (v) { v.in = Math.min(1, v.in + dt * 1.6); const e = 1 - Math.pow(1 - v.in, 3); this.lift = (this.lift ?? 0) + ((this.setup ? 11 : 0) - (this.lift ?? 0)) * damp(4, dt); v.g.position.set(-6 - (1 - e) * 60, -5 + this.lift + Math.sin(t * .6) * 1.1, 32 - (1 - e) * 16); v.g.scale.setScalar(v.k); v.g.rotation.set(-.1 + Math.sin(t * .43) * .04, 1.0 + Math.sin(t * .21) * .14, .24 + Math.sin(t * .5) * .13, 'YXZ'); }
    }
    setMode(m) { this.mode = m; const menu = m === 'menu'; this.stage.visible = menu; this.planets.group.visible = this.tac.group.visible = this.shipGroup.visible = this.fx.group.visible = !menu; if (menu && this.stageFaction && !this.stageShip) this.showFaction(this.stageFaction); if (!menu) this.setShift(0); }

    frame(ms) {
      const dt = Math.min(ms / 1000, .1); this.core.adapt(ms); const t = this.core.time, cam = this.core.camera, menu = this.mode === 'menu'; if (!menu && this.state) this.updateReplay(dt); this.updateCamera(dt, t); this.yard.update(t);
      this.rim.intensity += ((menu ? 5.5 : 0) - this.rim.intensity) * damp(5, dt); if (menu) { this.rim.position.set(38, 26, -20); this.rim.target.position.set(-6, -4, 30); }
      if (this.key.castShadow) { this.key.target.position.copy(menu ? V(0, 0, 20) : this.focus); this.key.position.copy(this.key.target.position).add(V(-.72, .62, -.35).multiplyScalar(620)); } else if (!menu) { this.key.position.set(-.72, .62, -.35); this.key.target.position.set(0, 0, 0); }
      if (menu) { this.planets.time.value = t; this.planets.cam.value.copy(cam.position); this.updateStage(dt, t); }
      else if (this.state) {
        this.byId = new Map(this.state.ships.map(h => [h.id, h])); this.groupKey = new Map(this.groups.flatMap(g => g.ids.map(id => [id, g.key]))); this.updateShips(dt, t); const fr = (this.frustum ??= new THREE.Frustum()).setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)), sp = new THREE.Sphere(); this.planets.lod(cam, this.ppu(), p => { sp.center.copy(toWorld(p.x, p.y)); sp.radius = 90; return fr.intersectsSphere(sp); });
        this.planets.update(dt, t, cam.position); this.drawHalos(); this.updateOverlay(); this.tac.update(dt, t, cam, this.focus, cam.position.distanceTo(this.focus)); this.fx.zoom = clamp(this.cam.d / 300, 1, 2.2); this.fx.update(dt, t); for (const w of this.fx.wrecks.values()) if (w.home) w.g.position.lerp(w.home, damp(.6, dt));
      }
      this.sky.update(dt, t, this.focus); this.core.final.uniforms.uFlash.value = this.fx.flash; this.core.render(dt);
    }
    // Effekte und Modelle vorübersetzen, damit das erste Gefecht nicht stockt
    warm() {
      if (this.warmed) return; const fx = this.fx, g = this.warmed = new THREE.Group(), p = V(0, -500, 0), keep = fx.live, at = () => p.clone(); fx.live = []; fx.explode(p, 1); fx.shield(at, V(9, -500, 0), 5, '#fff'); fx.beam(at, () => V(9, -500, 0), '#fff'); fx.wave(p, '#fff', 5); fx.arcs(at, 5); fx.live.forEach(e => { if (e.obj) g.add(e.obj); }); fx.live = keep; fx.shake = fx.flash = 0; fx.light.intensity = 0;
      const v = this.yard.create('vesper', 'corvette'); v.setMask(true); g.add(v.g, this.yard.create('khyber', 'corvette').g); g.visible = false; this.core.scene.add(g); const r = this.core.renderer, prev = r.getRenderTarget(); r.setRenderTarget(this.core.composer.renderTarget1); if (r.extensions.has('KHR_parallel_shader_compile')) r.compileAsync(g, this.core.camera, this.core.scene).catch(() => {}); else r.compile(g, this.core.camera, this.core.scene); r.setRenderTarget(prev);
    }
  }
  AD.World = World;
})();

// Spielregeln: Zustand, Sicht, sechs Rundenphasen, Diplomatie, Computergegner
(() => {
  const AD = globalThis.AD, { CLASSES, FACTIONS, RES_KEYS, SeededRNG } = AD;
  const hyp = Math.hypot, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sum = (l, f) => { let s = 0; for (const x of l) s += f(x); return s; };
  const ROUNDS = 3;
  const E = (AD.engine = {});

  // ---------- Zugriff ----------
  E.player = (s, id) => s.players.find(p => p.id === id);
  E.faction = (s, id) => FACTIONS[E.player(s, id)?.faction] || FACTIONS.sol;
  E.mod = (s, id, k, d = 1) => E.faction(s, id).mods[k] ?? d;
  E.pair = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  E.relation = (s, a, b) => (a === b ? 5 : s.rel[E.pair(a, b)] ?? 1);
  E.atWar = (s, a, b) => !!a && !!b && a !== b && E.relation(s, a, b) === 0;
  E.planetAt = (s, x, y, r = 20) => s.planets.find(p => Math.abs(p.x - x) < r && Math.abs(p.y - y) < r && hyp(p.x - x, p.y - y) < r);
  E.shipName = (s, sh) => E.faction(s, sh.owner).ships[sh.cls] || CLASSES[sh.cls].name;
  E.rank = sh => { let r = 0; AD.RANKS.forEach((k, i) => { if ((sh.xp || 0) >= k.xp) r = i; }); return r; };
  E.stats = (s, sh) => {
    const c = CLASSES[sh.cls], m = E.faction(s, sh.owner).mods, b = 1 + AD.RANKS[E.rank(sh)].bonus;
    return { hull: Math.round(c.hull * (m.hull || 1) * b), shield: Math.round(c.shield * (m.shield || 1) * b), atk: Math.round(c.atk * (m.atk || 1) * b * 10) / 10, warp: Math.round(c.warp * (m.warp || 1) * 10) / 10, sensor: Math.round(s.config.sensorRange * c.sensor * (m.sensor || 1)), fuel: c.fuel };
  };
  E.shipCost = (s, id, cls) => Object.fromEntries(Object.entries(CLASSES[cls].cost).map(([k, v]) => [k, Math.round(v * E.mod(s, id, 'cost'))]));
  E.canPay = (p, cost) => Object.entries(cost).every(([k, v]) => p.res[k] >= v);
  E.pay = (p, cost) => { for (const [k, v] of Object.entries(cost)) p.res[k] -= v; };
  E.canMask = (s, sh) => E.player(s, sh.owner)?.faction === 'vesper' && !['dreadnought', 'freighter', 'worldship'].includes(sh.cls);
  E.inNebula = (s, x, y) => s.nebulae.some(n => hyp(n.x - x, n.y - y) < n.radius);
  E.yards = (s, id) => [...s.planets.filter(p => p.owner === id && p.starbase), ...s.ships.filter(h => h.owner === id && h.cls === 'worldship')];
  E.fleetCap = (s, id) => Math.round((14 + s.planets.filter(p => p.owner === id).length * 2) * E.mod(s, id, 'fleet'));
  E.fleetSize = (s, id) => s.ships.filter(h => h.owner === id).length;

  // ---------- Spielstart ----------
  E.newShip = (s, owner, cls, x, y, extra = {}) => {
    const sh = { id: `s${s.nextId++}`, cls, owner, x, y, tx: null, ty: null, hull: 0, shield: 0, fuel: 0, xp: 0, kills: 0, mask: false, masked: false, broken: false, colonize: cls !== 'dreadnought' && cls !== 'worldship', hold: false, fleet: 0, pace: 0, mine: false, bomb: CLASSES[cls].atk >= 20, invade: true, kits: cls === 'freighter' ? 3 : 0, ...extra };
    const st = E.stats(s, sh); sh.hull = st.hull; sh.shield = st.shield; sh.fuel = st.fuel; if (cls === 'worldship') { sh.queue = []; sh.rally = null; sh.pop = 420; }
    s.ships.push(sh); return sh;
  };
  E.create = ({ seed = 2027001, faction = 'sol', players = 2, size = 'balanced', preset = 'classic', victory = 'extinction', humans = 1 } = {}) => {
    const N = clamp(players, 2, 10), rng = new SeededRNG((seed ^ 0x51ed27) >>> 0), rest = rng.shuffle(AD.FACTION_KEYS.filter(f => f !== faction)), facs = [faction, ...rest].slice(0, N), g = AD.generateGalaxy(seed, facs, size, preset);
    const s = { v: 1, seed, turn: 1, playerId: 'p1', preset, victory, sizeKey: size, size: g.size, config: AD.baseConfig(preset), nextId: 1, players: [], planets: g.planets, ships: [], storms: g.storms, nebulae: g.nebulae, mines: [], jams: [], wrecks: [], rel: {}, offers: [], done: {}, winner: null, over: false, replay: [] };
    facs.forEach((f, i) => s.players.push({ id: `p${i + 1}`, faction: f, kind: i < humans ? 'human' : 'bot', alive: true, res: { cr: 500, cryo: 260, ti: 180, ae: 20, xe: 25 }, earned: 0, tech: 0, homeLost: null, board: 0, hunted: false, viewed: 1, kills: 0, lost: 0, cd: 0, cast: null, drill: 0, dip: [], opinion: {}, known: {}, seen: {}, pending: [], log: [], met: {} }));
    for (let a = 1; a <= N; a++) for (let b = a + 1; b <= N; b++) s.rel[E.pair(`p${a}`, `p${b}`)] = N === 2 ? 0 : 1;
    s.players.forEach((p, i) => {
      const h = s.planets.find(q => q.id === g.homes[i]), F = FACTIONS[p.faction]; p.home = h.id;
      if (p.faction !== 'asche') { Object.assign(h, { owner: p.id, pop: 500, starbase: true, mine: 1, fab: 2, raf: 1, def: 4, shd: 1 }); h.sh = E.maxShield(s, h); h.yield = { cryo: 14, ti: 14, ae: 1, xe: 1 }; } else h.yield.ti = 22;
      F.start.forEach(c => E.newShip(s, p.id, c, h.x, h.y));
      E.newShip(s, p.id, 'scout', h.x, h.y); E.log(s, p.id, `${F.name} beginnt bei ${h.name}. ${N} Reiche teilen sich ${s.planets.length} Systeme.`, h);
    });
    s.players.forEach(p => E.updateKnown(s, p.id)); return s;
  };
  E.log = (s, pid, m, at) => { const p = E.player(s, pid); if (!p) return; p.log.unshift({ t: s.turn, m, x: at?.x, y: at?.y }); if (p.log.length > 60) p.log.pop(); };

  // ---------- Sicht ----------
  E.sources = (s, id) => {
    const ids = new Set([id]); for (const p of s.players) if (p.id !== id && E.relation(s, id, p.id) >= 4) ids.add(p.id); const out = [];
    const jam = (x, y) => s.jams.some(j => E.relation(s, id, j.by) < 4 && hyp(j.x - x, j.y - y) < j.radius) ? .5 : 1, neb = (x, y) => (E.inNebula(s, x, y) ? .5 : 1);
    for (const p of s.planets) if (ids.has(p.owner)) out.push({ x: p.x, y: p.y, r: Math.round(s.config.sensorRange * (p.starbase ? 1.35 : 1) * E.mod(s, p.owner, 'sensor') * jam(p.x, p.y)), scan: p.starbase ? 110 : 0 });
    for (const h of s.ships) if (ids.has(h.owner)) out.push({ x: h.x, y: h.y, r: Math.round(E.stats(s, h).sensor * jam(h.x, h.y) * neb(h.x, h.y)), scan: h.cls === 'destroyer' ? 170 : h.cls === 'scout' ? 60 : 0, ship: h.id });
    return out;
  };
  E.visibility = (s, id, src = E.sources(s, id)) => {
    const ships = [], echoes = [], cfg = s.config, maskF = cfg.ab.vesper.power;
    for (const h of s.ships) {
      if (h.owner === id || E.relation(s, id, h.owner) >= 4) { ships.push(h); continue; }
      const f = (h.masked ? maskF : 1) * (E.inNebula(s, h.x, h.y) ? .5 : 1); let seen = h.cls === 'worldship' && !!E.player(s, h.owner).hunted, echo = false;
      for (const q of src) { const d = hyp(h.x - q.x, h.y - q.y); if (d <= q.r * f || d <= q.scan) { seen = true; break; } if (!h.masked && d <= q.r * 1.45) echo = true; }
      if (seen) ships.push(h); else if (echo) echoes.push({ x: h.x + Math.sin(s.turn + h.x) * 14, y: h.y + Math.cos(s.turn + h.y) * 14, heavy: CLASSES[h.cls].atk > 40, id: `e${h.id}` });
    }
    // Falsche Echos aus Störfeldern
    for (const j of s.jams) if (E.relation(s, id, j.by) < 4 && src.some(q => hyp(q.x - j.x, q.y - j.y) < q.r + j.radius)) for (let k = 0; k < 3; k++) { const a = s.turn * 1.7 + k * 2.1 + j.x; echoes.push({ x: j.x + Math.cos(a) * j.radius * .7, y: j.y + Math.sin(a) * j.radius * .7, heavy: k === 0, id: `j${j.x}${k}` }); }
    return { ships, echoes, sources: src };
  };
  // known: letzter Stand pro Welt [Besitzer, Runde]; seen: Welt wurde schon einmal erfasst
  E.updateKnown = (s, id) => {
    const p = E.player(s, id), src = E.sources(s, id);
    for (const w of s.planets) if (w.owner === id || src.some(q => hyp(q.x - w.x, q.y - w.y) <= q.r)) p.known[w.id] = [w.owner, s.turn];
    for (const w of s.planets) if (w.owner && E.player(s, w.owner).hunted) p.known[w.id] = [w.owner, s.turn];
    for (const h of E.visibility(s, id, src).ships) if (h.owner !== id) p.met[h.owner] = 1;
    for (const w of s.planets) if (w.owner && w.owner !== id && p.known[w.id]?.[1] === s.turn) p.met[w.owner] = 1;
    return src;
  };
  E.knownOwner = (s, id, w) => (w.owner === id ? id : E.player(s, id).known[w.id]?.[0] ?? null);

  // ---------- Bewegung ----------
  E.speed = (s, h) => { const w = E.stats(s, h).warp, base = h.pace ? Math.min(w, h.pace) : w; return base * s.config.warpScale * (h.broken ? .35 : 1) * (h.fuel <= 0 ? .3 : 1); };
  E.stepShip = (s, h, x, y, tx, ty, fuel) => {
    const dx = tx - x, dy = ty - y, d = hyp(dx, dy); if (d === 0) return null; const sp = E.speed(s, { ...h, fuel }) * (E.inNebula(s, x, y) ? .7 : 1), st = Math.min(d, Math.max(4, sp));
    const nx = Math.round(x + dx / d * st), ny = Math.round(y + dy / d * st); return { x: nx, y: ny, fuel: Math.max(0, fuel - st * .055 * CLASSES[h.cls].burn) };
  };
  E.course = (s, h, tx, ty) => { const stops = []; let c = { x: h.x, y: h.y, fuel: h.fuel }; while (stops.length < 150) { const n = E.stepShip(s, h, c.x, c.y, tx, ty, c.fuel); if (!n) break; if (n.x === c.x && n.y === c.y) return { eta: Infinity, stops }; c = n; stops.push(n); } return { eta: stops.length < 150 ? stops.length : Infinity, stops, dry: stops.some(q => q.fuel <= 0) }; };
  E.setCourse = (s, h, tx, ty) => { h.tx = clamp(Math.round(tx), 20, s.size - 20); h.ty = clamp(Math.round(ty), 20, s.size - 20); h.hold = false; };

  // ---------- Wirtschaft ----------
  E.output = (s, w) => {
    const o = { cr: 0, cryo: 0, ti: 0, ae: 0, xe: 0 }; if (!w.owner || w.quar > 0) return o; const p = E.player(s, w.owner), m = E.faction(s, w.owner).mods, e = s.config.ecoMult, work = .4 + .6 * Math.min(1, w.pop / Math.max(60, w.cap * .5)), haul = s.ships.some(h => h.owner === w.owner && h.cls === 'freighter' && hyp(h.x - w.x, h.y - w.y) < 20) ? 1.3 : 1;
    const block = w.siege > 0 ? .5 : 1;
    o.cr = w.pop * .08 * e * (m.credits || 1) * (1 + p.tech * .05) * (1 + w.fab * .08) + (w.starbase ? 6 : 2);
    for (const k of ['ti', 'ae', 'xe']) o[k] = w.yield[k] * e * work * haul * (m[k] || 1) * (.85 + w.mine * .15);
    o.cryo = (w.yield.cryo * (.9 + w.raf * .12) + w.raf * 2) * e * work * haul;
    for (const k of RES_KEYS) o[k] = Math.round(o[k] * block); return o;
  };
  E.shipOutput = (s, h) => { const o = { cr: 0, cryo: 0, ti: 0, ae: 0, xe: 0 }; if (h.cls !== 'worldship') return o; const p = E.player(s, h.owner), w = E.planetAt(s, h.x, h.y, 26), e = s.config.ecoMult; o.cr = Math.round(h.pop * .085 * e); o.cryo = Math.round(10 * e); if (w?.biome === 'belt') { const d = p.drill > 0 ? 2 : 1; o.ti = Math.round(26 * e * d * 1.25); o.xe = Math.round(7 * e * d * 1.25); o.ae = Math.round(1.5 * e * d); } return o; };
  E.upkeep = (s, id) => { const l = s.ships.filter(h => h.owner === id), big = E.mod(s, id, 'upkeepBig', 0); return Math.round(sum(l, h => CLASSES[h.cls].upkeep) * (big && l.length > 20 ? big : 1)); };
  E.tradeIncome = (s, id) => { let t = 0; for (const p of s.players) if (p.id !== id && p.alive && E.relation(s, id, p.id) >= 3) { const n = Math.min(s.planets.filter(w => w.owner === id).length, s.planets.filter(w => w.owner === p.id).length); t += (12 + n * 3) * E.mod(s, id, 'trade'); } return Math.round(t * s.config.ecoMult); };
  E.income = (s, id) => { const t = { cr: 0, cryo: 0, ti: 0, ae: 0, xe: 0 }, add = o => { for (const k of RES_KEYS) t[k] += o[k]; }; for (const w of s.planets) if (w.owner === id) add(E.output(s, w)); for (const h of s.ships) if (h.owner === id && h.cls === 'worldship') add(E.shipOutput(s, h)); t.cr += E.tradeIncome(s, id) - E.upkeep(s, id); if (E.player(s, id).faction === 'vesper') t.cryo -= s.ships.filter(h => h.owner === id && h.mask).length * s.config.ab.vesper.cryo; return t; };
  E.shipValue = sh => { const c = CLASSES[sh.cls].cost; return (c.cr || 0) + (c.ti || 0) * 2 + (c.ae || 0) * 4 + (c.xe || 0) * 4; };
  E.power = (s, l) => sum(l, h => { const st = E.stats(s, h); return st.atk * (h.hull + h.shield) / 100; });
  E.score = (s, id) => { const w = s.planets.filter(p => p.owner === id), p = E.player(s, id); return Math.round(w.length * 12 + sum(w, q => q.pop) / 60 + sum(s.ships.filter(h => h.owner === id), E.shipValue) / 90 + p.kills * 4 + p.earned / 400); };

  // ---------- Fähigkeiten ----------
  E.abilityState = (s, id) => { const p = E.player(s, id), a = FACTIONS[p.faction].ab, c = s.config.ab[p.faction]; return { a, c, ready: p.cd <= 0 && !p.cast, afford: E.canPay(p, { cr: c.cr, cryo: c.cryo }), cd: p.cd, cast: p.cast }; };
  E.validCast = (s, id, cast) => {
    const p = E.player(s, id), F = p.faction, a = FACTIONS[F].ab, c = s.config.ab[F]; if (p.cd > 0 || !E.canPay(p, { cr: c.cr, cryo: c.cryo })) return false; const w = s.planets.find(q => q.id === cast.planet), h = s.ships.find(q => q.id === cast.ship && q.owner === id);
    if (a.target === 'none') return a.id !== 'drill' || s.ships.some(q => q.owner === id && q.cls === 'worldship');
    if (a.target === 'own') return w?.owner === id; if (a.target === 'yard') return w?.owner === id && w.starbase; if (a.target === 'ship') return !!h;
    if (a.target === 'foe') return !!w?.owner && w.owner !== id && E.relation(s, id, w.owner) <= 1 && s.ships.some(q => q.owner === id && hyp(q.x - w.x, q.y - w.y) <= a.range);
    if (a.target === 'jump') return !!h && Number.isFinite(cast.x) && Number.isFinite(cast.y) && hyp(h.x - cast.x, h.y - cast.y) <= c.power;
    if (a.target === 'point') return Number.isFinite(cast.x) && Number.isFinite(cast.y) && (s.ships.some(q => q.owner === id && hyp(q.x - cast.x, q.y - cast.y) <= a.range) || s.planets.some(q => q.owner === id && hyp(q.x - cast.x, q.y - cast.y) <= a.range));
    return false;
  };
  function castAbilities(s, rng, ev) {
    for (const p of s.players) {
      const cast = p.cast; p.cast = null; if (p.cd > 0) p.cd--; if (p.drill > 0) p.drill--; if (!p.alive || !cast) continue; p.cd = Math.max(0, p.cd); if (!E.validCast(s, p.id, cast)) { E.log(s, p.id, `${FACTIONS[p.faction].ab.name}: Ziel war nicht mehr gültig, keine Kosten.`); continue; }
      const F = p.faction, a = FACTIONS[F].ab, c = s.config.ab[F], w = s.planets.find(q => q.id === cast.planet), h = s.ships.find(q => q.id === cast.ship); E.pay(p, { cr: c.cr, cryo: c.cryo }); p.cd = c.cd; let at = w || h || cast;
      if (a.id === 'settle') w.pop = Math.min(w.cap, w.pop + c.power);
      if (a.id === 'wall') for (const q of s.ships) if (q.owner === p.id && hyp(q.x - h.x, q.y - h.y) < 130) q.shield = Math.round(E.stats(s, q).shield * (1 + c.power));
      if (a.id === 'quarantine') { w.quar = c.power; E.log(s, w.owner, `${w.name} steht unter Quarantäne (${E.faction(s, p.id).name}).`, w); }
      if (a.id === 'merc') for (let i = 0; i < c.power; i++) { const n = E.newShip(s, p.id, 'corvette', w.x, w.y); ev.push({ type: 'SPAWN', x: w.x, y: w.y, ship: snap(n) }); }
      if (a.id === 'jump') { ev.push({ type: 'JUMP', x1: h.x, y1: h.y, x2: Math.round(cast.x), y2: Math.round(cast.y), ship: snap(h) }); if (h.tx !== null && hyp(h.tx - cast.x, h.ty - cast.y) < 30) h.tx = h.ty = null; h.x = clamp(Math.round(cast.x), 20, s.size - 20); h.y = clamp(Math.round(cast.y), 20, s.size - 20); at = h; }
      if (a.id === 'drill') { p.drill = c.power; at = s.ships.find(q => q.owner === p.id && q.cls === 'worldship'); }
      if (a.id === 'jam') s.jams.push({ x: h.x, y: h.y, radius: c.power, by: p.id, ship: h.id, left: 4 });
      if (a.id === 'board') p.board = s.turn;
      if (a.id === 'storm') s.storms.push({ id: `sa${s.nextId++}`, x: clamp(Math.round(cast.x), 60, s.size - 60), y: clamp(Math.round(cast.y), 60, s.size - 60), radius: c.power, by: p.id, left: 5 });
      ev.push({ type: 'ABILITY', id: a.id, by: p.id, x: at.x, y: at.y }); E.log(s, p.id, `${a.name} eingesetzt.`, at);
    }
  }
  const snap = h => ({ id: h.id, cls: h.cls, owner: h.owner, masked: h.masked });

  // ---------- Diplomatie ----------
  E.like = (s, a, b, d) => { const p = E.player(s, a); if (p) p.opinion[b] = clamp((p.opinion[b] || 0) + d, -100, 100); };
  E.setRel = (s, a, b, v) => { s.rel[E.pair(a, b)] = v; };
  function diplomacy(s, ev) {
    const tell = (a, b, m) => { E.log(s, a, m); E.log(s, b, m); }, N = id => E.faction(s, id).name;
    s.offers = s.offers.filter(o => s.turn - o.t < 4);
    for (const p of s.players) {
      for (const d of p.dip) {
        const q = E.player(s, d.to); if (!q?.alive || !p.alive || q.id === p.id) continue; const cur = E.relation(s, p.id, q.id);
        if (d.kind === 'gift' && RES_KEYS.includes(d.res)) { const n = Math.floor(clamp(d.n, 0, p.res[d.res])); if (n > 0) { p.res[d.res] -= n; q.res[d.res] += n; E.like(s, q.id, p.id, Math.min(30, n / 12)); tell(p.id, q.id, `${N(p.id)} schickt ${N(q.id)} ${n} ${AD.RES[d.res].name}.`); } }
        if (d.kind === 'set') {
          const lv = clamp(Math.round(d.level), 0, 5), back = s.offers.find(o => o.from === q.id && o.to === p.id && o.level >= lv);
          if (lv < cur) { E.setRel(s, p.id, q.id, lv); if (cur >= 2 && lv < 2) for (const r of s.players) if (r.id !== p.id) E.like(s, r.id, p.id, r.id === q.id ? -45 : -12); E.like(s, q.id, p.id, lv === 0 ? -35 : -8); s.offers = s.offers.filter(o => E.pair(o.from, o.to) !== E.pair(p.id, q.id)); tell(p.id, q.id, lv === 0 ? `${N(p.id)} erklärt ${N(q.id)} den Krieg.` : `${N(p.id)} stuft das Verhältnis zu ${N(q.id)} auf ${AD.PEACE[lv].name} zurück.`); ev.push({ type: 'DIPLO', a: p.id, b: q.id, level: lv, old: cur }); }
          else if (lv > cur && back) { E.setRel(s, p.id, q.id, lv); s.offers = s.offers.filter(o => E.pair(o.from, o.to) !== E.pair(p.id, q.id)); E.like(s, p.id, q.id, 12); E.like(s, q.id, p.id, 12); tell(p.id, q.id, `${N(p.id)} und ${N(q.id)}: ${AD.PEACE[lv].name}.`); ev.push({ type: 'DIPLO', a: p.id, b: q.id, level: lv, old: cur }); }
          else if (lv > cur) { s.offers = s.offers.filter(o => !(o.from === p.id && o.to === q.id)); s.offers.push({ from: p.id, to: q.id, level: lv, t: s.turn }); E.log(s, q.id, `${N(p.id)} bietet an: ${AD.PEACE[lv].name}.`); }
        }
        if (d.kind === 'reject') { s.offers = s.offers.filter(o => !(o.from === q.id && o.to === p.id)); E.like(s, q.id, p.id, -3); }
      }
      p.dip = [];
    }
  }

  // ---------- Gefecht ----------
  E.damage = (rng, atk, cls, target) => Math.max(1, Math.round(atk * (.8 + rng.next() * .4) * (AD.COUNTER[cls]?.[target] ?? 1)));
  // Reihenfolge der Schäden: Schild, Geschütze, dann Gebäude und Bevölkerung
  function bombard(s, w, d) {
    const a = Math.min(w.sh, d); w.sh -= a; d -= a; if (d <= 0) return; w.dmg += d; const step = 38 * E.mod(s, w.owner, 'def');
    while (w.def > 0 && w.dmg >= step) { w.def--; w.dmg -= step; } if (w.def > 0) return;
    while (w.dmg >= 60) { w.dmg -= 60; const k = ['fab', 'mine', 'raf', 'shd'].sort((p, q) => w[q] - w[p])[0]; if (w[k] > 0) w[k]--; w.pop = Math.max(10, Math.round(w.pop * .96)); }
  }
  function battles(s, rng, ev) {
    const cr = s.config.combatRange, L = s.ships, seen = new Set(), cell = 80, grid = new Map(), key = (x, y) => `${Math.floor(x / cell)}:${Math.floor(y / cell)}`;
    L.forEach((h, i) => { const k = key(h.x, h.y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
    const near = (x, y) => { const o = [], cx = Math.floor(x / cell), cy = Math.floor(y / cell); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of grid.get(`${cx + a}:${cy + b}`) || []) if (hyp(L[i].x - x, L[i].y - y) <= cr) o.push(i); return o; };
    const groups = [];
    for (let i = 0; i < L.length; i++) {
      if (seen.has(i)) continue; const start = near(L[i].x, L[i].y); const w0 = E.planetAt(s, L[i].x, L[i].y, cr), hostile = start.some(j => E.atWar(s, L[i].owner, L[j].owner)) || (w0 && (w0.def > 0 || L[i].bomb) && E.atWar(s, L[i].owner, w0.owner)); if (!hostile) continue;
      const g = [], st = [i]; seen.add(i); while (st.length) { const a = st.pop(); g.push(a); for (const j of near(L[a].x, L[a].y)) if (!seen.has(j) && g.length + st.length < 80) { seen.add(j); st.push(j); } } groups.push(g.sort((a, b) => a - b));
    }
    const dead = new Set();
    for (const g of groups) {
      const x = Math.round(sum(g, i => L[i].x) / g.length), y = Math.round(sum(g, i => L[i].y) / g.length), w = s.planets.find(p => p.owner && g.some(i => hyp(L[i].x - p.x, L[i].y - p.y) <= cr) && g.some(i => E.atWar(s, L[i].owner, p.owner)));
      const units = g.map(i => { const h = L[i], st = E.stats(s, h); return { h, id: h.id, cls: h.cls, owner: h.owner, atk: h.fuel <= 0 ? st.atk * .8 : st.atk, max: st.hull }; });
      const guns = () => (w.def > 0 ? (w.def * 5 + (w.starbase ? 14 : 0)) * E.mod(s, w.owner, 'def') : 0), before = w && { def: w.def, sh: w.sh, fab: w.fab, mine: w.mine, raf: w.raf, pop: w.pop };
      if (w) units.push({ base: w, id: w.id, cls: 'base', owner: w.owner, atk: guns() });
      const hullOf = u => (u.base ? 1e9 : u.h.hull), alive = u => (u.base ? true : u.h.hull > 0 && !u.out), b = { type: 'BATTLE', x, y, planet: w?.id, units: units.map(u => (u.base ? { id: u.id, cls: 'base', owner: u.owner } : snap(u.h))), shots: [], down: [], took: [] };
      const sides = new Set(units.map(u => u.owner)); let dmgBy = {};
      for (let r = 0; r < ROUNDS; r++) for (const u of units) {
        if (u.base) u.atk = guns(); if (!alive(u) || u.atk <= 0) continue; let best = null, bs = -1;
        for (const v of units) { if (!alive(v) || !E.atWar(s, u.owner, v.owner) || (v.base && !u.h?.bomb)) continue; const m = AD.COUNTER[u.cls]?.[v.cls] ?? 1, left = hullOf(v) + (v.base ? 0 : v.h.shield), q = m * (left < u.atk * 1.2 ? 1.7 : 1) * (.7 + rng.next() * .6) * (['freighter', 'scout'].includes(v.cls) ? .55 : 1) * (v.base && !w.def && !w.sh ? .5 : 1); if (q > bs) { bs = q; best = v; } }
        if (!best) continue; let d = E.damage(rng, u.atk, u.cls, best.cls); if (d <= 0) continue; const raw = d, t = best.h;
        if (t) { const sh = Math.min(t.shield, d); t.shield -= sh; d -= sh; t.hull -= d; if (d > 0 && !t.broken && rng.chance(4)) t.broken = true; } else { d = Math.round(d * s.config.bombard); bombard(s, w, d); }
        if (u.h) { u.h.xp += Math.round(raw / 6); dmgBy[u.id] = (dmgBy[u.id] || 0) + raw; } if (b.shots.length < 90) b.shots.push([u.id, best.id, raw, r]);
        const P = E.player(s, u.owner); if (P.faction === 'nyx' && t && u.h) { const f = Math.min(6, t.fuel); t.fuel -= f; P.res.cryo += Math.round(f); }
        if (hullOf(best) <= 0) {
          if (P.faction === 'nyx' && P.board === s.turn && t && t.cls !== 'worldship' && rng.chance(s.config.ab.nyx.power * 100)) { const old = t.owner; E.log(s, old, `${E.shipName(s, t)} wurde geentert.`, t); t.owner = u.owner; best.owner = u.owner; t.hull = Math.round(best.max * .3); t.shield = 0; t.mask = t.masked = false; t.tx = t.ty = null; t.fleet = 0; best.out = true; b.took.push(t.id); E.log(s, u.owner, `Enterkommando übernimmt ein Schiff der Klasse ${CLASSES[t.cls].name}.`, t); P.kills++; E.player(s, old).lost++; continue; }
          b.down.push([best.id, u.id, r]);
          if (u.h) { u.h.kills++; u.h.xp += t ? 15 + Math.round(E.shipValue(t) / 25) : 30; const st = E.stats(s, u.h); if (P.faction === 'khyber' && t) { P.res.cryo += 12; u.h.hull = Math.min(st.hull, u.h.hull + Math.round(st.hull * .25)); } } P.kills++;
          if (t) { dead.add(t.id); const L2 = E.player(s, t.owner); L2.lost++; const c = CLASSES[t.cls].cost; s.wrecks.push({ x: t.x, y: t.y, ti: Math.round((c.ti || 60) * .4), xe: Math.round((c.xe || 0) * .4), left: 25 }); const rk = E.rank(t); E.log(s, t.owner, rk > 0 || t.kills ? `Nachruf: ${E.shipName(s, t)} (${AD.RANKS[rk].name}, ${t.kills} Abschüsse) ging bei ${E.planetAt(s, t.x, t.y, 60)?.name || `${t.x}:${t.y}`} verloren.` : `${E.shipName(s, t)} wurde zerstört.`, t); for (const o of sides) if (E.atWar(s, o, t.owner)) E.log(s, o, `${E.shipName(s, t)} (${E.faction(s, t.owner).short}) zerstört.`, t); }
        }
      }
      if (w && b.shots.some(q => q[1] === w.id)) {
        const lost = ['def', 'fab', 'mine', 'raf'].filter(k => before[k] > w[k]).map(k => `${before[k] - w[k]}× ${AD.BUILDINGS[k].name}`), dead2 = Math.round(before.pop - w.pop); b.bomb = 1; b.hit = [before.sh - w.sh, before.def - w.def, before.fab + before.mine + before.raf - w.fab - w.mine - w.raf, dead2];
        E.log(s, w.owner, `${w.name} wurde bombardiert${lost.length ? `. Zerstört: ${lost.join(', ')}` : ''}${dead2 > 0 ? `, ${dead2} Opfer` : ''}.`, w); if (before.def > 0 && w.def === 0) for (const o of sides) if (E.atWar(s, o, w.owner)) E.log(s, o, `Die Verteidigung von ${w.name} ist gefallen.`, w);
        if (w.pop <= 12 && !E.used(w)) { const old = w.owner, by = units.find(u => u.h?.bomb && E.atWar(s, u.owner, old))?.owner; for (const o of sides) E.log(s, o, `${w.name} wurde restlos zerstört.`, w); homeFall(s, w, by); Object.assign(w, { owner: null, pop: 0, starbase: false, queue: [], gov: null, rally: null, siege: 0, sieger: null, sh: 0, dmg: 0, quar: 0 }); ev.push({ type: 'RAZE', x: w.x, y: w.y, planet: w.id, old, by }); }
      }
      if (b.shots.length) { for (const o of sides) for (const q of sides) if (o !== q && E.atWar(s, o, q)) E.like(s, o, q, -2); for (const o of sides) { const a = units.filter(u => !u.base && u.owner === o).length; E.log(s, o, `Gefecht bei ${E.planetAt(s, x, y, 70)?.name || `${x}:${y}`}: ${a} eigene gegen ${units.filter(u => E.atWar(s, o, u.owner)).length} feindliche Einheiten.`, b); } ev.push(b); }
    }
    s.ships = L.filter(h => !dead.has(h.id));
  }
  // Truppen landen erst, wenn Schild und Geschütze niedergekämpft sind.
  E.troops = (s, h) => (h.cls === 'freighter' ? h.kits * 100 : E.player(s, h.owner).faction === 'nyx' && ['corvette', 'frigate', 'destroyer', 'dreadnought'].includes(h.cls) ? { corvette: 45, frigate: 60, destroyer: 90, dreadnought: 180 }[h.cls] : 0);
  E.garrison = (s, w) => Math.round((25 + w.pop * .16 + w.def * 30 + (w.home !== null ? 60 : 0)) * s.config.garrison * E.mod(s, w.owner, 'def'));
  E.open = w => w.sh <= 0 && w.def <= 1;
  function sieges(s, rng, ev) {
    for (const w of s.planets) {
      if (!w.owner) { w.siege = 0; continue; } const here = s.ships.filter(h => hyp(h.x - w.x, h.y - w.y) < 30), foes = here.filter(h => E.atWar(s, h.owner, w.owner)), armed = foes.filter(h => CLASSES[h.cls].atk >= 10), guard = here.some(h => CLASSES[h.cls].atk >= 10 && (h.owner === w.owner || E.relation(s, h.owner, w.owner) === 5));
      if (!armed.length || guard) { w.siege = 0; w.sieger = null; } else { w.siege = w.sieger === armed[0].owner ? w.siege + 1 : 1; w.sieger = armed[0].owner; if (w.siege === 1) E.log(s, w.owner, `${w.name} wird belagert.`, w); }
      if (guard || !E.open(w)) continue; const land = foes.filter(h => h.invade && E.troops(s, h) > 0); if (!land.length) continue; const a = land[0].owner, crew = land.filter(h => h.owner === a), force = sum(crew, h => E.troops(s, h)), hold = Math.round(E.garrison(s, w) * (.8 + rng.next() * .4)), ok = force > hold, old = w.owner;
      // Es landet nur, was nötig ist; Enterschiffe verlieren dabei Hülle.
      let need = ok ? hold : force; for (const h of crew) { if (need <= 0) break; if (h.cls === 'freighter') { while (h.kits > 0 && need > 0) { h.kits--; need -= 100; } } else { need -= E.troops(s, h); h.hull = Math.max(1, Math.round(h.hull * .8)); } h.xp += 25; }
      ev.push({ type: 'INVADE', x: w.x, y: w.y, planet: w.id, by: a, owner: old, ok, ship: snap(crew[0]), force, hold });
      if (ok) { Object.assign(w, { owner: a, pop: Math.max(20, Math.round(w.pop * .75)), siege: 0, sieger: null, queue: [], gov: null, rally: null, def: 0, sh: 0, dmg: 0, quar: 0 }); homeFall(s, w, a); E.like(s, old, a, -30); E.log(s, a, `${w.name} wurde erobert (${force} Truppen gegen ${hold}).`, w); E.log(s, old, `${w.name} ging an ${E.faction(s, a).name} verloren.`, w); ev.push({ type: 'CAPTURE', x: w.x, y: w.y, planet: w.id, owner: a, old }); }
      else { w.pop = Math.max(20, Math.round(w.pop * .9)); E.log(s, a, `Die Landung auf ${w.name} scheiterte (${force} Truppen gegen ${hold}).`, w); E.log(s, old, `${w.name} hat eine Invasion abgewehrt.`, w); }
    }
  }

  // ---------- Erkundung ----------
  const applyFx = (s, p, h, fx, w, ev) => {
    for (const k of RES_KEYS) if (fx[k]) p.res[k] = Math.max(0, p.res[k] + fx[k]); if (fx.tech) p.tech += fx.tech;
    if (h) { const st = E.stats(s, h); if (fx.hull) h.hull = clamp(Math.round(h.hull + st.hull * fx.hull), 1, st.hull); if (fx.shield) h.shield = clamp(Math.round(h.shield + st.shield * fx.shield), 0, st.shield); if (fx.xp) h.xp += fx.xp; }
    if (fx.pop) { const q = s.planets.filter(z => z.owner === p.id).sort((a, b) => b.pop - a.pop)[0]; if (q) q.pop = Math.min(q.cap, q.pop + fx.pop); }
    if (fx.ship) { const n = E.newShip(s, p.id, fx.ship, w.x, w.y); ev.push({ type: 'SPAWN', x: w.x, y: w.y, ship: snap(n) }); }
    if (fx.reveal) for (const z of s.planets) if (hyp(z.x - w.x, z.y - w.y) < fx.reveal) p.known[z.id] = [z.owner, s.turn + 1];
  };
  E.optionOpen = (p, o) => !o.need || E.canPay(p, o.need);
  function explore(s, rng, ev) {
    for (const p of s.players) {
      for (const q of p.pending) {
        const e = AD.EVENTS[q.ev], w = s.planets.find(z => z.id === q.planet), h = s.ships.find(z => z.id === q.ship); let i = q.choice ?? e.o.length - 1; if (!e.o[i] || !E.optionOpen(p, e.o[i])) i = e.o.findIndex(o => E.optionOpen(p, o)); const roll = rng.chance(e.o[i]?.c ?? 100); if (i < 0) continue;
        if (e.o[i].need) E.pay(p, e.o[i].need); const fx = roll || !e.o[i].b ? e.o[i].g : e.o[i].b; applyFx(s, p, h, fx, w, ev); E.log(s, p.id, `${e.t} (${w.name}): ${fx.m}`, w); ev.push({ type: 'FIND', x: w.x, y: w.y, by: p.id, title: e.t, text: fx.m, good: fx === e.o[i].g });
      }
      p.pending = [];
    }
    for (const h of s.ships) {
      const w = E.planetAt(s, h.x, h.y); if (!w || w.owner || w.ev === null) continue; const p = E.player(s, h.owner);
      p.pending.push({ ev: w.ev, planet: w.id, ship: h.id, choice: p.kind === 'bot' ? (rng.chance(35 + 50 * FACTIONS[p.faction].bot.aggr) ? 0 : 1) : null }); w.ev = null; E.log(s, p.id, `Fund bei ${w.name}: ${AD.EVENTS[p.pending.at(-1).ev].t}.`, w); ev.push({ type: 'ANOMALY', x: w.x, y: w.y, by: p.id });
    }
    for (let i = s.wrecks.length - 1; i >= 0; i--) { const k = s.wrecks[i], h = s.ships.find(q => hyp(q.x - k.x, q.y - k.y) < 45); if (h && k.left < 25) { const m = E.mod(s, h.owner, 'salvage'), p = E.player(s, h.owner); p.res.ti += Math.round(k.ti * m); p.res.xe += Math.round(k.xe * m); E.log(s, p.id, `Wrackfeld geborgen: ${Math.round(k.ti * m)} Titan-Erz${k.xe ? `, ${Math.round(k.xe * m)} Xenon-Legierung` : ''}.`, k); ev.push({ type: 'SALVAGE', x: k.x, y: k.y, by: p.id }); s.wrecks.splice(i, 1); } else if (--k.left <= 0) s.wrecks.splice(i, 1); }
  }
  function colonize(s, ev) {
    for (const h of s.ships) {
      if (!h.colonize || h.cls === 'worldship') continue; const w = E.planetAt(s, h.x, h.y); if (!w || w.owner) continue; if (h.tx !== null && hyp(h.tx - h.x, h.ty - h.y) > 24) continue; const p = E.player(s, h.owner), kit = h.cls === 'freighter' && h.kits > 0;
      if (!E.canPay(p, AD.COSTS.colony)) { E.log(s, p.id, `${w.name}: Für die Kolonie fehlen ${AD.COSTS.colony.cr} Credits.`, w); continue; }
      E.pay(p, AD.COSTS.colony); w.owner = p.id; w.pop = Math.min(w.cap, kit ? 200 : 50); w.def = kit ? 1 : 0; w.gov = null; if (kit) h.kits--; E.log(s, p.id, `${w.name} wurde kolonisiert.`, w); ev.push({ type: 'COLONIZE', x: w.x, y: w.y, planet: w.id, owner: p.id });
    }
  }

  // ---------- Wirtschaft & Bau ----------
  E.buildStarbase = (s, id, w) => { const p = E.player(s, id); if (w.owner !== id || w.starbase || !E.canPay(p, AD.COSTS.starbase)) return false; E.pay(p, AD.COSTS.starbase); w.starbase = true; return true; };
  E.slots = w => Math.min(28, 4 + Math.floor(w.pop / 60) + (w.starbase ? 4 : 0));
  E.used = w => sum(AD.BUILDING_KEYS, k => w[k]);
  E.maxShield = (s, w) => Math.round(w.shd * 70 * E.mod(s, w.owner, 'def'));
  E.buildCost = (w, k) => Object.fromEntries(Object.entries(AD.BUILDINGS[k].cost).map(([r, v]) => [r, Math.round(v * (1 + w[k] * .3))]));
  E.canBuild = (s, id, w, k) => w.owner === id && w[k] < AD.BUILDINGS[k].max && E.used(w) < E.slots(w) && E.canPay(E.player(s, id), E.buildCost(w, k));
  E.build = (s, id, w, k) => { if (!E.canBuild(s, id, w, k)) return false; E.pay(E.player(s, id), E.buildCost(w, k)); w[k]++; return true; };
  E.demolish = (s, id, w, k) => { if (w.owner !== id || w[k] < 1) return false; w[k]--; const c = E.buildCost(w, k), p = E.player(s, id); for (const [r, v] of Object.entries(c)) p.res[r] += Math.floor(v * .3); if (k === 'shd') w.sh = Math.min(w.sh, E.maxShield(s, w)); return true; };
  E.cryoCap = (s, id) => { const l = s.planets.filter(w => w.owner === id); return 1200 + l.length * 80 + sum(l, w => w.raf) * 150; };
  E.enqueue = (s, yard, cls) => { if (yard.queue.length >= 30 || !AD.BUILDABLE.includes(cls)) return false; yard.queue.push({ cls, left: CLASSES[cls].build, paid: false }); return true; };
  function economy(s, rng, ev) {
    for (const p of s.players) {
      if (!p.alive) continue; const inc = E.income(s, p.id); for (const k of RES_KEYS) p.res[k] = Math.max(0, p.res[k] + inc[k]); p.res.cryo = Math.min(p.res.cryo, Math.max(E.cryoCap(s, p.id), p.res.cryo - inc.cryo)); p.earned += Math.max(0, inc.cr); ev.push({ type: 'ECON', by: p.id, ...inc });
      if (inc.cr < 0 && p.res.cr === 0) E.log(s, p.id, 'Die Kasse ist leer. Der Unterhalt übersteigt die Einnahmen.');
      const m = E.faction(s, p.id).mods, cap = E.fleetCap(s, p.id); let size = E.fleetSize(s, p.id);
      for (const w of s.planets) {
        if (w.owner !== p.id) continue; if (w.quar > 0) { w.quar--; continue; }
        w.pop = Math.min(w.cap, w.pop + Math.max(1, Math.round(w.pop * .045 * (m.growth || 1) * (1 - w.pop / (w.cap * 1.05)))));
        if (w.siege === 0) w.sh = Math.min(E.maxShield(s, w), w.sh + Math.round(E.maxShield(s, w) * .3));
        if (w.gov && w.siege === 0) { const O = AD.GOVERNORS[w.gov].order, start = E.used(w); for (let i = 0; i < O.length; i++) { const k = O[(start + i) % O.length], c = E.buildCost(w, k); if (p.res.cr > c.cr + 160 && E.build(s, p.id, w, k)) break; } }
        if (w.gov === 'yard' && w.starbase && !w.queue.length && p.res.cr > 300 && size < cap - 1) { const c = ['destroyer', 'frigate', 'corvette', 'interceptor'].find(k => E.canPay(p, Object.fromEntries(Object.entries(E.shipCost(s, p.id, k)).map(([a, b]) => [a, b * 1.6])))); if (c) E.enqueue(s, w, c); }
      }
      for (const y of E.yards(s, p.id)) {
        const q = y.queue[0]; if (!q || y.quar > 0) continue; if (!q.paid) { const c = E.shipCost(s, p.id, q.cls); if (size >= cap) { E.log(s, p.id, `Flottenlimit (${cap}) erreicht. Mehr Kolonien erhöhen es.`, y); continue; } if (!E.canPay(p, c)) continue; E.pay(p, c); q.paid = true; }
        q.left -= 1 + (y.fab || 0) * .12; if (q.left > .001) continue; y.queue.shift(); size++; const n = E.newShip(s, p.id, q.cls, y.x, y.y); if (y.rally) E.setCourse(s, n, y.rally.x, y.rally.y); E.log(s, p.id, `${E.shipName(s, n)} einsatzbereit${y.name ? ` bei ${y.name}` : ''}.`, y); ev.push({ type: 'BUILD', x: y.x, y: y.y, yard: y.id, ship: snap(n) });
      }
    }
    for (const h of s.ships) {
      const p = E.player(s, h.owner), st = E.stats(s, h), w = E.planetAt(s, h.x, h.y, 26), port = w && w.owner && (w.owner === h.owner || E.relation(s, w.owner, h.owner) === 5), mob = s.ships.some(q => q !== h && q.owner === h.owner && (q.cls === 'freighter' || q.cls === 'worldship') && hyp(q.x - h.x, q.y - h.y) < 60), storm = s.storms.some(q => q.by !== h.owner && hyp(q.x - h.x, q.y - h.y) < q.radius) && !E.mod(s, h.owner, 'stormproof', 0);
      if (port || mob || h.cls === 'worldship') { const need = Math.min(st.fuel - h.fuel, p.res.cryo * 2); if (need > 0) { h.fuel += need; p.res.cryo = Math.max(0, Math.round(p.res.cryo - need * .5)); } h.hull = Math.min(st.hull, h.hull + Math.round(st.hull * (port && w.starbase ? .22 : port ? .08 : .08))); if (port || mob) h.broken = false; if (h.cls === 'freighter' && port && w.starbase) h.kits = 3; }
      if (!storm) h.shield = Math.min(Math.max(st.shield, 0), Math.round(Math.min(h.shield, st.shield) + st.shield * .35 * E.mod(s, h.owner, 'regen'))); h.hull = Math.min(h.hull, st.hull); if (h.cls === 'worldship') h.pop = Math.min(900, Math.round(h.pop * 1.012));
    }
  }

  function finish(s, ev) {
    for (const j of s.jams) { const h = s.ships.find(q => q.id === j.ship); if (h) { j.x = h.x; j.y = h.y; } j.left--; } s.jams = s.jams.filter(j => j.left > 0 && s.ships.some(h => h.id === j.ship));
    for (const m of s.mines) m.left--; s.mines = s.mines.filter(m => m.left > 0 && m.charges > 0); for (const t of s.storms) if (t.left !== null) t.left--; s.storms = s.storms.filter(t => t.left === null || t.left > 0);
    for (const p of s.players) if (p.faction === 'asche' && !p.homeLost && !s.ships.some(h => h.owner === p.id && h.cls === 'worldship')) p.homeLost = 'x';
    // Ausgeschieden ist, wer weder Kolonie noch Weltenschiff besitzt.
    for (const p of s.players) if (p.alive && !s.planets.some(w => w.owner === p.id) && !s.ships.some(h => h.owner === p.id && h.cls === 'worldship')) { p.alive = false; p.homeLost ??= 'x'; s.ships = s.ships.filter(h => h.owner !== p.id); for (const q of s.players) E.log(s, q.id, `${FACTIONS[p.faction].name} ist ausgeschieden.`); ev.push({ type: 'FALL', by: p.id }); }
    for (const p of s.players) if (p.alive && !p.hunted && s.turn > 40 && s.planets.filter(w => w.owner === p.id).length < 3 && s.players.length > 1) { p.hunted = true; for (const q of s.players) if (q.id !== p.id) E.log(s, q.id, `${FACTIONS[p.faction].name} ist fast besiegt. Die letzten Stützpunkte sind jetzt allen bekannt.`); }
    if (!s.winner) {
      const live = s.players.filter(p => p.alive); let win = null; if (live.length === 1) win = [live[0].id, 'Alle anderen Reiche sind gefallen.'];
      if (!win && s.victory === 'homeworlds') { const p = live.find(q => !q.homeLost && E.homesLeft(s, q.id).length === 0); if (p) win = [p.id, 'Alle gegnerischen Heimatwelten sind erobert oder zerstört.']; }
      if (!win && s.victory === 'dominance') { const p = live.find(q => s.planets.filter(w => w.owner === q.id).length >= s.planets.length * s.config.dominance); if (p) win = [p.id, `${Math.round(s.config.dominance * 100)} % aller Systeme sind unter Kontrolle.`]; }
      if (win) { s.winner = { ids: [win[0]], why: win[1], turn: s.turn }; ev.push({ type: 'WIN', ids: [win[0]] }); }
    }
  }
  // Heimatwelten, die einem Sieg noch im Weg stehen: unbesiegte und solche in fremder Hand
  E.homesLeft = (s, id) => s.players.filter(q => q.id !== id && (!q.homeLost || (q.faction !== 'asche' && s.planets.some(w => w.id === q.home && w.owner && w.owner !== id))));
  const homeFall = (s, w, by) => { for (const q of s.players) if (q.home === w.id && q.faction !== 'asche') q.homeLost = by === q.id ? null : by; };

  // ---------- Rundenauflösung ----------
  // Reihenfolge der rng-Aufrufe entscheidet über die Reproduzierbarkeit. Neue Würfe nur ans Ende einer Phase setzen.
  E.resolve = s => {
    for (const p of s.players) if (p.kind === 'bot' && p.alive) E.botTurn(s, p.id, new SeededRNG((AD.turnSeed(s.seed, s.turn) ^ AD.hash(p.id)) >>> 0));
    const rng = new SeededRNG(AD.turnSeed(s.seed, s.turn + 1)), ev = []; s.turn++;
    diplomacy(s, ev);
    // 1 Tarnung & Fähigkeiten
    castAbilities(s, rng, ev);
    for (const h of s.ships) {
      h.masked = false; if (h.mask && E.canMask(s, h)) { const p = E.player(s, h.owner), c = s.config.ab.vesper.cryo; if (p.res.cryo >= c) h.masked = true; }
      if (h.masked) ev.push({ type: 'CLOAK', x: h.x, y: h.y, ship: snap(h) });
      if (h.mine) { h.mine = false; const p = E.player(s, h.owner); if (['frigate', 'destroyer'].includes(h.cls) && E.canPay(p, AD.COSTS.mine)) { E.pay(p, AD.COSTS.mine); s.mines.push({ x: h.x, y: h.y, r: 70, by: h.owner, left: 18, charges: 10 }); ev.push({ type: 'MINELAY', x: h.x, y: h.y, by: h.owner }); } }
    }
    // 2 Bewegung
    for (const h of s.ships) { if (h.tx === null) continue; const n = E.stepShip(s, h, h.x, h.y, h.tx, h.ty, h.fuel); if (n) { ev.push({ type: 'MOVE', x1: h.x, y1: h.y, x2: n.x, y2: n.y, ship: snap(h) }); h.x = n.x; h.y = n.y; h.fuel = n.fuel; } if (h.x === h.tx && h.y === h.ty) { h.tx = h.ty = null; h.pace = 0; } }
    // 3 Ionenstürme & Minen
    for (const t of s.storms) {
      const x1 = t.x, y1 = t.y; t.x = clamp(t.x + rng.int(-22, 22), 40, s.size - 40); t.y = clamp(t.y + rng.int(-22, 22), 40, s.size - 40); ev.push({ type: 'STORM', id: t.id, x1, y1, x2: t.x, y2: t.y });
      for (const h of s.ships) if (hyp(h.x - t.x, h.y - t.y) < t.radius && !E.mod(s, h.owner, 'stormproof', 0)) { const d = t.by ? h.shield : Math.min(h.shield, 20 + Math.round(CLASSES[h.cls].shield * .25)); h.shield -= d; h.masked = false; if (d > 0) ev.push({ type: 'STORMHIT', x: h.x, y: h.y, ship: snap(h), d }); }
    }
    for (const h of s.ships) if (h.masked && E.inNebula(s, h.x, h.y)) h.masked = false;
    const lost = new Set();
    for (const m of s.mines) for (const h of s.ships) if (m.charges > 0 && !lost.has(h.id) && E.atWar(s, m.by, h.owner) && hyp(h.x - m.x, h.y - m.y) < m.r) {
      const f = { dreadnought: 2.6, worldship: 2.4, destroyer: 1.4, scout: .4, interceptor: .5 }[h.cls] || 1; let d = Math.round(s.config.mineDamage * f * E.mod(s, m.by, 'mine') * (.8 + rng.next() * .4)); m.charges--; const raw = d, a = Math.min(h.shield, d); h.shield -= a; d -= a; h.hull -= d; ev.push({ type: 'MINE', x: h.x, y: h.y, ship: snap(h), d: raw, dead: h.hull <= 0 });
      if (h.hull <= 0) { lost.add(h.id); E.player(s, m.by).kills++; E.player(s, h.owner).lost++; const c = CLASSES[h.cls].cost; s.wrecks.push({ x: h.x, y: h.y, ti: Math.round((c.ti || 60) * .4), xe: Math.round((c.xe || 0) * .4), left: 25 }); E.log(s, h.owner, `${E.shipName(s, h)} lief auf eine Mine und wurde zerstört.`, h); }
    }
    s.ships = s.ships.filter(h => !lost.has(h.id));
    // 4 Gefecht
    battles(s, rng, ev); sieges(s, rng, ev);
    // 5 Kolonien & Erkundung
    explore(s, rng, ev); colonize(s, ev);
    // 6 Wirtschaft & Bau
    economy(s, rng, ev); finish(s, ev);
    for (const p of s.players) if (p.alive) E.updateKnown(s, p.id);
    s.replay = ev; s.done = {}; return ev;
  };

  // ---------- Hinweise vor Rundenende ----------
  E.idle = (s, id) => s.ships.filter(h => h.owner === id && h.tx === null && !h.hold && h.cls !== 'worldship');
  E.warnings = (s, id) => {
    const p = E.player(s, id), out = [], idle = E.idle(s, id), dry = s.ships.filter(h => h.owner === id && h.fuel < CLASSES[h.cls].fuel * .15), yards = E.yards(s, id).filter(y => !y.queue.length && y.gov !== 'yard'), inc = E.income(s, id);
    if (p.pending.some(q => q.choice === null)) out.push({ k: 'pending', m: 'Eine Entscheidung zu einem Fundstück steht aus.' });
    if (idle.length) out.push({ k: 'idle', m: `${idle.length} ${idle.length === 1 ? 'Schiff hat' : 'Schiffe haben'} keinen Befehl.`, id: idle[0].id });
    if (dry.length) out.push({ k: 'fuel', m: `${dry.length} ${dry.length === 1 ? 'Schiff hat' : 'Schiffe haben'} kaum noch Cryo-Fuel.`, id: dry[0].id });
    const hot = s.planets.filter(w => w.owner === id && w.siege > 0); if (hot.length) out.push({ k: 'siege', m: `${hot[0].name} wird belagert.`, id: hot[0].id });
    if (yards.length && p.res.cr > 100) out.push({ k: 'yard', m: `${yards.length} ${yards.length === 1 ? 'Werft baut' : 'Werften bauen'} nichts.`, id: yards[0].id });
    if (inc.cr < 0 && p.res.cr < -inc.cr * 5) out.push({ k: 'cash', m: 'Deine Credits reichen nur noch wenige Runden.' }); if (inc.cryo < 0 && p.res.cryo < -inc.cryo * 5) out.push({ k: 'cryo', m: 'Dein Cryo-Fuel reicht nur noch wenige Runden.' });
    return out;
  };
  // ---------- Briefing: höchstens fünf Punkte ----------
  E.briefing = (s, id, ev = s.replay) => {
    const o = [], F = x => E.faction(s, x), P = pid => s.planets.find(w => w.id === pid), add = (pr, icon, m, x) => o.push({ pr, icon, m, x: x?.x, y: x?.y }), held = pid => { const c = ev.find(e => (e.type === 'CAPTURE' || e.type === 'RAZE') && e.planet === pid); return (c ? c.old : P(pid)?.owner) === id; };
    for (const e of ev) {
      if (e.type === 'WIN') add(100, 'crown', e.ids.includes(id) ? 'Du hast gewonnen.' : `${e.ids.map(i => F(i).name).join(' und ')} gewinnt.`);
      if (e.type === 'CAPTURE') { if (e.owner === id) add(90, 'flag', `${P(e.planet).name} erobert.`, e); else if (e.old === id) add(95, 'warn', `${P(e.planet).name} verloren an ${F(e.owner).name}.`, e); }
      if (e.type === 'RAZE' && (e.by === id || e.old === id)) add(e.old === id ? 96 : 88, 'skull', `${P(e.planet).name} wurde restlos zerstört.`, e);
      if (e.type === 'INVADE' && !e.ok) { if (e.by === id) add(85, 'warn', `Landung auf ${P(e.planet).name} gescheitert.`, e); else if (e.owner === id) add(84, 'flag', `${P(e.planet).name} hat eine Invasion abgewehrt.`, e); }
      if (e.type === 'BATTLE' && e.bomb && held(e.planet)) add(78, 'warn', `${P(e.planet).name} wurde bombardiert.`, e); else if (e.type === 'BATTLE' && e.units.some(u => u.owner === id)) { const own = new Set(e.units.filter(u => u.owner === id).map(u => u.id)), l = e.down.filter(d => own.has(d[0]) && d[0][0] === 's').length, k = e.down.filter(d => !own.has(d[0]) && own.has(d[1]) && d[0][0] === 's').length; add(70 + l * 3, 'fight', `Gefecht bei ${E.planetAt(s, e.x, e.y, 80)?.name || `${e.x}:${e.y}`}: ${k} ${k === 1 ? 'Abschuss' : 'Abschüsse'}, ${l} ${l === 1 ? 'Verlust' : 'Verluste'}.`, e); }
      if (e.type === 'DIPLO' && (e.a === id || e.b === id)) add(80, 'pact', `${F(e.a === id ? e.b : e.a).name}: ${AD.PEACE[e.level].name}.`);
      if (e.type === 'FIND' && e.by === id) add(60, 'find', `${e.title}: ${e.text}`, e); if (e.type === 'FALL') add(75, 'skull', `${F(e.by).name} ist ausgeschieden.`);
    }
    const col = ev.filter(e => e.type === 'COLONIZE' && e.owner === id), bld = ev.filter(e => e.type === 'BUILD' && e.ship.owner === id), eco = ev.find(e => e.type === 'ECON' && e.by === id);
    if (col.length) add(50, 'flag', col.length === 1 ? `${P(col[0].planet).name} kolonisiert.` : `${col.length} neue Kolonien.`, col[0]); if (bld.length) add(40, 'build', bld.length === 1 ? `${F(id).ships[bld[0].ship.cls]} ist einsatzbereit.` : `${bld.length} neue Schiffe sind einsatzbereit.`, bld[0]);
    if (eco) add(10, 'coin', `Bilanz: ${eco.cr >= 0 ? '+' : ''}${eco.cr} Credits, ${eco.cryo >= 0 ? '+' : ''}${eco.cryo} Cryo-Fuel, +${eco.ti} Titan-Erz.`);
    return o.sort((a, b) => b.pr - a.pr).slice(0, 5);
  };

  // ---------- Simulator ----------
  E.whatIf = (a, b, runs = 100) => {
    const v = (x, lo, hi) => clamp(Number.isFinite(x) ? x : lo, lo, hi), rng = new SeededRNG(42), n = x => ({ atk: v(x.atk, 1, 1e5), hull: v(x.hull, 1, 1e4), shield: v(x.shield ?? 0, 0, 1e4), n: Math.round(v(x.n ?? 1, 1, 20)), cls: x.cls }), A = n(a), B = n(b), ma = AD.COUNTER[A.cls]?.[B.cls] ?? 1, mb = AD.COUNTER[B.cls]?.[A.cls] ?? 1; let wins = 0, draws = 0, rounds = 0, left = 0;
    for (let i = 0; i < runs; i++) { let ha = (A.hull + A.shield) * A.n, hb = (B.hull + B.shield) * B.n, k = 0; const ua = A.hull + A.shield, ub = B.hull + B.shield; while (ha > 0 && hb > 0 && k++ < 5000) { const na = Math.ceil(ha / ua), nb = Math.ceil(hb / ub); hb -= A.atk * ma * na * (.8 + rng.next() * .4); ha -= B.atk * mb * nb * (.8 + rng.next() * .4); } rounds += k; if (ha > 0) { wins++; left += Math.min(1, ha / (ua * A.n)); } else if (hb <= 0) draws++; }
    return { wins, draws, runs, avgRounds: rounds / runs / ROUNDS, left: wins ? left / wins : 0, ma, mb };
  };

  // ---------- Computergegner ----------
  E.botTurn = (s, id, rng) => {
    const p = E.player(s, id), F = FACTIONS[p.faction], B = { ...F.bot, aggr: Math.min(1, F.bot.aggr + Math.max(0, s.turn - 40) * .005) }, own = s.planets.filter(w => w.owner === id), ships = s.ships.filter(h => h.owner === id), yards = E.yards(s, id), inc = E.income(s, id), dist = (a, b) => hyp(a.x - b.x, a.y - b.y);
    const hub = own.find(w => w.id === p.home) || own[0] || ships.find(h => h.cls === 'worldship') || ships[0]; if (!hub) return; const vis = E.visibility(s, id), foes = s.players.filter(q => q.alive && E.atWar(s, id, q.id)).map(q => q.id), knownFoe = s.planets.filter(w => foes.includes(E.knownOwner(s, id, w))), targeted = new Set(ships.filter(h => h.tx !== null).map(h => `${h.tx}:${h.ty}`));
    const enemies = vis.ships.filter(h => foes.includes(h.owner)), danger = w => sum(enemies.filter(h => dist(h, w) < 230), h => CLASSES[h.cls].atk), early = s.turn < 45, war = ships.filter(h => ['interceptor', 'corvette', 'frigate', 'destroyer', 'dreadnought'].includes(h.cls));
    // Statthalter
    const front = w => knownFoe.some(k => dist(k, w) < 700); own.forEach((w, i) => { w.gov = p.res.cryo < 500 && inc.cryo < 25 && w.yield.cryo > 5 ? 'cryo' : front(w) && w.def < 5 ? 'def' : w.yield.ti > 6 ? 'yard' : 'cr'; if (w.starbase && front(w) && w.def < 6 && p.res.cr > 350) E.build(s, id, w, 'def'); });
    if (own.length > yards.length * 7 && E.canPay(p, { cr: 700, ti: 200 })) { const c = own.filter(w => !w.starbase && yards.every(y => dist(y, w) > 500)).sort((a, b) => b.pop - a.pop)[0]; if (c) E.buildStarbase(s, id, c); }
    const nearFoe = w => knownFoe.reduce((m, k) => Math.min(m, dist(k, w)), 1e8), muster = yards.length ? [...yards].sort((a, b) => nearFoe(a) - nearFoe(b))[0] : hub;
    // Erkunden und Besiedeln
    const freeW = s.planets.filter(w => { const o = E.knownOwner(s, id, w); return !o && !w.owner === !o || (!o && !p.known[w.id]); }).filter(w => !targeted.has(`${w.x}:${w.y}`) && danger(w) < 20), take = (h, list) => { let b = null, bd = 1e9; for (const w of list) { if (targeted.has(`${w.x}:${w.y}`)) continue; const d = dist(h, w) + dist(hub, w) * .35 - (w.yield.ae + w.yield.xe) * 12 - (w.cap > 800 ? 90 : 0); if (d < bd) { bd = d; b = w; } } if (b) { E.setCourse(s, h, b.x, b.y); targeted.add(`${b.x}:${b.y}`); } return b; };
    const reach = freeW.filter(w => [hub, ...own].some(o => dist(o, w) < 620)), idle = h => h.tx === null;
    for (const h of ships) {
      if (h.cls === 'scout') { h.colonize = p.res.cr > 220; if (idle(h)) { const un = s.planets.filter(w => !p.known[w.id] && !targeted.has(`${w.x}:${w.y}`)); if (h.fuel < 40 && own.length) { const o = own.reduce((a, b) => (dist(a, h) < dist(b, h) ? a : b)); if (dist(o, h) > 20) E.setCourse(s, h, o.x, o.y); } else take(h, un.length ? un : reach); } }
      if (h.cls === 'freighter') { h.colonize = true; if (idle(h)) { if (h.kits > 0 && p.res.cr > 80 && take(h, reach.filter(w => w.cap > 150 || w.yield.ti + w.yield.ae + w.yield.xe > 6))) continue; const y = h.kits > 0 && foes.length ? muster : yards.find(q => q.starbase) || yards[0]; if (y && dist(y, h) > 20) E.setCourse(s, h, y.x, y.y); } }
      if (h.cls === 'worldship') { const here = E.planetAt(s, h.x, h.y, 26); if (idle(h) && here?.biome !== 'belt') { const b = s.planets.filter(w => w.biome === 'belt' && danger(w) < 60 && !E.atWar(s, id, w.owner)).sort((a, c) => dist(a, h) - dist(c, h))[0]; if (b) E.setCourse(s, h, b.x, b.y); } }
    }
    const settlers = early ? war.filter(h => idle(h) && ['interceptor', 'corvette', 'frigate'].includes(h.cls)).slice(0, Math.ceil(war.length * .6 * B.expand)) : war.filter(h => idle(h) && h.cls === 'interceptor').slice(0, 2); for (const h of settlers) { h.colonize = true; if (p.res.cr > 100) take(h, reach.filter(w => dist(w, h) < 900)); }
    // Militär: Verteidiger abstellen, der Rest sammelt sich und greift nur mit Übermacht an
    const free = new Set(war.filter(h => !settlers.includes(h) && !(h.tx !== null && E.planetAt(s, h.tx, h.ty)?.owner && foes.includes(E.planetAt(s, h.tx, h.ty).owner)))), fight = l => E.power(s, l);
    const go = (l, t) => { const pace = Math.min(...l.map(h => E.stats(s, h).warp)); for (const h of l) { E.setCourse(s, h, t.x, t.y); h.pace = pace; h.bomb = CLASSES[h.cls].atk >= 20; if (E.canMask(s, h)) h.mask = p.res.cryo > 120; free.delete(h); } };
    for (const w of own.filter(q => danger(q) > 15 || q.siege > 0).sort((x, y) => (y.starbase - x.starbase) || danger(y) - danger(x)).slice(0, 3)) {
      let need = fight(enemies.filter(h => dist(h, w) < 230)) * 1.3 + 5; for (const h of [...free].filter(q => dist(q, w) < 900).sort((x, y) => dist(x, w) - dist(y, w))) { if (need <= 0) break; need -= fight([h]); free.delete(h); if (dist(h, w) > 15) E.setCourse(s, h, w.x, w.y); }
    }
    const targets = [...knownFoe.map(w => { const d = E.mod(s, w.owner, 'def'), fresh = s.turn - (p.known[w.id]?.[1] || 0) < 12, df = fresh ? w.def : 3; return { w, x: w.x, y: w.y, est: (df * 5 + (w.starbase ? 14 : 0)) * d * (df * 38 * d + (fresh ? w.sh : 40) + 40) / 100 + fight(enemies.filter(h => dist(h, w) < 160)), plus: (w.home !== null ? 220 : 0) + (w.starbase ? 60 : 0) + (E.player(s, E.knownOwner(s, id, w))?.hunted ? 700 : 0) }; }),
      ...enemies.filter(h => h.cls === 'worldship').map(h => ({ x: h.x, y: h.y, est: fight([h]) * .8, plus: 400 }))];
    const packs = []; for (const h of free) { if (!idle(h) && dist({ x: h.tx, y: h.ty }, muster) > 5) continue; if (!idle(h)) continue; const q = packs.find(k => dist(k[0], h) < 60); if (q) q.push(h); else packs.push([h]); }
    for (const k of packs) {
      const at = E.planetAt(s, k[0].x, k[0].y, 30), foe = at && foes.includes(at.owner), pw = fight(k), hurt = sum(k, h => h.hull / E.stats(s, h).hull) / k.length < .5 || k.some(h => h.fuel < CLASSES[h.cls].fuel * .25), against = fight(enemies.filter(h => dist(h, k[0]) < 160));
      if (foe && pw > against * .8 && !k.some(h => h.fuel <= 0)) { for (const h of k) h.bomb = !E.open(at) && CLASSES[h.cls].atk >= 20; continue; }
      const t = hurt ? null : targets.filter(q => pw > q.est * (1.75 - B.aggr * .5) + 12 && dist(q, k[0]) < 2600).map(q => ({ q, v: dist(q, k[0]) + q.est * .8 - q.plus + rng.next() * 140 })).sort((x, y) => x.v - y.v)[0]?.q;
      if (t && (k.length > 2 || pw > 60)) { go(k, t); for (const f of ships) if (f.cls === 'freighter' && f.kits > 0 && dist(f, t) > 5 && dist(f, k[0]) < 60) { E.setCourse(s, f, t.x, t.y); f.pace = 0; } }
      else if (dist(k[0], muster) > 20) { for (const h of k) { E.setCourse(s, h, muster.x, muster.y); h.mask = false; } }
    }
    // Truppen dorthin, wo der Weg frei ist
    for (const w of knownFoe) {
      const siege = war.filter(h => dist(h, w) < 30); if (!siege.length || w.def > 3) continue; let need = E.garrison(s, w) * 1.3 - sum(ships.filter(h => dist(h, w) < 30 || (h.tx === w.x && h.ty === w.y)), h => (h.invade ? E.troops(s, h) : 0));
      for (const f of ships.filter(h => h.cls === 'freighter' && h.kits > 0 && dist(h, w) > 30 && !(h.tx !== null && knownFoe.some(k => k.x === h.tx && k.y === h.ty))).sort((x, y) => dist(x, w) - dist(y, w))) { if (need <= 0 || dist(f, w) > 2000) break; E.setCourse(s, f, w.x, w.y); need -= E.troops(s, f); }
    }
    if (inc.cryo > 5 || p.res.cryo > 300) for (const h of war) if (h.cls === 'frigate' && idle(h) && rng.chance(p.faction === 'vortex' ? 10 : 2) && front(h) && p.res.ti > 160) h.mine = true;
    // Bauen
    const cap = E.fleetCap(s, id), nF = ships.filter(h => h.cls === 'freighter').length, nS = ships.filter(h => h.cls === 'scout').length;
    for (const y of yards) {
      if (y.queue.length || ships.length >= cap || inc.cr < -10 && p.res.cr < 400) continue; let c = null; const ok = k => E.canPay(p, E.shipCost(s, id, k));
      if (nS < 1 && early) c = 'scout'; else if (reach.length > 2 && nF < Math.min(4, 1 + Math.floor(yards.length * B.expand)) && s.turn < 110) c = 'freighter'; else if (foes.length && p.faction !== 'nyx' && ships.filter(h => h.cls === 'freighter' && h.kits > 1).length < Math.min(5, 2 + Math.floor(s.turn / 70))) c = 'freighter';
      else { const list = Object.entries(B.mix).filter(([k]) => ok(k)).map(([k, v]) => [k, v * (k === 'dreadnought' ? (s.turn > 90 ? 3 : s.turn > 50 ? 1.6 : .2) : k === 'destroyer' ? (s.turn > 25 ? 2 : 1) : k === 'interceptor' ? (early ? 1.3 : .5) : 1)]); if (list.length) c = rng.weighted(list); }
      if (c && ok(c)) E.enqueue(s, y, c);
    }
    // Fähigkeit
    const A = F.ab, C = s.config.ab[p.faction]; if (p.cd <= 0 && A.id !== 'mask' && p.res.cr >= C.cr * 1.8 && p.res.cryo >= C.cryo * 1.5) {
      let cast = null; const near = war.filter(h => enemies.some(e => dist(e, h) < 220)); if (A.id === 'settle') { const w = own.filter(q => q.cap - q.pop > C.power).sort((a, b) => b.cap - a.cap)[0]; if (w) cast = { planet: w.id }; }
      if ((A.id === 'wall' || A.id === 'jam') && near.length > 1) cast = { ship: near[0].id }; if (A.id === 'quarantine') { const w = knownFoe.filter(q => ships.some(h => dist(h, q) < A.range)).sort((a, b) => b.pop - a.pop)[0]; if (w) cast = { planet: w.id }; }
      if (A.id === 'merc' && p.res.cr > C.cr * 2.4 && yards.some(y => y.starbase)) cast = { planet: yards.find(y => y.starbase).id }; if (A.id === 'jump') { const h = war.filter(q => q.tx !== null && dist({ x: q.tx, y: q.ty }, q) > 260).sort((a, b) => E.shipValue(b) - E.shipValue(a))[0]; if (h) { const d = hyp(h.tx - h.x, h.ty - h.y), k = Math.min(1, C.power * .98 / d); cast = { ship: h.id, x: Math.round(h.x + (h.tx - h.x) * k), y: Math.round(h.y + (h.ty - h.y) * k) }; } }
      if (A.id === 'drill' && ships.some(h => h.cls === 'worldship' && E.planetAt(s, h.x, h.y, 26)?.biome === 'belt')) cast = {}; if (A.id === 'board' && near.length > 1) cast = {}; if (A.id === 'storm') { const e = enemies.find(h => own.some(w => dist(w, h) < 400)); if (e) cast = { x: e.x, y: e.y }; }
      if (cast && E.validCast(s, id, cast)) p.cast = cast;
    }
    // Diplomatie
    const strength = q => E.power(s, s.ships.filter(h => h.owner === q)) + s.planets.filter(w => w.owner === q).length * 3, mineS = strength(id);
    for (const q of s.players) {
      if (q.id === id || !q.alive || !p.met[q.id]) continue; const r = E.relation(s, id, q.id), op = p.opinion[q.id] || 0, offer = s.offers.find(o => o.from === q.id && o.to === id), ratio = mineS / Math.max(1, strength(q.id)), trade = B.trade;
      if (offer) { const want = op + trade * 45 + (r === 0 ? (ratio < .8 ? 45 : -10 - B.aggr * 15) + Math.min(35, s.turn * .15) : 0) - offer.level * 11 + 6 + (foes.length > 1 ? 14 : 0); p.dip.push(want > 0 ? { kind: 'set', to: q.id, level: offer.level } : { kind: 'reject', to: q.id }); continue; }
      if (r === 0) { if ((ratio < .55 || foes.length > 2) && rng.chance(12)) p.dip.push({ kind: 'set', to: q.id, level: 1 }); }
      else if (r === 1) { const near = s.planets.some(w => w.owner === q.id && own.some(o => dist(o, w) < 760)); if (s.turn > 18 && (near || s.turn > 90) && foes.length < 2 && ratio > 1.15 - B.aggr * .4 && op < 25 + s.turn * .2 && rng.chance(3 + B.aggr * 9)) p.dip.push({ kind: 'set', to: q.id, level: 0 }); else if (rng.chance(trade * 9)) p.dip.push({ kind: 'set', to: q.id, level: trade > .5 ? 3 : 2 }); }
      else if (r >= 2 && r < 5 && op > 35 + r * 9 && rng.chance(6)) p.dip.push({ kind: 'set', to: q.id, level: r + 1 });
      else if (r >= 2 && ((ratio > 1.7 && B.aggr > .6 && op < 20) || (s.turn > 90 && !foes.length)) && rng.chance(s.turn > 90 ? 9 : 3)) p.dip.push({ kind: 'set', to: q.id, level: 1 });
    }
  };

  // ---------- Befehle für Netz und Hotseat ----------
  E.extractOrders = (s, id) => { const p = E.player(s, id); return { ships: s.ships.filter(h => h.owner === id).map(h => ({ id: h.id, tx: h.tx, ty: h.ty, mask: h.mask, colonize: h.colonize, hold: h.hold, fleet: h.fleet, pace: h.pace, mine: h.mine, bomb: h.bomb, invade: h.invade, queue: h.queue, rally: h.rally })), planets: s.planets.filter(w => w.owner === id).map(w => ({ id: w.id, queue: w.queue, gov: w.gov, rally: w.rally, starbase: w.starbase, b: AD.BUILDING_KEYS.map(k => w[k]) })), cast: p.cast, dip: p.dip, pending: p.pending.map(q => q.choice) }; };
  const numOr = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d), arr = (v, n) => (Array.isArray(v) ? v.slice(0, n).filter(x => x && typeof x === 'object') : []), rallyOf = (s, r) => (r && Number.isFinite(r.x) && Number.isFinite(r.y) ? { x: clamp(Math.round(r.x), 20, s.size - 20), y: clamp(Math.round(r.y), 20, s.size - 20) } : null);
  const mergeQueue = (old, q) => { const paid = old.find(x => x.paid), out = arr(q, 30).filter(x => AD.BUILDABLE.includes(x.cls)).map(x => ({ cls: x.cls, left: CLASSES[x.cls].build, paid: false })); if (paid) { const i = out.findIndex(x => x.cls === paid.cls); if (i >= 0) out.splice(i, 1); out.unshift(paid); } return out; };
  const castOf = c => (c && typeof c === 'object' ? { ship: typeof c.ship === 'string' ? c.ship : undefined, planet: typeof c.planet === 'string' ? c.planet : undefined, x: numOr(c.x, undefined), y: numOr(c.y, undefined) } : null);
  const dipOf = l => arr(l, 40).filter(d => ['gift', 'set', 'reject'].includes(d.kind) && typeof d.to === 'string').map(d => ({ kind: d.kind, to: d.to, level: clamp(numOr(d.level, 1), 0, 5), res: String(d.res || ''), n: Math.max(0, numOr(d.n, 0)) }));
  E.applyOrders = (s, id, o) => {
    if (!o || typeof o !== 'object') return; const p = E.player(s, id), sm = new Map(s.ships.map(h => [h.id, h])), pm = new Map(s.planets.map(w => [w.id, w]));
    for (const q of arr(o.ships, 600)) { const h = sm.get(q.id); if (!h || h.owner !== id) continue; if (Number.isFinite(q.tx) && Number.isFinite(q.ty)) E.setCourse(s, h, q.tx, q.ty); else h.tx = h.ty = null; h.mask = !!q.mask && E.canMask(s, h); h.colonize = !!q.colonize; h.hold = !!q.hold; h.fleet = clamp(Math.round(numOr(q.fleet, 0)), 0, 9); h.pace = clamp(numOr(q.pace, 0), 0, 20); h.mine = !!q.mine; h.bomb = !!q.bomb; h.invade = !!q.invade; if (h.queue) { h.queue = mergeQueue(h.queue, q.queue); h.rally = rallyOf(s, q.rally); } }
    for (const q of arr(o.planets, 400)) { const w = pm.get(q.id); if (!w || w.owner !== id) continue; w.gov = Object.hasOwn(AD.GOVERNORS, q.gov || '') ? q.gov : null; w.rally = rallyOf(s, q.rally); if (q.starbase && !w.starbase) E.buildStarbase(s, id, w); AD.BUILDING_KEYS.forEach((k, i) => { const goal = clamp(Math.round(numOr(q.b?.[i], w[k])), 0, AD.BUILDINGS[k].max); while (w[k] > goal && E.demolish(s, id, w, k)); while (w[k] < goal && E.build(s, id, w, k)); }); if (w.starbase) w.queue = mergeQueue(w.queue, q.queue); }
    p.cast = castOf(o.cast); p.dip = dipOf(o.dip); (Array.isArray(o.pending) ? o.pending : []).forEach((c, i) => { if (p.pending[i]) p.pending[i].choice = Number.isInteger(c) ? c : null; });
  };

  // ---------- Fremde Daten prüfen: Spielstände, Codes, Netz ----------
  E.sanitize = raw => {
    const bad = m => { throw new Error(m); }, n = (v, d, lo = -1e7, hi = 1e7) => clamp(numOr(v, d), lo, hi), str = (v, d, l = 60) => (typeof v === 'string' && v.length ? v.slice(0, l) : d);
    if (!raw || typeof raw !== 'object' || raw.v !== 1 || !Array.isArray(raw.players) || !Array.isArray(raw.planets) || !Array.isArray(raw.ships) || !(raw.turn >= 1)) bad('Kein gültiger Spielstand'); const ids = []; const size = n(raw.size, 2400, 600, 12000), xy = v => Math.round(n(v, 0, 0, size)), own = v => (ids.includes(v) ? v : null);
    const players = arr(raw.players, 10).map((p, i) => { const id = `p${i + 1}`; ids.push(id); return p; }); if (players.length < 2) bad('Zu wenige Spieler'); const res = r => Object.fromEntries(RES_KEYS.map(k => [k, Math.round(n(r?.[k], 0, 0, 1e9))])), uniq = l => { const q = new Set(); return l.filter(x => !q.has(x.id) && q.add(x.id)); };
    const queue = q => arr(q, 30).filter(x => AD.BUILDABLE.includes(x.cls)).map(x => ({ cls: x.cls, left: n(x.left, 1, 0, 20), paid: !!x.paid })), ral = r => (r && Number.isFinite(r.x) && Number.isFinite(r.y) ? { x: xy(r.x), y: xy(r.y) } : null), biome = b => (Object.hasOwn(AD.BIOMES, b) ? b : 'rock');
    const planets = uniq(arr(raw.planets, 320).map((w, i) => ({ id: str(w.id, `w${i + 1}`, 12), name: str(w.name, 'Unbenannt'), x: xy(w.x), y: xy(w.y), biome: biome(w.biome), owner: own(w.owner), pop: n(w.pop, 0, 0, 1e6), cap: n(w.cap, 100, 1, 1e6), yield: { cryo: n(w.yield?.cryo, 0, 0, 999), ti: n(w.yield?.ti, 0, 0, 999), ae: n(w.yield?.ae, 0, 0, 999), xe: n(w.yield?.xe, 0, 0, 999) }, starbase: !!w.starbase, mine: Math.round(n(w.mine, 0, 0, 8)), fab: Math.round(n(w.fab, 0, 0, 8)), raf: Math.round(n(w.raf, 0, 0, 8)), def: Math.round(n(w.def, 0, 0, 10)), shd: Math.round(n(w.shd, 0, 0, 5)), sh: n(w.sh, 0, 0, 1e5), dmg: n(w.dmg, 0, 0, 1e5), queue: queue(w.queue), gov: Object.hasOwn(AD.GOVERNORS, w.gov || '') ? w.gov : null, rally: ral(w.rally), quar: n(w.quar, 0, 0, 99), siege: n(w.siege, 0, 0, 1e6), sieger: own(w.sieger), home: Number.isInteger(w.home) ? w.home : null, relic: !!w.relic, near: !!w.near, ev: Number.isInteger(w.ev) && AD.EVENTS[w.ev] ? w.ev : null }))), pset = new Set(planets.map(w => w.id));
    if (!planets.length) bad('Keine Welten');
    const ships = uniq(arr(raw.ships, 900).filter(h => Object.hasOwn(CLASSES, h.cls) && ids.includes(h.owner)).map((h, i) => { const o = { id: str(h.id, `sx${i}`, 14), cls: h.cls, owner: h.owner, x: xy(h.x), y: xy(h.y), tx: Number.isFinite(h.tx) && Number.isFinite(h.ty) ? xy(h.tx) : null, ty: Number.isFinite(h.tx) && Number.isFinite(h.ty) ? xy(h.ty) : null, hull: n(h.hull, 1, 1, 1e5), shield: n(h.shield, 0, 0, 1e5), fuel: n(h.fuel, 0, 0, 1e5), xp: n(h.xp, 0, 0, 1e7), kills: n(h.kills, 0, 0, 1e5), mask: !!h.mask, masked: !!h.masked, broken: !!h.broken, colonize: !!h.colonize, hold: !!h.hold, fleet: Math.round(n(h.fleet, 0, 0, 9)), pace: n(h.pace, 0, 0, 20), mine: !!h.mine, bomb: !!h.bomb, invade: h.invade !== false, kits: n(h.kits, 0, 0, 3) }; if (h.cls === 'worldship') { o.queue = queue(h.queue); o.rally = ral(h.rally); o.pop = n(h.pop, 400, 0, 5000); } return o; }));
    const base = AD.baseConfig(raw.preset), c = raw.config || {}, config = Object.fromEntries(Object.entries(base).filter(([k]) => k !== 'ab').map(([k, v]) => [k, n(c[k], v, 0.01, 1e7)])); config.ab = Object.fromEntries(AD.FACTION_KEYS.map(f => [f, Object.fromEntries(Object.entries(base.ab[f]).map(([k, v]) => [k, n(c.ab?.[f]?.[k], v, 0, 1e5)]))]));
    const evs = arr(raw.replay, 3000).filter(e => typeof e.type === 'string').map(e => { const o = { type: e.type.slice(0, 12) }; for (const [k, v] of Object.entries(e)) { if (k === 'type') continue; if (typeof v === 'number') o[k] = n(v, 0); else if (typeof v === 'string') o[k] = v.slice(0, 200); else if (typeof v === 'boolean') o[k] = v; } const sn = u => (u && (u.cls === 'base' || Object.hasOwn(CLASSES, u.cls)) && ids.includes(u.owner) ? { id: str(u.id, '', 14), cls: u.cls, owner: u.owner, masked: !!u.masked } : null); if (e.ship) o.ship = sn(e.ship); if (e.type === 'BATTLE') { o.units = arr(e.units, 90).map(sn).filter(Boolean); const tri = l => (Array.isArray(l) ? l.slice(0, 120).filter(Array.isArray).map(q => q.slice(0, 4).map(z => (typeof z === 'number' ? n(z, 0) : str(z, '', 14)))) : []); o.shots = tri(e.shots); o.down = tri(e.down); o.took = Array.isArray(e.took) ? e.took.slice(0, 50).map(z => str(z, '', 14)) : []; if (Array.isArray(e.hit)) o.hit = e.hit.slice(0, 4).map(z => n(z, 0)); } if (e.type === 'WIN') o.ids = (Array.isArray(e.ids) ? e.ids : []).filter(z => ids.includes(z)); return o; }).filter(e => !(('ship' in e) && !e.ship));
    const s = { v: 1, seed: Math.trunc(n(raw.seed, 1, -4294967295, 4294967295)), turn: Math.trunc(n(raw.turn, 1, 1, 1e6)), playerId: own(raw.playerId) || 'p1', preset: Object.hasOwn(AD.PRESETS, raw.preset) ? raw.preset : 'classic', victory: Object.hasOwn(AD.VICTORY, raw.victory) ? raw.victory : 'extinction', sizeKey: Object.hasOwn(AD.SIZES, raw.sizeKey) ? raw.sizeKey : 'balanced', size, config, nextId: Math.trunc(n(raw.nextId, 100000, 1, 1e9)),
      players: players.map((p, i) => ({ id: ids[i], faction: Object.hasOwn(FACTIONS, p.faction) ? p.faction : 'sol', kind: p.kind === 'human' ? 'human' : 'bot', alive: p.alive !== false, hunted: !!p.hunted, viewed: n(p.viewed, 1), res: res(p.res), earned: n(p.earned, 0, 0, 1e12), tech: n(p.tech, 0, 0, 100), homeLost: typeof p.homeLost === 'string' ? p.homeLost.slice(0, 4) : null, kills: n(p.kills, 0, 0, 1e6), lost: n(p.lost, 0, 0, 1e6), cd: n(p.cd, 0, 0, 999), drill: n(p.drill, 0, 0, 99), board: n(p.board, 0), home: pset.has(p.home) ? p.home : null, cast: castOf(p.cast), dip: dipOf(p.dip), opinion: Object.fromEntries(ids.filter(z => p.opinion?.[z]).map(z => [z, n(p.opinion[z], 0, -100, 100)])), met: Object.fromEntries(ids.filter(z => p.met?.[z]).map(z => [z, 1])), seen: {}, known: Object.fromEntries(Object.entries(p.known || {}).filter(([k, v]) => pset.has(k) && Array.isArray(v)).map(([k, v]) => [k, [own(v[0]), n(v[1], 1)]])), pending: arr(p.pending, 40).filter(q => AD.EVENTS[q.ev] && pset.has(q.planet)).map(q => ({ ev: q.ev, planet: q.planet, ship: str(q.ship, '', 14), choice: Number.isInteger(q.choice) ? q.choice : null })), log: arr(p.log, 60).map(l => ({ t: n(l.t, 1), m: str(l.m, '', 240), x: Number.isFinite(l.x) ? l.x : undefined, y: Number.isFinite(l.y) ? l.y : undefined })) })),
      planets, ships, storms: arr(raw.storms, 60).map((t, i) => ({ id: str(t.id, `st${i}`, 14), x: xy(t.x), y: xy(t.y), radius: n(t.radius, 80, 10, 600), by: own(t.by), left: t.left === null || t.left === undefined ? null : n(t.left, 1, 0, 99) })), nebulae: arr(raw.nebulae, 60).map(t => ({ x: xy(t.x), y: xy(t.y), radius: n(t.radius, 150, 10, 900) })), mines: arr(raw.mines, 300).filter(m => own(m.by)).map(m => ({ x: xy(m.x), y: xy(m.y), r: n(m.r, 70, 5, 400), by: m.by, left: n(m.left, 1, 0, 99), charges: n(m.charges, 1, 0, 99) })), jams: arr(raw.jams, 40).filter(m => own(m.by)).map(m => ({ x: xy(m.x), y: xy(m.y), radius: n(m.radius, 300, 5, 2000), by: m.by, ship: str(m.ship, '', 14), left: n(m.left, 1, 0, 99) })), wrecks: arr(raw.wrecks, 400).map(w => ({ x: xy(w.x), y: xy(w.y), ti: n(w.ti, 0, 0, 1e5), xe: n(w.xe, 0, 0, 1e5), left: n(w.left, 20, 0, 99) })),
      rel: {}, offers: arr(raw.offers, 100).filter(o => own(o.from) && own(o.to)).map(o => ({ from: o.from, to: o.to, level: n(o.level, 1, 0, 5), t: n(o.t, 1) })), done: Object.fromEntries(ids.filter(z => raw.done?.[z]).map(z => [z, true])), winner: raw.winner && Array.isArray(raw.winner.ids) ? { ids: raw.winner.ids.filter(z => ids.includes(z)), why: str(raw.winner.why, '', 160), turn: n(raw.winner.turn, 1) } : null, over: !!raw.over, replay: evs };
    for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) { const k = E.pair(ids[a], ids[b]); s.rel[k] = Math.round(n(raw.rel?.[k], 1, 0, 5)); } return s;
  };
})();

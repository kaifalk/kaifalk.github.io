// Prozedurale Schiffsmodelle: zehn Bauweisen, acht Klassen, Hüllentexturen, Waffenpunkte
(() => {
  const AD = globalThis.AD, { THREE, mergeGeometries } = AD.lib, { visRng, additive } = AD.core;
  const HULL = 0, DARK = 1, TRIM = 2, GLOW = 3, V = (x, y, z) => new THREE.Vector3(x, y, z), M4 = () => new THREE.Matrix4();

  // Bug zeigt nach +Z. Grundformen: loft (gefaster Rumpf), slab (freies Hexaeder), ext (Umriss mit Fase), Zylinder, Kugel, Ring.
  class Kit {
    constructor() { this.parts = [[], [], [], []]; this.engines = []; this.lights = []; this.hard = []; }
    push(k, g, m) { g = g.index ? g.toNonIndexed() : g; if (m) g.applyMatrix4(m); for (const a of Object.keys(g.attributes)) if (a !== 'position') g.deleteAttribute(a); g.computeVertexNormals(); this.parts[k].push(g); return this; }
    tris(k, v) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3)); return this.push(k, g); }
    loft(k, secs, x = 0) {
      const ring = ({ z, w, h, y = 0, c = .35, dx = 0 }) => { const a = w / 2, b = h / 2, i = a * (1 - c), j = b * (1 - c); return [[a, -j], [a, j], [i, b], [-i, b], [-a, j], [-a, -j], [-i, -b], [i, -b]].map(([p, q]) => [p + x + dx, q + y, z]); }, R = secs.map(ring), v = [];
      for (let s = 0; s < R.length - 1; s++) for (let i = 0; i < 8; i++) { const n = (i + 1) % 8, a = R[s][i], b = R[s][n], c = R[s + 1][n], d = R[s + 1][i]; v.push(a, b, c, a, c, d); }
      const f = R[0], l = R[R.length - 1]; for (let i = 1; i < 7; i++) { v.push(f[0], f[i + 1], f[i]); v.push(l[0], l[i], l[i + 1]); } return this.tris(k, v);
    }
    slab(k, a, b, c, d, side = 0) {
      const mk = s => { const P = [a, b, c, d], up = P.map(p => [p[0] * s, p[1] + p[3] / 2, p[2]]), lo = P.map(p => [p[0] * s, p[1] - p[3] / 2, p[2]]), q = (e, f, g, h) => (s > 0 ? [e, f, g, e, g, h] : [e, g, f, e, h, g]), v = [...q(...up), ...q(lo[3], lo[2], lo[1], lo[0])]; for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; v.push(...q(lo[i], lo[n], up[n], up[i])); } this.tris(k, v); };
      if (side >= 0) mk(1); if (side <= 0) mk(-1); return this;
    }
    ext(k, pts, th, y = 0, side = 0, bevel = .12) { const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))), g = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, steps: 1 }); g.rotateX(Math.PI / 2); g.translate(0, y + th / 2, 0); if (side >= 0) this.push(k, g.clone()); if (side <= 0) { const h = g.clone(); h.scale(-1, 1, 1); const p = h.toNonIndexed ? (h.index ? h.toNonIndexed() : h) : h, a = p.attributes.position.array; for (let i = 0; i < a.length; i += 9) for (let j = 0; j < 3; j++) { const t = a[i + 3 + j]; a[i + 3 + j] = a[i + 6 + j]; a[i + 6 + j] = t; } this.push(k, p); } return this; }
    box(k, w, h, d, x, y, z, mirror = false, ry = 0, rz = 0) { for (const s of mirror ? [1, -1] : [1]) this.push(k, new THREE.BoxGeometry(w, h, d), M4().compose(V(x * s, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry * s, rz * s)), V(1, 1, 1))); return this; }
    cyl(k, r0, r1, len, x, y, z, mirror = false, seg = 10) { for (const s of mirror ? [1, -1] : [1]) { const g = new THREE.CylinderGeometry(r1, r0, len, seg); g.rotateX(Math.PI / 2); this.push(k, g, M4().setPosition(x * s, y, z)); } return this; }
    post(k, r, h, x, y, z, mirror = false) { for (const s of mirror ? [1, -1] : [1]) this.push(k, new THREE.CylinderGeometry(r * .8, r, h, 7), M4().setPosition(x * s, y, z)); return this; }
    ball(k, x, y, z, a, b, c, d = 2, mirror = false) { for (const s of mirror ? [1, -1] : [1]) this.push(k, new THREE.IcosahedronGeometry(1, d), M4().compose(V(x * s, y, z), new THREE.Quaternion(), V(a, b, c))); return this; }
    ring(k, R, r, x, y, z, rot = [0, 0, 0], seg = 48, arc = Math.PI * 2, tub = 7) { return this.push(k, new THREE.TorusGeometry(R, r, tub, seg, arc), M4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(1, 1, 1))); }
    engine(r, x, y, z, mirror = false, len = 1.4) { this.cyl(DARK, r * .9, r * 1.12, len, x, y, z + len * .4, mirror, 12); for (const s of mirror ? [1, -1] : [1]) this.engines.push({ r, p: [x * s, y, z - len * .12] }); return this; }
    light(c, x, y, z, blink = 1, size = 1) { this.lights.push({ c, p: [x, y, z], blink, size }); return this; }
    gun(x, y, z) { this.hard.push([x, y, z]); return this; }
    turret(x, y, z, s = 1, mirror = false) { for (const m of mirror ? [1, -1] : [1]) { const X = x * m; this.post(DARK, .62 * s, .3 * s, X, y, z).loft(HULL, [{ z: z - .75 * s, w: 1.15 * s, h: .5 * s, y: y + .38 * s, c: .3 }, { z: z + .35 * s, w: 1.35 * s, h: .66 * s, y: y + .38 * s, c: .3 }, { z: z + .85 * s, w: .8 * s, h: .4 * s, y: y + .38 * s, c: .3 }], X).cyl(DARK, .1 * s, .085 * s, 1.9 * s, X + .27 * s, y + .4 * s, z + 1.5 * s, false, 6).cyl(DARK, .1 * s, .085 * s, 1.9 * s, X - .27 * s, y + .4 * s, z + 1.5 * s, false, 6).gun(X, y + .4 * s, z + 2.5 * s); } return this; }
    nav(w, z) { return this.light('#ff3b30', -w, .1, z, 1.2, .8).light('#35ff7a', w, .1, z, 1.2, .8); }
  }

  // Maße je Klasse: Länge, Breite, Höhe, Triebwerke, Türme, Hauptbatterie, Frachtmodule
  const DIM = {
    scout: { L: 6.4, W: 1, H: .8, e: 1, t: 0, r: .34 }, interceptor: { L: 7.6, W: 1.35, H: 1, e: 2, t: 0, r: .36 }, corvette: { L: 11, W: 1.9, H: 1.35, e: 2, t: 1, r: .5 }, frigate: { L: 12.6, W: 3, H: 1.9, e: 3, t: 2, r: .55 },
    destroyer: { L: 18, W: 3.3, H: 2.4, e: 4, t: 3, r: .68, scan: 1 }, dreadnought: { L: 28, W: 6.4, H: 4.4, e: 6, t: 6, r: 1.05, main: 1, scan: 1 }, freighter: { L: 13.5, W: 2.7, H: 2.3, e: 2, t: 0, r: .6, cargo: 3 }, worldship: { L: 40, W: 13, H: 9, e: 8, t: 6, r: 1.5, main: 1, cargo: 4 },
  };
  const row = (n, w) => Array.from({ length: n }, (_, i) => (n === 1 ? 0 : -w / 2 + w * i / (n - 1)));
  // Gemeinsame Rollenmerkmale: Triebwerkszahl, Türme, Hauptbatterie, Scannerschüssel, Frachtmodule
  function engines(k, d, z, w, y = 0) { if (d.e > 5) { const a = Math.ceil(d.e / 2); row(a, w).forEach(x => k.engine(d.r, x, y + d.H * .22, z)); row(d.e - a, w * .72).forEach(x => k.engine(d.r, x, y - d.H * .22, z)); } else row(d.e, w).forEach(x => k.engine(d.r, x, y, z)); }
  function arm(k, d, { top = d.H / 2, side = d.W * .5, z0 = -.18, z1 = .22, s = 1 } = {}) {
    const S = s * (d.main ? 1.5 : d.t >= 3 ? 1.05 : .85);
    if (d.t === 1) k.turret(0, top, d.L * .02, S); else if (d.t === 2) k.turret(side, top * .55, d.L * .04, S, true); else if (d.t === 3) { k.turret(0, top, d.L * .12, S * 1.1); k.turret(side, top * .5, -d.L * .1, S * .9, true); } else if (d.t >= 6) { k.turret(0, top, d.L * z1, S * 1.15).turret(0, top, d.L * .02, S * 1.15); k.turret(side, top * .5, d.L * z0, S * .8, true).turret(side, top * .5, d.L * (z0 + .22), S * .8, true); }
    if (d.main) { k.cyl(DARK, .62, .5, d.L * .34, .95, -d.H * .2, d.L * .4, true, 10).cyl(GLOW, .3, .3, .12, .95, -d.H * .2, d.L * .572, true, 10); k.gun(.95, -d.H * .2, d.L * .58).gun(-.95, -d.H * .2, d.L * .58); }
    if (!d.t && !d.main) { k.gun(d.W * .55, -.1, d.L * .2).gun(-d.W * .55, -.1, d.L * .2); }
    if (d.scan) k.post(DARK, .12, 1.4, d.W * .22, top + .7, -d.L * .3).push(DARK, new THREE.SphereGeometry(.85 * (d.main ? 1.5 : 1), 12, 5, 0, 6.283, 0, 1.1), M4().compose(V(d.W * .22, top + 1.3, -d.L * .3), new THREE.Quaternion().setFromEuler(new THREE.Euler(-2.2, .4, 0)), V(1, 1, 1)));
  }
  const cargo = (k, d, y = 0, col = HULL) => { if (!d.cargo) return; for (let i = 0; i < d.cargo; i++) { const z = -d.L * .27 + i * d.L * .52 / d.cargo, s = d.L * .52 / d.cargo * .86; k.box(col, d.W * .52, d.H * .62, s, d.W * .62, y, z + s / 2, true).box(DARK, d.W * .56, .12, s * .2, d.W * .62, y + d.H * .3, z + s / 2, true).box(TRIM, .06, d.H * .16, s * .5, d.W * .89, y, z + s / 2, true); } };

  const STYLE = {
    // Pfeilförmig, gefaste Flügel, Kanzel, Zwillingsgondeln
    sol(k, d) {
      const { L, W, H } = d, big = d.t >= 3;
      k.loft(HULL, [{ z: -L * .46, w: W * .8, h: H * .8 }, { z: -L * .28, w: W * 1.05, h: H }, { z: L * .04, w: W * .92, h: H * .92 }, { z: L * .3, w: W * .55, h: H * .6, y: -H * .06 }, { z: L * .54, w: W * .14, h: H * .16, y: -H * .16 }]);
      if (d.cargo) cargo(k, d, -.1); else { const sp = W * (big ? 1.35 : 1.75); k.ext(HULL, [[W * .4, -L * .36], [W * .4, L * .1], [sp, L * .2], [sp + W * .16, L * .02], [sp * .92, -L * .16]], .16 + H * .06, -H * .05); k.slab(TRIM, [W * .8, H * .06 + .1, L * .06, .1], [W * .8, H * .06 + .1, L * .115, .1], [sp * .98, H * .06 + .1, L * .175, .08], [sp * .98, H * .06 + .1, L * .125, .08]); }
      k.loft(HULL, [{ z: -L * .52, w: W * .42, h: H * .55 }, { z: -L * .34, w: W * .5, h: H * .66 }, { z: -L * .1, w: W * .26, h: H * .34 }], W * .78).loft(HULL, [{ z: -L * .52, w: W * .42, h: H * .55 }, { z: -L * .34, w: W * .5, h: H * .66 }, { z: -L * .1, w: W * .26, h: H * .34 }], -W * .78);
      k.slab(HULL, [W * .72, H * .3, -L * .46, .12], [W * .72, H * .3, -L * .28, .12], [W * .95, H * 1.05, -L * .4, .05], [W * .95, H * 1.05, -L * .48, .05]);
      k.loft(GLOW, [{ z: L * .1, w: W * .2, h: H * .16, y: H * .42 }, { z: L * .17, w: W * .3, h: H * .28, y: H * .38 }, { z: L * .27, w: W * .14, h: H * .1, y: H * .26 }]);
      if (big) k.loft(HULL, [{ z: -L * .3, w: W * .42, h: H * .5, y: H * .62 }, { z: -L * .2, w: W * .5, h: H * .66, y: H * .7 }, { z: -L * .08, w: W * .3, h: H * .3, y: H * .55 }]).box(GLOW, W * .36, H * .07, .12, 0, H * .84, -L * .125);
      k.engine(d.r, W * .78, 0, -L * .53, true); if (d.e > 2) row(d.e - 2, W * .5).forEach(x => k.engine(d.r * .9, x, 0, -L * .47)); arm(k, d, { top: H * .46, side: W * 1.05 }); k.nav(W * 1.7, L * .06);
    },
    // Nurflügler
    vesper(k, d) {
      const { L, W, H } = d, S = W * (d.main ? 1.9 : 2.5), t = H * .5;
      k.loft(HULL, [{ z: -L * .3, w: W * .8, h: t * .8, c: .5 }, { z: -L * .05, w: W * 1.15, h: t * 1.35, c: .5 }, { z: L * .22, w: W * .7, h: t * .8, c: .5 }, { z: L * .5, w: W * .1, h: .1, c: .5 }]);
      k.slab(HULL, [W * .3, 0, -L * .3, t], [W * .3, 0, L * .3, t * .8], [S * .62, 0, L * .04, t * .45], [S * .62, 0, -L * .2, t * .5]).slab(HULL, [S * .62, 0, -L * .2, t * .5], [S * .62, 0, L * .04, t * .45], [S, .05, -L * .3, .06], [S * .94, .05, -L * .38, .06]);
      k.slab(GLOW, [W * .3, 0, L * .3, t * .16], [W * .3, 0, L * .318, .05], [S * .62, 0, L * .058, .05], [S * .62, 0, L * .04, t * .12]).slab(GLOW, [S * .62, 0, L * .04, t * .12], [S * .62, 0, L * .056, .04], [S, .05, -L * .288, .03], [S, .05, -L * .3, .04]);
      k.slab(DARK, [W * .5, t * .4, -L * .24, .1], [W * .5, t * .4, L * .1, .1], [S * .55, t * .24, -L * .01, .08], [S * .55, t * .24, -L * .17, .08]).slab(TRIM, [W * .16, t * .72, -L * .16, .06], [W * .16, t * .72, L * .08, .06], [W * .26, t * .68, L * .06, .06], [W * .26, t * .68, -L * .16, .06]);
      k.slab(HULL, [S * .5, .1, -L * .3, .08], [S * .5, .1, -L * .14, .1], [S * .42, H * .8, -L * .27, .04], [S * .42, H * .8, -L * .35, .04]); if (d.t >= 3) k.slab(HULL, [W * .2, -.1, -L * .2, t], [W * .2, -.1, L * .12, t], [W * .55, -H * .6, -L * .02, .1], [W * .5, -H * .6, -L * .18, .1]);
      cargo(k, { ...d, W: W * .8 }, -.35, DARK); engines(k, { ...d, H: .2 }, -L * .33, W * (d.e > 3 ? 1.5 : .9)); arm(k, d, { top: t * .5, side: W * .7, s: .8 }); k.light('#9a6bff', S, .1, -L * .32, .5, .8).light('#38f0e0', -S, .1, -L * .32, .5, .8);
    },
    // Schwerindustrie, versetzter Kommandoturm, abgesetzte Platten
    valkyr(k, d) {
      const { L, W, H } = d, c = .2, w = W * 1.15;
      k.loft(HULL, [{ z: -L * .46, w: w * .85, h: H * .95, c }, { z: -L * .32, w, h: H * 1.1, c }, { z: L * .08, w: w * .94, h: H, c }, { z: L * .15, w: w * .62, h: H * .74, c }, { z: L * .36, w: w * .58, h: H * .7, c }]).loft(HULL, [{ z: L * .34, w: w * 1.12, h: H * .8, c: .28 }, { z: L * .45, w: w * 1.18, h: H * .86, c: .28 }, { z: L * .52, w: w * .84, h: H * .44, c: .28 }]).box(DARK, w * .9, H * .14, .16, 0, 0, L * .5);
      const n = d.t >= 6 ? 4 : d.t >= 2 ? 3 : d.cargo ? 0 : 1; for (let i = 0; i < n; i++) { const z = -L * .38 + i * L * .46 / n, s = L * .4 / n; k.slab(HULL, [w * .54, H * .08, z, H * .8], [w * .54, H * .08, z + s, H * .8], [w * .78, 0, z + s * .84, H * .52], [w * .78, 0, z + s * .14, H * .52]).box(TRIM, .08, H * .12, s * .5, w * .785, H * .05, z + s * .48, true); } cargo(k, { ...d, W: w }, 0);
      const tx = W * .28, th = H * (d.t >= 3 ? .9 : .55); k.loft(HULL, [{ z: -L * .34, w: W * .4, h: th, y: H * .5 + th * .4, c }, { z: -L * .22, w: W * .46, h: th * 1.2, y: H * .5 + th * .5, c }, { z: -L * .16, w: W * .28, h: th * .6, y: H * .5 + th * .3, c }], tx).box(GLOW, W * .34, th * .13, .1, tx, H * .5 + th * .8, -L * .205).box(DARK, .12, th * 1.2, .12, tx + W * .1, H * .6 + th * 1.5, -L * .3);
      if (d.t) for (const s of [1, -1]) k.push(DARK, new THREE.CylinderGeometry(H * .28, H * .36, .3, 10), M4().compose(V(s * w * .62, H * .1, L * .2), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, s * -1.3)), V(1, 1, 1))).push(GLOW, new THREE.CylinderGeometry(H * .16, H * .16, .34, 10), M4().compose(V(s * w * .64, H * .1, L * .2), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, s * -1.3)), V(1, 1, 1)));
      k.box(DARK, W * .6, H * .2, L * .4, -W * .06, -H * .56, -L * .12); engines(k, d, -L * .5, w * .62); arm(k, d, { top: H * .52, side: w * .56 }); k.light('#ffb21e', tx, H * 1.3 + th, -L * .3, .7, 1).nav(w * .62, L * .46);
    },
    // Chitin, Rippen, Kiefer, leuchtende Adern
    khyber(k, d) {
      const { L, W, H } = d, n = d.main ? 9 : d.t >= 2 ? 7 : 5;
      for (let i = 0; i < n; i++) { const u = i / (n - 1), z = -L * .42 + u * L * .74, s = Math.sin(.35 + u * 2.35); k.ball(HULL, 0, Math.sin(u * 3) * H * .14, z, W * .56 * s, H * .55 * s, L * .74 / n * .82, 2); if (i > 0 && i < n - 1) k.ring(DARK, W * .62 * s, .07 + W * .035, 0, Math.sin(u * 3) * H * .14 - H * .1, z, [.25, 0, 0], 16, Math.PI, 5).ring(GLOW, W * .5 * s, .035 + W * .012, 0, Math.sin(u * 3) * H * .14 + H * .05 * s, z + L * .03, [.12, 0, 0], 14, Math.PI, 4); }
      const jaw = (x0, z0, len, w, y) => { let p = [x0, z0]; for (let i = 0; i < 4; i++) { const a = .75 - i * .42, q = [p[0] + Math.sin(a) * len * .3, p[1] + Math.cos(a) * len * .3], t = w * (1 - i * .22), t1 = w * (1 - (i + 1) * .24); k.slab(i % 2 ? DARK : HULL, [p[0] - t, y, p[1], t * 1.2], [p[0] - t1 * .7, y, q[1], t1 * 1.2], [q[0] + t1 * .7, y, q[1], t1], [p[0] + t, y, p[1], t]); p = q; } };
      jaw(W * .22, L * .26, L * .28, W * .15 + .06, 0); if (d.t >= 2) jaw(W * .5, L * .02, L * .3, W * .13, -H * .15); if (d.main) jaw(W * .62, -L * .22, L * .34, W * .11, -H * .2);
      const wing = W * (d.cargo ? .9 : 1.7); k.slab(HULL, [W * .4, 0, -L * .22, H * .22], [W * .4, 0, L * .06, H * .22], [wing, -H * .3, -L * .12, .07], [wing * .9, -H * .3, -L * .3, .07]).slab(GLOW, [W * .5, H * .115, -L * .1, .05], [W * .5, H * .115, -L * .075, .05], [wing * .9, -H * .23, -L * .165, .04], [wing * .9, -H * .23, -L * .185, .04]);
      if (d.cargo) for (let i = 0; i < 3; i++) k.ball(HULL, W * .75, -H * .1, -L * .24 + i * L * .19, W * .4, H * .42, L * .1, 2, true).ball(GLOW, W * .8, H * .16, -L * .24 + i * L * .19, W * .16, H * .2, L * .05, 1, true);
      k.ball(GLOW, W * .2, H * .28, L * .24, W * .09 + .05, H * .09 + .04, L * .025 + .06, 1, true); engines(k, d, -L * .46, W * .7); if (d.t >= 1) for (let i = 0; i < Math.min(4, d.t); i++) { const z = -L * .15 + i * L * .12; k.ball(DARK, 0, H * .55, z, .3 + W * .05, .3 + W * .04, .5 + W * .05, 1).cyl(GLOW, .1, .05, 1.1, 0, H * .62, z + .9, false, 6).gun(0, H * .62, z + 1.5); } arm(k, { ...d, t: d.main ? 9 : 0, main: 0, scan: 0 }, {}); if (d.main) k.gun(W * .7, 0, L * .5).gun(-W * .7, 0, L * .5);
      k.light('#8dff4a', W * .2, H * .3, L * .27, .35, .9).light('#8dff4a', -W * .2, H * .3, L * .27, .35, .9);
    },
    // Katamaran mit Sonnensegeln
    gilde(k, d) {
      const { L, W, H } = d, X = W * .82, hull = x => k.loft(HULL, [{ z: -L * .44, w: W * .36, h: H * .5 }, { z: -L * .2, w: W * .5, h: H * .74 }, { z: L * .12, w: W * .44, h: H * .62 }, { z: L * .52, w: W * .08, h: H * .1, y: H * .06 }], x); hull(X); hull(-X);
      k.loft(HULL, [{ z: -L * .24, w: X * 1.9, h: H * .16, y: H * .06 }, { z: -L * .02, w: X * 1.9, h: H * .2, y: H * .06 }, { z: L * .1, w: X * 1.4, h: H * .08, y: H * .06 }]).loft(HULL, [{ z: -L * .24, w: W * .4, h: H * .5, y: H * .3 }, { z: -L * .06, w: W * .56, h: H * .62, y: H * .34 }, { z: L * .1, w: W * .2, h: H * .16, y: H * .2 }]).loft(GLOW, [{ z: -L * .02, w: W * .3, h: H * .1, y: H * .56 }, { z: L * .05, w: W * .3, h: H * .16, y: H * .44 }, { z: L * .09, w: W * .14, h: H * .06, y: H * .3 }]);
      const n = d.main ? 3 : d.t >= 2 ? 2 : 1, sp = W * (d.L < 9 ? 1.5 : 1.9); for (let i = 0; i < n; i++) { const z = -L * .3 + i * L * .2, s = L * .15; k.slab(DARK, [X * 1.15, H * .1, z, .08], [X * 1.15, H * .1, z + s, .08], [X + sp, H * .55, z + s * .82, .06], [X + sp, H * .55, z + s * .1, .06]); for (let j = 0; j < 4; j++) { const a = .1 + j * .22, b = a + .17, P = (u, zz) => [X * 1.15 + (X + sp - X * 1.15) * u, H * .1 + H * .45 * u + .06, zz, .04]; k.slab(TRIM, P(a, z + s * .12), P(a, z + s * .86), P(b, z + s * .84), P(b, z + s * .14)); } }
      k.box(TRIM, W * .06, H * .08, L * .5, X + W * .24, H * .1, -L * .06, true); if (d.cargo) for (let i = 0; i < 3; i++) k.box(DARK, X * 1.2, H * .4, L * .12, 0, -H * .22, -L * .2 + i * L * .14).box(TRIM, X * 1.22, .1, .12, 0, -H * .08, -L * .2 + i * L * .14);
      k.engine(d.r, X, 0, -L * .47, true); if (d.e > 2) row(d.e - 2, W * .7).forEach(x => k.engine(d.r * .8, x, H * .1, -L * .28)); arm(k, d, { top: H * .4, side: X, s: .9 }); k.nav(X + sp, -L * .2);
    },
    // Ringe um einen Energiekern
    chrono(k, d) {
      const { L, W, H } = d, R = L * (d.main ? .3 : .26), r = .14 + W * .07;
      k.ring(HULL, R, r, 0, 0, 0, [Math.PI / 2, 0, 0], 44, 6.2832, 6).ring(GLOW, R, r * .3, 0, r * .92, 0, [Math.PI / 2, 0, 0], 44, 6.2832, 4); for (let i = 0; i < 8; i++) { const a = i * .7854 + .39; k.box(HULL, r * 2.5, r * 2.3, r * 3.4, Math.cos(a) * R, 0, Math.sin(a) * R, false, -a).box(TRIM, r * 1.1, r * 2.42, r * .5, Math.cos(a) * R, 0, Math.sin(a) * R, false, -a); }
      if (d.t >= 2 || d.cargo) k.ring(HULL, R * .66, r * .7, 0, 0, 0, [Math.PI / 2 + .55, 0, 0], 36, 6.2832, 6); if (d.main) k.ring(HULL, R * 1.32, r * .8, 0, 0, 0, [Math.PI / 2 - .3, 0, .2], 56, 6.2832, 6).ring(GLOW, R * 1.32, r * .28, 0, r * .5, 0, [Math.PI / 2 - .3, 0, .2], 56, 6.2832, 4);
      const c = W * .3 + .16; k.ball(GLOW, 0, 0, 0, c, c, c, 3).ring(DARK, c * 1.45, .05 + c * .08, 0, 0, 0, [0, .6, 0], 20, 6.2832, 5);
      k.loft(HULL, [{ z: R * .35, w: W * .34, h: H * .3 }, { z: R * .8, w: W * .42, h: H * .36 }, { z: L * .56, w: .1, h: .1 }]).loft(HULL, [{ z: -L * .46, w: W * .5, h: H * .5 }, { z: -R * .9, w: W * .6, h: H * .56 }, { z: -R * .35, w: W * .28, h: H * .26 }]); k.box(HULL, R * 1.3, r * .7, r * 1.1, R * .62, 0, 0, true); k.slab(HULL, [W * .2, H * .2, -L * .42, .1], [W * .2, H * .2, -L * .26, .1], [W * .26, H * 1.1, -L * .4, .05], [W * .26, H * 1.1, -L * .47, .05]);
      if (d.cargo) for (let i = 0; i < 4; i++) { const a = i * 1.5708 + .785; k.box(DARK, W * .6, H * .6, W * .8, Math.cos(a) * R * 1.2, 0, Math.sin(a) * R * 1.2, false, -a); }
      engines(k, d, -L * .49, W * .55); arm(k, d, { top: r, side: R, s: .85 }); k.light('#ffffff', 0, H * .9, -L * .44, .6, .9);
    },
    // Verschweißte Module, Gittermast, Förderarme
    asche(k, d) {
      const { L, W, H } = d, rnd = visRng(Math.round(L * 100)), n = d.L > 30 ? 9 : d.main ? 7 : d.t >= 2 ? 5 : d.L < 8 ? 3 : 4;
      k.box(DARK, W * .3, H * .3, L * .86, 0, 0, 0); for (let i = 0; i < n; i++) { const z = -L * .4 + (i + .5) * L * .74 / n, s = L * .74 / n * (.8 + rnd() * .16), w = W * (.62 + rnd() * .4), h = H * (.62 + rnd() * .45), x = (rnd() - .5) * W * .26, y = (rnd() - .5) * H * .24; k.box(HULL, w, h, s, x, y, z).box(DARK, w * 1.03, h * .1, s * .24, x, y + h * .2, z); if (rnd() < .75) k.box(GLOW, .05, h * .1, s * .3, x + w / 2 + .02, y - h * .1, z).box(GLOW, .05, h * .1, s * .2, x - w / 2 - .02, y + h * .16, z); if (rnd() < .55) k.cyl(HULL, h * .22, h * .22, s * .9, x + w * .5, y + h * .4, z, false, 8); }
      k.loft(HULL, [{ z: L * .3, w: W * .7, h: H * .7, c: .15 }, { z: L * .42, w: W * .8, h: H * .5, c: .15, y: -H * .08 }, { z: L * .5, w: W * .5, h: H * .2, c: .15, y: -H * .2 }]).box(GLOW, W * .4, H * .08, .1, W * .08, H * .2, L * .4);
      if (d.L > 9) { const a = d.cargo || d.L > 30 ? 2 : 1; for (let i = 0; i < a; i++) { const z = -L * .05 + i * L * .2, m = d.L > 30; k.box(DARK, W * .6, .14 + H * .05, .14 + H * .05, W * .7, H * .1, z, m).box(DARK, .14 + H * .05, .14 + H * .05, L * .2, W * .98, H * .1, z + L * .09, m).box(HULL, W * .22, H * .22, W * .24, W * .98, H * .02, z + L * .2, m).box(GLOW, W * .1, .1, .1, W * .98, -H * .1, z + L * .2 + W * .12, m); } }
      if (d.cargo) for (let i = 0; i < d.cargo; i++) k.cyl(HULL, H * .3, H * .3, L * .14, -W * .74, -H * .05, -L * .26 + i * L * .16, d.L > 30, 10).cyl(TRIM, H * .31, H * .31, L * .015, -W * .74, -H * .05, -L * .22 + i * L * .16, d.L > 30, 10);
      if (d.L > 30) { k.ring(HULL, W * .82, .6, 0, 0, -L * .08, [0, 0, 0], 40, 6.2832, 6).ring(TRIM, W * .82, .16, 0, 0, -L * .08 + .55, [0, 0, 0], 40, 6.2832, 4); for (let i = 0; i < 6; i++) { const q = i * 1.0472; k.box(DARK, W * .5, .4, .4, Math.cos(q) * W * .55, Math.sin(q) * W * .55, -L * .08, false, 0, q); } }
      k.box(DARK, .1, H * .9, .1, -W * .24, H * .8, -L * .3).box(TRIM, W * .3, .08, .3, W * .1, H * .56, -L * .1); engines(k, d, -L * .46, W * .72); arm(k, d, { top: H * .5, side: W * .5 }); k.light('#ffb060', W * .98, H * .1, L * .22, 2.6, 1.2).light('#ffd9a0', -W * .24, H * 1.28, -L * .3, .8, .9);
    },
    // Obsidian-Monolithen mit Scannerschlitz
    zero(k, d) {
      const { L, W, H } = d, c = .06, mono = (x, y, z, w, h, l) => { k.loft(HULL, [{ z: z - l / 2, w: w * .86, h: h * .8, y, c }, { z: z - l * .3, w, h, y, c }, { z: z + l * .34, w: w * .92, h: h * .94, y, c }, { z: z + l / 2, w: w * .5, h: h * .34, y: y - h * .22, c }], x).box(GLOW, w * 1.01, h * .045 + .03, l * .34, x, y + h * .14, z + l * .06).box(DARK, w * 1.02, h * .08, l * .7, x, y - h * .2, z - l * .06); };
      mono(0, 0, 0, W * .8, H * 1.25, L * .94); if (d.t >= 2) { mono(W * .72, -H * .08, -L * .12, W * .34, H * .8, L * .55); mono(-W * .72, -H * .08, -L * .12, W * .34, H * .8, L * .55); } if (d.main) { mono(W * 1.08, -H * .2, -L * .22, W * .24, H * .55, L * .36); mono(-W * 1.08, -H * .2, -L * .22, W * .24, H * .55, L * .36); mono(0, H * .95, -L * .18, W * .36, H * .9, L * .34); }
      if (d.L < 9) k.slab(HULL, [W * .38, 0, -L * .34, .14], [W * .38, 0, L * .08, .14], [W * 1.3, 0, -L * .12, .12], [W * 1.3, 0, -L * .36, .12]).slab(GLOW, [W * .7, .085, -L * .24, .03], [W * .7, .085, -L * .2, .03], [W * 1.2, .08, -L * .26, .03], [W * 1.2, .08, -L * .3, .03]); if (d.cargo) for (let i = 0; i < 3; i++) k.box(HULL, H * .8, H * .8, H * .8, W * .78, 0, -L * .25 + i * L * .22, true).box(GLOW, H * .82, .07, H * .3, W * .78, .1, -L * .25 + i * L * .22, true);
      k.box(GLOW, W * .5, H * .05 + .03, .08, 0, H * .16, L * .475).box(TRIM, W * .12, .06, L * .5, 0, H * .64, -L * .1); engines(k, { ...d, H: H * .9 }, -L * .49, W * .5); arm(k, d, { top: H * .62, side: W * .72, s: .9 }); k.light('#ff4b2a', 0, H * .3, L * .48, .45, 1.2);
    },
    // Raubvogel, leicht schief, geflickte Platten, Warnstreifen
    nyx(k, d) {
      const { L, W, H } = d; k.loft(HULL, [{ z: -L * .42, w: W * .7, h: H * .7 }, { z: -L * .16, w: W, h: H }, { z: L * .14, w: W * .7, h: H * .76, y: H * .05 }, { z: L * .36, w: W * .42, h: H * .5, y: H * .06 }, { z: L * .5, w: W * .16, h: H * .2, y: -H * .2 }, { z: L * .54, w: .08, h: .08, y: -H * .42 }]);
      const wing = (s, q) => { const S = W * (d.main ? 1.5 : 2) * q; k.slab(HULL, [W * .3, H * .05, -L * .3, H * .26], [W * .3, H * .05, L * .08, H * .26], [S * .7, H * .34, L * .02, H * .14], [S * .7, H * .34, -L * .2, H * .14], s).slab(HULL, [S * .7, H * .34, -L * .2, H * .14], [S * .7, H * .34, L * .02, H * .14], [S, -H * .1, L * .24, .05], [S * .96, -H * .1, L * .06, .06], s); for (let i = 0; i < 3; i++) { const u = .36 + i * .1; k.slab(TRIM, [S * u, H * (.16 + i * .06) + .09, -L * .2, .05], [S * u, H * (.16 + i * .06) + .09, L * .02, .05], [S * (u + .045), H * (.19 + i * .06) + .09, L * .015, .05], [S * (u + .045), H * (.19 + i * .06) + .09, -L * .2, .05], s); } k.gun(s * S * .7, H * .2, L * .06); }; wing(1, 1); wing(-1, .84);
      k.box(DARK, W * .5, .08, L * .12, W * .16, H * .52, -L * .12, false, .2).box(DARK, .08, H * .4, L * .16, -W * .5, .05, -L * .04).box(HULL, W * .3, .1, L * .09, -W * .14, H * .5, L * .06, false, -.25); k.loft(GLOW, [{ z: L * .17, w: W * .16, h: H * .1, y: H * .42 }, { z: L * .24, w: W * .24, h: H * .2, y: H * .36 }, { z: L * .33, w: W * .1, h: H * .06, y: H * .26 }]).slab(DARK, [W * .1, H * .4, -L * .4, .1], [W * .1, H * .4, -L * .2, .12], [W * .5, H * 1.15, -L * .42, .04], [W * .46, H * 1.15, -L * .5, .04]);
      cargo(k, { ...d, W: W * .9 }, -H * .3, DARK); if (d.t >= 2) k.slab(HULL, [W * .25, -H * .3, L * .02, H * .2], [W * .25, -H * .3, L * .2, H * .2], [W * .7, -H * .6, L * .42, .06], [W * .66, -H * .6, L * .3, .08]); engines(k, d, -L * .45, W * .7); arm(k, { ...d }, { top: H * .5, side: W * .8, s: .85 }); k.light('#ffc040', W * 1.6, 0, L * .2, .9, .8).light('#ff3b30', -W * 1.4, 0, L * .2, 1.2, .8);
    },
    // Breiter Schild, Feldprojektoren an den Flanken
    vortex(k, d) {
      const { L, W, H } = d, S = W * (d.main ? 1.15 : 1.35), P = [[0, L * .44], [S * .62, L * .34], [S, L * .08], [S * .92, -L * .2], [S * .4, -L * .36], [0, -L * .36]]; k.ext(HULL, [...P, ...P.slice(1, 5).reverse().map(p => [-p[0], p[1]])], H * .42, 0, 1, .16 + H * .05).ext(DARK, [...P, ...P.slice(1, 5).reverse().map(p => [-p[0], p[1]])].map(p => [p[0] * .7, p[1] * .72]), H * .2, H * .36, 1, .1);
      k.loft(HULL, [{ z: -L * .46, w: W * .7, h: H * .8 }, { z: -L * .2, w: W * .8, h: H }, { z: L * .1, w: W * .46, h: H * .66, y: H * .12 }, { z: L * .24, w: W * .16, h: H * .2, y: H * .1 }]).loft(GLOW, [{ z: L * .0, w: W * .2, h: H * .1, y: H * .54 }, { z: L * .07, w: W * .26, h: H * .16, y: H * .46 }, { z: L * .13, w: W * .1, h: H * .06, y: H * .34 }]);
      const n = d.main ? 3 : d.t >= 2 ? 2 : 1, r = H * (d.L < 9 ? .42 : .5); for (let i = 0; i < n; i++) { const z = -L * .16 + i * L * .2, x = S * (1.12 - Math.abs(i - (n - 1) / 2) * .08); for (const s of [1, -1]) k.ring(HULL, r, r * .24, s * x, 0, z, [0, Math.PI / 2, 0], 20, 6.2832, 6).ball(GLOW, s * x, 0, z, r * .34, r * .62, r * .62, 2).box(HULL, S * .3, H * .2, r, s * (x - S * .14), 0, z); }
      for (const s of [1, -1]) k.slab(TRIM, [S * .2, H * .26 + .16, L * .28, .05], [S * .2, H * .26 + .16, L * .32, .05], [S * .74, H * .26 + .16, L * .14, .05], [S * .74, H * .26 + .16, L * .1, .05], s); cargo(k, { ...d, W: W * 1.5 }, -H * .5, DARK); engines(k, d, -L * .5, W * .66); arm(k, d, { top: H * .5, side: S * .55, s: .9 }); k.nav(S * 1.2, 0);
    },
  };
  // glow: Kanzel, Adern, Schlitze; tex: Hüllentextur
  const LIVERY = {
    sol: { hull: '#e6ecf2', dark: '#3f4c5a', glow: '#ffdca0', gi: 1.7, metal: .3, rough: .55, tex: 'panel' }, vesper: { hull: '#62657f', dark: '#262836', glow: '#8a6bff', gi: 2.2, metal: .65, rough: .5, tex: 'stealth' }, valkyr: { hull: '#a89583', dark: '#3b3632', glow: '#ffb25a', gi: 1.9, metal: .45, rough: .7, tex: 'heavy' },
    khyber: { hull: '#7d8d58', dark: '#364128', glow: '#8dff4a', gi: 1.7, metal: .12, rough: .6, tex: 'chitin', pulse: 1 }, gilde: { hull: '#f1ead8', dark: '#2b3350', glow: '#ffe6a0', gi: 1.6, metal: .35, rough: .45, tex: 'panel' }, chrono: { hull: '#dfe6ee', dark: '#55606e', glow: '#6fc0ff', gi: 2.4, metal: .55, rough: .4, tex: 'smooth', pulse: .5 },
    asche: { hull: '#8a7460', dark: '#37302b', glow: '#ffab4a', gi: 2, metal: .5, rough: .85, tex: 'worn' }, zero: { hull: '#4a4c58', dark: '#1c1c24', glow: '#ff4a22', gi: 2.6, metal: .75, rough: .42, tex: 'smooth', pulse: .35 }, nyx: { hull: '#968ca4', dark: '#3a3444', glow: '#ffcf5a', gi: 1.8, metal: .45, rough: .75, tex: 'worn' }, vortex: { hull: '#8fb0b4', dark: '#24393f', glow: '#3ff0d0', gi: 2.2, metal: .4, rough: .5, tex: 'heavy', pulse: .6 },
  };
  const TRIMC = { nyx: '#ffc040', chrono: '#b9d8ff', gilde: '#d8a02a', vesper: '#2fe0d4' };

  function panelTexture(seed, style = 'panel') {
    const S = 512, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return [c, c.getContext('2d')]; }, [c, x] = mk(), [b, h] = mk(), [q, g] = mk(), r = visRng(seed), grey = (ctx, v, X, Y, W, H) => { ctx.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`; ctx.fillRect(X, Y, W, H); };
    grey(x, 225, 0, 0, S, S); grey(h, 145, 0, 0, S, S); grey(g, 170, 0, 0, S, S);
    if (style === 'chitin') { for (let i = 0; i < 900; i++) { const X = r() * S, Y = r() * S, R = 5 + r() * 26, v = 130 + r() * 110; x.fillStyle = `rgba(${v | 0},${v | 0},${v * .85 | 0},.35)`; x.beginPath(); x.ellipse(X, Y, R, R * .5, .3, 0, 7); x.fill(); h.strokeStyle = 'rgba(40,40,40,.5)'; h.lineWidth = 1.5; h.beginPath(); h.ellipse(X, Y, R, R * .5, .3, 0, 7); h.stroke(); g.fillStyle = `rgba(${(90 + r() * 140) | 0},120,120,.3)`; g.beginPath(); g.ellipse(X, Y, R, R * .5, .3, 0, 7); g.fill(); } }
    else {
      const depth = { panel: 9, heavy: 7, stealth: 6, smooth: 5, worn: 9 }[style], line = { panel: .42, heavy: .6, stealth: .5, smooth: .28, worn: .6 }[style], vary = { panel: 34, heavy: 46, stealth: 26, smooth: 14, worn: 80 }[style];
      const cut = (X, Y, W, H, d) => { if (d > 0 && (W > 44 || H > 44) && r() < .88) { const t = .3 + r() * .4; if (W > H) { cut(X, Y, W * t | 0, H, d - 1); cut(X + (W * t | 0), Y, W - (W * t | 0), H, d - 1); } else { cut(X, Y, W, H * t | 0, d - 1); cut(X, Y + (H * t | 0), W, H - (H * t | 0), d - 1); } return; }
        grey(x, 250 - r() * vary, X, Y, W, H); grey(h, 135 + r() * 26, X, Y, W, H); grey(g, 130 + r() * 90, X, Y, W, H); x.strokeStyle = `rgba(34,40,48,${line})`; x.lineWidth = 1.2; x.strokeRect(X + .5, Y + .5, W, H); h.strokeStyle = '#444'; h.lineWidth = 1.5; h.strokeRect(X + .5, Y + .5, W, H);
        if (r() < .1) for (let i = 4; i < H - 4; i += 5) { x.fillStyle = 'rgba(30,34,40,.5)'; x.fillRect(X + 5, Y + i, W - 10, 2); grey(h, 70, X + 5, Y + i, W - 10, 2); } else if (r() < .4) for (const [a, e] of [[4, 4], [W - 5, 4], [4, H - 5], [W - 5, H - 5]]) { x.fillStyle = 'rgba(40,44,50,.6)'; x.fillRect(X + a, Y + e, 2, 2); } }; cut(0, 0, S, S, depth);
      const dirt = style === 'worn' ? 260 : style === 'smooth' ? 15 : 80; for (let i = 0; i < dirt; i++) { const X = r() * S, Y = r() * S, L = 16 + r() * 80, k = x.createLinearGradient(X, Y, X, Y + L), rust = style === 'worn' && r() < .5; k.addColorStop(0, rust ? `rgba(120,58,22,${.2 + r() * .4})` : `rgba(25,22,20,${.08 + r() * .18})`); k.addColorStop(1, 'rgba(25,22,20,0)'); x.fillStyle = k; x.fillRect(X, Y, 2 + r() * 9, L); grey(g, 215, X, Y, 2 + r() * 5, L * .6); }
      if (style === 'worn') for (let i = 0; i < 5; i++) { const X = r() * 400, Y = r() * 440; x.save(); x.beginPath(); x.rect(X, Y, 90, 16); x.clip(); for (let j = -1; j < 10; j++) { x.fillStyle = j % 2 ? '#1a1712' : '#e0a024'; x.beginPath(); x.moveTo(X + j * 12, Y + 16); x.lineTo(X + j * 12 + 12, Y + 16); x.lineTo(X + j * 12 + 24, Y); x.lineTo(X + j * 12 + 12, Y); x.fill(); } x.restore(); }
    }
    const tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }; return { map: tex(c, true), bump: tex(b), rough: tex(q) };
  }
  function boxUV(g, s) { const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const X = Math.abs(n.getX(i)), Y = Math.abs(n.getY(i)), Z = Math.abs(n.getZ(i)), [u, v] = Y >= X && Y >= Z ? [p.getX(i), p.getZ(i)] : X >= Z ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)]; uv.set([u * s, v * s], i * 2); } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; }
  const tint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };

  const PLUME_FS = 'uniform vec3 uC; uniform float uTime,uT; varying vec2 vU; void main(){ float y=1.-vU.y; float a=pow(max(1.-y/max(uT,.05),0.),1.7); float f=.86+.14*sin(uTime*47.+y*30.); gl_FragColor=vec4((uC*1.5+vec3(.9)*pow(a,3.))*a*f*(.3+uT)*1.3,1.); }';
  const LIGHT_VS = 'attribute vec2 aInst; attribute vec3 color; uniform float uTime,uPR,uT,uA,uH; varying vec3 vC; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); float s=length(modelMatrix[0].xyz); float k=aInst.y>0.?pow(max(sin(uTime*aInst.y*3.+position.x),0.),10.)*1.9:(.4+uT*1.1); vC=color*k*uA; mv.z+=1.2*s; gl_PointSize=min(aInst.x*s*uH*uPR/-mv.z,220.); gl_Position=projectionMatrix*mv; }';
  const LIGHT_FS = 'varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=exp(-d*d*9.)*1.2+exp(-d*3.5)*.32*(1.-d); if(a<.005)discard; gl_FragColor=vec4(vC*max(a,0.)+vec3(.8)*vC.g*exp(-d*d*50.),1.); }';

  class ShipYard {
    constructor(core) {
      this.core = core; this.cache = new Map(); this.mats = new Map(); this.time = { value: 0 }; this.pr = { value: 1 }; this.h = { value: 900 };
      const env = new THREE.Scene(), box = (c, i, x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); env.add(m); };
      box('#0a1626', 1, 0, 0, 0, 60, 60, 60); box('#ffd9a8', 9, -20, 12, -16, 8, 8, 8); box('#3c7fae', 1.8, 18, 4, 14, 3, 16, 22); box('#b5673a', 1, 0, -22, -8, 26, 3, 14); box('#cfe6ff', 1.3, 4, 26, 6, 18, 2, 10);
      const pm = new THREE.PMREMGenerator(core.renderer); core.scene.environment = pm.fromScene(env, .03).texture; core.scene.environmentIntensity = 1.05; pm.dispose();
      this.maskMat = new THREE.ShaderMaterial({ transparent: true, uniforms: { uTime: this.time, uC: { value: new THREE.Color('#a98bff') } }, vertexShader: 'varying vec3 vN,vV,vP; void main(){ vP=position; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
        fragmentShader: 'uniform float uTime; uniform vec3 uC; varying vec3 vN,vV,vP; void main(){ float f=pow(max(1.-abs(dot(normalize(vN),normalize(vV))),0.),1.8); float w=sin(vP.z*1.3-uTime*2.4+sin(vP.x*.9+uTime)*1.6); float band=smoothstep(.72,1.,w); float s=.7+.3*sin(vP.y*26.+uTime*9.); vec3 ir=mix(uC,vec3(.3,.95,1.),.5+.5*sin(vP.x*.6+uTime*.8)); gl_FragColor=vec4(ir*(f*.9+band*.42)*s,.10+f*.34+band*.16); }' }); this.maskMat.userData.shared = true;
    }
    material(f) {
      if (this.mats.has(f)) return this.mats.get(f); const L = LIVERY[f], t = panelTexture(AD.hash(f), L.tex), std = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: L.metal, roughness: L.rough, map: t.map, bumpMap: t.bump, bumpScale: L.tex === 'chitin' ? 1.4 : .6, roughnessMap: t.rough }), glow = new THREE.MeshBasicMaterial({ vertexColors: true });
      std.userData.shared = glow.userData.shared = true; const m = { std, glow, pulse: L.pulse || 0 }; this.mats.set(f, m); return m;
    }
    design(f, cls) {
      const key = `${f}:${cls}`; if (this.cache.has(key)) return this.cache.get(key); const k = new Kit(), L = LIVERY[f], d = DIM[cls], C = c => new THREE.Color(c); STYLE[f](k, d);
      const body = mergeGeometries([[HULL, L.hull], [DARK, L.dark]].flatMap(([i, c]) => k.parts[i].map(g => tint(g, C(c))))), lit = mergeGeometries([[TRIM, C(TRIMC[f] || AD.FACTIONS[f].color).multiplyScalar(f === 'gilde' ? .9 : 1.25)], [GLOW, C(L.glow).multiplyScalar(L.gi)]].flatMap(([i, c]) => k.parts[i].map(g => tint(g, c))));
      boxUV(body, .085); body.computeBoundingSphere(); const plume = mergeGeometries(k.engines.map(e => { const c = new THREE.CylinderGeometry(e.r * .82, e.r * .1, e.r * 9, 12, 5, true); c.rotateX(Math.PI / 2); c.translate(e.p[0], e.p[1], e.p[2] - e.r * 4.5); return c; })), pc = AD.FACTIONS[f].plume;
      const pts = [...k.engines.map(e => ({ p: [e.p[0], e.p[1], e.p[2] - e.r * .3], c: pc, s: e.r * 5.2, b: 0 })), ...k.lights.map(l => ({ p: l.p, c: l.c, s: l.size * 1.9, b: l.blink }))], lg = new THREE.BufferGeometry(), F = (n, a, z) => lg.setAttribute(n, new THREE.Float32BufferAttribute(a, z)); F('position', pts.flatMap(p => p.p), 3); F('color', pts.flatMap(p => C(p.c).toArray()), 3); F('aInst', pts.flatMap(p => [p.s, p.b]), 2);
      for (const g of [body, lit, plume, lg]) g.userData.shared = true; k.parts.flat().forEach(g => g.dispose()); const o = { body, lit, plume, lg, size: body.boundingSphere.radius, hard: k.hard, tris: body.attributes.position.count / 3, cls, f }; this.cache.set(key, o); return o;
    }
    create(f, cls) {
      const d = this.design(f, cls), m = this.material(f), g = new THREE.Group(), body = new THREE.Mesh(d.body, m.std), lit = new THREE.Mesh(d.lit, m.glow); body.castShadow = body.receiveShadow = true; g.add(body, lit);
      const T = { value: .2 }, A = { value: 1 }, plume = new THREE.Mesh(d.plume, additive({ uniforms: { uTime: this.time, uC: { value: new THREE.Color(AD.FACTIONS[f].plume) }, uT: T }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: PLUME_FS })), lights = new THREE.Points(d.lg, additive({ uniforms: { uTime: this.time, uPR: this.pr, uT: T, uA: A, uH: this.h }, vertexShader: LIGHT_VS, fragmentShader: LIGHT_FS })); plume.renderOrder = 6; lights.renderOrder = 7; g.add(plume, lights);
      return { g, design: d, thrust: T, setMask: on => { body.material = on ? this.maskMat : m.std; body.castShadow = !on; lit.visible = plume.visible = !on; A.value = on ? .18 : 1; } };
    }
    update(t) { this.time.value = t; this.pr.value = this.core.pixelRatio; this.h.value = this.core.height / (2 * Math.tan(this.core.camera.fov * Math.PI / 360)); for (const m of this.mats.values()) if (m.pulse) m.glow.color.setScalar(1 - m.pulse * .32 + m.pulse * .32 * Math.sin(t * 2.6)); }
  }
  AD.ships = { ShipYard, panelTexture, boxUV, STYLES: Object.keys(STYLE), DIM };
})();

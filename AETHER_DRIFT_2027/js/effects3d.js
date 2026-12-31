// Taktikebene, Terrain, Radar-Echos, Kurslinien, Gefechtseffekte und Wrackfelder
(() => {
  const AD = globalThis.AD, { THREE } = AD.lib, { map, toWorld, additive, Ribbon, RIBBON_VS, glowSprite, disposeTree, damp, visRng, clamp, NOISE } = AD.core;


class Tactical {
  constructor(core) {
    this.core = core; this.group = new THREE.Group(); core.scene.add(this.group); this.time = { value: 0 };
    this.noise = core.bake(NOISE + 'varying vec2 vUv; float tile(vec2 u,float s,float o){ vec2 q=u*s; vec4 n=vec4(fbm(vec3(q,o),5),fbm(vec3(q-vec2(s,0.),o),5),fbm(vec3(q-vec2(0.,s),o),5),fbm(vec3(q-s,o),5)); vec2 w=u; return mix(mix(n.x,n.y,w.x),mix(n.z,n.w,w.x),w.y); } void main(){ gl_FragColor=vec4(tile(vUv,5.,1.)+.5,tile(vUv,9.,7.)+.5,tile(vUv,3.,3.)+.5,1.); }', {}, 512, 512, { wrapT: THREE.RepeatWrapping });
    this.initFog();
    this.pu = { uFogT: { value: this.fogRT.texture }, uHalf: { value: 1200 }, uTime: this.time, uGrid: { value: 1 }, uCur: { value: new THREE.Vector3(1e5, 0, 0) }, uFocus: { value: new THREE.Vector2() }, uNoise: { value: this.noise.texture }, uFog: { value: 1 } };
    // Hexgitter, Koordinatenkreuze und Sensornebel in einem Shader; Ausgabe vormultipliziert (Licht + Abdunklung).
    const plane = this.plane = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), new THREE.ShaderMaterial({
      transparent: false, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: this.pu,
      vertexShader: 'varying vec2 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: /* glsl */`uniform sampler2D uFogT; uniform float uTime,uGrid,uFog,uHalf; uniform vec3 uCur; uniform vec2 uFocus; uniform sampler2D uNoise; varying vec2 vP;
        vec4 hexC(vec2 p){ const vec2 s=vec2(1.,1.7320508); vec4 c=floor(vec4(p,p-vec2(.5,1.))/s.xyxy)+.5; vec4 h=vec4(p-c.xy*s,p-(c.zw+.5)*s); return dot(h.xy,h.xy)<dot(h.zw,h.zw)?vec4(h.xy,c.xy*s):vec4(h.zw,(c.zw+.5)*s); }
        float hexD(vec2 p){ p=abs(p); return max(dot(p,vec2(.5,.8660254)),p.x); }
        void main(){
          vec2 uv=vP/(uHalf*2.4)+.5; float v=texture2D(uFogT,vec2(uv.x,1.-uv.y)).r; float cov=smoothstep(.0,.24,v);
          vec3 n=texture2D(uNoise,vP*.0017+uTime*.0011).rgb; float n2=texture2D(uNoise,vP*.0043-uTime*.0017).g;
          float fog=(1.-cov)*uFog; float dark=fog*(.52+.34*smoothstep(.35,.7,n.r*.6+n2*.4)); vec3 col=vec3(.010,.022,.036)*fog*smoothstep(.45,.8,n.b*.5+n2*.55);
          float aa=max(fwidth(v),.0004); float edge=smoothstep(aa*1.6,0.,abs(v-.012-aa)); float inner=smoothstep(.16,.012,v)*step(.012,v);
          col+=vec3(.16,.62,.86)*(edge*.42+inner*.045)*uFog;
          float q=max(abs(vP.x),abs(vP.y))-uHalf; float out1=smoothstep(0.,260.,q); float ew=max(fwidth(q),.5); col+=vec3(1.,.55,.25)*smoothstep(ew*1.6,0.,abs(q))*.55*uFog; col+=vec3(.10,.05,.035)*out1*smoothstep(.4,.8,n.r*.5+n2*.55)*uFog; dark=max(dark,smoothstep(-30.,420.,q)*.92*uFog); if(q>0.) col*=1.-smoothstep(300.,900.,q);
          float fade=smoothstep(1500.,360.,length(vP-uFocus))*step(q,0.);
          if(uGrid>.003){ float s=34.; vec4 h=hexC(vP/s); float e=.5-hexD(h.xy); float w=fwidth(vP.x/s)+fwidth(vP.y/s); float line=smoothstep(w*.95,w*.2,e); float near=smoothstep(190.,0.,length(vP-uCur.xy));
            col+=vec3(.12,.46,.66)*line*uGrid*fade*(.085+.075*cov+.42*near*uCur.z);
            vec4 hc=hexC(uCur.xy/s); if(distance(hc.zw,h.zw)<.01) col+=vec3(.10,.42,.60)*(.16+.9*smoothstep(.09,.0,e))*uCur.z*uGrid;
            vec2 g=abs(fract(vP/200.+.5)-.5)*200.; float pw=fwidth(vP.x)+fwidth(vP.y); float cr=max(step(g.x,5.)*smoothstep(pw*.8,pw*.2,g.y),step(g.y,5.)*smoothstep(pw*.8,pw*.2,g.x)); col+=vec3(.35,.8,1.)*cr*.5*uGrid*fade; }
          gl_FragColor=vec4(col,dark*.9); }`,
    }));
    plane.rotation.x = -Math.PI / 2; plane.renderOrder = -50; plane.frustumCulled = false; this.group.add(plane);

    this.storms = new Map(); this.echoes = []; this.zones = []; this.mines = []; this.jams = [];
    this.pathMat = this.courseMat('#58d6ff', 1); this.path = new Ribbon(72, this.pathMat); this.group.add(this.path.mesh);
    this.ghostMat = this.courseMat('#9fe8ff', .42); this.ghost = new Ribbon(72, this.ghostMat); this.group.add(this.ghost.mesh);
    this.others = [];
    this.pips = Array.from({ length: 24 }, () => { const s = glowSprite('#b9f0ff', 5, 1.6); s.visible = false; this.group.add(s); return s; });
    this.range = this.ring(/* glsl */`float a=atan(vP.y,vP.x); float w=fwidth(d); float l=smoothstep(w*1.6,0.,abs(d-.985)); float da=smoothstep(.35,.5,abs(fract(a*9.549+uTime*.12)-.5)*1.); float tick=step(.965,d)*smoothstep(.02,.012,abs(fract(a*5.7296)-.5)); float fill=smoothstep(.55,1.,d)*.055; c=uC*(l*(.35+.9*da)+tick*.5*step(d,.985)+fill*step(d,.985));`, '#58d6ff'); this.group.add(this.range);
    this.select = this.ring(/* glsl */`float a=atan(vP.y,vP.x)+uTime*.35; float w=fwidth(d); float q=abs(fract(a/6.2831853*4.)-.5); float br=smoothstep(.30,.32,q); float l=smoothstep(.035,.015,abs(d-.93)); float th=smoothstep(w*1.4,0.,abs(d-.82))*.35; c=uC*(l*br*1.6+th);`, '#8fe6ff'); this.group.add(this.select);
    this.aim = this.ring(/* glsl */`float a=atan(vP.y,vP.x)-uTime*.8; float w=fwidth(d); float q=abs(fract(a/6.2831853*3.)-.5); float p=fract(uTime*.7); float l=smoothstep(.07,.03,abs(d-.6))*smoothstep(.2,.24,q); float pul=smoothstep(.06,0.,abs(d-p))*(1.-p); float dot=smoothstep(.12,.07,d); c=uC*(l*1.5+pul*.9+dot*1.4);`, '#ffd27a'); this.group.add(this.aim);
    this.initIcons(); this.range.visible = this.select.visible = this.aim.visible = this.path.mesh.visible = this.ghost.mesh.visible = false;
  }
  courseMat(color, op) {
    return additive({
      uniforms: { uWidth: { value: 1.5 }, uPx: { value: 3 }, uTime: this.time, uC: { value: new THREE.Color(color) }, uOp: { value: op }, uLen: { value: 100 } }, vertexShader: RIBBON_VS,
      fragmentShader: `uniform vec3 uC; uniform float uTime,uOp,uLen; varying vec3 vA; void main(){ float x=abs(vA.x); float core=exp(-x*x*22.),halo=exp(-x*x*3.5)*.22*(1.-x); float s=vA.y*uLen; float dash=.45+.55*smoothstep(.0,.25,fract(s*.075-uTime*.9))*smoothstep(1.,.6,fract(s*.075-uTime*.9)); float e=smoothstep(0.,.04,vA.y)*smoothstep(1.,.97,vA.y)*.8+.2; float hd=exp(-pow(fract(s/260.-uTime*.32)*9.,2.)); gl_FragColor=vec4(uC*(core*(dash*1.35+hd*1.6)+halo)*e*uOp*vA.z,1.); }`,
    });
  }
  ring(body, color) {
    const m = additive({ uniforms: { uTime: this.time, uC: { value: new THREE.Color(color) } }, vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `uniform vec3 uC; uniform float uTime; varying vec2 vP; void main(){ float d=length(vP); if(d>1.)discard; vec3 c=vec3(0.); ${body} gl_FragColor=vec4(c,1.); }` });
    const r = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); r.rotation.x = -Math.PI / 2; r.renderOrder = 4; return r;
  }
  // Sensorabdeckung als kleine Textur: beliebig viele Quellen, Vereinigung über MAX-Blending
  initFog() {
    this.fogRT = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position); this.fogA = new THREE.InstancedBufferAttribute(new Float32Array(600 * 3), 3); g.setAttribute('aS', this.fogA); g.instanceCount = 0;
    this.fogMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uHalf: { value: 1200 } }, vertexShader: 'attribute vec3 aS; uniform float uHalf; varying vec2 vP; void main(){ vP=position.xy; gl_Position=vec4((vec2(aS.x,-aS.y)+position.xy*aS.z)/(uHalf*1.2),0.,1.); }', fragmentShader: 'varying vec2 vP; void main(){ gl_FragColor=vec4(vec3(max(0.,1.-length(vP))),1.); }' })); this.fogMesh.frustumCulled = false; this.fogScene = new THREE.Scene(); this.fogScene.add(this.fogMesh); this.fogCam = new THREE.Camera();
  }
  setSources(list) {
    const n = Math.min(600, list.length), a = this.fogA.array; for (let i = 0; i < n; i++) { a[i * 3] = list[i].x; a[i * 3 + 1] = list[i].z; a[i * 3 + 2] = list[i].r; } this.fogA.needsUpdate = true; this.fogMesh.geometry.instanceCount = n; const H = map.half; this.fogMesh.material.uniforms.uHalf.value = H; this.pu.uHalf.value = H;
    const r = this.core.renderer, p = r.getRenderTarget(); r.setRenderTarget(this.fogRT); r.clear(); r.render(this.fogScene, this.fogCam); r.setRenderTarget(p);
  }

  curve(a, b) { const d = a.distanceTo(b), m = a.clone().lerp(b, .5); m.y += 8 + Math.min(150, d * .26); return new THREE.QuadraticBezierCurve3(a, m, b); }
  drawCourse(rib, a, b) { const c = this.curve(a, b); rib.set(c.getPoints(rib.n - 1)); rib.mesh.material.uniforms.uLen.value = a.distanceTo(b); rib.mesh.visible = true; return c; }
  // course: { from:Vector3, to:Vector3, fractions:[0..1] } oder null
  setCourse(course) {
    this.path.mesh.visible = this.aim.visible = !!course; this.pips.forEach(p => { p.visible = false; });
    if (!course) return;
    const c = this.drawCourse(this.path, course.from, course.to); this.aim.position.copy(course.to).setY(.6); this.aim.scale.setScalar(11);
    course.fractions.slice(0, this.pips.length).forEach((f, i) => { this.pips[i].visible = f < .995; this.pips[i].position.copy(c.getPoint(f)); });
  }
  setPreview(from, to) { if (!from) { this.ghost.mesh.visible = false; return; } this.drawCourse(this.ghost, from, to); }
  setOthers(list) {
    while (this.others.length < list.length) { const r = new Ribbon(40, this.courseMat('#3f9fd0', .5)); this.others.push(r); this.group.add(r.mesh); }
    this.others.forEach((r, i) => { if (list[i]) this.drawCourse(r, list[i].from, list[i].to); else r.mesh.visible = false; });
  }
  setRange(pos, r) { this.range.visible = !!pos; if (pos) { this.range.position.copy(pos).setY(.4); this.range.scale.setScalar(r / .985); } }

  // --- Ionenstürme: gestaffelte Wirbelscheiben, Funkenpartikel und zufällige Entladungen ---
  syncStorms(storms) {
    const keep = new Set(storms.map(s => s.id)); for (const [id, v] of this.storms) if (!keep.has(id)) { v.bolts.forEach(b => b.r.dispose()); disposeTree(v.g); this.storms.delete(id); }
    storms.forEach((s, i) => { let v = this.storms.get(s.id); if (!v) { v = this.createStorm(i); this.storms.set(s.id, v); } v.r = s.radius; v.goal.copy(toWorld(s.x, s.y)); if (v.fresh) { v.g.position.copy(v.goal); v.fresh = false; } });
  }
  // Nebelbänke: ruhige Verwandte der Stürme, ohne Blitze
  syncZones(list) {
    this.zones.forEach(disposeTree); this.zones = list.map((z, i) => {
      const g = new THREE.Group(), warm = i % 3 === 1; g.position.copy(toWorld(z.x, z.y)); const n = this.core.level === 'standard' ? 3 : this.core.level === 'ultra' ? 7 : 5;
      for (let k = 0; k < n; k++) { const h = n > 1 ? (k / (n - 1)) * 2 - 1 : 0, m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: this.time, uNoise: { value: this.noise.texture }, uC: { value: new THREE.Color(warm ? '#6a2b52' : '#23405f') }, uK: { value: k + i * 3.7 }, uN: { value: n } }, vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform sampler2D uNoise; uniform float uTime,uK,uN; uniform vec3 uC; varying vec2 vP; void main(){ float d=length(vP); if(d>1.)discard; vec2 q=vP*.42+uK*.13; vec2 w=texture2D(uNoise,q*.6+uTime*.0012).rg-.5; float n=texture2D(uNoise,q+w*.5).r*.62+texture2D(uNoise,q*2.3-w*.7+uTime*.001).g*.4; float a=smoothstep(.36,.72,n)*smoothstep(1.,.3,d+(n-.5)*.9); gl_FragColor=vec4(uC*a*(.35+n*.9)*2.2/uN,a*1.5/uN); }' }), p = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); p.rotation.x = -Math.PI / 2; const s = z.radius * 1.12 * Math.sqrt(1 - h * h * .4); p.scale.set(s, s, 1); p.position.y = h * z.radius * .13; p.renderOrder = -20 + k; g.add(p); }
      this.group.add(g); return g;
    });
  }
  syncMines(list) {
    this.mines.forEach(disposeTree); this.mines = list.map((m, i) => { const g = new THREE.Group(), r = visRng(i * 31 + m.x), n = 16, im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.5, 0), new THREE.MeshStandardMaterial({ color: '#55606c', metalness: .7, roughness: .5, flatShading: true }), n), M = new THREE.Matrix4(), p = [], c = new THREE.Color(m.color); for (let k = 0; k < n; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * m.r * .92, y = (r() - .5) * 14; im.setMatrixAt(k, M.makeTranslation(Math.cos(a) * d, y, Math.sin(a) * d)); p.push(Math.cos(a) * d, y, Math.sin(a) * d); } im.frustumCulled = false;
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const pts = new THREE.Points(pg, additive({ uniforms: { uTime: this.time, uC: { value: c }, uPR: { value: this.core.pixelRatio } }, vertexShader: 'uniform float uTime,uPR; varying float vA; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vA=pow(max(sin(uTime*2.2+position.x),0.),6.)+.15; gl_PointSize=clamp(9000./-mv.z,3.,26.)*uPR; gl_Position=projectionMatrix*mv; }', fragmentShader: 'uniform vec3 uC; varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(uC*2.*vA*exp(-d*d*6.),1.); }' })); pts.frustumCulled = false;
      const ring = this.ring('float w=fwidth(d); float a=atan(vP.y,vP.x); c=uC*(smoothstep(w*1.6,0.,abs(d-.98))*step(.5,fract(a*6.366))*.6+smoothstep(.6,1.,d)*.04);', m.color); ring.scale.setScalar(m.r); g.add(im, pts, ring); g.position.copy(toWorld(m.x, m.y)); this.group.add(g); return g; });
  }
  syncJams(list) { this.jams.forEach(disposeTree); this.jams = list.map(j => { const r = this.ring('float a=atan(vP.y,vP.x); float w=fwidth(d); float n=fract(sin(floor(d*46.)*91.7+floor(uTime*9.))*437.5); float l=step(.86,n)*smoothstep(1.,.2,d)*.16; c=uC*(l+smoothstep(w*1.6,0.,abs(d-.985))*(.4+.4*step(.5,fract(a*4.774+uTime*.3))));', j.color); r.scale.setScalar(j.radius); r.position.copy(toWorld(j.x, j.y, .8)); this.group.add(r); return r; }); }
  // Schiffssymbole für die Fernansicht und Besitzringe um Welten, je ein Zeichenaufruf
  initIcons() {
    const S = 128, keys = Object.keys(AD.ICONS), cv = document.createElement('canvas'); cv.width = S * 5; cv.height = S * 2; const x = cv.getContext('2d'); keys.forEach((k, i) => { x.save(); x.translate((i % 5) * S + 16, (i / 5 | 0) * S + 16); x.scale(4, 4); x.fillStyle = '#fff'; x.fill(new Path2D(AD.ICONS[k]), 'evenodd'); x.restore(); }); this.iconIdx = Object.fromEntries(keys.map((k, i) => [k, i]));
    const tex = new THREE.CanvasTexture(cv); tex.flipY = false; const mk = (n, vs, fs, ex = {}) => { const g = new THREE.BufferGeometry(), A = (k, s) => { const a = new THREE.BufferAttribute(new Float32Array(n * s), s); g.setAttribute(k, a); return a; }, o = { n, pos: A('position', 3), col: A('color', 3), inf: A('aInst', 4) }; g.setDrawRange(0, 0); o.mesh = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { t: { value: tex }, uPR: { value: 1 }, uTime: this.time, uH: { value: 900 } }, vertexShader: vs, fragmentShader: fs, ...ex })); o.mesh.frustumCulled = false; o.mesh.renderOrder = 20; this.group.add(o.mesh); return o; };
    this.icons = mk(900, 'attribute vec4 aInst; attribute vec3 color; uniform float uPR; varying vec3 vC; varying vec4 vI; void main(){ vC=color; vI=aInst; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=aInst.y*uPR; }', 'uniform sampler2D t; varying vec3 vC; varying vec4 vI; void main(){ float i=floor(vI.x+.5); vec2 c=vec2(mod(i,5.),floor(i/5.)); vec2 p=gl_PointCoord; float a=texture2D(t,(c+p)/vec2(5.,2.)).a; vec2 q=(p-.5)*1.16+.5; float o=texture2D(t,(c+clamp(q,0.,1.))/vec2(5.,2.)).a; float k=max(a,o); if(k*vI.z<.02)discard; gl_FragColor=vec4(mix(vec3(.01,.02,.04),vC*1.05,a),k*vI.z); }');
    this.halos = mk(400, 'attribute vec4 aInst; attribute vec3 color; uniform float uPR,uH; varying vec3 vC; varying vec4 vI; void main(){ vC=color; vI=aInst; vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; gl_PointSize=max(aInst.x*2.*uH/-mv.z,aInst.y)*uPR; }', 'uniform float uTime; varying vec3 vC; varying vec4 vI; void main(){ vec2 p=gl_PointCoord-.5; float d=length(p)*2.; float w=fwidth(d); float l=smoothstep(w*2.2,w*.6,abs(d-.93)); float a=atan(p.y,p.x); if(vI.w>.5) l*=step(.35,fract(a*1.909+uTime*.4)); float g=smoothstep(.6,.93,d)*step(d,.93)*.12; if(l+g<.02||d>1.)discard; gl_FragColor=vec4(vC,(l+g)*vI.z); }');
  }
  fill(o, list) { const n = Math.min(o.n, list.length), P = o.pos.array, C = o.col.array, I = o.inf.array, c = (this.tmpC ??= new THREE.Color()); for (let i = 0; i < n; i++) { const e = list[i]; P[i * 3] = e.x; P[i * 3 + 1] = e.y; P[i * 3 + 2] = e.z; c.set(e.color); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; I.set(e.i, i * 4); } o.pos.needsUpdate = o.col.needsUpdate = o.inf.needsUpdate = true; o.mesh.geometry.setDrawRange(0, n); const u = o.mesh.material.uniforms; u.uPR.value = this.core.pixelRatio; u.uH.value = this.core.height / (2 * Math.tan(this.core.camera.fov * Math.PI / 360)); }
  createStorm(i) {
    const g = new THREE.Group(), rnd = visRng(77 + i * 13), u = { uTime: this.time, uNoise: { value: this.noise.texture }, uFlash: { value: 0 }, uSeed: { value: rnd() * 10 }, uFp: { value: new THREE.Vector2() } };
    for (let k = 0; k < 7; k++) {
      const h = (k - 3) / 3, m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...u, uK: { value: k } },
        vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: /* glsl */`uniform sampler2D uNoise; uniform float uTime,uFlash,uSeed,uK; uniform vec2 uFp; varying vec2 vP;
          void main(){ float d=length(vP); if(d>1.)discard; float a=uTime*.028+d*.55+uK*.5; mat2 R=mat2(cos(a),-sin(a),sin(a),cos(a)); vec2 q=R*vP;
            vec2 wp=texture2D(uNoise,q*.22+uSeed+uTime*.006).rg-.5; float n=texture2D(uNoise,q*.30+wp*.5+uSeed+uK*.043).r, n2=texture2D(uNoise,q*.62+wp*.8-uTime*.010+uK*.09).g; float den=smoothstep(.40,.72,n*.6+n2*.44)*smoothstep(1.02,.3,d+(n-.5)*1.1+(n2-.5)*.4);
            float fil=pow(max(1.-abs(n2-.5)*2.,0.),14.)*den; float fl=uFlash*exp(-dot(vP-uFp,vP-uFp)*7.); vec3 c=mix(vec3(.010,.030,.075),vec3(.05,.20,.40),smoothstep(.35,.7,n2))*den*.75+vec3(.16,.55,1.)*fil*.16+vec3(.30,.55,1.05)*fl*den*.34;
            gl_FragColor=vec4(c,den*.36); }`,
      });
      const disc = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); disc.rotation.x = -Math.PI / 2; const w = Math.sqrt(1 - h * h * .55); disc.scale.set(w, w, 1); disc.position.y = h * .24; disc.renderOrder = 5 + k; g.add(disc);
    }
    const n = 240, p = new Float32Array(n * 3), a = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { const r = Math.sqrt(rnd()) * .95; p.set([r, (rnd() - .5) * .55 * (1 - r * .6), rnd() * 6.283], k * 3); a.set([.05 + .16 * (1 - r), rnd(), 2 + rnd() * 9], k * 3); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(p, 3)); pg.setAttribute('aV', new THREE.BufferAttribute(a, 3)); pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.2);
    const pts = new THREE.Points(pg, additive({ uniforms: { ...u, uPR: { value: 1 } }, vertexShader: 'attribute vec3 aV; uniform float uTime,uPR; varying float vA; void main(){ float a=position.z+uTime*aV.x; vec4 mv=modelViewMatrix*vec4(cos(a)*position.x,position.y,sin(a)*position.x,1.); float t=sin(uTime*aV.z+aV.y*40.); vA=.18+pow(max(t,0.),6.)*1.8; gl_PointSize=clamp(uPR*(500.+900.*aV.y)/-mv.z,1.,5.*uPR); gl_Position=projectionMatrix*mv; }', fragmentShader: 'varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(.35,.8,1.2)*vA*smoothstep(1.,0.,d),1.); }' }));
    pts.renderOrder = 13; g.add(pts);
    const bolts = Array.from({ length: 3 }, () => {
      const m = additive({ uniforms: { uWidth: { value: .9 }, uPx: { value: 2.4 }, uL: { value: 0 } }, vertexShader: RIBBON_VS, fragmentShader: 'uniform float uL; varying vec3 vA; void main(){ float x=abs(vA.x); gl_FragColor=vec4((vec3(.75,.92,1.3)*exp(-x*x*30.)*3.2+vec3(.12,.4,.95)*exp(-x*x*3.)*.5)*uL*vA.z,1.); }' });
      const r = new Ribbon(18, m); r.mesh.renderOrder = 14; this.group.add(r.mesh); return { r, m, life: 0, next: 1 + rnd() * 4 };
    });
    g.userData.pts = pts; this.group.add(g);
    return { g, u, pts, bolts, goal: new THREE.Vector3(), r: 55, fresh: true, rnd, scale: 0 };
  }
  strike(v, b) {
    const { rnd } = v, a0 = rnd() * 6.28, a1 = a0 + 1 + rnd() * 3, r = v.r * .72, h = v.r * .2;
    const p0 = new THREE.Vector3(Math.cos(a0) * r * rnd(), (rnd() - .2) * h, Math.sin(a0) * r * rnd()), p1 = new THREE.Vector3(Math.cos(a1) * r, (rnd() - .5) * h, Math.sin(a1) * r), pts = [];
    for (let i = 0; i < b.r.n; i++) { const t = i / (b.r.n - 1), e = Math.sin(t * Math.PI) * v.r * .17; pts.push(p0.clone().lerp(p1, t).add(new THREE.Vector3((rnd() - .5) * e * 2, (rnd() - .5) * e, (rnd() - .5) * e * 2)).add(v.g.position)); }
    b.r.set(pts, t => .35 + .65 * Math.sin(t * Math.PI)); b.life = 1; v.u.uFp.value.set((p0.x + p1.x) / 2 / v.r, -(p0.z + p1.z) / 2 / v.r); v.u.uFlash.value = 1;
  }

  // --- Unidentifizierte Radar-Echos als Hologramm-Pings ---
  syncEchoes(list) {
    while (this.echoes.length > list.length) disposeTree(this.echoes.pop().g);
    list.forEach((e, i) => { const v = this.echoes[i] ??= this.createEcho(); v.g.position.copy(toWorld(e.x, e.y)); v.heavy = e.heavy; v.core.scale.setScalar(v.heavy ? 6.5 : 4.6); });
  }
  createEcho() {
    const g = new THREE.Group();
    const core = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.OctahedronGeometry(1, 0)), new THREE.LineBasicMaterial({ color: new THREE.Color('#ffb547').multiplyScalar(2.1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); core.position.y = 9;
    const holo = new THREE.Mesh(new THREE.OctahedronGeometry(1, 1), additive({ uniforms: { uTime: this.time }, vertexShader: 'varying vec3 vN,vV; varying float vY; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-mv.xyz; vY=(modelMatrix*vec4(position,1.)).y; gl_Position=projectionMatrix*mv; }', fragmentShader: 'uniform float uTime; varying vec3 vN,vV; varying float vY; void main(){ float f=pow(max(1.-abs(dot(normalize(vN),normalize(vV))),0.),2.); float s=.45+.55*step(.5,fract(vY*1.1-uTime*1.4)); gl_FragColor=vec4(vec3(1.,.6,.18)*(f*.9+.07)*s,1.); }' }));
    core.add(holo);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, 9, 6, 1, true), additive({ vertexShader: 'varying float vY; void main(){ vY=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float vY; void main(){ gl_FragColor=vec4(vec3(1.,.6,.2)*vY*.7,1.); }' })); beam.position.y = 4.5;
    const ping = this.ring('float w=0.; for(int i=0;i<3;i++){ float p=fract(uTime*.38+float(i)*.333); w+=smoothstep(.035,0.,abs(d-p))*pow(max(1.-p,0.),1.4); } float a=atan(vP.y,vP.x); w+=smoothstep(.02,.0,abs(d-.3))*step(.5,fract(a*3.8197+uTime*.2))*.7; c=uC*w*1.15;', '#ffb547'); ping.scale.setScalar(27); ping.position.y = .5;
    g.add(core, beam, ping); this.group.add(g); return { g, core };
  }
  update(dt, t, cam, focus, dist) {
    this.time.value = t; this.plane.position.set(focus.x, 0, focus.z); this.pu.uFocus.value.set(focus.x, focus.z);
    this.pu.uGrid.value = (1 - THREE.MathUtils.smoothstep(dist, 900, 2300)) * (.3 + .7 * THREE.MathUtils.smoothstep(dist, 150, 480));
    for (const e of this.echoes) { e.core.rotation.y = t * .9; e.core.position.y = 9 + Math.sin(t * 1.7) * 1.2; }
    for (const z of [...this.echoes.map(e => e.g)]) z.scale.setScalar(Math.max(1, dist / 700));
    for (const v of this.storms.values()) {
      v.scale += (1 - v.scale) * damp(1.5, dt); v.g.position.lerp(v.goal, damp(1.6, dt)); v.g.scale.set(v.r * v.scale * 1.12, v.r * v.scale, v.r * v.scale * 1.12); v.pts.material.uniforms.uPR.value = this.core.pixelRatio;
      v.u.uFlash.value *= Math.exp(-dt * 7);
      for (const b of v.bolts) { b.next -= dt; if (b.next < 0 && !this.calm) { this.strike(v, b); b.next = b.life && v.rnd() < .4 ? .09 : 1.2 + v.rnd() * 5; } b.life = Math.max(0, b.life - dt * 4.5); b.m.uniforms.uL.value = b.life * (b.life > .6 ? 1 : .5 + .5 * Math.sin(t * 90)); b.r.mesh.visible = b.life > .01; }
    }
  }
}


const WEAPON = {
  sol: { color: '#5fd0ff', kind: 'beam' }, vesper: { color: '#b46bff', kind: 'plasma' }, valkyr: { color: '#ff9a3d', kind: 'torpedo' }, khyber: { color: '#86ff4a', kind: 'plasma' }, gilde: { color: '#ffd86a', kind: 'beam' },
  chrono: { color: '#cfe6ff', kind: 'beam' }, asche: { color: '#ffb060', kind: 'torpedo' }, zero: { color: '#ff4a2a', kind: 'beam' }, nyx: { color: '#ffc040', kind: 'plasma' }, vortex: { color: '#3ff0d0', kind: 'beam' },
};
const BEAM_FS = 'uniform vec3 uC; uniform float uL; varying vec3 vA; void main(){ float x=abs(vA.x); float e=smoothstep(0.,.02,vA.y)*smoothstep(1.,.98,vA.y); gl_FragColor=vec4((uC*exp(-x*x*9.)*2.6+vec3(1.)*exp(-x*x*60.)*3.)*uL*e*vA.z,1.); }';

class Fx {
  constructor(core) { this.core = core; this.group = new THREE.Group(); core.scene.add(this.group); this.live = []; this.shake = 0; this.flash = 0; this.wrecks = new Map(); this.calm = false; this.rnd = visRng(4711);
    this.light = new THREE.PointLight('#ffb070', 0, 260, 1.4); core.scene.add(this.light); this.pr = { value: 1 }; }
  add(dur, obj, step, end) { if (obj) this.group.add(obj); const e = { t: 0, dur, obj, step, end }; step(0, e); this.live.push(e); return e; }
  finish(e) { if (e.obj) disposeTree(e.obj); e.end?.(); }
  clear() { const l = this.live; this.live = []; l.forEach(e => { if (e.obj) disposeTree(e.obj); }); this.shake = this.flash = 0; this.light.intensity = 0; }

  beam(getA, getB, color, dur = .42) {
    const u = { uWidth: { value: 1.1 }, uPx: { value: 2.6 }, uC: { value: new THREE.Color(color) }, uL: { value: 1 } }, r = new Ribbon(2, additive({ uniforms: u, vertexShader: RIBBON_VS, fragmentShader: BEAM_FS }));
    this.add(dur, r.mesh, k => { r.set([getA(), getB()]); u.uL.value = Math.min(1, k * 12) * Math.pow(1 - k, .7); u.uWidth.value = 1.3 * (1 - k * .6); });
  }
  bolt(getA, getB, color, kind, dur, hit) {
    const torp = kind === 'torpedo', g = new THREE.Group(), head = glowSprite(color, torp ? 7 : 6, 3.4), core = glowSprite('#ffffff', torp ? 2.6 : 2.4, 5); g.add(head, core);
    const u = { uWidth: { value: torp ? .7 : 1.1 }, uPx: { value: 1.6 }, uC: { value: new THREE.Color(color) }, uL: { value: .8 } }, tr = new Ribbon(14, additive({ uniforms: u, vertexShader: RIBBON_VS, fragmentShader: BEAM_FS })); g.add(tr.mesh);
    const a0 = getA().clone(), side = (this.rnd() - .5) * (torp ? 16 : 4), up = torp ? 5 + this.rnd() * 7 : 1;
    const at = (t, b) => { const p = a0.clone().lerp(b, t), n = new THREE.Vector3(-(b.z - a0.z), 0, b.x - a0.x).normalize(), s = Math.sin(t * Math.PI); return p.addScaledVector(n, side * s).setY(p.y + up * s); };
    this.add(dur, g, k => { const e = torp ? k * k * (1.6 - .6 * k) : k, b = getB(), p = at(e, b); head.position.copy(p); core.position.copy(p); tr.set(Array.from({ length: 14 }, (_, i) => at(Math.max(0, e - (13 - i) * (torp ? .03 : .014)), b)), t => t * t); }, hit);
  }
  fire(faction, getA, getB, hit) {
    const w = WEAPON[faction] || WEAPON.sol;
    if (w.kind === 'beam') { this.beam(getA, getB, w.color); this.muzzle(getA(), w.color); hit(); }
    else { this.muzzle(getA(), w.color); this.bolt(getA, getB, w.color, w.kind, w.kind === 'torpedo' ? .62 : .34, hit); }
  }
  muzzle(p, color) { const s = glowSprite(color, 9, 3); s.position.copy(p); this.add(.18, s, k => { s.material.opacity = 1 - k; }); }

  // Schildtreffer: Hexmuster und Druckwelle laufen vom Einschlagpunkt über die Kugel.
  shield(getPos, from, radius, color) {
    const dir = from.clone().sub(getPos()).normalize(), u = { uK: { value: 0 }, uD: { value: dir }, uC: { value: new THREE.Color(color) } };
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 26), additive({ uniforms: u, side: THREE.FrontSide,
      vertexShader: 'varying vec3 vP,vN,vV; void main(){ vP=position; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
      fragmentShader: /* glsl */`uniform float uK; uniform vec3 uD,uC; varying vec3 vP,vN,vV; float hx(vec2 p){ const vec2 s=vec2(1.,1.732); vec4 c=floor(vec4(p,p-vec2(.5,1.))/s.xyxy)+.5; vec4 h=vec4(p-c.xy*s,p-(c.zw+.5)*s); vec2 q=abs(dot(h.xy,h.xy)<dot(h.zw,h.zw)?h.xy:h.zw); return .5-max(dot(q,vec2(.5,.866)),q.x); }
        void main(){ vec3 n=normalize(vP); float a=acos(clamp(dot(n,uD),-1.,1.)); float f=uK*2.7; float ring=exp(-pow(abs(a-f)*6.,2.)); float in1=smoothstep(f,f-.9,a)*exp(-a*1.1); vec3 t=normalize(cross(uD,vec3(.13,1.,.2))),b=cross(uD,t); vec2 q=vec2(dot(n,t),dot(n,b))/(1.+max(dot(n,uD),-.6))*9.; float h=smoothstep(.07,.02,hx(q));
          float fr=pow(max(1.-abs(dot(normalize(vN),normalize(vV))),0.),2.); float k=pow(max(1.-uK,0.),1.3); gl_FragColor=vec4(uC*(ring*1.7+(h*.9+.14)*(ring+in1*1.2)+fr*.4+exp(-a*7.)*2.2*(1.-uK))*k,1.); }` })); m.renderOrder = 12;
    this.add(.75, m, k => { m.position.copy(getPos()); m.scale.setScalar(radius * (1 + .04 * Math.sin(k * 9))); u.uK.value = k; });
    this.sparks(getPos().addScaledVector(dir, radius * .9), color, 16, 14, .45);
  }
  sparks(p, color, n, speed, dur, size = 1) {
    const a = new Float32Array(n * 3), r = new Float32Array(n), R = this.rnd; for (let i = 0; i < n; i++) { const u = R() * 2 - 1, q = R() * 6.283, s = Math.sqrt(1 - u * u), v = speed * (.25 + Math.pow(R(), 1.6)); a.set([Math.cos(q) * s * v, u * v, Math.sin(q) * s * v], i * 3); r[i] = R(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aR', new THREE.BufferAttribute(r, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), speed * 2);
    const u = { uK: { value: 0 }, uC: { value: new THREE.Color(color) }, uPR: this.pr, uS: { value: size } };
    const o = new THREE.Points(g, additive({ uniforms: u, vertexShader: 'attribute float aR; uniform float uK,uPR,uS; varying float vA; void main(){ float e=1.-pow(max(1.-uK,0.),2.6); vec4 mv=modelViewMatrix*vec4(position*e,1.); vA=pow(max(1.-uK*(1.+aR*.7),0.),1.4); gl_PointSize=clamp(uS*uPR*(900.+1500.*aR)*vA/-mv.z,1.,26.*uPR); gl_Position=projectionMatrix*mv; }', fragmentShader: 'uniform vec3 uC; varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4((uC*2.+vec3(vA*vA*2.))*vA*smoothstep(1.,0.,d),1.); }' }));
    o.position.copy(p); o.renderOrder = 11; this.add(dur, o, k => { u.uK.value = k; });
  }
  explode(p, big = 1) {
    const o = new THREE.Group(); o.position.copy(p); const S = 13 * big, u = { uK: { value: 0 }, uS: { value: this.rnd() * 50 } };
    const fire = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 5), additive({ uniforms: u, side: THREE.FrontSide,
      vertexShader: 'uniform float uK,uS; varying vec3 vP,vN,vV; float w(vec3 p){ return sin(p.x*3.1+uS)*sin(p.y*3.7+uS*1.3)*sin(p.z*3.3-uS)+.5*sin(p.x*7.+uS*2.)*sin(p.y*6.3)*sin(p.z*7.7+uS); } void main(){ vP=position; vec3 q=position*(1.+.2*w(position+uK*.8)); vec4 mv=modelViewMatrix*vec4(q,1.); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
      fragmentShader: NOISE + 'uniform float uK,uS; varying vec3 vP,vN,vV; void main(){ vec3 p=vP*2.1+uS+vec3(0.,-uK*1.1,0.); vec3 w=vec3(fbm(p,3),fbm(p+5.,3),fbm(p+9.,3)); float n=ridged(p*1.1+w*1.3,5); float f=max(dot(normalize(vN),normalize(vV)),0.); float h=clamp(1.05-uK*1.9+n*1.05-(1.-f)*.7,0.,1.4); vec3 c=mix(vec3(.5,.04,.01),vec3(1.,.42,.08),smoothstep(.15,.6,h)); c=mix(c,vec3(1.,.9,.7),smoothstep(.7,1.2,h)); gl_FragColor=vec4(c*h*h*3.6*smoothstep(1.,.5,uK)*smoothstep(0.,.5,f),1.); }' })); fire.renderOrder = 10;
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), additive({ uniforms: u, vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float uK; varying vec2 vP; void main(){ float d=length(vP); if(d>1.)discard; float a=atan(vP.y,vP.x); float e=exp(-pow(abs(d-.93)*(26.+22.*uK),2.)); float t=smoothstep(.3,.93,d)*step(d,.95)*.18*(.7+.3*sin(a*37.)); gl_FragColor=vec4((vec3(.75,.88,1.3)*e*1.7+vec3(1.,.5,.2)*t)*pow(max(1.-uK,0.),1.5),1.); }' })); ring.rotation.x = -Math.PI / 2 + .12; ring.renderOrder = 9;
    const flash = glowSprite('#ffe2b8', 1, 3.6); o.add(fire, ring, flash);
    this.add(1.9, o, k => { u.uK.value = Math.min(1, k * 1.35); fire.scale.setScalar(S * (.25 + .95 * (1 - Math.pow(1 - k, 4)))); ring.scale.setScalar(S * 7.5 * (1 - Math.pow(1 - k, 2.4)) + .01); const f = Math.max(0, 1 - k * 5); flash.scale.setScalar(S * 11 * f + .01); this.light.position.copy(p).setY(p.y + 14); this.light.intensity = Math.pow(Math.max(0, 1 - k * 1.7), 2) * 4200 * big; });
    const q = this.core.q.parts; this.sparks(p, '#ff8a3a', Math.round((big < .5 ? 40 : 220) * q), 62 * big, 1.7, 1.2); if (big >= .5) this.sparks(p, '#ffd9a0', Math.round(90 * q), 105 * big, 1.0, .8);
    if (!this.calm && big >= .8) { this.shake = Math.max(this.shake, Math.min(1.3, big * .8)); this.flash = .14; }
  }
  // Einschlag auf einer Weltoberfläche: Schildblitz oder Explosion am Boden
  surface(center, from, radius, color, shielded) {
    const dir = from.clone().sub(center).normalize(); dir.x += (this.rnd() - .5) * .8; dir.y += (this.rnd() - .3) * .5; dir.z += (this.rnd() - .5) * .8; dir.normalize();
    if (shielded) this.shield(() => center.clone(), center.clone().add(dir), radius * 1.14, color); else this.explode(center.clone().addScaledVector(dir, radius * 1.01), .3);
    return dir;
  }
  wave(p, color, r, dur = 1.4) {
    const u = { uK: { value: 0 }, uC: { value: new THREE.Color(color) } }, m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), additive({ uniforms: u, vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float uK; uniform vec3 uC; varying vec2 vP; void main(){ float d=length(vP); float s=0.; for(int i=0;i<3;i++){ float k=uK*1.3-float(i)*.15; if(k>0.) s+=exp(-pow(abs(d-k)*34.,2.))*max(1.-k,0.); } gl_FragColor=vec4(uC*s*1.7*step(d,1.),1.); }' })); m.rotation.x = -Math.PI / 2; m.position.copy(p).setY(p.y + .8); m.scale.setScalar(r); m.renderOrder = 8; this.add(dur, m, k => { u.uK.value = k; });
  }
  warp(p, dir, color) {
    this.wave(p, color, 34, .9); const s = glowSprite(color, 1, 4); s.position.copy(p); this.add(.5, s, k => { s.scale.set(70 * Math.sin(Math.min(1, k * 1.6) * Math.PI) + .1, 5 * (1 - k), 1); s.material.opacity = 1 - k; });
  }
  arcs(getPos, r) {
    for (let i = 0; i < 4; i++) { const u = { uWidth: { value: .5 }, uPx: { value: 1.8 }, uC: { value: new THREE.Color('#7fd0ff') }, uL: { value: 1 } }, b = new Ribbon(10, additive({ uniforms: u, vertexShader: RIBBON_VS, fragmentShader: BEAM_FS })), R = this.rnd; let last = -1;
      this.add(.7 + i * .12, b.mesh, k => { const f = Math.floor(k * (this.calm ? 2 : 7)); u.uL.value = 1 - k; if (f === last) return; last = f; const c = getPos(), a = R() * 6.28; b.set(Array.from({ length: 10 }, (_, j) => new THREE.Vector3(c.x + Math.cos(a + j * .32) * r * (1 + (R() - .5) * .5), c.y + (R() - .5) * r * .9, c.z + Math.sin(a + j * .32) * r * (1 + (R() - .5) * .5)))); }); }
  }

  // --- Wrackfelder: dieselben Trümmer, die bei der Explosion wegfliegen, bleiben als Feld liegen ---
  syncWrecks(wrecks) {
    const keep = new Set();
    wrecks.slice(-40).forEach(w => { let n = 0, key; do key = `${w.x}:${w.y}:${n++}`; while (keep.has(key)); keep.add(key); if (!this.wrecks.has(key)) this.wrecks.set(key, this.createWreck(w, key)); });
    for (const [k, v] of this.wrecks) if (!keep.has(k)) { disposeTree(v.g); this.wrecks.delete(k); }
  }
  createWreck(w, key) {
    const r = visRng((w.x * 73856093) ^ (w.y * 19349663) ^ key.length), g = new THREE.Group(); g.position.copy(this.place(w.x, w.y)); const n = 46;
    const geos = [new THREE.BoxGeometry(2.2, .3, 1.5), new THREE.TetrahedronGeometry(1, 0), new THREE.CylinderGeometry(.22, .3, 3, 6)];
    const mat = new THREE.MeshStandardMaterial({ color: '#77736e', metalness: .7, roughness: .6, flatShading: true }), hot = new THREE.MeshStandardMaterial({ color: '#241812', emissive: '#ff5a1a', emissiveIntensity: 1, metalness: .4, roughness: .8, flatShading: true });
    const bits = Array.from({ length: n }, (_, i) => { const a = r() * 6.283, d = 4 + Math.pow(r(), .7) * 17; return { p: new THREE.Vector3(Math.cos(a) * d, (r() - .5) * 9, Math.sin(a) * d), ax: new THREE.Vector3(r() - .5, r() - .5, r() - .5).normalize(), sp: (r() - .5) * .9, s: .45 + Math.pow(r(), 2) * 1.8, k: i % 7 === 3 ? 3 : i % 3 }; });
    const ims = [0, 1, 2, 3].map(k => { const list = bits.filter(b => b.k === k), m = new THREE.InstancedMesh(geos[k % 3], k === 3 ? hot : mat, list.length); m.frustumCulled = false; g.add(m); return { m, list }; });
    const smoke = glowSprite('#ff6a2a', 34, .16); g.add(smoke); this.group.add(g); return { g, ims, hot, smoke, k: 1, heat: .25, spin: r() * 6, x: w.x, y: w.y };
  }
  // Wrack an (x, y) bis zur Explosion verstecken bzw. auffliegen lassen
  wreckAt(x, y, fn) { for (const v of this.wrecks.values()) if (v.x === x && v.y === y) fn(v); }
  update(dt, t) {
    this.pr.value = this.core.pixelRatio; const Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), M = new THREE.Matrix4(), done = [];
    for (const e of [...this.live]) { e.t += dt; const k = clamp(e.t / e.dur, 0, 1); e.step(k, e); if (k >= 1) done.push(e); }
    if (done.length) { this.live = this.live.filter(e => !done.includes(e)); done.forEach(e => this.finish(e)); }
    this.shake = Math.max(0, this.shake - dt * 1.4); this.flash = Math.max(0, this.flash - dt * 1.5);
    for (const v of this.wrecks.values()) {
      if (!v.g.visible) continue; v.g.scale.setScalar(this.zoom || 1); v.k = Math.min(1, v.k + dt / 2.6); v.heat += ((v.k < 1 ? 3.2 : .22) - v.heat) * Math.min(1, dt * (v.k < 1 ? 6 : .5)); v.hot.emissiveIntensity = v.heat * (.85 + .15 * Math.sin(t * 7 + v.spin)); v.smoke.material.opacity = .35 + v.heat * .2;
      const e = 1 - Math.pow(1 - v.k, 3.2);
      for (const { m, list } of v.ims) { list.forEach((b, i) => { Q.setFromAxisAngle(b.ax, v.spin + t * b.sp * (1 + (1 - e) * 5)); m.setMatrixAt(i, M.compose(P.copy(b.p).multiplyScalar(.05 + .95 * e), Q, S.setScalar(b.s))); }); m.instanceMatrix.needsUpdate = true; }
    }
  }
}

AD.effects = { Tactical, Fx, WEAPON };
})();

// Rendergrundlage: Nachbearbeitung, Qualitätsstufen, Shader-Bausteine, Himmel
(() => {
  const AD = globalThis.AD, { THREE, EffectComposer, RenderPass, ShaderPass, UnrealBloomPass, FullScreenQuad } = AD.lib;

// Gemeinsame GLSL-Bausteine
// uZ ist immer 0. Die nicht konstante Schleifengrenze verhindert, dass der Direct3D-Compiler unter Windows
// alle Oktaven ausrollt: gemessen 261 ms statt 6114 ms Übersetzungszeit je Planetenshader.
const NOISE = /* glsl */`
uniform int uZ;
vec3 hash33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx)*2.-1.; }
float gnoise(vec3 p){
  vec3 i=floor(p), f=fract(p), u=f*f*f*(f*(f*6.-15.)+10.); float r=0.;
  for(int k=0;k<8+uZ;k++){ vec3 o=vec3(k&1,(k>>1)&1,(k>>2)&1), w=mix(1.-u,u,o); r+=w.x*w.y*w.z*dot(hash33(i+o),f-o); }
  return r;
}
float fbm(vec3 p,int o){ float a=.5,s=0.; for(int i=0;i<o+uZ;i++){ s+=a*gnoise(p); p=p*2.03+17.1; a*=.5; } return s; }
float ridged(vec3 p,int o){ float a=.5,s=0.,w=1.; for(int i=0;i<o+uZ;i++){ float n=1.-abs(gnoise(p)*1.6); n*=n; s+=a*n*w; w=clamp(n*1.4,0.,1.); p=p*2.07+9.3; a*=.5; } return s; }
vec2 craters(vec3 p){ // x: Höhe, y: Randmaske
  vec3 i=floor(p),f=fract(p); float h=0.,r=0.;
  for(int k=0;k<27+uZ;k++){
    vec3 g=vec3(k%3,(k/3)%3,k/9)-1.,o=hash33(i+g)*.5+.5; float rad=.18+.3*o.x; float d=length(g+o-f)/rad;
    if(d<1.4){ float bowl=smoothstep(1.,.2,d); float rim=exp(-pow(abs(d-1.)*5.,2.)); h+=(-bowl*.8+rim*.5)*rad; r+=rim*rad; } }
  return vec2(h,r);
}`;


// Spielkoordinaten (x, y) liegen auf der XZ-Ebene; die Kartenmitte ist der Ursprung.
const map = { size: 2400, half: 1200 };
const toWorld = (x, y, h = 0) => new THREE.Vector3(x - map.half, h, y - map.half);
const SUN = new THREE.Vector3(-0.72, 0.42, -0.55).normalize();
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
// Eigener Zufallsstrom für Grafik: berührt den Spiel-PRNG nie.
function visRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const QUALITY = {
  standard: { ratio: 1, samples: 2, bloom: .42, tex: 512, sky: 256, stars: .5, dust: 0, sheets: 6, near: 8, ships: 26, shadow: 0, parts: .5 },
  high: { ratio: 1.5, samples: 4, bloom: .5, tex: 1024, sky: 512, stars: 1, dust: 320, sheets: 9, near: 12, ships: 44, shadow: 0, parts: 1 },
  ultra: { ratio: 2, samples: 4, bloom: .62, tex: 2048, sky: 768, stars: 1.8, dust: 800, sheets: 15, near: 18, ships: 80, shadow: 2048, parts: 2 },
};

const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uExposure: { value: 1.0 }, uFlash: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
  // ACES-Fit, sRGB, Vignette und Dithering in einem Durchgang; ohne Dithering zeigen die dunklen Nebel Farbstufen.
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime,uExposure,uFlash; varying vec2 vUv;
    vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v;
      vec3 a=v*(v+.0245786)-.000090537, b=v*(.983729*v+.4329510)+.238081; v=a/b;
      return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.); }
    float h(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
    void main(){
      vec3 c=texture2D(tDiffuse,vUv).rgb; c=max(c,0.)*uExposure*(1.+uFlash);
      vec2 q=vUv-.5; c*=1.-dot(q,q)*.75;
      c=aces(c); c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));
      c+=(h(gl_FragCoord.xy+fract(uTime)*61.)-.5)/255.*1.5;
      gl_FragColor=vec4(c,1.);
    }`,
};

class Core {
  constructor(canvas, quality) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    if (!gl) throw new Error('WEBGL2');
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.info.autoReset = false;
    this.scene = new THREE.Scene();
    this.scene.background = null;
    this.camera = new THREE.PerspectiveCamera(40, 1, 4, 60000);
    this.time = 0; this.frames = []; this.scale = 1; this.auto = quality === 'auto';
    this.setQuality(quality);
  }
  setQuality(q) {
    this.auto = q === 'auto';
    this.level = QUALITY[q] ? q : 'high';
    this.q = QUALITY[this.level];
    this.renderer.shadowMap.enabled = this.q.shadow > 0; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scale = 1; this.frames.length = 0; this.warm = 0;
    this.buildComposer(); this.resize();
  }
  buildComposer() {
    this.composer?.dispose(); this.bloom?.dispose();
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.q.samples });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // Schwelle über 1: nur echte HDR-Lichtquellen glühen, beleuchtete Hüllen bleiben scharf.
    this.bloom = this.q.bloom ? new UnrealBloomPass(new THREE.Vector2(4, 4), this.q.bloom, 0.55, 1.0) : null;
    if (this.bloom) this.composer.addPass(this.bloom);
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
  }
  resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    const cap = Math.min(window.devicePixelRatio || 1, 2, this.q.ratio);
    this.pixelRatio = Math.max(0.5, cap * this.scale);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.width = w; this.height = h;
  }
  // Senkt die Auflösung stufenweise, wenn die Bildzeit dauerhaft über Budget liegt. Nur abwärts, damit nichts pendelt.
  adapt(ms) {
    if (!this.auto || document.hidden || ms > 400) return;
    if (++this.warm < 60) return;
    this.frames.push(ms);
    if (this.frames.length < 90) return;
    const med = this.frames.sort((a, b) => a - b)[45]; this.frames.length = 0;
    if (med > 19.5 && this.pixelRatio > 0.65) { this.scale *= med > 30 ? 0.7 : 0.85; this.resize(); }
    else if (med > 24 && this.bloom?.enabled) this.bloom.enabled = false;
  }
  render(dt) {
    this.time += dt;
    this.final.uniforms.uTime.value = this.time % 97;
    this.renderer.info.reset();
    this.composer.render(dt);
  }
  // Rendert einen Fragment-Shader einmalig in eine Textur (prozedurale Karten ohne Bilddateien).
  bake(fragmentShader, uniforms, w, h, { type = THREE.UnsignedByteType, mip = true, wrapT = THREE.ClampToEdgeWrapping } = {}) {
    const rt = new THREE.WebGLRenderTarget(w, h, {
      type, depthBuffer: false, generateMipmaps: mip, wrapS: THREE.RepeatWrapping, wrapT,
      minFilter: mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter,
      anisotropy: mip ? Math.min(8, this.renderer.capabilities.getMaxAnisotropy()) : 1,
    });
    // Material je Quelltext behalten: sonst würde three.js das Programm verwerfen und neu übersetzen.
    this.bakers ??= new Map(); let mat = this.bakers.get(fragmentShader);
    if (!mat) { mat = new THREE.ShaderMaterial({ uniforms: Object.fromEntries(Object.keys(uniforms).map(k => [k, { value: null }])), fragmentShader, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', depthTest: false, depthWrite: false, blending: THREE.NoBlending }); this.bakers.set(fragmentShader, mat); }
    for (const k of Object.keys(uniforms)) mat.uniforms[k].value = uniforms[k].value; mat.uniformsNeedUpdate = true;
    const quad = new FullScreenQuad(mat), prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(rt); quad.render(this.renderer); this.renderer.setRenderTarget(prev); quad.dispose();
    return rt;
  }
}

// Kamerageführtes Band: Flugpfade, Triebwerksspuren, Strahlen und Blitze teilen sich diese Geometrie.
class Ribbon {
  constructor(n, material) {
    this.n = n;
    const g = new THREE.BufferGeometry(), v = n * 2;
    this.pos = new Float32Array(v * 3); this.tan = new Float32Array(v * 3); this.aux = new Float32Array(v * 3);
    const idx = [];
    for (let i = 0; i < n; i++) {
      this.aux.set([-1, i / (n - 1), 1, 1, i / (n - 1), 1], i * 6);
      if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aTan', new THREE.BufferAttribute(this.tan, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAux', new THREE.BufferAttribute(this.aux, 3).setUsage(THREE.DynamicDrawUsage)); // Seite, Lauf 0..1, Deckkraft
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false;
  }
  set(points, alpha) {
    const { n, pos, tan, aux } = this;
    for (let i = 0; i < n; i++) {
      const p = points[i], a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
      const tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z, al = alpha ? alpha(i / (n - 1)) : 1;
      for (let s = 0; s < 2; s++) {
        const k = (i * 2 + s) * 3;
        pos[k] = p.x; pos[k + 1] = p.y; pos[k + 2] = p.z; tan[k] = tx; tan[k + 1] = ty; tan[k + 2] = tz; aux[k + 2] = al;
      }
    }
    for (const a of ['position', 'aTan', 'aAux']) this.mesh.geometry.attributes[a].needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.removeFromParent(); }
}
const RIBBON_VS = /* glsl */`
  attribute vec3 aTan, aAux; uniform float uWidth, uPx; varying vec3 vA;
  void main(){
    vA=aAux; vec3 t=aTan; float l=length(t); t=l>1e-5?t/l:vec3(1,0,0);
    vec3 v=position-cameraPosition; float d=length(v); vec3 s=normalize(cross(t,v)+vec3(0,1e-6,0));
    gl_Position=projectionMatrix*viewMatrix*vec4(position+s*aAux.x*max(uWidth,uPx*d*.0011),1.);
  }`;
const additive = (o) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...o });

let glow;
function glowTexture() {
  if (glow) return glow;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.12, 'rgba(255,255,255,.72)'); g.addColorStop(0.35, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return (glow = new THREE.CanvasTexture(c));
}
function glowSprite(color, size, intensity = 1) {
  const m = new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(color).multiplyScalar(intensity), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const s = new THREE.Sprite(m); s.scale.setScalar(size); return s;
}
function disposeTree(root) {
  root.traverse(o => {
    if (o.userData.shared) return;
    if (o.geometry && !o.geometry.userData.shared && !o.isSprite) o.geometry.dispose();
    for (const m of [o.material].flat()) if (m && !m.userData.shared) m.dispose();
  });
  root.removeFromParent();
}


const PALETTES = [
  { a: '#0b3a4a', b: '#b0561f', c: '#17243f' }, // Petrol und Kupfer
  { a: '#123a63', b: '#9c2f3d', c: '#1d1a38' }, // Tiefblau und Rost
  { a: '#0c4a44', b: '#a8791f', c: '#132a3f' }, // Smaragd und Messing
  { a: '#23356e', b: '#a23f6b', c: '#0c2b36' }, // Kobalt und Mohn
];

const STAR_VS = /* glsl */`
  attribute vec3 aInfo; attribute vec3 color; uniform float uTime,uPR; varying vec3 vC; varying float vS;
  void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv;
    float tw=.78+.22*sin(uTime*aInfo.y+aInfo.z); vC=color*tw; vS=aInfo.x; gl_PointSize=max(aInfo.x*uPR*2.6,1.4); }`;
const STAR_FS = /* glsl */`varying vec3 vC; varying float vS; void main(){ vec2 p=gl_PointCoord-.5; float d=length(p)*2.; float a=exp(-d*d*7.)+.25*exp(-d*3.2)*step(1.2,vS); if(a<.02)discard; gl_FragColor=vec4(vC*a,1.); }`;

class Sky {
  constructor(core) {
    this.core = core; this.group = new THREE.Group(); core.scene.add(this.group);
    this.time = { value: 0 }; this.pr = { value: 1 };
  }
  build(seed) {
    const K = Math.max(1, map.size / 1500);
    if (this.seed === seed && this.level === this.core.level && this.K === K) return;
    this.seed = seed; this.level = this.core.level; this.K = K;
    this.clear();
    const { core } = this, rnd = visRng(seed ^ 0x5bd1e995), pal = PALETTES[(seed >>> 0) % PALETTES.length];
    const off = new THREE.Vector3(rnd() * 40, rnd() * 40, rnd() * 40);

    // Nebelhimmel einmalig in eine Cubemap backen, pro Bild kostet er danach nur einen Texturzugriff.
    const cube = new THREE.WebGLCubeRenderTarget(core.q.sky, { type: THREE.HalfFloatType, generateMipmaps: false });
    const bakeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { uOff: { value: off }, uA: { value: new THREE.Color(pal.a) }, uB: { value: new THREE.Color(pal.b) }, uC: { value: new THREE.Color(pal.c) }, uSun: { value: SUN } },
      vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: NOISE + /* glsl */`
        uniform vec3 uOff,uA,uB,uC,uSun; varying vec3 vD;
        void main(){ vec3 d=normalize(vD), p=d*1.5+uOff;
          vec3 w=vec3(fbm(p+3.1,4),fbm(p+7.7,4),fbm(p+1.9,4));
          float n=fbm(p*1.3+w*1.9,7)*1.1+.5, m=fbm(p*.9-w*1.4+11.,6)+.5, f=ridged(p*1.7+w*1.5,6);
          float dens=smoothstep(.42,.95,n), warm=smoothstep(.5,.85,m)*smoothstep(.3,.8,n+f*.25);
          float dust=smoothstep(.46,.72,fbm(p*2.2+w*2.4+5.,6)*.9+.5);
          vec3 c=uC*.09+uA*dens*(.34+.85*f)+uB*warm*(.12+.8*f*f);
          c+=(uA*1.3+uB*.7)*pow(f,4.)*dens*.8; c+=uA*.16*smoothstep(.2,.8,n); c*=mix(1.,.2,dust*.8);
          c+=vec3(.9,.75,.55)*pow(max(dot(d,uSun),0.),60.)*.18;
          gl_FragColor=vec4(c*1.15,1.); }`,
    });
    const tmp = new THREE.Scene(); tmp.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), bakeMat));
    const cc = new THREE.CubeCamera(0.1, 100, cube); cc.update(core.renderer, tmp);
    bakeMat.dispose(); tmp.children[0].geometry.dispose();
    this.cube = cube;
    const dome = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: { t: { value: cube.texture } },
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: 'uniform samplerCube t; varying vec3 vD; void main(){ gl_FragColor=vec4(textureCube(t,vec3(-vD.x,vD.yz)).rgb,1.); }',
    }));
    dome.frustumCulled = false; dome.renderOrder = -100; this.group.add(dome);

    // Drei Sternebenen in echter Tiefe: Parallaxe entsteht durch die Kamerafahrt selbst.
    this.stars(rnd, Math.round(5200 * core.q.stars), () => {
      const u = rnd() * 2 - 1, a = rnd() * 6.2832, r = Math.sqrt(1 - u * u); return [r * Math.cos(a) * 30000, u * 30000, r * Math.sin(a) * 30000];
    }, 0.75, 0.55, true);
    this.stars(rnd, Math.round(1800 * core.q.stars), () => [(rnd() - .5) * 7000 * K, -1100 * K - rnd() * 1500 * K, (rnd() - .5) * 7000 * K], 0.95, 0.8);
    this.stars(rnd, Math.round(620 * core.q.stars), () => [(rnd() - .5) * 3600 * K, -330 - rnd() * 620 * K, (rnd() - .5) * 3600 * K], 1.15, 1);

    // Nebelbänke als weiche Schichten unter der Karte; ihre Staffelung wirkt beim Schwenken volumetrisch.
    this.smoke ??= core.bake(NOISE + /* glsl */`varying vec2 vUv; void main(){ vec2 q=vUv*2.-1.; vec3 p=vec3(q*1.6,3.); vec3 w=vec3(fbm(p,5),fbm(p+5.,5),0.);
      float n=fbm(p*1.2+w*2.2,7)+.5; float a=smoothstep(.38,.95,n)*pow(max(0.,1.-dot(q,q)),1.6); float f=ridged(p*1.5+w*1.6,6); gl_FragColor=vec4(vec3(f),a); }`, {}, 512, 512);
    const rot = [];
    const sheets = core.q.sheets;
    for (let i = 0; i < sheets; i++) {
      const s = (420 + rnd() * 760) * K, warm = rnd() < 0.38;
      const m = new THREE.ShaderMaterial({
        transparent: false, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        uniforms: { t: { value: this.smoke.texture }, c: { value: new THREE.Color(warm ? pal.b : pal.a).multiplyScalar(warm ? 0.26 : 0.42) } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'uniform sampler2D t; uniform vec3 c; varying vec2 vUv; void main(){ vec4 s=texture2D(t,vUv); gl_FragColor=vec4(c*s.a*(.25+s.r*1.5),1.); }',
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(s, s), m);
      mesh.rotation.set(-Math.PI / 2 + (rnd() - .5) * .5, 0, rnd() * 6.28);
      mesh.position.set((rnd() - .5) * 1700 * K, -130 - i / sheets * 700 * K, (rnd() - .5) * 1500 * K);
      mesh.renderOrder = -79 - i; this.group.add(mesh); rot.push({ mesh, v: (rnd() - .5) * 0.006 });
    }
    this.rot = rot;

    const sun = new THREE.Group();
    sun.add(glowSprite('#ffe3b8', 6000, 2.6), glowSprite('#ff9a4d', 17000, 0.28), glowSprite('#ffffff', 1700, 14));
    sun.position.copy(SUN).multiplyScalar(38000); this.group.add(sun); this.follow.push(sun);

    if (core.q.dust) {
      const n = core.q.dust, p = new Float32Array(n * 3), s = new Float32Array(n);
      for (let i = 0; i < n; i++) { p.set([rnd(), rnd(), rnd()], i * 3); s[i] = rnd(); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 1));
      this.dustU = { uTime: this.time, uC: { value: new THREE.Vector3() }, uBox: { value: 500 }, uPR: this.pr };
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.dustU,
        vertexShader: /* glsl */`attribute float aS; uniform float uTime,uBox,uPR; uniform vec3 uC; varying float vA;
          void main(){ vec3 q=position*uBox+vec3(uTime*(.6+aS),sin(uTime*.2+aS*30.)*3.,uTime*.4*aS); q=mod(q-uC,uBox)-uBox*.5; vec3 w=uC+q; w.y=q.y*.45+30.;
          vec4 mv=viewMatrix*vec4(w,1.); float d=-mv.z; vA=smoothstep(.5,.3,length(q.xz)/uBox)*smoothstep(8.,40.,d)*(.12+.3*aS); gl_PointSize=clamp(uPR*(120.+260.*aS)/d,1.,7.*uPR); gl_Position=projectionMatrix*mv; }`,
        fragmentShader: 'varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(.62,.8,.95)*vA*smoothstep(1.,0.,d),1.); }',
      });
      const pts = new THREE.Points(g, m); pts.frustumCulled = false; this.group.add(pts);
    } else this.dustU = null;
  }
  stars(rnd, n, place, size, bright, far) {
    const p = new Float32Array(n * 3), c = new Float32Array(n * 3), f = new Float32Array(n * 3), col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      p.set(place(), i * 3);
      const m = Math.pow(rnd(), 7), t = rnd();
      col.set(t < .18 ? '#ffb88a' : t < .45 ? '#fff0d8' : t < .8 ? '#dfeaff' : '#9fc4ff').multiplyScalar((0.16 + m * 2.3 + rnd() * .3) * bright);
      c.set([col.r, col.g, col.b], i * 3); f.set([size * (0.6 + rnd() * .5 + m * 2.4), .4 + rnd() * 2.4, rnd() * 6.28], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aInfo', new THREE.BufferAttribute(f, 3));
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uTime: this.time, uPR: this.pr }, vertexShader: STAR_VS, fragmentShader: STAR_FS, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
    pts.frustumCulled = false; pts.renderOrder = far ? -99 : -97; this.group.add(pts); if (far) this.follow.push(pts);
  }
  clear() {
    this.follow = [];
    for (const c of [...this.group.children]) c.traverse(o => { if (!o.isSprite) o.geometry?.dispose(); o.material?.dispose(); });
    this.group.clear(); this.cube?.dispose(); this.cube = null;
  }
  update(dt, t, focus) {
    this.time.value = t; this.pr.value = this.core.pixelRatio;
    this.dustU?.uC.value.copy(focus); for (const f of this.follow) { f.userData.p ??= f.position.clone(); f.position.copy(f.userData.p).add(focus); }
    for (const r of this.rot || []) r.mesh.rotateZ(r.v * dt);
  }
}

AD.core = { map, toWorld, SUN, damp, clamp, smooth, visRng, QUALITY, Core, Ribbon, RIBBON_VS, additive, glowTexture, glowSprite, disposeTree, NOISE, Sky };
})();

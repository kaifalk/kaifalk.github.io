// Welten: gebackene Oberflächen, Atmosphären, Ringe, Gürtel, Stationen, Fernansicht
(() => {
  const AD = globalThis.AD, { THREE, mergeGeometries } = AD.lib, { SUN, toWorld, visRng, additive, disposeTree, clamp, NOISE } = AD.core, { panelTexture, boxUV } = AD.ships;
const HASH = 'float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}\n';

const SPEC = {
  terra: { r: 27, atmo: '#5fb4ff', h: 1.0, bump: 1.5, orbit: 50, ambient: 0.05 },
  ice: { r: 22, atmo: '#a8e4ff', h: 0.8, bump: 1.3, orbit: 42, ambient: 0.06 },
  volcano: { r: 24, atmo: '#ff6a3a', h: 0.75, bump: 2.2, orbit: 46, ambient: 0.04 },
  gas: { r: 34, atmo: '#ffd08a', h: 0.9, bump: 0.0, orbit: 82, ambient: 0.045 },
  belt: { r: 9, atmo: null, h: 0, bump: 2.4, orbit: 66, ambient: 0.05 },
  rock: { r: 18, atmo: null, h: 0, bump: 2.2, orbit: 38, ambient: 0.05 },
};
const orbitRadius = p => SPEC[p.biome].orbit;
const bodyRadius = p => (p.biome === 'belt' ? 40 : SPEC[p.biome].r);

const DIR = 'vec3 dirOf(vec2 uv){ float ph=uv.x*6.28318531, th=(1.-uv.y)*3.14159265; return vec3(-cos(ph)*sin(th),cos(th),sin(ph)*sin(th)); }\n';
// surf(): liefert Farbe, Glanzmaske, Höhe und Emissionsmaske je Biom
const SURF = {
  terra: /* glsl */`void surf(vec3 d,out vec3 c,out float gl,out float h,out float em){
    vec3 p=d*1.55+uS; vec3 w=vec3(fbm(p*1.4,5),fbm(p*1.4+4.,5),fbm(p*1.4+9.,5));
    float n=fbm(p+w*.75,8)+.10*fbm(p*7.,5); float land=smoothstep(.015,.03,n); float mt=ridged(p*3.2+w,7)*smoothstep(.02,.22,n);
    float lat=abs(d.y)+fbm(d*5.+uS,4)*.16; float wet=fbm(p*2.3+20.,5)+.12-abs(lat-.05)*.1;
    vec3 sea=mix(vec3(.006,.034,.105),vec3(.02,.17,.25),smoothstep(-.16,.015,n));
    vec3 g=mix(vec3(.30,.21,.105),vec3(.045,.115,.032),smoothstep(-.08,.14,wet)); g=mix(g,vec3(.022,.062,.026),smoothstep(.1,.3,wet));
    g=mix(g,vec3(.20,.165,.125),smoothstep(.28,.55,mt)); g*=.75+.6*(fbm(p*14.,4)+.5);
    float snow=max(smoothstep(.78,.9,lat),smoothstep(.62,.8,mt+lat*.18)); g=mix(g,vec3(.78,.84,.9),snow);
    sea=mix(sea,vec3(.7,.8,.88),smoothstep(.86,.93,lat));
    c=mix(sea,g,land); gl=(1.-land)*(1.-smoothstep(.84,.92,lat)); h=land*(.12+mt*.8+n*.5);
    float pop=smoothstep(.06,.34,fbm(p*3.1+31.,5)+.13)*land*(1.-snow)*smoothstep(.3,.05,n);
    float dots=smoothstep(.17,.42,gnoise(d*95.))+.8*smoothstep(.12,.4,gnoise(d*47.)); em=pop*dots; }`,
  ice: /* glsl */`void surf(vec3 d,out vec3 c,out float gl,out float h,out float em){
    vec3 p=d*2.+uS; vec3 w=vec3(fbm(p,5),fbm(p+4.,5),fbm(p+9.,5)); float cr=ridged(p*1.7+w*.9,6); float k=smoothstep(.72,.98,cr); vec2 ct=craters(d*5.+uS);
    float n=fbm(p*1.6+w,7); c=mix(vec3(.36,.52,.64),vec3(.82,.9,.96),smoothstep(-.25,.3,n)); c=mix(c,vec3(.02,.16,.27),k*.85); c*=1.-ct.y*.3;
    gl=.35+.5*k; h=n*.5-k*.5+ct.x*.9; em=0.; }`,
  volcano: /* glsl */`void surf(vec3 d,out vec3 c,out float gl,out float h,out float em){
    vec3 p=d*1.9+uS; vec3 w=vec3(fbm(p,5),fbm(p+4.,5),fbm(p+9.,5)); float n=fbm(p*1.2+w*1.1,8); float cr=ridged(p*1.25+w*1.25,7);
    float sea=smoothstep(-.12,-.24,n); float cracks=smoothstep(.80,1.06,cr)*smoothstep(.18,-.12,n); vec2 ct=craters(d*3.2+uS);
    c=mix(vec3(.028,.024,.026),vec3(.15,.075,.05),smoothstep(-.1,.32,n+cr*.1)); c=mix(c,vec3(.24,.2,.17),smoothstep(.22,.42,n)*.6); c*=.7+.8*(fbm(p*9.,4)+.5);
    em=clamp(sea*(.35+.9*ridged(p*5.+w*2.,5))+cracks,0.,1.); gl=.06; h=n*1.1+cr*.35-em*.3+ct.x*.6; }`,
  gas: /* glsl */`void surf(vec3 d,out vec3 c,out float gl,out float h,out float em){
    float y=d.y+.035*fbm(vec3(d.x*2.,d.y*7.,d.z*2.)+uS,5); vec3 q=vec3(d.x,y*3.2,d.z);
    float t=fbm(q*vec3(2.2,5.,2.2)+uS+2.2*vec3(fbm(q*2.8+uS,5)),7); float b=fbm(vec3(1.3,y*8.5,uS.x),4)*1.2+.5; float fine=fbm(vec3(d.x*3.,y*34.,d.z*3.)+t*2.2+uS,5);
    vec3 A=vec3(.78,.58,.34),B=vec3(.44,.225,.10),C=vec3(.90,.80,.62),D=vec3(.26,.15,.11);
    c=mix(B,A,smoothstep(.2,.62,b)); c=mix(c,C,smoothstep(.58,.85,b+t*.35)); c=mix(c,D,smoothstep(.3,.08,b+t*.2)*.8); c*=.82+.62*fine+.22*t;
    vec3 sp=normalize(vec3(.55,-.32,.77)); vec3 e=d-sp; float s=length(vec3(e.x,e.y*1.9,e.z)); float sw=fbm(vec3(atan(e.y*1.9,e.x)*1.2+s*26.,s*22.,3.),4);
    c=mix(c,mix(vec3(.62,.2,.08),vec3(.86,.5,.28),sw+.5),smoothstep(.235,.17,s)); c=mix(c,vec3(.93,.84,.68),smoothstep(.035,.0,abs(s-.225))*.55);
    c=mix(c,vec3(.33,.3,.32),smoothstep(.75,1.,abs(d.y))*.7); gl=0.; h=0.; em=0.; }`,
  rock: /* glsl */`void surf(vec3 d,out vec3 c,out float gl,out float h,out float em){
    vec3 p=d*2.2+uS; vec2 a=craters(d*2.6+uS),b=craters(d*6.+uS*2.),e=craters(d*13.+uS); float n=fbm(p*2.,7);
    h=a.x*1.3+b.x*.6+e.x*.25+n*.35; c=vec3(.185,.17,.155)*(.7+n*.9+(a.y+b.y)*.5); c=mix(c,vec3(.085,.075,.075),smoothstep(0.,.3,fbm(p*.8+8.,5))); gl=.04; em=0.; }`,
};
SURF.belt = SURF.rock;
const RING = 'float ringD(float x){ float n=.5+.5*sin(x*61.)*sin(x*23.+1.)+.35*sin(x*173.)*sin(x*37.); float d=smoothstep(0.,.05,x)*smoothstep(1.,.93,x)*(.42+.5*n); d*=1.-.93*smoothstep(.028,.012,abs(x-.62)); d*=mix(.4,1.,smoothstep(.12,.3,x)); return clamp(d,0.,1.); }\n';
const RING_IN = 1.32, RING_OUT = 2.05;

const PV = `varying vec3 vW,vO; varying vec2 vUv; void main(){ vUv=uv; vO=normalize(position); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const PF = NOISE + RING + /* glsl */`
  uniform sampler2D tA,tN,tC; uniform vec3 uSun,uCam,uAtmo,uCenter,uAxis,uGlow; uniform mat3 uRot; uniform float uTime,uCity,uVis,uEm,uBump,uAmb,uR,uCloud,uRing,uPulse;
  varying vec3 vW,vO; varying vec2 vUv;
  void main(){
    vec3 o=normalize(vO); float st=max(length(o.xz),.04); vec3 T=vec3(o.z,0.,-o.x)/st, B=cross(o,T);
    vec4 a=texture2D(tA,vUv), nm=texture2D(tN,vUv); vec2 g=(nm.rg-.5)*uBump;
    vec3 N0=normalize(uRot*o), N=normalize(uRot*normalize(o-T*g.x-B*g.y)), V=normalize(uCam-vW), L=uSun;
    float nl0=dot(N0,L), nl=dot(N,L); float day=smoothstep(-.12,.22,nl0); float dif=max(nl,0.)*day;
    float sh=1.;
    if(uCloud>0.){ vec2 cuv=vUv+vec2(uTime*.0016+.006,.004); sh=1.-texture2D(tC,cuv).r*.62*uCloud; }
    if(uRing>0.){ float den=dot(L,uAxis); float t=-dot(vW-uCenter,uAxis)/den; if(t>0.){ float x=(length(vW+L*t-uCenter)/uR-${RING_IN.toFixed(2)})/${(RING_OUT - RING_IN).toFixed(2)}; if(x>0.&&x<1.) sh*=1.-.78*ringD(x); } }
    vec3 warm=mix(vec3(1.25,.62,.34),vec3(1.06,1.,.94),smoothstep(0.,.35,nl0));
    vec3 c=a.rgb*(warm*dif*sh*2.7+uAmb*vec3(.5,.7,1.));
    vec3 H=normalize(L+V); c+=vec3(1.,.9,.76)*pow(max(dot(N0,H),0.),240.)*a.a*day*sh*1.1; c+=vec3(1.,.86,.7)*pow(max(dot(N0,H),0.),22.)*a.a*day*sh*.05;
    float night=smoothstep(.1,-.16,nl0);
    c+=vec3(1.,.66,.3)*nm.b*uCity*night*1.9;
    float pul=.75+.25*sin(uTime*.7+gnoise(o*5.)*8.); c+=vec3(1.,.24,.045)*pow(max(nm.b,0.),1.35)*uEm*pul*2.3+vec3(1.,.62,.2)*pow(max(nm.b,0.),4.)*uEm*1.7;
    float fr=pow(clamp(1.-dot(N0,V),0.,1.),2.6); c+=uAtmo*fr*smoothstep(-.25,.5,nl0)*.85; c+=uAtmo*vec3(1.2,.5,.3)*exp(-pow(abs(nl0+.02)*9.,2.))*fr*.35;
    c+=uGlow*uPulse*(.25+fr*1.6);
    float lum=dot(c,vec3(.3,.55,.15)); c=mix(vec3(lum)*vec3(.62,.75,.95)*.62,c,uVis);
    gl_FragColor=vec4(c,1.); }`;
const CF = /* glsl */`uniform sampler2D tC; uniform vec3 uSun,uCam,uTint; uniform mat3 uRot; uniform float uTime,uVis,uCloud; varying vec3 vW,vO; varying vec2 vUv;
  void main(){ float a=texture2D(tC,vUv+vec2(uTime*.0016,0.)).r; float s=texture2D(tC,vUv+vec2(uTime*.0016+.004,.003)).r; vec3 N=normalize(uRot*vO),V=normalize(uCam-vW); float nl=dot(N,uSun);
    float d=smoothstep(-.12,.35,nl); vec3 warm=mix(vec3(1.3,.55,.3),vec3(1.),smoothstep(0.,.3,nl)); vec3 c=uTint*(warm*d*(1.35-.55*s)*1.55+vec3(.008,.014,.022));
    float al=a*uCloud*smoothstep(0.,.25,dot(N,V)); gl_FragColor=vec4(mix(vec3(dot(c,vec3(.33)))*.6,c,uVis),al*(.12+.88*smoothstep(-.3,.05,nl))); }`;
// Atmosphäre analytisch: Abstand des Sehstrahls zum Kern bestimmt die Dichte, deshalb kein harter Schalenrand.
const AF = /* glsl */`uniform vec3 uSun,uCam,uAtmo,uCenter; uniform float uR,uRa,uVis; varying vec3 vW;
  void main(){ vec3 r=normalize(vW-uCam),k=uCenter-uCam; float tca=dot(k,r); vec3 cp=uCam+r*tca-uCenter; float d=length(cp); float x=(d-uR)/(uRa-uR);
    float g=x>0.?pow(max(1.-x,0.),3.2):pow(d/uR,9.)*.55; vec3 n=normalize(cp+uSun*uR*.25); float s=smoothstep(-.35,.75,dot(n,uSun)); float back=pow(max(dot(r,uSun),0.),6.)*.8;
    gl_FragColor=vec4(uAtmo*g*(s*1.25+back+.025)*(.35+.65*uVis),1.); }`;

const FAR_VS = `attribute vec4 aP,aK; varying vec2 vP; varying vec4 vK; varying vec3 vR,vU,vF; void main(){ vP=position.xy; vK=aK; vR=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]); vU=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vF=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]); float d=distance(cameraPosition,aP.xyz); float s=max(aP.w*(aK.x>2.5&&aK.x<3.5?2.1:1.25),d*.0052)*aK.z; gl_Position=projectionMatrix*viewMatrix*vec4(aP.xyz+(vR*position.x+vU*position.y)*s,1.); }`;
const FAR_FS = HASH + /* glsl */`uniform vec3 uSun; uniform float uTime; varying vec2 vP; varying vec4 vK; varying vec3 vR,vU,vF;
  void main(){ float k=vK.x, D=length(vP); if(D>1.||vK.z<.5)discard; float body=k>2.5&&k<3.5?.476:.8; vec3 a=k<.5?vec3(.10,.30,.42):k<1.5?vec3(.62,.80,.92):k<2.5?vec3(.42,.14,.07):k<3.5?vec3(.80,.60,.38):vec3(.42,.37,.33);
    vec3 at=k<.5?vec3(.35,.68,1.):k<1.5?vec3(.6,.88,1.):k<2.5?vec3(1.,.38,.18):k<3.5?vec3(1.,.78,.5):vec3(0.); vec3 c=vec3(0.); float al=0.;
    if(k>3.5&&k<4.5){ float an=atan(vP.y*1.35,vP.x), rr=length(vec2(vP.x,vP.y*1.35)); float n=h21(floor(vec2(an*11.+uTime*.05,rr*9.))+vK.y*50.); float m=smoothstep(.48,.56,rr)*smoothstep(1.,.86,rr); al=m*step(.55,n)*.9; c=mix(vec3(.32,.28,.25),vec3(.62,.56,.5),n)*(.5+.6*step(0.,-vP.x+vP.y)); if(n>.965) c=vec3(.2,1.6,1.1); float q=length(vP)/.16; if(q<1.){ al=1.; c=vec3(.3,.27,.25)*(1.-q*.5); } }
    else { vec2 p=vP/body; float r=length(p); if(r<1.){ vec3 n=vec3(p,sqrt(1.-r*r)); vec3 N=n.x*vR+n.y*vU+n.z*vF; float l=dot(N,uSun); float tx=h21(floor(N.xy*7.+vK.y*30.)); if(k>2.5&&k<3.5) a*=.75+.4*sin(N.y*14.+vK.y*9.); else a*=.8+.35*tx; if(k<.5&&tx>.55) a=vec3(.16,.26,.10); c=a*(smoothstep(-.1,.9,l)*1.7+.05)+at*pow(max(1.-n.z,0.),2.5)*smoothstep(-.3,.6,l); if(k>1.5&&k<2.5&&tx>.7) c+=vec3(1.1,.3,.06)*.7; al=1.; }
      else { float g=pow(max(0.,1.-(r-1.)/.25),3.); c=at*g*.7*smoothstep(-.6,.7,dot(normalize(p.x*vR+p.y*vU),uSun)); al=g*.5; }
      if(k>2.5&&k<3.5){ vec2 e=vec2(vP.x,vP.y*2.2); float d=length(e); if(d>.62&&d<.98&&(r>1.||vP.y<0.)){ float b=.45+.4*sin(d*70.); c=mix(c,vec3(.75,.62,.46)*.8,b); al=max(al,b); } } }
    c=mix(vec3(dot(c,vec3(.33)))*vec3(.6,.72,.9)*.8,c,.35+.65*vK.w); gl_FragColor=vec4(c,al*(.55+.45*vK.w)); }`;

class Planets {
  constructor(core) {
    this.core = core; this.group = new THREE.Group(); core.scene.add(this.group);
    this.views = new Map(); this.list = []; this.colorOf = () => '#fff'; this.baked = new Map(); this.time = { value: 0 }; this.cam = { value: new THREE.Vector3() }; this.sun = { value: SUN };
    this.geo = new THREE.SphereGeometry(1, 128, 80); this.geoLow = new THREE.SphereGeometry(1, 40, 26);
    this.geo.userData.shared = this.geoLow.userData.shared = true;
    const tex = panelTexture(41); this.steel = new THREE.MeshStandardMaterial({ color: '#b4c2d0', metalness: 0.4, roughness: 0.6, map: tex.map, bumpMap: tex.bump, bumpScale: 0.6 }); this.steel.userData.shared = true;
  }
  textures(kind, seed, small) {
    const W = small ? 512 : this.core.q.tex, key = `${kind}:${seed}:${W}`;
    if (this.baked.has(key)) return this.baked.get(key);
    const r = visRng(seed), uS = { value: new THREE.Vector3(r() * 30, r() * 30, r() * 30) }, H = W / 2;
    const frag = NOISE + DIR + 'uniform vec3 uS; uniform int uM; varying vec2 vUv;\n' + SURF[kind] + 'void main(){ vec3 c; float g,h,e; surf(dirOf(vUv),c,g,h,e); gl_FragColor=uM==0?vec4(max(c,0.),g):vec4(h,e,0.,1.); }';
    const A = this.core.bake(frag, { uS, uM: { value: 0 } }, W, H, { type: THREE.HalfFloatType });
    const Ht = this.core.bake(frag, { uS, uM: { value: 1 } }, W, H, { type: THREE.HalfFloatType, mip: false });
    // Normal-Map aus der Höhenkarte; Längengrade werden zu den Polen hin entzerrt.
    const N = this.core.bake(/* glsl */`uniform sampler2D t; uniform vec2 px; varying vec2 vUv; void main(){ float st=max(sin((1.-vUv.y)*3.14159265),.08); vec4 c=texture2D(t,vUv);
      float dx=texture2D(t,vUv+vec2(px.x,0.)).r-texture2D(t,vUv-vec2(px.x,0.)).r; float dy=texture2D(t,vUv+vec2(0.,px.y)).r-texture2D(t,vUv-vec2(0.,px.y)).r;
      float k=1./(px.x*2.*6.2831853); gl_FragColor=vec4(clamp(vec2(dx*k/st,dy*k)*.12,-.5,.5)+.5,c.g,1.); }`, { t: { value: Ht.texture }, px: { value: new THREE.Vector2(1 / W, 1 / H) } }, W, H);
    Ht.dispose();
    const out = { A, N }; this.baked.set(key, out); return out;
  }
  clouds(seed) {
    const W = this.core.q.tex / 2, key = `c:${seed}:${W}`;
    if (!this.baked.has(key)) {
      const r = visRng(seed + 5);
      this.baked.set(key, { A: this.core.bake(NOISE + DIR + /* glsl */`uniform vec3 uS; varying vec2 vUv; void main(){ vec3 d=dirOf(vUv),p=d*2.1+uS; vec3 w=vec3(fbm(p*1.7,6),fbm(p*1.7+3.,6),fbm(p*1.7+8.,6));
        float big=fbm(p*vec3(1.,1.6,1.)+w*.75,8); float det=fbm(p*5.5+w*1.8,7); float puff=ridged(p*4.+w*1.2,6); float band=.10*sin(d.y*8.+w.x*3.)-.05;
        float n=big+det*.42+band; float c=smoothstep(.02,.40,n)*(.55+.55*puff); c+=smoothstep(.12,.36,det+big*.5)*.22; gl_FragColor=vec4(vec3(clamp(c,0.,1.)),1.); }`, { uS: { value: new THREE.Vector3(r() * 30, r() * 30, r() * 30) } }, W, W / 2) });
    }
    return this.baked.get(key).A;
  }
  body(kind, seed, r, tilt, small) {
    const sp = SPEC[kind], tx = this.textures(kind, seed, small), g = new THREE.Group();
    const clouds = !small && (kind === 'terra' || kind === 'ice' || kind === 'volcano') ? { terra: 1, ice: 0.45, volcano: 0.5 }[kind] : 0;
    const u = {
      tA: { value: tx.A.texture }, tN: { value: tx.N.texture }, tC: { value: clouds ? this.clouds(seed).texture : tx.N.texture }, uSun: this.sun, uCam: this.cam, uAtmo: { value: new THREE.Color(sp.atmo || '#000') },
      uCenter: { value: new THREE.Vector3() }, uAxis: { value: new THREE.Vector3(0, 1, 0) }, uGlow: { value: new THREE.Color('#4cc9ff') }, uRot: { value: new THREE.Matrix3() },
      uTime: this.time, uCity: { value: 0 }, uVis: { value: 1 }, uEm: { value: kind === 'volcano' ? 1 : 0 }, uBump: { value: sp.bump * 4 }, uAmb: { value: sp.ambient }, uR: { value: r }, uCloud: { value: clouds }, uRing: { value: kind === 'gas' ? 1 : 0 }, uPulse: { value: 0 },
    };
    if (!sp.atmo) u.uAtmo.value.setScalar(0);
    const mesh = new THREE.Mesh(small ? this.geoLow : this.geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: PV, fragmentShader: PF }));
    mesh.scale.setScalar(r); const spin = new THREE.Group(); spin.rotation.set(tilt, 0, tilt * 0.6); spin.add(mesh); g.add(spin);
    if (clouds) {
      const c = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ uniforms: { ...u, uTint: { value: new THREE.Color(kind === 'volcano' ? '#3a2a26' : '#f3f7ff') } }, vertexShader: PV, fragmentShader: CF, transparent: true, depthWrite: false }));
      c.scale.setScalar(r * 1.012); mesh.userData.cloud = c; spin.add(c); c.renderOrder = 1;
    }
    if (sp.atmo && !small) {
      const ra = r * (1.16 + 0.1 * sp.h);
      const at = new THREE.Mesh(this.geo, additive({ uniforms: { ...u, uRa: { value: ra } }, vertexShader: PV, fragmentShader: AF, side: THREE.FrontSide }));
      at.scale.setScalar(ra); at.renderOrder = 2; g.add(at);
    }
    return { g, mesh, spin, u, r };
  }
  rings(view, r) {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...view.u },
      vertexShader: 'varying vec3 vW; varying float vX; void main(){ vX=(length(position.xy)-' + RING_IN.toFixed(2) + ')/' + (RING_OUT - RING_IN).toFixed(2) + '; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: RING + /* glsl */`uniform vec3 uSun,uCam,uCenter; uniform float uR,uVis; varying vec3 vW; varying float vX;
        void main(){ float d=ringD(vX); vec3 p=vW-uCenter; float b=dot(p,-uSun); float s=length(p+uSun*b); float sh=b>0.?smoothstep(uR*.97,uR*1.03,s):1.; float fwd=pow(max(dot(normalize(vW-uCam),uSun),0.),5.);
          vec3 c=mix(vec3(.62,.47,.32),vec3(.95,.86,.72),.5+.5*sin(vX*19.))*(.035+sh*(.72+fwd*1.6)); gl_FragColor=vec4(mix(vec3(dot(c,vec3(.33)))*.6,c,uVis),d*.92); }`,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(RING_IN, RING_OUT, 180, 1), m); ring.scale.setScalar(r); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 3; return ring;
  }
  belt(view, seed) {
    const r = visRng(seed), geos = [0, 1, 2].map(k => { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); const q = Math.sin(v.x * 3.1 + k * 2) * Math.cos(v.y * 2.7 + k) * .2 + Math.sin(v.z * 5.3 + v.x * 4 + k) * .11 + Math.sin(v.y * 9 + k * 3) * .05; v.multiplyScalar(1 + q); v.y *= .72 + k * .08; p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; });
    const rock = new THREE.MeshStandardMaterial({ color: '#a39c94', roughness: 0.95, metalness: 0.05, flatShading: true });
    const ore = new THREE.MeshStandardMaterial({ color: '#2c5a4c', roughness: 0.3, metalness: 0.3, emissive: '#1fe0a0', emissiveIntensity: 1.7, flatShading: true });
    const grp = new THREE.Group(), low = this.core.level === 'low', M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
    for (let k = 0; k < 4; k++) {
      const n = k === 3 ? 26 : low ? 60 : 150, im = new THREE.InstancedMesh(geos[k % 3], k === 3 ? ore : rock, n);
      for (let i = 0; i < n; i++) {
        const a = r() * 6.2832, rad = 25 + Math.pow(r(), 0.8) * 32 + (r() < .1 ? r() * 9 : 0), s = k === 3 ? .5 + r() * .8 : .35 + Math.pow(r(), 5) * 4.6;
        E.set(r() * 6, r() * 6, r() * 6); Q.setFromEuler(E); P.set(Math.cos(a) * rad, (r() - .5) * 9 * (1 - Math.abs(rad - 40) / 40), Math.sin(a) * rad); S.set(s, s * (.7 + r() * .5), s * (.8 + r() * .5));
        im.setMatrixAt(i, M.compose(P, Q, S)); if (k < 3) im.setColorAt(i, C.setHSL(.06 + r() * .05, .03 + r() * .1, .3 + r() * .34));
      }
      im.computeBoundingSphere(); const layer = new THREE.Group(); layer.add(im); layer.userData.v = .014 + k * .005; grp.add(layer);
    }
    grp.rotation.set(.14, 0, -.08); view.belt = grp; return grp;
  }
  station(r, owner) {
    // Modularer Dockring: Träger, Module, Speichen, Ausleger. Alles verschmolzen, zwei Draw-Calls.
    const hull = [], lit = [], R = r * 1.42, add = (l, g, x, y, z, ry = 0, rz = 0) => { g = g.index ? g.toNonIndexed() : g; g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz)), new THREE.Vector3(1, 1, 1))); l.push(g); };
    for (const [rr, y, th] of [[R, .9, .32], [R, -.9, .32], [R + 1.5, 0, .22]]) { const t = new THREE.TorusGeometry(rr, th, 5, 120); t.rotateX(Math.PI / 2); add(hull, t, 0, y, 0); }
    for (let i = 0; i < 48; i++) { const a = i / 48 * 6.28318; add(hull, new THREE.BoxGeometry(.28, 2.1, .28), Math.cos(a) * R, 0, Math.sin(a) * R, -a); if (i % 2) add(lit, new THREE.BoxGeometry(.12, .22, .8), Math.cos(a) * (R + .36), 0, Math.sin(a) * (R + .36), -a); }
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * 6.28318 + .2, c = Math.cos(a), s = Math.sin(a), big = i % 3 === 0;
      add(hull, new THREE.BoxGeometry(big ? 5 : 3.2, big ? 4 : 2.8, big ? 8 : 5), c * R, 0, s * R, -a);
      add(hull, new THREE.BoxGeometry(big ? 9 : 5, .8, 1.6), c * (R + (big ? 6 : 3.6)), 0, s * (R + (big ? 6 : 3.6)), -a);
      add(hull, new THREE.CylinderGeometry(.9, 1.2, big ? 7 : 4.6, 8), c * R, 0, s * R);
      for (let k = -1; k <= 1; k += 2) add(lit, new THREE.BoxGeometry(big ? 5.06 : 3.26, .3, .5), c * R, k * .75, s * R, -a);
      if (big) { for (const k of [-1, 1]) { const b = a + k * .1; add(hull, new THREE.BoxGeometry(7, .5, .7), Math.cos(b) * (R + 6.6), k * 1.1, Math.sin(b) * (R + 6.6), -b); } add(lit, new THREE.BoxGeometry(.3, .3, 2), c * (R + 10.6), 0, s * (R + 10.6), -a); }
    }
    const g = new THREE.Group(), litMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(owner).multiplyScalar(2.4) });
    const a = new THREE.Mesh(boxUV(mergeGeometries(hull), .11), this.steel), b = new THREE.Mesh(mergeGeometries(lit), litMat); hull.concat(lit).forEach(x => x.dispose());
    g.add(a, b); g.userData.lit = litMat; return g;
  }
  // Alle Welten als Instanzen eines Quads; nur nahe Welten bekommen ein Detailmodell.
  setGalaxy(planets) {
    for (const v of this.views.values()) disposeTree(v.g); this.views.clear(); this.list = planets; if (this.far) { this.far.geometry.dispose(); this.far.material.dispose(); this.far.removeFromParent(); }
    const n = planets.length, g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position); g.instanceCount = n;
    const P = new Float32Array(n * 4), K = new Float32Array(n * 4), idx = { terra: 0, ice: 1, volcano: 2, gas: 3, belt: 4, rock: 5 };
    this.index = new Map(); planets.forEach((p, i) => { const w = toWorld(p.x, p.y); P.set([w.x, 0, w.z, p.biome === 'belt' ? 46 : SPEC[p.biome].r], i * 4); K.set([idx[p.biome], (AD.hash(p.id + p.name) % 100) / 100, 1, 0], i * 4); this.index.set(p.id, i); });
    this.aP = new THREE.InstancedBufferAttribute(P, 4); this.aK = new THREE.InstancedBufferAttribute(K, 4); g.setAttribute('aP', this.aP); g.setAttribute('aK', this.aK);
    this.far = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uSun: this.sun, uTime: this.time }, vertexShader: FAR_VS, fragmentShader: FAR_FS })); this.far.frustumCulled = false; this.far.renderOrder = -10; this.group.add(this.far); this.base = K;
  }
  view(p) {
    let v = this.views.get(p.id); if (v) return v; const kind = p.biome, seed = (AD.hash(p.id + p.name) % 2) * 71 + 13, sp = SPEC[kind], h = AD.hash(p.name); v = this.body(kind, seed, sp.r, kind === 'gas' ? .28 : .12 + (h % 20) / 100);
    Object.assign(v, { kind, vis: 1, visT: 1, pulse: 0, moons: [], stationR: kind === 'belt' ? 40 : sp.r, data: p }); v.mesh.rotation.y = (h % 628) / 100; v.g.position.copy(toWorld(p.x, p.y));
    if (kind === 'gas') { v.ring = this.rings(v, sp.r); v.spin.add(v.ring); } if (kind === 'belt') v.g.add(this.belt(v, h));
    const moon = (k, s, r, d, w, y) => { const m = this.body(k, s, r, .1, true); v.g.add(m.g); v.moons.push({ ...m, d, sp: w, y, a: (h % 63) / 10 }); };
    if (kind === 'terra' && h % 3 < 2) moon('rock', 991, 4.6, 66, .05, 7); if (kind === 'gas') moon('ice', 407, 4.6, 80, .035, -10);
    if (p.relic) { const R = new THREE.Group(); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.TorusGeometry(34 + i * 4, .35, 5, 90), new THREE.MeshBasicMaterial({ color: new THREE.Color('#b58aff').multiplyScalar(2.2) })); m.rotation.set(1.1 + i * .5, i * .8, 0); R.add(m); } v.g.add(R); v.relic = R; }
    this.views.set(p.id, v); this.group.add(v.g); return v;
  }
  sync(colorOf) {
    this.colorOf = colorOf;
    for (const v of this.views.values()) { const p = v.data, col = colorOf(p); if (p.starbase && v.stationColor !== col) { if (v.station) disposeTree(v.station); v.station = this.station(v.stationR, col); v.station.rotation.set(.22, 0, -.12); v.g.add(v.station); v.stationColor = col; } if (!p.starbase && v.station) { disposeTree(v.station); v.station = v.stationColor = null; } }
  }
  // Wählt die nächsten sichtbaren Welten für Detailmodelle; höchstens eine neue pro Bild, damit nichts ruckelt.
  lod(cam, ppu, pick) {
    const c = this.list.map(p => { const w = toWorld(p.x, p.y), d = cam.position.distanceTo(w); return { p, px: ppu / d * SPEC[p.biome].r * (p.biome === 'belt' ? 4 : 1), d }; }).filter(o => o.px > 9 && pick(o.p)).sort((a, b) => a.d - b.d).slice(0, this.core.q.near), keep = new Set(c.map(o => o.p.id)); let made = 0;
    for (const o of c) if (!this.views.has(o.p.id) && made < 1) { this.view(o.p); made++; this.sync(this.colorOf); }
    if (this.views.size > this.core.q.near + 4) for (const [id, v] of this.views) if (!keep.has(id)) { disposeTree(v.g); this.views.delete(id); break; }
    for (const [id, v] of this.views) v.g.visible = keep.has(id); this.keep = keep;
  }
  update(dt, t, camPos) {
    this.time.value = t; this.cam.value.copy(camPos);
    const M = new THREE.Matrix4(), step = (b, sp) => { b.mesh.rotation.y += dt * sp; if (b.mesh.userData.cloud) b.mesh.userData.cloud.rotation.y = b.mesh.rotation.y; b.mesh.updateWorldMatrix(true, false); M.extractRotation(b.mesh.matrixWorld); b.u.uRot.value.setFromMatrix4(M); b.mesh.getWorldPosition(b.u.uCenter.value); };
    for (const v of this.views.values()) {
      if (!v.g.visible) continue; step(v, v.kind === 'gas' ? .03 : .018);
      v.vis += (v.visT - v.vis) * Math.min(1, dt * 2.5); v.u.uVis.value = .62 + .38 * v.vis;
      v.pulse = Math.max(0, v.pulse - dt * .55); v.u.uPulse.value = v.pulse * v.pulse;
      v.u.uCity.value += (clamp(v.data.owner ? .35 + v.data.pop / 900 : 0, 0, 1.3) - v.u.uCity.value) * Math.min(1, dt);
      if (v.ring) v.u.uAxis.value.set(0, 1, 0).transformDirection(v.spin.matrixWorld);
      if (v.relic) v.relic.children.forEach((m, i) => { m.rotation.z += dt * (.12 + i * .07); });
      if (v.data.quar > 0) { v.u.uGlow.value.set('#7be04a'); v.pulse = Math.max(v.pulse, .55 + .15 * Math.sin(t * 2)); }
      if (v.station) v.station.rotation.y += dt * .035;
      if (v.belt) for (const l of v.belt.children) l.rotation.y += l.userData.v * dt;
      for (const m of v.moons) { m.a += m.sp * dt; m.g.position.set(Math.cos(m.a) * m.d, m.y, Math.sin(m.a) * m.d); step(m, .04); m.u.uVis.value = v.u.uVis.value; }
    }
    if (this.far) { const a = this.aK.array; this.list.forEach((p, i) => { const v = this.views.get(p.id); a[i * 4 + 2] = v?.g.visible ? 0 : 1; a[i * 4 + 3] = this.dim?.(p) ?? 1; }); this.aK.needsUpdate = true; }
  }
}

AD.planets3d = { Planets, orbitRadius, bodyRadius, SPEC };
})();

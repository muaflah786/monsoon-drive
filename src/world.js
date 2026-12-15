// Draws the night drive. The road is straight underneath; a shader bends everything into curves and hills.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import * as M from './models.js'; import { repaint } from './car.js';
import { LOOP, zoneAt } from './rules.js';

const U = {
  uBend: { value: new THREE.Vector2() }, uD: { value: 0 }, uT: { value: 0 }, uFog: { value: new THREE.Color('#0d1418') },
  uCar: { value: 0 }, uRain: { value: 1 }, uBoost: { value: 0 }, uDay: { value: 1 }, uFogK: { value: .003 },
  uSunD: { value: new THREE.Vector3(-.5, .2, -.84).normalize() }, uSh: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, -999, 0, 0)) }
};
const BEND = 'uniform vec2 uBend; vec4 bend(vec4 p){ float d=max(0.,-p.z); p.xy+=uBend*d*d; return p; }\n';
const NOISE = `float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return ns(p)*.55+ns(p*2.1)*.3+ns(p*4.3)*.15;}\n`;
// soft 0..1 mask for a stretch of the loop, used to blend ground, water and tunnel light
const ZONE = `float zone(float s,float a,float b){float m=mod(s,${LOOP}.);return smoothstep(a-25.,a+25.,m)*(1.-smoothstep(b-25.,b+25.,m));}\n`;

// adds the bend, the glow and the player's headlights to a standard material
function bendy(m, lit) {
  m.onBeforeCompile = s => {
    s.uniforms.uBend = U.uBend; s.uniforms.uDay = U.uDay;
    s.vertexShader = BEND + (lit ? 'attribute float glow; varying float vGlow;\n' : '') +
      s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n${lit ? 'vGlow=glow;' : ''} mvPosition=bend(mvPosition); gl_Position=projectionMatrix*mvPosition;`);
    if (lit) s.vertexShader = s.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
      #ifdef USE_INSTANCING_COLOR
        if (glow > -.5 || glow < -1.5) vColor.rgb = color.rgb; // only bodywork takes the car's colour
      #endif`);
    if (lit) s.fragmentShader = 'varying float vGlow; uniform float uDay;\n' + s.fragmentShader.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      if (vGlow < -2.5) { roughnessFactor = .06; metalnessFactor = .85; } else if (vGlow < -1.5) { roughnessFactor = .85; metalnessFactor = 0.; }`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float hd=max(1.,vViewPosition.z-6.);
      float beam=smoothstep(.42,.04,abs(vViewPosition.x)/hd)*smoothstep(70.,4.,hd)*step(9.5,vViewPosition.z);
      totalEmissiveRadiance+=diffuseColor.rgb*(max(vGlow,0.)*(1.-.55*uDay*step(vGlow,1.6))+beam*vec3(.5,.44,.34)*(1.-clamp(vGlow,0.,1.))*(1.-.85*uDay));`);
  };
  return m;
}

// a long strip of ground with its own shader
function flat(w, x, frag, cols = 1) {
  const g = new THREE.PlaneGeometry(w, 350, cols, 175).rotateX(-Math.PI / 2).translate(x, 0, -160);
  const m = new THREE.ShaderMaterial({
    transparent: true, uniforms: U,
    vertexShader: BEND + `uniform float uD; varying float vS,vX,vZ;
      void main(){ vX=position.x; vZ=-position.z; vS=uD-position.z; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*bend(p); }`,
    fragmentShader: 'uniform float uD,uT,uCar,uRain,uBoost,uDay,uFogK; uniform vec3 uFog; uniform vec4 uSh[12]; varying float vS,vX,vZ;\n' + NOISE + ZONE +
      'void main(){ vec3 c; float a=1.;' + frag + ' float f=1.-exp(-pow(max(0.,vZ)*uFogK,2.)); gl_FragColor=vec4(mix(c,uFog,f),mix(a,1.,f)); }'
  });
  return new THREE.Mesh(g, m);
}
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

const ROAD = `
  float wet=fb(vec2(vX*.35,vS*.06)), puddle=smoothstep(.5,.68,wet), grit=h2(floor(vec2(vX*40.,vS*14.))), pat=fb(vec2(vX*.08,vS*.015));
  float lc=mod(vX+6.8,3.4)-1.7, track=exp(-pow((abs(lc)-.8)*3.2,2.));
  c=vec3(.028,.028,.03)*(.8+.5*pat)+grit*.012-track*.008; a=mix(.95,.7,max(puddle,track*.35));
  float tun=zone(vS,3700.,4300.), wat=zone(vS,2600.,3700.); a=mix(a,.82,tun);
  float ax=abs(vX), dash=step(mod(vS,11.),4.6);
  float line=dash*(smoothstep(.1,.06,abs(ax-3.4))+smoothstep(.1,.06,ax)); line+=smoothstep(.1,.06,abs(ax-6.95));
  float worn=smoothstep(.25,.7,fb(vec2(vX*2.,vS*.9))); c+=line*vec3(.42,.41,.38)*(.35+.65*worn); a=max(a,line*(.6+.35*worn));
  float k=floor(vS/28.+.5), side=mod(k,2.)<1.?-1.:1., ds=vS-k*28., dx=vX-side*6.6;
  c+=vec3(1.,.55,.2)*(.16*exp(-(ds*ds*.02+dx*dx*.05))+.1*(1.-a)*exp(-(ds*ds*.0025+dx*dx*.35)))*(1.-tun)*(1.-wat);
  c+=tun*vec3(1.,.62,.3)*.07*(.6+.4*cos(vS*.515));
  float hx=vX-uCar, hz=vZ-2.;
  c+=vec3(1.,.9,.72)*.26*smoothstep(0.,7.,hz)*exp(-max(hz,0.)*.04)*(exp(-pow((hx-.6-hz*.015)/(.7+abs(hz)*.085),2.))+exp(-pow((hx+.6+hz*.015)/(.7+abs(hz)*.085),2.)));
  c-=vec3(1.,.9,.72)*.26*smoothstep(0.,7.,hz)*exp(-max(hz,0.)*.04)*uDay*.8*(exp(-pow((hx-.6-hz*.015)/(.7+abs(hz)*.085),2.))+exp(-pow((hx+.6+hz*.015)/(.7+abs(hz)*.085),2.)));
  vec3 cd=vec3(.13,.125,.12)*(.75+.45*pat)+grit*.05-track*.03; cd+=line*vec3(.62,.6,.56)*(.35+.65*worn);
  float sh=0.; for(int i=0;i<12;i++){ vec4 b=uSh[i]; vec2 q=abs(vec2(vX-b.x-.75,vZ-b.y+1.3))-b.zw; float dd=length(max(q,0.))+min(max(q.x,q.y),0.); sh=max(sh,1.-smoothstep(-.35,.45,dd)); }
  cd*=1.-sh*.62; c=mix(c,cd*(1.-tun*.75),uDay); a=mix(a,mix(mix(.96,.42,puddle),.97,max(line*.9,sh*.5)),uDay*(1.-tun));
  c*=1.-.6*exp(-(hx*hx*.8+(vZ-.2)*(vZ-.2)*.18)); a=max(a,.97*exp(-(hx*hx*.8+(vZ-.2)*(vZ-.2)*.18)));`;
const LAND = `
  float ax=abs(vX), wat=zone(vS,2600.,3700.), town=zone(vS,1400.,2600.), n=fb(vec2(vX*.22,vS*.22));
  c=mix(vec3(.012,.02,.012)+n*vec3(.02,.03,.014),vec3(.04,.038,.036)+n*.025,town*smoothstep(26.,9.,ax));
  c=mix(c,vec3(.03,.024,.018)+n*.02,smoothstep(10.5,8.8,ax)*(1.-town));
  vec2 w=vec2(vX*.35,vS*.16); float rip=ns(w+vec2(uT*.4,uT*.7))*ns(w*1.9-vec2(uT*.5,uT*.2));
  vec3 sea=vec3(.006,.012,.014)+rip*vec3(.012,.02,.022)+smoothstep(.55,.8,rip)*vec3(.12,.1,.08);
  float shore=wat*smoothstep(8.,9.,ax); c=mix(c,sea,shore); a=mix(1.,.8,shore);
  float k=floor(vS/28.+.5), sd=mod(k,2.)<1.?-1.:1., ds=vS-k*28., dx=vX-sd*7.5;
  c+=vec3(1.,.55,.2)*.12*exp(-(ds*ds*.014+dx*dx*.03))*(1.-wat)*(1.-uDay);
  vec3 gd=mix(vec3(.11,.15,.05)+n*vec3(.08,.08,.03),vec3(.2,.19,.17)+n*.06,town*smoothstep(26.,9.,ax));
  gd=mix(gd,vec3(.2,.15,.1)+n*.06,smoothstep(10.5,8.8,ax)*(1.-town)); gd=mix(gd,vec3(.03,.05,.06)+rip*vec3(.04,.05,.05),shore);
  c=mix(c,gd,uDay); a=mix(a,mix(1.,.5,shore),uDay);`;
const SKY = `void main(){
  vec3 n=normalize(d); n.y=abs(n.y);
  vec2 q=n.xz/(n.y+.12); float cl=fb(q*.9+vec2(uT*.02,uT*.006)), cl2=fb(q*2.7-vec2(uT*.03,0.)), m=dot(n,uMoon);
  vec3 c=mix(uFog*1.1+vec3(.05,.03,.012),vec3(.016,.018,.024),smoothstep(0.,.5,n.y));
  float cloud=smoothstep(.25,.75,cl*.7+cl2*.3);
  c=mix(c,vec3(.05,.042,.036)*(1.-smoothstep(0.,.6,n.y))+vec3(.02,.022,.026),cloud*.85);
  c+=vec3(.5,.55,.6)*pow(max(0.,m),18.)*.12*(1.-cloud*.6);
  c+=uFlash*vec3(.35,.42,.7)*(.25+cloud);
  float s=max(0.,dot(n,normalize(vec3(uSunD.x,abs(uSunD.y),uSunD.z))));
  vec3 day=mix(vec3(.85,.52,.3),vec3(.3,.46,.72),smoothstep(0.,.25,n.y)); day=mix(day,vec3(.08,.2,.48),smoothstep(.25,.8,n.y));
  day+=vec3(1.,.5,.2)*pow(s,5.)*.5+vec3(1.,.78,.55)*pow(s,60.)*1.4+vec3(1.,.95,.85)*smoothstep(.9993,.9996,s)*12.;
  float cd=smoothstep(.42,.85,cl*.7+cl2*.3)*smoothstep(.04,.3,n.y);
  day=mix(day,mix(vec3(.75,.66,.64),vec3(1.,.6,.32),pow(s,2.))*(.55+.5*cl2),cd*.7);
  c=mix(c,day,uDay); gl_FragColor=vec4(c,1.); }`;

export function createWorld(canvas, calm) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.25;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1, .1, 900);
  scene.fog = new THREE.FogExp2('#0d1418', .0078);
  scene.add(new THREE.HemisphereLight('#a8b4c4', '#3a2c1e', .8));
  const hemi = scene.children[0], moon = new THREE.DirectionalLight('#ffd2a0', .7); moon.position.set(20, 40, 30); scene.add(moon);
  const RIG = [ { sky: new THREE.Color('#a8b4c4'), ground: new THREE.Color('#3a2c1e'), hemi: .8, sun: new THREE.Color('#ffd2a0'), sunI: .7, exp: 1.25, bloom: .38 },
    { sky: new THREE.Color('#9cc0f0'), ground: new THREE.Color('#7a6248'), hemi: 1.3, sun: new THREE.Color('#ffbf85'), sunI: 3.4, exp: .85, bloom: .12 } ];
  // a tiny made-up street (sky, clouds, rows of lamps) blurred into a reflection map for paint and glass
  const envS = new THREE.Scene(), envMat = c => new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide });
  envS.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 p; void main(){ float y=normalize(p).y; gl_FragColor=vec4(mix(vec3(.05,.04,.035),mix(vec3(.16,.1,.06),vec3(.03,.035,.045),smoothstep(0.,.5,y)),step(0.,y)),1.); }' })));
  for (let i = 0; i < 10; i++) for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(2.4, .7), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3.4, 1.4), side: THREE.DoubleSide })); b.position.set(s * 9, 8, -40 + i * 9); b.rotation.x = Math.PI / 2; envS.add(b); }
  const pm = new THREE.PMREMGenerator(R), env = pm.fromScene(envS, .02).texture;
  const dayS = new THREE.Scene(); dayS.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { uSunD: U.uSunD }, vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 uSunD; varying vec3 p; void main(){ vec3 n=normalize(p); float s=max(0.,dot(n,uSunD)); vec3 c=n.y<0.?vec3(.16,.14,.12):mix(vec3(1.,.7,.45),vec3(.25,.45,.8),smoothstep(0.,.5,n.y)); c+=vec3(1.,.8,.6)*(pow(s,40.)*6.+smoothstep(.998,.999,s)*30.); gl_FragColor=vec4(c,1.); }' })));
  const envDay = pm.fromScene(dayS, .01).texture; pm.dispose();
  const lit = bendy(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .88, metalness: 0, envMap: env, envMapIntensity: .25 }), true);
  const paint = bendy(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .3, metalness: .35, envMap: env, envMapIntensity: 1.6 }), true);

  // Everything exists twice: once above the road, once upside down below it.
  // The wet road is slightly see-through, so it looks like a reflection and costs very little.
  const top = new THREE.Group(), low = new THREE.Group(), topS = new THREE.Group(), lowS = new THREE.Group();
  low.scale.y = -1; top.add(topS); low.add(lowS); scene.add(top, low);
  const o = new THREE.Object3D();
  class Pool { // many copies of one model, drawn together
    constructor(geo, n, scroll, mat = lit, tint = false) {
      this.n = n; this.a = new THREE.InstancedMesh(geo, mat, n); this.b = new THREE.InstancedMesh(geo, mat, n);
      this.a.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.b.instanceMatrix = this.a.instanceMatrix;
      if (tint) { this.a.setColorAt(0, new THREE.Color()); this.b.instanceColor = this.a.instanceColor; }
      for (const [m, g] of [[this.a, scroll ? topS : top], [this.b, scroll ? lowS : low]]) { m.frustumCulled = false; g.add(m); }
      this.i = 0;
    }
    start() { this.i = 0; }
    put(x, y, z, ry = 0, s = 1, color = null) {
      if (this.i >= this.n) return;
      o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.setScalar(s); o.updateMatrix(); this.a.setMatrixAt(this.i, o.matrix);
      if (color) this.a.setColorAt(this.i, color); this.i++;
    }
    end() {
      this.a.count = this.b.count = this.i; this.a.visible = this.b.visible = this.i > 0; this.a.instanceMatrix.needsUpdate = true;
      if (this.a.instanceColor) this.a.instanceColor.needsUpdate = true;
    }
  }
  const S = {
    palm: new Pool(M.palm(), 130, true), bush: new Pool(M.bush(), 70, true), lamp: new Pool(M.lamp(), 16, true),
    shop0: new Pool(M.shop(0), 30, true), shop1: new Pool(M.shop(1), 30, true), shop2: new Pool(M.shop(2), 30, true),
    rail: new Pool(M.rail(), 60, true), pylon: new Pool(M.pylon(), 8, true), boat: new Pool(M.boat(), 20, true), arch: new Pool(M.arch(), 30, true)
  };
  const signGeo = new THREE.PlaneGeometry(3.4, 1.7);
  const signMats = [], signs = M.signText.map(t => { const m = bendy(new THREE.MeshBasicMaterial({ map: M.signTexture(t), color: new THREE.Color(.75, .7, .62) })); signMats.push(m); return new Pool(signGeo, 8, true, m); });
  const post = new Pool(new THREE.CylinderGeometry(.08, .1, 6, 6).translate(0, 3, 0), 50, true, bendy(new THREE.MeshBasicMaterial({ color: '#2a3040' })));
  const V = Object.fromEntries(Object.entries(M.vehicles).map(([k, f]) => [k, new Pool(f(), 24, false, paint, k === 'car')]));
  const tints = ['#d8dadc', '#1f3550', '#8a8d90', '#5a1a20', '#2a2c30', '#e8e4da'].map(c => new THREE.Color(c));
  const chai = new Pool(M.chai(), 16, false), nut = new Pool(M.nut(), 3, false);
  const blink = new Pool(new THREE.BoxGeometry(.2, .16, .1), 12, false, bendy(new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.2, .3) })));

  const carGeo = M.player('#7d0f18'), shellGeo = new THREE.SphereGeometry(1, 24, 16).scale(1.5, 1.15, 2.7).translate(0, .7, 0);
  const shellMat = new THREE.MeshBasicMaterial({ color: '#4fff9a', transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false });
  const mine = [top, low].map(g => {
    const c = new THREE.Group(), body = new THREE.Mesh(carGeo, paint), shell = new THREE.Mesh(shellGeo, shellMat);
    c.add(body, shell); g.add(c); return { c, shell, body };
  });

  const road = flat(15.4, 0, ROAD), gl = flat(230, -122.6, LAND, 6), gr = flat(230, 122.6, LAND, 6);
  road.renderOrder = 2; gl.renderOrder = gr.renderOrder = 1; road.position.y = .012;
  for (const g of [road, gl, gr]) { g.frustumCulled = false; scene.add(g); }
  const skyU = { ...U, uFlash: { value: 0 }, uMoon: { value: new THREE.Vector3(-.34, .3, -.9).normalize() } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: skyU,
    vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 uFog,uMoon,uSunD; uniform float uT,uFlash,uDay; varying vec3 d;\n' + NOISE + SKY
  }));
  sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);

  const hills = new THREE.Group(); scene.add(hills);
  for (const [r, lo, hi, c1, c2, seed] of [[560, 30, 120, '#5b6f86', '#8a8f9c', 3], [330, 8, 55, '#2c3d22', '#6a5a3c', 9]]) {
    const N = 220, pos = [], col = [], A = new THREE.Color(c1), Bc = new THREE.Color(c2), t = new THREE.Color();
    for (let i = 0; i <= N; i++) {
      const a = i / N * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
      const ht = lo + (hi - lo) * Math.pow(Math.abs(Math.sin(a * 3 + seed) * .5 + Math.sin(a * 7.3 + seed * 2) * .3 + Math.sin(a * 17.1) * .15 + Math.sin(a * 41.7 + seed) * .05), 1.3);
      pos.push(x, -20, z, x, ht, z); t.copy(A).lerp(Bc, hash(i, seed) * .6); col.push(A.r * .6, A.g * .6, A.b * .6, t.r, t.g, t.b);
    }
    const idx = []; for (let i = 0; i < N; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gm.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); gm.setIndex(idx); gm.computeVertexNormals();
    const hm = new THREE.Mesh(gm, new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthWrite: false, uniforms: U, vertexColors: true,
      vertexShader: 'varying vec3 vC; varying float vH; void main(){ vC=color; vH=position.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 uFog; uniform float uDay; varying vec3 vC; varying float vH; void main(){ vec3 haze=mix(uFog*1.3,vec3(.95,.72,.55),uDay); vec3 c=mix(vC*mix(.08,.9,uDay),haze,mix(.55,.4,uDay)-clamp(vH/300.,0.,.15)); gl_FragColor=vec4(c,1.); }' }));
    hm.frustumCulled = false; hm.renderOrder = -.5; hills.add(hm);
  }

  // rain: thin streaks that lean back as you speed up
  const RN = 1500, rg = new THREE.InstancedBufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); rg.setIndex([0, 1, 2, 0, 2, 3]);
  rg.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: RN * 3 }, (_, i) => hash(i, 3)), 3)); rg.instanceCount = RN;
  const rainU = { ...U, uSpeed: { value: 30 }, uCam: { value: 0 }, uRoll: { value: 0 } };
  const rain = new THREE.Mesh(rg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: rainU,
    vertexShader: `attribute vec3 seed; uniform float uT,uRoll,uSpeed,uCam; varying float v;
      void main(){ vec3 b=vec3(uCam+(seed.x-.5)*44., mod(seed.y*17.-uT*(19.+seed.x*5.),17.), mod(seed.z*64.+uRoll,64.)-57.);
        vec3 t=vec3(0.,.55,-.012*uSpeed); vec4 p=modelViewMatrix*vec4(b+t*position.y,1.); p.x+=position.x*(.011+.0011*max(0.,-p.z));
        v=position.y*smoothstep(-64.,-30.,p.z)*smoothstep(-1.5,-5.,p.z); gl_Position=projectionMatrix*p; }`,
    fragmentShader: 'uniform float uRain; varying float v; void main(){ gl_FragColor=vec4(vec3(.62,.6,.56)*v*.3*uRain,1.); }'
  }));
  rain.frustumCulled = false; rain.renderOrder = 5; scene.add(rain);

  // sparks
  const PN = 160, pp = new Float32Array(PN * 3).fill(-99), pc = new Float32Array(PN * 3), pv = Array.from({ length: PN }, () => ({ t: 0, x: 0, y: 0, z: 0 })), pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('color', new THREE.BufferAttribute(pc, 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ size: .16, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  pts.frustumCulled = false; pts.renderOrder = 6; scene.add(pts); let pi = 0;
  function sparks(x, y, z, n, color, f = 6) {
    const c = new THREE.Color(color).multiplyScalar(3);
    for (let i = 0; i < n; i++) {
      const k = pi++ % PN, v = pv[k]; v.t = .4 + Math.random() * .5; v.x = (Math.random() - .5) * f; v.y = Math.random() * f * .8; v.z = Math.random() * f * 1.6;
      pp.set([x, y, z], k * 3); c.toArray(pc, k * 3);
    }
    pg.attributes.color.needsUpdate = true;
  }

  const SN = 900, sP = new Float32Array(SN * 3).fill(-99), sL = new Float32Array(SN), sV = new Float32Array(SN * 3), sG = new THREE.BufferGeometry(); let si = 0;
  sG.setAttribute('position', new THREE.BufferAttribute(sP, 3)); sG.setAttribute('life', new THREE.BufferAttribute(sL, 1));
  const sprayU = { uBend: U.uBend, uRain: U.uRain, uPx: { value: 1 } };
  const spray = new THREE.Points(sG, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: sprayU,
    vertexShader: BEND + 'attribute float life; uniform float uPx; varying float vL; void main(){ vL=life; vec4 p=bend(modelViewMatrix*vec4(position,1.)); gl_Position=projectionMatrix*p; gl_PointSize=uPx*(90.+260.*(1.-life))/max(1.,-p.z); }',
    fragmentShader: 'uniform float uRain; varying float vL; void main(){ float r=length(gl_PointCoord-.5); float a=smoothstep(.5,.05,r)*vL*vL*.22*uRain; gl_FragColor=vec4(vec3(.5,.5,.5),a); }'
  }));
  spray.frustumCulled = false; spray.renderOrder = 4; scene.add(spray);
  function mist(x, z, n, back) {
    for (let i = 0; i < n; i++) {
      const k = si++ % SN; sP[k * 3] = x + (Math.random() - .5) * .3; sP[k * 3 + 1] = .15; sP[k * 3 + 2] = z;
      sV[k * 3] = (Math.random() - .5) * 1.6; sV[k * 3 + 1] = .6 + Math.random() * 1.4; sV[k * 3 + 2] = back * (.35 + Math.random() * .3); sL[k] = .6 + Math.random() * .4;
    }
  }

  // ---------- roadside ----------
  const STEP = 14; let key = null;
  function sign(k, sd, z) {
    const i = Math.floor(hash(k, sd * 5 + 2) * signs.length);
    signs[i].put(sd * 10.6, 4.6, z, -sd * .16); post.put(sd * 10.6, -1.4, z - .1);
  }
  function scenery(D) {
    const k0 = Math.floor((D - 42) / STEP); if (k0 === key) return; key = k0;
    const all = [...Object.values(S), ...signs, post]; all.forEach(p => p.start());
    for (let k = k0; k < k0 + 25; k++) {
      const s = k * STEP, z = (k0 - k) * STEP, zn = zoneAt(s);
      if (zn < 2 && k % 2 === 0) { const sd = Math.abs(k / 2) % 2 ? 1 : -1; S.lamp.put(sd * 9, 0, z, sd > 0 ? Math.PI : 0); }
      if (zn === 2 && k % 4 === 0) S.pylon.put(0, 0, z);
      for (const sd of [-1, 1]) {
        const h = hash(k, sd), g = hash(k, sd + 7), face = sd > 0 ? Math.PI : 0;
        if (zn === 0) {
          S.palm.put(sd * (10.8 + h * 3.5), -.1, z + g * 6, face + g - .5, .8 + h * .4);
          if (h > .35) S.palm.put(sd * (18 + g * 12), -.1, z - h * 7, g * 6, .8 + g * .6);
          S.bush.put(sd * (11 + g * 5), 0, z - 4 + h * 5, h * 6, .8 + g);
          if (h > .8) S['shop' + Math.floor(g * 3)].put(sd * 27, 0, z, face);
          if (g > .86) sign(k, sd, z + 5);
        } else if (zn === 1) {
          S['shop' + Math.floor(h * 3)].put(sd * (16.5 + g * 1.5), 0, z, face, 1 + g * .18);
          if (hash(k, sd * 3) > .42) sign(k, sd, z + 5.5);
          if (g > .7) S.palm.put(sd * 24, 0, z + 7, g * 6, 1.25);
        } else if (zn === 2) {
          S.rail.put(sd * 7.75, 0, z);
          if (h > .68) S.boat.put(sd * (22 + g * 34), .1, z, Math.PI / 2 + (g - .5) * .9 + face, 1 + g * .4);
          if (g > .62) for (let i = 0; i < 3; i++) S.palm.put(sd * (74 + i * 7 + h * 22), -.4, z + i * 5 - 5, i * 2.1 + h * 5, 1 + h * .5);
        }
      }
    }
    for (let j = Math.floor((D - 42) / 12.2), e = j + 28; j < e; j++) if (zoneAt(j * 12.2) === 3) S.arch.put(0, 0, k0 * STEP - j * 12.2);
    all.forEach(p => p.end());
  }

  // ---------- camera effects ----------
  const composer = new EffectComposer(R, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2 }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .38, .45, .9);
  const lens = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uBlur: { value: 0 }, uDrops: { value: 0 }, uAsp: { value: 1.7 }, uFilm: { value: 1 }, uSunP: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uT,uBlur,uDrops,uAsp,uFilm; uniform vec3 uSunP; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      vec2 drops(vec2 uv){ vec2 o=vec2(0.);
        for(int l=0;l<2;l++){ float sc=l==0?6.:11., fl=float(l)*7.31; vec2 p=uv*vec2(uAsp,1.)*sc, id=floor(p), f=fract(p)-.5;
          float r=h(id+fl), life=fract(uT*(.05+.08*r)+r); vec2 c=(vec2(h(id+fl+1.7),h(id+fl+3.1))-.5)*.4;
          float rad=(.07+.12*h(id+fl+5.))*smoothstep(0.,.04,life); vec2 d=(f-c)/vec2(1.,1.15); float dist=length(d);
          float m=smoothstep(rad,rad*.55,dist)*step(.68,r)*(1.-smoothstep(.5,1.,life)); o-=d*m*.9/sc; }
        return o*uDrops; }
      void main(){
        vec2 off=drops(vUv), uv=vUv+off, dc=uv-.5; float e=dot(dc,dc), k=uBlur*e*.32; vec3 col=vec3(0.);
        for(int i=0;i<6;i++) col+=texture2D(tDiffuse,.5+dc*(1.-k*float(i)/5.)).rgb; col/=6.;
        col.r=mix(col.r,texture2D(tDiffuse,.5+dc*(1.+.005*e)).r,.6); col.b=mix(col.b,texture2D(tDiffuse,.5+dc*(1.-.005*e)).b,.6);
        col+=length(off)*vec3(.7,.75,.8);
        if(uSunP.z>0.){ vec2 sp=uSunP.xy, a=vec2(uAsp,1.); float g=length((vUv-sp)*a);
          col+=uSunP.z*(vec3(1.,.75,.5)*(exp(-g*5.5)*.24+exp(-abs((vUv.y-sp.y)*40.))*exp(-abs(vUv.x-sp.x)*3.)*.12));
          for(int i=0;i<3;i++){ float k=i==0?-.35:(i==1?-.8:.45); vec2 q=.5+(sp-.5)*k; float rr=i==1?.09:.05; col+=uSunP.z*smoothstep(rr,rr*.4,length((vUv-q)*a))*(i==1?vec3(.03,.05,.07):vec3(.06,.04,.02)); } }
        float lum=dot(col,vec3(.299,.587,.114)); col=mix(vec3(lum),col,.98); col=mix(col,col*col*(3.-2.*col),.3);
        col*=1.-e*1.1; col+=(h(vUv*vec2(1733.,977.)+fract(uT*7.3))-.5)*.03*uFilm;
        gl_FragColor=vec4(col,1.); }`
  });
  composer.addPass(new RenderPass(scene, cam)); composer.addPass(bloom); composer.addPass(new OutputPass()); composer.addPass(lens);
  let quality = Math.min(devicePixelRatio || 1, 1.5), W = 0, H = 0;
  function size() {
    W = innerWidth; H = innerHeight; R.setPixelRatio(quality); R.setSize(W, H, false); composer.setPixelRatio(quality); composer.setSize(W, H);
    cam.aspect = W / H; cam.updateProjectionMatrix(); lens.uniforms.uAsp.value = W / H; sprayU.uPx.value = H * quality / 720;
  }
  size(); addEventListener('resize', size);
  const FOG = ['#10171a', '#1c1712', '#0f1619', '#241a0e'].map(c => new THREE.Color(c)), FOGD = ['#a8988a', '#a09080', '#9c9a96', '#3a2c1c'].map(c => new THREE.Color(c)); let day = 1, dayTo = 1;
  let shake = 0, flash = 0, nextFlash = 9, roll = 0, t = 0, slowFor = 0;

  const at = new THREE.Vector3(), from = new THREE.Vector3(); let lx = 0, ly = 0, camMode = 0, film = 1, fixed = 0; const VIEWS = ['Chase camera', 'Close camera', 'Bumper camera'];
  function draw(g, dt, view, look, orbit = 0, intro = 1) {
    t += dt; const D = g.dist, here = zoneAt(D);
    U.uD.value = D % (LOOP * 28); U.uT.value = t % 1000; U.uCar.value = g.x;
    U.uBend.value.set(Math.sin(D * .0021) * .00085 + Math.sin(D * .00083 + 1) * .0006, -.00013 + Math.sin(D * .0013) * .00022);
    day += Math.sign(dayTo - day) * Math.min(Math.abs(dayTo - day), dt * .8 + (dt === 0 ? 1 : 0)); U.uDay.value = day;
    const fz = zoneAt(D + 30); U.uFog.value.lerp(new THREE.Color().copy(FOG[fz]).lerp(FOGD[fz], day), Math.min(1, dt * .9 + (dt === 0 ? 1 : 0))); scene.fog.color.copy(U.uFog.value);
    U.uFogK.value = .0078 - .0056 * day; scene.fog.density = U.uFogK.value;
    U.uRain.value += ((here === 3 ? 0 : 1 - day) - U.uRain.value) * Math.min(1, dt * 5);
    const r0 = RIG[0], r1 = RIG[1]; hemi.color.copy(r0.sky).lerp(r1.sky, day); hemi.groundColor.copy(r0.ground).lerp(r1.ground, day); hemi.intensity = r0.hemi + (r1.hemi - r0.hemi) * day * (here === 3 ? .35 : 1);
    moon.color.copy(r0.sun).lerp(r1.sun, day); moon.intensity = r0.sunI + (r1.sunI - r0.sunI) * day * (here === 3 ? .1 : 1); moon.position.copy(day > .5 ? U.uSunD.value : new THREE.Vector3(20, 40, 30)).multiplyScalar(day > .5 ? 50 : 1);
    R.toneMappingExposure = r0.exp + (r1.exp - r0.exp) * day; bloom.strength = r0.bloom + (r1.bloom - r0.bloom) * day;
    const envNow = day > .5 ? envDay : env; if (paint.envMap !== envNow) { paint.envMap = lit.envMap = envNow; }
    for (const m of signMats) m.color.setScalar(.72 + .3 * day);
    U.uBoost.value += ((g.boosting ? 1 : 0) - U.uBoost.value) * Math.min(1, dt * 8);
    if (!calm && (nextFlash -= dt) < 0) { flash = 1; nextFlash = 14 + Math.random() * 18; } // distant lightning, rare and soft
    flash = Math.max(0, flash - dt * 1.5); skyU.uFlash.value = here === 3 ? 0 : Math.sin(flash * Math.PI) * .4 * (1 - day);

    scenery(D); topS.position.z = lowS.position.z = D - key * STEP;
    for (const p of Object.values(V)) p.start(); blink.start();
    for (const c of g.cars) {
      const turning = c.to !== c.lane && c.blink > 1.1, z = D - c.s, dir = Math.sign(c.to - c.lane);
      V[c.kind].put(c.x, 0, z, turning ? -dir * .05 : 0, 1, c.kind === 'car' ? tints[c.tint] : null);
      if (dir && Math.sin(t * 14) > 0 && z > -160) {
        const [w, h, l] = { auto: [.6, .95, 1.4], car: [.84, 1.1, 2.05], lorry: [1.12, 1.1, 3.75], bus: [1.15, 1.3, 4.78] }[c.kind];
        blink.put(c.x + dir * w, h, z + l);
      }
    }
    for (const p of Object.values(V)) p.end(); blink.end();
    { const sh = U.uSh.value; let n = 0; sh[n++].set(g.x, 0, .95, 2.15);
      for (const c of g.cars) { const z = D - c.s; if (z > -80 && z < 12 && n < 12) { const [hw, hl, off] = { auto: [.7, 1.3, 0], car: [.9, 2, 0], lorry: [1.2, 3.5, -.2], bus: [1.3, 4.7, 0] }[c.kind]; sh[n++].set(c.x, -(z + off), hw, hl); } }
      while (n < 12) sh[n++].set(0, -999, 0, 0); }
    const wetRoad = U.uRain.value * (calm ? .4 : 1);
    if (dt > 0 && wetRoad > .05) {
      const n = Math.random() < g.speed / 40 ? 2 : 1;
      for (const sx of [-.82, .82]) mist(g.x + sx, 1.45, n, g.speed);
      for (const c of g.cars) { const z = D - c.s, l = { auto: 1, car: 1.3, lorry: 3.4, bus: 3.6 }[c.kind]; if (z > -70 && z < 8) for (const sx of [-.8, .8]) mist(c.x + sx, z + l, 1, g.speed - (c.v ?? 0) * .5); }
    }
    for (let i = 0; i < SN; i++) {
      if (sL[i] <= 0) continue; sL[i] -= dt * 1.4; sV[i * 3 + 1] -= dt * 1.2;
      sP[i * 3] += sV[i * 3] * dt; sP[i * 3 + 1] = Math.max(.05, sP[i * 3 + 1] + sV[i * 3 + 1] * dt); sP[i * 3 + 2] += sV[i * 3 + 2] * dt; if (sL[i] <= 0) { sP[i * 3 + 1] = -99; sL[i] = 0; }
    }
    sG.attributes.position.needsUpdate = sG.attributes.life.needsUpdate = true;
    chai.start(); nut.start();
    for (const i of g.items) (i.type === 'chai' ? chai : nut).put(i.x, Math.sin(t * 3 + i.s) * .14, D - i.s, t * 1.8 + i.s, i.type === 'chai' ? 1 : 1.15);
    chai.end(); nut.end();

    roll += (g.vx * -.0075 - roll) * Math.min(1, dt * 9);
    const hidden = g.safe > 0 && Math.sin(t * (calm ? 12 : 22)) > .1 && !g.over;
    for (const { c, shell, body } of mine) {
      c.position.set(g.x, Math.sin(t * 21) * .008, 0); c.rotation.set(0, -g.vx * .018, roll);
      body.visible = !hidden && !(camMode === 2 && view === 'drive' && intro > .9); shell.visible = g.shield;
    }
    for (let i = 0; i < PN; i++) {
      const v = pv[i]; if (v.t <= 0) continue; v.t -= dt; v.y -= 12 * dt;
      pp[i * 3] += v.x * dt; pp[i * 3 + 1] = Math.max(.05, pp[i * 3 + 1] + v.y * dt); pp[i * 3 + 2] += v.z * dt; if (v.t <= 0) pp[i * 3 + 1] = -99;
    }
    pg.attributes.position.needsUpdate = true;

    shake = Math.max(0, shake - dt * 1.8);
    const q = calm ? 0 : shake * shake * .5 + (g.boosting ? .012 : 0), tall = W < H;
    const fov = (tall ? 78 : 56) + Math.min(1, g.speed / 75) * 10 + U.uBoost.value * (calm ? 3 : 9);
    if (Math.abs(fov - cam.fov) > .05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 5); cam.updateProjectionMatrix(); }
    const ease = k => k * k * (3 - 2 * k), rnd = () => (Math.random() - .5) * q, K = Math.min(1, dt * 8);
    lx += ((look ? look.x : 0) - lx) * K; ly += ((look ? look.y : 0) - ly) * K; // your head moves the camera, like looking through a window
    if (view === 'garage') {
      const r = tall ? 8.6 : 5.9; cam.position.set(g.x + Math.sin(orbit) * r, 1.45, Math.cos(orbit) * r); at.set(g.x, .62, 0);
      cam.lookAt(at); if (tall) cam.translateY(-.9); else cam.translateX(-1.35);
    } else if (view === 'title') {
      const a = calm ? .6 : Math.sin(t * .13) * .32 + .62; cam.position.set(g.x + Math.sin(a) * 7, 1.5, Math.cos(a) * 7); at.set(g.x, 1.0, -1.2);
      cam.lookAt(at); if (tall) cam.translateY(-1.1); else cam.translateX(-1.7);
    } else {
      if (camMode === 2) { cam.position.set(g.x + lx * .5 + rnd() * .4, .82 + ly * .25, -2.45); at.set(g.x + lx * 3, .7 + ly, -30); }
      else { const close = camMode === 1; cam.position.set(g.x * (close ? .88 : .74) + lx * 2.2 + rnd(), (close ? 2.05 : 3.25) + ly * 1.4 + rnd(), close ? 5.6 : 7.7); at.set(g.x * (close ? .94 : .86) + lx * .7, (close ? 1.0 : .8) + ly * .4, -14); }
      if (intro < 1) { const k = ease(intro), a = 2.5 * (1 - k); from.set(g.x + Math.sin(a) * (4.6 + 3 * k), .8 + 2 * k, Math.cos(a) * (4.6 + 3 * k)); cam.position.lerp(from, 1 - ease(k)); at.lerp(from.set(g.x, .7, 0), 1 - k); } // sweep round from the front
      cam.lookAt(at); if (!calm) cam.rotateZ(-g.vx * (camMode === 2 ? .004 : .0016));
    }
    sky.position.copy(cam.position); hills.position.set(cam.position.x, 0, cam.position.z); rainU.uSpeed.value = g.speed; rainU.uCam.value = cam.position.x; rainU.uRoll.value = (rainU.uRoll.value + g.speed * dt) % 64;
    const L = lens.uniforms; L.uT.value = t;
    { const p = new THREE.Vector3().copy(U.uSunD.value).multiplyScalar(500).add(cam.position).project(cam), on = p.z < 1 && Math.abs(p.x) < 1.3 && Math.abs(p.y) < 1.3;
      L.uSunP.value.set(p.x * .5 + .5, p.y * .5 + .5, on && here !== 3 ? day * (1 - Math.max(0, Math.abs(p.x) - .9) * 2.5) : 0); }
    L.uBlur.value += ((calm ? 0 : Math.max(0, g.speed - 30) / 45 * .5 + U.uBoost.value * .7) * (view === 'drive' ? film : 0) - L.uBlur.value) * Math.min(1, dt * 4);
    L.uFilm.value = film; L.uDrops.value = film * (view === 'drive' ? 1 : .35) * U.uRain.value * (calm ? .3 : 1) * (camMode === 2 ? .9 : .55);
    composer.render(dt);
    // keep it smooth on slower computers by drawing fewer pixels
    if (!fixed && dt > .0215 && dt < .1) { if ((slowFor += dt) > 1.6 && quality > .55) { quality = Math.max(.55, quality * .85); slowFor = 0; size(); } } else slowFor = Math.max(0, slowFor - dt * .7);
  }
  return {
    draw, sparks, VIEWS, hit: v => { shake = v; }, info: () => R.info, get quality() { return quality; }, get view() { return camMode; },
    setView: v => { camMode = v % VIEWS.length; return VIEWS[camMode]; }, setFilm: on => { film = on ? 1 : 0; },
    setDay: (on, now) => { dayTo = on ? 1 : 0; if (now) { day = dayTo; U.uFog.value.copy((day ? FOGD : FOG)[0]); } },
    setPaint: c => repaint(carGeo, c),
    setQuality: q => { fixed = { low: .65, medium: 1, high: Math.min(devicePixelRatio || 1, 2) * 1.0 }[q] || 0; quality = fixed || Math.min(devicePixelRatio || 1, 1.5); slowFor = 0; size(); }
  };
}

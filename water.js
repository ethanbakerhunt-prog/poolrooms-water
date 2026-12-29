/*
 * Poolrooms Water · MIT
 * The water pass is independent of the scene. Units are metres and seconds,
 * with +Y up. Drop positions are (X,Z) on the mean water plane Y=0.
 */
(function (root) {
  "use strict";
  const MAX_DROPS = 8;

  function finite(...values) {
    if (!values.every(Number.isFinite)) throw new TypeError("Expected finite numbers");
  }

  // All time comes from the caller. Replaying a timed sequence of input events
  // does not require a fixed simulation step or one render per event.
  class WaterField {
    constructor() {
      this.drops = new Float32Array(4 * MAX_DROPS);
      this.clear();
    }
    clear() {
      this.time = 0;
      this.events = [];
      this.count = 0;
      this.drops.fill(0);
      this.wake = new Float32Array([0, 0, 1, 0, 0]);
      this.lastWake = -Infinity;
    }
    addDrop(x, z, strength = 0.48) {
      finite(x, z, strength);
      if (strength <= 0) return;
      if (this.events.length >= MAX_DROPS) this.events.shift();
      this.events.push({x, z, start: this.time, strength: Math.min(1, strength)});
      this.pack();
    }
    // Supply a direction of travel, not a target position. Stop calling this
    // to let the last V-shaped wake dissipate.
    setWake(x, z, dx, dz, strength = 0.85) {
      finite(x, z, dx, dz, strength);
      const len = Math.hypot(dx, dz);
      if (len < 1e-6 || strength <= 0) {
        this.lastWake = -Infinity;
        this.wake[4] = 0;
        return;
      }
      this.lastWake = this.time;
      this.wake.set([x, z, dx / len, dz / len, Math.min(1, strength)]);
    }
    advance(seconds) {
      finite(seconds);
      if (seconds < 0) throw new RangeError("Time cannot run backwards");
      const old = Math.max(0, this.time - this.lastWake - 0.06);
      this.time += seconds;
      if (this.wake[4] > 0) {
        const age = Math.max(0, this.time - this.lastWake - 0.06);
        this.wake[4] *= Math.exp(-3.5 * (age - old));
        if (this.wake[4] < 0.0001) this.wake[4] = 0;
      }
      this.pack();
    }
    pack() {
      this.count = 0;
      for (const event of this.events) {
        const age = this.time - event.start;
        if (age > (event.strength < 0.1 ? 1.82 : 2.6)) continue;
        // Short-lived ripples can expire before an older, stronger one.
        this.events[this.count] = event;
        const at = this.count++ * 4;
        this.drops[at] = event.x;
        this.drops[at+1] = event.z;
        this.drops[at+2] = age;
        this.drops[at+3] = event.strength;
      }
      this.events.length = this.count;
    }
  }

  // A periodic height field at several scales. Its two finite differences
  // perturb the normals. The blue channel focuses rays into caustics.
  // Built once, so the example can run directly from disk without assets.
  function makeTexture(n = 256) {
    if (!Number.isInteger(n) || n < 64 || n > 1024) throw new RangeError("Use 64–1024 texels per side");
    let seed = 44;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    function field(layers) {
      const h = new Float32Array(n*n);
      for (const [periods, amplitude, ratio] of layers) {
        const size = Math.round(periods);
        const sx = Math.round(size / ratio);
        const g = Float32Array.from({length: sx * size}, () => 2*random()-1);
        for (let y=0; y<n; ++y) {
          const t = y*size/n, row = Math.floor(t), b = t-row;
          const by = b*b*(3-2*b);
          for (let x=0; x<n; ++x) {
            const s = x*sx/n, col = Math.floor(s), a = s-col;
            const ax = a*a*(3-2*a), next = (col+1)%sx;
            const i = row*sx, j = (row+1)%size*sx;
            const low = (1-ax)*g[i+col] + ax*g[i+next];
            const high = (1-ax)*g[j+col] + ax*g[j+next];
            h[y*n+x] += amplitude*((1-by)*low + by*high);
          }
        }
      }
      return h;
    }
    function slopes(h) {
      const d = new Float32Array(n*n*2);
      let ax=0, ay=0;
      for (let i=0; i<n*n; i++) {
        const x=i%n, row=i-x;
        const dx = h[row+(x+n-1)%n] - h[row+(x+1)%n];
        const dy = h[(i+n*n-n)%(n*n)] - h[(i+n)%(n*n)];
        d[i*2]=dx; d[i*2+1]=dy; ax+=dx*dx; ay+=dy*dy;
      }
      for (let i=0; i<n*n; i++) {
        d[2*i] *= n / Math.sqrt(ax);
        d[2*i+1] *= n / Math.sqrt(ay);
      }
      return d;
    }
    const drift = slopes(field([[11,1.4,1.4],[25,0.65,1.7],[52,0.18,1.6],[108,0.036,1.4],[212,0.009,1]]));
    const lens = slopes(field([[16,1,1.15],[40,0.15,1.2]]));
    const light = new Float32Array(n*n);
    for (let i=0; i<n*n; i++) {
      const a = i%n + n + lens[2*i]*n*0.01025;
      const b = Math.floor(i/n) + n + lens[2*i+1]*n*0.01025;
      const x=Math.floor(a), y=Math.floor(b);
      for (let v=0; v<=1; v++) for (let u=0; u<=1; u++) {
        light[(y+v)%n*n+(x+u)%n] += (1-Math.abs(a-x-u))*(1-Math.abs(b-y-v));
      }
    }
    const rgba = new Uint8ClampedArray(n*n*4);
    for (let i=0; i<n*n; i++) {
      rgba[4*i] = 127.5 + 45*drift[2*i];
      rgba[4*i+1] = 127.5 + 45*drift[2*i+1];
      rgba[4*i+2] = 49*light[i];
      rgba[4*i+3] = 255;
    }
    return new Uint8Array(rgba.buffer);
  }

  // GLSL ES 3.00. Paste this chunk after the precision declaration.
  const glsl = `
uniform sampler2D noiseMap;
uniform float clock, drift;
uniform int countDrops;
uniform vec4 drops[8];
uniform vec4 wake;
uniform vec2 wakeDir;

float fresnelDielectric(float c,float eta){
 c=clamp(abs(c),.00001,1.);
 float k=1.-eta*eta*(1.-c*c);
 if(k<=0.)return 1.;
 float ct=sqrt(k),rs=(eta*c-ct)/(eta*c+ct),rp=(c-eta*ct)/(c+eta*ct);
 return (rs*rs+rp*rp)*.5;
}
 float waveHeight(vec2 x,float t){
  return .0055*sin(dot(x,vec2(2.41,3.84))+t*.96)+.0035*cos(dot(x,vec2(-5.25,4.68))-t*1.48);
 }
 vec3 attenuation(float path){
  return exp(-vec3(.798,.207,.242)*max(0.,path));
 }
float surfaceHeight(vec2 q, vec3 eye, vec3 V) {
  float h=drift*waveHeight(q,clock)*min(1.,abs(eye.y)*4.)*smoothstep(.014,.20,abs(V.y));
  if(abs(V.y)>.075) {
    for(int i=0;i<countDrops;i++){
     float life=drops[i].z;if(life>1.42||drops[i].w<.095)continue;
     float energy=drops[i].w;
     float r=length(q-drops[i].xy);
     float offset=r-1.54*life;
     float front=exp(-offset*offset*14.-life*2.12);
     h+=.063*energy*front*sin(offset*16.)*smoothstep(.10,.48,abs(V.y))*min(1.,abs(eye.y)*6.);
    }
  }
  return h;
}

// Return a surface normal and write foam coverage and wake shadow separately.
vec3 surfaceNormal(vec2 xz,float range,out float froth,out float shadow) {
  float sec=clock;
  froth=0.;
  shadow=0.;
   vec2 w1=texture(noiseMap,xz*.117+vec2(.012,-.008)*sec).rg-.5;
   vec2 w2=texture(noiseMap,xz.yx*.19+vec2(-.008,.014)*sec).gr-.5;
   vec2 w3=texture(noiseMap,xz*.47+vec2(.018,.011)*sec).rg-.5;
   vec2 slope=(w1*.057+w2*.049+w3*.024)*(.98-.53*smoothstep(8.,35.,range));
   slope+=vec2(.0028,.0046)*cos(dot(xz,vec2(2.41,3.84))+sec*.96);
   slope+=vec2(.0042,-.0037)*sin(dot(xz,vec2(-5.25,4.68))-sec*1.48);
  slope*=drift;
    for(int i=0;i<countDrops;i++){
     float age=drops[i].z;
     vec2 delta=xz-drops[i].xy;float r=length(delta),offset=r-age*1.54;
     float force=drops[i].w;
     if(offset>1.19||offset< -1.65)continue;
     float front=exp(-offset*offset*8.-age*1.59);
     float waves=cos(18.*offset)*front+.41*cos(32.*(r-age*1.06))*exp(-age*2.8-5.*pow(abs(r-age*1.06),2.));
     slope+=delta/(.001+r)*waves*force*.94;
     if(force>.046&&r<2.4&&age<1.65&&r<.93+age*1.82){
      float envelope=exp(-max(0.,r-.145-age*1.82)*7.-age*2.12-r*.38);
      vec2 n=texture(noiseMap,delta*.93+age*.027).rg-.5;
      slope+=n*force*2.52*envelope;
      if(force<.11){
       froth+=dot(n,n)*force*1.27*envelope;
       continue;
      }
      vec2 foamUV=(delta+n*.083)/(.21+age*.38);
      vec3 foam=texture(noiseMap,foamUV).rgb;
      vec3 speck=texture(noiseMap,foamUV.yx*2.26+sec*.09).rgb;
      float lace=.27*foam.b+.19*speck.b+.95*abs(foam.r-.5)+.56*abs(speck.g-.5);
      float patchiness=smoothstep(.08,.53,n.x-n.y+.22);
      float crest=exp(-pow(abs(r-age*1.73-.13)*7.,2.));
      froth+=smoothstep(.145,.45,lace)*force*(.74+crest*1.55)*envelope*(.17+.98*patchiness);
     }
    }
  vec2 p=xz;
 if(wake.w>0.){
  vec2 rel=p-wake.xy;
  float along=-dot(rel,wakeDir);
  float across=dot(rel,vec2(wakeDir.y,-wakeDir.x));
  if(along>-.51&&along<6.5&&abs(across)<3.){
   // A displacement front and two oblique trains, left by the last swimmer.
   float a=abs(across);
   float v=max(0.,along);
   float b=a-(.215+.36*v);
   float envelope=exp(-1.42*abs(b)-.44*v)*smoothstep(-.41,.16,along);
   float crest=exp(-24.*b*b-.38*v);
   float jitter=texture(noiseMap,p*.53+clock*.037).r-.5;
   float q=(b+.052*jitter)*25.;
   float trace=(cos(q)+.28*cos(q*1.92))*.16*envelope;
   vec2 n=normalize(vec2(wakeDir.y,-wakeDir.x)*sign(across)+.38*wakeDir);
   slope+=n*trace*wake.w;
   float head=exp(-12.*(pow(abs(along+.052),2.)+across*across));
   float r=length(rel);
   slope+=wake.w*rel/max(.04,r)*head*.23;
   float cap=clamp(1.+(range-4.)*.023,1.,1.3);
   froth+=wake.w*cap*(.28*crest*sqrt(envelope)*(.9+.68*sin(q))+.41*head)*(.93+jitter*1.51);
   shadow+=.37*wake.w*head;
  }
 }
  return normalize(vec3(slope.x,1.,slope.y));
}
`;

  const api = Object.freeze({ WaterField, makeTexture, glsl, MAX_DROPS });
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PoolWater = api;
})(globalThis);

// Example environment for Poolrooms Water. Swap this file for your own scene.
(function (root) {
  "use strict";
  const library = typeof module === "object" && module.exports ? require("./water.js") : root.PoolWater;
  const vertex = `#version 300 es
void main() {
  vec2 corner=vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position=vec4(corner*2.-1.,0.,1.);
}`;
  const fragment = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 size;
uniform vec3 eye, target;
uniform float depth, clarity;
uniform int diagnostic;
out vec4 pixel;
` + library.glsl + `
const vec3 volume=vec3(.0012,.013,.016);
const float ior=1.333;
const vec2 basin=vec2(3.6,8.1);

float hash21(vec2 p) {
  return fract(52.982*fract(dot(p,vec2(.0671,.005837))));
}
float grid(vec2 uv,float spread) {
  vec2 v=uv/.18, e=abs(fract(v+.5)-.5);
  float fw=max(.001,spread/.18);
  vec2 j=clamp((.012+.5*fw-e)/fw, vec2(0.), vec2(min(1.,.024/fw)));
  return (1.-.68*max(j.x,j.y))*(.88+.12*hash21(floor(v)));
}
float caustics(vec2 q){
  float a=texture(noiseMap,q*.174+clock*vec2(.011,.003)).b;
  float b=texture(noiseMap,q.yx*.224-clock*vec2(.01,.005)).b;
  return a*.44+b*.25+1.8*a*b;
}
// Find the nearest exit plane from inside the room. This works for reflected
// and transmitted rays too, including grazing directions just below the water.
vec3 room(vec3 p, vec3 d, out float distanceToWall) {
  vec3 halfBox=vec3(basin.x,4.32,basin.y);
  vec3 wall=mix(-vec3(basin.x,depth,basin.y),halfBox,step(vec3(0.),d));
  vec3 l=abs(wall-p)/max(abs(d),vec3(.000001));
  float t=min(l.x,min(l.y,l.z));
  distanceToWall=t;
  vec3 h=p+d*t;
  vec2 side=basin-abs(h.xz);
  float width=(t+length(eye-p))*.88/size.y;
  float edge=min(side.x,side.y);
  vec3 tile=vec3(.68,.76,.75);
  if(t==l.y && d.y<0.){
    float shade=(1.-.42*exp(-edge*3.))*((.21+.54*exp(-h.x*h.x*.32))*(.62+.38*pow(abs(cos(h.z*.58)),2.)));
    float scatter=.68+1.38*caustics(h.xz);
    float border=1.-smoothstep(.071,.087,abs(abs(h.x)-2.43));
    border=max(border,1.-smoothstep(.041,.052,abs(edge-.135)));
    tile=mix(vec3(.30,.54,.53),vec3(.038,.135,.15),border);
    return tile*grid(h.xz,width/max(.18,abs(d.y)))*shade*scatter;
  }
  if(t==l.y){
    vec2 cell=vec2(abs(h.x)-1.24,abs(mod(h.z+2.7,5.4)-2.7)-2.04);
    float light=max(cell.x,cell.y);
    float trim=smoothstep(-.012,.012,light);
    float frame=1.-smoothstep(.15,.24,light);
    float edgeLight=1.-smoothstep(.08,.105,abs(edge-.32));
    return vec3(.76,.85,.92)*((1.-trim)*3.6+.045-.034*trim*frame+edgeLight*.52+.13*exp(-abs(light-.09)*4.));
  }
  bool longWall=l.x<l.z;
  float u=longWall ? h.z : h.x;
  float x=longWall ? mod(u+1.35,2.7)-1.35 : u;
  float ground=abs(h.y);
  float vertical=min(ground,4.32-h.y);
  float seam=min(max(side.x,side.y),vertical);
  float sunset=.050+.23*exp(-.70*abs(4.1-h.y))+.045*exp(-h.y*h.y);
  float arc=length(vec2(x,max(h.y-1.95,0.)))-.845;
  float arch=max(arc,.36-h.y);
  float rim=1.-smoothstep(.00,.035,abs(arch));
  float bay=1.-smoothstep(-.014,.014,arch);
  float corners=(1.-.55*exp(-max(seam,0.)*3.))*(1.-.28*exp(-max(side.x,side.y)*3.1));
  float light=.015+sunset*corners+.102*exp(-max(0.,arch)*7.);
  float inc=abs(longWall?d.x:d.z);
  float grout=grid(vec2(u,h.y),width/max(.13,inc));
  if(h.y<0.) {
    float stripe=1.-smoothstep(.065,.078,abs(h.y+.27));
    return mix(vec3(.34,.55,.55),vec3(.04,.14,.15),stripe)*grout*
      (.59+.45*caustics(vec2(u,h.y)))*(.92-.36*exp(-abs(h.y+depth)*3.));
  }
  float lap=exp(-abs(h.y-.04)*10.);
  float bounce=exp(-max(h.y,0.)*1.9)*caustics(vec2(u,h.y));
  vec3 face=tile*light*grout*(1.-.57*rim)*(1.-.56*lap)+vec3(.06,.17,.18)*bounce;
  face*=.64+.36*pow(abs(cos(u*1.164)),2.);
  float trim=1.-smoothstep(.035,.052,abs(h.y-3.72));
  float halo=exp(-abs(h.y-3.72)*7.);
  vec3 recess=vec3(.15,.24,.27)*(.23+.32*exp(1.5*arch)+.41*exp(-2.*(h.y-.36)));
  recess*=grid(vec2(x,h.y),width);
  recess+=vec3(.85,.96,1.)*(.14+1.38*smoothstep(-.22,-.04,arch))*
    (1.-smoothstep(.71,.84,abs(x)))*smoothstep(.42,2.65,h.y);
  return mix(face,recess,bay) + vec3(.73,.91,.99)*(1.15*trim+.18*halo);
}

vec3 tone(vec3 c) {
  c=max(vec3(0.),c-.0016);
  return c*(1.12*c+.182)/(c*(1.06*c+.783)+.154);
}
void main() {
  vec2 uv=(2.*gl_FragCoord.xy-size)/size.y;
  vec3 f=normalize(target-eye), r=normalize(cross(f,vec3(0.,1.,0.)));
  vec3 V=normalize(f+.566*(r*uv.x+cross(r,f)*uv.y));
  bool below=eye.y<0.;
  float side=below?-1.:1.;
  float roomT;
  vec3 color=room(eye,V,roomT);
  float t=abs(eye.y)/max(-V.y*side,.000001);
  if(t<roomT+.13 && V.y*side<-.00001) {
    vec2 q=eye.xz+t*V.xz;
    t=max(.001,(surfaceHeight(q,eye,V)-eye.y)/V.y);
  }
  if(t<roomT && V.y*side<-.00001) {
    vec3 hit=eye+t*V;
    float foam,shadow;
    vec3 N=side*surfaceNormal(hit.xz,t,foam,shadow);
    float eta=below?ior:1./ior;
    float fresnel=fresnelDielectric(dot(-V,N),eta);
    vec3 bounced=reflect(V,N);
    vec3 through=refract(V,N,eta);
    float path,mirrorPath;
    vec3 at=vec3(hit.x,0.,hit.z);
    vec3 reflected=room(at,bounced,mirrorPath);
    vec3 transmitted=room(at,through,path);
    if(below) {
      reflected=mix(volume,reflected,attenuation(mirrorPath*clarity*.65));
      color=mix(volume,mix(transmitted,reflected,fresnel),attenuation(t*clarity*.6));
    } else {
      vec3 wet=mix(volume,transmitted,attenuation(path*clarity));
      wet+=vec3(.0004,.0084,.0076)*(1.-exp(-path));
      color=mix(wet,reflected,fresnel)*(1.-clamp(shadow,0.,.9));
      color=mix(color,vec3(.61,.72,.70),clamp(foam,0.,.83));
    }
    if(diagnostic==1) color=vec3(.012,.051,.071)+vec3(.05,.56,.62)*length(N.xz)*3.+foam*.3;
    if(diagnostic==2) color=vec3(fresnel);
  } else if(below) {
    color=mix(volume,color,attenuation(roomT*clarity*.6));
  }
  float edge=1.-.22*dot(uv*.6,uv*.6);
  vec3 rgb=pow(tone(color*edge*.86),vec3(.454545));
  pixel=vec4(rgb+(hash21(gl_FragCoord.xy)-.5)/255.,1.);
}
`;
  const views = {
    surface: {eye:[0, 0.94, 5.8], target:[0, 0.0, 2.4]},
    basin: {eye:[0, 4, 2.8], target:[0, 0, 0.7]},
    submerged: {eye:[0, -0.65, 3.8], target:[0, 0.6, 1.8]}
  };

  // Inverse of the perspective map used by the full-screen shader.
  function pick(view, u, v, aspect) {
    const [x,y,z]=view.eye;
    const [dx,dy,dz]=view.target.map((n,i)=>n-view.eye[i]);
    const mag=Math.hypot(dx,dy,dz), h=Math.hypot(dx,dz);
    if (!(h>0 && aspect>0)) return null;
    const a=(u*2-1)*.566*aspect, b=(1-v*2)*.566;
    const vy=(dy+b*h)/mag;
    if (vy*y>=0 || Math.abs(vy)<1e-6) return null;
    const t=-y/vy;
    const px=x+t*((dx-b*dx*dy/h)/mag-a*dz/h);
    const pz=z+t*((dz-b*dz*dy/h)/mag+a*dx/h);
    return Math.abs(px)<3.6 && Math.abs(pz)<8.1 ? [px,pz] : null;
  }
  const api={vertex,fragment,views,pick};
  if (typeof module === "object" && module.exports) module.exports=api;
  else root.PoolRoom=api;
})(globalThis);

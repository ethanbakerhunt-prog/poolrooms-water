"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const canvas = $("pool");
  const message = $("problem");
  const gl = canvas.getContext("webgl2", {alpha:false, antialias:false, depth:false});
  if (!gl) {
    canvas.hidden=true;
    document.querySelector("footer").hidden=true;
    document.querySelector("main").classList.add("fallback");
    message.textContent = "This is a recorded preview. To interact with the water, open the demo in a browser with WebGL 2 and hardware acceleration enabled.";
    document.querySelectorAll("footer button").forEach(el => el.disabled=true);
    return;
  }
  const field = new PoolWater.WaterField();
  const cameras = document.querySelectorAll("[data-view]");
  const controls = ["drift","depth","clarity"];
  const prefersStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let view=PoolRoom.views.surface, paused=prefersStill, autoWake=null, dragging=null;
  let last=performance.now(), frame=0, uniforms;
  function init() {
    const program=gl.createProgram();
    for (const [type,source] of [[gl.VERTEX_SHADER,PoolRoom.vertex],[gl.FRAGMENT_SHADER,PoolRoom.fragment]]) {
      const shader=gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const keys=["size","clock","eye","target","drift","depth","clarity","diagnostic","countDrops","drops[0]","wake","wakeDir","noiseMap"];
    uniforms=Object.fromEntries(keys.map(key=>[key,gl.getUniformLocation(program,key)]));
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,PoolWater.makeTexture());
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(uniforms.noiseMap,0);
    message.textContent="";
    requestDraw();
  }
  function start() {
    try {init();}
    catch(err) {
      message.textContent="Unable to draw the pool. Please include your browser and graphics device in a GitHub issue.";
      console.error(err);
    }
  }
  function requestDraw() {
    if (!frame && !gl.isContextLost() && !document.hidden) frame=requestAnimationFrame(draw);
  }
  function draw(now) {
    frame=0;
    const dt=Math.min(.10,Math.max(0,(now-last)/1000));
    last=now;
    if (!paused) {
      field.advance(dt);
      if (autoWake !== null) {
        const t=field.time-autoWake.start;
        if (t<3.7) field.setWake(-3.05+t*1.65,autoWake.z+.45-t*.24,1.65,-.24,.98);
        else { field.addDrop(3.05,autoWake.z-.44,.49); autoWake=null; }
      }
    }
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const scale=Math.min(devicePixelRatio || 1,Math.sqrt(1900000/Math.max(w*h,1)),gl.getParameter(gl.MAX_TEXTURE_SIZE)/Math.max(1,w,h));
    const sx=Math.max(1,Math.round(w*scale)),sy=Math.max(1,Math.round(h*scale));
    if (canvas.width!==sx || canvas.height!==sy) {canvas.width=sx;canvas.height=sy;}
    gl.viewport(0,0,sx,sy);
    const u=uniforms;
    gl.uniform2f(u.size,sx,sy);
    gl.uniform3fv(u.eye,view.eye);
    gl.uniform3fv(u.target,view.target);
    gl.uniform1f(u.clock,field.time);
    for (const k of controls) gl.uniform1f(u[k],Number($(k).value));
    gl.uniform1i(u.diagnostic,Number($("diagnostic").value));
    gl.uniform1i(u.countDrops,field.count);
    gl.uniform4fv(u["drops[0]"],field.drops);
    const [x,z,dx,dz,power]=field.wake;
    gl.uniform4f(u.wake,x,z,0,power);
    gl.uniform2f(u.wakeDir,dx,dz);
    gl.drawArrays(gl.TRIANGLES,0,3);
    if (!paused) requestDraw();
  }
  function selectCamera(key) {
    view=PoolRoom.views[key];
    for (const button of cameras) button.setAttribute("aria-pressed",String(key===button.dataset.view));
    $("hint").textContent=key==="submerged" ? "Tap the surface overhead or press Drop." : "Tap the water for ripples. Drag to leave a wake.";
    requestDraw();
  }
  function setPause(state) {
    paused=state;
    last=performance.now();
    $("pause").textContent=paused?"Resume":"Pause";
    requestDraw();
  }
  function centreDrop() {
    const p=PoolRoom.pick(view,.5,.5,canvas.clientWidth/canvas.clientHeight);
    field.addDrop(...(p||[0,view.target[2]]),.78);
    setPause(false);
  }
  function refresh() {
    for (const id of controls) $(id+"Out").textContent=Number($(id).value).toFixed(2)+(id==="depth"?" m":"×");
    requestDraw();
  }
  function point(e) {
    const rect=canvas.getBoundingClientRect();
    return PoolRoom.pick(view,(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height,rect.width/rect.height);
  }
  canvas.addEventListener("pointerdown",e=>{
    if (!e.isPrimary || e.button!==0) return;
    if ($("settings").open) { $("settings").open=false;return; }
    const p=point(e);
    if (!p) { $("hint").textContent="Aim at the water or press Drop."; return; }
    selectCamera(Object.keys(PoolRoom.views).find(k=>PoolRoom.views[k]===view));
    canvas.setPointerCapture(e.pointerId);
    dragging=p;
    autoWake=null;
    field.addDrop(...p,.64);
    setPause(false);
  });
  canvas.addEventListener("pointermove",e=>{
    if (!dragging || !e.isPrimary) return;
    const p=point(e);
    if (!p) return;
    const dx=p[0]-dragging[0],dz=p[1]-dragging[1];
    if (Math.hypot(dx,dz)<.036) return;
    field.setWake(...p,dx,dz,.95);
    dragging=p;
  });
  canvas.addEventListener("lostpointercapture",()=>{dragging=null;});
  for (const button of cameras) button.onclick=()=>selectCamera(button.dataset.view);
  $("splash").onclick=centreDrop;
  $("wake").onclick=()=>{autoWake={start:field.time,z:view.target[2]};setPause(false);};
  $("pause").onclick=()=>setPause(!paused);
  $("reset").onclick=()=>{
    for(const id of controls) $(id).value=$(id).defaultValue;
    $("diagnostic").value="0";
    $("settings").open=false;
    field.clear(); autoWake=null;
    selectCamera("surface");refresh();setPause(prefersStill);
  };
  for (const id of [...controls,"diagnostic"]) $(id).oninput=refresh;
  window.addEventListener("resize",requestDraw);
  document.addEventListener("keydown",e=>{if(e.key==="Escape")$("settings").open=false;});
  document.addEventListener("visibilitychange",()=>{
    if (document.hidden) {cancelAnimationFrame(frame);frame=0;}
    else {last=performance.now();requestDraw();}
  });
  canvas.addEventListener("webglcontextlost",e=>{
    e.preventDefault();cancelAnimationFrame(frame);frame=0;
    message.textContent="Graphics paused. Waiting for WebGL to reconnect…";
  });
  canvas.addEventListener("webglcontextrestored",start);
  start();refresh();setPause(paused);
  if (!paused) field.addDrop(0,2.4,.6);
})();

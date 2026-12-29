// Run with node --test test.cjs. No package installation required.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { WaterField, makeTexture, glsl, MAX_DROPS } = require("./water.js");
const { pick, views, fragment } = require("./room.js");

const close = (a,b) => assert.ok(Math.abs(a-b)<1e-5, a+" differs from "+b);

test("Each impulse packs X, Z, age in seconds and clamped energy", () => {
  const field = new WaterField();
  field.addDrop(-2, 3, 4);
  field.advance(0.25);
  assert.deepEqual([...field.drops.slice(0,4)], [-2,3,0.25,1]);
  field.addDrop(1,0,0);
  assert.equal(field.count,1);
});

test("At capacity the newest impulse replaces the oldest", () => {
  const f = new WaterField();
  for (let i=0; i<=MAX_DROPS; i++) f.addDrop(i,1);
  assert.equal(f.count,MAX_DROPS);
  assert.equal(f.drops[0],1);
  assert.equal(f.drops.at(-4),MAX_DROPS);
});

test("A small wave expires sooner even behind a larger one in the queue", () => {
  const f = new WaterField();
  f.addDrop(1,2,0.62); f.addDrop(0,0,0.09);
  f.advance(1.83);
  assert.equal(f.count,1);
  assert.equal(f.drops[0],1);
  f.advance(0.8);
  assert.equal(f.count,0);
});

test("An expired impulse cannot evict an active one on the next input", () => {
  const f = new WaterField();
  f.addDrop(7,0,1);
  for(let i=0; i<7; i++) f.addDrop(i,0,0.07);
  f.advance(2); f.addDrop(8,0,1);
  assert.equal(f.count,2);
  assert.equal(f.drops[0],7);
});

test("A wake is normalized, expires smoothly and is independent of time step", () => {
  const a = new WaterField(), b = new WaterField();
  for(const f of [a,b]) f.setWake(2,1,3,4);
  close(a.wake[2],0.6); close(a.wake[3],0.8);
  a.advance(0.5);
  for(let i=0; i<30; i++) b.advance(1/60);
  close(a.wake[4],b.wake[4]);
  assert.ok(a.wake[4]>0 && a.wake[4]<0.85);
  b.advance(3);
  assert.equal(b.wake[4],0);
});

test("Zero direction silences a wake and reset clears all sources", () => {
  const f = new WaterField();
  f.addDrop(0,0); f.setWake(0,0,0,0);
  assert.equal(f.wake[4],0);
  f.setWake(0,0,1,0); f.advance(.2); f.clear();
  assert.equal(f.wake[4]+f.time+f.count,0);
  assert.ok(f.drops.every(x=>x===0));
});

test("Bad data cannot poison later frames", () => {
  const f = new WaterField();
  assert.throws(()=>f.addDrop(NaN,0),TypeError);
  assert.throws(()=>f.advance(-.1),RangeError);
  assert.throws(()=>f.setWake(1,1,Infinity,1),TypeError);
  assert.throws(()=>makeTexture(32),RangeError);
  assert.equal(f.time+f.count,0);
});

test("All three cameras pick the expected centre in portrait and landscape", () => {
  for(const aspect of [.55,1,1.9]) {
    for(const [name,z] of Object.entries({surface:2.4,basin:0.7,submerged:2.76})) {
      const p=pick(views[name],0.5,0.5,aspect);
      close(p[0],0);close(p[1],z);
      const q=pick(views[name],0.6,0.5,aspect);
      assert.ok(q[0]>p[0]);
    }
  }
});

test("Picking rejects a ceiling, a floor or a side wall", () => {
  assert.equal(pick(views.surface,.5,0,1),null);
  assert.equal(pick(views.submerged,.5,1,1),null);
  assert.equal(pick(views.basin,0,.5,2.4),null);
});

test("The generated map is deterministic and has three varying channels", () => {
  const a=makeTexture(128);
  assert.deepEqual(a,makeTexture(128));
  assert.equal(a.length,128*128*4);
  for (const index of [0,1,2]) assert.ok(new Set(a.filter((v,i)=>i%4===index)).size>100);
  assert.ok(a.filter((v,i)=>i%4===3).every(v=>v===255));
});

test("The demo includes the reusable shader and loads locally", () => {
  assert.equal(fragment.includes(glsl),true);
  assert.equal(glsl.includes("uniform vec4 drops["+MAX_DROPS+"];"),true);
  const html=fs.readFileSync(path.join(__dirname,"index.html"),"utf8");
  const scripts=Array.from(html.matchAll(/<script src="(.*?)"/g),m=>m[1]);
  assert.deepEqual(scripts,["water.js","room.js","app.js"]);
  for(const f of scripts) assert.ok(fs.existsSync(path.join(__dirname,f)));
});

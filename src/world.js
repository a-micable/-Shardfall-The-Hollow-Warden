import * as THREE from 'three';
import { G, mat, glow, shadowAll, rand, v3, distXZ, TOTAL_SHARDS, SHARDS_FOR_GATE } from './state.js';
import { addCyl, addBox } from './physics.js';
import { burst, ringBurst, popText, shake, flash } from './fx.js';
import { sfx } from './audio.js';

export const uniforms = { uTime: { value: 0 } };
const HORIZON = new THREE.Color(0xffc9a0), ZENITH = new THREE.Color(0x3b6fd1);

// ---------- Environment ----------
function buildSky(scene) {
  const geo = new THREE.SphereGeometry(900, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: ZENITH }, hor: { value: HORIZON }, sunDir: { value: new THREE.Vector3(0.55, 0.32, -0.77).normalize() } },
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; varying vec3 vP;
      void main(){ float h = clamp(vP.y*1.6+0.08,0.0,1.0); vec3 c = mix(hor, top, pow(h,0.7));
        float below = clamp(-vP.y*3.0,0.0,1.0); c = mix(c, vec3(1.0,0.86,0.78), below*0.6);
        float s = max(dot(vP, sunDir),0.0); c += vec3(1.0,0.75,0.45)*pow(s,8.0)*0.45 + vec3(1.0,0.95,0.85)*pow(s,600.0)*6.0;
        gl_FragColor = vec4(c,1.0); }`,
  });
  scene.add(new THREE.Mesh(geo, m));

  // cloud sea
  const cg = new THREE.PlaneGeometry(1800, 1800, 1, 1); cg.rotateX(-Math.PI / 2);
  const cm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: uniforms.uTime, hor: { value: HORIZON } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uTime; uniform vec3 hor; varying vec3 vW;
      float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<5;i++){ v+=a*n2(p); p*=2.03; a*=0.5; } return v; }
      void main(){ vec2 uv = vW.xz*0.012 + vec2(uTime*0.006, uTime*0.003);
        float n = fbm(uv) * 0.7 + fbm(uv*3.1 - uTime*0.01)*0.3;
        vec3 c = mix(vec3(0.93,0.78,0.80), vec3(1.0,0.97,0.93), smoothstep(0.35,0.75,n));
        float d = length(vW.xz - cameraPosition.xz);
        c = mix(c, hor, smoothstep(150.0, 800.0, d)*0.85);
        gl_FragColor = vec4(c, 0.97); }`,
  });
  const cloud = new THREE.Mesh(cg, cm); cloud.position.y = -32; scene.add(cloud);
  G.cloudSea = cloud;

  // puffy clouds
  const puffMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, emissive: 0xffe6d6, emissiveIntensity: 0.25 });
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  G.puffs = [];
  for (let i = 0; i < 26; i++) {
    const grp = new THREE.Group();
    const n = 4 + Math.floor(Math.random() * 5);
    for (let j = 0; j < n; j++) {
      const p = new THREE.Mesh(puffGeo, puffMat);
      const s = rand(5, 12); p.scale.set(s, s * 0.65, s);
      p.position.set(rand(-14, 14), rand(-2, 3), rand(-6, 6));
      grp.add(p);
    }
    const a = rand(0, Math.PI * 2), rr = rand(170, 380);
    grp.position.set(Math.cos(a) * rr, rand(-25, 45), Math.sin(a) * rr);
    grp.userData.speed = rand(0.5, 1.5);
    scene.add(grp); G.puffs.push(grp);
  }
  // distant islands
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rand(-0.2, 0.2), rr = rand(320, 480);
    const isl = islandMesh(rand(18, 40), 0x8fb27a, 0x9a7d8a, 0x6b5a73, 1.6);
    isl.position.set(Math.cos(a) * rr, rand(-10, 60), Math.sin(a) * rr);
    scene.add(isl);
    for (let k = 0; k < 6; k++) {
      const t = tree(0x7aa86a); t.scale.setScalar(rand(2, 4));
      const ta = rand(0, Math.PI * 2), tr = rand(0, 15);
      t.position.set(isl.position.x + Math.cos(ta) * tr, isl.position.y, isl.position.z + Math.sin(ta) * tr); scene.add(t);
    }
  }
}

function buildLights(scene) {
  const hemi = new THREE.HemisphereLight(0xcfe3ff, 0xd9a68c, 1.15); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2c0, 2.6);
  sun.position.set(40, 60, -55); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = sun.shadow.camera; s.left = -45; s.right = 45; s.top = 45; s.bottom = -45; s.near = 1; s.far = 220;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
  scene.add(sun); scene.add(sun.target);
  G.sun = sun;
  scene.fog = new THREE.Fog(HORIZON.clone().lerp(new THREE.Color(0xd8c4d8), 0.3), 90, 420);
}

// ---------- Geometry helpers ----------
function jitter(geo, amt, keepTop = true) {
  const pos = geo.attributes.position; const map = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (keepTop && y > geo.userData.topY - 0.01) continue;
    const k = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
    if (!map.has(k)) map.set(k, [rand(-amt, amt), rand(-amt, amt) * 0.6, rand(-amt, amt)]);
    const j = map.get(k); pos.setXYZ(i, x + j[0], y + j[1], z + j[2]);
  }
  geo.computeVertexNormals();
}

function islandMesh(r, grassC, rockC, darkC, depthMul = 1.3) {
  const g = new THREE.Group();
  const seg = Math.max(10, Math.min(36, Math.round(r * 1.6)));
  const top = new THREE.CylinderGeometry(r, r * 0.96, 1.4, seg, 1);
  const tm = new THREE.Mesh(top, [mat(rockC), mat(grassC), mat(darkC)]);
  tm.position.y = -0.7; g.add(tm);
  const h = r * depthMul + 2;
  const cone = new THREE.ConeGeometry(r * 0.96, h, seg, 4);
  cone.rotateX(Math.PI); cone.userData.topY = h / 2;
  jitter(cone, Math.min(1.6, r * 0.12));
  const cm = new THREE.Mesh(cone, mat(darkC)); cm.position.y = -1.4 - h / 2; g.add(cm);
  // grass lip
  const lip = new THREE.Mesh(new THREE.TorusGeometry(r * 0.99, 0.28, 4, seg), mat(grassC));
  lip.rotation.x = Math.PI / 2; lip.position.y = -0.12; g.add(lip);
  return shadowAll(g, true, true);
}

export function tree(c = 0x6fa860, trunkC = 0x7a5844) {
  const t = new THREE.Group();
  const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 2.2, 6), mat(trunkC)); tr.position.y = 1.1; t.add(tr);
  const fg = new THREE.IcosahedronGeometry(1, 0);
  [[0, 2.6, 0, 1.6], [0.5, 3.4, 0.2, 1.15], [-0.4, 3.9, -0.2, 0.9]].forEach(([x, y, z, s]) => {
    const f = new THREE.Mesh(fg, mat(c)); f.position.set(x, y, z); f.scale.setScalar(s); f.rotation.set(rand(0, 3), rand(0, 3), 0); t.add(f);
  });
  return shadowAll(t, true, false);
}

function rock(s, c = 0x8d7e8e) {
  const g = new THREE.DodecahedronGeometry(s, 0); g.userData.topY = 999; jitter(g, s * 0.25, false);
  const m = new THREE.Mesh(g, mat(c)); m.castShadow = true; m.receiveShadow = true; return m;
}

// ---------- Grass (instanced with wind shader) ----------
const grassSpots = [];
function scatterGrass(x, y, z, r, n, color) { grassSpots.push({ x, y, z, r, n, color }); }
function buildGrass(scene) {
  const blade = new THREE.ConeGeometry(0.06, 0.45, 3, 1); blade.translate(0, 0.225, 0);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      float w = sin(uTime*2.2 + ip.x*0.35 + ip.z*0.27)*0.5 + sin(uTime*3.7 + ip.x*0.9)*0.2;
      transformed.x += w * position.y * 0.45; transformed.z += w * position.y * 0.25;`);
  };
  const total = grassSpots.reduce((s, g) => s + g.n, 0);
  const im = new THREE.InstancedMesh(blade, m, total);
  const d = new THREE.Object3D(), c = new THREE.Color(); let k = 0;
  for (const s of grassSpots) {
    for (let i = 0; i < s.n; i++) {
      const a = rand(0, Math.PI * 2), rr = Math.sqrt(Math.random()) * s.r;
      d.position.set(s.x + Math.cos(a) * rr, s.y, s.z + Math.sin(a) * rr);
      d.rotation.set(rand(-0.2, 0.2), rand(0, 6.3), rand(-0.2, 0.2));
      d.scale.set(1, rand(0.6, 1.3), 1); d.updateMatrix();
      im.setMatrixAt(k, d.matrix); im.setColorAt(k, c.set(s.color).offsetHSL(rand(-0.03, 0.03), 0, rand(-0.08, 0.1))); k++;
    }
  }
  im.receiveShadow = true;
  scene.add(im);
}

// ---------- Level pieces ----------
const THEMES = {
  hub: [0x8cc46a, 0xb59a7f, 0x6e5a6e],
  grove: [0x6fae5a, 0x9b7a62, 0x5c4a5e],
  ruins: [0xc8b98a, 0xb8a58a, 0x7a6478],
  stone: [0x9db86f, 0xa89484, 0x665770],
  arena: [0x5c5466, 0x4b4352, 0x2e2836],
  sky: [0xa8d47a, 0xc2a88c, 0x7a6684],
};
function island(x, y, z, r, theme = 'hub', opts = {}) {
  const [gC, rC, dC] = THEMES[theme];
  const m = islandMesh(r, gC, rC, dC, opts.depth ?? 1.3); m.position.set(x, y, z); G.scene.add(m);
  const c = addCyl(x, y, z, r * 0.985, 3);
  if (opts.grass !== false && theme !== 'arena') scatterGrass(x, y, z, r * 0.92, Math.round(r * r * (opts.grassDensity ?? 1.6)), gC);
  c.mesh = m; c.theme = theme;
  return c;
}

function box(x, top, z, w, h, d, color, opts = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), opts.material || mat(color));
  m.position.set(x, top - h / 2, z); m.castShadow = true; m.receiveShadow = true; G.scene.add(m);
  const c = opts.noCollide ? null : addBox(x, top, z, w / 2, d / 2, h, opts.col || {});
  if (c) c.mesh = m;
  return { mesh: m, col: c };
}

function pillar(x, y, z, r, h, color = 0xb8a58a, broken = false) {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r * 0.9, h, 10), mat(color)); shaft.position.y = h / 2; g.add(shaft);
  const base = new THREE.Mesh(new THREE.BoxGeometry(r * 2.3, 0.5, r * 2.3), mat(color)); base.position.y = 0.25; g.add(base);
  if (!broken) { const cap = new THREE.Mesh(new THREE.BoxGeometry(r * 2.3, 0.5, r * 2.3), mat(color)); cap.position.y = h - 0.25; g.add(cap); }
  else { shaft.rotation.z = 0.02; }
  g.position.set(x, y, z); shadowAll(g); G.scene.add(g);
  const c = addCyl(x, y + h, z, r * 1.0, h); c.mesh = g;
  return c;
}

// --- Moving platform
function mover(a, b, size, period, color = 0xd6c7a8, opts = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat(color));
  const trim = new THREE.Mesh(new THREE.BoxGeometry(size[0] + 0.1, 0.12, size[2] + 0.1), glow(opts.glow ?? 0x7fe0ff, 1.6));
  trim.position.y = -size[1] / 2 + 0.06; m.add(trim);
  m.castShadow = true; m.receiveShadow = true; G.scene.add(m);
  const c = addBox(a.x, a.y, a.z, size[0] / 2, size[2] / 2, size[1]);
  const phase = opts.phase ?? 0;
  const obj = {
    update(t) {
      const k = 0.5 - 0.5 * Math.cos((t / period) * Math.PI * 2 + phase);
      const nx = a.x + (b.x - a.x) * k, ny = a.y + (b.y - a.y) * k, nz = a.z + (b.z - a.z) * k;
      c.dx = nx - c.x; c.dy = ny - c.top; c.dz = nz - c.z;
      c.x = nx; c.top = ny; c.bottom = ny - size[1]; c.z = nz;
      m.position.set(nx, ny - size[1] / 2, nz);
    },
  };
  obj.update(0); c.dx = c.dy = c.dz = 0;
  G.movers.push(obj); c.moving = true;
  return c;
}

// --- Crumbling block
function crumble(x, top, z, s) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(s, 0.8, s), mat(0xc9a27a));
  const cracks = new THREE.Mesh(new THREE.BoxGeometry(s * 1.01, 0.1, s * 1.01), mat(0x8a6447)); cracks.position.y = 0.36; m.add(cracks);
  m.position.set(x, top - 0.4, z); m.castShadow = m.receiveShadow = true; G.scene.add(m);
  const c = addBox(x, top, z, s / 2, s / 2, 0.8);
  const st = { t: 0, phase: 'idle', y: top };
  c.crumble = st; c.temporary = true;
  G.movers.push({
    update(t, dt) {
      if (st.phase === 'shaking') {
        st.t += dt; m.position.x = x + Math.sin(st.t * 60) * 0.06; m.position.z = z + Math.cos(st.t * 53) * 0.06;
        if (st.t > 0.65) { st.phase = 'falling'; st.t = 0; c.active = false; burst(m.position, { count: 10, color: 0xc9a27a, speed: 4, size: 0.2 }); }
      } else if (st.phase === 'falling') {
        st.t += dt; m.position.y -= dt * (6 + st.t * 25); m.rotation.x += dt * 1.5;
        if (st.t > 3.2) { st.phase = 'idle'; st.t = 0; c.active = true; m.position.set(x, top - 0.4, z); m.rotation.set(0, 0, 0); m.scale.setScalar(0.01); }
      } else if (m.scale.x < 1) { m.scale.setScalar(Math.min(1, m.scale.x + dt * 3)); }
    },
  });
  return c;
}

// --- Bounce pad
function pad(x, top, z, power = 26) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.4, 12), mat(0x5a4a6a)); base.position.y = 0.2; g.add(base);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xff5d8f, { emissive: 0xff2d6f, emissiveIntensity: 0.45 }));
  cap.scale.y = 0.55; cap.position.y = 0.4; g.add(cap);
  for (let i = 0; i < 5; i++) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 4), glow(0xfff3c4, 1.5)); const a = i / 5 * Math.PI * 2; d.position.set(Math.cos(a) * 0.7, 0.85, Math.sin(a) * 0.7); g.add(d); }
  g.position.set(x, top, z); shadowAll(g); G.scene.add(g);
  const c = addCyl(x, top + 0.75, z, 1.15, 0.75, { bounce: power });
  G.pads.push({ g, cap, c, squash: 0 });
  return c;
}

// --- Coins (instanced)
const coinList = [];
function coin(x, y, z) { coinList.push(v3(x, y, z)); }
function coinLine(a, b, n) { for (let i = 0; i < n; i++) { const t = n === 1 ? 0.5 : i / (n - 1); coin(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t); } }
function coinRing(x, y, z, r, n) { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; coin(x + Math.cos(a) * r, y, z + Math.sin(a) * r); } }
function coinArc(a, b, h, n) { for (let i = 0; i < n; i++) { const t = i / (n - 1); coin(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + Math.sin(t * Math.PI) * h, a.z + (b.z - a.z) * t); } }
let coinMesh;
function buildCoins(scene) {
  const geo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 16); geo.rotateX(Math.PI / 2);
  const m = new THREE.MeshStandardMaterial({ color: 0xffc83d, emissive: 0xff9a00, emissiveIntensity: 0.55, metalness: 0.8, roughness: 0.25 });
  coinMesh = new THREE.InstancedMesh(geo, m, coinList.length + 200);
  coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  coinMesh.castShadow = true;
  for (const p of coinList) G.coins.push({ p: p.clone(), base: p.clone(), taken: false, vel: null, dyn: false });
  coinMesh.count = 0;
  scene.add(coinMesh);
}
export function spawnCoins(pos, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(2, 5);
    G.coins.push({ p: pos.clone().add(v3(0, 0.8, 0)), base: null, taken: false, vel: v3(Math.cos(a) * s, rand(7, 11), Math.sin(a) * s), dyn: true, life: 12, delay: 0.35 });
  }
}

// --- Crates
function crate(x, y, z, contents = {}) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 1.3), mat(0xc58b4e));
  g.add(b);
  const bandM = mat(0x7a4f2c);
  for (const s of [-1, 1]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.18, 1.34), bandM); band.position.y = s * 0.5; g.add(band);
  }
  if (contents.heart) { const q = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), glow(0xff6b8a, 2)); q.position.y = 0.8; g.add(q); g.userData.mark = q; }
  g.position.set(x, y + 0.65, z); shadowAll(g); G.scene.add(g);
  const c = addBox(x, y + 1.3, z, 0.65, 0.65, 1.3);
  G.crates.push({ g, c, alive: true, contents, pos: v3(x, y + 0.65, z) });
}

// --- Shards
function shard(id, name, x, y, z, hidden = false) {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), new THREE.MeshStandardMaterial({ color: 0x9ff0ff, emissive: 0x4fd8ff, emissiveIntensity: 2.2, roughness: 0.15, metalness: 0.3, flatShading: true }));
  core.scale.y = 1.5; g.add(core);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.06, 6, 32), glow(0xffe58a, 2.5)); ring.rotation.x = Math.PI / 2; g.add(ring);
  const ring2 = ring.clone(); ring2.rotation.set(0.6, 0, 0.3); ring2.scale.setScalar(0.85); g.add(ring2);
  g.position.set(x, y + 1.6, z); G.scene.add(g);
  g.visible = !hidden;
  const s = { id, name, g, core, ring, ring2, pos: g.position, hidden, taken: false };
  G.shards.push(s); return s;
}
export function revealShard(id) {
  const s = G.shards.find((q) => q.id === id); if (!s || s.taken || !s.hidden) return;
  s.hidden = false; s.g.visible = true; s.g.scale.setScalar(0.01); s.reveal = 0;
  burst(s.pos, { count: 40, color: 0x8fe8ff, speed: 10, life: 1, size: 0.2 });
  sfx.perfect(); G.ui.banner('A Shard has appeared!', 'sub');
}

// --- Rescue bots
function bot(x, y, z, hint) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), mat(0xf4f6ff, { roughness: 0.35, flatShading: false }));
  body.position.y = 0.62; body.scale.y = 1.05; g.add(body);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.33, 14, 8, -1.1, 2.2, 0.9, 1.1), new THREE.MeshStandardMaterial({ color: 0x101830, roughness: 0.2, flatShading: false }));
  visor.position.set(0, 0.66, 0.1); g.add(visor);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.08, 2, 6), glow(0x6ff0ff, 3)); eye.position.set(s * 0.1, 0.7, 0.4); g.add(eye);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.3, 6), mat(0xd8dcef)); leg.position.set(s * 0.15, 0.15, 0); g.add(leg);
  }
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.28, 2, 6), mat(0xf4f6ff)); arm.position.set(0.45, 0.75, 0); arm.rotation.z = -2.4; g.add(arm);
  const ant = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), glow(0xff5d8f, 3)); ant.position.y = 1.18; g.add(ant);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.2), mat(0xaaaaaa)); stem.position.y = 1.07; g.add(stem);
  g.position.set(x, y, z); shadowAll(g, true, false); G.scene.add(g);
  G.bots.push({ g, arm, pos: g.position, rescued: false, t: rand(0, 5), hint, phase: 'wait', home: null });
}

// --- Shrines (checkpoints)
function shrine(id, name, x, y, z) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.7, 0.6, 8), mat(0x8a7f8f)); base.position.y = 0.3; g.add(base);
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 1.2, 8), mat(0xa89aa8)); ped.position.y = 1.2; g.add(ped);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.4, 0.25), mat(0x9a8c9a)); p.position.set(Math.cos(a) * 1.25, 1.2, Math.sin(a) * 1.25); p.rotation.y = -a; g.add(p);
  }
  const cm = new THREE.MeshStandardMaterial({ color: 0x8a8090, emissive: 0xff9a3c, emissiveIntensity: 0.1, flatShading: true, roughness: 0.3 });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), cm); crystal.position.y = 2.6; crystal.scale.y = 1.6; g.add(crystal);
  g.position.set(x, y, z); shadowAll(g); G.scene.add(g);
  addCyl(x, y + 0.6, z, 1.6, 0.6);
  const s = { id, name, g, crystal, cm, pos: v3(x, y + 0.6, z), lit: false };
  G.shrines.push(s); return s;
}

function sign(x, y, z, text, r = 4) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.4, 6), mat(0x7a5844)); post.position.y = 0.7; g.add(post);
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.12), mat(0xd8b88a)); board.position.y = 1.45; g.add(board);
  const gem = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 4), glow(0x7fe0ff, 3)); gem.position.set(0, 1.45, 0.08); g.add(gem);
  g.position.set(x, y, z); g.rotation.y = rand(-0.4, 0.4); shadowAll(g); G.scene.add(g);
  G.triggers.push({ kind: 'sign', pos: v3(x, y, z), r, text });
}

// --- Spinning disc + sweeper
function spinner(x, y, z, r, speed) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, 1.2, 40), [mat(0x8c7aa0), mat(0xe8dcc8), mat(0x6a5a7a)]);
  disc.position.y = -0.6; g.add(disc);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; const t = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, r * 0.9), mat(i % 2 ? 0xd6c3a8 : 0xc4a6d8)); t.position.set(Math.cos(a) * r * 0.5, 0.01, Math.sin(a) * r * 0.5); t.rotation.y = -a + Math.PI / 2; g.add(t); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 1.6, 12), mat(0x5a4a6a)); hub.position.y = 0.8; g.add(hub);
  const arm = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(r * 0.95, 0.55, 0.55), mat(0xff5d6f, { emissive: 0xff1d3f, emissiveIntensity: 0.5 }));
  bar.position.set(r * 0.475 + 0.5, 0.95, 0); arm.add(bar);
  const stripes = new THREE.Mesh(new THREE.BoxGeometry(r * 0.95, 0.12, 0.57), glow(0xffe36a, 1.2)); stripes.position.set(r * 0.475 + 0.5, 0.95, 0); arm.add(stripes);
  g.add(arm);
  g.position.set(x, y, z); shadowAll(g); G.scene.add(g);
  const c = addCyl(x, y, z, r, 1.2, { spin: speed });
  addCyl(x, y + 1.6, z, 1.15, 1.6);
  const h = { kind: 'sweeper', x, z, y, len: r * 0.95 + 0.5, ang: 0, speed: speed * 2.1, armAng: 0, arm, g };
  G.hazards.push(h);
  G.movers.push({ update(t, dt) { g.rotation.y -= speed * dt; h.ang -= h.speed * dt; arm.rotation.y = h.ang - g.rotation.y; } });
  return c;
}

// ---------- BUILD ----------
export function buildWorld(scene) {
  buildSky(scene); buildLights(scene);

  // ===== HUB =====
  island(0, 0, 0, 20, 'hub');
  const sh1 = shrine('hub', 'Hearth of Beginnings', 7, 0, 7);
  G.lastShrine = sh1;
  G.spawn = v3(0, 0, 11);
  sign(-3, 0, 12, 'WASD move · Mouse look · SPACE jump (hold in air to hover) · Jump again on landing for a TRIPLE JUMP');
  sign(4, 0, 2, 'LMB light combo · hold LMB to charge a heavy blow (spends Focus) · RMB dodge roll · Q lock-on');
  sign(-7, 0, 3, 'Run + C then SPACE = long jump · C in midair = ground pound · E throws your disc — jump on it in midair for a boost');
  sign(7, 0, -6, 'The Warden waits north. The gate yields to 3 Shards. Rest at shrines (E) to heal, level up and set your return point.');
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + 0.3, r = rand(12, 17); const t = tree(); t.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); t.scale.setScalar(rand(0.9, 1.4)); scene.add(t); addCyl(t.position.x, 3, t.position.z, 0.45, 3); }
  for (let i = 0; i < 8; i++) { const a = rand(0, 6.3), r = rand(5, 18); const k = rock(rand(0.4, 1.1)); k.position.set(Math.cos(a) * r, 0.2, Math.sin(a) * r); scene.add(k); }
  // triple-jump pillar w/ bot
  pillar(-12, 0, -7, 1.6, 4.0, 0xb8a58a);
  bot(-12, 4.0, -7, 'Triple jump!');
  coinLine(v3(-10, 1.2, -5), v3(-11.5, 4, -6.5), 4);
  crate(10, 0, -2, { coins: 4 }); crate(11.4, 0, -2.6, { coins: 3 }); crate(10.6, 1.3, -2.3, { heart: true });
  coinRing(0, 1, 0, 5, 10);
  // gather spot for rescued bots
  G.botHome = v3(10, 0, 9);

  // ===== EAST → GROVE =====
  island(27, 0.5, 0, 3.5, 'stone'); island(36, 1.5, -4, 3, 'stone');
  coinArc(v3(21, 1.2, 0), v3(27, 1.7, 0), 2.5, 5); coinArc(v3(28.5, 1.7, -1), v3(35, 2.7, -4), 2.5, 5);
  mover(v3(43, 2.5, -4), v3(51, 2.5, 4), [4, 0.8, 4], 6);
  coinLine(v3(43, 3.7, -4), v3(51, 3.7, 4), 6);
  island(70, 3, 0, 16, 'grove');
  for (let i = 0; i < 11; i++) { const a = rand(0, 6.3), r = rand(8, 14.5); const t = tree(i % 3 ? 0xe39b4f : 0xd2604a, 0x6a4a3a); t.position.set(70 + Math.cos(a) * r, 3, Math.sin(a) * r); t.scale.setScalar(rand(1, 1.6)); scene.add(t); addCyl(t.position.x, 6, t.position.z, 0.5, 3); }
  for (let i = 0; i < 6; i++) { const k = rock(rand(0.6, 1.4), 0x7e6e80); const a = rand(0, 6.3); k.position.set(70 + Math.cos(a) * rand(4, 14), 3.2, Math.sin(a) * rand(4, 14)); scene.add(k); }
  shard('grove', 'Trial of the Autumn Grove', 70, 3, 0, true);
  crate(80, 3, 8, { coins: 5 }); crate(81, 3, 6.6, { coins: 3 });
  sign(60, 3, 3, 'Defeat every foe in the grove to earn its Shard.', 5);

  // ===== TOWER (north of grove) =====
  island(70, 3.5, -24, 4, 'stone');
  pad(70, 3.5, -24, 29);
  island(70, 13.5, -33, 3.6, 'sky');
  bot(71.5, 13.5, -34, 'Up here!');
  crumble(64.5, 15, -36.5, 2.6); crumble(60, 16.5, -40.5, 2.6); crumble(60.5, 18, -46, 2.6);
  coinLine(v3(64.5, 16, -36.5), v3(60.5, 19, -46), 5);
  mover(v3(66, 18, -50), v3(66, 26.5, -50), [3.4, 0.8, 3.4], 7, 0xd6c7a8, { glow: 0xffd36f });
  island(72.5, 28, -51, 4.2, 'sky');
  shard('tower', 'Summit of the Crumbling Steps', 73, 28, -52);
  coinRing(72.5, 29.2, -51, 3, 8);
  // safety ledge with heart crate
  island(76, 3.5, -16, 2.6, 'stone'); crate(76, 3.5, -16, { heart: true, coins: 2 });

  // ===== WEST → SPINNER → RUINS =====
  island(-26, 0.5, 2, 3.2, 'stone');
  coinArc(v3(-20.5, 1.2, 1), v3(-26, 1.7, 2), 2.2, 4);
  spinner(-42, 1, 0, 10, 0.55);
  coinRing(-42, 2.2, 0, 7, 16);
  island(-58.5, 2.5, 3, 3.5, 'stone');
  island(-82, 4, 0, 17, 'ruins', { grassDensity: 0.9 });
  shrine('ruins', 'Shrine of the Sunken Court', -70, 4, 8);
  // ruins dressing
  [[-78, -8, 5.5], [-74, -10, 4], [-88, -10, 7, true], [-92, 2, 5], [-86, 10, 3, true], [-76, 11, 6]].forEach(([x, z, h, br]) => pillar(x, 4, z, 0.8, h, 0xc9b994, br));
  box(-82, 4.6, -12.5, 10, 0.6, 1.2, 0xbfae8a);
  box(-82, 9.6, -12.5, 10, 1, 1.4, 0xbfae8a);
  box(-86.5, 9.1, -12.5, 1.2, 5, 1.2, 0xbfae8a); box(-77.5, 9.1, -12.5, 1.2, 5, 1.2, 0xbfae8a);
  bot(-82, 9.6, -12.5, 'Over here!');
  crate(-79, 4, -11, { coins: 3 }); crate(-80.3, 4, -11.4, {}); crate(-79.6, 5.3, -11.2, { coins: 4 });
  crate(-90, 4, 9, { coins: 6 }); crate(-91.3, 4, 8.4, { heart: true });
  for (let i = 0; i < 7; i++) { const k = rock(rand(0.5, 1.3), 0xaa9a80); const a = rand(0, 6.3); k.position.set(-82 + Math.cos(a) * rand(5, 15), 4.2, Math.sin(a) * rand(5, 15)); scene.add(k); }
  // ground-pound switch + cage around shard
  const sw = new THREE.Group();
  const swBase = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 0.3, 16), mat(0x6a5a7a)); swBase.position.y = 0.15; sw.add(swBase);
  const swTop = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.1, 0.4, 16), mat(0x5fd0ff, { emissive: 0x2fb0ff, emissiveIntensity: 0.9 })); swTop.position.y = 0.45; sw.add(swTop);
  sw.position.set(-88, 4, 0); shadowAll(sw); scene.add(sw);
  const cage = new THREE.Group();
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const b = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4, 5), mat(0x3a3344, { metalness: 0.7, roughness: 0.4 })); b.position.set(Math.cos(a) * 1.6, 2, Math.sin(a) * 1.6); cage.add(b); }
  const cageTop = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.12, 4, 20), mat(0x3a3344)); cageTop.rotation.x = Math.PI / 2; cageTop.position.y = 4; cage.add(cageTop);
  cage.position.set(-94, 4, -4); shadowAll(cage); scene.add(cage);
  const cageCol = addCyl(-94, 8, -4, 1.7, 4.2);
  shard('ruins', 'Secret of the Sunken Court', -94, 4, -4);
  G.switches.push({ pos: v3(-88, 4, 0), r: 1.6, pressed: false, top: swTop, onPress() {
    G.cageOpening = { cage, t: 0, col: cageCol };
    G.ui.banner('Something rumbles nearby…', 'sub'); shake(0.5);
  } });
  sign(-84, 4, 4, 'A sealed cage… perhaps something heavy from above?', 4);

  // ===== SOUTH: SKY RACE =====
  const race = [];
  island(0, -0.5, 25.5, 2.5, 'stone'); island(2, 0, 34, 4, 'stone'); island(-4, 1, 48, 3.5, 'stone'); island(2, 2, 59, 3.5, 'stone');
  pad(2, 2, 59, 28);
  island(1, 10, 68, 4, 'sky'); island(0, 8, 85, 5.5, 'sky');
  bot(-1.5, 10, 69, 'Hi!');
  race.push(v3(0, 2.2, 25.5), v3(-1, 3.6, 41), v3(-1, 4.2, 53.5), v3(2, 7.2, 59), v3(0.5, 11.8, 76.5), v3(0, 9.8, 84));
  shard('race', 'Sky Race Champion', 0, 8, 88, true);
  // start gate
  const startRing = ringMesh(0xffd36f); startRing.position.set(0, 1.6, 18); scene.add(startRing);
  G.race = { start: startRing, startPos: startRing.position.clone(), points: race.map((p) => ({ p, mesh: (() => { const r = ringMesh(0x7fe0ff); r.position.copy(p); r.visible = false; scene.add(r); return r; })(), done: false })), active: false, t: 0, limit: 32, idx: 0, won: false };
  sign(-3, 0, 17, 'SKY RACE: pass through the golden ring, then every blue ring within 32s. Long jumps save time!', 4.5);
  coinArc(v3(-4, 2, 48), v3(2, 3, 59), 2, 5); coinLine(v3(-2, 2.2, 36), v3(-4, 3, 46), 4);

  // ===== NORTH: BRIDGE + ARENA =====
  box(0, 0, -31, 5, 1, 22, 0xb5a28e);
  for (let z = -22; z >= -40; z -= 4) for (const sx of [-2.6, 2.6]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, 0.3), mat(0x8a7a6a)); p.position.set(sx, 0.5, z); p.castShadow = true; scene.add(p); }
  island(0, 0, -48, 6.5, 'stone');
  shrine('gate', 'Shrine of the Last Step', 3, 0, -48);
  box(0, 0, -59.5, 5, 1, 9, 0xb5a28e);
  for (let i = 0; i < 10; i++) box(0, 0.4 * (i + 1), -64.2 - i * 0.9, 5, 0.6, 0.9, 0x9a8a7a);
  // gate
  const gate = new THREE.Group();
  const gl = new THREE.Mesh(new THREE.BoxGeometry(1.2, 7, 1.2), mat(0x5a4f60)); gl.position.set(-3.1, 3.5, 0); gate.add(gl);
  const gr = gl.clone(); gr.position.x = 3.1; gate.add(gr);
  const gt = new THREE.Mesh(new THREE.BoxGeometry(7.4, 1.2, 1.4), mat(0x5a4f60)); gt.position.y = 7.2; gate.add(gt);
  const lights = [];
  for (let i = 0; i < SHARDS_FOR_GATE; i++) { const l = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), mat(0x444455, { emissive: 0x4fd8ff, emissiveIntensity: 0 })); l.position.set(-1.2 + i * 1.2, 7.2, 0.75); gate.add(l); lights.push(l); }
  const barrierMat = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
  const barrier = new THREE.Mesh(new THREE.PlaneGeometry(5, 6.6), barrierMat); barrier.position.y = 3.3; gate.add(barrier);
  gate.position.set(0, 0, -58); shadowAll(gate); scene.add(gate);
  const gateCol = addBox(0, 10, -58, 6, 0.4, 10);
  G.gate = { gate, barrier, lights, col: gateCol, open: false };
  // arena
  island(0, 4, -100, 28, 'arena', { depth: 0.9 });
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    pillar(Math.cos(a) * 21, 4, -100 + Math.sin(a) * 21, 1.3, i % 2 ? 9 : 5.5, 0x6a6070, i % 2 === 0);
    const br = new THREE.Group();
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.4, 0.6, 8), mat(0x3a3344)); bowl.position.y = 1.4; br.add(bowl);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.2, 6), mat(0x3a3344)); leg.position.y = 0.6; br.add(leg);
    const fire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 6), glow(0xff7a2a, 3)); fire.position.y = 2.1; br.add(fire);
    br.position.set(Math.cos(a) * 25.5, 4, -100 + Math.sin(a) * 25.5); scene.add(br);
    G.movers.push({ update(t) { fire.scale.set(1 + Math.sin(t * 13 + i) * 0.1, 1 + Math.sin(t * 9 + i) * 0.2, 1); } });
  }
  // fog wall behind player once boss starts
  const fogWall = new THREE.Mesh(new THREE.PlaneGeometry(6, 7), new THREE.MeshBasicMaterial({ color: 0xffd36f, transparent: true, opacity: 0, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }));
  fogWall.position.set(0, 3.5, -63); scene.add(fogWall);
  G.fogWall = { mesh: fogWall, col: addBox(0, 10, -63, 6, 0.3, 10) };
  G.fogWall.col.active = false;
  G.arenaCenter = v3(0, 4, -100);

  buildGrass(scene);
  buildCoins(scene);
}

function ringMesh(color) {
  const g = new THREE.Group();
  const r = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.16, 8, 32), glow(color, 2.2)); g.add(r);
  const inner = new THREE.Mesh(new THREE.CircleGeometry(1.7, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })); g.add(inner);
  return g;
}

// ---------- Interactions ----------
// called when player attacks / ground pounds / disc hits
export function hitArea(pos, radius, kind = 'attack') {
  for (const c of G.crates) {
    if (!c.alive) continue;
    if (c.pos.distanceTo(pos) < radius + 0.9) breakCrate(c);
  }
  if (kind === 'pound') {
    for (const s of G.switches) {
      if (!s.pressed && distXZ(s.pos, pos) < s.r + 0.8 && Math.abs(pos.y - s.pos.y) < 1.5) {
        s.pressed = true; s.top.position.y = 0.2; s.top.material = mat(0x4a4a5a); sfx.bigHit(); s.onPress();
      }
    }
  }
}
function breakCrate(c) {
  c.alive = false; c.c.active = false; G.scene.remove(c.g);
  sfx.crate(); burst(c.pos, { count: 18, color: 0xc58b4e, speed: 7, size: 0.22 });
  if (c.contents.coins) spawnCoins(c.pos, c.contents.coins);
  if (c.contents.heart) { G.player.heal(30); popText(c.pos.clone().add(v3(0, 1, 0)), '+30', '#ff8fa8', 24); burst(c.pos, { count: 16, color: 0xff6b8a, speed: 4 }); }
}

const dummy = new THREE.Object3D();
export function updateWorld(dt, t) {
  uniforms.uTime.value = t;
  const P = G.player, pp = P.pos;
  const center = pp.clone().add(v3(0, 0.9, 0));
  // clouds
  for (const g of G.puffs) { g.position.x += g.userData.speed * dt; if (g.position.x > 420) g.position.x = -420; }
  // coins
  let k = 0;
  for (let i = G.coins.length - 1; i >= 0; i--) {
    const c = G.coins[i];
    if (c.taken) continue;
    if (c.dyn) {
      c.life -= dt; c.delay -= dt;
      if (c.life <= 0) { c.taken = true; continue; }
      c.vel.y -= 25 * dt; c.p.addScaledVector(c.vel, dt);
      // bounce on ground
      const gr = groundAtPoint(c.p);
      if (gr !== null && c.p.y < gr + 0.5 && c.vel.y < 0) { c.p.y = gr + 0.5; c.vel.y *= -0.45; c.vel.x *= 0.7; c.vel.z *= 0.7; }
      if (c.p.y < -40) { c.taken = true; continue; }
    }
    const d = c.p.distanceTo(center);
    const disc = P.disc && P.disc.active ? P.disc.mesh.position.distanceTo(c.p) < 1.6 : false;
    if ((d < 4.2 && !(c.dyn && c.delay > 0)) || disc) { c.p.lerp(center, Math.min(1, dt * (disc ? 30 : 12))); }
    if ((d < 1.1 && !(c.dyn && c.delay > 0)) || (disc && P.disc.mesh.position.distanceTo(c.p) < 0.9)) {
      c.taken = true; G.stats.coins++; sfx.coin(); burst(c.p, { count: 5, color: 0xffd23d, speed: 3, size: 0.1, life: 0.3 }); continue;
    }
    dummy.position.copy(c.p); dummy.position.y += c.dyn ? 0 : Math.sin(t * 3 + i) * 0.12;
    dummy.rotation.set(0, t * 3.5 + i * 0.5, 0); dummy.scale.setScalar(1); dummy.updateMatrix();
    coinMesh.setMatrixAt(k++, dummy.matrix);
  }
  coinMesh.count = k; coinMesh.instanceMatrix.needsUpdate = true;
  if (G.coins.length > 400) G.coins = G.coins.filter((c) => !c.taken);

  // pads
  for (const p of G.pads) { p.squash = Math.max(0, p.squash - dt * 4); const s = 1 - Math.sin(p.squash * Math.PI) * 0.45; p.cap.scale.set(1 + (1 - s) * 0.5, 0.55 * s, 1 + (1 - s) * 0.5); }

  // shards
  for (const s of G.shards) {
    if (s.taken || s.hidden) continue;
    if (s.reveal !== undefined && s.reveal < 1) { s.reveal = Math.min(1, s.reveal + dt * 1.5); s.g.scale.setScalar(easeOutBack(s.reveal)); }
    s.core.rotation.y += dt * 1.6; s.ring.rotation.z += dt * 1.2; s.ring2.rotation.y += dt * 2;
    s.g.position.y += Math.sin(t * 2) * 0.004;
    if (s.pos.distanceTo(center) < 1.8) collectShard(s);
  }
  // bots
  for (const b of G.bots) {
    b.t += dt;
    if (b.phase === 'wait') {
      b.arm.rotation.z = -2.4 + Math.sin(b.t * 9) * 0.5;
      b.g.position.y += Math.max(0, Math.sin(b.t * 5)) * 0.02 - (b.g.position.y - (b.baseY ?? (b.baseY = b.g.position.y))) * 0.2;
      b.g.rotation.y = Math.atan2(pp.x - b.pos.x, pp.z - b.pos.z);
      if (b.pos.distanceTo(pp) < 1.6) {
        b.phase = 'fly'; b.t = 0; G.stats.bots++; sfx.bot();
        burst(b.pos, { count: 26, color: 0x9ff0ff, speed: 6 });
        popText(b.pos.clone().add(v3(0, 1.8, 0)), 'Thank you!', '#bff6ff', 22, 1.4);
        G.ui.banner(`Bot rescued  ${G.stats.bots}/6`, 'sub');
        if (G.stats.bots === 6) { P.maxFlasks++; P.flasks = P.maxFlasks; setTimeout(() => G.ui.banner('All bots rescued! +1 Flask', 'sub'), 1800); }
      }
    } else if (b.phase === 'fly') {
      b.g.position.y += dt * (4 + b.t * 14); b.g.rotation.y += dt * 12;
      if (Math.random() < 0.5) burst(b.g.position, { count: 1, color: 0x9ff0ff, speed: 1, size: 0.15, gravity: 0 });
      if (b.t > 1.4) {
        const idx = G.bots.filter((q) => q.phase === 'home').length;
        const a = idx / 6 * Math.PI * 2;
        b.g.position.set(G.botHome.x + Math.cos(a) * 1.8, 0, G.botHome.z + Math.sin(a) * 1.8);
        b.phase = 'home'; b.t = rand(0, 3);
      }
    } else {
      b.g.position.y = Math.abs(Math.sin(b.t * 4)) * 0.4; b.arm.rotation.z = -2.4 + Math.sin(b.t * 12) * 0.6; b.g.rotation.y = b.t * 1.5;
    }
  }
  // shrines
  for (const s of G.shrines) {
    s.crystal.rotation.y += dt * (s.lit ? 2 : 0.5);
    s.crystal.position.y = 2.6 + Math.sin(t * 2 + s.pos.x) * 0.12;
    s.cm.emissiveIntensity += ((s.lit ? 2.6 : 0.15) - s.cm.emissiveIntensity) * dt * 3;
    if (s.lit && Math.random() < dt * 8) burst(s.pos.clone().add(v3(rand(-1, 1), 0.5, rand(-1, 1))), { count: 1, color: 0xffb35c, speed: 1, gravity: -2, life: 1.5, size: 0.08 });
  }
  // cage opening
  if (G.cageOpening) {
    const co = G.cageOpening; co.t += dt;
    co.cage.position.y = 4 - Math.min(1, co.t / 2) * 4.3;
    if (co.t > 0.3) co.col.active = false;
    if (co.t > 2.2) { G.scene.remove(co.cage); G.cageOpening = null; }
  }
  // gate
  const g = G.gate;
  g.lights.forEach((l, i) => { l.material.emissiveIntensity = i < G.stats.shards ? 3 : 0; });
  g.barrier.material.opacity = g.open ? Math.max(0, g.barrier.material.opacity - dt) : 0.25 + Math.sin(t * 3) * 0.08;
  if (!g.open && G.stats.shards >= SHARDS_FOR_GATE && distXZ(pp, g.gate.position) < 9) {
    g.open = true; g.col.active = false; sfx.rest(); shake(0.4);
    G.ui.banner('The Warden\'s gate opens', 'sub');
  }
  if (!g.open && distXZ(pp, g.gate.position) < 4 && G.stats.shards < SHARDS_FOR_GATE) G.ui.prompt(`The gate needs ${SHARDS_FOR_GATE} Shards (${G.stats.shards}/${SHARDS_FOR_GATE})`);
  // fog wall
  const fw = G.fogWall; fw.mesh.material.opacity += ((fw.col.active ? 0.45 : 0) - fw.mesh.material.opacity) * dt * 3;
  // race
  updateRace(dt, center);
  // grove trial
  if (!G.shardFlags.groveSpawned) {
    const grove = G.enemies.filter((e) => e.zone === 'grove');
    if (grove.length && grove.every((e) => e.dead)) { G.shardFlags.groveSpawned = true; revealShard('grove'); }
  }
}

function updateRace(dt, center) {
  const R = G.race; if (!R) return;
  R.start.rotation.y += dt;
  if (R.won) { R.start.visible = false; return; }
  if (!R.active) {
    if (center.distanceTo(R.startPos) < 2.2) {
      R.active = true; R.t = R.limit; R.idx = 0;
      R.points.forEach((q) => { q.done = false; q.mesh.visible = true; q.mesh.scale.setScalar(1); });
      sfx.ring(); G.ui.banner('SKY RACE — GO!', 'sub');
    }
    return;
  }
  R.t -= dt;
  G.ui.timer(R.t);
  R.points.forEach((q, i) => {
    if (q.done) { q.mesh.scale.multiplyScalar(Math.max(0.01, 1 - dt * 8)); return; }
    q.mesh.rotation.y += dt * 1.5;
    if (center.distanceTo(q.p) < 2.4) {
      q.done = true; sfx.ring(); burst(q.p, { count: 20, color: 0x7fe0ff, speed: 6 });
      popText(q.p, `${R.points.filter((z) => z.done).length}/${R.points.length}`, '#9ff0ff', 26);
    }
  });
  if (R.points.every((q) => q.done)) {
    R.won = true; R.active = false; G.ui.timer(null); revealShard('race');
    G.ui.banner(`Race cleared with ${R.t.toFixed(1)}s to spare!`, 'sub');
  } else if (R.t <= 0) {
    R.active = false; G.ui.timer(null); sfx.denied(); G.ui.banner('Out of time — try the golden ring again', 'sub');
    R.points.forEach((q) => { q.mesh.visible = false; });
  }
}

function collectShard(s) {
  s.taken = true; G.stats.shards++;
  sfx.shard(); flash(0.6, '200,245,255'); shake(0.3);
  burst(s.pos, { count: 60, color: 0x8fe8ff, speed: 12, life: 1.2, size: 0.22 });
  burst(s.pos, { count: 30, color: 0xffe58a, speed: 8, life: 1, size: 0.15 });
  G.scene.remove(s.g);
  G.slowMo = 1.0;
  G.ui.bigBanner('SHARD RECOVERED', s.name);
}

export function groundAtPoint(p) {
  let best = null;
  for (const c of G.colliders) {
    if (!c.active || c.top > p.y + 0.6) continue;
    const inside = c.kind === 'cyl' ? Math.hypot(p.x - c.x, p.z - c.z) <= c.r : Math.abs(p.x - c.x) <= c.hx && Math.abs(p.z - c.z) <= c.hz;
    if (inside && (best === null || c.top > best)) best = c.top;
  }
  return best;
}

export function resetWorldOnRest() {
  // crumble etc reset themselves; race reset
  if (G.race && G.race.active) { G.race.active = false; G.ui.timer(null); G.race.points.forEach((q) => (q.mesh.visible = false)); }
}

function easeOutBack(x) { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); }

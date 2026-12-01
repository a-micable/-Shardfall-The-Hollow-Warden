import * as THREE from 'three';
import { G, rand } from './state.js';

const MAX = 900;
let mesh, parts = [], dummy = new THREE.Object3D(), color = new THREE.Color();
const texts = [];
export const fx = { shake: 0, flash: 0, flashColor: '255,255,255' };

export function initFx(scene) {
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const m = new THREE.MeshBasicMaterial({ toneMapped: false });
  mesh = new THREE.InstancedMesh(geo, m, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  for (let i = 0; i < MAX; i++) { mesh.setColorAt(i, color.set(0xffffff)); }
  mesh.count = 0;
  scene.add(mesh);
}

export function burst(pos, o = {}) {
  const n = o.count ?? 12;
  const c = new THREE.Color(o.color ?? 0xffcc66);
  for (let i = 0; i < n; i++) {
    if (parts.length >= MAX) parts.shift();
    const sp = (o.speed ?? 6) * rand(0.4, 1);
    let dir;
    if (o.dir) { dir = o.dir.clone().add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(o.spread ?? 0.5)).normalize(); }
    else { const th = rand(0, Math.PI * 2), ph = Math.acos(rand(-1, 1)); dir = new THREE.Vector3(Math.sin(ph) * Math.cos(th), Math.abs(Math.cos(ph)) * (o.up ?? 1) + (o.upBias ?? 0.3), Math.sin(ph) * Math.sin(th)).normalize(); }
    const life = (o.life ?? 0.6) * rand(0.6, 1.2);
    parts.push({
      p: pos.clone().add(o.jitter ? new THREE.Vector3(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).multiplyScalar(o.jitter) : new THREE.Vector3()),
      v: dir.multiplyScalar(sp), life, max: life, size: (o.size ?? 0.12) * rand(0.6, 1.3),
      g: o.gravity ?? 14, drag: o.drag ?? 1.5, c: c.clone().offsetHSL(rand(-0.03, 0.03), 0, rand(-0.1, 0.1)), shrink: o.shrink ?? true,
    });
  }
}

export function ringBurst(pos, color = 0xffffff, n = 24, speed = 9, y = 0.2) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    burst(pos.clone().add(new THREE.Vector3(0, y, 0)), { count: 1, color, speed, dir: new THREE.Vector3(Math.cos(a), 0.15, Math.sin(a)), spread: 0.1, life: 0.5, gravity: 2, size: 0.18 });
  }
}

export function updateFx(dt) {
  let k = 0;
  for (let i = parts.length - 1; i >= 0; i--) {
    const q = parts[i];
    q.life -= dt;
    if (q.life <= 0) { parts.splice(i, 1); continue; }
    q.v.y -= q.g * dt;
    q.v.multiplyScalar(Math.exp(-q.drag * dt));
    q.p.addScaledVector(q.v, dt);
  }
  for (const q of parts) {
    const s = q.shrink ? q.size * (q.life / q.max) : q.size;
    dummy.position.copy(q.p); dummy.scale.setScalar(Math.max(0.001, s)); dummy.rotation.set(q.life * 7, q.life * 5, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(k, dummy.matrix); mesh.setColorAt(k, q.c); k++;
  }
  mesh.count = k;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  fx.shake = Math.max(0, fx.shake - dt * 2.2);
  fx.flash = Math.max(0, fx.flash - dt * 2.5);
  for (let i = texts.length - 1; i >= 0; i--) { texts[i].life -= dt; texts[i].p.y += dt * 1.3; if (texts[i].life <= 0) texts.splice(i, 1); }
}

export function shake(a) { fx.shake = Math.min(1.2, Math.max(fx.shake, a)); }
export function flash(a, rgb = '255,255,255') { fx.flash = a; fx.flashColor = rgb; }
export function popText(pos, text, color = '#fff', size = 22, life = 0.9) { texts.push({ p: pos.clone(), text, color, size, life, max: life }); }

const tmp = new THREE.Vector3();
export function project(pos, cam, w, h) {
  tmp.copy(pos).project(cam);
  if (tmp.z > 1 || tmp.z < -1) return null;
  return { x: (tmp.x * 0.5 + 0.5) * w, y: (-tmp.y * 0.5 + 0.5) * h };
}

export function drawTexts(c, cam, w, h) {
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const t of texts) {
    const s = project(t.p, cam, w, h); if (!s) continue;
    const a = Math.min(1, t.life / t.max * 2.5);
    const pop = 1 + Math.max(0, (t.life - t.max + 0.12)) * 4;
    c.globalAlpha = a;
    c.font = `800 ${Math.round(t.size * pop)}px "Chakra Petch", system-ui, sans-serif`;
    c.lineWidth = 4; c.strokeStyle = 'rgba(10,8,20,0.85)';
    c.strokeText(t.text, s.x, s.y); c.fillStyle = t.color; c.fillText(t.text, s.x, s.y);
  }
  c.globalAlpha = 1;
}

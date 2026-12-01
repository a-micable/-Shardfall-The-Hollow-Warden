import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { G, clamp, damp, dampAngle, v3, distXZ, mat, glow, rand } from './state.js';
import { initInput, pollPad, endFrame, hit, held, input } from './input.js';
import { initAudio, sfx, setMusic, updateMusic, toggleMute } from './audio.js';
import { initFx, updateFx, fx, burst, shake, popText } from './fx.js';
import { buildWorld, updateWorld, resetWorldOnRest } from './world.js';
import { updateMovers } from './physics.js';
import { Player } from './player.js';
import { spawnAll, updateProjectiles } from './enemies.js';
import { Warden } from './boss.js';
import { initUI } from './ui.js';

const canvas = document.getElementById('c');
const $ = (id) => document.getElementById(id);

// ---------- Renderer ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 2000);
G.scene = scene; G.camera = camera; G.renderer = renderer;

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.55, 0.55, 0.85);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h);
  bloom.resolution.set(w / 2, h / 2);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// ---------- World ----------
initFx(scene);
buildWorld(scene);
const P = new Player(scene); G.player = P;
G.boss = new Warden(G.arenaCenter); G.enemies.push(G.boss);
spawnAll();
G.ui = initUI();

// lost-coin cache (souls-style)
const cacheMesh = new THREE.Group();
{
  const o = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), glow(0xffd36f, 3)); o.position.y = 1.2; cacheMesh.add(o);
  const r = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.05, 6, 24), glow(0xffb340, 2)); r.rotation.x = Math.PI / 2; r.position.y = 0.2; cacheMesh.add(r);
  cacheMesh.visible = false; scene.add(cacheMesh);
}

// ---------- State flow ----------
function setPanel(id) {
  for (const p of document.querySelectorAll('.panel')) p.classList.toggle('on', p.id === id);
  document.body.classList.toggle('playing', id === null);
}

function requestLock() {
  if (G.noLock) { input.locked = true; onLockChange(true); return; }
  try {
    const r = canvas.requestPointerLock();
    if (r && r.catch) r.catch(() => { G.noLock = true; input.locked = true; onLockChange(true); });
  } catch (e) { G.noLock = true; input.locked = true; onLockChange(true); }
  // some sandboxes silently ignore the request
  setTimeout(() => { if (!input.locked && G.wantLock) { G.noLock = true; input.locked = true; onLockChange(true); } }, 900);
  G.wantLock = true;
}
function onLockChange(locked) {
  if (locked) {
    G.wantLock = false;
    if (['pause', 'title', 'shrine', 'victory'].includes(G.state)) {
      if (G.state === 'title') startGame();
      G.state = 'play'; setPanel(null);
    }
  } else if (G.state === 'play' && !G.noLock) {
    pause();
  }
}
function pause() { G.state = 'pause'; setPanel('pausePanel'); if (!G.noLock && document.pointerLockElement) document.exitPointerLock(); }

let started = false;
function startGame() {
  if (started) return; started = true;
  setMusic('explore');
  G.stats.startTime = performance.now();
  setTimeout(() => G.ui.bigBanner('THE SHATTERED ISLES', 'Recover the Shards · Silence the Warden', 'gold', 4.2), 400);
}

$('playBtn').addEventListener('click', () => { initAudio(); sfx.ui(); requestLock(); });
$('resumeBtn').addEventListener('click', () => { initAudio(); sfx.ui(); requestLock(); });
$('leaveShrine').addEventListener('click', () => { sfx.ui(); requestLock(); });
$('continueBtn').addEventListener('click', () => { sfx.ui(); requestLock(); });
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && G.noLock && G.state === 'play') pause();
  if (G.state === 'shrine' && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) levelUp(+e.code.slice(-1) - 1);
});

// shrine rest
const LV = [
  { name: 'Vigor', desc: '+12 max health', apply: () => { P.maxHp += 12; P.hp = P.maxHp; } },
  { name: 'Endurance', desc: '+12 max stamina', apply: () => { P.maxSta += 12; P.sta = P.maxSta; } },
  { name: 'Strength', desc: '+10% damage', apply: () => { P.dmgMul += 0.1; } },
];
const levelCost = () => 25 + (P.level - 1) * 15;
function renderShrine() {
  $('shrineName').textContent = G.lastShrine.name;
  $('shrineCoins').textContent = G.stats.coins;
  $('shrineCost').textContent = levelCost();
  $('shrineLvl').textContent = P.level;
  $('lvlOpts').innerHTML = LV.map((o, i) => `<button class="opt" data-i="${i}" ${G.stats.coins < levelCost() ? 'disabled' : ''}><b>${i + 1} · ${o.name}</b><span>${o.desc}</span></button>`).join('');
  for (const b of document.querySelectorAll('#lvlOpts .opt')) b.addEventListener('click', () => levelUp(+b.dataset.i));
  $('statLine').textContent = `Health ${P.maxHp} · Stamina ${P.maxSta} · Damage ${Math.round(P.dmgMul * 100)}% · Flasks ${P.maxFlasks}`;
}
function levelUp(i) {
  if (G.stats.coins < levelCost()) { sfx.denied(); return; }
  G.stats.coins -= levelCost(); P.level++; LV[i].apply(); sfx.levelUp(); renderShrine();
}
G.onRest = (sh) => {
  G.state = 'shrine';
  if (document.pointerLockElement) document.exitPointerLock();
  input.locked = false;
  sh.lit = true; G.lastShrine = sh;
  P.hp = P.maxHp; P.flasks = P.maxFlasks; P.sta = P.maxSta; P.setAction('none'); P.vel.set(0, 0, 0);
  spawnAll(); resetWorldOnRest();
  sfx.rest(); burst(sh.pos.clone().add(v3(0, 2, 0)), { count: 40, color: 0xffb35c, speed: 5, gravity: -2, life: 1.4 });
  renderShrine(); setPanel('shrinePanel');
};

// death
G.onPlayerDeath = () => {
  G.state = 'dead'; G.deadT = 0; G.stats.deaths++;
  G.ui.bigBanner('FALLEN', '', 'red', 3.6);
  setMusic('none');
  if (G.lostCache) { G.lostCache = null; }
  if (G.stats.coins > 0) {
    G.lostCache = { pos: P.safePos.clone(), coins: G.stats.coins };
    G.stats.coins = 0; cacheMesh.position.copy(G.lostCache.pos); cacheMesh.visible = true;
  } else cacheMesh.visible = false;
};
function respawn() {
  const sh = G.lastShrine;
  P.respawn(sh.pos.clone().add(v3(0, 0, 2.4)));
  G.camYaw = 0; G.lockTarget = null;
  spawnAll(); resetWorldOnRest();
  if (!G.bossDefeated) { G.boss.resetPose(); G.bossActive = false; G.fogWall.col.active = false; G.ui.bossBar(false); }
  setMusic('explore'); G.state = 'play';
  G.ui.hideBig();
}

G.onBossDefeated = () => {
  G.fogWall.col.active = false;
  setTimeout(() => G.ui.bigBanner('WARDEN SILENCED', 'The Shattered Isles breathe again', 'gold', 5.5), 1400);
  setTimeout(() => { G.ui.bossBar(false); setMusic('explore'); }, 3000);
  setTimeout(showVictory, 7500);
};
function showVictory() {
  if (G.state !== 'play') { setTimeout(showVictory, 1000); return; }
  const s = G.stats; const t = (performance.now() - s.startTime) / 1000;
  $('vTime').textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  $('vDeaths').textContent = s.deaths; $('vShards').textContent = `${s.shards}/4`; $('vBots').textContent = `${s.bots}/6`;
  $('vKills').textContent = s.kills; $('vLvl').textContent = P.level;
  G.state = 'victory'; if (document.pointerLockElement) document.exitPointerLock(); input.locked = false; setPanel('victoryPanel');
}

initInput(canvas, onLockChange);

// ---------- Camera ----------
const camTarget = P.pos.clone().add(v3(0, 1.5, 0));
let camDist = 7.5, fov = 60;
function cameraBlocked(from, to) {
  // march toward camera; stop at first solid
  const steps = 14; let best = 1;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps; const x = from.x + (to.x - from.x) * t, y = from.y + (to.y - from.y) * t, z = from.z + (to.z - from.z) * t;
    for (const c of G.colliders) {
      if (!c.active || c.moving || c.temporary) continue;
      const depth = c.kind === 'cyl' ? c.r * 1.1 : 0;
      if (y > c.top + 0.25 || y < c.bottom - depth) continue;
      let ins;
      if (c.kind === 'cyl') { const rr = y < c.bottom ? c.r * (1 - (c.bottom - y) / (depth + 0.01)) : c.r; ins = Math.hypot(x - c.x, z - c.z) < rr + 0.2; }
      else ins = Math.abs(x - c.x) < c.hx + 0.2 && Math.abs(z - c.z) < c.hz + 0.2;
      if (ins) return Math.max(0.12, (i - 1) / steps);
    }
  }
  return best;
}
function updateCamera(dtReal) {
  const sens = 0.0024;
  if (G.state === 'play' || G.state === 'dead') {
    G.camYaw -= input.mouseDX * sens; G.camPitch += input.mouseDY * sens * 0.85;
    if (input.pad) { G.camYaw -= input.pad.rx * dtReal * 3.0; G.camPitch += input.pad.ry * dtReal * 2.2; }
  }
  const L = G.lockTarget && !G.lockTarget.dead ? G.lockTarget : null;
  if (L && G.state === 'play') {
    const d = L.pos.clone().sub(P.pos); d.y = 0;
    if (d.length() > 1.2) G.camYaw = dampAngle(G.camYaw, Math.atan2(-d.x, -d.z), 7, dtReal);
    const wantPitch = L.isBoss ? 0.32 : 0.28;
    G.camPitch = damp(G.camPitch, wantPitch, 3, dtReal);
  }
  G.camPitch = clamp(G.camPitch, -0.45, 1.25);
  const tgt = P.pos.clone().add(v3(0, 1.45, 0));
  camTarget.x = damp(camTarget.x, tgt.x, 18, dtReal); camTarget.z = damp(camTarget.z, tgt.z, 18, dtReal);
  camTarget.y = damp(camTarget.y, tgt.y, P.grounded ? 10 : (P.pos.y < camTarget.y - 2.5 ? 12 : 3.5), dtReal);
  if (Math.abs(camTarget.y - tgt.y) > 5) camTarget.y = tgt.y + Math.sign(camTarget.y - tgt.y) * 5;
  let want = G.bossActive ? 10.5 : 7.5;
  if (L && L.isBoss) want = 11;
  camDist = damp(camDist, want, 3, dtReal);
  const cp = Math.cos(G.camPitch);
  const dir = v3(Math.sin(G.camYaw) * cp, Math.sin(G.camPitch), Math.cos(G.camYaw) * cp);
  const ideal = camTarget.clone().addScaledVector(dir, camDist);
  const k = cameraBlocked(camTarget, ideal);
  const pos = camTarget.clone().addScaledVector(dir, camDist * k);
  if (fx.shake > 0) pos.add(v3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(fx.shake * 0.35));
  camera.position.copy(pos);
  const look = camTarget.clone();
  if (L) look.lerp(L.pos.clone().add(v3(0, L.isBoss ? 3 : 1, 0)), 0.25);
  camera.lookAt(look);
  const sprinting = held('sprint') && Math.hypot(P.vel.x, P.vel.z) > 10;
  const fwant = P.longJump ? 72 : sprinting ? 66 : 60;
  fov = damp(fov, fwant, 5, dtReal); if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
}

function updateLock() {
  if (hit('lock')) {
    if (G.lockTarget) { G.lockTarget = null; sfx.ui(); }
    else {
      const fwd = v3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
      let best = null, bs = Infinity;
      for (const e of G.enemies) {
        if (e.dead || (e.isBoss && e.state === 'dormant')) continue;
        const d = e.pos.clone().sub(P.pos); d.y = 0; const dist = d.length();
        if (dist > 26) continue;
        const dot = d.normalize().dot(fwd);
        const score = dist * (1.6 - dot);
        if (dot > -0.2 && score < bs) { bs = score; best = e; }
      }
      G.lockTarget = best; if (best) sfx.ui(); else G.camYaw = P.facing + Math.PI; // recenters camera like souls
    }
  }
  const L = G.lockTarget;
  if (L && (L.dead || distXZ(L.pos, P.pos) > 32)) {
    G.lockTarget = null;
    if (L.dead) { // auto-swap to next nearby foe
      let best = null, bd = 14;
      for (const e of G.enemies) { if (e.dead || (e.isBoss && e.state === 'dormant')) continue; const d = distXZ(e.pos, P.pos); if (d < bd) { bd = d; best = e; } }
      G.lockTarget = best;
    }
  }
}

// ---------- Main loop ----------
let last = performance.now();
let fpsAcc = 0, fpsN = 0, fpsChecked = false, playTime = 0;
function setQuality(q) {
  G.quality = q;
  bloom.enabled = q >= 1;
  renderer.shadowMap.enabled = q >= 1; G.sun.castShadow = q >= 1;
  scene.traverse((o) => { if (o.material) { const m = Array.isArray(o.material) ? o.material : [o.material]; m.forEach((x) => (x.needsUpdate = true)); } });
  renderer.setPixelRatio(q >= 1 ? Math.min(window.devicePixelRatio || 1, 1.5) : 0.85);
  resize();
  $('qLabel').textContent = q >= 1 ? 'High' : 'Performance';
}
$('qBtn').addEventListener('click', () => setQuality(G.quality >= 1 ? 0 : 1));

function frame(now) {
  requestAnimationFrame(frame);
  const dtReal = Math.min(0.05, (now - last) / 1000); last = now;
  pollPad();
  G.ui.beginFrame();
  if (hit('mute')) { const m = toggleMute(); G.ui.banner(m ? 'Sound off' : 'Sound on'); }
  if (hit('quality')) { setQuality(G.quality >= 1 ? 0 : 1); G.ui.banner('Quality: ' + (G.quality >= 1 ? 'High' : 'Performance')); }
  if (hit('pause')) { if (G.state === 'play') pause(); else if (G.state === 'pause') { G.state = 'play'; setPanel(null); } }

  let ts = 1;
  if (G.hitStop > 0) { G.hitStop -= dtReal; ts = 0.04; }
  else if (G.slowMo > 0) { G.slowMo -= dtReal; ts = 0.32; }
  const dt = dtReal * ts;

  if (G.state === 'play' || G.state === 'dead') {
    G.time += dt;
    updateMovers(G.time, dt);
    if (G.state === 'play') { updateLock(); }
    P.update(dt);
    for (const e of G.enemies) e.update(dt);
    updateProjectiles(dt);
    updateWorld(dt, G.time);
    // signs & shrine prompts
    for (const t of G.triggers) if (t.kind === 'sign' && distXZ(t.pos, P.pos) < t.r && Math.abs(t.pos.y - P.pos.y) < 3) G.ui.prompt(t.text);
    const sh = G.shrines.find((s) => s.pos.distanceTo(P.pos) < 3.2);
    if (sh) G.ui.prompt(`[E] Rest at ${sh.name}`);
    // lost cache
    if (G.lostCache) {
      cacheMesh.rotation.y += dt * 2; cacheMesh.children[0].position.y = 1.2 + Math.sin(G.time * 3) * 0.15;
      if (Math.random() < dt * 10) burst(G.lostCache.pos.clone().add(v3(rand(-0.5, 0.5), 0.3, rand(-0.5, 0.5))), { count: 1, color: 0xffd36f, speed: 1, gravity: -3, life: 1, size: 0.08 });
      if (G.state === 'play' && G.lostCache.pos.distanceTo(P.pos) < 1.8) {
        G.stats.coins += G.lostCache.coins; sfx.shard(); G.ui.banner(`Recovered ${G.lostCache.coins} coins`);
        burst(G.lostCache.pos.clone().add(v3(0, 1, 0)), { count: 30, color: 0xffd36f, speed: 6 });
        G.lostCache = null; cacheMesh.visible = false;
      }
    }
    // boss trigger
    const B = G.boss;
    if (G.state === 'play' && !G.bossDefeated && B.state === 'dormant' && distXZ(P.pos, G.arenaCenter) < 21 && P.pos.y > G.arenaCenter.y - 1) {
      B.wake(); G.fogWall.col.active = true; setMusic('boss');
      G.ui.bossBar(true, B.name); G.lockTarget = B;
    }
    if (G.state === 'dead') { G.deadT += dtReal; if (G.deadT > 3.8) respawn(); }
    // auto quality
    if (!fpsChecked && G.state === 'play') {
      playTime += dtReal; if (playTime > 2) { fpsAcc += dtReal; fpsN++; }
      if (playTime > 7) { fpsChecked = true; const fps = fpsN / fpsAcc; if (fps < 38 && G.quality >= 1) { setQuality(0); G.ui.banner('Switched to performance mode (O to toggle)'); } }
    }
  } else if (G.state === 'title') {
    G.time += dtReal; updateMovers(G.time, dtReal); updateWorld(dtReal * 0, G.time);
    for (const e of G.enemies) { e.group.position.copy(e.pos); e.group.rotation.y = e.facing; }
    G.boss.pose({ kneel: 1 });
  } else {
    // paused / menus: keep ambient visuals alive
    updateWorldAmbient(dtReal);
  }
  updateFx(dt);
  if (G.state === 'title') {
    const a = now * 0.00006;
    camera.position.set(Math.sin(a) * 34, 13 + Math.sin(a * 2) * 2, Math.cos(a) * 34);
    camera.lookAt(0, 3, 0);
  } else updateCamera(dtReal);
  // shadows follow player
  G.sun.position.copy(P.pos).add(v3(40, 60, -55).multiplyScalar(0.9)); G.sun.target.position.copy(P.pos);
  G.cloudSea.position.x = camera.position.x; G.cloudSea.position.z = camera.position.z;
  if (G.quality >= 1) composer.render(); else renderer.render(scene, camera);
  G.ui.update(dtReal);
  G.ui.drawOverlay(camera);
  updateMusic();
  endFrame();
}
function updateWorldAmbient(dt) {
  for (const g of G.puffs) g.position.x += g.userData.speed * dt;
}
setPanel('titlePanel');
requestAnimationFrame(frame);
window.__G = G; window.__input = input;

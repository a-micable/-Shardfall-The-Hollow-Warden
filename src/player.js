import * as THREE from 'three';
import { G, clamp, damp, dampAngle, angleDiff, mat, glow, shadowAll, v3, rand, distXZ } from './state.js';
import { moveBody } from './physics.js';
import { held, hit, rel, input } from './input.js';
import { sfx } from './audio.js';
import { burst, ringBurst, shake, popText, flash } from './fx.js';
import { hitArea } from './world.js';

const GRAV = 38, WALK = 8.5, SPRINT = 12.5;
const JUMPS = [13, 15.5, 19];
const COMBO = [
  { dur: 0.42, hs: 0.11, he: 0.24, dmg: 14, lunge: 5, poise: 12, from: [Math.PI / 2 - 0.15, -1.8], to: [Math.PI / 2 - 0.15, 1.6] },
  { dur: 0.44, hs: 0.11, he: 0.25, dmg: 16, lunge: 5, poise: 14, from: [Math.PI / 2 + 0.1, 1.6], to: [Math.PI / 2 + 0.1, -1.8] },
  { dur: 0.62, hs: 0.2, he: 0.33, dmg: 28, lunge: 7.5, poise: 30, from: [-0.6, 0], to: [Math.PI / 2 + 0.55, 0] },
];

export class Player {
  constructor(scene) {
    this.pos = G.spawn.clone(); this.vel = v3();
    this.radius = 0.45; this.height = 1.7;
    this.grounded = false; this.ground = null;
    this.facing = Math.PI; this.model = this.buildModel(); scene.add(this.model);
    this.maxHp = 100; this.hp = 100; this.maxSta = 100; this.sta = 100; this.staDelay = 0;
    this.focus = 0; this.maxFlasks = 3; this.flasks = 3; this.dmgMul = 1; this.level = 1;
    this.action = 'none'; this.actT = 0; this.combo = 0; this.comboQueued = false; this.comboReset = 0;
    this.hitSet = new Set();
    this.jumpChain = 0; this.sinceLand = 9; this.coyote = 0; this.jumpBuf = 0;
    this.hoverFuel = 1.1; this.hovering = false; this.longJump = false; this.airSpinUsed = false; this.discBoostUsed = false;
    this.invuln = 0; this.charge = 0; this.spellCd = 0; this.shiftT = 0; this.poundJump = 0; this.squash = 0;
    this.safePos = this.pos.clone(); this.safeT = 0;
    this.trailPts = []; this.buildTrail(scene); this.buildScarf(scene); this.buildDisc(scene);
    this.flip = 0; this.dead = false; this.lastHurt = 0;
  }

  // ---------------- model ----------------
  buildModel() {
    const root = new THREE.Group();
    const body = new THREE.Group(); body.position.y = 0.85; root.add(body); this.body = body;
    const shell = mat(0xf2ede4, { roughness: 0.45, flatShading: false });
    const teal = mat(0x2fb3a8, { roughness: 0.5, flatShading: false });
    const dark = mat(0x1a1c2e, { roughness: 0.25, flatShading: false });
    const brass = mat(0xd9a441, { metalness: 0.8, roughness: 0.3, flatShading: false });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.33, 0.32, 4, 12), shell); torso.position.y = 0.05; body.add(torso);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.06, 6, 16), teal); belt.rotation.x = Math.PI / 2; belt.position.y = -0.12; body.add(belt);
    const chest = new THREE.Mesh(new THREE.CircleGeometry(0.11, 12), glow(0x5ff6ff, 2.5)); chest.position.set(0, 0.12, 0.335); body.add(chest); this.chestLight = chest;
    const head = new THREE.Group(); head.position.y = 0.62; body.add(head); this.head = head;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 14), shell); skull.scale.set(1.08, 0.95, 1); head.add(skull);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 12, -1.2, 2.4, 0.75, 1.3), dark); visor.position.z = 0.09; head.add(visor);
    this.eyes = [];
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.09, 2, 8), glow(0x6ff0ff, 3.2)); e.position.set(s * 0.11, 0.03, 0.375); head.add(e); this.eyes.push(e);
      const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.1, 10), teal); ear.rotation.z = Math.PI / 2; ear.position.set(s * 0.38, 0, 0); head.add(ear);
    }
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3), brass); ant.position.set(0.12, 0.42, -0.05); ant.rotation.z = -0.3; head.add(ant);
    const antTip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), glow(0xffb340, 3)); antTip.position.set(0.17, 0.56, -0.05); head.add(antTip);
    // arms
    this.arms = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(s * 0.43, 0.18, 0); body.add(sh);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.22, 3, 8), shell); arm.position.y = -0.18; sh.add(arm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), teal); hand.position.y = -0.38; sh.add(hand);
      this.arms.push(sh);
    }
    // legs
    this.legs = []; this.jets = [];
    for (const s of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(s * 0.17, -0.38, 0); body.add(hip);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.25, 8), dark); leg.position.y = -0.12; hip.add(leg);
      const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.12, 3, 8), teal); boot.rotation.x = Math.PI / 2; boot.position.set(0, -0.32, 0.04); hip.add(boot);
      const jet = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5, 8), new THREE.MeshBasicMaterial({ color: 0x8ff6ff, transparent: true, opacity: 0.9, toneMapped: false }));
      jet.rotation.x = Math.PI; jet.position.y = -0.62; jet.visible = false; hip.add(jet); this.jets.push(jet);
      this.legs.push(hip);
    }
    // staff
    const sp = new THREE.Group(); sp.position.set(-0.42, 0.0, 0.12); sp.rotation.order = 'YXZ'; body.add(sp); this.staffPivot = sp;
    const staff = new THREE.Group(); sp.add(staff);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.5, 8), mat(0x8a3a2a, { roughness: 0.6 })); rod.position.y = 0.6; staff.add(rod);
    for (const y of [-0.62, 1.82]) { const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.28, 10), brass); cap.position.y = y; staff.add(cap); }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), new THREE.MeshStandardMaterial({ color: 0xffd36f, emissive: 0xffa020, emissiveIntensity: 0.6 })); gem.position.y = 2.0; staff.add(gem); this.staffGem = gem;
    const grip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), teal); staff.add(grip);
    this.staffTip = new THREE.Object3D(); this.staffTip.position.y = 1.95; staff.add(this.staffTip);
    this.staffMid = new THREE.Object3D(); this.staffMid.position.y = 0.7; staff.add(this.staffMid);
    shadowAll(root, true, false);
    // blob shadow for readability while airborne
    const blob = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.renderOrder = 2; G.scene.add(blob); this.blob = blob;
    return root;
  }

  buildTrail(scene) {
    const N = 16; this.trailN = N;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    geo.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(N * 2), 1));
    const idx = []; for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(idx);
    this.trailMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { color: { value: new THREE.Color(0xffd890) } },
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA=alpha; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 color; varying float vA; void main(){ gl_FragColor=vec4(color*1.6, vA*0.75); }',
    });
    this.trail = new THREE.Mesh(geo, this.trailMat); this.trail.frustumCulled = false; scene.add(this.trail);
  }

  buildScarf(scene) {
    const N = 8; this.scarf = [];
    for (let i = 0; i < N; i++) this.scarf.push({ p: this.pos.clone().add(v3(0, 1.4, 0)), o: this.pos.clone().add(v3(0, 1.4, 0)) });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    const idx = []; for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(idx);
    this.scarfMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xe8443a, side: THREE.DoubleSide, roughness: 0.8 }));
    this.scarfMesh.frustumCulled = false; this.scarfMesh.castShadow = true; scene.add(this.scarfMesh);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 6, 14), mat(0xe8443a)); ring.rotation.x = Math.PI / 2; ring.position.y = 0.4; this.body.add(ring);
  }

  buildDisc(scene) {
    const g = new THREE.Group();
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 20), mat(0x2fb3a8, { metalness: 0.5, roughness: 0.3 })); g.add(d);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 6, 24), glow(0x8ff6ff, 2.5)); rim.rotation.x = Math.PI / 2; g.add(rim);
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), glow(0xffd36f, 2)); g.add(c);
    g.visible = false; scene.add(g);
    this.disc = { mesh: g, active: false, vel: v3(), t: 0, phase: 'out', hit: new Set() };
  }

  // ---------------- helpers ----------------
  get busy() { return ['attack', 'heavyCharge', 'heavy', 'roll', 'flask', 'hurt', 'pound', 'poundLand', 'airSpin', 'cast'].includes(this.action); }
  get pips() { return Math.floor(this.focus / 100); }
  useSta(n) { this.sta -= n; this.staDelay = 0.55; if (this.sta < -15) this.sta = -15; }
  canSta() { return this.sta > 0; }
  heal(n) { this.hp = Math.min(this.maxHp, this.hp + n); }
  addFocus(n) { const before = this.pips; this.focus = Math.min(300, this.focus + n); if (this.pips > before) { sfx.ui(); burst(this.pos.clone().add(v3(0, 1.2, 0)), { count: 10, color: 0xffd36f, speed: 3 }); } }
  setAction(a) { this.action = a; this.actT = 0; this.hitSet.clear(); }
  forward() { return v3(Math.sin(this.facing), 0, Math.cos(this.facing)); }
  chest() { return this.pos.clone().add(v3(0, 1.0, 0)); }

  moveInput() {
    let x = 0, z = 0;
    if (held('up')) z += 1; if (held('down')) z -= 1; if (held('left')) x -= 1; if (held('right')) x += 1;
    if (input.pad && (input.pad.lx || input.pad.ly)) { x = input.pad.lx; z = -input.pad.ly; }
    const len = Math.hypot(x, z);
    if (len < 0.01) return { dir: v3(), mag: 0 };
    const m = Math.min(1, len); x /= len; z /= len;
    const yaw = G.camYaw;
    const f = v3(-Math.sin(yaw), 0, -Math.cos(yaw)), r = v3(Math.cos(yaw), 0, -Math.sin(yaw));
    return { dir: f.multiplyScalar(z).add(r.multiplyScalar(x)).normalize(), mag: m };
  }

  // ---------------- update ----------------
  update(dt) {
    if (this.dead) { this.animate(dt); return; }
    const mi = this.moveInput();
    const lock = G.lockTarget && !G.lockTarget.dead ? G.lockTarget : null;
    this.invuln = Math.max(0, this.invuln - dt);
    this.spellCd = Math.max(0, this.spellCd - dt);
    this.poundJump = Math.max(0, this.poundJump - dt);
    this.actT += dt;
    this.comboReset -= dt; if (this.comboReset <= 0 && this.action !== 'attack') this.combo = 0;

    // stamina
    this.staDelay -= dt;
    const sprinting = held('sprint') && this.shiftT > 0.2 && mi.mag > 0.1 && !this.busy && this.sta > 0 && this.grounded;
    if (sprinting) { this.sta -= 16 * dt; this.staDelay = 0.4; }
    else if (this.staDelay <= 0) this.sta = Math.min(this.maxSta, this.sta + (this.action === 'flask' ? 12 : 40) * dt);

    // shift tap = dodge, hold = sprint
    if (held('sprint')) this.shiftT += dt;
    let dodgePress = hit('dodge');
    if (rel('sprint')) { if (this.shiftT < 0.2) dodgePress = true; this.shiftT = 0; }
    if (!held('sprint')) this.shiftT = 0;

    // --- actions input
    const free = !this.busy;
    if (dodgePress && this.grounded && (free || this.canCancel()) && this.canSta()) this.startRoll(mi, lock);
    if (hit('attack')) {
      if (!this.grounded && !this.airSpinUsed && (free || this.action === 'none')) this.startAirSpin();
      else if (this.grounded) {
        if (free && this.canSta()) this.startAttack(0, lock);
        else if (this.action === 'attack' && this.actT > 0.12) this.comboQueued = true;
      }
    }
    if (hit('heavy') && this.grounded && (free || this.canCancel()) && this.canSta()) { this.setAction('heavyCharge'); this.charge = 0; sfx.enemyWindup(); }
    if (hit('flask') && free && this.grounded) {
      if (this.flasks > 0) { this.setAction('flask'); this.flaskDone = false; } else { sfx.denied(); popText(this.chest().add(v3(0, 0.8, 0)), 'No flasks', '#bbb', 18); }
    }
    if (hit('spell') && !this.busy) this.castImmobilize(lock);
    if (hit('interact')) {
      const sh = G.shrines.find((s) => s.pos.distanceTo(this.pos) < 3.2);
      if (sh && this.grounded && free) G.onRest(sh);
      else if (!this.disc.active) this.throwDisc(lock);
    }
    if (hit('crouch') && !this.grounded && !['pound', 'roll'].includes(this.action)) this.startPound();

    // --- per-action logic
    let speedMul = 1, canSteer = !this.busy, faceLock = !!lock;
    const a = this.action;
    if (a === 'attack') {
      const C = COMBO[this.combo];
      speedMul = 0;
      if (this.actT < 0.14) { const f = this.forward(); this.vel.x = f.x * C.lunge; this.vel.z = f.z * C.lunge; }
      else { this.vel.x *= Math.exp(-12 * dt); this.vel.z *= Math.exp(-12 * dt); }
      if (this.actT >= C.hs && this.actT <= C.he) this.doHits(2.7, 1.15, C.dmg, C.poise, 10);
      if (this.actT >= C.hs && this.actT - dt < C.hs) sfx.swing(1 + this.combo * 0.2);
      if (this.comboQueued && this.actT >= C.he + 0.05 && this.combo < 2 && this.canSta()) this.startAttack(this.combo + 1, lock);
      else if (this.actT >= C.dur) { this.setAction('none'); this.comboReset = 0.35; this.combo = (this.combo + 1) % 3; if (this.combo === 0) this.comboReset = 0; }
    } else if (a === 'heavyCharge') {
      speedMul = 0.25; canSteer = true; faceLock = true;
      this.charge = Math.min(1, this.charge + dt / 0.9);
      if (this.charge >= 1 && this.actT - dt < 0.9) { sfx.ui(); burst(this.staffTip.getWorldPosition(v3()), { count: 14, color: 0xffd36f, speed: 4 }); }
      if (Math.random() < dt * 30) burst(this.staffTip.getWorldPosition(v3()), { count: 1, color: this.pips ? 0xffb340 : 0xffffff, speed: 1.5, gravity: -3, size: 0.09 });
      if (!held('heavy')) this.releaseHeavy();
    } else if (a === 'heavy') {
      speedMul = 0;
      if (this.actT < 0.2) { const f = this.forward(); this.vel.x = f.x * 6; this.vel.z = f.z * 6; } else { this.vel.x *= Math.exp(-10 * dt); this.vel.z *= Math.exp(-10 * dt); }
      if (this.actT >= 0.27 && this.actT <= 0.4) {
        const h = this.heavyData;
        const landed = this.doHits(h.range, 1.6, h.dmg, h.poise, 0);
        if (this.actT - dt < 0.27) {
          sfx.heavySwing(); shake(0.25 + h.pips * 0.12);
          const tip = this.pos.clone().add(this.forward().multiplyScalar(2.2));
          ringBurst(tip, h.pips ? 0xffb340 : 0xfff0d0, 20 + h.pips * 10, 8 + h.pips * 3);
          hitArea(tip, h.range * 0.7);
        }
      }
      if (this.actT >= 0.72) this.setAction('none');
    } else if (a === 'roll') {
      speedMul = 0;
      const k = 1 - this.actT / 0.5;
      const sp = 4 + 11 * Math.max(0, k);
      this.vel.x = this.rollDir.x * sp; this.vel.z = this.rollDir.z * sp;
      if (this.actT >= 0.5) this.setAction('none');
    } else if (a === 'flask') {
      speedMul = 0.25; canSteer = true;
      if (this.actT > 0.5 && !this.flaskDone) {
        this.flaskDone = true; this.flasks--; this.heal(45); sfx.heal();
        popText(this.chest().add(v3(0, 0.9, 0)), '+45', '#7dffb0', 24);
        burst(this.chest(), { count: 24, color: 0x7dffb0, speed: 3, gravity: -4, life: 1 });
      }
      if (this.actT >= 1.0) this.setAction('none');
    } else if (a === 'hurt') {
      speedMul = 0; this.vel.x *= Math.exp(-6 * dt); this.vel.z *= Math.exp(-6 * dt);
      if (this.actT >= 0.38) this.setAction('none');
    } else if (a === 'pound') {
      speedMul = 0;
      if (this.actT < 0.22) { this.vel.set(0, 0, 0); }
      else { this.vel.y = -48; }
    } else if (a === 'poundLand') {
      speedMul = 0; this.vel.x = 0; this.vel.z = 0;
      if (this.actT > 0.28) this.setAction('none');
    } else if (a === 'airSpin') {
      speedMul = 0.9; canSteer = true;
      this.doHits(2.4, 1.2, 12, 8, 8, true);
      if (this.actT >= 0.38) this.setAction('none');
    } else if (a === 'cast') {
      speedMul = 0; this.vel.x *= Math.exp(-10 * dt); this.vel.z *= Math.exp(-10 * dt);
      if (this.actT > 0.35) this.setAction('none');
    }
    if (this.grounded && ['airSpin'].includes(this.action)) this.setAction('none');

    // --- locomotion
    const maxSp = (sprinting ? SPRINT : WALK) * mi.mag * speedMul;
    const tx = mi.dir.x * maxSp, tz = mi.dir.z * maxSp;
    if (speedMul > 0) {
      let k = this.grounded ? 14 : (this.longJump ? 0.35 : 4.5);
      if (!this.grounded && mi.mag < 0.1) k = this.longJump ? 0.1 : 1.2;
      this.vel.x = damp(this.vel.x, tx, k, dt); this.vel.z = damp(this.vel.z, tz, k, dt);
    }
    // facing
    if (faceLock && lock && (this.action !== 'roll') && !(sprinting)) {
      const d = lock.pos.clone().sub(this.pos);
      this.facing = dampAngle(this.facing, Math.atan2(d.x, d.z), 14, dt);
    } else if ((canSteer || this.action === 'none') && mi.mag > 0.1 && speedMul > 0) {
      this.facing = dampAngle(this.facing, Math.atan2(mi.dir.x, mi.dir.z), this.grounded ? 15 : 6, dt);
    }

    // --- jumping
    this.jumpBuf = hit('jump') ? 0.13 : Math.max(0, this.jumpBuf - dt);
    this.coyote = this.grounded ? 0.12 : Math.max(0, this.coyote - dt);
    this.sinceLand += dt;
    const canJump = !['roll', 'flask', 'hurt', 'pound', 'heavy', 'heavyCharge', 'cast'].includes(this.action) || (this.action === 'poundLand');
    if (this.jumpBuf > 0 && this.coyote > 0 && canJump) this.doJump(mi);
    else if (hit('jump') && !this.grounded && this.disc.active && !this.discBoostUsed && this.disc.mesh.position.distanceTo(this.pos.clone().add(v3(0, 0.5, 0))) < 2.6) this.discBoost();

    // gravity / hover
    this.hovering = false;
    if (!this.grounded && this.action !== 'pound') {
      let g = GRAV;
      if (this.vel.y > 0 && !held('jump') && !this.padBoost && !this.longJump) g *= 2.3;
      this.vel.y -= g * dt;
      if (held('jump') && this.vel.y < 0.5 && this.hoverFuel > 0 && this.action !== 'roll' && !this.longJump) {
        this.hovering = true; this.hoverFuel -= dt;
        this.vel.y = damp(this.vel.y, this.hoverFuel > 0.85 ? 1.6 : -0.8, 10, dt);
        if (Math.random() < dt * 40) for (const j of this.jets) burst(j.getWorldPosition(v3()), { count: 1, color: 0x8ff6ff, speed: 3, dir: v3(0, -1, 0), spread: 0.3, gravity: 0, life: 0.25, size: 0.08 });
        if (Math.random() < dt * 8) sfx.hover();
      }
      this.vel.y = Math.max(this.vel.y, -45);
    } else if (this.grounded) this.vel.y = -2;

    // --- integrate
    const wasGrounded = this.grounded;
    const fallVel = this.vel.y;
    moveBody(this, dt);
    if (this.yawCarry) { this.facing += this.yawCarry; G.camYaw += this.yawCarry; this.yawCarry = 0; }
    if (this.grounded && !wasGrounded) this.onLand(fallVel);
    if (!this.grounded && wasGrounded && this.vel.y <= 0) { /* walked off */ }

    // safe position for void respawn
    this.safeT -= dt;
    if (this.grounded && this.ground && !this.ground.moving && !this.ground.temporary && !this.ground.bounce && !this.ground.spin && this.safeT <= 0) {
      const g = this.ground; let inner = true;
      if (g.kind === 'cyl') inner = Math.hypot(this.pos.x - g.x, this.pos.z - g.z) < g.r - 1.2;
      else inner = Math.abs(this.pos.x - g.x) < g.hx - 0.8 && Math.abs(this.pos.z - g.z) < g.hz - 0.8;
      if (inner) { this.safePos.copy(this.pos); this.safeT = 0.3; }
    }
    if (this.pos.y < -26) this.voidOut();

    // stomp enemies
    if (this.vel.y < -2 || this.action === 'pound') this.checkStomp();
    // hazards
    this.checkHazards(dt);
    this.updateDisc(dt);
    this.animate(dt, mi, sprinting);
  }

  canCancel() { return (this.action === 'attack' && this.actT > COMBO[this.combo].he + 0.02) || this.action === 'poundLand' || (this.action === 'heavy' && this.actT > 0.5); }

  doJump(mi) {
    this.jumpBuf = 0; this.coyote = 0; this.longJump = false; this.padBoost = false;
    this.grounded = false; this.ground = null;
    if (this.action === 'poundLand' || this.poundJump > 0) {
      this.setAction('none'); this.vel.y = 20; this.jumpChain = 3; sfx.jump(3); this.flip = 1;
      burst(this.pos, { count: 14, color: 0xffffff, speed: 5, upBias: 0 });
      return;
    }
    if (this.busy) this.setAction('none');
    const speed = Math.hypot(this.vel.x, this.vel.z);
    if (held('crouch') && speed > 4) {
      const f = this.forward();
      this.vel.x = f.x * 17.5; this.vel.z = f.z * 17.5; this.vel.y = 10.5;
      this.longJump = true; this.jumpChain = 0; sfx.jump(2); sfx.dodge();
      burst(this.pos, { count: 10, color: 0xffffff, speed: 4, upBias: 0 });
      return;
    }
    if (this.sinceLand < 0.32 && this.jumpChain < 3 && speed > 3) this.jumpChain++;
    else this.jumpChain = 1;
    this.vel.y = JUMPS[this.jumpChain - 1];
    if (this.jumpChain === 3) { this.flip = 1; burst(this.pos, { count: 16, color: 0xfff3c4, speed: 6, upBias: 0 }); popText(this.pos.clone().add(v3(0, 2.4, 0)), 'Yahoo!', '#fff3c4', 18, 0.6); }
    sfx.jump(this.jumpChain);
    this.squash = -0.25;
  }

  discBoost() {
    this.discBoostUsed = true; this.vel.y = 15.5; this.hoverFuel = Math.max(this.hoverFuel, 0.6);
    this.disc.phase = 'back'; sfx.bounce();
    burst(this.disc.mesh.position, { count: 16, color: 0x8ff6ff, speed: 6 });
    popText(this.disc.mesh.position, 'Boost!', '#8ff6ff', 18, 0.6);
  }

  onLand(fallVel) {
    this.sinceLand = 0; this.longJump = false; this.airSpinUsed = false; this.discBoostUsed = false; this.hoverFuel = 1.1; this.flip = 0;
    if (this.jumpChain === 3) this.jumpChain = 0;
    const g = this.ground;
    if (g && g.bounce) {
      this.vel.y = g.bounce; this.grounded = false; this.ground = null; this.padBoost = true; this.jumpChain = 0;
      const p = G.pads.find((q) => q.c === g); if (p) p.squash = 1;
      sfx.bounce(); burst(this.pos, { count: 14, color: 0xff7aa8, speed: 6 });
      if (this.action === 'pound') { this.vel.y = g.bounce * 1.15; this.setAction('none'); }
      return;
    }
    if (g && g.crumble && g.crumble.phase === 'idle') { g.crumble.phase = 'shaking'; g.crumble.t = 0; }
    if (this.action === 'pound') {
      this.setAction('poundLand'); this.poundJump = 0.3;
      sfx.bigLand(); shake(0.45); ringBurst(this.pos, 0xffffff, 28, 10);
      burst(this.pos, { count: 20, color: 0xd8c4a8, speed: 6, size: 0.18 });
      hitArea(this.pos, 2.6, 'pound');
      for (const e of G.enemies) {
        if (e.dead) continue;
        const d = distXZ(e.pos, this.pos);
        if (d < 4 + e.radius && Math.abs(e.pos.y - this.pos.y) < 2) {
          const dir = e.pos.clone().sub(this.pos).setY(0).normalize();
          e.damage(26 * this.dmgMul, { poise: 30, knock: dir.multiplyScalar(8), from: this.pos });
        }
      }
      return;
    }
    if (fallVel < -24) { sfx.bigLand(); burst(this.pos, { count: 10, color: 0xd8c4a8, speed: 4, size: 0.15 }); this.squash = 0.35; }
    else if (fallVel < -8) { sfx.land(); this.squash = 0.2; burst(this.pos, { count: 5, color: 0xe8dcc8, speed: 2.5, size: 0.1, upBias: 0 }); }
    this.padBoost = false;
  }

  startRoll(mi, lock) {
    this.setAction('roll'); this.useSta(20); sfx.dodge();
    this.rollDir = mi.mag > 0.1 ? mi.dir.clone() : this.forward().multiplyScalar(-1);
    if (mi.mag > 0.1 && !lock) this.facing = Math.atan2(mi.dir.x, mi.dir.z);
    if (mi.mag > 0.1 && lock) this.rollFacing = Math.atan2(mi.dir.x, mi.dir.z);
    this.combo = 0; this.comboQueued = false;
  }
  get iframes() { return this.action === 'roll' && this.actT > 0.02 && this.actT < 0.38; }

  startAttack(i, lock) {
    this.setAction('attack'); this.combo = i; this.comboQueued = false; this.useSta(11);
    if (lock) { const d = lock.pos.clone().sub(this.pos); this.facing = Math.atan2(d.x, d.z); }
    else {
      const mi = this.moveInput();
      if (mi.mag > 0.1) this.facing = Math.atan2(mi.dir.x, mi.dir.z);
      else { // soft auto-aim
        const t = this.nearestEnemy(4.5, 0.2); if (t) { const d = t.pos.clone().sub(this.pos); this.facing = Math.atan2(d.x, d.z); }
      }
    }
    this.trailPts.length = 0;
  }
  releaseHeavy() {
    const pips = this.charge >= 0.5 ? this.pips : 0;
    if (pips) this.focus -= pips * 100;
    const dmg = (26 + this.charge * 30 + pips * 34) * this.dmgMul;
    this.heavyData = { dmg, pips, range: 3.0 + pips * 0.5, poise: 40 + this.charge * 30 + pips * 30 };
    this.setAction('heavy'); this.useSta(24); this.trailPts.length = 0;
    if (pips) { popText(this.chest().add(v3(0, 1, 0)), ['', 'FOCUS I', 'FOCUS II', 'FOCUS III'][pips], '#ffcf5a', 22); flash(0.25, '255,200,90'); }
  }
  startAirSpin() { this.setAction('airSpin'); this.airSpinUsed = true; this.vel.y = Math.max(this.vel.y, 5); sfx.swing(1.3); this.trailPts.length = 0; }
  startPound() { this.setAction('pound'); this.longJump = false; this.flip = 0; sfx.swing(0.6); }

  nearestEnemy(range, minDot = 0.3) {
    let best = null, bd = Infinity; const f = this.forward();
    for (const e of G.enemies) {
      if (e.dead) continue;
      const d = e.pos.clone().sub(this.pos); d.y = 0; const dist = d.length();
      if (dist > range + e.radius) continue;
      if (d.normalize().dot(f) < minDot) continue;
      if (dist < bd) { bd = dist; best = e; }
    }
    return best;
  }

  doHits(range, arcCos, dmg, poise, focusGain, spin = false) {
    const f = this.forward(); let landed = false;
    for (const e of G.enemies) {
      if (e.dead || this.hitSet.has(e)) continue;
      const d = e.pos.clone().sub(this.pos); const dy = d.y; d.y = 0;
      const dist = d.length();
      if (dist > range + e.radius) continue;
      if (dy < -2 || dy > 1.6 + (e.height || 2)) continue;
      if (!spin && dist > 0.6 && d.normalize().dot(f) < Math.cos(arcCos)) continue;
      this.hitSet.add(e); landed = true;
      const dir = e.pos.clone().sub(this.pos).setY(0).normalize();
      const res = e.damage(dmg * this.dmgMul * (e.staggered ? 1.6 : 1), { poise, knock: dir.clone().multiplyScalar(4), from: this.pos, crit: e.staggered });
      if (res !== false) {
        this.addFocus(focusGain);
        G.hitStop = Math.max(G.hitStop, dmg > 30 ? 0.12 : 0.055);
        shake(dmg > 30 ? 0.35 : 0.14);
        const hp = e.pos.clone().add(v3(0, Math.min(1.2, (e.height || 2) * 0.5), 0)).addScaledVector(dir, -e.radius * 0.7);
        burst(hp, { count: dmg > 30 ? 26 : 12, color: 0xfff0b0, speed: 9, size: 0.12, life: 0.35 });
        sfx[dmg > 30 ? 'bigHit' : 'hit']();
      }
    }
    // crates
    hitArea(this.pos.clone().add(f.multiplyScalar(spin ? 0 : 1.2)).add(v3(0, 0.6, 0)), spin ? 1.8 : 1.4);
    return landed;
  }

  castImmobilize(lock) {
    if (this.spellCd > 0) { sfx.denied(); popText(this.chest().add(v3(0, 1, 0)), `${Math.ceil(this.spellCd)}s`, '#9aa', 18, 0.6); return; }
    const t = lock || this.nearestEnemy(18, 0.4);
    if (!t) { sfx.denied(); popText(this.chest().add(v3(0, 1, 0)), 'No target', '#9aa', 18, 0.6); return; }
    this.spellCd = 15; this.setAction('cast'); sfx.freeze();
    const d = t.pos.clone().sub(this.pos); this.facing = Math.atan2(d.x, d.z);
    const from = this.chest(), to = t.pos.clone().add(v3(0, (t.height || 2) * 0.5, 0));
    for (let i = 0; i <= 14; i++) burst(from.clone().lerp(to, i / 14), { count: 2, color: 0xffd36f, speed: 1.5, gravity: 0, life: 0.6, size: 0.12 });
    t.freeze(t.isBoss ? 2.2 : 3.5);
    popText(to.clone().add(v3(0, 0.8, 0)), 'IMMOBILIZED', '#ffd36f', 20, 1.2);
  }

  throwDisc(lock) {
    const D = this.disc; D.active = true; D.phase = 'out'; D.t = 0; D.hit.clear();
    let dir = this.forward();
    if (lock) dir = lock.pos.clone().add(v3(0, 0.8, 0)).sub(this.chest()).normalize();
    else { dir.y = 0.0; }
    D.vel.copy(dir).multiplyScalar(24);
    D.mesh.position.copy(this.chest()).addScaledVector(this.forward(), 0.6);
    D.mesh.visible = true; sfx.throwDisc();
    if (this.action === 'none') { this.arms[0].userData.throwT = 0.25; }
  }
  updateDisc(dt) {
    const D = this.disc; if (!D.active) return;
    D.t += dt; D.mesh.rotation.y += dt * 25;
    const p = D.mesh.position;
    if (D.phase === 'out') {
      p.addScaledVector(D.vel, dt); D.vel.multiplyScalar(Math.exp(-3.2 * dt));
      if (D.t > 0.42) { D.phase = held('interact') && D.t < 1.4 ? 'hold' : 'back'; }
    } else if (D.phase === 'hold') {
      p.y += Math.sin(D.t * 10) * 0.004;
      if (!held('interact') || D.t > 1.6) D.phase = 'back';
    } else {
      const target = this.chest(); const d = target.clone().sub(p); const dist = d.length();
      if (dist < 0.8) { D.active = false; D.mesh.visible = false; return; }
      p.addScaledVector(d.normalize(), Math.min(dist, dt * 30));
    }
    if (Math.random() < dt * 30) burst(p, { count: 1, color: 0x8ff6ff, speed: 0.5, gravity: 0, life: 0.25, size: 0.07 });
    for (const e of G.enemies) {
      if (e.dead || D.hit.has(e)) continue;
      const c = e.pos.clone().add(v3(0, (e.height || 2) * 0.5, 0));
      if (c.distanceTo(p) < e.radius + 0.7 + (e.height || 2) * 0.3) {
        D.hit.add(e); e.damage(7 * this.dmgMul, { poise: 18, knock: D.vel.clone().setY(0).normalize().multiplyScalar(3), from: p, stun: 0.6 });
        this.addFocus(6); sfx.hit(); burst(p, { count: 10, color: 0x8ff6ff, speed: 6 });
        if (D.phase === 'out') D.phase = 'back';
      }
    }
    hitArea(p, 0.6);
  }

  checkStomp() {
    for (const e of G.enemies) {
      if (e.dead || e.isBoss || !e.stompable) continue;
      const top = e.pos.y + e.height;
      if (distXZ(e.pos, this.pos) < e.radius + 0.4 && this.pos.y < top + 0.5 && this.pos.y > top - 1.3) {
        const pound = this.action === 'pound';
        e.damage((pound ? 40 : 20) * this.dmgMul, { poise: 40, knock: v3(), from: this.pos, stun: 0.8 });
        this.vel.y = held('jump') ? 17 : 12; this.pos.y = top + 0.05; this.setAction('none');
        this.airSpinUsed = false; this.hoverFuel = 1.1;
        sfx.bounce(); burst(this.pos, { count: 14, color: 0xffffff, speed: 5 }); G.hitStop = 0.05;
        popText(this.pos.clone().add(v3(0, 0.5, 0)), 'STOMP', '#ffffff', 18, 0.6);
        this.addFocus(15);
      }
    }
  }

  checkHazards(dt) {
    for (const h of G.hazards) {
      if (h.kind !== 'sweeper') continue;
      const dx = Math.cos(h.ang), dz = -Math.sin(h.ang);
      // bar local +x rotated by ang about Y → world dir (cos a, 0, -sin a)
      const rx = this.pos.x - h.x, rz = this.pos.z - h.z;
      const t = clamp(rx * dx + rz * dz, 0.5, h.len + 0.5);
      const cx = h.x + dx * t, cz = h.z + dz * t;
      const d = Math.hypot(this.pos.x - cx, this.pos.z - cz);
      const feet = this.pos.y - h.y;
      if (d < 0.75 && feet < 1.25 && feet > -0.5) {
        const away = v3(this.pos.x - cx, 0, this.pos.z - cz).normalize();
        const tang = v3(-dz, 0, dx).multiplyScalar(Math.sign(h.speed) * -1);
        this.takeHit(12, null, { knock: tang.add(away).normalize().multiplyScalar(13), up: 7, hazard: true });
      }
    }
  }

  takeHit(dmg, from, o = {}) {
    if (this.dead || G.state !== 'play') return 'none';
    if (this.iframes && !o.hazard) {
      if (this.actT < 0.24 && !this.perfectCd) {
        this.perfectCd = true; setTimeout(() => (this.perfectCd = false), 400);
        G.slowMo = 0.75; this.addFocus(60); sfx.perfect(); flash(0.3, '255,230,150');
        popText(this.chest().add(v3(0, 1.1, 0)), 'PERFECT DODGE', '#ffe28a', 24, 1);
        burst(this.chest(), { count: 30, color: 0xffe28a, speed: 7, gravity: 0, life: 0.6 });
        return 'perfect';
      }
      return 'dodged';
    }
    if (this.invuln > 0) return 'none';
    this.hp -= dmg; this.invuln = o.hazard ? 1.0 : 0.55; this.lastHurt = G.time;
    sfx.hurt(); shake(Math.min(0.8, 0.2 + dmg / 60)); flash(0.35, '255,60,60');
    G.hitStop = Math.max(G.hitStop, 0.07);
    burst(this.chest(), { count: 16, color: 0xff6060, speed: 6, size: 0.12 });
    popText(this.chest().add(v3(0, 0.9, 0)), `-${Math.round(dmg)}`, '#ff6b6b', 22);
    const kb = o.knock || (from ? this.pos.clone().sub(from).setY(0).normalize().multiplyScalar(7) : v3());
    this.vel.x = kb.x; this.vel.z = kb.z;
    if (o.up) { this.vel.y = o.up; this.grounded = false; this.ground = null; }
    if (this.action !== 'pound') this.setAction('hurt');
    this.combo = 0;
    if (this.hp <= 0) { this.hp = 0; this.die(); }
    return 'hit';
  }

  voidOut() {
    this.takeHitRaw(20);
    if (this.dead) return;
    this.pos.copy(this.safePos).add(v3(0, 0.5, 0)); this.vel.set(0, 0, 0);
    flash(0.5, '20,10,30'); this.invuln = 1;
    burst(this.pos, { count: 20, color: 0x8ff6ff, speed: 4 });
  }
  takeHitRaw(dmg) { this.hp -= dmg; sfx.hurt(); popText(this.chest().add(v3(0, 1, 0)), `-${dmg}`, '#ff6b6b', 22); if (this.hp <= 0) { this.hp = 0; this.die(); } }

  die() {
    if (this.dead) return;
    this.dead = true; this.action = 'dead'; this.actT = 0;
    sfx.death(); G.onPlayerDeath();
  }

  respawn(pos) {
    this.dead = false; this.action = 'none'; this.hp = this.maxHp; this.sta = this.maxSta; this.flasks = this.maxFlasks;
    this.pos.copy(pos); this.vel.set(0, 0, 0); this.invuln = 1.5; this.safePos.copy(pos);
    this.model.visible = true; this.body.rotation.set(0, 0, 0); this.disc.active = false; this.disc.mesh.visible = false;
  }

  // ---------------- animation ----------------
  animate(dt, mi = { mag: 0 }, sprinting = false) {
    const t = G.time, m = this.model, b = this.body, a = this.action;
    m.position.copy(this.pos);
    let face = this.facing;
    if (a === 'roll' && this.rollFacing !== undefined && G.lockTarget) face = this.rollFacing;
    m.rotation.y = face;
    if (a !== 'roll') this.rollFacing = undefined;
    const speed = Math.hypot(this.vel.x, this.vel.z);
    const runPhase = (this.runPhase = (this.runPhase || 0) + dt * speed * 1.55);
    // squash & stretch
    this.squash = damp(this.squash, 0, 10, dt);
    const sq = this.grounded ? this.squash : (this.vel.y > 4 ? -0.12 : 0);
    m.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
    // reset
    b.rotation.set(0, 0, 0); b.position.y = 0.85;
    let armL = [0, 0, 0], armR = [0, 0, 0], legA = 0, legB = 0, staff = [0.25, 0, 0.3], headTilt = 0;
    this.jets.forEach((j) => (j.visible = false));
    if (this.dead) {
      const k = Math.min(1, this.actT / 0.6);
      b.rotation.x = -k * 1.4; b.position.y = 0.85 - k * 0.5;
      this.applyPose(armL, armR, 0, 0, staff, 0);
      this.updateTrail(false); this.updateScarf(dt); this.updateBlob();
      return;
    }
    if (this.grounded && speed > 0.5 && !this.busy) {
      const s = Math.sin(runPhase), amp = Math.min(1, speed / 8) * (sprinting ? 1.25 : 1);
      legA = s * 0.9 * amp; legB = -s * 0.9 * amp;
      armL = [-s * 0.8 * amp, 0, 0.15]; armR = [s * 0.6 * amp, 0, -0.15];
      b.position.y = 0.85 + Math.abs(Math.cos(runPhase)) * 0.08 * amp;
      b.rotation.x = 0.12 * amp + (sprinting ? 0.15 : 0);
      staff = [0.6, 0, 0.4 + s * 0.1];
    } else if (this.grounded && !this.busy) {
      const br = Math.sin(t * 2.2) * 0.03; b.position.y = 0.85 + br; armL = [0, 0, 0.12 + br]; armR = [0, 0, -0.12 - br];
      staff = [0.15, 0, 0.25];
    }
    if (!this.grounded && !this.busy) {
      if (this.longJump) { b.rotation.x = 0.9; armL = [-2.6, 0, 0.3]; armR = [-2.6, 0, -0.3]; legA = 0.6; legB = 0.6; staff = [1.4, 0, 0.2]; }
      else if (this.hovering) {
        legA = 0.15; legB = 0.15; armL = [0, 0, 0.9]; armR = [0, 0, -0.9]; b.rotation.x = Math.sin(t * 20) * 0.03;
        this.jets.forEach((j) => { j.visible = true; j.scale.set(1, 0.8 + Math.random() * 0.6, 1); });
      } else {
        legA = this.vel.y > 0 ? -0.8 : 0.3; legB = this.vel.y > 0 ? 0.5 : -0.2;
        armL = [-1.2, 0, 0.7]; armR = [-0.8, 0, -0.7];
        if (this.jumpChain === 3 && this.flip > 0) { this.flip = Math.max(0, this.flip - dt * 1.6); b.rotation.x = (1 - this.flip) * Math.PI * 2; }
      }
    }
    if (a === 'attack') {
      const C = COMBO[this.combo];
      const k = clamp((this.actT - C.hs * 0.4) / (C.he - C.hs * 0.4), 0, 1), e = 1 - Math.pow(1 - k, 3);
      staff = [C.from[0] + (C.to[0] - C.from[0]) * e, C.from[1] + (C.to[1] - C.from[1]) * e, 0];
      b.rotation.y = -staff[1] * 0.25; b.rotation.x = this.combo === 2 ? e * 0.35 : 0.1;
      armR = [-1.3, 0, 0]; armL = [-0.6, 0, 0.3]; legA = 0.5; legB = -0.4;
    } else if (a === 'heavyCharge') {
      const wob = Math.sin(t * 40) * 0.02 * this.charge;
      staff = [-0.9 - this.charge * 0.3, 0.5, 0]; b.rotation.x = -0.25 * this.charge + wob; b.rotation.y = 0.4 * this.charge;
      armR = [-2.6, 0, 0]; armL = [-2.2, 0, 0.4]; legA = 0.6; legB = -0.5;
      this.staffGem.material.emissiveIntensity = 0.6 + this.charge * 4;
    } else if (a === 'heavy') {
      const k = clamp(this.actT / 0.33, 0, 1), e = 1 - Math.pow(1 - k, 4);
      staff = [-1.2 + (Math.PI / 2 + 0.8 + 1.2) * e, 0, 0]; b.rotation.x = -0.3 + e * 0.75;
      armR = [-2.4 + e * 1.4, 0, 0]; armL = [-2.0 + e * 1.2, 0, 0.3]; legA = 0.7; legB = -0.6;
    } else if (a === 'roll') {
      const k = clamp(this.actT / 0.45, 0, 1);
      b.rotation.x = k * Math.PI * 2; b.position.y = 0.55; armL = [-1.5, 0, 0.5]; armR = [-1.5, 0, -0.5]; legA = -1.2; legB = -1.2; staff = [0.6, 0, 0.3];
    } else if (a === 'flask') {
      armL = [-2.4, 0, -0.6]; headTilt = -0.4 * Math.sin(clamp(this.actT, 0, 1) * Math.PI); staff = [0.1, 0, 0.3];
    } else if (a === 'hurt') {
      b.rotation.x = -0.4; armL = [-0.5, 0, 0.9]; armR = [-0.5, 0, -0.9]; headTilt = 0.3;
    } else if (a === 'pound') {
      if (this.actT < 0.22) { b.rotation.x = (this.actT / 0.22) * Math.PI * 2; b.position.y = 0.6; }
      else { b.position.y = 0.6; legA = -1.4; legB = -1.4; armL = [-0.4, 0, 1.2]; armR = [-0.4, 0, -1.2]; }
      staff = [Math.PI, 0, 0];
    } else if (a === 'poundLand') {
      b.position.y = 0.5; legA = -1.2; legB = -1.2; armL = [0, 0, 1.4]; armR = [0, 0, -1.4];
    } else if (a === 'airSpin') {
      b.rotation.y = this.actT / 0.38 * Math.PI * 4; staff = [Math.PI / 2, 0, 0]; armR = [-1.5, 0, 0]; armL = [0, 0, 1.4];
    } else if (a === 'cast') {
      armL = [-1.6, 0, 0]; staff = [0.3, 0, 0.3];
    }
    if (a !== 'heavyCharge') this.staffGem.material.emissiveIntensity = damp(this.staffGem.material.emissiveIntensity, 0.6 + this.pips * 0.8, 6, dt);
    // throw anim
    if (this.arms[0].userData.throwT > 0) { this.arms[0].userData.throwT -= dt; armL = [-1.6, 0.6, 0.3]; }
    this.applyPose(armL, armR, legA, legB, staff, headTilt);
    // eyes blink + hurt flicker
    const blink = (t % 3.7) < 0.12 ? 0.15 : 1;
    this.eyes.forEach((e) => (e.scale.y = blink));
    m.visible = !(this.invuln > 0 && !this.dead && Math.floor(t * 20) % 2 === 0 && this.action !== 'roll');
    const attacking = (a === 'attack' && this.actT < COMBO[this.combo].he + 0.08) || (a === 'heavy' && this.actT < 0.5) || a === 'airSpin';
    this.trailMat.uniforms.color.value.set(a === 'heavy' && this.heavyData?.pips ? 0xffb340 : 0xcff8ff);
    this.updateTrail(attacking);
    this.updateScarf(dt);
    this.updateBlob();
    this.chestLight.material.emissiveIntensity = 1.5 + this.pips * 0.8 + Math.sin(t * 4) * 0.3;
  }
  applyPose(armL, armR, legA, legB, staff, headTilt) {
    const [L, R] = this.arms;
    L.rotation.set(armL[0], armL[1], armL[2]); R.rotation.set(armR[0], armR[1], armR[2]);
    this.legs[0].rotation.x = legA; this.legs[1].rotation.x = legB;
    this.staffPivot.rotation.set(staff[0], staff[1], staff[2]);
    this.head.rotation.x = headTilt;
  }
  updateTrail(on) {
    const N = this.trailN;
    if (on) {
      this.model.updateMatrixWorld(true);
      this.trailPts.unshift([this.staffTip.getWorldPosition(v3()), this.staffMid.getWorldPosition(v3())]);
      if (this.trailPts.length > N) this.trailPts.length = N;
    } else if (this.trailPts.length) { this.trailPts.pop(); }
    const pos = this.trail.geometry.attributes.position, al = this.trail.geometry.attributes.alpha;
    for (let i = 0; i < N; i++) {
      const q = this.trailPts[Math.min(i, this.trailPts.length - 1)];
      if (!q) { pos.setXYZ(i * 2, 0, -999, 0); pos.setXYZ(i * 2 + 1, 0, -999, 0); al.setX(i * 2, 0); al.setX(i * 2 + 1, 0); continue; }
      pos.setXYZ(i * 2, q[0].x, q[0].y, q[0].z); pos.setXYZ(i * 2 + 1, q[1].x, q[1].y, q[1].z);
      const f = i < this.trailPts.length ? 1 - i / N : 0; al.setX(i * 2, f); al.setX(i * 2 + 1, f * 0.1);
    }
    pos.needsUpdate = true; al.needsUpdate = true;
  }
  updateScarf(dt) {
    this.model.updateMatrixWorld(true);
    const anchor = this.body.localToWorld(v3(0, 0.4, -0.25));
    const S = this.scarf, seg = 0.17;
    S[0].p.copy(anchor); S[0].o.copy(anchor);
    const wind = v3(Math.sin(G.time * 1.3) * 0.6, 0, Math.cos(G.time * 0.9) * 0.4);
    for (let i = 1; i < S.length; i++) {
      const q = S[i]; const vx = (q.p.x - q.o.x) * 0.92, vy = (q.p.y - q.o.y) * 0.92, vz = (q.p.z - q.o.z) * 0.92;
      q.o.copy(q.p);
      q.p.x += vx + wind.x * dt * dt * 30; q.p.y += vy - 9 * dt * dt; q.p.z += vz + wind.z * dt * dt * 30;
    }
    for (let it = 0; it < 3; it++) for (let i = 1; i < S.length; i++) {
      const a = S[i - 1].p, b = S[i].p; const d = b.clone().sub(a); const l = d.length() || 1e-4;
      b.copy(a).addScaledVector(d, seg / l);
    }
    const pos = this.scarfMesh.geometry.attributes.position;
    const side = v3(Math.cos(this.facing), 0, -Math.sin(this.facing));
    for (let i = 0; i < S.length; i++) {
      const w = 0.11 * (1 - i / S.length * 0.5);
      const p = S[i].p; pos.setXYZ(i * 2, p.x + side.x * w, p.y + 0.02, p.z + side.z * w); pos.setXYZ(i * 2 + 1, p.x - side.x * w, p.y - 0.02, p.z - side.z * w);
    }
    pos.needsUpdate = true; this.scarfMesh.geometry.computeVertexNormals(); this.scarfMesh.geometry.computeBoundingSphere();
  }
  updateBlob() {
    const gy = groundY(this.pos);
    if (gy === null) { this.blob.visible = false; return; }
    this.blob.visible = true; this.blob.position.set(this.pos.x, gy + 0.03, this.pos.z);
    const h = this.pos.y - gy; const s = clamp(1 - h / 14, 0.25, 1); this.blob.scale.setScalar(s); this.blob.material.opacity = 0.35 * s;
  }
}

function groundY(p) {
  let best = null;
  for (const c of G.colliders) {
    if (!c.active || c.top > p.y + 0.3) continue;
    const ins = c.kind === 'cyl' ? Math.hypot(p.x - c.x, p.z - c.z) <= c.r : Math.abs(p.x - c.x) <= c.hx && Math.abs(p.z - c.z) <= c.hz;
    if (ins && (best === null || c.top > best)) best = c.top;
  }
  return best;
}

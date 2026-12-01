import * as THREE from 'three';
import { G, clamp, damp, dampAngle, mat, glow, shadowAll, v3, rand, distXZ } from './state.js';
import { sfx } from './audio.js';
import { burst, ringBurst, shake, popText } from './fx.js';
import { spawnCoins } from './world.js';

// ---------- Base ----------
export class Enemy {
  constructor(o) {
    this.pos = o.pos.clone(); this.spawn = o.pos.clone();
    this.home = o.home; this.zone = o.zone;
    this.maxHp = o.hp; this.hp = o.hp; this.maxPoise = o.poise ?? 30; this.poise = this.maxPoise;
    this.radius = o.radius ?? 0.6; this.height = o.height ?? 1.8; this.mass = o.mass ?? 1;
    this.stompable = o.stompable ?? true;
    this.knock = v3(); this.facing = rand(0, Math.PI * 2);
    this.state = 'idle'; this.st = 0; this.dead = false; this.deadT = 0;
    this.frozen = 0; this.stun = 0; this.staggered = false; this.flashT = 0; this.lastHit = -99;
    this.coins = o.coins ?? 4; this.aggro = false; this.name = o.name || '';
    this.group = new THREE.Group(); G.scene.add(this.group);
    this.mats = [];
  }
  get player() { return G.player; }
  setState(s) { this.state = s; this.st = 0; this.hitDone = false; }
  toPlayer() { const d = this.player.pos.clone().sub(this.pos); d.y = 0; return d; }
  facePlayer(dt, k = 8) { const d = this.toPlayer(); this.facing = dampAngle(this.facing, Math.atan2(d.x, d.z), k, dt); }
  forward() { return v3(Math.sin(this.facing), 0, Math.cos(this.facing)); }

  damage(dmg, o = {}) {
    if (this.dead) return false;
    dmg = Math.round(dmg * (o.crit ? 1 : 1));
    this.hp -= dmg; this.flashT = 0.12; this.lastHit = G.time; this.aggro = true;
    const top = this.pos.clone().add(v3(rand(-0.3, 0.3), this.height + 0.3, rand(-0.3, 0.3)));
    popText(top, (o.crit ? 'CRIT ' : '') + dmg, o.crit ? '#ffcf5a' : '#ffffff', o.crit ? 30 : 22 + Math.min(14, dmg / 4));
    if (o.knock) this.knock.addScaledVector(o.knock, 1 / this.mass);
    if (o.stun) this.stun = Math.max(this.stun, o.stun);
    if (!this.staggered) {
      this.poise -= o.poise ?? 10;
      if (this.poise <= 0) this.onPoiseBreak();
    }
    if (this.hp <= 0) { this.hp = 0; this.die(); }
    return true;
  }
  onPoiseBreak() {
    this.staggered = true; this.poise = this.maxPoise; this.setState('stagger'); sfx.stagger();
    popText(this.pos.clone().add(v3(0, this.height + 0.9, 0)), 'STAGGER', '#ffcf5a', 20);
  }
  freeze(t) { if (this.dead) return; this.frozen = t; sfx.freeze(); burst(this.pos.clone().add(v3(0, this.height * 0.5, 0)), { count: 24, color: 0xffd36f, speed: 5, gravity: 0 }); }
  die() {
    this.dead = true; this.deadT = 0; G.stats.kills++;
    sfx.bigHit(); shake(0.25);
    burst(this.pos.clone().add(v3(0, this.height * 0.5, 0)), { count: 34, color: this.deathColor ?? 0x6a5a7a, speed: 8, size: 0.2, life: 0.8 });
    burst(this.pos.clone().add(v3(0, this.height * 0.5, 0)), { count: 18, color: 0xffb35c, speed: 5, gravity: -3, life: 1.2 });
    spawnCoins(this.pos, this.coins);
    this.player.addFocus(20);
    if (G.lockTarget === this) G.lockTarget = null;
  }
  baseUpdate(dt) {
    // knockback & clamp to home island
    this.pos.addScaledVector(this.knock, dt);
    this.knock.multiplyScalar(Math.exp(-7 * dt));
    if (this.home) {
      const dx = this.pos.x - this.home.x, dz = this.pos.z - this.home.z, d = Math.hypot(dx, dz), m = this.home.r - this.radius - 0.4;
      if (d > m) { this.pos.x = this.home.x + dx / d * m; this.pos.z = this.home.z + dz / d * m; }
    }
    // separation
    for (const o of G.enemies) {
      if (o === this || o.dead) continue;
      const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, d = Math.hypot(dx, dz), m = this.radius + o.radius;
      if (d < m && d > 1e-3) { const k = (m - d) * 0.5; this.pos.x += dx / d * k; this.pos.z += dz / d * k; }
    }
    // push player out of solid bodies
    const P = this.player; const dx = P.pos.x - this.pos.x, dz = P.pos.z - this.pos.z, d = Math.hypot(dx, dz), m = this.radius + P.radius;
    if (d < m && d > 1e-3 && P.pos.y < this.pos.y + this.height - 0.3 && P.pos.y > this.pos.y - 1.5) { P.pos.x = this.pos.x + dx / d * m; P.pos.z = this.pos.z + dz / d * m; }
    this.flashT = Math.max(0, this.flashT - dt);
    this.stun = Math.max(0, this.stun - dt);
    const fl = this.flashT > 0 ? 1 : 0, fr = this.frozen > 0;
    for (const m of this.mats) {
      if (!m.userData.baseE) { m.userData.baseE = m.emissive.clone(); m.userData.baseI = m.emissiveIntensity; }
      if (fl) { m.emissive.setRGB(1, 1, 1); m.emissiveIntensity = 0.9; }
      else if (fr) { m.emissive.setRGB(1, 0.75, 0.2); m.emissiveIntensity = 0.55; }
      else { m.emissive.copy(m.userData.baseE); m.emissiveIntensity = m.userData.baseI; }
    }
  }
  deathUpdate(dt) {
    this.deadT += dt;
    const k = Math.min(1, this.deadT / 0.7);
    this.group.scale.setScalar(Math.max(0.01, (this.scaleBase || 1) * (1 - k)));
    this.group.rotation.z = k * 0.8;
    if (k >= 1) this.group.visible = false;
  }
  remove() { G.scene.remove(this.group); }
  canSeePlayer(range) {
    const P = this.player; if (P.dead) return false;
    if (Math.abs(P.pos.y - this.pos.y) > 6) return false;
    if (this.home && Math.hypot(P.pos.x - this.home.x, P.pos.z - this.home.z) > this.home.r + (this.leash ?? 3)) return false;
    return distXZ(P.pos, this.pos) < range;
  }
  hitPlayerArc(range, arcDeg, dmg, opts = {}) {
    const P = this.player;
    const d = P.pos.clone().sub(this.pos); const dy = d.y; d.y = 0; const dist = d.length();
    if (dist > range + P.radius || dy > (opts.maxDy ?? 1.6) || dy < -1.2) return false;
    if (dist > 0.5 && d.normalize().dot(this.forward()) < Math.cos(arcDeg * Math.PI / 360)) return false;
    return P.takeHit(dmg, this.pos, { knock: this.forward().multiplyScalar(opts.knock ?? 8), up: opts.up });
  }
}

// ---------- Husk (melee grunt) & Brute ----------
export class Husk extends Enemy {
  constructor(pos, home, zone, brute = false) {
    super({ pos, home, zone, hp: brute ? 220 : 60, poise: brute ? 90 : 28, radius: brute ? 1.1 : 0.6, height: brute ? 3.1 : 1.8, mass: brute ? 3 : 1, coins: brute ? 18 : 5, stompable: !brute, name: brute ? 'Ruin Brute' : 'Husk' });
    this.brute = brute; this.deathColor = brute ? 0x8a7a6a : 0x5a4a5e;
    this.build();
  }
  build() {
    const g = this.group; const s = this.brute ? 1.75 : 1; this.scaleBase = s; g.scale.setScalar(s);
    const stone = new THREE.MeshStandardMaterial({ color: this.brute ? 0x8a7a6a : 0x4c4258, roughness: 0.9, flatShading: true, emissive: 0x000000 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2232, roughness: 0.8, flatShading: true, emissive: 0x000000 });
    this.mats.push(stone, dark);
    const body = new THREE.Group(); body.position.y = 0.95; g.add(body); this.body = body;
    const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 0), stone); torso.scale.set(1.1, 1.0, 0.85); body.add(torso);
    const hips = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.4), dark); hips.position.y = -0.45; body.add(hips);
    const head = new THREE.Group(); head.position.set(0, 0.55, 0.2); body.add(head); this.head = head;
    const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), stone); head.add(skull);
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.35, 5), dark); horn.position.set(sx * 0.18, 0.25, -0.05); horn.rotation.z = -sx * 0.5; head.add(horn);
    }
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a, toneMapped: false });
    for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), this.eyeMat); e.position.set(sx * 0.1, 0.02, 0.24); head.add(e); }
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), new THREE.MeshBasicMaterial({ color: 0xff7a2a, toneMapped: false })); core.position.set(0, 0.05, 0.42); body.add(core); this.core = core;
    // arms
    const armR = new THREE.Group(); armR.position.set(-0.55, 0.2, 0); body.add(armR); this.armR = armR;
    const ua = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.7, 0.22), stone); ua.position.y = -0.35; armR.add(ua);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.95, 0.38), new THREE.MeshStandardMaterial({ color: 0x6a6070, metalness: 0.6, roughness: 0.4, flatShading: true, emissive: 0x000000 }));
    blade.position.set(0, -0.95, 0.12); armR.add(blade); this.blade = blade.material; this.mats.push(blade.material);
    const armL = new THREE.Group(); armL.position.set(0.55, 0.2, 0); body.add(armL); this.armL = armL;
    const la = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.75, 0.22), stone); la.position.y = -0.37; armL.add(la);
    const legs = [];
    for (const sx of [-1, 1]) { const l = new THREE.Group(); l.position.set(sx * 0.2, 0.5, 0); g.add(l); const lm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.55, 0.24), dark); lm.position.y = -0.25; l.add(lm); legs.push(l); }
    this.legs = legs;
    shadowAll(g, true, false);
  }
  update(dt) {
    if (this.dead) { this.deathUpdate(dt); return; }
    this.baseUpdate(dt);
    this.group.position.copy(this.pos); this.group.rotation.y = this.facing;
    if (this.frozen > 0) { this.frozen -= dt; return; }
    this.st += dt;
    const P = this.player, d = this.toPlayer(), dist = d.length();
    const sees = this.canSeePlayer(this.brute ? 18 : 14) || (this.aggro && this.canSeePlayer(22));
    let move = 0, armR = 0.1, armL = -0.1, lean = 0, glowK = 0;
    const reach = this.brute ? 3.6 : 2.4;
    switch (this.state) {
      case 'idle': {
        if (!this.wander || this.st > 3) { this.wander = this.spawn.clone().add(v3(rand(-3, 3), 0, rand(-3, 3))); this.st = 0; }
        const w = this.wander.clone().sub(this.pos); w.y = 0;
        if (w.length() > 0.5) { move = 1.6; this.facing = dampAngle(this.facing, Math.atan2(w.x, w.z), 4, dt); }
        if (sees) { this.setState('chase'); popText(this.pos.clone().add(v3(0, this.height + 0.6, 0)), '!', '#ff8a2a', 30, 0.6); }
        break;
      }
      case 'chase': {
        if (!sees && !this.aggro) { this.setState('idle'); break; }
        if (P.dead) { this.setState('idle'); this.aggro = false; break; }
        this.facePlayer(dt, 6);
        if (dist > reach) move = this.brute ? 3.6 : 4.6;
        else if (this.st > 0.25) {
          if (this.brute && Math.random() < 0.45) this.setState('slamWind');
          else this.setState('windup');
          sfx.enemyWindup();
        }
        if (this.stun > 0) move = 0;
        break;
      }
      case 'windup': {
        const T = this.brute ? 0.75 : (this.quick ? 0.32 : 0.55);
        this.facePlayer(dt, 10); armR = -2.4 * Math.min(1, this.st / T); lean = -0.2; glowK = this.st / T;
        if (this.stun > 0) { this.setState('chase'); break; }
        if (this.st >= T) { this.setState('swing'); sfx.swing(0.8); }
        break;
      }
      case 'swing': {
        const k = Math.min(1, this.st / 0.16); armR = -2.4 + k * 3.6; lean = 0.25 * k; glowK = 1 - k;
        if (this.st < 0.1) this.pos.addScaledVector(this.forward(), dt * (this.brute ? 6 : 8));
        if (!this.hitDone && this.st > 0.05 && this.st < 0.18) {
          const r = this.hitPlayerArc(reach + 0.3, 130, this.brute ? 26 : 16, { knock: this.brute ? 12 : 7 });
          if (r) this.hitDone = true;
        }
        if (this.st > 0.2) {
          if (!this.quick && Math.random() < 0.35 && dist < reach + 1) { this.quick = true; this.setState('windup'); sfx.enemyWindup(); }
          else { this.quick = false; this.setState('recover'); }
        }
        break;
      }
      case 'slamWind': {
        const T = 1.0; armR = -3.0 * Math.min(1, this.st / T); armL = -3.0 * Math.min(1, this.st / T); lean = -0.3; glowK = this.st / T;
        this.facePlayer(dt, 6);
        if (this.st >= T) { this.setState('slam'); }
        break;
      }
      case 'slam': {
        const k = Math.min(1, this.st / 0.12); armR = armL = -3 + k * 3.8; lean = 0.4 * k;
        if (!this.hitDone && this.st > 0.1) {
          this.hitDone = true; sfx.slam(); shake(0.5);
          const c = this.pos.clone().addScaledVector(this.forward(), 1.8);
          ringBurst(c, 0xd8c4a8, 30, 11); addShockwave(c, 9, 10, 18);
          this.hitPlayerArc(3, 120, 22, { knock: 10, up: 6 });
        }
        if (this.st > 0.9) this.setState('recover');
        break;
      }
      case 'recover': {
        armR = 0.6 * (1 - this.st / 0.7); lean = 0.15;
        if (this.st > (this.brute ? 0.9 : 0.7)) this.setState('chase');
        break;
      }
      case 'stagger': {
        lean = -0.5; armR = 0.8; armL = 0.8;
        this.body.position.y = 0.95 - 0.25;
        if (this.st > 1.4) { this.staggered = false; this.body.position.y = 0.95; this.setState('chase'); }
        break;
      }
    }
    if (move > 0) this.pos.addScaledVector(this.forward(), move * dt);
    // anim
    this.walkPh = (this.walkPh || 0) + dt * move * 2.2;
    const s = Math.sin(this.walkPh) * Math.min(1, move / 3);
    this.legs[0].rotation.x = s * 0.7; this.legs[1].rotation.x = -s * 0.7;
    this.armR.rotation.x = damp(this.armR.rotation.x, armR, 25, dt);
    this.armL.rotation.x = damp(this.armL.rotation.x, armL - s * 0.4, 20, dt);
    this.body.rotation.x = damp(this.body.rotation.x, lean + 0.25, 14, dt);
    if (this.state !== 'stagger') this.body.position.y = 0.95 + Math.abs(s) * 0.05;
    this.eyeMat.color.setRGB(1, 0.54 - glowK * 0.4, 0.16 - glowK * 0.16);
    this.blade.emissive.setRGB(glowK * 1.0, glowK * 0.15, 0); this.blade.emissiveIntensity = 1;
    this.blade.userData.baseE = this.blade.emissive.clone(); this.blade.userData.baseI = 1;
    this.core.scale.setScalar(1 + glowK * 0.8);
  }
}

// ---------- Wisp (ranged caster) ----------
export class Wisp extends Enemy {
  constructor(pos, home, zone) {
    super({ pos, home, zone, hp: 36, poise: 20, radius: 0.6, height: 1.2, coins: 4, stompable: true, name: 'Wisp' });
    this.deathColor = 0xb48aff; this.hover = 1.6; this.fireT = rand(1, 2.5); this.leash = 14;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), new THREE.MeshStandardMaterial({ color: 0x8a5ad8, emissive: 0x7a3aff, emissiveIntensity: 1.2, flatShading: true, roughness: 0.3 }));
    core.position.y = 0.6; this.group.add(core); this.core = core; this.mats.push(core.material);
    this.orbs = [];
    for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(new THREE.TetrahedronGeometry(0.16), glow(0xd2b0ff, 2)); this.group.add(o); this.orbs.push(o); }
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); eye.position.set(0, 0.62, 0.38); this.group.add(eye); this.eye = eye;
    shadowAll(this.group, true, false);
  }
  update(dt) {
    if (this.dead) { this.deathUpdate(dt); this.group.position.y -= dt * 3; return; }
    this.baseUpdate(dt);
    const t = G.time;
    this.group.rotation.y = this.facing;
    this.orbs.forEach((o, i) => { const a = t * 2.5 + i * 2.1; o.position.set(Math.cos(a) * 0.8, 0.6 + Math.sin(a * 1.3) * 0.25, Math.sin(a) * 0.8); o.rotation.x += dt * 4; });
    const baseY = (this.home ? this.home.y : this.spawn.y);
    this.pos.y = damp(this.pos.y, baseY + (this.staggered ? 0.3 : this.hover) + Math.sin(t * 2 + this.spawn.x) * 0.25, 4, dt);
    this.group.position.copy(this.pos);
    if (this.frozen > 0) { this.frozen -= dt; return; }
    this.st += dt;
    const d = this.toPlayer(), dist = d.length();
    const sees = this.canSeePlayer(20) || (this.aggro && this.canSeePlayer(26));
    if (this.state === 'stagger') { if (this.st > 1.2) { this.staggered = false; this.setState('idle'); } return; }
    if (!sees) { this.core.rotation.y += dt; return; }
    this.facePlayer(dt, 5);
    // keep distance
    const want = dist < 7 ? -3.5 : dist > 12 ? 2.5 : 0;
    const side = v3(-d.z, 0, d.x).normalize().multiplyScalar(Math.sin(t * 0.8 + this.spawn.z) * 1.5);
    if (dist > 0.1) this.pos.addScaledVector(d.clone().normalize(), want * dt).addScaledVector(side, dt);
    this.core.rotation.y += dt * 3;
    if (this.state === 'charge') {
      const k = this.st / 0.75; this.core.scale.setScalar(1 + k * 0.5); this.eye.scale.setScalar(1 + k * 1.5);
      if (Math.random() < dt * 30) burst(this.pos.clone().add(v3(0, 0.6, 0)).add(v3(rand(-1, 1), rand(-1, 1), rand(-1, 1))), { count: 1, color: 0xd2b0ff, speed: -3, gravity: 0, life: 0.3, size: 0.07 });
      if (this.st >= 0.75) {
        this.core.scale.setScalar(1); this.eye.scale.setScalar(1);
        const from = this.pos.clone().add(v3(0, 0.6, 0));
        const to = G.player.chest();
        fireProjectile(from, to.sub(from).normalize().multiplyScalar(12), 12, this, 0xc79bff, 0.9);
        sfx.shoot(); this.setState('idle'); this.fireT = rand(2.0, 3.2);
      }
    } else {
      this.fireT -= dt;
      if (this.fireT <= 0 && this.stun <= 0) { this.setState('charge'); sfx.enemyWindup(); }
    }
  }
}

// ---------- Projectiles & shockwaves ----------
const projGeo = new THREE.IcosahedronGeometry(0.28, 1);
export function fireProjectile(pos, vel, dmg, owner, color = 0xc79bff, homing = 0, size = 1) {
  const m = new THREE.Mesh(projGeo, new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  m.scale.setScalar(size); m.position.copy(pos); G.scene.add(m);
  G.projectiles.push({ m, pos: m.position, vel, dmg, owner, life: 5, homing, friendly: false, color, size });
}

const ringGeo = new THREE.RingGeometry(0.85, 1, 48);
export function addShockwave(center, maxR, speed, dmg, color = 0xffd9a8) {
  const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.copy(center).add(v3(0, 0.15, 0)); G.scene.add(m);
  G.shockwaves.push({ m, c: center.clone(), r: 0.5, maxR, speed, dmg, hit: false });
}

export function updateProjectiles(dt) {
  const P = G.player;
  for (let i = G.projectiles.length - 1; i >= 0; i--) {
    const q = G.projectiles[i];
    q.life -= dt;
    if (q.homing && !q.friendly && !P.dead) {
      const want = P.chest().sub(q.pos).normalize().multiplyScalar(q.vel.length());
      q.vel.lerp(want, Math.min(1, dt * q.homing));
    }
    q.pos.addScaledVector(q.vel, dt);
    q.m.rotation.x += dt * 5; q.m.rotation.y += dt * 4;
    if (Math.random() < dt * 40) burst(q.pos, { count: 1, color: q.color, speed: 0.5, gravity: 0, life: 0.3, size: 0.1 * q.size });
    let kill = q.life <= 0;
    if (!q.friendly) {
      // deflect with a well-timed swing (Wukong-style)
      if ((P.action === 'attack' || P.action === 'heavy' || P.action === 'airSpin') && P.actT < 0.3) {
        const d = q.pos.clone().sub(P.chest());
        if (d.length() < 2.3 && (P.action === 'airSpin' || d.setY(0).normalize().dot(P.forward()) > 0.2)) {
          q.friendly = true; q.life = 3; sfx.perfect(); P.addFocus(25);
          const tgt = q.owner && !q.owner.dead ? q.owner.pos.clone().add(v3(0, (q.owner.height || 2) * 0.5, 0)) : q.pos.clone().add(P.forward().multiplyScalar(10));
          q.vel = tgt.sub(q.pos).normalize().multiplyScalar(22); q.m.material.color.set(0xffd36f); q.color = 0xffd36f;
          popText(q.pos, 'DEFLECT', '#ffd36f', 20, 0.7); G.hitStop = 0.06;
          continue;
        }
      }
      if (!P.dead && q.pos.distanceTo(P.chest()) < 0.75 * q.size + 0.35) {
        const r = P.takeHit(q.dmg, q.pos, { knock: q.vel.clone().setY(0).normalize().multiplyScalar(6) });
        if (r !== 'dodged' && r !== 'perfect') kill = true;
      }
    } else {
      for (const e of G.enemies) {
        if (e.dead) continue;
        if (q.pos.distanceTo(e.pos.clone().add(v3(0, (e.height || 2) * 0.5, 0))) < e.radius + 0.6 + (e.isBoss ? 1.5 : 0)) {
          e.damage(q.dmg * 2, { poise: 25, stun: 0.5 }); sfx.hit(); kill = true; break;
        }
      }
    }
    if (!kill) {
      // hit terrain
      for (const c of G.colliders) {
        if (!c.active || q.pos.y > c.top || q.pos.y < c.bottom) continue;
        const ins = c.kind === 'cyl' ? Math.hypot(q.pos.x - c.x, q.pos.z - c.z) < c.r : Math.abs(q.pos.x - c.x) < c.hx && Math.abs(q.pos.z - c.z) < c.hz;
        if (ins) { kill = true; break; }
      }
    }
    if (kill) { burst(q.pos, { count: 12, color: q.color, speed: 5, life: 0.4 }); G.scene.remove(q.m); q.m.material.dispose(); G.projectiles.splice(i, 1); }
  }
  for (let i = G.shockwaves.length - 1; i >= 0; i--) {
    const w = G.shockwaves[i];
    w.r += w.speed * dt;
    w.m.scale.setScalar(w.r); w.m.material.opacity = 0.85 * (1 - w.r / w.maxR);
    if (!w.hit && !P.dead) {
      const d = distXZ(P.pos, w.c), feet = P.pos.y - w.c.y;
      if (Math.abs(d - w.r) < 0.7 && feet < 0.6 && feet > -1) {
        const r = P.takeHit(w.dmg, w.c, { knock: P.pos.clone().sub(w.c).setY(0).normalize().multiplyScalar(9), up: 6 });
        if (r === 'hit') w.hit = true;
      }
    }
    if (w.r >= w.maxR) { G.scene.remove(w.m); w.m.material.dispose(); G.shockwaves.splice(i, 1); }
  }
}

// ---------- Spawning ----------
const HOMES = {
  grove: { x: 70, y: 3, z: 0, r: 16 },
  ruins: { x: -82, y: 4, z: 0, r: 17 },
  stone36: { x: 36, y: 1.5, z: -4, r: 3 },
  sky85: { x: 0, y: 8, z: 85, r: 5.5 },
};
const SPAWNS = [
  ['husk', 'grove', 64, -6], ['husk', 'grove', 74, 7], ['husk', 'grove', 79, -4], ['wisp', 'grove', 71, -10],
  ['wisp', 'stone36', 36, -4],
  ['husk', 'ruins', -77, 5], ['husk', 'ruins', -88, -7], ['brute', 'ruins', -82, -1], ['wisp', 'ruins', -91, 7], ['wisp', 'ruins', -73, -8],
];
export function spawnAll() {
  for (const e of G.enemies) if (!e.isBoss) e.remove();
  G.enemies = G.enemies.filter((e) => e.isBoss);
  for (const q of G.projectiles) G.scene.remove(q.m);
  for (const w of G.shockwaves) G.scene.remove(w.m);
  G.projectiles = []; G.shockwaves = [];
  for (const [kind, zone, x, z] of SPAWNS) {
    const h = HOMES[zone];
    const pos = v3(x, h.y, z);
    let e;
    if (kind === 'husk') e = new Husk(pos, h, zone);
    else if (kind === 'brute') e = new Husk(pos, h, zone, true);
    else e = new Wisp(pos, h, zone);
    G.enemies.push(e);
  }
}

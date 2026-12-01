import * as THREE from 'three';
import { G, clamp, damp, dampAngle, angleDiff, mat, glow, shadowAll, v3, rand, distXZ } from './state.js';
import { Enemy, fireProjectile, addShockwave } from './enemies.js';
import { sfx, setMusic } from './audio.js';
import { burst, ringBurst, shake, popText, flash } from './fx.js';

export class Warden extends Enemy {
  constructor(center) {
    super({ pos: center.clone().add(v3(0, 0, -8)), home: { x: center.x, y: center.y, z: center.z, r: 27 }, zone: 'arena', hp: 1100, poise: 170, radius: 2.0, height: 6.4, mass: 12, coins: 80, stompable: false, name: 'The Hollow Warden' });
    this.isBoss = true; this.center = center.clone(); this.deathColor = 0x5a5066;
    this.phase = 1; this.state = 'dormant'; this.facing = 0; this.queue = []; this.cool = 0;
    this.build(); this.resetPose();
  }
  build() {
    const g = this.group;
    const armor = new THREE.MeshStandardMaterial({ color: 0x4a4458, metalness: 0.55, roughness: 0.45, flatShading: true, emissive: 0x000000 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xb8924a, metalness: 0.8, roughness: 0.35, flatShading: true, emissive: 0x000000 });
    const cloth = new THREE.MeshStandardMaterial({ color: 0x6a2a34, roughness: 0.9, flatShading: true, side: THREE.DoubleSide, emissive: 0x000000 });
    this.mats.push(armor, trim, cloth); this.armorMat = armor;
    const root = new THREE.Group(); g.add(root); this.root = root;
    // legs
    this.legs = [];
    for (const s of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(s * 0.75, 2.4, 0); root.add(hip);
      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.3, 0.8), armor); thigh.position.y = -0.6; hip.add(thigh);
      const knee = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42), trim); knee.position.set(0, -1.25, 0.2); hip.add(knee);
      const shin = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.2, 0.85), armor); shin.position.y = -1.85; hip.add(shin);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 1.2), armor); foot.position.set(0, -2.3, 0.2); hip.add(foot);
      this.legs.push(hip);
    }
    const torso = new THREE.Group(); torso.position.y = 2.6; root.add(torso); this.torso = torso;
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.7, 8), armor); waist.position.y = 0.2; torso.add(waist);
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.0, 1.9, 8), armor); chest.position.y = 1.4; torso.add(chest);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.1, 5, 16), trim); belt.rotation.x = Math.PI / 2; belt.position.y = 0.5; torso.add(belt);
    this.coreMat = new THREE.MeshBasicMaterial({ color: 0x6ff0ff, toneMapped: false });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), this.coreMat); core.position.set(0, 1.5, 1.2); torso.add(core); this.core = core;
    const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.08, 6, 16), trim); coreRing.position.set(0, 1.5, 1.15); torso.add(coreRing);
    // cape
    const capeGeo = new THREE.PlaneGeometry(2.4, 3.6, 4, 6); capeGeo.translate(0, -1.8, 0);
    const cape = new THREE.Mesh(capeGeo, cloth); cape.position.set(0, 2.2, -1.0); cape.rotation.x = 0.12; torso.add(cape); this.cape = cape;
    // head
    const head = new THREE.Group(); head.position.y = 2.65; torso.add(head); this.head = head;
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.95, 8), armor); head.add(helm);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 1.1), trim); crest.position.y = 0.6; head.add(crest);
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.2, 6), trim); horn.position.set(s * 0.65, 0.45, 0); horn.rotation.z = -s * 0.9; head.add(horn);
    }
    this.slitMat = new THREE.MeshBasicMaterial({ color: 0x6ff0ff, toneMapped: false });
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 0.05), this.slitMat); slit.position.set(0, 0.05, 0.6); head.add(slit);
    // shoulders + arms
    this.arms = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(s * 1.65, 2.05, 0); torso.add(sh);
      const paul = new THREE.Mesh(new THREE.SphereGeometry(0.75, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), armor); paul.scale.set(1.1, 0.8, 1); paul.position.y = 0.15; sh.add(paul);
      const pt = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.07, 4, 12), trim); pt.rotation.x = Math.PI / 2; pt.position.y = 0.15; sh.add(pt);
      const ua = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.3, 0.6), armor); ua.position.y = -0.7; sh.add(ua);
      const elbow = new THREE.Group(); elbow.position.y = -1.4; sh.add(elbow);
      const fa = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.2, 0.65), armor); fa.position.y = -0.6; elbow.add(fa);
      const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42), trim); fist.position.y = -1.3; elbow.add(fist);
      this.arms.push({ sh, elbow });
    }
    // greatsword in right hand (arm index 0 is right side: x = -1.65)
    const sword = new THREE.Group(); sword.position.y = -1.3; this.arms[0].elbow.add(sword); this.sword = sword;
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.0, 6), mat(0x2a2232)); hilt.rotation.x = Math.PI / 2; sword.add(hilt);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.22, 0.3), trim); guard.position.z = 0.45; sword.add(guard);
    this.bladeMat = new THREE.MeshStandardMaterial({ color: 0x9a9aa8, metalness: 0.75, roughness: 0.3, flatShading: true, emissive: 0x000000 });
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.14, 5.2), this.bladeMat); blade.position.z = 3.15; sword.add(blade);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.8, 4), this.bladeMat); tip.rotation.x = Math.PI / 2; tip.rotation.y = Math.PI / 4; tip.scale.z = 0.25; tip.position.z = 6.15; sword.add(tip);
    this.swordTip = new THREE.Object3D(); this.swordTip.position.z = 5.8; sword.add(this.swordTip);
    shadowAll(g, true, false);
    // telegraph decal for leap
    this.decal = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.6, 40), new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, opacity: 0, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }));
    this.decal.rotation.x = -Math.PI / 2; G.scene.add(this.decal);
  }
  resetPose() {
    this.dead = false; this.hp = this.maxHp; this.poise = this.maxPoise; this.phase = 1; this.staggered = false;
    this.pos.copy(this.center).add(v3(0, 0, -8)); this.facing = 0; this.knock.set(0, 0, 0);
    this.setState('dormant'); this.group.visible = true; this.group.scale.setScalar(1); this.group.rotation.set(0, 0, 0);
    this.armorMat.userData.baseE = new THREE.Color(0x000000); this.armorMat.userData.baseI = 0;
    this.coreMat.color.set(0x6ff0ff); this.slitMat.color.set(0x6ff0ff); this.decal.material.opacity = 0;
    this.queue = []; this.cool = 1; this.frozen = 0;
  }
  wake() { this.setState('intro'); sfx.roar(); shake(0.6); }

  damage(dmg, o = {}) {
    if (this.state === 'dormant' || this.state === 'intro' || this.state === 'phaseShift') return false;
    const r = super.damage(dmg, o);
    if (!this.dead && this.phase === 1 && this.hp < this.maxHp * 0.5) { this.phase = 2; this.queue = []; this.staggered = false; this.setState('phaseShift'); }
    return r;
  }
  onPoiseBreak() {
    this.staggered = true; this.poise = this.maxPoise; this.setState('stagger'); sfx.stagger(); shake(0.5);
    popText(this.pos.clone().add(v3(0, this.height + 0.5, 0)), 'POSTURE BROKEN', '#ffcf5a', 28, 1.4);
    G.ui.banner('Posture broken — strike the core!', 'sub');
  }
  die() {
    this.dead = true; this.deadT = 0; G.bossDefeated = true; G.bossActive = false;
    sfx.roar(); setTimeout(() => sfx.victory(), 900); shake(1.0); flash(0.8, '255,240,200');
    G.slowMo = 2.2; this.decal.material.opacity = 0;
    if (G.lockTarget === this) G.lockTarget = null;
    G.onBossDefeated();
  }
  freeze(t) { if (this.state === 'dormant' || this.state === 'intro') return; super.freeze(t); }

  speedMul() { return this.phase === 2 ? 0.8 : 1; }

  chooseAttack(dist, ang) {
    const P = this.player;
    const pool = [];
    if (dist < 7.5) { pool.push('sweep', 'sweep', 'overhead'); if (Math.abs(ang) > 1.6) pool.push('stomp', 'stomp'); }
    if (dist < 9) pool.push('delayed');
    if (dist > 8) pool.push('charge', 'charge');
    if (this.phase === 2) { pool.push('volley'); if (dist > 6) pool.push('leap', 'leap'); if (dist < 8) pool.push('overhead'); }
    if (dist > 12 && this.phase === 1) pool.push('charge');
    const a = pool[Math.floor(Math.random() * pool.length)] || 'charge';
    if (this.phase === 2 && Math.random() < 0.45 && a === 'sweep') this.queue.push('overhead');
    if (this.phase === 2 && Math.random() < 0.3 && a === 'overhead') this.queue.push('sweep');
    return a;
  }

  update(dt) {
    this.decal.material.opacity = Math.max(0, this.decal.material.opacity - (this.state === 'leap' ? 0 : dt * 2));
    if (this.dead) {
      this.deadT += dt;
      const k = Math.min(1, this.deadT / 3);
      this.root.rotation.x = -k * 0.25; this.root.position.y = -k * 1.4;
      if (Math.random() < dt * 40) burst(this.pos.clone().add(v3(rand(-1.5, 1.5), rand(1, 6), rand(-1.5, 1.5))), { count: 2, color: Math.random() < 0.5 ? 0x6ff0ff : 0xffb35c, speed: 3, gravity: -4, life: 1.5, size: 0.18 });
      if (this.deadT > 3.2 && this.group.visible) {
        this.group.visible = false; burst(this.pos.clone().add(v3(0, 3, 0)), { count: 120, color: 0x6ff0ff, speed: 14, life: 1.6, size: 0.25 });
      }
      return;
    }
    this.baseUpdate(dt);
    this.group.position.copy(this.pos); this.group.rotation.y = this.facing;
    const t = G.time;
    this.core.rotation.y += dt * 3; this.core.scale.setScalar(this.staggered ? 1.6 + Math.sin(t * 10) * 0.2 : 1);
    this.cape.rotation.x = 0.12 + Math.sin(t * 2.1) * 0.05 + Math.min(0.6, Math.hypot(this.vel?.x || 0, this.vel?.z || 0) * 0.05);
    if (this.phase === 2 && Math.random() < dt * 25) burst(this.pos.clone().add(v3(rand(-1.4, 1.4), rand(2, 5.5), rand(-1.2, 1.2))), { count: 1, color: 0xff7a2a, speed: 1.5, gravity: -6, life: 0.8, size: 0.16 });
    if (this.state === 'dormant') { this.pose({ kneel: 1 }); return; }
    if (this.frozen > 0) { this.frozen -= dt; return; }
    this.st += dt;
    const P = this.player; const d = this.toPlayer(); const dist = d.length();
    const want = Math.atan2(d.x, d.z); const ang = angleDiff(this.facing, want);
    const S = this.speedMul();
    const turn = (rate) => { const a = angleDiff(this.facing, want); this.facing += clamp(a, -rate * dt, rate * dt); };
    let pose = {};
    switch (this.state) {
      case 'intro': {
        const k = Math.min(1, this.st / 2.4); pose = { kneel: 1 - k, armUp: Math.sin(k * Math.PI) * 0.8 };
        if (this.st > 1.6 && this.st - dt <= 1.6) { sfx.roar(); shake(0.8); ringBurst(this.pos, 0x6ff0ff, 40, 14); }
        if (this.st > 2.6) { this.setState('idle'); this.cool = 0.6; G.bossActive = true; }
        break;
      }
      case 'idle': {
        turn(2.4); this.cool -= dt;
        const walk = dist > 6.5 ? (this.phase === 2 ? 4.8 : 3.6) : dist < 3.5 ? -1.5 : 0;
        if (walk) { this.pos.addScaledVector(this.forward(), walk * dt); pose.walk = walk; }
        if (P.dead) break;
        if (this.cool <= 0 && Math.abs(ang) < 1.2 || (this.cool <= -1.2)) {
          const a = this.queue.shift() || this.chooseAttack(dist, ang);
          this.setState(a); this.attackFacingLocked = false;
          if (a !== 'delayed') sfx.enemyWindup();
        }
        break;
      }
      case 'sweep': {
        const W = 0.85 * S, A = 0.35;
        if (this.st < W) { turn(3); const k = this.st / W; pose = { swordBack: k, glow: k }; }
        else if (this.st < W + A) {
          const k = (this.st - W) / A; pose = { sweep: k, glow: 1 - k };
          if (this.st - dt < W) { sfx.heavySwing(); }
          if (!this.hitDone && k > 0.2 && k < 0.85) { if (this.hitPlayerArc(7.2, 220, 28, { knock: 14, maxDy: 1.25 })) this.hitDone = true; }
          this.pos.addScaledVector(this.forward(), dt * 4);
        } else { pose = { sweep: 1 }; if (this.st > W + A + 0.75 * S) this.endAttack(); }
        break;
      }
      case 'overhead': case 'delayed': {
        const delayed = this.state === 'delayed';
        const W = (delayed ? 1.75 : 1.0) * S, A = delayed ? 0.16 : 0.24;
        if (this.st < W) {
          turn(delayed ? 1.6 : 2.6); const k = Math.min(1, this.st / (delayed ? 0.6 : W));
          pose = { raise: k, glow: this.st / W, quiver: delayed ? (this.st / W) : 0 };
          if (delayed && this.st > 0.5 && this.st - dt <= 0.5) sfx.enemyWindup();
        } else if (this.st < W + A) {
          const k = (this.st - W) / A; pose = { raise: 1 - k, slam: k };
          if (!this.hitDone && k > 0.8) {
            this.hitDone = true; sfx.slam(); shake(0.7);
            const pt = this.pos.clone().addScaledVector(this.forward(), 5.2); pt.y = this.center.y;
            ringBurst(pt, 0xd8c4a8, 32, 12); burst(pt, { count: 30, color: 0x8a7a8a, speed: 9, size: 0.25 });
            addShockwave(pt, this.phase === 2 ? 18 : 13, 12, 18, 0xffd9a8);
            if (this.phase === 2) setTimeout(() => !this.dead && addShockwave(pt, 18, 9, 16, 0xff9a6a), 350);
            if (distXZ(P.pos, pt) < 2.6 && P.pos.y - pt.y < 2.5) P.takeHit(40, pt, { knock: P.pos.clone().sub(pt).setY(0).normalize().multiplyScalar(12), up: 7 });
          }
        } else { pose = { slam: 1 }; if (this.st > W + A + 0.9 * S) this.endAttack(); }
        break;
      }
      case 'charge': {
        const W = 0.7 * S;
        if (this.st < W) { turn(5); pose = { crouch: this.st / W, glow: this.st / W }; this.chargeDir = this.forward(); }
        else if (this.st < W + 1.05) {
          if (this.st - dt < W) { sfx.roar(); }
          if (this.st < W + 0.2) { turn(3); this.chargeDir = this.forward(); }
          this.pos.addScaledVector(this.chargeDir, (this.phase === 2 ? 21 : 18) * dt); pose = { walk: 9, lean: 0.35 };
          if (Math.random() < 0.5) burst(this.pos, { count: 2, color: 0xb8a8a0, speed: 3, size: 0.2, upBias: 0 });
          if (!this.hitDone && dist < this.radius + 1.0) { if (P.takeHit(30, this.pos, { knock: this.chargeDir.clone().multiplyScalar(15), up: 8 }) === 'hit') this.hitDone = true; }
          // stop early at arena edge
          if (Math.hypot(this.pos.x - this.center.x, this.pos.z - this.center.z) > 24) this.st = Math.max(this.st, W + 1.05);
        } else { pose = { lean: -0.2 }; if (this.st > W + 1.05 + 0.8 * S) this.endAttack(); }
        break;
      }
      case 'stomp': {
        const W = 0.55 * S;
        if (this.st < W) { pose = { stompUp: this.st / W, glow: this.st / W }; }
        else if (this.st < W + 0.12) {
          pose = { stompUp: 1 - (this.st - W) / 0.12 };
          if (!this.hitDone && this.st > W + 0.08) {
            this.hitDone = true; sfx.slam(); shake(0.5); ringBurst(this.pos, 0xd8c4a8, 26, 10);
            addShockwave(this.pos.clone().setY(this.center.y), 7, 14, 20);
            if (dist < 4 && P.pos.y - this.pos.y < 1.5) P.takeHit(22, this.pos, { knock: d.clone().normalize().multiplyScalar(12), up: 6 });
          }
        } else if (this.st > W + 0.8) this.endAttack();
        break;
      }
      case 'leap': {
        if (this.st < 0.5) { turn(4); pose = { crouch: this.st / 0.5, glow: this.st / 0.5 }; this.leapFrom = this.pos.clone(); }
        else if (this.st < 1.6) {
          if (this.st - dt < 0.5) { sfx.roar(); this.leapTo = P.pos.clone(); this.leapTo.y = this.center.y; const dd = Math.hypot(this.leapTo.x - this.center.x, this.leapTo.z - this.center.z); if (dd > 23) { this.leapTo.x = this.center.x + (this.leapTo.x - this.center.x) / dd * 23; this.leapTo.z = this.center.z + (this.leapTo.z - this.center.z) / dd * 23; } }
          if (this.st < 0.9) { this.leapTo.lerp(v3(P.pos.x, this.center.y, P.pos.z), dt * 2); }
          const k = (this.st - 0.5) / 1.1;
          this.pos.x = this.leapFrom.x + (this.leapTo.x - this.leapFrom.x) * k; this.pos.z = this.leapFrom.z + (this.leapTo.z - this.leapFrom.z) * k;
          this.group.position.y = this.pos.y + Math.sin(k * Math.PI) * 12;
          this.decal.position.set(this.leapTo.x, this.center.y + 0.1, this.leapTo.z); this.decal.material.opacity = 0.4 + k * 0.5; this.decal.scale.setScalar(1.3 - k * 0.3);
          pose = { raise: 1 };
        } else if (!this.hitDone) {
          this.hitDone = true; this.group.position.y = this.pos.y; sfx.slam(); shake(1.0);
          ringBurst(this.pos, 0xff9a6a, 40, 14); burst(this.pos, { count: 40, color: 0x8a7a8a, speed: 11, size: 0.25 });
          addShockwave(this.pos.clone().setY(this.center.y), 16, 13, 20, 0xff9a6a);
          setTimeout(() => !this.dead && addShockwave(this.pos.clone().setY(this.center.y), 16, 9, 18, 0xffd9a8), 300);
          if (dist < 4.2 && P.pos.y - this.pos.y < 2.5) P.takeHit(40, this.pos, { knock: d.clone().normalize().multiplyScalar(14), up: 8 });
          this.decal.material.opacity = 0;
        } else { pose = { slam: 1 }; if (this.st > 2.6) this.endAttack(); }
        break;
      }
      case 'volley': {
        if (this.st < 0.8) { turn(3); pose = { armUp: this.st / 0.8, glow: this.st / 0.8 }; if (Math.random() < dt * 40) burst(this.pos.clone().add(v3(0, 6.5, 0)), { count: 1, color: 0xff7a2a, speed: -2, gravity: 0, size: 0.15, life: 0.4 }); }
        else if (!this.hitDone) {
          this.hitDone = true; sfx.shoot(); sfx.roar();
          const from = this.pos.clone().add(v3(0, 6.2, 0));
          for (let i = 0; i < 7; i++) {
            const a = this.facing + (i - 3) * 0.24;
            const v = v3(Math.sin(a), -0.25, Math.cos(a)).normalize().multiplyScalar(13);
            fireProjectile(from.clone(), v, 14, this, 0xff8a3a, 0.7, 1.3);
          }
        } else if (this.st > 1.8) this.endAttack();
        break;
      }
      case 'phaseShift': {
        pose = { armUp: Math.min(1, this.st / 0.6), kneel: this.st < 0.6 ? 0.3 : 0 };
        if (this.st > 0.6 && this.st - dt <= 0.6) {
          sfx.roar(); shake(1.0); flash(0.5, '255,120,60');
          ringBurst(this.pos, 0xff7a2a, 50, 16);
          addShockwave(this.pos.clone().setY(this.center.y), 10, 16, 10, 0xff7a2a);
          this.coreMat.color.set(0xff7a2a); this.slitMat.color.set(0xff5a2a);
          this.armorMat.userData.baseE = new THREE.Color(0x3a0e04); this.armorMat.userData.baseI = 1;
          G.ui.banner('The Warden\'s ember awakens', 'sub');
          if (dist < 9) P.takeHit(10, this.pos, { knock: d.clone().normalize().multiplyScalar(18), up: 6 });
        }
        if (this.st > 2.2) { this.setState('idle'); this.cool = 0.3; }
        break;
      }
      case 'stagger': {
        pose = { kneel: 0.85 };
        if (this.st > 3.6) { this.staggered = false; this.setState('idle'); this.cool = 0.4; }
        break;
      }
    }
    this.pose(pose);
  }
  endAttack() { this.setState('idle'); this.cool = (this.queue.length ? 0.05 : rand(0.5, 1.4)) * this.speedMul(); }

  pose(p) {
    const t = G.time;
    const kneel = p.kneel || 0;
    this.root.position.y = -kneel * 1.3; this.root.rotation.x = kneel * 0.25 + (p.lean || 0);
    this.legs[0].rotation.x = -kneel * 1.2; this.legs[1].rotation.x = kneel * 0.6;
    const w = p.walk || 0; this.wph = (this.wph || 0) + Math.abs(w) * 0.016 * 1.3;
    if (w) { const s = Math.sin(this.wph * 2.5); this.legs[0].rotation.x = s * 0.45; this.legs[1].rotation.x = -s * 0.45; }
    if (p.stompUp) { this.legs[1].rotation.x = -p.stompUp * 1.0; }
    if (p.crouch) { this.root.position.y = -p.crouch * 0.6; this.root.rotation.x = p.crouch * 0.3; }
    const [R, L] = this.arms; // R = right (x negative)
    R.sh.rotation.order = 'YXZ';
    let rx = 0.1, rz = 0.15, ry = 0, ex = -0.5, lx = 0.1, lz = -0.15, lex = -0.3;
    let sx = 0.75; // blade pitch relative to forearm: total pitch phi -> blade dir (0,-sin phi, cos phi)
    this.torso.rotation.set(0, 0, 0);
    if (kneel > 0.5) { rx = 0.6; ex = -0.8; sx = 1.4; }
    if (p.swordBack) { const k = p.swordBack; ry = -1.2 * k; rx = 0.1 - 1.4 * k; rz = 0.15; this.torso.rotation.y = -0.6 * k; sx = 0.75 + 0.75 * k; ex = -0.5 + 0.35 * k; }
    if (p.sweep !== undefined) { const k = 1 - Math.pow(1 - p.sweep, 3); ry = -1.2 + 2.6 * k; rx = -1.3; rz = 0.15; this.torso.rotation.y = -0.6 + 1.3 * k; sx = 1.5; ex = -0.15; }
    if (p.raise) { const k = p.raise; rx = 0.1 - 3.0 * k; lx = 0.1 - 3.0 * k; ex = -0.5 + 0.1 * k; lex = -0.4; sx = 0.75 + 0.35 * k; this.torso.rotation.x = -0.15 * k; }
    if (p.slam) { const k = p.slam; rx = -2.9 + 2.0 * k; lx = rx; ex = -0.4 - 0.2 * k; lex = ex; sx = 1.1 + 0.8 * k; this.torso.rotation.x = 0.35 * k; this.root.position.y = -0.4 * k; }
    if (p.quiver) { rx += Math.sin(t * 50) * 0.03 * p.quiver; }
    if (p.armUp) { lx = -3.0 * p.armUp; lex = 0; }
    R.sh.rotation.set(rx, ry, rz); R.elbow.rotation.x = ex; L.sh.rotation.set(lx, 0, lz); L.elbow.rotation.x = lex;
    this.sword.rotation.x = sx;
    const g = clamp(p.glow || 0, 0, 1);
    this.bladeMat.emissive.setRGB(g * (this.phase === 2 ? 1.2 : 0.4), g * (this.phase === 2 ? 0.35 : 0.9), g * (this.phase === 2 ? 0.05 : 1.2)); this.bladeMat.emissiveIntensity = 1;
    this.bladeMat.userData.baseE = this.bladeMat.emissive.clone(); this.bladeMat.userData.baseI = 1;
    this.slitMat.color.setScalar(1); this.slitMat.color.set(this.phase === 2 ? 0xff5a2a : 0x6ff0ff).multiplyScalar(1 + g * 1.5);
  }
}

import * as THREE from 'three';

// Shared mutable game state
export const G = {
  scene: null, camera: null, renderer: null,
  colliders: [], movers: [], enemies: [], projectiles: [], shockwaves: [],
  coins: [], crates: [], shards: [], bots: [], shrines: [], pads: [], rings: [],
  hazards: [], switches: [], triggers: [],
  player: null, boss: null,
  time: 0, timeScale: 1, hitStop: 0, slowMo: 0,
  state: 'title', // title | play | pause | dead | shrine | victory | cutscene
  stats: { coins: 0, shards: 0, bots: 0, deaths: 0, startTime: 0, kills: 0 },
  shardFlags: {},
  lastShrine: null,
  lockTarget: null,
  bossDefeated: false,
  bossActive: false,
  gateOpen: false,
  quality: 1,
  ui: null,
  camYaw: 0, camPitch: 0.25,
  lostCache: null,
};

export const TOTAL_SHARDS = 4, TOTAL_BOTS = 6, SHARDS_FOR_GATE = 3;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const rand = (a, b) => a + Math.random() * (b - a);
export const angleDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
export const dampAngle = (a, b, k, dt) => a + angleDiff(a, b) * (1 - Math.exp(-k * dt));
export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const distXZ = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.0, flatShading: true, ...opts });
  matCache.set(key, m);
  return m;
}
export function glow(color, intensity = 2) {
  return mat(color, { emissive: color, emissiveIntensity: intensity, roughness: 0.4 });
}
export function shadowAll(o, cast = true, receive = true) {
  o.traverse((c) => { if (c.isMesh) { c.castShadow = cast; c.receiveShadow = receive; } });
  return o;
}

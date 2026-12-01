import { G } from './state.js';

// Colliders: { kind:'cyl', x,z,r, top,bottom } or { kind:'box', x,z,hx,hz, top,bottom }
// Optional: dx,dy,dz (frame delta for moving), spin (rad/s, for discs), onLand(player), bounce, crumble, active
export function addCyl(x, top, z, r, thick = 3, extra = {}) {
  const c = { kind: 'cyl', x, z, r, top, bottom: top - thick, dx: 0, dy: 0, dz: 0, active: true, ...extra };
  G.colliders.push(c); return c;
}
export function addBox(x, top, z, hx, hz, thick = 1, extra = {}) {
  const c = { kind: 'box', x, z, hx, hz, top, bottom: top - thick, dx: 0, dy: 0, dz: 0, active: true, ...extra };
  G.colliders.push(c); return c;
}

function containsXZ(c, x, z, pad) {
  if (c.kind === 'cyl') { const dx = x - c.x, dz = z - c.z; return dx * dx + dz * dz <= (c.r + pad) * (c.r + pad); }
  return Math.abs(x - c.x) <= c.hx + pad && Math.abs(z - c.z) <= c.hz + pad;
}

// Highest walkable surface at (x,z) not above maxY. Returns collider or null.
export function groundBelow(x, z, maxY, pad = 0.15) {
  let best = null, bestY = -Infinity;
  for (const c of G.colliders) {
    if (!c.active) continue;
    if (c.top <= maxY && c.top > bestY && containsXZ(c, x, z, pad)) { best = c; bestY = c.top; }
  }
  return best;
}

// Move a vertical cylinder body (pos = feet) with velocity; resolve vs colliders.
// body: { pos:Vector3, vel:Vector3, radius, height, grounded, ground }
export function moveBody(body, dt, step = 0.45) {
  const p = body.pos, v = body.vel;
  // Carry along with ground platform
  if (body.grounded && body.ground) {
    const g = body.ground;
    p.x += g.dx; p.y += g.dy; p.z += g.dz;
    if (g.spin) {
      const a = g.spin * dt, rx = p.x - g.x, rz = p.z - g.z;
      const cs = Math.cos(a), sn = Math.sin(a);
      p.x = g.x + rx * cs - rz * sn; p.z = g.z + rx * sn + rz * cs;
      body.yawCarry = (body.yawCarry || 0) - a;
    }
  }
  const prevFeet = p.y;
  // vertical
  p.y += v.y * dt;
  const wasGrounded = body.grounded;
  body.grounded = false; body.ground = null; body.landedThisFrame = false;
  if (v.y <= 0.0001) {
    const g = groundBelow(p.x, p.z, prevFeet + step);
    if (g && p.y <= g.top + (wasGrounded ? step * 0.6 : 0)) {
      p.y = g.top; body.grounded = true; body.ground = g;
      if (!wasGrounded) body.landedThisFrame = true;
      body.landVel = v.y;
      v.y = 0;
    }
  } else {
    // ceiling
    for (const c of G.colliders) {
      if (!c.active) continue;
      const head = p.y + body.height, prevHead = prevFeet + body.height;
      if (prevHead <= c.bottom + 0.01 && head > c.bottom && containsXZ(c, p.x, p.z, -0.1)) {
        p.y = c.bottom - body.height; v.y = 0; break;
      }
    }
  }
  // horizontal
  p.x += v.x * dt; p.z += v.z * dt;
  resolveWalls(body, step);
}

export function resolveWalls(body, step = 0.45) {
  const p = body.pos, r = body.radius;
  for (let iter = 0; iter < 2; iter++) {
    for (const c of G.colliders) {
      if (!c.active) continue;
      if (c === body.ground) continue;
      if (c.top <= p.y + step || c.bottom >= p.y + body.height) continue;
      if (c.kind === 'cyl') {
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
        if (d < m) {
          if (d < 1e-4) { p.x += m; continue; }
          p.x = c.x + (dx / d) * m; p.z = c.z + (dz / d) * m;
          body.hitWall = true;
        }
      } else {
        const cx = Math.max(c.x - c.hx, Math.min(p.x, c.x + c.hx));
        const cz = Math.max(c.z - c.hz, Math.min(p.z, c.z + c.hz));
        let dx = p.x - cx, dz = p.z - cz; const d = Math.hypot(dx, dz);
        if (d < r) {
          if (d < 1e-4) {
            // inside: push along min axis
            const px = c.hx + r - Math.abs(p.x - c.x), pz = c.hz + r - Math.abs(p.z - c.z);
            if (px < pz) p.x += Math.sign(p.x - c.x || 1) * px; else p.z += Math.sign(p.z - c.z || 1) * pz;
          } else {
            p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r;
          }
          body.hitWall = true;
        }
      }
    }
  }
}

export function updateMovers(t, dt) {
  for (const m of G.movers) m.update(t, dt);
}

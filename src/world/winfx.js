import * as THREE from 'three';

// ============================================================================
//  In-world win effects: gold coins that burst out of the machine / table and
//  bounce on the carpet (one instanced mesh), plus a warm light pulse on the
//  winning station. Created once, so the scene's light count never changes
//  (no shader recompiles mid-game).
// ============================================================================
const MAX = 240;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const rnd = (a, b) => a + Math.random() * (b - a);

export class WinFX {
  constructor(scene) {
    const geo = new THREE.CylinderGeometry(0.034, 0.034, 0.007, 20);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffc23a, metalness: 0.85, roughness: 0.28, emissive: 0x7a4a00, emissiveIntensity: 0.55 });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.coins = [];
    this.light = new THREE.PointLight(0xffc060, 0, 7, 1.5);
    scene.add(this.light);
    this.lightA = 0; this.lightPeak = 0;
  }

  /** Burst `n` coins from a world point, thrown toward `toward` (usually the camera). */
  fountain(from, toward, n, power = 1) {
    const dx = toward.x - from.x, dz = toward.z - from.z, dl = Math.hypot(dx, dz) || 1;
    const fx = dx / dl, fz = dz / dl;
    for (let i = 0; i < n && this.coins.length < MAX; i++) {
      const fwd = rnd(0.5, 1.7) * power, side = rnd(-1.3, 1.3) * power;
      this.coins.push({
        x: from.x + rnd(-0.12, 0.12), y: from.y + rnd(-0.05, 0.15), z: from.z + rnd(-0.12, 0.12),
        vx: fx * fwd - fz * side, vy: rnd(2.0, 4.2) * Math.sqrt(power), vz: fz * fwd + fx * side,
        rx: rnd(0, 6), ry: rnd(0, 6), rz: rnd(0, 6), wx: rnd(-14, 14), wy: rnd(-8, 8), wz: rnd(-14, 14),
        t: 0, life: rnd(2.2, 3.4), delay: (i / n) * 0.45 * Math.min(1, n / 40),
      });
    }
  }
  /** Warm light pulse at a world point (intensity ~4 BIG .. 12 JACKPOT). */
  glow(at, intensity) {
    this.light.position.copy(at);
    this.lightPeak = Math.max(this.lightA, intensity);
    this.lightA = this.lightPeak;
  }

  update(dt) {
    if (this.lightA > 0) {
      this.lightA = Math.max(0, this.lightA - dt * this.lightPeak * 0.55);
      this.light.intensity = this.lightA * (0.85 + 0.15 * Math.sin(performance.now() / 60));
    } else if (this.light.intensity) this.light.intensity = 0;
    if (!this.coins.length) { if (this.mesh.count) this.mesh.count = 0; return; }
    let n = 0;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      if (c.delay > 0) { c.delay -= dt; continue; }
      c.t += dt;
      if (c.t > c.life) { this.coins.splice(i, 1); continue; }
      c.vy -= 9.8 * dt;
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      if (c.y < 0.006) { // bounce on the carpet, then settle flat
        c.y = 0.006; c.vy = Math.abs(c.vy) > 0.6 ? -c.vy * 0.38 : 0; c.vx *= 0.55; c.vz *= 0.55;
        c.wx *= 0.5; c.wz *= 0.5; c.rx *= 0.6; c.rz *= 0.6;
      }
      c.rx += c.wx * dt; c.ry += c.wy * dt; c.rz += c.wz * dt;
      const k = Math.min(1, (c.life - c.t) / 0.4); // shrink away at the end
      _p.set(c.x, c.y, c.z); _q.setFromEuler(_e.set(c.rx, c.ry, c.rz)); _s.setScalar(Math.max(0.001, k));
      this.mesh.setMatrixAt(n++, _m.compose(_p, _q, _s));
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

import { clamp, damp, smooth } from './math.js';

// Live parking camera, independent of the seven replay cameras. Use a
// logarithmic radius so a two-finger zoom feels the same at either end.
export class ParkingView {
  constructor() {
    this.touches = new Map();
    this.reset();
  }
  reset(wide = false) {
    this.touches.clear();
    this.zoom = wide ? 1 : 0;
    this.angle = wide ? 0.065 : Math.PI;
    this.pitch = wide ? 0.34 : 0.27;
    this.first = true;
  }
  down(e) {
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  scale(delta) {
    this.zoom = clamp(this.zoom + delta, -0.1, 1.22);
  }
  move(e) {
    const p = this.touches.get(e.pointerId);
    if (!p) return false;
    const span = Math.min(innerHeight, innerWidth);
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    if (!dx && !dy) return false;
    if (this.touches.size === 1) {
      this.angle += (5.07 * dx) / span;
      this.pitch = clamp(this.pitch + (1.65 * dy) / span, 0.065, 1.42);
    } else {
      const q = [...this.touches.values()].find((point) => point !== p);
      const distance = (x, y) => Math.max(12, Math.hypot(x - q.x, y - q.y));
      this.scale(Math.log(distance(p.x, p.y) / distance(e.clientX, e.clientY)) * 0.48);
    }
    p.x = e.clientX;
    p.y = e.clientY;
    return true;
  }
  place(camera, car, others, dt) {
    const narrow = smooth(1.35, 0.52, camera.aspect);
    const ease = (a, b) => (this.first ? b : damp(a, b, 17, dt));
    this.k = ease(this.k, this.zoom);
    const wide = clamp(this.k);
    const pad = car.z > 100 && Math.abs(car.x) < 57 ? smooth(0.46, 1, wide) : 0;
    const ax = car.x * (1 - pad),
      az = car.z + (117.5 - car.z) * pad;
    this.yaw = ease(this.yaw, this.angle + car.yaw * (1 - pad) + pad * narrow * 1.04);
    const close = 7.2 + narrow * 2.8;
    // Fit the entire fan of bays from either end. On tall screens look
    // along the row to keep cars in the upper and lower part of the frame.
    const far = clamp(117 / Math.max(1.2, camera.aspect) + 13, 64, 110);
    const radius = close * Math.pow(far / close, this.k);
    const sin = Math.sin(this.yaw),
      cos = Math.cos(this.yaw);
    // Keep the sight line above neighbouring roofs on a crowded row.
    let pitch = this.pitch;
    for (const p of others) {
      const dx = p.x - ax,
        dz = p.z - az;
      const depth = dx * sin - dz * cos,
        side = Math.abs(dx * cos + dz * sin);
      if (depth < 1.2 || depth > radius + 2.8 || side >= 3) continue;
      pitch = Math.max(pitch, (1 - smooth(1.55, 3, side)) * Math.atan2(1.05, Math.max(1.75, depth - 1.7)));
    }
    this.elevation = ease(this.elevation, pitch);
    this.first = false;
    const d = Math.cos(this.elevation) * radius;
    camera.up.set(0, 1, 0);
    camera.clearViewOffset();
    camera.position.set(ax + sin * d, 0.74 + radius * Math.sin(this.elevation), az - cos * d);
    camera.lookAt(ax, 0.74, az);
    camera.fov = 42 + wide * 11 + narrow * 37;
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
  }
}

import { clamp, DEG, damp, wrap, smooth } from './math.js';

export const EXTRA_VIEWS = ['Орбита', 'У трассы', 'Дрон'];

// A shoulder-height orbit, a fixed trackside pan, and a slow aerial pass.
// Aim between nearby cars so a second car stays in a tandem shot.
export class FilmCamera {
  constructor() {
    this.reset();
  }
  reset() {
    this.angle = -0.92;
    this.height = 1.55;
    this.anchor = null;
    this.clock = 0;
  }
  update(world, c, others, mode, dt) {
    const { cam, track, viewport } = world;
    const first = world.first || mode !== world.lastMode;
    const aspect = viewport.width / viewport.height;
    const narrow = smooth(1.3, 0.44, aspect);
    let ox = 0,
      oz = 0,
      n = 1,
      span = 0;
    for (const other of others) {
      const x = other.x - c.x,
        z = other.z - c.z;
      const dist = Math.hypot(x, z);
      const k = 1 - smooth(7, 13, dist);
      ox += x * k;
      oz += z * k;
      n += k;
      span = Math.max(span, dist * k);
    }
    const ease = (v, target, speed) => (first ? target : damp(v, target, speed, dt));
    this.x = ease(this.x, ox / n, 5.2);
    this.z = ease(this.z, oz / n, 5.2);
    this.span = ease(this.span, span, span > this.span ? 8 : 2.9);
    const angle = c.yaw - c.beta * 0.69;
    this.heading = first ? angle : this.heading + wrap(angle - this.heading) * (1 - Math.exp(-dt * 6.25));
    const x = c.x + this.x,
      z = c.z + this.z;
    cam.up.set(0, 1, 0);
    cam.clearViewOffset();
    if (mode === 5) {
      const near = track.nearest(c.x, c.z);
      if (track.arena) {
        if (
          first ||
          !this.anchor ||
          Math.hypot(x - this.anchor.x, z - this.anchor.z) > 36 ||
          Math.hypot(x - this.anchor.x, z - this.anchor.z) < 3.2
        ) {
          this.anchor = {
            x: x + Math.sin(this.heading) * 16 + Math.cos(this.heading) * 9,
            z: z - Math.cos(this.heading) * 16 + Math.sin(this.heading) * 9,
          };
        }
      } else if (
        first ||
        !this.anchor ||
        track.delta(near.s, this.s) > 9 ||
        track.delta(near.s, this.s) < -42
      ) {
        this.s = near.s + 17;
        const side = track.delta(near.s, 0);
        const bend = wrap(track.at(this.s + 5).yaw - track.at(this.s - 6).yaw);
        this.anchor = track.at(
          this.s,
          (Math.abs(bend) < 0.038 ? (side > 0 ? 1 : -1) : Math.sign(bend)) * (track.half - 1.75)
        );
      }
      const { x: a, z: b } = this.anchor;
      const reach = Math.hypot(a - x, b - z);
      cam.position.set(a, 1.25 + smooth(7, 1.8, reach) * 2.15, b);
      cam.lookAt(x, 0.73, z);
      cam.fov = clamp(
        (2 *
          Math.atan(
            (2.64 + this.span * 0.38 + 0.15 * reach) / (Math.max(2.7, reach) * Math.min(aspect, 1.61))
          )) /
          DEG,
        18,
        79 + narrow * 18
      );
    } else {
      const drone = mode === 6;
      const yaw = drone ? this.clock * 0.23 - 0.93 : this.heading + this.angle;
      const radius =
        (drone ? 10.4 : 5.92) + this.span * (0.69 + 0.48 * narrow) + narrow * (drone ? 1.9 : 2.56);
      const level = drone ? 10.64 + 2.32 * Math.sin(this.clock * 0.51) : this.height + this.span * 0.18;
      cam.position.set(x + radius * Math.sin(yaw), level, z - radius * Math.cos(yaw));
      cam.lookAt(x, 0.67, z);
      cam.fov = (drone ? 49 : 42) + narrow * 33;
      if (!drone) cam.rotateZ(-c.roll * 0.12);
    }
    cam.updateMatrixWorld();
    // Keep body corners away from the edge as a pair moves past a low camera.
    const m = cam.matrixWorldInverse.elements;
    let required = 0;
    for (const car of [c, ...others]) {
      const weight = car === c ? 1 : 1 - smooth(7, 13, Math.hypot(car.x - c.x, car.z - c.z));
      if (!weight) continue;
      const sn = Math.sin(car.yaw),
        cs = Math.cos(car.yaw);
      for (let i = 0; i < 4; i++) {
        const side = i & 1 ? 0.94 : -0.94,
          along = i & 2 ? 2.31 : -2.15;
        const a = car.x + side * cs - along * sn,
          b = car.z + side * sn + along * cs;
        const z = Math.max(1, -(m[2] * a + m[6] * 0.71 + m[10] * b + m[14]));
        const left = Math.abs(m[0] * a + m[4] * 0.71 + m[8] * b + m[12]);
        const down = Math.abs(m[1] * a + m[5] * 0.71 + m[9] * b + m[13]);
        required = Math.max(required, (weight * Math.max(left / (aspect * 0.91), (down + 0.7) / 0.73)) / z);
      }
    }
    const fov = Math.min(104, Math.max(cam.fov, (2 * Math.atan(required)) / DEG));
    this.fov = ease(this.fov, fov, fov > this.fov ? 14 : 4);
    cam.fov = this.fov;
    cam.updateProjectionMatrix();
  }
}

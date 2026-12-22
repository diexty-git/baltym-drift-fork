import { clamp, damp, smooth } from './math.js';

import { sprungPose } from './dimensions.js';
import { lookSlip } from './chase.js';

// The eye rides the sprung shell. The neck follows lateral load more slowly
// than the chassis, and keeps part of the horizon stable in a transition.
export class DriverView {
  constructor(canvas) {
    this.lookX = 0;
    this.lookY = 0;
    this.left = this.right = false;
    this.active = false;
    let drag = null;
    const release = () => {
      this.lookX = this.lookY = 0;
      drag = null;
      this.left = this.right = false;
    };
    window.addEventListener('blur', release);
    window.addEventListener('keydown', (e) => {
      if (
        !this.active ||
        e.repeat ||
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)
      )
        return;
      if (e.code === 'KeyQ') this.left = true;
      if (e.code === 'KeyE') this.right = true;
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyQ') this.left = false;
      if (e.code === 'KeyE') this.right = false;
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || drag || e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== drag?.id || !this.active) return;
      this.lookX = clamp(((drag.x - e.clientX) * 3.4) / innerWidth, -1.56, 1.56);
      this.lookY = clamp(((e.clientY - drag.y) * 1.42) / innerHeight, -0.65, 0.39);
    });
    for (const type of ['pointercancel', 'pointerup', 'lostpointercapture'])
      canvas.addEventListener(type, (e) => {
        if (drag?.id === e.pointerId) release();
      });
  }
  moving() {
    return (
      Math.abs(this.pan - this.lookX - 1.18 * (Number(this.right) - Number(this.left))) > 0.0005 ||
      Math.abs(this.peek - this.lookY) > 0.0005
    );
  }
  update(world, car, dt, first) {
    const cam = world.cam,
      opts = world.opts;
    const narrow = smooth(1.22, 0.5, cam.aspect);
    const drift = smooth(2.3, 9, car.speed);
    const eyeMotion = opts.motion === false ? 0 : 1;
    const follow = (v, target, rate) => (first ? target : damp(v, target, rate, dt));
    const { roll: tilt, pitch, y: height } = sprungPose(car, world.driver.cfg.springs);
    this.lean = follow(this.lean, tilt * eyeMotion, 7.8);
    this.surge = follow(this.surge, pitch * eyeMotion, 6.5);
    this.pan = follow(this.pan, this.lookX + 1.18 * (Number(this.right) - Number(this.left)), 13.1);
    this.peek = follow(this.peek, this.lookY, 12.1);
    this.gaze = follow(this.gaze, lookSlip(car) * (0.49 + 0.23 * narrow), 10.1);
    const heading = car.yaw - this.gaze + this.pan;
    const s = Math.sin(car.yaw),
      c = Math.cos(car.yaw);
    const x = -0.313 - this.lean * 0.29 + 0.024 * Math.sin(this.pan);
    const seat = (opts.seat ?? 1) - 1;
    const y = 1.168 - 0.008 * narrow - 0.008 * seat;
    const z = 0.268 + seat * 0.064 + 0.48 * this.surge - 0.033 * Math.abs(Math.sin(this.pan));
    // Apply exactly the same pivot order as the body mesh.
    const xx = x * Math.cos(tilt) - y * Math.sin(tilt);
    const yy = x * Math.sin(tilt) + y * Math.cos(tilt);
    const zz = yy * Math.sin(pitch) + z * Math.cos(pitch) + world.driver.center;
    const impact = clamp(car.impact + car.nudge * 0.26);
    const compression =
      (Math.sin(world.age * 31.5) + 0.52 * Math.sin(world.age * 42.6)) *
      (0.00048 * drift + 0.0022 * car.off + 0.012 * impact) *
      eyeMotion;
    const h = yy * Math.cos(pitch) - z * Math.sin(pitch) + height + compression;
    cam.position.set(car.x + c * xx - s * zz, h, car.z + s * xx + c * zz);
    const vertical = -0.191 + 0.024 * seat + 0.04 * narrow + 0.72 * pitch - 0.17 * this.surge + this.peek;
    cam.lookAt(
      cam.position.x + Math.sin(heading),
      h + Math.tan(vertical),
      cam.position.z - Math.cos(heading)
    );
    cam.rotateZ(tilt * 0.79 - 0.23 * this.lean);
    const speed = clamp(car.speed / 35);
    this.fov = follow(this.fov, 66.5 + 23 * narrow + seat * 2 + speed * 4 * eyeMotion, 4.6);
    cam.fov = this.fov;
  }
}

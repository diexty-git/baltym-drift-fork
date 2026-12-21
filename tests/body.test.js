import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, MeshBasicMaterial, DoubleSide, Raycaster, Vector3 } from 'three';
import { AXLES, BASE, dimensions, sprungPose, SCREEN } from '../src/dimensions.js';
import { Batch } from '../src/geometry.js';
import { shell } from '../src/body.js';
import { cabin } from '../src/windows.js';
import { lamps } from '../src/fascia.js';
import { wheelGeo } from '../src/wheels.js';
import { outline } from '../src/silhouette.js';
import { bodyGap, clearance, collide } from '../src/contact.js';
import { Car } from '../src/physics.js';
import { CARS, cleanConfig, vehicleSpec } from '../src/specs.js';
import {
  newProfile,
  readProfile,
  saveProfile,
  applyBuild,
  displayBuild,
  buyStyle,
  isClassic,
} from '../src/profile.js';

const materials = ['paint', 'trim', 'glass', 'driver', 'decals', 'metal', 'emissive', 'brakes', 'reversing'];
function build(model, low = false, options = {}) {
  const cfg = cleanConfig({ ...options, model });
  const parts = Object.fromEntries(materials.map((k) => [k, new Batch(new MeshBasicMaterial())]));
  const b = { ...parts, cfg, low, classic: model === 1, wagon: model === 2, size: dimensions(model) };
  shell(b);
  cabin(b);
  lamps(b);
  return b;
}
function near(a, b, tol = 1e-6) {
  assert.ok(Math.abs(a - b) < tol, a + ' expected near ' + b);
}
test('Bumper stations use the axle origin and model-specific overhangs', () => {
  near(BASE, 2.424);
  for (const [i, len] of [4.13, 4.166, 4.115].entries()) {
    const d = dimensions(i);
    near(d.length, len);
    near(AXLES[0] - d.nose, i === 1 ? 0.65 : 0.651);
    near(d.tail - AXLES[1], [1.055, 1.092, 1.04][i]);
    const b = build(i, false, { wing: 1, vinyl: 2, wheels: 4 });
    const bump = b.trim.p.filter((_, j) => j % 3 === 2);
    near(Math.min(...bump), d.nose, 0.03);
    near(Math.max(...bump), d.tail, 0.03);
    const roof = b.paint.p.filter((_, j) => j % 3 === 1);
    near(Math.max(...roof), i === 2 ? 1.413 : 1.405, 0.001);
    const glass = b.glass.p;
    near(Math.min(...glass.filter((_, j) => j % 3 === 2)), SCREEN.z);
    near(Math.max(...glass.filter((_, j) => j % 3 === 2)), d.rearFoot);
  }
});
test('At a zero bumper gap mixed models meet at the physical ends of both cars', () => {
  for (const [i] of CARS.entries())
    for (const [j] of CARS.entries()) {
      const a = new Car({ model: i }),
        b = new Car({ model: j });
      const span = a.a + (AXLES[0] - dimensions(i).nose) + b.b + dimensions(j).tail - AXLES[1];
      a.z = span + 0.12;
      near(bodyGap(a, b), 0.12);
      near(clearance(a, b), 0.12);
      assert.equal(collide(a, b), null);
      a.z -= 0.13;
      near(collide(a, b).depth, 0.01);
    }
});
test('Snowbank contact follows front and rear overhangs, including the short estate tail', () => {
  for (const [i] of CARS.entries())
    for (const dir of [-1, 1]) {
      const c = new Car({ model: i });
      const half = 8;
      const length = c.spec.bodyLength * 0.5 + dir * c.spec.bodyOffset;
      near(c.bank({ offset: half - length + 0.029, rx: 0, rz: dir }, half), 0.029);
    }
});
test('Close and distant geometry has valid indices, UVs, normals and a bounded triangle count', () => {
  for (const [i] of CARS.entries())
    for (const low of [false, true]) {
      const b = build(i, low, { wing: 2, lights: 2, vinyl: 3 });
      let count = 0;
      for (const k of materials) {
        const { p, n, idx, col, uv } = b[k];
        assert.ok(idx.length > 0 && idx.length % 3 === 0);
        assert.ok(idx.every((j) => j >= 0 && j < p.length / 3));
        assert.equal(p.length, n.length);
        assert.equal(p.length, col.length);
        assert.equal(uv.length, (p.length * 2) / 3);
        assert.ok([p, n, col, uv].every((a) => a.every(Number.isFinite)));
        for (let j = 0; j < n.length; j += 3) near(Math.hypot(n[j], n[j + 1], n[j + 2]), 1, 0.001);
        count += idx.length / 3;
      }
      assert.ok(count < (low ? 17500 : 31500), 'body triangle budget ' + count);
      const group = new Group();
      const far = outline(group, b);
      assert.ok(group.children.every((m) => m.layers.mask === 4));
      if (low) {
        far(true);
        assert.ok(group.children.every((m) => m.layers.mask === 5));
        assert.ok(group.children.reduce((a, m) => a + m.geometry.index.count / 3, 0) < 1150);
        far(false);
        assert.ok(group.children.every((m) => m.layers.mask === 4));
      }
    }
});
test('Full lock and spring travel share a progressive compression limit with the cockpit', () => {
  for (const roll of [-0.09, -0.028, 0, 0.028, 0.09])
    for (const pitch of [-0.087, -0.019, 0, 0.054, 0.087]) {
      for (const level of [0, 1, 2, 3]) {
        const s = sprungPose({ pitch, roll }, level);
        assert.ok(Math.abs(s.roll) <= Math.abs(roll) && Math.abs(s.pitch) <= Math.abs(pitch));
        for (const x of [-0.831, 0.831])
          for (const z of AXLES) {
            assert.ok(s.y + x * s.roll - z * s.pitch >= -0.050001);
          }
      }
    }
  const neutral = sprungPose({ pitch: 0, roll: 0 }, 3);
  near(neutral.y, -0.027);
});
test('Pressed wheels preserve rolling diameter on each car, including low detail', () => {
  for (const [model] of CARS.entries())
    for (const low of [true, false])
      for (let style = 0; style <= 4; style++) {
        const geometry = wheelGeo(style, null, low, model);
        assert.ok(geometry.attributes.color.array.every(Number.isFinite));
        const a = geometry.attributes.position;
        let r = 0;
        for (let j = 0; j < a.count; j++) r = Math.max(r, Math.hypot(a.getY(j), a.getZ(j)));
        near(r, 0.298, 0.006);
      }
});
test('Preview is read only and the previous drift build survives a Classic swap and reload', () => {
  const p = newProfile(),
    data = {};
  const store = {
    getItem: (k) => data[k],
    setItem: (k, v) => {
      data[k] = v;
    },
  };
  p.model = 1;
  p.garage[1].engine = 3;
  p.garage[1].paint = 7;
  assert.ok(buyStyle(p, 'wheels', 3));
  const before = structuredClone(p);
  for (const [i] of CARS.entries()) assert.ok(isClassic(displayBuild(p, i, true)));
  assert.deepEqual(p, before);
  const spec = vehicleSpec(p.garage[1]);
  applyBuild(p, 1, true);
  assert.ok(isClassic(p.garage[1]));
  assert.deepEqual(vehicleSpec(p.garage[1]), spec);
  assert.equal(p.garage[1].paint, 7);
  assert.deepEqual(p.garage[0], before.garage[0]);
  assert.ok(saveProfile(p, store));
  const after = readProfile(store);
  assert.ok(isClassic(after.garage[1]));
  applyBuild(after, 1, false);
  assert.deepEqual(after.garage, before.garage);
  assert.deepEqual(after.owned, before.owned);
  assert.equal(after.credits, before.credits);
});

// Trace the thin seams between the wrap-around roof posts and the sides.
// Treat glass as solid, so these rays detect daylight through a missing panel.
test('Roof pillars close the windscreen and the estate rear quarters on both sides', () => {
  const ray = new Raycaster(),
    origin = new Vector3(0, 0.94, 0.162);
  for (const [i] of CARS.entries())
    for (const low of [false, true]) {
      const b = build(i, low, { vinyl: 2, wing: 1, wheels: 4 }),
        group = new Group();
      for (const part of [b.paint, b.glass, b.trim, b.metal]) {
        part.mat.side = DoubleSide;
        part.finish(group);
      }
      const probes = [
        [0.88, -1, 0.054],
        [0.864, -1, 0.039],
        [0.868, -1, 0.062],
        [0.5, 1, 0.042],
        [0.5, 1, 0.046],
      ];
      if (i === 2)
        for (const [x, y] of [
          [0.4, -0.12],
          [0.404, -0.187],
          [0.395, 0.031],
          [0.755, -0.367],
          [0.762, -0.332],
        ])
          probes.push([x, 1, y]);
      for (const s of [-1, 1])
        for (const [x, z, y] of probes) {
          ray.set(origin, new Vector3(s * x, -y, z).normalize());
          assert.ok(
            ray.intersectObjects(group.children, false).length,
            'open seam at ' + [i, low, s * x, y, z]
          );
        }
    }
});

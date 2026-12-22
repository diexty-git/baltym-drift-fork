import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fitPanels, readPanels } from '../src/coachwork.js';
import { Group, Matrix4, MeshBasicMaterial, DoubleSide, Raycaster, Vector3 } from 'three';
import { AXLES, BASE, dimensions, sprungPose, SCREEN } from '../src/dimensions.js';
import { Batch } from '../src/geometry.js';
import { shell } from '../src/body.js';
import { cabin } from '../src/windows.js';
import { poseRacer } from '../src/racer.js';
import { lamps } from '../src/fascia.js';
import { wheels, wheelGeo } from '../src/wheels.js';
import { outline } from '../src/silhouette.js';
import { OPTICS } from '../src/visibility.js';
import { lampUniforms } from '../src/lights.js';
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
function build(model, low = false, options = {}, library = null) {
  const cfg = cleanConfig({ ...options, model });
  const parts = Object.fromEntries(materials.map((k) => [k, new Batch(new MeshBasicMaterial())]));
  const b = {
    ...parts,
    cfg,
    low,
    classic: model === 1,
    wagon: model === 2,
    size: dimensions(model),
    coachbuilt: !!library,
    printOnSteel: !!library && cfg.vinyl !== 2,
  };
  shell(b);
  cabin(b);
  lamps(b);
  if (library) fitPanels(b, library[model]);
  return b;
}
function near(a, b, tol = 1e-6) {
  assert.ok(Math.abs(a - b) < tol, a + ' expected near ' + b);
}
const libraryFile = readFileSync(new URL('../src/coachwork.bin', import.meta.url));
const payload = Uint8Array.from(gunzipSync(libraryFile)).buffer;
const library = readPanels(payload);
test('Helmet, column and gloves share one indexed batch and bounded movement', () => {
  for (const low of [true, false]) {
    const { driver } = build(0, low);
    const pilot = driver.finish(new Group());
    const drive = poseRacer(pilot, driver.joints);
    const shader = {
      uniforms: {},
      vertexShader: '#include <beginnormal_vertex>\n#include <begin_vertex>',
    };
    pilot.material.onBeforeCompile(shader);
    const joint = pilot.geometry.attributes.joint;
    assert.equal(joint.count, pilot.geometry.attributes.position.count);
    assert.equal(joint.getX(0), 0);
    assert.ok(driver.joints.every(([i, id, w]) => joint.getX(i) === id && w >= 0 && w <= 1));
    assert.ok(driver.joints.some(([, id, w]) => id === 3 && w > 0 && w < 1));
    assert.ok(driver.joints.some(([, id]) => id === 1));
    assert.equal(driver.joints.some(([, id]) => id === 2), !low);
    drive({ steerL: -1.1, steerR: -1, beta: 1.2 });
    const v = shader.uniforms.racerAngles.value;
    near(v.x, 0.59);
    near(v.y, 2.1 * 2.27);
    near(v.z, 0.91);
    drive({ steerL: 0.25, steerR: 0.28, beta: -0.5 });
    assert.ok(v.x < 0 && v.y < v.z && v.z < 0);
    drive({});
    near(v.length(), 0);
  }
});
test('Blender panel library rejects incomplete downloads, zero normals and invalid indices', () => {
  assert.ok(libraryFile.length < 230 * 1024);
  assert.throws(() => readPanels(payload.slice(0, -1)));
  const corrupt = payload.slice(0);
  new DataView(corrupt).setUint16(corrupt.byteLength - 2, 65535, true);
  assert.throws(() => readPanels(corrupt), /index/);
  const normals = payload.slice(0);
  new Uint8Array(normals, library[0][0].start + 6, 3).fill(0);
  assert.throws(() => readPanels(normals), /normal/);
});
test('Fitted panels keep wheelbase, overhangs, mobile budgets and tunable lights for each body', () => {
  for (const [model] of CARS.entries())
    for (const low of [false, true]) {
      const street = build(model, low, { wing: 1, wheels: 4, vinyl: 2, lights: 0 }, library);
      const race = build(model, low, { wing: 2, vinyl: 0, lights: 2 }, library);
      const xenon = build(model, low, { vinyl: 1, lights: 1 }, library);
      const d = dimensions(model);
      assert.notDeepEqual(street.emissive.col, xenon.emissive.col);
      assert.ok(street.emissive.p.length < race.emissive.p.length);
      assert.ok(race.paint.uv.some((u) => u > 2) && !street.paint.uv.some((u) => u > 2));
      assert.ok(race.decals.idx.length < 70);
      for (const b of [street, race, xenon]) {
        const count = materials.reduce((n, key) => n + b[key].idx.length / 3, 0);
        assert.ok(count < (low ? 17500 : 31500), 'triangles ' + count);
        for (const key of materials) {
          const { p, col, n, idx, uv } = b[key];
          assert.equal(p.length, n.length);
          assert.equal(p.length, col.length);
          assert.equal(p.length / 3, uv.length / 2);
          assert.ok(idx.every((i) => i >= 0 && i < p.length / 3));
          assert.ok([p, n, col, uv].every((a) => a.every(Number.isFinite)));
          for (let i = 0; i < n.length; i += 3) near(Math.hypot(n[i], n[i + 1], n[i + 2]), 1, 0.001);
        }
      }
      const profile = street.trim.p.filter((_, i) => i % 3 === 2);
      near(Math.min(...profile), d.nose, 0.03);
      near(Math.max(...profile), d.tail, 0.03);
      // Trace boot and bonnet skins from above. A missing deck must fail even
      // though the engine and floor boxes beneath it also return intersections.
      const body = new Group();
      street.paint.mat.side = DoubleSide;
      street.paint.finish(body);
      for (const z of model === 2 ? [-1.48, -1.01] : [-1.48, -1.01, 1.843, 2.12])
        for (const x of [-0.65, -0.33, 0, 0.33, 0.65]) {
          const ray = new Raycaster(new Vector3(x, 1.68, z), new Vector3(0, -1, 0));
          const hit = ray.intersectObjects(body.children, false)[0];
          assert.ok(hit && hit.point.y > 0.764 && hit.point.y < 0.933, 'open pressing ' + [model, x, z]);
        }
    }
});
test('Instanced wheels face outwards at full lock and stay sharp on the locked rear axle', () => {
  for (const style of [0, 1, 2, 3, 4]) {
    const parent = new Group();
    const cfg = { model: 1, wheels: style };
    const animate = wheels(parent, cfg, new MeshBasicMaterial(), false, new MeshBasicMaterial());
    const [tyres, caps] = parent.children;
    assert.equal(parent.children.length, style === 4 ? 2 : 1);
    assert.ok(tyres.isInstancedMesh && tyres.count === 4);
    const c = new Car(cfg);
    c.u = 19;
    c.v = 8;
    c.steerL = 0.76;
    c.steerR = 0.83;
    c.frontSpin = -1.65;
    c.rearSpin = 1.82;
    c.wheel = 0;
    c.hand = 1;
    animate(c);
    const blur = tyres.geometry.attributes.exposure;
    for (let n = 0; n < 4; n++) {
      const m = new Matrix4();
      tyres.getMatrixAt(n, m);
      assert.ok(m.determinant() > 0.87);
      const face = new Vector3(1, 0, 0).transformDirection(m);
      assert.ok(face.x * (n % 2 ? 1 : -1) > 0.6);
      near(m.elements[14], AXLES[n >> 1]);
      if (caps) {
        const hub = new Matrix4();
        caps.getMatrixAt(n, hub);
        assert.ok(hub.equals(m));
      }
      if (n < 2) assert.ok(blur.getX(n) > 0.4);
      else near(blur.getX(n), 0);
    }
    c.u = c.v = c.hand = 0;
    c.wheel = -28;
    animate(c);
    near(blur.getX(0), 0);
    assert.ok(blur.getX(2) > 0.95);
    animate(c, false);
    assert.ok(parent.children.every((m) => !m.visible));
  }
});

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
test('Mirrors keep a cheap complete car even when the main view switches detail levels', () => {
  for (const [i] of CARS.entries()) {
    const body = new Group();
    const toggle = outline(body, build(i, true), false, true);
    assert.ok(body.children.length >= 3);
    assert.ok(body.children.reduce((a, m) => a + m.geometry.index.count / 3, 0) < 1150);
    for (const far of [false, true, false]) {
      toggle(far);
      assert.ok(body.children.every((m) => m.layers.isEnabled(OPTICS)));
      assert.equal(body.children.filter((m) => m.layers.isEnabled(2)).length, 2);
      assert.ok(body.children.every((m) => m.layers.isEnabled(0) === far));
    }
  }
});
test('The parking panorama keeps the same silhouette in two draws with live brake colour and vinyl', () => {
  for (const [model] of CARS.entries()) {
    const body = new Group(),
      ordinary = new Group();
    const b = build(model, true, { vinyl: 1, lights: 2 });
    b.paint.mat.color.set(0x2958e0);
    const far = outline(body, b, lampUniforms(), true);
    outline(ordinary, b, null, true);
    assert.equal(body.children.length, 2);
    const [solid, decals] = body.children;
    const count = (group) => group.children.reduce((sum, mesh) => sum + mesh.geometry.index.count, 0);
    assert.equal(count(body), count(ordinary));
    assert.equal(decals.material, b.decals.mat);
    assert.ok(!decals.layers.isEnabled(2) && solid.layers.isEnabled(2));
    const { uv, color } = solid.geometry.attributes;
    const kinds = new Set();
    for (let n = 0; n < uv.count; n++) {
      kinds.add(uv.getY(n));
      if (uv.getY(n) === 1) assert.ok(color.getZ(n) > color.getX(n));
    }
    assert.deepEqual([...kinds], [0, 1, 2, 3]);
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
    solid.material.onBeforeCompile(shader);
    b.brakes.mat.color.set(0xff4931);
    assert.equal(shader.uniforms.stopTint.value.getHex(), 0xff4931);
    far(true);
    assert.ok(body.children.every((m) => m.layers.isEnabled(0)));
    far(false);
    assert.ok(body.children.every((m) => !m.layers.isEnabled(0) && m.layers.isEnabled(OPTICS)));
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

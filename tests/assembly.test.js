import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Group, MeshBasicMaterial, Matrix4, Vector3 } from 'three';
import { cleanConfig, CARS } from '../src/specs.js';
import { dimensions, TRACK, AXLES } from '../src/dimensions.js';
import { hinges, movingPanels, travel } from '../src/hinges.js';
import { galleryHash } from '../src/showroom.js';
import { readPanels, fitPanels } from '../src/coachwork.js';
import { Batch } from '../src/geometry.js';
import { shell } from '../src/body.js';
import { cabin } from '../src/windows.js';
import { lamps } from '../src/fascia.js';
import { furnish } from '../src/service.js';
import { wheels } from '../src/wheels.js';

const bin = (name) => readFileSync(new URL('../src/' + name + '.bin', import.meta.url));
const bytes = (name) => Uint8Array.from(gunzipSync(bin(name))).buffer;
const outer = bytes('coachwork'),
  inner = bytes('service-bay');
const shellParts = readPanels(outer),
  extras = readPanels(inner, true);
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' should be ' + b);

test('a workshop download cannot replace a vehicle or install on the wrong joint', () => {
  assert.ok(bin('service-bay').length < 400 * 1024);
  assert.throws(() => readPanels(outer, true), /Unknown/);
  assert.throws(() => readPanels(inner), /Unknown/);
  assert.throws(() => readPanels(inner.slice(0, -1), true));
  for (const [service, payload] of [
    [false, outer],
    [true, inner],
  ]) {
    const broken = payload.slice(0);
    new Uint8Array(broken)[8] = (service ? 2 : 6) << 2;
    assert.throws(() => readPanels(broken, service), /Broken panel/);
    const section = payload.slice(0);
    new Uint8Array(section)[13] = service ? 1 : 42;
    assert.throws(() => readPanels(section, service), /Broken panel/);
  }
  for (const parts of extras) {
    assert.ok(parts.some((p) => p.section === 44 && p.joint === 0));
    assert.ok(parts.some((p) => p.section === 62 && p.joint === 1));
    assert.ok(parts.some((p) => p.section === 66 && p.joint === 0));
  }
});
test('inspection links are distinct from invites and unknown fragments', () => {
  for (const { id } of CARS)
    for (const prefix of ['', 'assembly-', 'engine-', 'doors-', 'parts-'])
      assert.ok(galleryHash('#' + prefix + id));
  for (const invalid of ['#engine-', '2105', '#assembly-2107', '#room=2105', '#parts-2106-2104', '#66'])
    assert.equal(galleryHash(invalid), false);
});

function workshop(model, street) {
  const cfg = cleanConfig({
    model,
    vinyl: street ? 2 : 0,
    wheels: street ? 4 : 0,
    lights: street ? 0 : 2,
    wing: street ? 1 : 0,
  });
  const b = {
    cfg,
    classic: model === 1,
    wagon: model === 2,
    size: dimensions(model),
    low: false,
    coachbuilt: true,
    workshop: true,
    printOnSteel: !street,
  };
  for (const kind of [
    'paint',
    'trim',
    'glass',
    'driver',
    'decals',
    'metal',
    'emissive',
    'brakes',
    'reversing',
  ]) {
    b[kind] = new Batch(new MeshBasicMaterial());
    b[kind].mat.name = kind;
  }
  const mount = movingPanels(b);
  shell(b);
  cabin(b);
  lamps(b);
  fitPanels(b, shellParts[model]);
  furnish(b);
  fitPanels(b, extras[model]);
  assert.equal(b.driver.p.length, 0, 'pilot must not occupy garage seats');
  const root = new Group();
  const pose = mount(root);
  root.updateMatrixWorld();
  return { pose, root, joints: hinges(b.size) };
}

test('all workshop panels move rigidly and reassemble without accumulating vertex or joint errors', () => {
  for (let model = 0; model < 3; model++)
    for (const street of [true, false]) {
      const { pose, root, joints } = workshop(model, street);
      const fixed = root.children.filter((o) => o.isMesh);
      assert.ok(fixed.length <= 8);
      const snapshot = fixed.map((ob) => ob.geometry.attributes.position.array.slice());
      const pivots = joints.slice(1).map((h) => root.getObjectByName(h.name));
      assert.equal(new Set(pivots).size, 5);
      for (const pivot of pivots) {
        assert.ok(pivot.children[0].children.length >= 3);
        assert.ok(pivot.children[0].matrixWorld.equals(new Matrix4()));
      }
      pose(1, 0);
      root.updateMatrixWorld();
      close(pivots[0].rotation.x, joints[1].angle);
      for (const p of pivots.slice(1)) close(p.rotation.y, 0);
      pose(1, 1);
      root.updateMatrixWorld();
      for (const [i, p] of pivots.entries()) {
        const j = joints[i + 1];
        close(p.rotation[j.axis], j.angle);
        if (i) {
          const end = new Vector3(...j.at);
          end.z += 0.7;
          end.applyMatrix4(p.children[0].matrixWorld);
          assert.ok(Math.abs(end.x) > 1.35);
        }
      }
      pose(0, 0);
      for (const f of [0.15, 0.27, 0.78, 0.5, 1]) pose(0, 0, f);
      root.updateMatrixWorld();
      for (const [i, p] of pivots.entries()) {
        const j = joints[i + 1];
        close(new Vector3(...j.at).add(new Vector3(...j.travel)).distanceTo(p.position), 0);
      }
      for (const [i, o] of fixed.entries()) {
        const attr = o.geometry.attributes.position;
        assert.equal(attr.array.length, snapshot[i].length);
        assert.ok(attr.array.every(Number.isFinite));
        assert.equal(o.geometry.index.count % 3, 0);
        assert.ok(o.geometry.index.array.every((index) => index < attr.count));
        if (o.material.name === 'brakes' || o.material.name === 'reversing') {
          const move = travel(22);
          for (let j = 0; j < attr.array.length; j++) close(attr.array[j] - snapshot[i][j], move[j % 3]);
        }
      }
      const versions = fixed.map((m) => m.geometry.attributes.position.version);
      pose(0, 0, 1);
      assert.deepEqual(
        fixed.map((m) => m.geometry.attributes.position.version),
        versions
      );
      for (const f of [0.93, 0.48, 0.17, 0.72, 0.65, 0.2, 1, 0.5, 0]) pose(0, 0, f);
      root.updateMatrixWorld();
      for (const [i, o] of fixed.entries())
        assert.deepEqual(o.geometry.attributes.position.array, snapshot[i]);
      for (const p of pivots) assert.ok(p.children[0].matrixWorld.equals(new Matrix4()));
      for (const shift of pose.axles) close(shift, 0);
    }
});

test('the calipers track the steering but cancel wheel spin on both axles and both sides', () => {
  for (const workshop of [true, false]) {
    const root = new Group(),
      mat = new MeshBasicMaterial();
    const step = wheels(
      root,
      cleanConfig({ model: 0, wheels: 0 }),
      mat,
      false,
      new MeshBasicMaterial(),
      workshop
    );
    assert.equal(root.children.length, workshop ? 2 : 1);
    const rolling = root.getObjectByName('Tyres');
    const fixed = root.getObjectByName('Hubs') ?? rolling;
    const geo = fixed.geometry,
      uv = geo.attributes.uv;
    const j = geo.index.array.find((k) => uv.getX(k) === -2);
    assert.ok(Number.isInteger(j));
    if (workshop) assert.ok(rolling.geometry.index.array.every((k) => uv.getX(k) !== -2));
    const local = new Vector3().fromBufferAttribute(geo.attributes.position, j);
    const upright = geo.attributes.upright;
    const vertex = (i) => {
      const x = upright.getX(i),
        y = upright.getY(i);
      const matrix = new Matrix4();
      fixed.getMatrixAt(i, matrix);
      return new Vector3(local.x, x * local.y - y * local.z, y * local.y + x * local.z).applyMatrix4(matrix);
    };
    const state = { steerL: -0.6, steerR: -0.44, frontSpin: 0, rearSpin: 0, u: 0, v: 0, hand: 0 };
    step(state);
    const ref = [0, 1, 2, 3].map(vertex);
    for (const spin of [-2.4, 0.2, 1.34, 5.13, 33.5]) {
      step(
        { ...state, frontSpin: spin, rearSpin: spin * 1.21 },
        true,
        workshop ? [1.113, -0.073, 0.227] : null
      );
      for (const [i, p] of ref.entries()) {
        close(vertex(i).distanceTo(p), 0);
        const matrix = new Matrix4();
        rolling.getMatrixAt(i, matrix);
        close(Math.abs(matrix.elements[12]), TRACK[i >> 1] + (workshop ? 1.113 : 0));
        close(matrix.elements[14], AXLES[i >> 1] + (workshop ? (i < 2 ? -0.073 : 0.227) : 0));
      }
    }
  }
});

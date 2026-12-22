import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Group, MeshBasicMaterial, Matrix4, Vector3 } from 'three';
import { cleanConfig, CARS } from '../src/specs.js';
import { dimensions, TRACK, AXLES, SCREEN } from '../src/dimensions.js';
import { hinges, movingPanels, travel } from '../src/hinges.js';
import { stays } from '../src/luggage.js';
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
    for (const prefix of [
      '',
      'assembly-',
      'chassis-',
      'chassis-assembly-',
      'engine-',
      'doors-',
      'parts-',
      'boot-',
      'boot-engine-',
      'boot-doors-',
      'boot-parts-',
    ])
      assert.ok(galleryHash('#' + prefix + id));
  for (const invalid of [
    '#engine-',
    '#boot-assembly-2105',
    '#chassis-doors-2106',
    '#boot-chassis-2104',
    '#boot-boot-2106',
    '#boot-',
    '2105',
    '#assembly-2107',
    '#room=2105',
    '#parts-2106-2104',
    '#66',
  ])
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
  const linkage = new Group();
  linkage.position.set(0, SCREEN.y, SCREEN.z);
  linkage.rotation.x = Math.atan2(SCREEN.run, SCREEN.rise);
  const pose = mount(root, linkage);
  root.updateMatrixWorld();
  return { pose, root, linkage, joints: hinges(b.size) };
}

test('all workshop panels move rigidly and reassemble without accumulating vertex or joint errors', () => {
  for (let model = 0; model < 3; model++)
    for (const street of [true, false]) {
      const { pose, root, joints, linkage } = workshop(model, street);
      const park = linkage.position.clone();
      const angle = linkage.rotation.x;
      const fixed = root.children.filter((o) => o.isMesh);
      assert.ok(fixed.length <= 8);
      const snapshot = fixed.map((ob) => ob.geometry.attributes.position.array.slice());
      const pivots = joints.slice(1).map((h) => root.getObjectByName(h.name));
      assert.equal(new Set(pivots).size, 6);
      for (const pivot of pivots) {
        assert.ok(pivot.children[0].children.length >= 3);
        assert.ok(pivot.children[0].matrixWorld.equals(new Matrix4()));
      }
      assert.equal(pose.revision, 0);
      pose(0, 0);
      assert.equal(pose.revision, 0);
      pose(1, 0);
      assert.equal(pose.revision, 1);
      pose(1, 0);
      assert.equal(pose.revision, 1, 'stationary panels reuse their shadow map');
      root.updateMatrixWorld();
      close(pivots[0].rotation.x, joints[1].angle);
      assert.deepEqual(linkage.position, park);
      for (const p of pivots.slice(1)) close(p.rotation.y, 0);
      pose(1, 1);
      close(pivots[5].rotation.x, 0);
      pose(1, 1, 0, 1);
      assert.equal(pose.revision, 3);
      root.updateMatrixWorld();
      for (const [i, p] of pivots.entries()) {
        const j = joints[i + 1];
        close(p.rotation[j.axis], j.angle);
        if (i && i < 5) {
          const end = new Vector3(...j.at);
          end.z += 0.7;
          end.applyMatrix4(p.children[0].matrixWorld);
          assert.ok(Math.abs(end.x) > 1.35);
        }
      }
      const door = pivots[5].children[0];
      const latch = new Vector3(0, model === 2 ? 0.455 : 0.769, model === 2 ? 2.273 : dimensions(model).rear);
      assert.ok(latch.applyMatrix4(door.matrixWorld).y > 1.32);
      assert.equal(
        door.children.some((m) => m.material.name === 'glass'),
        model === 2,
        'only the estate lifts its rear glass'
      );
      pose(0, 0);
      const glass = fixed.find((m) => m.material.name === 'glass');
      const windshield = glass.geometry.attributes.position;
      const pane = Array.from({ length: windshield.count }, (_, i) => i).find(
        (i) =>
          Math.abs(windshield.getY(i) - SCREEN.y) < 1e-5 &&
          Math.abs(windshield.getZ(i) - SCREEN.z) < 1e-5 &&
          Math.abs(Math.abs(windshield.getX(i)) - SCREEN.half) < 1e-5
      );
      assert.ok(Number.isInteger(pane), 'locate the lower windscreen corner');
      const anchor = new Vector3().fromBufferAttribute(windshield, pane);
      for (const f of [0.15, 0.27, 0.78, 0.5, 1]) {
        pose(0, 0, f);
        const at = new Vector3().fromBufferAttribute(windshield, pane);
        close(at.sub(anchor).distanceTo(linkage.position.clone().sub(park)), 0);
        close(linkage.rotation.x, angle);
      }
      close(linkage.position.distanceTo(park.clone().add(new Vector3(...travel('Windscreen')))), 0);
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
      assert.deepEqual(linkage.position, park);
    }
});

test('chassis mode isolates running gear in the existing buffers and restores the complete shell', () => {
  for (let model = 0; model < 3; model++)
    for (const street of [true, false]) {
      const { pose, root, linkage } = workshop(model, street);
      const batches = root.children.filter((node) => node.isMesh);
      const buffers = batches.map((node) => node.geometry);
      const rest = buffers.map((g) => g.attributes.position.array.slice());
      for (const f of [0, 0.26, 0.72, 1, 0]) {
        pose(0, 0, f, 0, true);
        assert.equal(pose.stripped, true);
        assert.equal(linkage.visible, false);
        assert.ok(root.children.filter((node) => node.isGroup).every((g) => !g.visible));
        const seen = batches.filter((node) => node.visible);
        assert.deepEqual(seen.map((m) => m.material.name).sort(), ['metal', 'trim']);
        let tris = 0;
        for (const { geometry: g } of seen) {
          const { start, count } = g.drawRange;
          tris += count / 3;
          assert.equal(start % 3, 0);
          assert.equal(count % 3, 0);
          assert.ok(start > 0 && count > 0 && start + count <= g.index.count);
          for (let j = start; j < start + count; j++) {
            const i = g.index.array[j];
            assert.ok(Math.abs(g.attributes.position.getX(i)) < 0.8);
            assert.ok(Number.isFinite(g.attributes.position.getY(i)));
          }
        }
        assert.ok(tris > 18000 && tris < 54000, 'running gear triangles ' + tris);
        pose(0, 0, f);
        assert.equal(linkage.visible, true);
        assert.ok(root.children.every((node) => node.visible));
        batches.forEach((mesh, i) => {
          assert.equal(mesh.geometry, buffers[i]);
          assert.deepEqual(mesh.geometry.drawRange, { start: 0, count: Infinity });
          if (f === 0) assert.deepEqual(mesh.geometry.attributes.position.array, rest[i]);
        });
      }
    }
});

test('estate gas springs stay coaxial as the lid opens and unclip before disassembly', () => {
  const { pose, root } = workshop(2, false);
  const lower = root.getObjectByName(stays.barrels);
  const upper = root.getObjectByName(stays.rods);
  const hinge = root.getObjectByName('Tailgate').children[0];
  const a = new Vector3(...stays.lower);
  const b = new Vector3(...stays.upper);
  const closed = b.clone().sub(a).normalize();
  const open = (amount, spread = 0) => {
    pose(0, 0, spread, amount);
    root.updateMatrixWorld();
    const line = upper.position.clone().sub(lower.position);
    assert.ok(line.length() > 0.375 && line.length() < 0.564);
    close(lower.position.distanceTo(a), 0);
    for (const node of [lower, upper]) {
      close(closed.clone().transformDirection(node.matrixWorld).distanceTo(line.clone().normalize()), 0);
      assert.deepEqual(node.scale.toArray(), [1, 1, 1]);
    }
    const gap = upper.position.distanceTo(b.clone().applyMatrix4(hinge.matrixWorld));
    if (spread === 1) assert.ok(gap > 0.7);
    else close(gap, 0);
    return line.length();
  };
  const rest = open(0);
  for (let i = 1; i <= 24; i++) open(i / 24);
  assert.ok(open(1) > rest + 0.17);
  for (let i = 23; i >= 0; i--) open(i / 24);
  close(open(0, 1), rest);
  close(open(0), rest);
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

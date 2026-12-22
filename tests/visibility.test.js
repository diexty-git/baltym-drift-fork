import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { sectorCull, inMirrors, OPTICS } from '../src/visibility.js';
import { Batch } from '../src/geometry.js';
import { drift, SnowPack } from '../src/snowbank.js';
import { castSun } from '../src/sun-shadow.js';
import { random } from '../src/math.js';
import { TRACKS } from '../src/tracks.js';
import { campSites } from '../src/ice-camp.js';
import { flexibleCones } from '../src/slalom.js';

function draw(mesh, camera) {
  camera.updateMatrixWorld();
  mesh.updateMatrixWorld();
  mesh.onBeforeRender(null, null, camera);
  const geo = mesh.geometry;
  const { start, count } = geo.drawRange;
  assert.ok(start >= 0 && start + count <= geo.index.count);
  return geo.index.array.slice(start, start + count);
}

test('A stationary camera reuses its sector indices after both mirrors and the shadow pass', () => {
  const root = new T.Group();
  const batch = new Batch(new T.MeshBasicMaterial());
  for (const x of [-116, 116]) {
    for (let i = 0; i < 96; i++) batch.box(x, 0, -i * 0.011, 0.77, 0.45, 0.47);
  }
  const mesh = castSun(batch.finish(root));
  const count = mesh.geometry.index.count;
  sectorCull(mesh);
  inMirrors(root);
  const cam = new T.PerspectiveCamera(48, 1);
  const ice = cam.clone();
  const rear = cam.clone();
  const shadow = new T.OrthographicCamera(-9, 9, 9, -9, 0.1, 150);
  ice.layers.set(OPTICS);
  rear.layers.set(OPTICS);
  shadow.layers.set(2);
  ice.userData.opticalView = 1;
  rear.userData.opticalView = 2;
  assert.ok(ice.layers.test(mesh.layers));
  cam.position.set(-116, 0, 7);
  ice.position.set(116, 0, 7);
  rear.position.set(-116, 0, 7);
  shadow.position.copy(ice.position);
  const left = draw(mesh, cam);
  const right = draw(mesh, ice);
  assert.equal(left.length, count / 2);
  assert.equal(right.length, count / 2);
  assert.notDeepEqual(left, right);
  assert.deepEqual(draw(mesh, rear), left);
  assert.deepEqual(draw(mesh, shadow), right);
  const version = mesh.geometry.index.version;
  assert.deepEqual(draw(mesh, cam), left);
  assert.equal(mesh.geometry.index.version, version);
  cam.position.x = 0;
  assert.equal(draw(mesh, cam).length, 0);
  cam.position.x = 116;
  assert.deepEqual(draw(mesh, cam), right);
  assert.deepEqual(draw(mesh, rear), left);
});

test('A coarse optical bank follows the original crest and uses the same mutable snow pressure', () => {
  const batch = new Batch(new T.MeshBasicMaterial());
  const ring = Array.from({ length: 506 }, (_, i) => {
    const a = (2 * Math.PI * i) / 505,
      rx = Math.cos(a),
      rz = Math.sin(a);
    return { x: 63 * rx, z: 63 * rz, rx, rz, s: 63 * a };
  });
  drift(batch, ring, random(109));
  const mesh = batch.finish(new T.Group());
  const geo = mesh.geometry;
  const snow = new SnowPack(geo);
  const original = geo.index.count;
  sectorCull(mesh, 18, batch.opticalIndices);
  const cam = new T.OrthographicCamera(-101, 101, 101, -101, 0.1, 310);
  cam.position.set(0, 180, 0);
  cam.lookAt(0, 0, 0);
  assert.equal(draw(mesh, cam).length, original);
  cam.userData.opticalView = 2;
  const reflected = draw(mesh, cam);
  assert.equal(reflected.length, batch.opticalIndices.length);
  assert.ok(reflected.length < original / 3);
  assert.ok(reflected.every((id) => id < geo.attributes.position.count));
  assert.ok(reflected.includes(0));
  assert.ok(snow.press({ x: 63.34, z: 0, yaw: 0 }));
  assert.ok(reflected.some((id) => geo.attributes.uv.getX(id) > 0.5));
  snow.clear();
  assert.ok(geo.attributes.uv.array.every((n) => n === 0));
});

test('The huts and fishing gear are clear of every adjacent bend and the starting line', () => {
  for (const track of TRACKS) {
    const sites = campSites(track);
    assert.ok(sites.length >= 2);
    sites.forEach(({ x, z }, i) => {
      const closest = track.nearest(x, z);
      assert.ok(Math.hypot(x - closest.x, z - closest.z) >= track.half + 13);
      assert.ok(closest.s >= 34 && closest.s <= track.length - 18);
      assert.ok(Math.hypot(x - track.cx, z - track.cz) <= 181);
      for (const site of sites.slice(0, i)) assert.ok(Math.hypot(site.x - x, site.z - z) >= 63);
    });
  }
});

test('A partner can bend a course cone without moving its neighbours or leaving it bent on restart', () => {
  const art = { root: new T.Group(), plain: new Batch(), shade() {} };
  const markers = [
    { x: 0, z: 0, scale: 0.93 },
    { x: 3, z: 6, scale: 1.22 },
  ];
  const animate = flexibleCones(art, {}, markers);
  const { position, normal } = art.root.children[0].geometry.attributes;
  const old = position.array.slice();
  const far = { x: 24, z: 13, vx: 0, vz: -12, yaw: 0 };
  const near = { ...far, x: 3, z: 7 };
  for (let i = 0; i < 24; i++) animate(1 / 60, far, [near], false);
  const half = old.length / 2;
  assert.deepEqual(position.array.slice(0, half), old.slice(0, half));
  assert.ok(old.some((v, i) => Math.abs(v - position.array[i]) > 0.4));
  assert.ok(normal.array.every(Number.isFinite));
  assert.ok(position.array.every((v, i) => i % 3 !== 1 || v >= 0.0239));
  animate(0, far, [], true);
  assert.ok(old.every((v, i) => Math.abs(v - position.array[i]) < 0.0001));
});

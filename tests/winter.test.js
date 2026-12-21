import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BufferGeometry, Float32BufferAttribute, Scene } from 'three';
import { SnowPack } from '../src/snowbank.js';
import { lampUniforms, placeLight, beamShadows } from '../src/lights.js';
import { Tracks } from '../src/effects.js';
import { Car } from '../src/physics.js';

test('Pressure modifies only snow under the bumpers and leaves a raised rim until restart', () => {
  const g = new BufferGeometry();
  g.setAttribute(
    'position',
    new Float32BufferAttribute([0, 0.48, 0, 1.11, 0.33, 0, 0, 0.42, 2.02, 7, 0.16, 2.9, 1.7, 0.28, 0], 3)
  );
  g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(10), 2));
  const snow = new SnowPack(g);
  const c = { x: 0, z: 0, yaw: 0 };
  assert.ok(snow.press(c).strength > 0.95);
  const uv = snow.pressure;
  assert.ok(uv.getX(0) > 0.98 && uv.getX(2) > 0.86);
  assert.ok(uv.getY(1) > 0.94 && uv.getX(1) < 0.12);
  assert.equal(uv.getX(3), 0);
  assert.equal(uv.getX(4), 0);
  assert.equal(snow.press(c), null);
  c.yaw = Math.PI / 2;
  snow.press(c);
  assert.ok(uv.getX(4) > 0.98 && uv.getX(2) > 0.86);
  snow.clear();
  assert.ok(uv.array.every((x) => x === 0));
  g.dispose();
});
test('All four sets of headlights move with their cars, retaining individual tint and brake signals', () => {
  const u = lampUniforms(),
    c = new Car();
  for (let i = 0; i < 4; i++) {
    c.x = 5 * i;
    c.yaw = Math.PI * i * 0.5;
    c.brake = i / 3;
    placeLight(u, i, c, { lights: i % 3 }, 0.11);
  }
  assert.equal(u.lightsOn.value, 4);
  assert.equal(u.carLight.value[0].w, -1);
  assert.ok(Math.abs(u.carLight.value[1].x - 4.89) < 1e-5);
  assert.equal(u.beam.value[0].x, 0);
  assert.equal(u.beam.value[1].x, 1);
  assert.ok(u.beam.value[2].y > 1);
  assert.equal(u.beam.value[3].z, 1);
});
test('A close leader masks the following headlights only within the forward cone', () => {
  const u = lampUniforms(),
    a = new Car(),
    b = new Car();
  b.z = -6;
  placeLight(u, 0, a, { lights: 0 }, 0);
  placeLight(u, 1, b, { lights: 0 }, 0);
  beamShadows(u);
  assert.ok(Math.abs(u.blocker.value[0].y - (6 - 1.73 - 0.28)) < 1e-5);
  assert.ok(u.blocker.value[1].y > 30);
  b.x = 5;
  placeLight(u, 1, b, { lights: 0 }, 0);
  beamShadows(u);
  assert.ok(u.blocker.value[0].y > 30);
});
test('Four tyre ribbons use a bounded buffer and never bridge a recovery jump', () => {
  const tracks = new Tracks(new Scene(), lampUniforms()),
    c = new Car();
  tracks.push(c, 'me');
  c.z = -0.5;
  c.steerL = c.steerR = 0.3;
  tracks.push(c, 'me');
  assert.equal(tracks.top, 4);
  assert.notEqual(tracks.position.getZ(2), tracks.position.getZ(3));
  assert.equal(tracks.position.getZ(10), tracks.position.getZ(11));
  c.z = -50;
  tracks.push(c, 'me');
  assert.equal(tracks.top, 4);
  for (let i = 0; i < 2000; i++) {
    c.z += 0.17;
    tracks.push(c, 'me');
  }
  assert.equal(tracks.count, tracks.capacity);
  assert.ok(tracks.top < tracks.capacity);
  tracks.clear();
  assert.equal(tracks.mesh.geometry.drawRange.count, 0);
  assert.equal(tracks.previous.size, 0);
});

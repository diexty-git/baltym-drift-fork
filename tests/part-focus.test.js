import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Group, MeshBasicMaterial, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { Showroom } from '../src/showroom.js';
import { parked } from '../src/car.js';
import { Spray } from '../src/effects.js';
import { SunShadow } from '../src/sun-shadow.js';
import { World } from '../src/world.js';

function mockStudio() {
  const world = Object.create(World.prototype);
  const ui = { classList: { add() {}, remove() {} } };
  world.cam = new PerspectiveCamera(56, 2, 0.085, 100);
  world.cam.position.z = 5;
  world.cam.updateMatrixWorld();
  world.viewport = { width: 800, height: 400 };
  const group = new Group();
  function block(z) {
    const m = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
    m.position.z = z;
    group.add(m);
    return m;
  }
  const shadow = block(3.1),
    beams = block(3.3);
  block(2).visible = false;
  block(2.6).material.visible = false;
  block(-1.5);
  block(0);
  group.updateMatrixWorld();
  world.driver = { shadow, beams, group, center: 0 };
  return Object.assign(Object.create(Showroom.prototype), {
    world,
    ui,
    pointers: new Map(),
    mag: 1.34,
    zoom: 1.34,
    spreadStep: 0,
    chassis: false,
    chassisStep: 0,
    hoodStep: 0,
    bootStep: 0,
    boot: false,
    doorStep: 0,
    detailStep: 0,
    focus: 0,
    yaw: 0,
    target: 0,
    tilt: 0,
    pitch: 0,
    bonnet: false,
    doors: false,
    assembly: false,
    detailed: false,
  });
}
const down = (s, id = 1) => s.press({ pointerId: id, button: 0, timeStamp: 18, clientX: 400, clientY: 200 });
const release = (s, overrides = {}) =>
  s.release({ pointerId: 1, clientX: 400, clientY: 200, timeStamp: 180, type: 'pointerup', ...overrides });

test('workshop taps only select visible car surfaces and orbit about the exact hit', () => {
  const s = mockStudio(),
    cam = s.world.cam;
  assert.equal(s.world.inspectAt(15, 35), undefined);
  down(s);
  release(s);
  assert.ok(s.detailed);
  assert.deepEqual(s.anchor, new Vector3(0, 0, 0.5));
  assert.equal(s.mag, 1);
  const project = () => s.anchor.clone().project(cam);
  for (const [width, height] of [
    [800, 400],
    [320, 568],
    [1440, 830],
  ]) {
    s.world.viewport = { width, height };
    for (const yaw of [-Math.PI, 0, 0.78, 1.4]) {
      s.target = yaw;
      s.tilt = yaw < 0 ? -0.057 : 0.86;
      for (let i = 0; i < 38; i++) s.place(1 / 60);
      assert.equal(s.detailStep, 1);
      assert.ok(cam.position.y > 0.085, 'camera clears ice near the floor');
      assert.ok(Math.abs(project().x) < 1e-6 && Math.abs(project().y) < 0.065);
    }
  }
  down(s);
  release(s);
  assert.equal(s.mag, 1.34);
  assert.equal(s.detailed, false);
  for (let i = 0; i < 42; i++) s.place(1 / 60);
  assert.equal(s.detailStep, 0);
});
test('a pinch, long press, moving panels or cancelled pointer cannot accidentally select a part', () => {
  const s = mockStudio();
  for (const args of [
    { clientX: 419 },
    { timeStamp: 890 },
    { type: 'pointercancel' },
    { type: 'lostpointercapture' },
  ]) {
    down(s);
    release(s, args);
    assert.equal(s.detailed, false);
  }
  down(s);
  down(s, 2);
  release(s, { pointerId: 2 });
  release(s);
  assert.equal(s.detailed, false);
  assert.equal(s.pointers.size, 0);
  for (const key of ['spreadStep', 'doorStep', 'hoodStep', 'bootStep', 'chassisStep', 'loading']) {
    s[key] = 0.47;
    down(s);
    release(s);
    assert.equal(s.detailed, false, key);
    s[key] = 0;
  }
  s.reduced = true;
  down(s);
  release(s);
  s.place(1 / 120);
  assert.equal(s.detailStep, 1);
  s.close();
  assert.equal(s.detailed, false);
  assert.equal(s.world.inspection, null);
});

test('only a settled inspection uses the slower refresh rate', () => {
  const s = mockStudio();
  assert.equal(s.still, true);
  down(s);
  assert.equal(s.still, false);
  release(s);
  assert.equal(s.still, false);
  for (let i = 0; i < 85; i++) s.place(1 / 60);
  assert.equal(s.still, true);
  for (const property of [
    'target',
    'tilt',
    'chassisStep',
    'spreadStep',
    'doorStep',
    'hoodStep',
    'bootStep',
    'loading',
  ]) {
    s[property] = 0.23;
    assert.equal(s.still, false, property);
    s[property] = 0;
  }
  assert.equal(s.still, true);
});

test('workshop shadow follows pose, car, day and tier but stays fixed during orbit', () => {
  const shade = new SunShadow();
  let passes = 0;
  const world = {
    show: true,
    first: false,
    inspection: {},
    theme: 0,
    scene: { overrideMaterial: null },
    lighting: { sun: new Vector3(2, 5, 4) },
    renderer: {
      setRenderTarget() {},
      render() {
        passes++;
      },
    },
    driver: { swing: { revision: 0 }, group: new Group() },
  };
  const render = (tier = 2) => shade.draw(world, { x: 0, z: 0, speed: 0, yaw: 0, beta: 0 }, tier);
  render();
  render();
  assert.equal(passes, 1);
  const bias = shade.uniforms.panelBias.value;
  assert.ok(bias > 0);
  assert.equal(shade.uniforms.panelSun.value, shade.light);
  assert.equal(world.scene.overrideMaterial, null);
  world.driver.swing.revision++;
  render();
  render();
  assert.equal(passes, 2);
  world.driver.group = new Group();
  render();
  world.theme = 3;
  render();
  render(1);
  render(1);
  assert.equal(passes, 5);
  assert.ok(shade.uniforms.panelBias.value > bias, 'lower-resolution shadows have a larger footprint');
  render(0);
  assert.equal(shade.uniforms.penumbra.value.y, 0);
  render(1);
  assert.equal(passes, 6);
  world.first = true;
  render(1);
  assert.equal(passes, 7);
  world.first = false;
  world.inspection = null;
  world.show = false;
  render(1);
  render(1);
  assert.equal(passes, 9, 'driving always updates car shadows');
  shade.target.dispose();
  shade.depthMaterial.dispose();
});

test('detaching the engine stops new condensation and assembling it allows idle exhaust again', () => {
  const spray = Object.assign(Object.create(Spray.prototype), {
    group: { geometry: {} },
    queue: Array.from({ length: 8 }, () => ({})),
    count: 8,
  });
  spray.reset();
  const source = { swing: { separation: 0 } };
  const emit = () => spray.exhaust(parked, 0.1, 1, 0, 1, 0, 0, source);
  emit();
  const first = spray.index;
  assert.ok(first > 0);
  source.swing.separation = 1;
  emit();
  assert.equal(spray.index, first);
  assert.ok(spray.queue[0].alive, 'existing vapour can disperse naturally');
  source.swing.separation = 0;
  emit();
  assert.ok(spray.index > first);
});

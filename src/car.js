import * as T from 'three';
import { Batch, matte, flat, canvasMap, sprite, plane, disposeGroup } from './geometry.js';
import { PAINT, cleanConfig, vehicleSpec } from './specs.js';
import { makeWindscreen } from './windscreen.js';
import { makeCockpit } from './cockpit.js';
import { winterCoat, lens, headlights } from './finish.js';
import { outline } from './silhouette.js';
import { winterWheel } from './tyres.js';
import { wheels } from './wheels.js';
import { shell } from './body.js';
import { cabin } from './windows.js';
import { poseRacer } from './racer.js';
import { lamps } from './fascia.js';
import { fitPanels } from './coachwork.js';
import { AXLES, TRACK, dimensions, sprungPose } from './dimensions.js';
import { decalAtlas } from './livery.js';
import { receiveLamps, shafts } from './lights.js';
import { WB } from './physics.js';
import { clamp, smooth } from './math.js';

function reflections(env, color, reflectivity, shine, props = {}) {
  const m = new T.MeshPhongMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    envMap: env,
    combine: T.MixOperation,
    reflectivity,
    color,
    shininess: shine,
    specular: 0x66737a,
    ...props,
  });
  // A clear coat becomes a mirror at grazing angles.
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <envmap_fragment>',
      T.ShaderChunk.envmap_fragment.replace(
        /reflectivity/g,
        '(reflectivity+(1.0-reflectivity)*0.76*pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0),4.0))'
      )
    );
  };
  return m;
}
export function contactTexture() {
  return canvasMap(256, 512, (g) => {
    // Distance falloff is identical on browsers without Canvas filter support.
    const pixels = g.createImageData(256, 512);
    const buf = pixels.data;
    for (let y = 0; y < 512; y++)
      for (let x = 0; x < 256; x++) {
        const i = 4 * (y * 256 + x);
        const dx = Math.abs(x - 128),
          dy = Math.abs(y - 256);
        const r = Math.hypot(Math.max(0, dx - 56), Math.max(0, dy - 181));
        const penumbra = 1 - smooth(6, 68, r);
        const tyre = 1 - smooth(5, 20, Math.hypot(dx - 67, dy - 116));
        buf[i] = buf[i + 1] = buf[i + 2] = 255;
        buf[i + 3] = Math.round(255 * Math.max(tyre, penumbra));
      }
    g.putImageData(pixels, 0, 0);
  });
}

export function createVehicle(scene, config, maps, low = false, crowd = false) {
  const group = new T.Group(),
    chassis = new T.Group(),
    body = new T.Group();
  const cfg = cleanConfig(config),
    spec = vehicleSpec(cfg),
    color = PAINT[cfg.paint][1];
  const env = maps.env;
  const size = dimensions(cfg.model);
  const panels = maps.coachwork?.[cfg.model];
  const lampColor = cfg.lights === 1 ? 0xe0f7ff : 0xffc87a;
  const b = {
    paint: new Batch(reflections(env, color, 0.084, 132, { specular: 0x596673 })),
    trim: new Batch(matte()),
    driver: new Batch(matte()),
    metal: new Batch(reflections(env, 0xffffff, 0.69, 117, { specular: 0x98a4ac })),
    size,
    glass: new Batch(
      reflections(env, 0x14273a, 0.235, 154, { transparent: true, opacity: 0.728, depthWrite: true })
    ),
    decals: new Batch(
      matte({
        map: decalAtlas(cfg, crowd ? 'far' : low),
        alphaTest: 0.42,
        alphaToCoverage: true,
        polygonOffset: true,
        polygonOffsetFactor: -0.3,
        polygonOffsetUnits: -1,
      })
    ),
    emissive: new Batch(flat()),
    brakes: new Batch(flat({ color: 0xd62012 })),
    reversing: new Batch(flat({ color: 0xbfc5c8 })),
    classic: cfg.model === 1,
    wagon: cfg.model === 2,
    coachbuilt: !!panels,
    low,
    cfg,
  };
  if (panels && cfg.vinyl !== 2) b.printOnSteel = { value: b.decals.mat.map };
  const weathering = winterCoat(b, maps);
  headlights(b.emissive.mat, b.classic, maps.ice);
  lens(b.brakes.mat);
  lens(b.reversing.mat);
  for (const batch of [b.paint, b.trim, b.metal, b.glass, b.decals]) receiveLamps(batch.mat, maps.ice);
  const beams = shafts(body, cfg, maps.ice);
  group.add(chassis);
  chassis.add(body);
  scene.add(group);
  chassis.position.z = -AXLES[0] - WB * (1 - spec.front);
  const detailed = new T.Group();
  body.add(detailed);
  const distant = outline(body, b, crowd ? maps.ice : null, true);
  let pilot, wheelState, poseDriver;
  const buildClose = () => {
    if (crowd) {
      const map = b.decals.mat.map;
      b.decals.mat.map = decalAtlas(cfg, true);
      if (b.printOnSteel) b.printOnSteel.value = b.decals.mat.map;
      map.dispose();
    }
    shell(b);
    cabin(b);
    lamps(b);
    if (panels) fitPanels(b, panels);
    for (const batch of Object.values(b)) {
      if (!(batch instanceof Batch)) continue;
      const mesh = batch.finish(detailed);
      if (batch === b.driver) {
        pilot = mesh;
        poseDriver = poseRacer(mesh, batch.joints);
        batch.joints = null;
      }
      // Only the typed GPU attributes are used from here on. Keeping all
      // five JS construction arrays alive for every car wastes phone RAM.
      batch.p = batch.n = batch.col = batch.idx = batch.uv = null;
    }
    wheelState = wheels(
      chassis,
      cfg,
      low ? receiveLamps(matte(), maps.ice) : winterWheel(maps, cfg.wheels === 4),
      low,
      b.metal.mat
    );
  };
  if (crowd) {
    detailed.visible = false;
    distant(true);
  } else buildClose();
  let cockpit = null;
  const windscreen = low ? null : makeWindscreen(body, maps);
  const shadow = plane(chassis, maps.contact, 2.91, 5.37, 0.016, 0.92, 0x111727);
  shadow.position.z = size.center;
  shadow.renderOrder = 1;
  const trail = plane(chassis, maps.contact, 2.82, 5.24, 0.012, 0.26, 0x1c2b42);
  trail.position.z = size.center;
  const footprints = [];
  const bulbs = [],
    rearGlows = [];
  for (const s of [-1, 1]) {
    const [span, y, z] = size.lamp,
      x = span * s;
    const light = sprite(body, maps.glow, [x, y, z - 0.048], 1.03, lampColor, 0.62);
    const streak = sprite(body, maps.glow, [x, y + 0.005, z - 0.057], 1.38, 0xffefc5, 0.46);
    streak.scale.y = 0.145;
    bulbs.push(light, streak);
    rearGlows.push(
      sprite(
        body,
        maps.glow,
        [s * size.tailLamp[0], size.tailLamp[1], size.tailLamp[2] + 0.04],
        0.83,
        0xff3314,
        0.27
      )
    );
  }
  for (const s of [-1, 1])
    for (const [i, z] of AXLES.entries()) {
      const footprint = plane(chassis, maps.contact, 0.61, 0.52, 0.021, 0.98, 0x030510);
      footprint.position.set(TRACK[i] * s, 0.021, z);
      footprint.renderOrder = 2;
      footprints.push(footprint);
    }
  group.name = 'ВАЗ-' + spec.id;
  const between = new T.Vector3();
  const car = {
    group,
    coachbuilt: b.coachbuilt,
    body,
    cfg,
    shadow,
    trail,
    bulbs,
    beams,
    rearGlows,
    center: chassis.position.z,
    windscreen,
    update(s, camera, sun, inside = false, dt = 0, world = null) {
      weathering(s, dt, world?.show);
      if (world) windscreen?.update(dt, inside, world, s);
      if (inside && !low) cockpit ??= makeCockpit(body, maps, cfg);
      cockpit?.update(s, inside, world, dt);
      if (pilot) pilot.visible = !inside;
      b.decals.mat.visible = !inside;
      b.glass.mat.visible = !inside;
      group.position.set(s.x, 0, s.z);
      group.rotation.y = -s.yaw;
      const pose = sprungPose(s, cfg.springs);
      body.rotation.set(pose.pitch, 0, pose.roll);
      body.position.y = pose.y;
      between.copy(camera.position).sub(group.position);
      const distance = between.lengthSq();
      if (low) {
        const tier = world?.performance ?? 2;
        const limit = crowd ? [16, 22, 28][tier] : tier === 0 ? 20 : 32;
        // Telephoto replays can resolve details at a much greater distance.
        // Hysteresis keeps a fluctuating gap from swapping meshes every frame.
        const focal = (world?.px || 0) * 0.5 * camera.projectionMatrix.elements[5];
        const threshold = crowd ? [68, 51, 42][tier] : tier === 0 ? 59 : 36;
        const cutoff = Math.max(limit, focal / threshold);
        let near = distance < (detailed.visible ? cutoff * 1.085 : cutoff) ** 2;
        if (near && !wheelState) {
          if (!world || world.detailBudget > 0) {
            if (world) world.detailBudget--;
            buildClose();
          } else near = false;
        }
        if (near !== detailed.visible) {
          detailed.visible = near;
          distant(!near);
        }
      }
      wheelState?.(s, detailed.visible && !inside);
      if (detailed.visible && !inside) poseDriver?.(s);
      between.normalize();
      const c = Math.cos(s.yaw),
        a = Math.sin(s.yaw),
        view = between.x * a - between.z * c;
      const braking = Math.max(s.brake, s.hand);
      b.brakes.mat.color.set(braking > 0.19 ? 0xff4931 : 0xdc160d);
      b.reversing.mat.color.set(s.gear < 0 ? 0xfff9db : 0x8b9a9f);
      const twilight = maps.ice.dusk.value;
      for (const l of bulbs) {
        l.visible = !inside && view > 0.008;
        l.material.opacity =
          (l === bulbs[1] || l === bulbs[3] ? 0.085 + twilight * 0.52 : 0.163 + twilight * 0.64) *
          clamp(view * 1.57);
      }
      beams.visible = !inside && (!world?.show || twilight > 0.22) && (!crowd || distance < 75 ** 2);
      if (crowd) {
        for (const fp of footprints) fp.visible = detailed.visible;
        trail.visible = detailed.visible;
        shadow.visible = distance < 95 ** 2;
        for (const l of bulbs)
          l.visible = view > 0.01 && (detailed.visible || l === bulbs[0] || l === bulbs[2]);
        for (const l of rearGlows) l.visible = view < -0.01;
      }
      const cast = world?.performance === 0;
      trail.material.opacity = (cast ? 0.32 : 0.16) - 0.08 * twilight;
      shadow.material.opacity = cast ? 0.84 : 0.72;
      for (const l of rearGlows) {
        l.visible = !inside && view < -0.008;
        l.material.opacity = (0.2 + twilight * 0.17 + 0.59 * braking) * clamp(-view * 2);
      }
      const x = sun.x * c + sun.z * a,
        z = -sun.x * a + sun.z * c;
      trail.position.x = -x * 0.51;
      trail.position.z = size.center - z * 0.51;
      trail.scale.x = 1 + 0.25 * Math.abs(x);
      trail.scale.y = 1 + 0.15 * Math.abs(z);
    },
    dispose() {
      windscreen?.dispose();
      cockpit?.dispose?.();
      disposeGroup(group);
    },
  };
  return car;
}

export const parked = {
  x: 0,
  z: 0,
  vx: 0,
  vz: 0,
  v: 0,
  off: 0,
  yaw: 0,
  roll: 0,
  pitch: 0,
  steerL: -0.27,
  steerR: -0.25,
  frontSpin: 0,
  rearSpin: 0,
  brake: 0,
  hand: 0,
  gear: 1,
  speed: 0,
  spin: 0,
  beta: 0,
};

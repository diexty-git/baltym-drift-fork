import * as T from 'three';
import { Batch, matte, flat, canvasMap, disposeGroup } from './geometry.js';
import { PAINT, cleanConfig, vehicleSpec } from './specs.js';
import { makeWindscreen } from './windscreen.js';
import { makeCockpit } from './cockpit.js';
import { Pressings } from './pressing.js';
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
import { smooth } from './math.js';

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

// One continuous ambient contact patch for the floor pan, four tyres and
// the displaced soft shadow. All distances are in chassis metres, so the
// front contact patches turn with the wheels even in a slow-motion replay.
function underbody(chassis, size, workshop) {
  const material = new T.ShaderMaterial({
    uniforms: {
      sunShift: { value: new T.Vector3() },
      steering: { value: new T.Vector4(1, 0, 1, 0) },
      shift: { value: new T.Vector3() },
      stripped: { value: false },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 q;
      void main(){
        q=position.xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 q;
      uniform vec3 sunShift;
      uniform vec4 steering;
      uniform vec3 shift;
      ${workshop ? 'uniform bool stripped;' : ''}
      float contact(vec2 p,vec2 halfSize,float blur){
        vec2 d=max(vec2(0.),abs(p)-halfSize);
        return 1.-smoothstep(.0,blur*blur,dot(d,d));
      }
      void main(){
        vec2 floorPt=q-vec2(0.,${size.center});
        float soft=contact(floorPt+sunShift.xy,vec2(.55,1.57),.88);
        // The dark centre falls off before the reflection of the rocker.
        float ao=contact(floorPt,vec2(.418,1.531),.59);
        float front=q.y-${'(' + AXLES[0] + ')'};
        float rear=q.y-${AXLES[1]};
        ${
          workshop
            ? `
        if(stripped){
          // Local occlusion follows the two axles, gearbox and centre shaft.
          // Only compile this code in the on-demand inspection shader.
          float beam=contact(vec2(q.x,min(abs(front),abs(rear))),vec2(.56,.02),.34);
          float motor=contact(vec2(q.x,front),vec2(.14,.29),.41);
          float gear=contact(floorPt+vec2(0.,.26),vec2(.045,1.15),.3);
          float diff=contact(vec2(q.x,rear),vec2(.09,.14),.28);
          ao=max(max(beam*.58,motor*.86),max(gear*.49,diff*.77));
          soft*=.26;
        }`
            : ''
        }
        front-=shift.y;rear-=shift.z;
        bool turn=abs(front)<abs(rear);
        vec2 w=vec2(q.x-sign(q.x)*(shift.x+ (turn?${TRACK[0]}:${TRACK[1]})),turn?front:rear);
        if(turn){
          vec2 sc=q.x<0.?steering.xy:steering.zw;
          w=vec2(dot(sc,w),dot(vec2(-sc.y,sc.x),w));
        }
        vec2 tire=w*vec2(6.27,4.89);
        float r2=dot(tire,tire);
        float tyre=1./(1.+r2*r2);
        float footprint=contact(w,vec2(.096,.091),.078);
        float opacity=1.-(1.-.815*ao)*(1.-soft*sunShift.z)*(1.-.916*tyre)*(1.-.975*footprint);
        gl_FragColor=vec4(mix(vec3(.006,.009,.018),vec3(.0002,.0005,.001),tyre),opacity);
        #include <colorspace_fragment>
      }`,
  });
  const geo = new T.PlaneGeometry(workshop ? 5.2 : 3.92, 5.98);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.018, size.center);
  const shadow = new T.Mesh(geo, material);
  shadow.renderOrder = 1;
  chassis.add(shadow);
  return shadow;
}

export function createVehicle(scene, config, maps, low = false, crowd = false, workshop = null) {
  const group = new T.Group(),
    chassis = new T.Group(),
    body = new T.Group();
  const cfg = cleanConfig(config),
    spec = vehicleSpec(cfg),
    color = PAINT[cfg.paint][1];
  const env = maps.env;
  const size = dimensions(cfg.model);
  const panels = maps.coachwork?.[cfg.model];
  const b = {
    paint: new Batch(reflections(env, color, 0.043, 138, { specular: 0x465262 })),
    trim: new Batch(
      workshop
        ? new T.MeshPhongMaterial({
            vertexColors: true,
            side: T.DoubleSide,
            specular: 0x414952,
            shininess: 36,
          })
        : matte()
    ),
    driver: new Batch(matte()),
    metal: new Batch(reflections(env, 0xffffff, 0.69, 117, { specular: 0x98a4ac })),
    size,
    glass: new Batch(
      reflections(env, 0x0e1d32, 0.15, 121, {
        transparent: true,
        opacity: 0.649,
        depthWrite: true,
        specular: 0x3c4752,
      })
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
    wagon: cfg.model === 2 || cfg.model === 3,
    coachbuilt: !!panels,
    workshop: !!(workshop && panels && !low),
    low,
    cfg,
  };
  if (panels && cfg.vinyl !== 2) b.printOnSteel = { value: b.decals.mat.map };
  const weathering = winterCoat(b, maps);
  headlights(b.emissive.mat, b.classic, maps.ice, b.workshop);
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
  const dents = b.workshop ? null : new Pressings(size, b.paint.mat);
  const distant = outline(body, b, crowd ? maps.ice : null, true);
  for (const mesh of body.children) if (mesh.isMesh && mesh !== beams) dents?.attach(mesh);
  const windscreen = low ? null : makeWindscreen(body, maps);
  let pilot, wheelState, poseDriver, swing;
  const buildClose = () => {
    if (crowd) {
      const map = b.decals.mat.map;
      b.decals.mat.map = decalAtlas(cfg, true);
      if (b.printOnSteel) b.printOnSteel.value = b.decals.mat.map;
      map.dispose();
    }
    const mount = b.workshop ? workshop.movingPanels(b) : null;
    shell(b);
    cabin(b);
    lamps(b);
    // Close tandem views retain the Blender bumper, handles and lenses.
    // Crowd cars use the lighter set of stampings, even when parked nearby.
    if (panels) fitPanels(b, panels, low && !crowd);
    if (mount) {
      workshop.furnish(b);
      fitPanels(b, workshop.parts[cfg.model]);
      swing = mount(detailed, windscreen.linkage);
    }
    for (const batch of Object.values(b)) {
      if (!(batch instanceof Batch)) continue;
      const mesh = mount ? null : batch.finish(detailed);
      if (mesh && batch !== b.driver && batch !== b.glass) dents?.attach(mesh);
      if (mesh && batch === b.driver) {
        pilot = mesh;
        poseDriver = poseRacer(mesh, batch.joints);
        batch.joints = null;
      }
      // Only the typed GPU attributes are used from here on. Keeping all
      // five JS construction arrays alive for every car wastes phone RAM.
      batch.p = batch.n = batch.col = batch.idx = batch.uv = null;
    }
    wheelState = wheels(chassis, cfg, winterWheel(maps, cfg.wheels === 4), low, b.metal.mat, b.workshop);
  };
  if (crowd) {
    detailed.visible = false;
    distant(true);
  } else buildClose();
  let cockpit = null;
  if (b.workshop)
    workshop.light?.(chassis, [b.paint.mat, b.trim.mat, b.metal.mat, b.decals.mat], maps.sunShadow.uniforms);
  const shadow = underbody(chassis, size, b.workshop);
  group.name = 'ВАЗ-' + spec.id;
  const between = new T.Vector3();
  const car = {
    group,
    coachbuilt: b.coachbuilt,
    nearAllowed: true,
    dents,
    swing,
    body,
    cfg,
    shadow,
    beams,
    center: chassis.position.z,
    windscreen,
    update(s, camera, sun, inside = false, dt = 0, world = null) {
      dents?.set(world?.show ? (world.inspection ? 0 : world.parkedDents) : s.dents);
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
        const tier = world?.plan?.cars ?? world?.performance ?? 2;
        const limit = crowd ? [16, 22, 28][tier] : tier === 0 ? 20 : 32;
        // Telephoto replays can resolve details at a much greater distance.
        // Hysteresis keeps a fluctuating gap from swapping meshes every frame.
        const focal = (world?.px || 0) * 0.5 * camera.projectionMatrix.elements[5];
        const threshold = crowd ? [68, 51, 42][tier] : tier === 0 ? 59 : 36;
        const cutoff = Math.max(limit, focal / threshold);
        let near = car.nearAllowed && distance < (detailed.visible ? cutoff * 1.085 : cutoff) ** 2;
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
      wheelState?.(s, detailed.visible && !inside, swing?.axles);
      if (detailed.visible && !inside) poseDriver?.(s);
      const c = Math.cos(s.yaw),
        a = Math.sin(s.yaw);
      const braking = Math.max(s.brake, s.hand);
      b.brakes.mat.color.set(swing?.separation ? 0x8d120e : braking > 0.19 ? 0xff4931 : 0xdc160d);
      b.reversing.mat.color.set(s.gear < 0 ? 0xfff9db : 0x8b9a9f);
      const twilight = maps.ice.dusk.value;
      beams.visible = !inside && distance < 115 ** 2 && !swing?.separation && !swing?.stripped;
      const haze = beams.material.uniforms;
      haze.brake.value = braking;
      haze.cones.value = +((!world?.show || twilight > 0.22) && (!crowd || distance < 75 ** 2));
      shadow.visible = distance < 95 ** 2 && !inside;
      const dark = shadow.material.uniforms;
      if (swing) {
        dark.shift.value.fromArray(swing.axles);
        dark.stripped.value = swing.stripped;
      }
      dark.sunShift.value.set(
        0.47 * (sun.x * c + sun.z * a),
        0.47 * (-sun.x * a + sun.z * c),
        (world?.plan?.shadow === 0 ? 0.38 : 0.16) - 0.092 * twilight
      );
      dark.steering.value.set(Math.cos(s.steerL), Math.sin(s.steerL), Math.cos(s.steerR), Math.sin(s.steerR));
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

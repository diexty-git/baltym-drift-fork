import * as T from 'three';
import { Batch } from './geometry.js';
import { AXLES, BASE, TRACK } from './dimensions.js';
import { skin, frame, inset } from './panels.js';
import { smooth, TAU } from './math.js';

const rims = [0xf5f5ec, 0x44484b, 0xda9247, 0xced4dc];
const spokes = [10, 6, 8, 18];
const widths = [0.032, 0.045, 0.037, 0.023];
const slotsFor = (model) => (model === 1 ? 16 : model === 2 ? 12 : 8);
// The steel wheel has a rolled outer flange and recessed pressed centre.
// The 1600 gets a dished stainless hub cap. The other two use exposed bolts.
function pressedWheel(w, disk, sides, model, low) {
  const rim = 0xbcc0c3,
    satin = 0x92999f,
    shade = 0x454d55,
    axis = [1, 0, 0];
  disk(0.105, 0.101, 0.199, 0x20252a, 0.171, sides, true);
  disk(-0.04, 0.1, 0.17, shade, 0.17, sides, true);
  disk(0.086, 0.099, 0.157, rim, 0.172, sides, true);
  disk(0.041, 0.086, 0.153, satin, 0.157, sides, true);
  disk(0.034, 0.04, 0.151, shade);
  disk(0.04, 0.057, 0.15, rim, 0.13, sides, true);
  disk(0.057, 0.076, 0.13, rim, 0.109, sides, true);
  disk(0.076, 0.073, 0.109, satin, 0.077, sides, true);
  disk(0.073, 0.066, 0.077, satin, 0.069, sides, true);
  disk(0.064, 0.066, 0.071, rim);
  w.ring([0.1, 0, 0], axis, 0.17, 0.0057, 0xe6e8e7, sides, 5);
  w.ring([0.083, 0, 0], axis, 0.156, 0.003, 0x757d85, sides, 4);
  if (!low) w.ring([0.073, 0, 0], axis, 0.088, 0.002, 0xd8dcdd, sides, 4);
  const slots = slotsFor(model);
  for (let i = 0; i < slots; i++) {
    const theta = (i * TAU) / slots;
    const c = Math.cos(theta),
      s = Math.sin(theta);
    const locate = (u, v, t) => [0.057 - v * 0.87 + t, c * (0.131 + v) - s * u, s * (0.131 + v) + c * u];
    const width = slots === 8 ? 0.058 : slots === 12 ? 0.038 : 0.019;
    inset(w, locate, width, 0.016, 0.0075, 0x0f1319, 0.0045, low ? 2 : 4);
    if (!low) frame(w, locate, width + 0.006, 0.022, 0.01, 0.003, -0.002, 0x727d85, 3, 0.005);
  }
  if (model === 1) {
    if (low) disk(0.072, 0.109, 0.111, rim, 0.065, sides);
    return;
  }
  disk(0.064, 0.081, 0.029, shade);
  disk(0.081, 0.092, 0.026, 0x202731, 0.022, 16);
  for (let i = 0; i < 4; i++) {
    const theta = (TAU * i) / 4 + 0.76;
    const cy = Math.cos(theta),
      cz = Math.sin(theta);
    const p = (x) => [x, 0.049 * cy, 0.049 * cz];
    w.pipe(p(0.066), p(0.07), 0.016, 0x515a63, 10);
    w.pipe(p(0.069), p(0.082), 0.01, 0xa2a9ac, 6);
    if (!low) w.pipe([0.066, 0.048 * cz, 0.048 * cy], [0.068, 0.048 * cz, 0.048 * cy], 0.004, 0x26282a, 6);
  }
}
function capGeometry(metal) {
  const w = new Batch(metal);
  const lathe = [
    [0.07, 0.115],
    [0.08, 0.116],
    [0.085, 0.113],
    [0.087, 0.107],
    [0.093, 0.106],
    [0.105, 0.097],
    [0.118, 0.071],
    [0.123, 0.049],
    [0.121, 0.046],
    [0.121, 0.036],
    [0.117, 0.034],
  ];
  const row = lathe.map(([x, r]) =>
    Array.from({ length: 37 }, (_, i) => [x, r * Math.cos((i * TAU) / 36), r * Math.sin((i * TAU) / 36)])
  );
  skin(w, row, { tint: (_p, _i, j) => [0.11, 0.46, 0.37, 0.08, 0.48, 0.6, 0.72, 0.62, 0.27, 0.77, 0.32][j] });
  w.pipe([0.116, 0, 0], [0.119, 0, 0], 0.034, 0x1c2431, 30);
  return w.make();
}
export function wheelGeo(style, mat, low, model = 0) {
  const w = new Batch(mat);
  const sides = low ? 20 : 36;
  const tire = 0x1a1d22,
    rim = rims[style],
    shadow = 0x191e26,
    alloy = 0x9eabb1;
  const axis = [1, 0, 0];
  // Model the wheel about X. The wheel face is always +X before mirroring.
  const disk = (x0, x1, r, color, r2 = r, n = sides, open = false) =>
    w.pipe([x0, 0, 0], [x1, 0, 0], r, color, n, r2, open);
  disk(-0.105, -0.081, 0.27, tire, 0.298, sides, true);
  disk(-0.081, 0.075, 0.298, 0x262c31, 0.298, sides, true);
  disk(0.075, 0.106, 0.298, tire, 0.273, sides, true);
  disk(0.106, 0.111, 0.273, 0x202329, 0.239, sides, true);
  disk(0.111, 0.105, 0.239, tire, 0.195, sides, true);
  disk(-0.105, -0.096, 0.27, tire, 0.192, sides, true);
  disk(-0.096, -0.079, 0.192, shadow, 0.191, sides, true);
  if (style === 4) {
    pressedWheel(w, disk, sides, model, low);
  } else {
    disk(-0.07, 0.101, 0.198, shadow, 0.198, sides, true);
    disk(-0.087, -0.056, 0.195, shadow);
    disk(0.008, 0.022, 0.145, 0x66686b);
    disk(0.018, 0.046, 0.085, 0x393d42);
    disk(0.042, 0.084, 0.058, rim);
    disk(0.082, 0.094, 0.027, shadow);
    disk(0.052, 0.104, 0.187, rim, 0.196, sides, true);
    w.ring([0.105, 0, 0], axis, 0.197, 0.009, rim, sides, 5);
  }
  if (!low) {
    w.ring([0.11, 0, 0], axis, 0.214, 0.0025, 0x3c4347, sides, 4);
    w.ring([0.109, 0, 0], axis, 0.255, 0.002, 0x373b40, sides, 4);
    if (style !== 4) w.ring([0.027, 0, 0], axis, 0.133, 0.003, alloy, sides, 4);
  }
  if (style === 4) return w.make();
  const cnt = spokes[style],
    width = widths[style];
  for (let i = 0; i < cnt; i++) {
    const a = (i * TAU) / cnt;
    const p = (x, r, d) => [x, r * Math.cos(a) - d * Math.sin(a), r * Math.sin(a) + d * Math.cos(a)];
    const twist = style === 3 ? 0.028 : 0;
    if (!low) {
      // A forged spoke widens at the barrel and blends into the hub.
      // Five cross sections share vertices through the shoulder highlights.
      const profile = [
        [0.051, 0.082, 0.99],
        [0.068, 0.09, 1.04],
        [0.119, 0.099, 0.71],
        [0.171, 0.108, 0.84],
        [0.191, 0.108, 1.1],
      ];
      const rows = profile.map(([radius, x, k]) =>
        [
          [-0.51, -0.021],
          [-0.51, -0.006],
          [-0.37, 0],
          [-0.12, 0.0008],
          [0.12, 0.0008],
          [0.37, 0],
          [0.51, -0.006],
          [0.51, -0.021],
        ].map(([side, h]) => p(x + h, radius, side * width * k + (twist * (radius - 0.05)) / 0.14))
      );
      const base = w.col.length;
      skin(w, rows, { tint: (_, i) => [0.35, 0.64, 0.94, 1, 1, 0.94, 0.64, 0.35][i] });
      const paint = new T.Color(rim);
      for (let j = base; j < w.col.length; j += 3) {
        w.col[j] *= paint.r;
        w.col[j + 1] *= paint.g;
        w.col[j + 2] *= paint.b;
      }
      continue;
    }
    const v = [
      p(0.083, 0.049, -width * 0.5),
      p(0.106, 0.188, twist - width * 0.44),
      p(0.106, 0.188, twist + width * 0.44),
      p(0.083, 0.049, width * 0.5),
    ];
    w.face(v, rim);
    for (const j of [1, -1])
      w.quad(
        p(0.06, 0.049, j * width * 0.5),
        p(0.082, 0.188, twist + j * width * 0.44),
        p(0.106, 0.188, twist + j * width * 0.44),
        p(0.083, 0.049, j * width * 0.5),
        rim
      );
  }
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4 + 0.76,
      y = 0.043 * Math.cos(a),
      z = 0.043 * Math.sin(a);
    w.pipe([0.082, y, z], [0.092, y, z], 0.009, shadow, 6);
    if (!low) w.pipe([0.09, y, z], [0.096, y, z], 0.0053, 0x90999c, 6);
  }
  if (!low) {
    w.ring([0.092, 0, 0], axis, 0.026, 0.0028, 0xc3c4c2, 18, 4);
    disk(0.092, 0.096, 0.016, 0x41474a, 0.015, 14);
  }
  return w.make();
}
// At speed, repeatedly sampling the same spoke pattern can make the wheel
// appear to stop or reverse. Approximate the angular mean of rim and rotor
// over a short exposure, without blurring the tyre, lettering or the body.
function rollingFinish(mat, style) {
  const init = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  const steel = style === 4;
  const tint = new T.Color(steel ? 0x949ca2 : rims[style]);
  mat.customProgramCacheKey = () => key + (steel ? '-pressed' : '-alloy');
  mat.onBeforeCompile = function (shader, renderer) {
    init.call(this, shader, renderer);
    shader.uniforms.wheelTint = { value: tint };
    shader.uniforms.spokeArea = { value: steel ? 0 : (spokes[style] * widths[style]) / TAU };
    const varying = 'varying vec4 rimSample;\n';
    shader.vertexShader =
      varying +
      'attribute float exposure;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nrimSample=vec4(position,exposure);'
      );
    shader.fragmentShader =
      varying +
      'uniform vec3 wheelTint;uniform float spokeArea;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        float radius=length(rimSample.yz);
        if(rimSample.w>0. && rimSample.x>-.09 && radius<.19){
        ${
          steel
            ? `
          float slot=smoothstep(.111,.124,radius)*(1.-smoothstep(.139,.152,radius));
          diffuseColor.rgb=mix(diffuseColor.rgb,wheelTint,slot*rimSample.w);`
            : `
          float arc=clamp(spokeArea/max(radius,.04),.0,.9);
          float rotor=1.-smoothstep(.131,.151,radius);
          vec3 average=mix(vec3(.021+.083*rotor),wheelTint,arc);
          float band=smoothstep(.046,.062,radius)*(1.-smoothstep(.181,.19,radius));
          diffuseColor.rgb=mix(diffuseColor.rgb,average,rimSample.w*band);`
        }
        }
      `
      );
  };
}

export function wheels(parent, cfg, mat, low, metal) {
  const steel = cfg.wheels === 4;
  const repeats = steel ? slotsFor(cfg.model) : spokes[cfg.wheels];
  const geo = wheelGeo(cfg.wheels, mat, low, cfg.model);
  const exposure = new T.InstancedBufferAttribute(new Float32Array(4), 1).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('exposure', exposure);
  rollingFinish(mat, cfg.wheels);
  function set(geometry, material) {
    const wheels = new T.InstancedMesh(geometry, material, 4);
    wheels.instanceMatrix.setUsage(T.DynamicDrawUsage);
    wheels.boundingSphere = new T.Sphere(new T.Vector3(0, 0.299, 0), 1.92);
    parent.add(wheels);
    return wheels;
  }
  const tyres = set(geo, mat);
  const caps = cfg.model === 1 && steel && !low ? set(capGeometry(metal), metal) : null;
  const pivot = new T.Euler(0, 0, 0, 'YXZ');
  const pose = new T.Matrix4(),
    turn = new T.Matrix4();
  // Turn the left wheel face outwards with a rotation. Instance matrices
  // must have positive determinants, including at full opposite lock.
  const left = new T.Matrix4().makeRotationY(Math.PI);
  const narrow = new T.Vector3(0.88, 1, 1);
  const amount = (v) => smooth(0.14, 0.92, (Math.abs(v) * repeats) / (0.298 * TAU * 86));
  return (state, visible = true) => {
    tyres.visible = visible;
    if (caps) caps.visible = visible;
    if (!visible) return;
    const steer = (state.steerL + state.steerR) * 0.5;
    const lateral = state.v + (state.r || 0) * BASE * (1 - (state.spec?.front ?? 0.535));
    const front = amount((state.u || 0) * Math.cos(steer) + lateral * Math.sin(steer));
    const rear = amount(state.wheel ?? (state.u || 0) * (1 - state.hand));
    for (let n = 0; n < 4; n++) {
      const i = n >> 1,
        side = n & 1 ? 1 : -1;
      pivot.y = i ? 0 : -(side < 0 ? state.steerL : state.steerR);
      pivot.z = (i ? 0.014 : 0.066) * side;
      pose.makeRotationFromEuler(pivot);
      pose.multiply(turn.makeRotationX(i ? state.rearSpin : state.frontSpin));
      if (side < 0) pose.multiply(left);
      if (steel) pose.scale(narrow);
      pose.setPosition(side * TRACK[i], 0.299, AXLES[i]);
      tyres.setMatrixAt(n, pose);
      caps?.setMatrixAt(n, pose);
      exposure.setX(n, i ? rear : front);
    }
    if (caps) caps.instanceMatrix.needsUpdate = true;
    tyres.instanceMatrix.needsUpdate = exposure.needsUpdate = true;
  };
}

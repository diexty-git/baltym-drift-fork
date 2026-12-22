// A distant car is also the caster for the ice. Use the same axle, roof,
// screen and bumper stations as the close model. All of this geometry
// stays off the main camera layer while the detailed car is in use.
import { Batch } from './geometry.js';
import { OPTICS } from './visibility.js';
import { receiveLamps } from './lights.js';
import { AXLES, TRACK, SCREEN } from './dimensions.js';
import { sideUV, portion } from './livery.js';
import { black, rubber, chrome, white, skin } from './panels.js';

// In a panorama most cars occupy only a few dozen pixels. Keep their
// individual colours, brake state and vinyl, but submit the solid parts
// together. The UV channel is unused except on the separate livery mesh.
function crowdShell(shell, trim, bulbs, stop, lights) {
  const mat = receiveLamps(shell.mat.clone(), lights);
  mat.color.set(0xffffff);
  const paint = shell.mat.color;
  const combined = new Batch(mat);
  for (const [surface, part] of [trim, shell, bulbs, stop].entries()) {
    const start = combined.p.length / 3;
    combined.p.push(...part.p);
    combined.n.push(...part.n);
    for (const index of part.idx) combined.idx.push(start + index);
    for (let i = 0; i < part.col.length; i += 3) {
      const rgb = part.col;
      if (part === shell) combined.col.push(rgb[i] * paint.r, rgb[i + 1] * paint.g, rgb[i + 2] * paint.b);
      else combined.col.push(rgb[i], rgb[i + 1], rgb[i + 2]);
      combined.uv.push(0, surface);
    }
  }
  const setup = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.customProgramCacheKey = () => key + '-crowd';
  mat.onBeforeCompile = function (shader, renderer) {
    setup.call(this, shader, renderer);
    shader.uniforms.stopTint = { value: stop.mat.color };
    const flag = 'varying float carPart;\n';
    shader.vertexShader =
      flag + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncarPart=uv.y;');
    shader.fragmentShader =
      flag +
      'uniform vec3 stopTint;\n' +
      shader.fragmentShader
        .replace(
          '#include <specularmap_fragment>',
          '#include <specularmap_fragment>\nif(carPart<.5)specularStrength*=.13;'
        )
        .replace(
          '#include <opaque_fragment>',
          `
        if(carPart>1.5) outgoingLight=diffuseColor.rgb*(carPart>2.5?stopTint:vec3(1.));
        #include <opaque_fragment>
      `
        );
  };
  return combined;
}

export function outline(body, b, crowdLights = null, mirrors = false) {
  const { size: d, classic, wagon, cfg } = b;
  const low = b.low || mirrors;
  const shell = new Batch(b.paint.mat),
    trim = new Batch(b.trim.mat);
  const stripe = new Batch(b.decals.mat),
    bulbs = new Batch(b.emissive.mat),
    stop = new Batch(b.brakes.mat);
  const L = d.front,
    R = d.rear,
    F = SCREEN.z,
    A = F + SCREEN.run,
    B = d.roof,
    C = d.rearFoot;
  const taper = wagon ? 0.129 : 0.013;
  const top = [
    [L, 0.772],
    [F, 0.886],
    [1.41, 0.886],
    [R - taper, wagon ? 0.828 : 0.798],
  ];
  const h0 = 0.246;
  const arch = (z, y) =>
    [
      [-0.396, h0],
      [-0.316, y - 0.125],
      [-0.208, y - 0.031],
      [0, y],
      [0.213, y - 0.034],
      [0.317, y - 0.125],
      [0.396, h0],
    ].map(([o, h]) => [o + z, h]);
  const line = [[L + 0.084, h0], ...arch(AXLES[0], 0.644), ...arch(AXLES[1], 0.613), [R - 0.049, h0]];
  const spread = (row, k) => [
    [k, row[1], row[0]],
    [-k, row[1], row[0]],
  ];
  const roof = [
    [A - 0.032, 1.319],
    [A + 0.085, 1.38],
    [0.44, 1.398],
    [B - 0.092, 1.377],
    [B + 0.02, 1.324],
  ];
  skin(
    shell,
    roof.map((p) => spread(p, 0.666))
  );
  for (const sign of [-1, 1]) {
    const flank = top.map(([z, y]) => [sign * 0.76, y, z]);
    const belt = top.map(([z]) => [
      sign * 0.808,
      0.736 - 0.035 * Math.max(0, -z - 0.68) - 0.061 * Math.max(0, z - 1.49),
      z,
    ]);
    const lips = line.map(([z, y]) => [sign * 0.793, y, z]);
    const waist = line.map(([z]) => [
      sign * 0.808,
      0.743 - 0.035 * Math.max(0, -z - 0.68) - 0.061 * Math.max(0, z - 1.49),
      z,
    ]);
    const q = (p) => skin(shell, p);
    const strips = [
      [flank, belt],
      [lips, waist],
    ];
    for (const str of strips) {
      q(str);
      if (low && cfg.vinyl !== 2) skin(stripe, str, { uv: ([, y, z]) => sideUV(sign, z, y) });
    }
    shell.quad(belt[0], waist[0], lips[0], [sign * 0.79, h0, L + 0.055], white);
    shell.quad(
      belt[belt.length - 1],
      waist[waist.length - 1],
      lips[lips.length - 1],
      [sign * 0.777, 0.357, R],
      white
    );
    const mid = (z, y) => [sign * (0.76 - 0.23 * (y - 0.89)), y, z];
    shell.quad(mid(F, 0.866), mid(C, 0.866), mid(B, 1.332), mid(A - 0.035, 1.332), white);
    if (low) {
      const side = (u, v, j, k) => {
        const p = (z, y) => [sign * (0.773 - 0.23 * (y - 0.89)), y, z];
        trim.quad(p(u, 0.9), p(v, 0.9), p(j, 1.279), p(k, 1.279), 0x1d2a38);
      };
      side(-0.543, 0.292, 0.29, -0.219);
      side(0.382, 1.222, wagon ? 1.056 : 0.97, 0.382);
      if (wagon) side(1.285, C - 0.133, B - 0.148, 1.134);
    }
    trim.box(sign * 0.849, 0.969, -0.492, 0.146, 0.085, 0.063, rubber);
    for (let i = 0; i < 2; i++) {
      const x = sign * TRACK[i],
        z = AXLES[i];
      trim.pipe([x - sign * 0.099, 0.296, z], [x + sign * 0.103, 0.296, z], 0.296, rubber, 12);
      if (low) {
        trim.pipe(
          [x + sign * 0.102, 0.296, z],
          [x + sign * 0.108, 0.296, z],
          0.168,
          [0xbdbfc0, 0x45474c, 0x976333, chrome, 0x999ba0][cfg.wheels],
          10
        );
        trim.pipe([x + sign * 0.108, 0.296, z], [x + sign * 0.111, 0.296, z], 0.073, 0x54575d, 6);
      }
    }
  }
  trim.box(0, 0.32, 0.071, 1.184, 0.208, 3.278, black);
  skin(
    shell,
    top.slice(0, 2).map((p) => spread(p, 0.76))
  );
  if (!wagon)
    skin(
      shell,
      top.slice(-2).map((p) => spread(p, 0.76))
    );
  const screen = (z, h, w, Z, H, W) => trim.quad([-w, h, z], [w, h, z], [W, H, Z], [-W, H, Z], 0x202f41);
  screen(F, 0.879, 0.759, A - 0.031, 1.332, 0.666);
  screen(C, 0.843, 0.748, B + 0.018, 1.334, 0.666);
  for (const front of [true, false]) {
    const z = front ? L : R,
      sgn = front ? -1 : 1;
    const upper = front ? top[0] : top[top.length - 1];
    skin(
      shell,
      [[z - sgn * 0.055, 0.26], [z, 0.419], upper].map((p) => spread(p, 0.776))
    );
    trim.box(
      0,
      0.378,
      front ? d.nose + 0.045 : d.tail - 0.045,
      1.641,
      0.112,
      0.094,
      classic ? chrome : 0x6c747e
    );
    if (!low) continue;
    const lamp = (mat, x, y, z, w, h, tint, uv) =>
      mat.quad([x - w, y - h, z], [x + w, y - h, z], [x + w, y + h, z], [x - w, y + h, z], tint, uv);
    if (front) {
      trim.box(0, 0.623, z - 0.021, 1.462, 0.213, 0.032, black);
      lamp(stripe, 0, 0.33, d.nose - 0.01, -0.264, 0.058, white, portion(0, 768, 560, 122));
      for (const s of [-1, 1]) {
        lamp(
          bulbs,
          s * d.lamp[0],
          0.63,
          z - 0.049,
          classic ? 0.078 : 0.148,
          0.078,
          cfg.lights === 1 ? 0xd2eeff : 0xffde98
        );
        if (classic) lamp(bulbs, s * 0.45, 0.63, z - 0.049, 0.075, 0.075, 0xe8ce98);
        if (cfg.lights === 2) lamp(bulbs, 0.27 * s, 0.48, d.nose - 0.047, 0.076, 0.077, 0xffcb67);
      }
    } else {
      for (const s of [-1, 1])
        lamp(
          stop,
          s * (wagon ? 0.65 : 0.515),
          0.625,
          z + 0.034,
          wagon ? 0.089 : 0.185,
          wagon ? 0.123 : 0.085,
          white
        );
      lamp(stripe, 0, 0.611, z + 0.026, 0.265, 0.059, white, portion(0, 768, 560, 122));
    }
  }
  if (cfg.wing !== 1)
    trim.box(
      0,
      (wagon ? 1.346 : 0.824) + (cfg.wing === 2 ? 0.225 : 0.032),
      wagon ? B : R - 0.046,
      1.5,
      0.058,
      0.168,
      rubber
    );
  // One shadow-only mesh for the player's car. Distant opponents share
  // geometry between the shadow pass and the visible camera.
  let meshes;
  if (!low) {
    const base = shell.p.length / 3;
    shell.p.push(...trim.p);
    shell.n.push(...trim.n);
    shell.col.push(...trim.col);
    shell.uv.push(...trim.uv);
    for (const idx of trim.idx) shell.idx.push(idx + base);
    meshes = [shell.finish(body)];
  } else if (crowdLights) {
    meshes = [crowdShell(shell, trim, bulbs, stop, crowdLights).finish(body), stripe.finish(body)];
  } else meshes = [shell, trim, stripe, bulbs, stop].map((batch) => batch.finish(body));
  for (const [i, m] of meshes.entries()) {
    // In large meetings the shell and running gear already cover the tiny lamp and decal faces.
    if (crowdLights ? i === 0 : !mirrors || i < 2) m.layers.set(2);
    else m.layers.disableAll();
    if (mirrors) m.layers.enable(OPTICS);
  }
  return (show) => {
    for (const m of meshes)
      if (show) m.layers.enable(0);
      else m.layers.disable(0);
  };
}

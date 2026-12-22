import { BufferAttribute, Vector3 } from 'three';
import { clamp, TAU } from './math.js';

// One indexed material for the entire cockpit seen through the windows.
// The helmet, steering column and hands use separate pivots. The sleeves
// blend from a stationary elbow to the wrist. Export these weights too.
export function racer(batch, low) {
  const joints = [];
  let first = batch.p.length / 3;
  function role(id, weight = 1) {
    const end = batch.p.length / 3;
    for (let i = first; i < end; i++) {
      const value = typeof weight === 'function' ? weight(batch.p[3 * i + 2]) : weight;
      joints.push([i, id, value]);
    }
    first = end;
  }
  const carbon = 0x0d141d,
    suit = 0x273449,
    glove = 0x111c29;
  const pearl = 0xe2e8ea,
    red = 0xd33a25,
    stripe = 0x9e1614;
  const n = low ? 8 : 20;
  let prev;
  function ring(y, w, l, z, tint, chin = 0) {
    const row = [];
    for (let i = 0; i < n; i++) {
      const a = TAU * (i / n - 0.5);
      const c = Math.cos(a);
      row.push([-0.344 + Math.sin(a) * w, y - chin * Math.max(0, c), z - l * c]);
    }
    if (prev) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const front = Math.cos(TAU * ((i + 0.5) / n - 0.5));
        batch.quad(prev[i], row[i], row[j], prev[j], typeof tint === 'function' ? tint(front) : tint);
      }
    }
    prev = row;
  }
  ring(1.007, 0.088, 0.103, -0.025, carbon, 0.008);
  ring(1.023, 0.113, 0.142, -0.033, carbon, 0.009);
  if (!low) ring(1.034, 0.118, 0.141, -0.033, red, 0.01);
  ring(1.097, 0.126, 0.145, -0.028, pearl, 0.008);
  const visor = (c) => (c > 0.086 ? 0x0c1724 : carbon);
  if (!low) {
    ring(1.107, 0.128, 0.15, -0.029, carbon, 0.007);
    ring(1.154, 0.128, 0.154, -0.029, visor, 0.002);
  }
  ring(1.174, 0.126, 0.142, -0.031, (c) => (c > 0.1 ? 0x29465b : stripe));
  if (!low) ring(1.185, 0.119, 0.134, -0.028, red);
  ring(1.216, 0.098, 0.112, -0.023, pearl);
  ring(1.242, 0.061, 0.069, -0.021, pearl);
  batch.face([...prev].reverse(), pearl);
  if (!low) {
    for (const side of [-1, 1]) {
      const hub = (r) => [-0.344 + side * r, 1.133, -0.048];
      batch.pipe(hub(0.119), hub(0.13), 0.021, carbon, 10);
      batch.pipe(hub(0.13), hub(0.132), 0.009, 0xb5c4cf, 7);
    }
  }
  role(1);
  const centre = [-0.348, 0.93, -0.225],
    axis = [0, 0.38, 1];
  if (!low) {
    batch.ring(centre, axis, 0.148, 0.014, carbon, 24, 6);
    batch.pipe(centre, [-0.348, 0.937, -0.209], 0.036, 0x32363d, 9);
    batch.box(-0.348, 1.068, -0.278, 0.029, 0.03, 0.034, 0xf3b732);
    for (const dx of [-0.141, 0, 0.141]) {
      const dy = dx ? -0.013 : -0.135;
      batch.pipe([-0.348, 0.927, -0.233], [-0.348 + dx, 0.93 + dy, -0.225 - 0.38 * dy], 0.013, 0x3b4147, 5);
    }
  }
  role(2);
  batch.pipe([-0.344, 0.656, 0.043], [-0.344, 0.965, 0.006], 0.135, suit, low ? 6 : 10, 0.164);
  batch.pipe([-0.344, 0.935, 0.013], [-0.344, 1.033, -0.002], 0.108, carbon, low ? 6 : 9, 0.08);
  if (!low) batch.pipe(centre, [-0.348, 0.782, -0.576], 0.035, carbon);
  for (const side of [-1, 1]) {
    const x = -0.344 + side * 0.161;
    const elbow = [x + side * 0.037, 0.798, -0.091];
    const wrist = [-0.348 + side * 0.149, 0.925, -0.214];
    batch.pipe([x, 0.932, 0.028], elbow, 0.064, suit, low ? 5 : 9, 0.056);
    if (!low) {
      const b = -0.344 + side * 0.099;
      batch.pipe([b, 0.977, 0.065], [b, 0.944, -0.142], 0.024, stripe, 5);
      batch.box(b, 0.849, -0.121, 0.041, 0.197, 0.014, red, [0.17, 0, 0]);
      batch.box(b, 0.897, -0.137, 0.046, 0.033, 0.014, carbon, [0.17, 0, 0]);
    }
    first = batch.p.length / 3;
    batch.pipe(elbow, wrist, 0.055, suit, low ? 5 : 9, 0.039);
    role(3, (z) => clamp((-0.099 - z) / 0.104));
    if (!low) {
      batch.pipe([wrist[0], 0.913, -0.195], wrist, 0.044, red, 9, 0.042);
      batch.box(wrist[0], 0.935, -0.221, 0.071, 0.089, 0.081, glove, [0.3, 0, 0], 0.024);
      batch.pipe([wrist[0], 0.955, -0.21], [wrist[0] - side * 0.036, 0.962, -0.234], 0.021, carbon, 6, 0.016);
      batch.box(wrist[0] + side * 0.035, 0.934, -0.218, 0.008, 0.022, 0.045, pearl, [0.31, 0, 0]);
    } else batch.box(wrist[0], 0.935, -0.221, 0.071, 0.089, 0.081, glove);
    role(3);
  }
  batch.joints = joints;
}

// No extra draw calls or per-frame geometry uploads. Only the prebuilt
// articulation indices and weights for this mesh are needed at runtime.
export function poseRacer(mesh, joints) {
  const angles = { value: new Vector3() };
  const m = mesh.material;
  const weights = new Uint8Array(mesh.geometry.attributes.position.count * 2);
  for (const [i, id, weight] of joints) {
    weights[2 * i] = id;
    weights[2 * i + 1] = Math.round(255 * weight);
  }
  mesh.geometry.setAttribute('joint', new BufferAttribute(weights, 2));
  m.onBeforeCompile = (shader) => {
    shader.uniforms.racerAngles = angles;
    shader.vertexShader =
      `
    attribute vec2 joint;
    uniform vec3 racerAngles;
    vec3 spinRacer(vec3 v, vec3 axis, float turn) {
      float c=cos(turn);
      return v*c+cross(axis,v)*sin(turn)+axis*dot(axis,v)*(1.-c);
    }
    ` +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `
        #include <beginnormal_vertex>
        vec3 hinge=joint.x<1.5?vec3(0.,1.,0.):normalize(vec3(0.,.38,1.));
        float turn=joint.x<1.5?racerAngles.x:(joint.x<2.5?racerAngles.y:racerAngles.z);
        float flex=joint.y/255.;
        if(flex>0.) objectNormal=mix(objectNormal,spinRacer(objectNormal,hinge,turn),flex);
      `
        )
        .replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        if(flex>0.){
          vec3 pivot=joint.x<1.5?vec3(-.344,1.12,.025):vec3(-.348,.93,-.225);
          transformed=mix(transformed,pivot+spinRacer(transformed-pivot,hinge,turn),flex);
        }
      `
        );
  };
  return (s) => {
    const lock = -((s.steerL || 0) + (s.steerR || 0));
    const head = clamp((s.beta || 0) * 0.53 + lock * 0.087, -0.59, 0.59);
    angles.value.set(head, lock * 2.27, clamp(lock * 0.606, -0.91, 0.91));
  };
}

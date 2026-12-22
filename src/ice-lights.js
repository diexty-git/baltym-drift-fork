import * as T from 'three';
import { dimensions } from './dimensions.js';
import { smooth } from './math.js';
import { PAINT } from './specs.js';

const coatings = PAINT.map(([, hex]) => new T.Color(hex));

// Stretch a specular spot along the line of sight. The projected width and
// length are in metres. A single reciprocal ellipse is used on the GPU.
function footprint(axes, ux, uz, width, length) {
  axes.set(-uz / width, ux / width, ux / length, uz / length);
}

// The eye and the virtual lamp (mirrored below y=0) define a line. Its
// intersection with the lake is the centre of the reflection. Both lamps
// have the same height, so their separation scales by the same factor.
export function carGlints(u, slot, model, camera, paint = 0) {
  const light = u.carLight.value[slot];
  const lobes = u.headSpot.value[slot];
  const car = dimensions(model);
  const along = (camera.x - light.x) * light.z + (camera.z - light.y) * light.w;
  const front = along > 0;
  const [span, height, z] = front ? car.lamp : car.tailLamp;
  const dx = light.x - z * light.z - camera.x;
  const dz = light.y - z * light.w - camera.z;
  const range = Math.sqrt(dx * dx + dz * dz);
  const pigment = coatings[paint] ?? coatings[0];
  const gap = (light.x - camera.x) ** 2 + (light.y - camera.z) ** 2;
  const visible = smooth(0.62, 4.6, gap) * (1 - smooth(31 ** 2, 65 ** 2, gap));
  u.coats.value[slot].set(pigment.r, pigment.g, pigment.b, visible);
  const face = ((front ? 1 : -1) * (along + z)) / Math.max(0.01, range);
  const energy = smooth(0.01, 0.57, face) * (1 - smooth(23, 47, range));
  lobes.set(0, 0, 0, 0);
  if (!energy || camera.y <= 0) return;
  const t = camera.y / (camera.y + height);
  lobes.set(camera.x + t * dx, camera.z + t * dz, t * span, (front ? 1 : -1) * energy);
  const stretch = range / (camera.y + height);
  footprint(
    u.headAxes.value[slot],
    dx / range,
    dz / range,
    0.086 + t * 0.112 + range * 0.006,
    0.17 + Math.min(2.4, 0.065 * stretch + 0.012 * stretch * range)
  );
}

// When a second camera pass is skipped, the environment remains fixed in
// world space. Only the moving car needs a correction. Project a point at
// belt height onto the ice from each eye position. Convert its displacement
// to the cached camera's homogeneous texture coordinates before dividing by w.
export function reflectionShift(slot, eye, light, projection, capture, shift) {
  const t = eye.y / (eye.y + 0.53);
  const x = eye.x + (light.x - eye.x - 0.28 * light.z) * t;
  const z = eye.z + (light.y - eye.z - 0.28 * light.w) * t;
  shift.set(0, 0, 0);
  if (capture) {
    slot.iceX = x;
    slot.iceZ = z;
    return;
  }
  const dx = slot.iceX - x,
    dz = slot.iceZ - z;
  // Don't smear a respawn or a new occupant across the ice.
  if (!(dx * dx + dz * dz < 2.25)) return;
  const m = projection.elements;
  shift.set(m[0] * dx + m[8] * dz, m[1] * dx + m[9] * dz, m[3] * dx + m[11] * dz);
}

export function lakeUniforms() {
  const four = () => ({ value: Array.from({ length: 4 }, () => new T.Vector4()) });
  return {
    coats: four(),
    shifts: { value: Array.from({ length: 4 }, () => new T.Vector3()) },
    held: { value: 0 },
    headSpot: four(),
    headAxes: four(),
    towerSpot: four(),
    towerAxes: four(),
    towers: { value: 0 },
    glints: { value: 1 },
  };
}

// Keep the three local lamps needed by the car, wipers and snow separate
// from the four strongest reflected lamps. Low cameras can see a reflection
// from a floodlight tens of metres beyond the car. The fifth is a cutoff
// that smoothly attenuates ties at the edge of this fixed-size light list.
export class LakeLights {
  constructor() {
    this.local = [];
    this.visible = [];
  }
  update(lamps, car, camera, u) {
    const local = this.local,
      visible = this.visible;
    local.length = visible.length = 0;
    const eye = camera.position;
    camera.updateMatrixWorld();
    const m = camera.matrixWorldInverse.elements,
      proj = camera.projectionMatrix.elements;
    const dusk = u.dusk.value;
    for (const light of lamps) {
      const d2 = (light.x - car.x) ** 2 + (light.z - car.z) ** 2;
      light.d2 = d2;
      if (local.length < 3 || d2 < local[2].d2) {
        let j = Math.min(local.length, 2);
        while (j && d2 < local[j - 1].d2) {
          local[j] = local[j - 1];
          j--;
        }
        local[j] = light;
      }
      if (dusk <= 0.2 || eye.y <= 0) continue;
      const dx = light.x - eye.x,
        dz = light.z - eye.z;
      const t = eye.y / (light.h + eye.y);
      const x = t * dx,
        z = t * dz;
      const depth = -(m[2] * x - m[6] * eye.y + m[10] * z);
      if (depth < 0.01) continue;
      const sx = (proj[0] * (m[0] * x - m[4] * eye.y + m[8] * z)) / depth - proj[8];
      if (Math.abs(sx) > 1.65) continue;
      const sy = (proj[5] * (m[1] * x - m[5] * eye.y + m[9] * z)) / depth - proj[9];
      const range = Math.sqrt(dx * dx + dz * dz);
      const brightness =
        ((1 - smooth(0.89, 1.65, Math.abs(sx))) *
          (1 - smooth(0.94, 2.7, Math.abs(sy))) *
          (1 - smooth(56, 165, range))) /
        (1 + 0.000157 * range * range + 0.16 * sx * sx);
      if (!brightness || range < 0.02 || (visible.length >= 5 && brightness <= visible[4].brightness))
        continue;
      light.brightness = brightness;
      light.range = range;
      light.project = t;
      let j = Math.min(visible.length, 4);
      while (j && brightness > visible[j - 1].brightness) {
        visible[j] = visible[j - 1];
        j--;
      }
      visible[j] = light;
    }
    for (let i = 0; i < 2; i++) {
      const pole = local[i],
        v = u.fixtures.value[i];
      if (pole) v.set(pole.x, pole.h, pole.z);
      else v.set(0, 120, 0);
    }
    const floor = visible[4]?.brightness || 0;
    u.towers.value = Math.min(4, visible.length);
    for (let i = 0; i < u.towers.value; i++) {
      const lamp = visible[i],
        d = lamp.range,
        t = lamp.project;
      const x = lamp.x - eye.x,
        z = lamp.z - eye.z;
      const center = d * t;
      const weight = lamp.brightness * smooth(0, 0.056, lamp.brightness - floor);
      u.towerSpot.value[i].set(eye.x + t * x, eye.z + t * z, weight, lamp.cool ? 1 : 0);
      footprint(
        u.towerAxes.value[i],
        x / d,
        z / d,
        0.073 + 0.48 * t + 0.016 * center,
        0.59 + 0.173 * center + Math.min(9, (0.057 * center * d) / (lamp.h + eye.y))
      );
    }
  }
}

export const glints = `
  uniform int towers;
  uniform float glints,held;
  uniform vec3 shifts[4];
  uniform vec4 coats[4],towerSpot[4],towerAxes[4],headSpot[4],headAxes[4];
  vec2 localSpot(vec2 d,vec4 axis){
    return vec2(dot(d,axis.xy),dot(d,axis.zw));
  }
  float filament(vec2 q){
    float r2=dot(q,q);
    float center=1./(1.+r2);
    return center*(.18+.82*center);
  }
  // A two-height approximation to the reflected floor pan and beltline.
  // On low settings the ice shader needs no second scene render. On other
  // tiers the same mask keeps a bright tower from shining through a car.
  vec4 chassisReflection(vec2 p, vec2 noise, out vec3 shift){
    shift=vec3(0.);
    vec4 body=vec4(0.);
    vec2 slope=(p-cameraPosition.xz)/max(.33,cameraPosition.y);
    vec2 low=p+.207*slope+.107*noise;
    vec2 high=p+.59*slope+.179*noise;
    for(int i=0;i<4;i++){
      if(i>=lightsOn)break;
      vec4 car=carLight[i];
      vec2 right=vec2(-car.w,car.z);
      vec2 d=low-car.xy;
      vec2 e=high-car.xy;
      vec2 bed=vec2(dot(d,right),dot(d,car.zw)+.28);
      vec2 belt=vec2(dot(e,right),dot(e,car.zw)+.28);
      vec2 engine=max(abs(bed)-vec2(.51,1.53),0.);
      vec2 skin=max(abs(belt)-vec2(.439,1.515),0.);
      float under=1.-smoothstep(.0,.59,dot(engine,engine));
      float panel=1.-smoothstep(.0,.73,dot(skin,skin));
      float visible=max(under,panel)*coats[i].w;
      if(visible>body.w){
        if(held>.5)shift=shifts[i]*smoothstep(.0,.54,visible);
        float paint=panel*(1.-.83*under);
        vec3 shade=vec3(.013,.022,.039)*(1.-.58*dusk);
        body=vec4(shade+coats[i].rgb*paint*(.64-.33*dusk),visible);
      }
    }
    return body;
  }
  vec3 iceGlints(vec2 p, vec2 flurry, float occlusion){
    vec3 light=vec3(0.);
    for(int i=0;i<4;i++){
      if(i>=towers)break;
      vec4 spot=towerSpot[i];
      vec2 d=localSpot(p-spot.xy,towerAxes[i])+flurry;
      float glare=filament(d);
      vec3 lamp=mix(vec3(1.,.61,.297),vec3(.64,.819,1.),spot.w);
      light+=mix(lamp,vec3(1.),glare*.46)*glare*spot.z*dusk*3.85;
    }
    light*=1.-.95*occlusion;
    for(int i=0;i<4;i++){
      if(i>=lightsOn)break;
      vec4 spot=headSpot[i];
      if(spot.w==0.)continue;
      vec4 ax=headAxes[i];
      vec2 d=localSpot(p-spot.xy,ax)+flurry*.83;
      vec2 space=localSpot(vec2(-carLight[i].w,carLight[i].z)*spot.z,ax);
      float streak=filament(d+space)+filament(d-space);
      vec4 bulb=beam[i];
      vec3 lit=spot.w>0.?
        mix(vec3(1.,.805,.571),vec3(.52,.815,1.),bulb.x)*bulb.y*(.73+1.65*dusk):
        vec3(1.,.029,.007)*(.183+.53*dusk+.96*bulb.z)+vec3(.89,.86,.635)*bulb.w;
      light+=lit*(abs(spot.w)*streak);
    }
    return light;
  }
`;

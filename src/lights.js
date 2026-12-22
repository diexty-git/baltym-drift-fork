import * as T from 'three';
import { dimensions } from './dimensions.js';
import { clamp } from './math.js';

// The beam origin follows the rendered chassis, including the model-specific
// centre of mass. These uniforms are shared by the snow, ice, cars and stakes.
export function lampUniforms() {
  const four = () => Array.from({ length: 4 }, () => new T.Vector4());
  return {
    carLight: { value: four() },
    beam: { value: four() },
    blocker: { value: four() },
    lightsOn: { value: 0 },
    dusk: { value: 0 },
  };
}
export function placeLight(u, slot, car, cfg, offset) {
  const fx = Math.sin(car.yaw),
    fz = -Math.cos(car.yaw);
  u.carLight.value[slot].set(car.x - offset * fx, car.z - offset * fz, fx, fz);
  u.beam.value[slot].set(
    cfg.lights === 1 ? 1 : 0,
    cfg.lights === 2 ? 1.38 : 1,
    clamp(Math.max(car.brake, car.hand)),
    car.gear < 0 ? 1 : 0
  );
  u.lightsOn.value = slot + 1;
}

// Project the nearest car in the path into each lamp's local frame.
// A widening penumbra approximates the two separated light sources
// without shadow-map renders for every participant.
export function beamShadows(u) {
  const count = u.lightsOn.value;
  for (let i = 0; i < count; i++) {
    const lamp = u.carLight.value[i],
      target = u.blocker.value[i];
    target.set(0, 40, 0, 0);
    for (let j = 0; j < count; j++) {
      if (i === j) continue;
      const q = u.carLight.value[j],
        dx = q.x - lamp.x,
        dz = q.y - lamp.y;
      const along = dx * lamp.z + dz * lamp.w - 1.73 - 0.28 * (lamp.z * q.z + lamp.w * q.w),
        lateral = dz * lamp.z - dx * lamp.w;
      if (along <= 0.34 || along >= target.y || along > 20) continue;
      const dir = Math.abs(lamp.z * q.z + lamp.w * q.w);
      const side = Math.abs(lamp.z * q.w - lamp.w * q.z);
      const half = 0.83 * dir + 2.06 * side;
      if (Math.abs(lateral) > half + 1.36 + 0.27 * along) continue;
      target.set(lateral, along, half, 0.83 * side + 2.06 * dir);
    }
  }
}

export const headlamps = `
uniform vec4 carLight[4], beam[4],blocker[4];
uniform int lightsOn;
uniform float dusk;
vec3 lightSpill(vec3 p, vec3 n, float ground) {
  vec3 power=vec3(0.);
  for(int i=0;i<4;i++){
    if(i>=lightsOn)break;
    vec4 lamp=carLight[i];
    vec2 d=p.xz-lamp.xy;
    if(dot(d,d)>1156.)continue;
    vec4 bulb=beam[i];
    float s=dot(d,lamp.zw);
    float across=dot(d,vec2(-lamp.w,lamp.z));
    float x=abs(across);
    float z=s-1.73;
    if(z>0.){
      float reach=19.+15.*dusk+9.*(bulb.y-1.);
      float spread=.273+z*.158;
      float delta=abs(x-.552-.026*z);
      float lobe=1./(1.+1.62*delta*delta/(spread*spread));
      float fill=1.-smoothstep(.38,1.27+.38*z,x);
      float cutoff=1.-smoothstep(.61+.012*z,1.06+.028*z,p.y);
      float core=(.74*lobe+.26*fill)*smoothstep(.0,1.24,z);
      float flood=core*(1.-smoothstep(3.2,reach,z))/(1.+(.011-.0076*dusk)*z*z);
      float near=.18*fill*smoothstep(0.,.48,z)*(1.-smoothstep(.2,4.,z));
      vec4 car=blocker[i];
      if(z>car.y){
        float ratio=car.y/z;
        float blur=.14+.64*(1.-ratio);
        float projected=abs(across*ratio-car.x);
        float occ=1.-smoothstep(car.z-blur,car.z+blur,projected);
        cutoff*=1.-.91*occ*smoothstep(0.,.38+car.w*.6,z-car.y);
      }
      float facing=mix(.24+.89*max(0.,-dot(n.xz,lamp.zw)),1.,ground);
      vec3 tint=mix(vec3(1.,.792,.558),vec3(.515,.82,1.),bulb.x);
      power+=tint*bulb.y*(.21+.54*dusk)*cutoff*facing*(flood+near);
    } else if(s< -1.78 && s> -9. && x<4.){
      float back=-s-2.32;
      float stripe=abs(x-.605);
      float width=.41+max(0.,back)*.25;
      float tail=1.-smoothstep(.02,width*1.6,stripe);
      tail*=smoothstep(-.25,.25,back)*(1.-smoothstep(.0,1.81+1.55*bulb.z,back));
      float glow=.15*tail+(.32+.39*bulb.z)*tail*tail;
      vec3 tint=vec3(1.,.032,.008)*(.047+.118*dusk+bulb.z*.48)+vec3(.74,.73,.57)*bulb.w;
      power+=tint*glow*(1.-smoothstep(.28,1.36,p.y));
    }
  }
  return power;
}`;

// Let the same moving pools of light reach paint, bumpers, poles and signs.
// Inject before tone mapping so gloss and the existing clear coat are preserved.
export function receiveLamps(material, u) {
  const prepare = material.onBeforeCompile;
  const baseKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => baseKey + '-lamps';
  material.onBeforeCompile = function (shader, renderer) {
    prepare.call(this, shader, renderer);
    for (const key of ['carLight', 'beam', 'blocker', 'lightsOn', 'dusk']) shader.uniforms[key] = u[key];
    shader.vertexShader =
      'varying vec3 lampPoint;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
        #include <project_vertex>
        vec4 samplePoint=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          samplePoint=instanceMatrix*samplePoint;
        #endif
        lampPoint=(modelMatrix*samplePoint).xyz;`
      );
    shader.fragmentShader =
      'varying vec3 lampPoint;\n' +
      headlamps +
      '\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 wlNormal=inverseTransformDirection(normal,viewMatrix);
      outgoingLight+=(diffuseColor.rgb*.78+.035)*lightSpill(lampPoint,wlNormal,0.);
      #include <opaque_fragment>`
      );
  };
  return material;
}

// Both beam cones and the four lens halos share one submission. A cone is
// a vertical slice facing the eye. The rendered body and surface still
// occlude the light at its real depth, including through a tandem pass.
export function shafts(parent, cfg, u) {
  const g = new T.BufferGeometry();
  const { lamp, tailLamp } = dimensions(cfg.model);
  const points = [],
    corners = [],
    indices = [];
  for (let part = 0; part < 3; part++) {
    const [span, y, z] = part === 2 ? tailLamp : lamp;
    for (const s of [-1, 1]) {
      const base = points.length / 3;
      for (const [a, b] of [
        [-1, 0],
        [1, 0],
        [1, 1],
        [-1, 1],
      ]) {
        points.push(span * s, y, z + (part === 2 ? 0.039 : -0.053));
        corners.push(a, b, part);
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  g.setAttribute('corner', new T.Float32BufferAttribute(corners, 3));
  g.setIndex(indices);
  const m = new T.ShaderMaterial({
    uniforms: {
      dusk: u.dusk,
      color: { value: new T.Color([0xffe9c7, 0xb8e6ff, 0xffd38f][cfg.lights]) },
      power: { value: cfg.lights === 2 ? 1.24 : 1 },
      brake: { value: 0 },
      cones: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      attribute vec3 corner;
      varying vec4 state;
      varying float glowKind;
      uniform float cones;
      void main(){
        glowKind=corner.z;
        vec3 root=(modelMatrix*vec4(position,1.)).xyz;
        vec3 ray=normalize(mat3(modelMatrix)*vec3(position.x*.056,-.061,-1.));
        vec3 view=normalize(cameraPosition-root);
        vec4 mv;
        if(glowKind<.5) {
          float t=corner.y;
          vec3 across=cross(ray,view);
          float facing=length(across);
          vec3 p=root+ray*(t*13.)+across/max(.001,facing)*corner.x*(.138+t*1.76);
          state=vec4(corner.x,t,p.y,facing*cones);
          mv=viewMatrix*vec4(p,1.);
        }else{
          bool back=glowKind>1.5;
          vec2 xy=vec2(corner.x,corner.y*2.-1.);
          float face=dot(view,ray)*(back?-1.:1.);
          float direct=smoothstep(.015,.76,face);
          state=vec4(xy,direct,face);
          mv=viewMatrix*vec4(root,1.);
          mv.xy+=xy*(back ? vec2(.499,.315) : vec2(.893,.496));
          mv.z+=.023;
        }
        gl_Position=projectionMatrix*mv;
        if(state.w<=.001)gl_Position=vec4(-2.,0.,0.,1.);
      }`,
    fragmentShader: `
      varying vec4 state;
      varying float glowKind;
      uniform float dusk,brake,power;
      uniform vec3 color;
      void main(){
        float a;
        vec3 hue=color;
        if(glowKind<.5){
          float core=max(0.,1.-abs(state.x));
          float fall=1.-state.y;
          float feather=core*core*fall*fall*fall;
          a=feather*smoothstep(.0,.22,state.z)*smoothstep(.05,.48,state.w);
          a*=(.092+.29*dusk)*power;
        }else{
          bool back=glowKind>1.5;
          vec2 d=state.xy*vec2(1.56,1.);
          float r2=dot(d,d);
          float haze=(.57/(1.+19.*r2)+.43/(1.+160.*r2))*(1.-smoothstep(.3,1.,r2));
          float streak=(1.-smoothstep(.09,.992,abs(state.x)))/(1.+1490.*d.y*d.y);
          a=state.z*(haze+.195*streak);
          if(back){
            hue=vec3(1.,.031,.008);
            a*=.148+.18*dusk+.713*brake;
          }else a*=power*(.128+.574*dusk);
        }
        gl_FragColor=vec4(hue,a);
        #include <colorspace_fragment>
      }`,
  });
  const haze = new T.Mesh(g, m);
  haze.frustumCulled = false;
  haze.renderOrder = 5;
  parent.add(haze);
  return haze;
}

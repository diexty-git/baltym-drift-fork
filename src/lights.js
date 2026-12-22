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
      float spread=.40+z*.184;
      float delta=abs(x-.595-.034*z);
      float lobe=1.-smoothstep(.18*spread,1.28*spread,delta);
      float fill=1.-smoothstep(.38,1.27+.38*z,x);
      float cutoff=1.-smoothstep(.61+.012*z,1.06+.028*z,p.y);
      float core=(.69*lobe+.31*fill)*smoothstep(.0,1.72,z);
      float flood=core*(1.-smoothstep(3.2,reach,z))/(1.+(.011-.0076*dusk)*z*z);
      float near=.24*fill*smoothstep(0.,.48,z)*(1.-smoothstep(.2,4.,z));
      vec4 car=blocker[i];
      if(z>car.y){
        float ratio=car.y/z;
        float blur=.14+.64*(1.-ratio);
        float projected=abs(across*ratio-car.x);
        float occ=1.-smoothstep(car.z-blur,car.z+blur,projected);
        cutoff*=1.-.91*occ*smoothstep(0.,.38+car.w*.6,z-car.y);
      }
      float facing=mix(.24+.89*max(0.,-dot(n.xz,lamp.zw)),1.,ground);
      vec3 tint=mix(vec3(1.,.735,.459),vec3(.515,.82,1.),bulb.x);
      power+=tint*bulb.y*(.26+.52*dusk)*cutoff*facing*(flood+near);
    } else if(s< -1.78 && s> -9. && x<4.){
      float back=-s-2.32;
      float stripe=abs(x-.605);
      float width=.41+max(0.,back)*.25;
      float tail=1.-smoothstep(.02,width*1.68,stripe);
      tail*=smoothstep(-.35,.34,back)*(1.-smoothstep(.1,2.85+1.9*bulb.z,back));
      float glow=.22*tail+(.42+.47*bulb.z)*tail*tail;
      float shine=(1.-smoothstep(.0,.23+abs(back)*.14,stripe))*
         (1.-smoothstep(0.,4.9,abs(back)))*ground;
      vec3 tint=vec3(1.,.025,.006)*(.057+.144*dusk+bulb.z*.59)+vec3(.74,.73,.57)*bulb.w;
      power+=tint*(glow+.21*shine)*(1.-smoothstep(.28,1.36,p.y));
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

// One pair of soft, camera-facing light shafts per car. Their edges fade out
// inside the geometry. The snow surface and the car itself cut off the beams.
export function shafts(parent, cfg, u) {
  const g = new T.BufferGeometry();
  const [span, y, z] = dimensions(cfg.model).lamp;
  const p = [];
  for (const x of [-span, span])
    for (const [side, t] of [
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 1],
    ])
      p.push(x, side, t);
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const m = new T.ShaderMaterial({
    uniforms: {
      dusk: u.dusk,
      color: { value: new T.Color(cfg.lights === 1 ? 0xb4e3ff : 0xffd18f) },
      power: { value: cfg.lights === 2 ? 1.24 : 1 },
    },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    vertexShader: `
      varying vec4 state;
      void main(){
        float t=position.z;
        vec3 root=(modelMatrix*vec4(position.x,${y},${z - 0.043},1.)).xyz;
        vec3 ray=normalize(mat3(modelMatrix)*vec3(position.x*.08,-.073,-1.));
        vec3 view=normalize(cameraPosition-root);
        vec3 across=cross(ray,view);
        float facing=length(across);
        vec3 p=root+ray*(t*13.)+across/max(.001,facing)*position.y*(.155+t*1.66);
        state=vec4(position.y,t,p.y,facing);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      uniform vec3 color;
      uniform float power,dusk;
      varying vec4 state;
      void main(){
        float core=pow(max(0.,1.-abs(state.x)),2.1);
        float fall=pow(max(0.,1.-state.y),3.6);
        float a=core*fall*smoothstep(.0,.23,state.z)*smoothstep(.05,.48,state.w);
        gl_FragColor=vec4(color,a*(.12+.29*dusk)*power);
        #include <colorspace_fragment>
      }`,
  });
  m.forceSinglePass = true;
  const haze = new T.Mesh(g, m);
  haze.frustumCulled = false;
  haze.renderOrder = 5;
  parent.add(haze);
  return haze;
}

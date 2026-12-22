import * as T from 'three';
import { random } from './math.js';
import { headlamps } from './lights.js';

// Low ribbons of powder drift in world space. They wrap well outside the
// visible radius instead of following the moving vehicle or spawning per frame.
export function spindrift(scene, ice) {
  const rnd = random(1673);
  const points = [],
    corners = [],
    indices = [];
  const count = 82,
    columns = 6;
  for (let i = 0; i < count; i++) {
    const x = rnd(),
      z = rnd(),
      phase = rnd();
    const extent = i % 3 === 0 ? 68 : 220;
    const base = points.length / 3;
    for (let j = 0; j <= columns; j++) {
      for (let k = 0; k < 2; k++) {
        points.push(x, phase, z);
        corners.push((2 * j) / columns - 1, k, extent);
      }
      const a = base + 2 * j;
      if (j) indices.push(a - 2, a, a + 1, a - 2, a + 1, a - 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute('corner', new T.Float32BufferAttribute(corners, 3));
  geometry.setIndex(indices);
  const density = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { ...ice, density },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      ${headlamps}
      uniform float clock,density;
      uniform vec3 sun,snowColor,sunTint,fogColor;
      attribute vec3 corner;
      varying vec2 st;
      varying vec4 tint;
      varying vec2 wind;
      void main(){
        float size=corner.z;
        float seed=position.y;
        float phase=seed*57.+clock*.53;
        float power=size<100.?.52:1.;
        vec2 velocity=vec2(1.77+.7*seed,.47);
        vec2 origin=position.xz*size+velocity*clock;
        vec2 delta=mod(origin-cameraPosition.xz+size*.5,size)-size*.5;
        float dist=length(delta);
        vec2 dir=delta/max(.01,dist);
        vec2 right=vec2(-dir.y,dir.x);
        float width=power*(11.+18.*seed);
        float wave=sin(phase+corner.x*4.);
        float height=power*(.93+1.69*seed+.31*wave);
        vec2 q=cameraPosition.xz+delta+right*width*corner.x;
        vec3 world=vec3(q.x,corner.y*height+.019,q.y);
        float gain=smoothstep(4.2,12.,dist)*(1.-smoothstep(.32,.495,dist/size));
        float scatter=pow(max(0.,dot(dir,sun.xz)),6.);
        vec3 back=mix(fogColor,snowColor,.52)+sunTint*scatter*(.49-.36*dusk);
        vec3 head=lightSpill(world,vec3(0.,1.,0.),1.);
        float lit=min(1.,head.r+head.b);
        st=corner.xy;
        wind=vec2(seed+corner.x*1.44-clock*.049,corner.y*.22+phase*.016);
        tint=vec4(back+head*.95,gain*density*(.71+.56*seed+lit*1.62));
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      uniform sampler2D heightTex;
      varying vec4 tint;
      varying vec2 wind,st;
      void main(){
        float coarse=texture2D(heightTex,wind).r;
        float fine=texture2D(heightTex,wind*2.89+vec2(.31,.013)).r;
        float cloud=smoothstep(.255,.696,coarse*.63+fine*.37);
        float band=smoothstep(.0,.14,st.y)*(1.-smoothstep(.16,.91,st.y-.32*(coarse-.42)));
        band*=1.-smoothstep(.23,.97,abs(st.x));
        gl_FragColor=vec4(tint.rgb,tint.a*band*(.13+.96*cloud));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  scene.add(mesh);
  return {
    mesh,
    update(tier, theme, show) {
      density.value = [0.16, 0.23, 0.16, 0.29, 0.19][theme] * (show ? 0.56 : 1);
      geometry.setDrawRange(0, [30, 62, count][tier] * columns * 6);
    },
  };
}

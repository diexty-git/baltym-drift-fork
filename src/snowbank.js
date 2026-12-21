import * as T from 'three';
import { random } from './math.js';

// Use the same world-space snow grain, sun and light cones as the ice.
// The coordinates are metres. The crest is smooth and the cut face rougher.
export function bankMaterial(maps) {
  const { snowNormal, heightTex, snowColor, sun, sunTint, fogColor, haze, carLight, beam, dusk } = maps.ice;
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: { snowNormal, heightTex, snowColor, sun, sunTint, fogColor, haze, carLight, beam, dusk },
    vertexShader: `
      varying vec3 p,n,col;
      void main(){
        p=position;
        n=normal;
        col=color;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 p,n,col;
      uniform sampler2D snowNormal,heightTex;
      uniform vec3 snowColor,sun,sunTint,fogColor;
      uniform float haze,dusk;
      uniform vec4 carLight;
      uniform vec2 beam;
      void main(){
        vec2 q=p.xz+p.y*vec2(.21,.39);
        vec2 micro=texture2D(snowNormal,q*.51).xy*2.-1.;
        vec2 grain=texture2D(snowNormal,q*.165).xy*2.-1.;
        float h=texture2D(heightTex,q*.282).r;
        vec3 slope=normalize(n+vec3(micro.x+grain.x,0.,micro.y+grain.y)*.72);
        float light=dot(slope,sun);
        float ao=.69+.32*smoothstep(.0,.36,p.y+.26*(h-.49));
        vec3 snow=snowColor*col*ao*(.88+.33*h);
        snow*=vec3(.68,.74,.85)+sunTint*(.065+.47*max(0.,light))+.13*light;
        vec2 delta=p.xz-carLight.xy;
        float f=dot(delta,carLight.zw);
        float dx=abs(dot(delta,vec2(-carLight.w,carLight.z)));
        float head=smoothstep(.3,2.7,f)*(1.-smoothstep(2.,14.+dusk*12.,f));
        head*=1.-smoothstep(.72,1.15+.2*max(0.,f),dx);
        snow+=head*mix(vec3(1.,.67,.34),vec3(.58,.79,1.),beam.x)*(.19+.51*dusk)*(.54+h);
        float d=length(cameraPosition-p);
        gl_FragColor=vec4(mix(snow,fogColor,1.-exp(-haze*haze*d*d)),1.);
        #include <colorspace_fragment>
      }`,
  });
}

export function drift(bank, points, rnd, height = 1, scale = 1) {
  const cols = [
    [-0.48, -0.085],
    [-0.16, 0.017],
    [0.08, 0.124],
    [0.31, 0.38],
    [0.58, 0.595],
    [1.02, 0.69],
    [1.58, 0.55],
    [2.13, 0.31],
    [3.32, 0.123],
    [4.95, -0.118],
  ];
  // A shared vertex at each grid point lets the normals vary across the banks.
  const rows = points.length - 1,
    width = cols.length,
    base = bank.p.length / 3;
  const noise = random(198 + Math.round(points[0].rx * 30));
  const chunk = new T.IcosahedronGeometry(1, 0);
  const loose = [];
  for (let i = 0; i < rows; i++) {
    const p = points[i];
    const h = (0.78 + rnd() * 0.23 + 0.145 * Math.sin(p.s * 0.56) + 0.09 * Math.sin(p.s * 0.204)) * height;
    for (let j = 0; j < width; j++) {
      const [w, y] = cols[j],
        l = (w + (rnd() - 0.5) * 0.228) * scale;
      bank.p.push(p.x + l * p.rx, y * h * (0.88 + 0.21 * rnd()), p.z + l * p.rz);
      const shade = 0.885 + 0.13 * rnd();
      bank.col.push(shade, shade, shade);
      bank.uv.push(0, 0);
      if (j < width - 1) {
        const a = base + i * width + j,
          b = base + ((i + 1) % rows) * width + j;
        bank.idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    if (noise() < 0.56) {
      const amount = 1 + Math.floor(noise() * 5);
      for (let j = 0; j < amount; j++) {
        const w = noise() * 0.78 - 0.63,
          d = noise() * 1.27 - 0.63,
          r = 0.046 + noise() ** 2 * 0.151;
        loose.push([p.x + w * p.rx - d * p.rz, Math.max(0, w * 0.49) + 0.02, p.z + w * p.rz + d * p.rx, r]);
      }
    }
  }
  const pos = (i, j) => new T.Vector3().fromArray(bank.p, (base + ((i + rows) % rows) * width + j) * 3);
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < width; j++) {
      const v = pos(i + 1, j).sub(pos(i - 1, j)),
        u = pos(i, Math.min(width - 1, j + 1)).sub(pos(i, Math.max(0, j - 1)));
      const n = v.cross(u).normalize();
      if (n.y < 0) n.negate();
      bank.n.push(n.x, n.y, n.z);
    }
  for (const [x, y, z, r] of loose)
    bank.add(chunk, 0xfafcff, x, y, z, [0.37, noise() * 6.28, 0], new T.Vector3(1.2 * r, 0.66 * r, r));
  chunk.dispose();
}

import * as T from 'three';
import { Batch, matte } from './geometry.js';
import { random, mix } from './math.js';
import { WiperMotor, BLADES, PARK, PANE, STROKE, SWEEP, PIVOT_Y } from './wiper.js';
import { SCREEN, SIDE_GLASS } from './dimensions.js';
import { WEATHER } from './sky.js';

// RG stores the surface normal of each droplet, B the order in which it
// settles, A its coverage. Mipmaps keep individual beads from sparkling.
function water() {
  const w = 1024,
    h = 512,
    seed = random(8165);
  const rgba = new Uint8Array(w * h * 4);
  for (let n = 0; n < 3950; n++) {
    const x = seed() * w,
      y = seed() * h;
    const r = 0.54 + seed() ** 4 * (n < 326 ? 5.96 : 2.17);
    const stretch = 1 + seed() ** 3 * 0.85,
      threshold = seed();
    const left = Math.max(0, Math.floor(x - r - 1)),
      right = Math.min(w, Math.ceil(x + r + 1));
    const low = Math.max(0, Math.floor(y - r - 1)),
      high = Math.min(h, Math.ceil(y + stretch * r + 1));
    const skew = (seed() - 0.5) * 0.36;
    // A heavier bead leaves a thin irregular runnel above it. The trail
    // uses the same coverage channel as the bead, so the blade clears both.
    if (r > 3.2) {
      const height = 8 + seed() * 42;
      const width = r * 0.39;
      const tilt = (seed() - 0.5) * 0.12;
      for (let j = 0; j < height && Math.floor(y) + j < h; j++) {
        const cx = x + j * tilt + 0.44 * Math.sin(j * 0.23);
        const radius = width * (1 - j / height) + 0.46;
        for (let i = Math.max(0, Math.floor(cx - radius)); i < Math.min(w, cx + radius); i++) {
          const k = ((Math.floor(y) + j) * w + i) * 4;
          const side = Math.max(-1, Math.min(1, (i + 0.5 - cx) / radius));
          const strength = 131 * (1 - (0.8 * j) / height) * (1 - side * side);
          if (strength <= rgba[k + 3]) continue;
          rgba[k] = 128 + 112 * side;
          rgba[k + 1] = 144;
          rgba[k + 2] = 255 * threshold;
          rgba[k + 3] = strength;
        }
      }
    }
    for (let j = low; j < high; j++)
      for (let i = left; i < right; i++) {
        const v = (j + 0.5 - y) / (r * (j > y ? stretch : 1));
        const u = (i + 0.5 - x) / r + skew * v;
        const d = Math.hypot(u, v);
        if (d > 1 + 0.43 / r) continue;
        const alpha = Math.min(1, 0.52 + (1 - d) * r * 1.4);
        const k = (j * w + i) * 4;
        if (alpha * 255 <= rgba[k + 3]) continue;
        rgba[k] = Math.round(128 + (113 * u) / Math.max(1, d));
        rgba[k + 1] = Math.round(128 + (113 * v) / Math.max(1, d));
        rgba[k + 2] = Math.round(255 * threshold);
        rgba[k + 3] = Math.round(alpha * 255);
      }
  }
  const map = new T.DataTexture(rgba, w, h);
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.userData.shared = true;
  map.needsUpdate = true;
  return map;
}

const vertex = `
 varying vec2 panel;
 varying vec3 worldPoint;
 varying float front;
 void main(){
   worldPoint=(modelMatrix*vec4(position,1.)).xyz;
   panel=uv;front=color.r;
   gl_Position=projectionMatrix*viewMatrix*vec4(worldPoint,1.);
 }`;
const glass = `
 varying vec2 panel;
 varying vec3 worldPoint;
 varying float front;
 uniform sampler2D grain,heightMap,beads,sceneCopy;
 uniform vec4 motor;
 uniform vec3 sun,snowLight,lightColor;
 uniform vec3 lamps[3];
 uniform vec2 invBuffer;
 uniform float inside,lens,dusk;
 const float park=${PARK}, span=${SWEEP}, stroke=${STROKE};
 float arc(vec2 q,float x,float from,float to,out float ring,out float delay,out float streak){
   vec2 radial=q-vec2(x,${PIVOT_Y});
   float radius=length(radial);
   float ang=atan(radial.y,radial.x);
   float line=min(min(radius-from,to-radius),min(ang-park,park+span-ang)*radius);
   ring=1.-smoothstep(.0,.011,abs(line+.0035));
   float sector=clamp((ang-park)/span,0.,1.);
   float crossTime=acos(1.-2.*sector)*.15915494;
   delay=motor.y+stroke*crossTime;
   if(motor.x>=crossTime){
     delay=stroke*(motor.x-(motor.x>=1.-crossTime?1.-crossTime:crossTime));
   }
   float distanceAA=min(1.,.0024/max(fwidth(radius),.001));
   streak=distanceAA*(.51+.31*sin(radius*1382.)+.14*sin(radius*477.+1.8));
   return smoothstep(-.003,.003,line);
 }
 void main(){
    vec2 q=vec2((panel.x-.5)*1.5,panel.y*${PANE});
    vec3 V=normalize(worldPoint-cameraPosition);
    vec2 frostUV=q*vec2(.95,1.14);
    vec2 micro=texture2D(grain,frostUV*1.39).xy*2.-1.;
    float noise=texture2D(heightMap,frostUV*3.11+micro*.035).r;
    float clump=texture2D(heightMap,frostUV*.91).r;
    float fuzz=micro.y*.13+micro.x*.22+(noise-.46)*.8+(clump-.49)*.54;
    float distEdge=min(min(panel.y,1.-panel.y),min(panel.x,1.-panel.x)*1.5);
    float clean=0.,delay=9.,seam=0.,marks=0.;
    if(front>.5){
      distEdge=min(min(q.y,${PANE}-q.y),mix(${SCREEN.half},${SCREEN.upper},panel.y)-abs(q.x));
      float a,b,ta,tb,sa,sb;
      float left=arc(q,${BLADES[0].join(',')},a,ta,sa);
      float right=arc(q,${BLADES[1].join(',')},b,tb,sb);
      clean=max(left,right);
      seam=max(a*(1.-right),b*(1.-left));
      delay=min(mix(99.,ta,left),mix(99.,tb,right));
      marks=max(sa*left,sb*right);
    }
    float powder=texture2D(heightMap,q*vec2(5.2,6.8)).r;
    float edge=1.-smoothstep(.011,.073,distEdge+.06*fuzz+.027*(powder-.51));
    float settled=clamp((delay-.3)*(.037+.052*motor.z),0.,1.);
    float frost=(1.-clean)*(.037+.04*motor.z+smoothstep(.002,.39,fuzz)*.32);
    float ridge=seam*(.21+.21*noise)*(.51+fuzz+.53*powder);
    float scatter=clean*smoothstep(.115,.41,fuzz+.15*(powder-.46))*settled*.53;
    float snow=clamp(frost+edge*(.36+.58*noise)+ridge+scatter,0.,.98);
    // A defroster nozzle warms the front side panes. Frost collects
    // chiefly along their outer seal and above the lower weather strip.
    float corner=smoothstep(.319,.496,abs(panel.x-.5))*(1.-smoothstep(.04,.31,panel.y));
    float chilled=min(1.,.19+edge*.78+corner*.66);
    if(front<.5)snow=clamp(.003+.38*edge+.065*chilled*smoothstep(.12,.37,fuzz),0.,.94);
    // Accumulation is strongest at the parked blades and the window seals.
    snow=clamp(snow+max(.0,.108-panel.y)*(1.-clean)*(2.3+5.6*noise),0.,.99);
    vec4 drop=texture2D(beads,panel);
    float covered=drop.a*(1.-smoothstep(.0,.089,drop.b-settled*.87-.026));
    covered*=mix(1.,smoothstep(.046,.49,delay),clean);
    if(clean<.25)covered=drop.a;
    float pearl=(1.-clean)*smoothstep(.59,.72,powder+.21*fuzz);
    snow=clamp(snow+pearl*mix(.113*chilled,.26,front),.0,.97);
    covered=clamp(covered*1.36,0.,1.);
    vec2 normal=(drop.rg*2.-1.)*covered;
    float rim=smoothstep(.41,.94,length(normal));
    float direct=pow(max(.0,dot(V,sun)),26.);
    float glow=0.,point=0.,flare=0.;
    for(int i=0;i<3;i++){
       vec3 ray=lamps[i]-cameraPosition;
       float dist=max(.1,length(ray));
       vec3 direction=ray/dist;
       float t=dot(V,direction);
       float power=(1.-smoothstep(19.,86.,dist))*dusk;
       float facing=max(0.,t);
       glow+=power*pow(facing,42.);
       point+=power*pow(facing,1110.);
       float stripe=1./(1.+340.*abs(direction.y-V.y+.0012*fuzz));
       flare+=power*stripe*pow(facing,65.);
    }
    float shine=direct*.69+glow*1.37;
    vec3 warm=vec3(1.,.79,.51);
    vec3 ice=snowLight*(.72+.44*noise+.83*fuzz)+lightColor*direct*.32+warm*glow*.39;
    vec3 coating=vec3(.48,.63,.75)*(.47+.43*(1.-dusk))+.4*lightColor*direct+warm*glow*.21;
    float fresh=exp(-max(0.,delay)*4.6)*clean;
    float film=(.006+marks*.032)*(1.+shine)+(.024+.127*marks)*fresh;
    vec3 color=mix(coating,ice,snow/max(.001,snow+film));
    float opacity=clamp(snow+film,0.,.985);
    float fleck=pow(max(dot(normal,vec2(-.63,.76)),0.),2.);
    vec3 waterColor=mix(coating,vec3(.038,.07,.105),rim*.93)+vec3(.84,.94,1.)*fleck*(1.46+shine);
    float drops=covered*(.54+rim*.46);
    if(lens>.5&&covered>.01){
       vec2 uv=gl_FragCoord.xy*invBuffer;
       vec3 image=textureLod(sceneCopy,uv-normal*vec2(.007,.014),0.).rgb;
       waterColor=mix(image*(.84-.49*rim),waterColor,.41)+fleck*.87;
       drops=covered*.92;
    }
    color=mix(color,waterColor,drops);
    opacity=max(opacity,drops*.86);
    // Light catches the edge of a water drop, not the whole clear pane.
    float sparkle=covered*(.18+.82*rim)*(.37+1.55*shine);
    color+=warm*(point*.41+glow*.077+flare*.49+sparkle*.56)+shine*vec3(.13,.127,.12)*marks;
    // Scattered light through ice outside the sweep and freshly wiped arcs.
    color+=vec3(.69,.82,1.)*pearl*(.09+.24*shine);
    opacity+=clamp(shine*(.056+.051*fuzz)+point*.145+flare*.111,0.,.29);
    opacity+=clamp(sparkle*.32,0.,.36);
    if(inside<.5){
      color=mix(color,ice,.61);
      opacity=snow*mix(.46,.57,front)+min(.178,drops*mix(.117*chilled,.22,front));
    }
    gl_FragColor=vec4(max(color,vec3(0.)),clamp(opacity,0.,1.));
 }`;

// The local XY plane is the glass itself. Rotating an arm here gives the
// same curve as its shader mask, regardless of camera FOV or body roll.
function blade(glassPlane, [x, from, to]) {
  const pivot = new T.Group(),
    arm = new Batch(matte());
  pivot.position.set(x, PIVOT_Y, -0.008);
  const iron = 0x29323b,
    black = 0x080c14;
  arm.pipe([0, 0, 0], [0, 0, -0.024], 0.0125, iron, 14);
  arm.pipe([0, 0, -0.023], [0, 0, -0.028], 0.006, 0x78808a, 8);
  const mid = (from + to) / 2;
  arm.pipe([0, 0, -0.014], [mid * 0.76, 0.018, -0.025], 0.0055, iron, 7);
  arm.pipe([mid * 0.76, 0.018, -0.025], [mid, 0, -0.025], 0.0048, black, 6);
  arm.box(mid, 0, 0.001, to - from, 0.009, 0.01, black);
  for (const side of [-1, 1]) {
    arm.pipe([mid, 0, -0.023], [mid + side * 0.147, 0, -0.01], 0.0045, iron, 6);
    for (const d of [-1, 1])
      arm.pipe([mid + side * 0.147, 0, -0.01], [mid + side * 0.147 + d * 0.076, 0, -0.003], 0.003, black, 4);
    arm.box(mid + side * 0.13, 0, -0.016, 0.013, 0.011, 0.01, 0x404957);
  }
  arm.box(mid, 0, -0.024, 0.042, 0.016, 0.015, black);
  arm.finish(pivot);
  glassPlane.add(pivot);
  return pivot;
}
export function makeWindscreen(body, maps) {
  const plane = new T.Group();
  plane.position.set(0, SCREEN.y, SCREEN.z);
  plane.rotation.x = Math.atan2(SCREEN.run, SCREEN.rise);
  body.add(plane);
  const arms = BLADES.map((b) => blade(plane, b));
  const motor = new WiperMotor();
  maps.beads ??= water();
  const u = {
    motor: { value: new T.Vector4() },
    beads: { value: maps.beads },
    grain: { value: maps.normal },
    heightMap: { value: maps.disp },
    sun: maps.ice.sun,
    snowLight: { value: new T.Color() },
    lightColor: { value: new T.Color() },
    inside: { value: 0 },
    dusk: maps.ice.dusk,
    invBuffer: { value: new T.Vector2() },
    sceneCopy: { value: maps.glow },
    lens: { value: 0 },
    lamps: { value: [new T.Vector3(), new T.Vector3(), new T.Vector3()] },
  };
  const layer = new Batch(
    new T.ShaderMaterial({
      uniforms: u,
      vertexColors: true,
      vertexShader: vertex,
      fragmentShader: glass,
      side: T.DoubleSide,
      forceSinglePass: true,
      transparent: true,
      depthWrite: false,
    })
  );
  const pt = (x, t) => [x, SCREEN.y + SCREEN.rise * t + 0.002, SCREEN.z + SCREEN.run * t - 0.002];
  const uv = (x, v) => [0.5 + x / 1.5, v];
  layer.quad(pt(-SCREEN.half, 0), pt(SCREEN.half, 0), pt(SCREEN.upper, 1), pt(-SCREEN.upper, 1), 0xffffff, [
    uv(-SCREEN.half, 0),
    uv(SCREEN.half, 0),
    uv(SCREEN.upper, 1),
    uv(-SCREEN.upper, 1),
  ]);
  for (const sign of [-1, 1]) {
    const p = (h, z) => [(0.762 - (h - 0.89) * 0.213 + 0.0025) * sign, h, z];
    layer.face(
      SIDE_GLASS.map(([y, z]) => p(y, z)),
      0
    );
  }
  const pane = layer.finish(body, { renderOrder: 17 });
  pane.layers.set(0);
  let copy;
  const size = new T.Vector2();
  let high = false;
  pane.onBeforeRender = (renderer) => {
    u.lens.value = 0;
    if (!high || renderer.getRenderTarget()) return;
    renderer.getDrawingBufferSize(size);
    if (!copy || copy.image.width !== size.x || copy.image.height !== size.y) {
      copy?.dispose();
      copy = new T.FramebufferTexture(size.x, size.y);
      copy.magFilter = copy.minFilter = T.LinearFilter;
      u.invBuffer.value.set(1 / size.x, 1 / size.y);
      u.sceneCopy.value = copy;
    }
    renderer.copyFramebufferToTexture(copy);
    u.lens.value = 1;
  };
  let previousTheme;
  return {
    motor,
    linkage: plane,
    pane,
    dispose() {
      copy?.dispose();
    },
    update(dt, inside, world, state) {
      const wx = WEATHER[world.theme];
      const auto = world.opts.wipers !== false && !world.show;
      if (state.wipe !== undefined && !motor.override) motor.seek(state.wipe, state.wet);
      else motor.step(dt, auto, wx.flakes);
      for (const arm of arms) arm.rotation.z = motor.angle;
      u.motor.value.set(motor.phase, motor.age, wx.flakes, world.age);
      if (world.theme !== previousTheme) {
        previousTheme = world.theme;
        u.snowLight.value
          .set(wx.snow)
          .convertLinearToSRGB()
          .multiplyScalar(world.theme === 3 ? 1.27 : 0.99);
        u.lightColor.value.set(wx.sun).convertLinearToSRGB();
      }
      u.inside.value = +inside;
      high = inside && world.performance === 2;
      pane.visible = inside || (!world.show && world.performance > 0);
      if (inside) {
        const lights = world.closeLamps;
        for (let i = 0; i < 3; i++) {
          const pole = lights?.[i],
            v = u.lamps.value[i];
          if (pole) v.set(pole.x, pole.h, pole.z);
          else v.set(0, -300, 0);
        }
      }
    },
  };
}

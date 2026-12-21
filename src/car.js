import * as T from 'three';
import { Batch, matte, flat, canvasMap, sprite, plane, disposeGroup } from './geometry.js';
import { PAINT, cleanConfig, vehicleSpec } from './specs.js';
import { wheels } from './wheels.js';
import { shell, cabin, lamps } from './body.js';
import { decalAtlas } from './livery.js';
import { WB } from './physics.js';
import { clamp, smooth } from './math.js';

function reflections(env,color,reflectivity,shine,props={}) {
  const m=new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,
    envMap:env,combine:T.MixOperation,reflectivity,color,shininess:shine,specular:0x66737a,...props});
  // A clear coat becomes a mirror at grazing angles.
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <envmap_fragment>',
      T.ShaderChunk.envmap_fragment.replaceAll('reflectivity','(reflectivity+(1.0-reflectivity)*0.76*pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0),4.0))'));
  };
  return m;
}
export function contactTexture() {
  return canvasMap(256,512,g=>{
    // Distance falloff is identical on browsers without Canvas filter support.
    const pixels=g.createImageData(256,512);
    const buf=pixels.data;
    for(let y=0;y<512;y++)for(let x=0;x<256;x++){
      const i=4*(y*256+x);
      const dx=Math.abs(x-128),dy=Math.abs(y-256);
      const r=Math.hypot(Math.max(0,dx-56),Math.max(0,dy-181));
      const penumbra=1-smooth(6,68,r);
      const tyre=1-smooth(5,20,Math.hypot(dx-67,dy-116));
      buf[i]=buf[i+1]=buf[i+2]=255;
      buf[i+3]=Math.round(255*Math.max(tyre,penumbra));
    }
    g.putImageData(pixels,0,0);
  });
}

export function createVehicle(scene,config,maps,low=false) {
  const group=new T.Group(),chassis=new T.Group(),body=new T.Group();
  const cfg=cleanConfig(config), spec=vehicleSpec(cfg),color=PAINT[cfg.paint][1];
  const env=maps.env;
  const lampColor=cfg.lights===1?0xe0f7ff:0xffc87a;
  const b={
    paint:new Batch(reflections(env,color,.047,83)),
    trim:new Batch(matte()),
    metal:new Batch(reflections(env,0xffffff,.31,43)),
    glass:new Batch(reflections(env,0x19283b,.27,111,{transparent:true,opacity:.85,depthWrite:true})),
    decals:new Batch(matte({map:decalAtlas(cfg,low),alphaTest:.46,polygonOffset:true,polygonOffsetFactor:-.3,polygonOffsetUnits:-1})),
    emissive:new Batch(flat()),brakes:new Batch(flat({color:0xd62012})),reversing:new Batch(flat({color:0xbfc5c8})),
    classic:cfg.model===1,wagon:cfg.model===2,low,cfg
  };
  group.add(chassis);chassis.add(body);scene.add(group);
  chassis.position.z=1.128-WB*(1-spec.front);
  shell(b);cabin(b);lamps(b);
  for(const batch of Object.values(b)) if(batch instanceof Batch) batch.finish(body);
  const wheelState=wheels(chassis,cfg,1.128,1.296,b.trim.mat,low);
  const shadow=plane(chassis,maps.contact,2.91,5.37,.016,.92,0x111727);
  shadow.position.z=.099;shadow.renderOrder=1;
  const trail=plane(chassis,maps.contact,3.2,5.83,.012,.35,0x1c2b42);
  trail.position.z=.11;
  const bulbs=[],rearGlows=[];
  for(const s of [-1,1]){
    const x=(b.classic?.681:.55)*s;
    const light=sprite(body,maps.glow,[x,.65,-2.02],1.03,lampColor,.62);
    const streak=sprite(body,maps.glow,[x,.655,-2.03],1.38,0xffefc5,.46);
    streak.scale.y=.145;bulbs.push(light,streak);
    rearGlows.push(sprite(body,maps.glow,[s*(b.wagon?.69:.58),.587,2.222],.83,0xff3314,.27));
  }
  for(const s of [-1,1])for(const z of [-1.128,1.296]) {
    const footprint=plane(chassis,maps.contact,.61,.52,.021,.98,0x030510);
    footprint.position.set(.769*s,.021,z);footprint.renderOrder=2;
  }
  group.name='ВАЗ-'+spec.id;
  const between=new T.Vector3();
  const car={
    group,body,cfg,shadow,trail,bulbs,rearGlows,
    update(s,camera,sun){
      group.position.set(s.x,0,s.z);group.rotation.y=-s.yaw;
      body.rotation.set(s.pitch,0,s.roll);
      body.position.y=-cfg.springs*.009;
      wheelState(s);
      between.copy(camera.position).sub(group.position).normalize();
      const c=Math.cos(s.yaw),a=Math.sin(s.yaw),view=between.x*a-between.z*c;
      const braking=Math.max(s.brake,s.hand);
      b.brakes.mat.color.set(braking>.19?0xff4931:0xdc160d);
      b.reversing.mat.color.set(s.gear<0?0xfff9db:0x8b9a9f);
      for(const l of bulbs)l.material.opacity=.56*clamp(view*1.7);
      for(const l of rearGlows)l.material.opacity=(.23+.59*braking)*clamp(-view*2);
      const x=sun.x*c+sun.z*a,z=-sun.x*a+sun.z*c;
      trail.position.x=-x*.51;trail.position.z=.09-z*.51;
      trail.scale.x=1+.25*Math.abs(x);trail.scale.y=1+.15*Math.abs(z);
    },
    dispose(){disposeGroup(group)}
  };
  return car;
}

export const parked={x:0,z:0,yaw:0,roll:0,pitch:0,steerL:-.27,steerR:-.25,
  frontSpin:0,rearSpin:0,brake:0,hand:0,gear:1,speed:0,spin:0,beta:0};

import * as T from 'three';
import { Batch } from './geometry.js';
import { TAU } from './math.js';

const rims=[0xf5f5ec,0x44484b,0xda9247,0xced4dc];
export function wheelGeo(style,mat,low) {
  const w=new Batch(mat);
  const sides=low?20:36;
  const tire=0x1a1d22, rim=rims[style], shadow=0x191e26, alloy=0x9eabb1;
  const axis=[1,0,0];
  // Model the wheel about X. The wheel face is always +X before mirroring.
  const disk=(x0,x1,r,color,r2=r,n=sides,open=false)=>w.pipe([x0,0,0],[x1,0,0],r,color,n,r2,open);
  disk(-.105,-.081,.27,tire,.298,sides,true);
  disk(-.081,.075,.298,0x262c31,.298,sides,true);
  disk(.075,.106,.298,tire,.273,sides,true);
  disk(.106,.111,.273,0x202329,.239,sides,true);
  disk(.111,.105,.239,tire,.195,sides,true);
  disk(-.105,-.104,.27,tire);
  disk(-.07,.101,.198,shadow,.198,sides,true);
  disk(-.07,-.052,.198,shadow);
  disk(.008,.022,.145,0x66686b);
  disk(.022,.046,.085,0x393d42);
  disk(.046,.084,.058,rim);
  disk(.084,.094,.027,shadow);
  disk(.052,.104,.187,rim,.196,sides,true);
  w.ring([.105,0,0],axis,.197,.009,rim,sides,5);
  if(!low){
    w.ring([.11,0,0],axis,.214,.0025,0x3c4347,sides,4);
    w.ring([.109,0,0],axis,.255,.002,0x373b40,sides,4);
    w.ring([.027,0,0],axis,.133,.003,alloy,sides,4);
    for(let i=0;i<42;i++){
      const a=TAU*i/42,y=Math.cos(a),z=Math.sin(a);
      w.box(0,y*.297,z*.297,.164,.004,.015,0x11151a,[a,(i%2?.29:-.29),0]);
      w.box(.085,y*.295,z*.295,.038,.006,.021,0x12161a,[a,0,-.72]);
    }
  }
  const cnt=[10,6,8,18][style], width=[.032,.045,.037,.023][style];
  for(let i=0;i<cnt;i++){
    const a=i*TAU/cnt;
    const p=(x,r,d)=>[x,r*Math.cos(a)-d*Math.sin(a),r*Math.sin(a)+d*Math.cos(a)];
    const twist=style===3?.028:0;
    const v=[p(.083,.049,-width*.5),p(.106,.188,twist-width*.44),p(.106,.188,twist+width*.44),p(.083,.049,width*.5)];
    w.face(v,rim);
    for(const j of [1,-1])w.quad(p(.06,.049,j*width*.5),p(.082,.188,twist+j*width*.44),
      p(.106,.188,twist+j*width*.44),p(.083,.049,j*width*.5),rim);
    if(style===0 && !low)w.quad(p(.09,.085,-.004),p(.104,.172,-.004),p(.104,.172,.004),p(.09,.085,.004),0xa0a5a3);
  }
  for(let i=0;i<4;i++){
    const a=i*TAU/4+.76,y=.043*Math.cos(a),z=.043*Math.sin(a);
    w.pipe([.082,y,z],[.092,y,z],.009,shadow,6);
  }
  return w.make();
}
export function wheels(parent,cfg,a,b,mat,low) {
  const geo=wheelGeo(cfg.wheels,mat,low);
  const nodes=[];
  for(const [i,z] of [-a,b].entries())for(let side of [-1,1]){
    const pivot=new T.Group();
    pivot.position.set(side*(i?.755:.762),.299,z);
    const w=new T.Mesh(geo,mat);
    w.scale.x=side;
    pivot.add(w);parent.add(pivot);
    nodes.push({pivot,w,front:i===0,side});
  }
  return state=>{
    for(const {pivot,w,front,side} of nodes) {
      pivot.rotation.set(0,front?-(side<0?state.steerL:state.steerR):0,
        (front?.066:.014)*side,'YXZ');
      w.rotation.x=front?state.frontSpin:state.rearSpin;
    }
  };
}

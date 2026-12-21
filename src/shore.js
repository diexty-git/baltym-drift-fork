import * as T from 'three';
import { random,TAU,clamp,mix } from './math.js';
import { Batch,canvasMap,matte,flat } from './geometry.js';

// Small atlas of frost-laden spruces and bare birches. Each tree is a different
// branching pattern. All distant trees share one batch and one texture.
export function forestMap() {
  const rnd=random(7866);
  const map=canvasMap(1536,768,(g)=>{
    g.lineCap='round';
    const line=(x,y,u,v,size,c)=>{
      g.lineWidth=size;g.strokeStyle=c;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
    };
    for(let type=0;type<6;type++){
      g.save();g.translate(type*256,0);
      g.beginPath();g.rect(3,0,250,768);g.clip();
      if(type<4) {
        const greens=['#172f39','#1e4145','#1b3540','#243b44'];
        const snow=['#819aac','#b5c6d7','#e0edf2','#eaf5f7'];
        const frost=[.93,.7,.3,.96][type];
        const shape=[.77,1,.81,.99][type];
        line(128,27,128,747,7,'#4f4845');
        line(125,27,125,747,1.5,'#d4dcdf');
        for(let j=0;j<81;j++){
          const y=(type===2?583:697)-j*(type===2?6.86:8.3);
          const x=128+3*Math.sin(j/16);
          const br=(y/692)**.77;
          for(let side of [-1,1]){
            const reach=(.31+.68*rnd())*br*122*shape;
            const drop=(.25+rnd()*.41)*reach+8;
            line(x,y,x+reach*side,y+drop,2+br*4,greens[type]);
            const lit=rnd()<frost;
            for(let i=0;i<27;i++){
              const t=i/27,u=x+reach*t*side,v=y+drop*t+Math.sin(t*3.14)*11;
              const size=5+rnd()*19*(1.25-t*.75)*Math.min(1,br+.35);
              const b=side*(1+rnd()*13);
              line(u,v-5,u+b,v+size,2+rnd()*5,greens[Math.floor(rnd()*4)]);
              if(lit||rnd()<.4){
                const snowLine=3+rnd()*4;
                line(u-1,v-3,u+b,v-3+size*.56,snowLine,snow[0]);
                line(u-2,v-6,u+b,v-7+size*.55,snowLine*.83,snow[lit?1+Math.floor(rnd()*3):1]);
              }
            }
          }
        }
        line(128,8,128,72,4,'#839499');
        line(126,8,126,72,2,'#effaff');
      }else{
        const branch=(x,y,a,len,d)=>{
          const u=x+Math.sin(a)*len,v=y-Math.cos(a)*len;
          line(x,y,u,v,Math.max(.93,d*1.28),d<3?'#475963':'#494746');
          if(d>1)line(x-1,y-2,u-1,v-1,d*.84,'#d7e1e8');
          if(d>0) {
            branch(u,v,a+(rnd()-.5)*.72,len*.82,d-1);
            branch(u,v,a+(rnd()-.5)*1.33,len*.74,d-1);
          }
        };
        for(let i=0;i<3;i++){
          const x=48+i*77,y=740,len=323+rnd()*213;
          const dx=(rnd()-.5)*44;
          line(x,y,x+dx,y-len,7,'#374650');
          line(x-2,y,x+dx-2,y-len,4,'#c7d4de');
          for(let j=0;j<21;j++){
            const p=.39+(.59*j/20);
            branch(x+dx*p,y-len*p,(j%2?1:-1)*(.18+rnd()*.89),27+rnd()*25,4);
          }
        }
      }
      g.restore();
    }
  });
  map.userData.shared=true;
  return map;
}
export function buildShore(maps,theme=0) {
  const root=new T.Group();
  const rnd=random(320+theme);
  maps.forest??=forestMap();
  const forest=new Batch(flat({map:maps.forest,alphaTest:.38,alphaToCoverage:true}));
  const terrain=new Batch(matte());
  const buildings=new Batch(matte()), lamps=new Batch(flat());
  const snow=0xd0ddeb;
  const towerColor=0x524048;
  const base=(a)=>247+18*Math.sin(a*6)+22*Math.sin(a*4-4);
  function rise(a,layer){
    return layer===0?0:layer===1?1.23:layer===2?5+3.4*Math.sin(3*a)+2*Math.sin(7*a):
      17+12*Math.sin(3*a+.92)+6*Math.cos(a*12)+3*Math.sin(a*19.1);
  }
  for(let layer=0;layer<4;layer++) {
    const num=[535,554,697,981][layer],r=[0,12,50,113][layer];
    for(let i=0;i<num;i++) {
      const a=TAU*(i+rnd()*.8)/num;
      const d=base(a)+rnd()*16+r;
      let y=rise(a,layer)-1.2;
      const type=Math.floor(rnd()*6);
      const h=(.5+.5*rnd())*(type>3?16:23)*(1+Math.sin(17*a)*.23);
      const w=h*(.151+.115*rnd());
      const x=Math.cos(a)*d,z=Math.sin(a)*d,ax=Math.sin(a)*w,az=-Math.cos(a)*w;
      const u0=(type+.003)/6,u1=(type+.997)/6;
      const c=new T.Color().setScalar(.55+rnd()*.43).multiplyScalar(theme===3?.34:1);
      const dark=c.clone().multiplyScalar(.58);
      forest.quad([x-ax,y,z-az],[x+ax,y,z+az],[x+ax,y+h,z+az],[x-ax,y+h,z-az],
        [dark,dark,c,c],[[u0,0],[u1,0],[u1,1],[u0,1]]);
    }
    const point=(i,level)=>{
      const a=TAU*i/188;
      const d=base(a)+r+(level?14:-19);
      return [Math.cos(a)*d,level?rise(a,layer)+1.6:-.32,Math.sin(a)*d];
    };
    for(let i=0;i<188;i++){
      terrain.quad(point(i,0),point(i+1,0),point(i+1,1),point(i,1),layer===0?snow:0x7a909f);
    }
  }
  for(let i=0;i<47;i++){
    const a=TAU*i/47+(rnd()-.5)*.093,d=base(a)-6-rnd()*16;
    if([0,3,4,5,8].includes(i%9))continue;
    const x=d*Math.cos(a),z=d*Math.sin(a),w=5+rnd()*6,l=6+rnd()*7,h=2.6+rnd()*2.5;
    const timber=[0x704539,0x895841,0x526873,0x553431,0x39414b][i%5];
    buildings.box(x,h*.48,z,w,h,l,timber);
    for(let side of [-1,1]){
      buildings.box(x+w*.26*side,h+w*.12,z,w*.66,.31,l+1,snow,[0,0,-side*.48]);
      buildings.tri([x-w*.49,h-.15,z+l*.5*side],[x+w*.49,h-.15,z+l*.5*side],[x,h+w*.24,z+l*.5*side],timber);
      for(let j=-1;j<=1;j++){
        const color=rnd()<.7?0xffbf63:0x29394a;
        lamps.box(x+j*w*.31,h*.61,z+side*(l*.5+.023),1.26,1.51,.08,color);
        lamps.box(x+side*(w*.5+.023),h*.61,z+j*l*.31,.08,1.5,1.79,color);
      }
    }
    if(i%3===1)buildings.box(x+w*.18,h+w*.224,z-.81,.62,w*.31,.84,0x674942);
    if(i%5===2)buildings.box(x*.961,.34,z*.963,8,.31,10,0x8a8175);
  }
  // A red-and-white radio mast makes orientation legible across the lake.
  for(let a of [-1.37,1.24]){
    const x=228*Math.cos(a),z=228*Math.sin(a);
    for(let i=0;i<9;i++){
      const col=i%2?0xf4e5e1:0xd23c29;
      buildings.pipe([x,i*5,z],[x,i*5+5,z],.79-i*.065,col,6,.72-i*.065);
    }
    lamps.box(x,45,z,.61,.59,.65,0xff3830);
    for(let dir of [-1,1])buildings.pipe([x,35,z],[x+34*dir,.1,z+12*dir],.04,towerColor,3);
  }
  terrain.finish(root);forest.finish(root);buildings.finish(root);lamps.finish(root);
  return root;
}

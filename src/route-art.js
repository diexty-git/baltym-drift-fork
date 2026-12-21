import * as T from 'three';
import { Batch,canvasMap,matte,flat } from './geometry.js';
import { random,TAU,clamp } from './math.js';
import { logo } from './livery.js';
import { WEATHER } from './sky.js';

const navy=0x142033,dark=0x263241,red=0xfa3d17,snow=0xe2ebf1,black=0x161d24,amber=0xfaa333;
function word(g,txt,x,y,size,w,c='#f8fafc'){
  g.font=size+'px "Russo One", sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillStyle=c;
  g.save();g.translate(x,y);g.transform(1,0,-.16,1,0,0);g.fillText(txt,0,0,w);g.restore();
}
function flagTexture(){
  return canvasMap(1024,512,g=>{
    for(let j=0;j<2;j++){
      g.save();g.translate(0,j*256);
      g.fillStyle=j?'#ff451a':'#142033';g.fillRect(0,0,1024,256);
      g.fillStyle=j?'#cb230a':'#293649';
      for(let i=0;i<4;i++){
        g.beginPath();g.moveTo(45*i,256);g.lineTo(124+45*i,0);g.lineTo(155+45*i,0);g.lineTo(30+45*i,256);g.fill();
      }
      word(g,j?'ДРИФТ':'БАЛТЫМ',601,139,182,747);
      g.restore();
    }
  });
}
function gateTexture() {
  return canvasMap(2048,256,g=>{
    g.fillStyle='#111d2e';g.fillRect(0,0,2048,256);
    g.fillStyle='#ff491e';g.fillRect(0,232,2048,24);
    for(let j=0;j<6;j++)for(let i=0;i<7;i++){
      g.fillStyle=(i+j)%2?'#fffdf5':'#111d2e';
      for(const x of [0,1775])g.fillRect(x+i*39,j*39,39,39);
    }
    logo(g,362,63,2.38,'#ff4514');
    word(g,'БАЛТЫМ',944,134,171,589);
    word(g,'ДРИФТ',1482,134,173,454,'#ff5125');
  });
}
function setup(maps,theme) {
  maps.flags??=flagTexture();maps.flags.userData.shared=true;
  maps.gate??=gateTexture();maps.gate.userData.shared=true;
  const root=new T.Group();
  const plain=new Batch(matte()),lit=new Batch(flat()),flags=new Batch(matte({map:maps.flags})),
    banner=new Batch(matte({map:maps.gate})),hills=new Batch(matte());
  const shadows=new Batch(flat({transparent:true,opacity:.27,depthWrite:false,map:maps.contact}));
  const wx=WEATHER[theme],night=theme===3;
  function shade(x,z,w,l,y=.009) {
    const a=w*.5,b=l*.5;
    shadows.quad([x-a,y,z-b],[x+a,y,z-b],[x+a,y,z+b],[x-a,y,z+b],0x36475b);
  }
  function cone(x,z,k=1){
    plain.box(x,.045*k,z,k*.35,.067*k,k*.35,black);
    for(let i=0;i<3;i++){
      plain.pipe([x,(.068+.141*i)*k,z],[x,(.209+.141*i)*k,z],(.144-i*.04)*k,i===1?0xfffdfa:red,7,(.104-i*.04)*k);
    }
    shade(x,z,1*k,.75*k);
  }
  function tires(x,z,k=1) {
    for(let i=0;i<3;i++) {
      const r=k*(.346-.009*i);
      const x0=x+Math.sin(i*6)*.1;
      plain.pipe([x0,k*(i*.193),z],[x0,k*(i*.193+.18),z],r,i===1?0x382d2c:0x212730,12);
      plain.pipe([x0,k*(i*.193+.18),z],[x0,k*(i*.193+.193),z],r*.91,i===2?snow:0x14171d,12);
    }
    plain.pipe([x,.58*k,z],[x,.586*k,z],.182*k,black,12);
    shade(x,z,1.72*k,1.42*k);
  }
  function stake(x,z,h=1,c=red) {
    plain.box(x,h*.5,z,.055,h,.055,0x596474);
    lit.box(x,h*.84,z,.092,h*.32,.093,c);
    lit.box(x,h*.827,z,.094,h*.056,.095,0xffffed);
  }
  function flag(x,z,angle,k=1,style=1){
    plain.pipe([x,.05,z],[x,4.51*k,z],.031*k,dark,6);
    const f=(u,v)=>{
      const l=k*(u*.879+Math.sin(v*4.91+.39)*v*.094);
      return [x+l*Math.cos(angle)+u*.09*Math.sin(v*8.),(.77+3.7*v-u*u*.245*v)*k,z+l*Math.sin(angle)+Math.cos(v*4.43)*u*k*.13];
    };
    const uv=(u,v)=>[v*.992+.004,1-(style+u*.98+.01)*.5];
    for(let i=0;i<8;i++){
      const a=i/8,b=(i+1)/8;
      flags.quad(f(0,a),f(1,a),f(1,b),f(0,b),0xffffff,[uv(0,a),uv(1,a),uv(1,b),uv(0,b)]);
    }
    shade(x,z,1.44,.88);
  }
  function lamp(x,z,h=7.8){
    plain.pipe([x,0,z],[x,h,z],.088,dark,7,.045);
    plain.box(x,h,z,1.64,.45,.32,black);
    for(const a of [-1,1]){
      lit.box(x+a*.38,h,z,.699,.326,.341,night?0xfff8d1:0xffe0a2);
      plain.pipe([x,h-.83,z],[x+a*.62,h,z],.026,dark,5);
    }
    plain.box(x,.6,z,.47,1.2,.47,red);
    plain.box(x,1.025,z,.48,.106,.48,0xfefefe);
  }
  const finish=()=>{
    for(const b of [plain,lit,flags,banner,hills])b.finish(root);
    shadows.finish(root,{renderOrder:1});
    return root;
  };
  return {root,plain,lit,flags,banner,shade,cone,flag,tires,stake,lamp,hills,finish,wx};
}

function drift(bank,points,rnd,height=1,scale=1) {
  // The crest follows the outside edge with variable compaction and wind ripples.
  const cols=[[-.32,-.09],[.02,.042],[.37,.41],[.91,.65],[1.47,.55],[2.33,.27],[3.32,.13],[4.95,-.1]];
  let last;
  const c1=new T.Color(0xa0b5d0),c2=new T.Color(0xdce8ed);
  for(const p of points){
    const h=(.64+rnd()*.52+.24*Math.sin(p.s*.52))*height;
    const row=cols.map(([w,y],i)=>{
      const l=(w+(rnd()-.5)*.17)*scale;
      return [p.x+l*p.rx,y*h*(.88+.21*rnd()),p.z+l*p.rz];
    });
    if(last)for(let k=0;k<cols.length-1;k++){
      const intensity=(.33+.62*rnd())*(k<2?.62:1);
      const shade=c1.clone().lerp(c2,intensity);
      bank.quad(last[k],row[k],row[k+1],last[k+1],shade);
    }
    last=row;
  }
}

export function course(t,maps){
  const art=setup(maps,t.theme);
  const {plain,lit,banner,shade,cone,flag,stake,tires,lamp,hills}=art;
  const rand=random(136+t.id);
  const at=(s,side,d=0)=>t.at(s,side*(t.half+d));
  for(let side of [-1,1]){
    const row=[];
    for(let i=0;i<=t.n;i++){
      const s=i*t.ds,p=at(s,side);
      row.push({...p,rx:side*Math.cos(p.yaw),rz:side*Math.sin(p.yaw),s});
    }
    drift(hills,row,rand,1.1);
    for(let i=0;i<Math.ceil(t.length/10);i++){
      const s=i*t.length/Math.ceil(t.length/10);
      if(s<6||s>t.length-5)continue;
      const p=at(s,side,.22);
      if(i%4===1)cone(p.x,p.z,1.22);
      else stake(p.x,p.z,1.24,side<0?0xff4818:0x2377be);
    }
    for(let i=0;i<t.gates;i++){
      const s=i*t.spacing;
      if(i>0){
        const p=at(s,side,.6);
        flag(p.x,p.z,p.yaw+(side===1?0:Math.PI),.775,(i+1)%2);
      }
      if(i%2===0||t.theme===3){
        const a=at(s-6,side,3);
        lamp(a.x,a.z,6.86+rand()*2.4);
      }
    }
  }
  // Flags and striped snow poles mark the clipping zone. Chevrons face entry.
  for(const cp of t.clips){
    const side=cp.side,s=cp.s;
    for(let i=-3;i<=3;i++){
      const a=at(s+i*2,side,-.29);
      stake(a.x,a.z,1.23,0xffb21a);
      if(i<3){
        const b=at(s+(i+1)*2,side,-.29);
        lit.quad([a.x,.23,a.z],[b.x,.23,b.z],[b.x,.45,b.z],[a.x,.45,a.z],i%2?0xff7821:0xffce4c);
      }
    }
    for(let j=-1;j<=1;j++){
      const p=at(s+j*4.1,side,1);
      const angle=p.yaw+side*1.04;
      const point=(x,y,d=.03)=>[p.x+Math.cos(angle)*x-d*Math.sin(angle),y,p.z+Math.sin(angle)*x+Math.cos(angle)*d];
      plain.box(p.x,.8,p.z,.085,1.65,.081,navy);
      plain.quad(point(-1.55,.92,0),point(1.55,.92,0),point(1.55,2.32,0),point(-1.55,2.32,0),navy);
      for(let i=-1;i<=1;i++){
        const a=(x,y)=>point(i*.97-x*side,y);
        lit.quad(a(-.43,1.06),a(-.04,1.06),a(.45,1.62),a(.06,1.62),0xff6124);
        lit.quad(a(-.43,2.18),a(-.04,2.18),a(.45,1.62),a(.06,1.62),0xff6124);
      }
    }
  }
  // Starting gantry. Clear opening exceeds the usable route width.
  const gate=t.at(0),x=gate.x,z=gate.z,r=t.half+.6;
  const v=(d,y,along=0)=>[x+Math.cos(gate.yaw)*d+Math.sin(gate.yaw)*along,y,z+Math.sin(gate.yaw)*d-Math.cos(gate.yaw)*along];
  for(let side of [-1,1]){
    const p=v(side*r,0);
    plain.box(p[0],2.955,p[2],.72,5.91,.79,navy);
    plain.box(p[0],1.125,p[2],.87,2.25,.91,red);
    plain.box(p[0],2.024,p[2],.88,.123,.94,snow);
    for(let i=0;i<4;i++){
      const p=at(-4.8-i*4.63,side,1.02);
      flag(p.x,p.z,p.yaw+Math.PI*(side<0?1:0),1.05,i%2);
      const q=at(4+i*4,side,-.46);cone(q.x,q.z,1.2);
    }
    const q=at(-2,side,-.14);tires(q.x,q.z,1.28);
  }
  plain.box(x,5.915,z,2*r+.72,1.52,.74,navy,[0,-gate.yaw,0]);
  for(let side of [-1,1]){
    const p=(d,h)=>v(d,h,-.398*side);
    banner.quad(p(-6*side,5.18),p(6*side,5.18),p(6*side,6.642),p(-6*side,6.642),0xffffff);
    for(const d of [-1,1]){
      for(let i=0;i<3;i++){
        const q=p(d*(6.56+i*.63),5.946);
        lit.box(...q,.31,.314,.04,0x75e797);
      }
    }
  }
  const count=Math.ceil(t.width/.58);
  for(let i=0;i<count;i++)for(let j=0;j<2;j++){
    const a=(i/count-.5)*t.width,b=((i+1)/count-.5)*t.width;
    const p=(d,k)=>v(d,.014,k*.56);
    plain.quad(p(a,j),p(b,j),p(b,j+1),p(a,j+1),(i+j)%2?0xd5dfe8:0x334458);
  }
  return art.finish();
}

export function paddock(maps){
  const art=setup(maps,0);
  const {plain,lit,cone,tires,flag,stake,lamp,hills}=art, rnd=random(17);
  // An open oval practice pad with the lake and birch forest beyond.
  const row=[];
  for(let j=0;j<=246;j++){
    const a=TAU*j/246,r=22+6*Math.cos(4*a-.8)+5*Math.cos(a);
    row.push({s:j,rx:Math.cos(a),rz:Math.sin(a),x:r*Math.cos(a),z:r*Math.sin(a)});
  }
  drift(hills,row,rnd,1.08,1.18);
  for(const [j,idx] of [8,10,12,22,27,30,38,40,43,46,49,51,54,57,60,65,69,71,74,77,81,83,87,100,124,145,151,155,160,176,179,182,189,197,209,221,225,231,235].entries()){
    const p=row[idx],x=p.x-p.rx*1.64,z=p.z-p.rz*1.64;
    if([30,40,43].includes(idx))continue;
    if(j%7===0)tires(x,z,1.35);
    else if(j%4===1)flag(x,z,2.68,1.05,j%3===0?0:1);
    else cone(x,z,1.28);
  }
  for(let i=0;i<2;i++) {
    flag(18+i*2.71,6.2+i*2.75,2.78,.94-i*.12,1-i%2);
    flag(-1.3-i*2.5,12.7+i*1.06,2.38,1-i*.06,1-i%2);
  }
  lamp(22,1,7.8);lamp(-11.4,12,7.1);
  for(let d of [-1,1]){
    for(let i=0;i<8;i++){
      const x=d*(11.8-.81*i),z=-6.6+i*.89;
      cone(x,z,.91+rnd()*.19);
    }
  }
  return art.finish();
}

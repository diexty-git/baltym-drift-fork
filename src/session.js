import { DEG, clamp, mod, smooth, wrap } from './math.js';
import { Car, STEP } from './physics.js';

// Contact with snow banks is physical. Other drivers run as ghosts to avoid
// displacing a car based on a delayed network packet.
export class Run {
  constructor(track,config={},slot=0,mode='solo'){
    this.track=track;
    this.mode=mode;
    this.car=new Car(config);
    this.slot=slot;
    const s=-11+(mode==='pair'?-6:mode==='online'?-5*Math.floor(slot/2):0);
    const x=mode==='online'?(slot%2?1.75:-1.75):0;
    this.car.reset(track.at(s,x));
    this.near=track.nearest(this.car.x,this.car.z);
    this.distance=s; this.bestProgress=0; this.check=0;
    this.score=0;this.pending=0;this.combo=1;this.idle=0;this.chain=0;
    this.angle=0;this.maxAngle=0;this.topSpeed=0;
    this.driftTime=0;this.pairTime=0;this.bestChain=0;this.transitions=0;
    this.direction=0;this.onEdge=false;this.wrong=false;this.pair=0;
    this.clips=new Set();this.done=false;this.started=false;
    this.time=0;this.toasts=[];this.resetCount=0;
    this.crashed=false;this.lastCrash=-10;
  }
  get fraction(){return clamp(this.bestProgress/this.track.length)}
  get total(){return Math.floor(this.score+this.pending)}
  get stars(){return this.track.goals.filter(g=>this.total>=g).length}
  get reward(){return Math.floor(this.score/10)+(this.done?350+this.stars*100:0)}
  toast(label,kind='info',seconds=1.35) {this.toasts=[{label,kind,until:this.time+seconds}]}
  bank(keep=1,silent=false){
    const add=Math.floor(this.pending*keep);
    if(add>25 && !silent)this.toast('Серия  +'+add,'good');
    this.score+=add;
    this.bestChain=Math.max(this.bestChain,add);
    this.pending=0;this.combo=1;this.chain=0;this.direction=0;this.idle=0;
  }
  recover(){
    if(this.done)return;
    this.bank(.5,true);
    this.resetCount++;
    this.distance=Math.max(0,this.bestProgress-3);
    this.car.reset(this.track.at(this.distance),3);
    this.near=this.track.nearest(this.car.x,this.car.z);
    this.wrong=false;this.crashed=false;
    if(this.started)this.time+=2;
    this.toast('Возврат на трассу','info');
  }
  step(input,assist=2,rivals=[],dt=STEP) {
    if(this.done)return;
    if(!this.started && (input.gas>0 || input.brake>0))this.started=true;
    if(!this.started)return;
    const c=this.car,t=this.track;
    this.time+=dt;
    if(this.toasts[0]?.until<this.time)this.toasts.shift();
    c.step(input,dt,assist,Math.max(0,Math.abs(this.near.offset)+1.15-t.half));
    const n=t.nearest(c.x,c.z,this.near.index);
    const hit=c.bank(n,t.half,dt), delta=t.delta(n.s,this.near.s);
    this.near=n;
    if(Math.abs(delta)<1.3)this.distance+=delta;
    const previous=this.bestProgress;
    this.bestProgress=Math.max(previous,this.distance);
    const forward=c.vx*n.rz-c.vz*n.rx;
    this.wrong=forward < -2.5;
    this.onEdge=hit>0;
    this.angle=Math.abs(c.beta)/DEG;
    this.topSpeed=Math.max(this.topSpeed,c.speed);
    const spinout=this.angle>80||c.u<-1;
    if((hit>.25||spinout)&&!this.crashed && this.time-this.lastCrash>.85){
      if(this.pending>20)this.toast(spinout?'Разворот':'Касание сугроба','bad');
      this.bank(.45,true); this.lastCrash=this.time;
    }
    this.crashed=hit>.25||spinout;
    // Credit only new, forward progress. Reversing and donuts cannot farm a lap.
    const advance=clamp(this.bestProgress-previous,0,c.speed*dt*1.6);
    this.drifting=this.angle>8.5&&this.angle<78&&c.u>1.8&&c.speed>4.6&&advance>.001&&!this.onEdge&&forward>1.8;
    this.pair=0;
    if(this.drifting){
      for(const o of rivals){
        const gap=Math.hypot(c.x-o.x,c.z-o.z);
        if(gap>2 && gap<16 && Math.abs(wrap(o.yaw-c.yaw))<.63 && Math.abs(o.beta)>7*DEG && o.beta*c.beta>0 && o.speed>4) {
          this.pair=Math.max(this.pair,1-smooth(4,16,gap));
        }
      }
      if(this.pair>0)this.pairTime+=dt;
      this.driftTime+=dt;this.chain+=dt;
      const dir=Math.sign(c.beta);
      if(this.direction && dir!==this.direction && this.chain>.6){
        this.transitions++;this.pending+=90*this.combo;
        this.toast('Перекладка  +'+Math.floor(90*this.combo),'good');
      }
      this.direction=dir;
      this.maxAngle=Math.max(this.maxAngle,this.angle);
      this.idle=0;
      this.combo=1+Math.min(4,Math.floor(this.chain/2.3))*.5;
      const factor=(.38+Math.min(this.angle,58)/36)*(.52+Math.min(c.speed,28)/27);
      this.pending+=advance*6.9*factor*this.combo*(1+this.pair);
      for(const clip of t.clips){
        if(Math.abs(n.s-clip.s)<6 && n.offset*clip.side>t.half-4.9 && !this.clips.has(clip)){
          this.clips.add(clip);this.pending+=250;
          this.toast('Клиппинг  +250','good');
        }
      }
    }else if(this.pending>0){
      this.idle+=dt;
      if(this.idle>1.65)this.bank();
    }
    if(this.distance>=(this.check+1)*t.spacing-.03 && this.check<t.gates && forward>0){
      this.check++;
      if(this.check===t.gates){
        this.done=true;this.bank(1,true);this.toasts=[];
      }
    }
  }
}

// The coach uses only pedals and steering. Curvature ahead determines its braking
// point and the actual velocity vector feeds the steering loop during drift.
export class Coach {
  constructor(track,offset=1.45) {
    this.track=track;this.offset=offset;
    this.car=new Car({model:1,tires:1,rack:1});
    this.reset(-11);
  }
  reset(s) {
    this.car.reset(this.track.at(s,this.offset));
    this.dist=s;this.near=this.track.nearest(this.car.x,this.car.z);
    this.steer=0;this.gas=0;this.brake=0;this.hand=0;this.counter=0;
  }
  plan(pace) {
    const c=this.car,t=this.track,n=this.near,s=n.s,v=c.speed;
    let speed=19*pace;
    for(let d=0;d<=72;d+=4){
      const k=Math.abs(t.at(s+d).k);
      speed=Math.min(speed,Math.sqrt(4.5*pace*pace/Math.max(.001,k)+Math.max(0,d-v*.45)*7.5));
    }
    const look=clamp(v*1.42,10,32), aim=t.at(s+look,this.offset);
    const dir=c.yaw-c.beta;
    const error=wrap(Math.atan2(aim.x-c.x,c.z-aim.z)-dir);
    const future=wrap(t.at(s+look*.75).yaw-n.yaw)/(.75*look);
    const k=2*Math.sin(error)/look;
    this.steer=clamp((k*.84+future*.16)*Math.max(32,v*v)/4.65,-1,1);
    const drift=clamp(Math.abs(this.steer)*1.35);
    const bias=.17+.83*drift;
    this.gas=clamp(Math.max(.99*smooth(.14,.51,drift)*(1-smooth(1.8,4.8,v-speed)),bias+(speed-v)*.71));
    this.brake=clamp((v-speed+.2)*.31);
  }
  step(pace=1,dt=STEP){
    if(this.counter++%6===0)this.plan(pace);
    this.car.step(this,dt,2);
    const n=this.track.nearest(this.car.x,this.car.z,this.near.index);
    this.car.bank(n,this.track.half,dt);
    this.dist+=this.track.delta(n.s,this.near.s);
    this.near=n;
  }
}

import { clamp } from './math.js';

// Four ignition pulses every two crank revolutions. Oscillator pitch is driven
// by shaft RPM, not ground speed, so a slipping rear axle is audible.
export class MotorAudio {
  constructor(settings){this.options=settings}
  unlock(){
    if(!this.options.sound)return;
    if(this.ctx){
      if(this.ctx.state!=='running')this.ctx.resume().catch(()=>{});
      return;
    }
    const API=window.AudioContext||window.webkitAudioContext;
    if(!API)return;
    const ctx=this.ctx=new API();
    const gain=(v,to)=>{
      const n=ctx.createGain();n.gain.value=v;n.connect(to);return n;
    };
    const filter=(type,f,q,to)=>{
      const n=ctx.createBiquadFilter();n.type=type;n.frequency.value=f;n.Q.value=q;n.connect(to);return n;
    };
    const comp=ctx.createDynamicsCompressor();
    comp.threshold.value=-12;comp.knee.value=9;comp.ratio.value=4;comp.connect(ctx.destination);
    this.master=gain(0,comp);
    this.tone=filter('lowpass',600,1.15,this.master);
    this.engine=gain(0,this.tone);
    const overtones=[0,.82,.43,.29,.35,.22,.07,.2,.16,.16,.1,.083,.1,.03,.03,.05,.044,.035,.025,.024,.014];
    const wave=ctx.createPeriodicWave(Float32Array.from(overtones),
      Float32Array.from(overtones,(k,j)=>Math.sin(j*2.95)*k*.71));
    this.tones=[1,.502,1.997].map((factor,i)=>{
      const o=ctx.createOscillator();o.setPeriodicWave(wave);o.frequency.value=32*factor;
      o.connect(gain([.72,.43,.14][i],this.engine));o.start();return {o,factor};
    });
    const length=ctx.sampleRate*2,buf=ctx.createBuffer(1,length,ctx.sampleRate);
    const d=buf.getChannelData(0);
    for(let i=0;i<length;i++)d[i]=Math.random()*2-1;
    const src=ctx.createBufferSource();src.buffer=buf;src.loop=true;
    this.exhaust=gain(0,this.master);
    this.wind=gain(0,this.master);this.ice=gain(0,this.master);
    this.slide=gain(0,this.master);this.skid=filter('bandpass',1740,.82,this.slide);
    src.connect(filter('bandpass',133,1.84,this.exhaust));
    src.connect(filter('lowpass',625,.64,this.wind));
    src.connect(filter('highpass',5300,.5,this.ice));
    src.connect(this.skid);src.start();
    this.hit=gain(0,this.master);
    src.connect(filter('lowpass',272,.74,this.hit));
    this.lastImpact=-1;this.gear=1;
    ctx.resume().catch(()=>{});
  }
  ping(hz=730,count=1){
    if(!this.ctx||!this.options.sound)return;
    const ctx=this.ctx;
    for(let i=0;i<count;i++){
      const start=ctx.currentTime+i*.062,o=ctx.createOscillator(),g=ctx.createGain();
      o.type='sine';o.frequency.value=hz*(1+i*.24);o.connect(g);g.connect(ctx.destination);
      g.gain.setValueAtTime(.033*this.options.volume/100,start);g.gain.exponentialRampToValueAtTime(.0001,start+.138);
      o.start(start);o.stop(start+.16);
    }
  }
  mute(){
    if(this.ctx)this.master.gain.setTargetAtTime(0,this.ctx.currentTime,.03);
  }
  update(c,enabled) {
    if(!this.ctx)return;
    if(!enabled||!this.options.sound){this.mute();return}
    const now=this.ctx.currentTime;
    const tune=(param,to,lag=.042)=>param.setTargetAtTime(to,now,lag);
    const gas=c.throttle;
    tune(this.master.gain,this.options.volume/100,.08);
    const freq=c.rpm/30+.59*Math.sin(now*14)+.24*Math.sin(now*36);
    for(const {o,factor} of this.tones)tune(o.frequency,freq*factor,.028);
    tune(this.engine.gain,(.112+.166*gas+.033*c.spin)*(c.shift>0?.46:1));
    tune(this.tone.frequency,337+gas*457+c.rpm*.21);
    tune(this.exhaust.gain,.19+.25*gas);
    tune(this.wind.gain,clamp(c.speed/32)*.29,.12);
    const drift=clamp(Math.abs(c.beta)*1.2+c.hand*.77+c.off*.8+c.spin*.49);
    tune(this.ice.gain,(.015+.058*drift)*clamp(c.speed/16));
    tune(this.slide.gain,(.024+.238*drift)*clamp(c.speed/7));
    tune(this.skid.frequency,710+drift*810+c.speed*15+Math.sin(now*27)*84);
    if((c.impact>.35&&now-this.lastImpact>.53)||this.gear!==c.gear){
      this.hit.gain.cancelScheduledValues(now);
      this.hit.gain.setValueAtTime(c.impact>.35?.85:.32,now);tune(this.hit.gain,0,.086);
      this.gear=c.gear;this.lastImpact=now;
    }
  }
}
